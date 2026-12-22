// Market state plus the two things that can fill it: LiveFeed (via server.mjs) and SimFeed (made up).
// They are never mixed. The choice is made once at boot and shown in the header.
import { probAbove } from './ta.js';

export const TF = { '1m': 60, '5m': 300, '15m': 900, '1h': 3600 };
export const S = {
  mode: null, price: null, spread: null,
  candles: { '1m': [], '5m': [], '15m': [], '1h': [] },
  m15: null, strikes: [], sel: null, follow: true, // follow = always roll to the newest 15-minute contract
  book: null, bookFor: null, bookAt: 0, trades: [], tradesFor: null, settled: [],
  ok: { btc: 0, kalshi: 0 },
};
const listeners = {};
export const on = (ev, f) => (listeners[ev] ||= []).push(f);
const emit = (ev, x) => (listeners[ev] || []).forEach(f => f(x));

export const market = t => S.m15?.ticker === t ? S.m15 : S.strikes.find(m => m.ticker === t) || null;
export const selected = () => market(S.sel);
export function select(ticker) {
  S.follow = ticker === S.m15?.ticker; S.sel = ticker;
  S.book = null; S.bookFor = null; S.trades = []; S.tradesFor = null;
  emit('select'); feed?.poke();
}
function setM15(m) {
  const rolled = S.m15 && m && S.m15.ticker !== m.ticker;
  S.m15 = m;
  if (m && (S.follow || !market(S.sel)) && S.sel !== m.ticker) { select(m.ticker); if (rolled) emit('roll', m); }
}
function setStrikes(list) { S.strikes = list.sort((a, b) => a.strike - b.strike); if (S.sel && !market(S.sel) && S.m15) select(S.m15.ticker); }
function tick(price) {
  S.price = price; const now = Date.now() / 1000;
  for (const [tf, sec] of Object.entries(TF)) {
    const a = S.candles[tf]; if (!a.length) continue;
    const t = Math.floor(now / sec) * sec, k = a[a.length - 1];
    if (t > k.t) { a.push({ t, o: k.c, h: Math.max(k.c, price), l: Math.min(k.c, price), c: price, v: 0 }); if (a.length > 400) a.shift(); }
    else { k.c = price; k.h = Math.max(k.h, price); k.l = Math.min(k.l, price); }
  }
  emit('tick', price);
}
let feed = null;

/* ------------------------------------------------ live */
const num = x => x == null || x === '' ? null : Number(x);
const norm = m => ({
  ticker: String(m.ticker), strike: num(m.floor_strike), close: Date.parse(m.close_time), open: Date.parse(m.open_time),
  bid: num(m.yes_bid_dollars) || 0, ask: num(m.yes_ask_dollars) ?? 1, last: num(m.last_price_dollars),
  vol: num(m.volume_fp) || 0, oi: num(m.open_interest_fp) || 0, result: m.result || null, final: num(m.expiration_value),
});
async function api(path) {
  const r = await fetch('api/' + path, { signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || r.status);
  return r.json();
}
class LiveFeed {
  start() {
    const loop = (ms, f) => { const go = async () => { let wait = ms; try { await f(); } catch { wait = Math.min(ms, 4000); } setTimeout(go, wait); }; go(); };
    loop(1000, async () => { const d = await api('btc/ticker'); S.ok.btc = Date.now(); S.spread = d.ask - d.bid; tick(Number(d.price)); });
    Object.entries(TF).forEach(([tf, sec], i) => setTimeout(() => loop(sec === 60 ? 10000 : 45000, async () => {
      const d = await api('btc/candles?g=' + sec);
      const got = d.map(([t, l, h, o, c, v]) => ({ t, o, h, l, c, v })).reverse(); if (!got.length) return;
      // Coinbase's candles can trail by minutes; keep the bars built from ticks since then.
      const end = got[got.length - 1].t;
      S.candles[tf] = got.concat(S.candles[tf].filter(k => k.t > end));
    }), i * 300));
    loop(3000, async () => {
      const m = (await api('m15')).markets.map(norm).filter(m => m.close > Date.now() && m.open <= Date.now() && m.strike).sort((a, b) => a.close - b.close)[0];
      S.ok.kalshi = Date.now(); if (m) setM15(m);
    });
    loop(6000, async () => setStrikes((await api('strikes')).markets.map(norm).filter(m => m.strike)));
    loop(2000, () => this.poke());
    loop(5000, async () => {
      const t = S.sel; if (!t) return; const d = await api('trades?t=' + t); if (t !== S.sel) return;
      const seen = new Set(S.trades.map(x => x.id)), first = S.tradesFor !== t;
      const got = d.trades.map(x => ({ id: x.trade_id, at: Date.parse(x.created_time), p: Number(x.yes_price_dollars), q: Number(x.count_fp), side: x.taker_side }));
      const fresh = first ? got : got.filter(x => !seen.has(x.id));
      S.trades = first ? got : fresh.concat(S.trades).sort((a, b) => b.at - a.at).slice(0, 3000);
      S.tradesFor = t; if (!first && fresh.length) emit('trades', fresh);
    });
    loop(45000, async () => { S.settled = (await api('settled')).markets.map(norm).filter(m => m.result).sort((a, b) => b.close - a.close); });
  }
  async book(t) {
    const b = (await api('book?t=' + t)).orderbook_fp, f = a => (a || []).map(([p, q]) => [Number(p), Number(q)]).sort((x, y) => x[0] - y[0]);
    return { yes: f(b.yes_dollars), no: f(b.no_dollars) };
  }
  async poke() {
    const t = S.sel; if (!t) return;
    const b = await this.book(t).catch(() => null); if (!b || t !== S.sel) return;
    S.book = b; S.bookFor = t; S.bookAt = S.ok.kalshi = Date.now(); emit('book');
  }
  async result(t) { const m = norm((await api('market?t=' + t)).market); return m.result; }
}

/* ------------------------------------------------ simulated */
const VOL = 0.55, Q = 900000;
const gauss = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());
const cent = p => Math.round(p * 100) / 100;
class SimFeed {
  results = {};
  start() {
    const now = Math.floor(Date.now() / 60000) * 60, n = 300 * 60, per = VOL * Math.sqrt(60 / 31536000);
    let p = 88000 + Math.random() * 6000; const base = [];
    for (let i = n; i >= 0; i--) {
      const o = p, wild = Math.random() < 0.01 ? 4 : 1; p *= Math.exp(per * wild * gauss());
      const w = per * p * Math.abs(gauss()) * 0.6;
      base.push({ t: now - i * 60, o, c: p, h: Math.max(o, p) + w, l: Math.min(o, p) - w * Math.random() * 1.6, v: Math.exp(gauss()) * 3 * wild });
    }
    for (const [tf, sec] of Object.entries(TF)) {
      const m = new Map();
      for (const k of base) { const t = Math.floor(k.t / sec) * sec, g = m.get(t); if (!g) m.set(t, { ...k, t }); else { g.h = Math.max(g.h, k.h); g.l = Math.min(g.l, k.l); g.c = k.c; g.v += k.v; } }
      S.candles[tf] = [...m.values()].slice(-300);
    }
    this.base = base; this.p = p; S.price = p;
    const at = ms => (base.findLast(k => k.t * 1000 < ms) || base[0]).c, q0 = Math.floor(Date.now() / Q) * Q;
    for (let i = 0; i < 60; i++) { const close = q0 - i * Q, k = at(close - Q), f = at(close); S.settled.push({ ticker: 'SIM15M-' + close, strike: k, final: f, close, result: f >= k ? 'yes' : 'no' }); }
    this.strike15 = at(q0); this.step(); this.seedTrades();
    setInterval(() => this.step(), 500);
  }
  mk(ticker, strike, open, close) {
    const f = Math.min(0.99, Math.max(0.01, probAbove(this.p, strike, VOL, (close - Date.now()) / 1000) + 0.012 * Math.sin(Date.now() / 9000 + strike)));
    const old = market(ticker), bid = Math.max(0, cent(f - 0.008)), ask = Math.min(1, Math.max(bid + 0.01, cent(f + 0.008)));
    return { ticker, strike, open, close, bid, ask: cent(ask), last: cent(f), vol: (old?.vol || 20000 * Math.random()) + Math.random() * 40, oi: old?.oi || 9000 * Math.random(), result: null };
  }
  step() {
    const now = Date.now(), prev = S.m15;
    this.p *= Math.exp(VOL * Math.sqrt(0.5 / 31536000) * gauss() * 1.2); S.spread = 0.01; S.ok.btc = S.ok.kalshi = now;
    tick(this.p); const v = S.candles; for (const tf in v) v[tf][v[tf].length - 1].v += Math.random() * 0.05;
    const expired = [prev, ...S.strikes].filter(m => m && m.close <= now && !this.results[m.ticker]);
    for (const m of expired) this.results[m.ticker] = this.p >= m.strike ? 'yes' : 'no';
    if (prev && prev.close <= now) { S.settled.unshift({ ...prev, final: this.p, result: this.results[prev.ticker] }); this.strike15 = this.p; }
    const q = Math.floor(now / Q) * Q; setM15(this.mk('SIM15M-' + (q + Q), this.strike15, q, q + Q));
    const h = (Math.floor(now / 3600000) + 1) * 3600000, mid = S.strikes[0]?.close === h ? this.mid : (this.mid = Math.round(this.p / 100) * 100);
    setStrikes(Array.from({ length: 41 }, (_, i) => mid + (i - 20) * 100).map(k => this.mk(`SIM1H-${h}-T${k}`, k - 0.01, h - 3600000, h)));
    this.poke(); if (Math.random() < 0.6) this.trade(now);
  }
  book(t) {
    const m = market(t); if (!m) return { yes: [], no: [] };
    const side = best => Array.from({ length: 18 }, (_, i) => cent(best - i * 0.01)).filter(p => p > 0).map((p, i) => [p, Math.round((300 + i * 260) * (0.6 + 0.8 * Math.abs(Math.sin(p * 91 + Math.floor(Date.now() / 2500)))))]).reverse();
    return { yes: side(m.bid), no: side(1 - m.ask) };
  }
  poke() { if (!selected()) return; S.book = this.book(S.sel); S.bookFor = S.sel; S.bookAt = Date.now(); emit('book'); }
  trade(at) {
    const m = selected(); if (!m) return; const side = Math.random() < 0.5 ? 'yes' : 'no';
    const x = { id: Math.random(), at, p: side === 'yes' ? m.ask : m.bid, q: Math.ceil(Math.exp(gauss() * 1.5 + 3)), side };
    if (!(x.p > 0 && x.p < 1)) return; S.trades.unshift(x); S.trades.length = Math.min(200, S.trades.length); S.tradesFor = m.ticker; emit('trades', [x]);
  }
  // Rebuild a plausible contract history from the simulated price path.
  seedTrades() {
    const m = S.m15; S.trades = [];
    for (const k of this.base.filter(k => k.t * 1000 >= m.open)) {
      const f = probAbove(k.c, m.strike, VOL, m.close / 1000 - k.t);
      for (let i = 0; i < 8; i++) { const at = k.t * 1000 + i * 7000; if (at < Date.now()) S.trades.unshift({ id: Math.random(), at, p: Math.min(0.99, Math.max(0.01, cent(f + 0.02 * gauss()))), q: Math.ceil(Math.exp(gauss() * 1.5 + 3)), side: Math.random() < 0.5 ? 'yes' : 'no' }); }
    }
    S.tradesFor = m.ticker;
  }
  async result(t) { return this.results[t] || null; }
}

export async function boot() {
  let live = false;
  try { live = (await api('health')).terminal === true; } catch { /* no server: fall through to simulation */ }
  S.mode = live ? 'live' : 'sim'; feed = live ? new LiveFeed() : new SimFeed(); feed.start(); return S.mode;
}
export const result = t => feed.result(t);
export const bookOf = async t => feed.book(t);
