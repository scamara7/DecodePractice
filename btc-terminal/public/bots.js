// Forward test: every strategy runs live on paper, on contracts nobody has seen yet.
// Same decision code as the backtest, always with market orders. Runs while the terminal is open in live mode.
import { S, result } from './feed.js';
import { STRATS, ASSUME, defaults, snapshot, stats } from './strats.js';
import { rsi, ema } from './ta.js';
import { fee } from './paper.js';

const KEY = 'larp9000bots';
const fresh = () => ({ since: Date.now(), params: {}, open: [], done: {} });
export let B = fresh();
export let running = false;
const load = () => { try { B = JSON.parse(localStorage.getItem(KEY)) || B; } catch { /* keep memory copy */ } };
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(B)); } catch { /* storage blocked */ } };
export const record = id => { const t = B.done[id] || []; return { ...stats(t), wins: t.filter(x => x.win).length, open: B.open.find(o => o.id === id) }; };
export const paramsOf = s => ({ ...defaults(s), ...B.params[s.id] });
// New settings mean a new record: old results belong to the old settings.
export function deploy(id, params) { B.params[id] = { ...params }; B.done[id] = []; B.open = B.open.filter(o => o.id !== id); save(); }
export function reset() { B = fresh(); save(); }

let mids = { t: null, a: [] }, last = null, before = null;
function step(now) {
  const m = S.m15; if (!m || now - S.ok.kalshi > 8000 || now - S.ok.btc > 8000) return;
  if (mids.t !== m.ticker) { if (before) before = { ...before, res: before.close === m.open ? (m.strike >= before.strike ? 1 : 0) : null }; mids = { t: m.ticker, a: [], prior: before }; before = { strike: m.strike, close: m.close }; }
  const i = Math.floor((now - m.open) / 60000), at = m.open + i * 60000; if (i < 1 || i > 14 || now - at < 2500 || last === m.ticker + i) return;
  const k = S.candles['1m'].filter(x => x.t * 1000 < at); if (k.length < 185 || k.at(-1).t * 1000 !== at - 60000) return;
  last = m.ticker + i; const closes = k.map(x => x.c), mid = (m.bid + m.ask) / 2; mids.a[i - 1] = mid;
  const prev = []; let c = m.open; if (mids.prior?.close === c && mids.prior.res != null && !S.settled.some(x => x.close === c)) { prev.push(mids.prior.res); c -= 900000; }
  for (let r; prev.length < 8 && (r = S.settled.find(x => x.close === c)); c -= 900000) prev.push(r.result === 'yes' ? 1 : 0);
  const x = snapshot({ i, bid: m.bid, ask: m.ask, strike: m.strike, close: m.close, at, closes, mids: mids.a, prev, r: rsi(closes).at(-1), cross: ema(closes, 9).at(-1) - ema(closes, 26).at(-1) });
  for (const s of STRATS) {
    if (B.open.some(o => o.id === s.id && o.ticker === m.ticker) || B.done[s.id]?.at(-1)?.ticker === m.ticker) continue;
    const side = s.f(x, paramsOf(s)); if (!side) continue;
    const px = (side === 'yes' ? m.ask : 1 - m.bid) + ASSUME.slip / 100; if (px >= 0.999 || px <= 0) continue;
    B.open.push({ id: s.id, ticker: m.ticker, close: m.close, strike: m.strike, side, px, at: now });
  }
  save();
}
async function settle(now) {
  for (const t of new Set(B.open.filter(o => o.close < now).map(o => o.ticker))) {
    const r = await result(t).catch(() => null); if (r !== 'yes' && r !== 'no') continue;
    for (const o of B.open.filter(o => o.ticker === t)) { const got = o.side === r ? 1 : 0, fees = fee(ASSUME.qty, o.px); (B.done[o.id] ||= []).push({ ticker: t, close: o.close / 1000, side: o.side, qty: ASSUME.qty, px: o.px, got, win: !!got, fees, pnl: ASSUME.qty * (got - o.px) - fees }); B.done[o.id] = B.done[o.id].slice(-2000); }
    B.open = B.open.filter(o => o.ticker !== t); save();
  }
}
export function start() {
  load();
  const run = () => { load(); running = true; setInterval(() => step(Date.now()), 1000); const s = async () => { await settle(Date.now()); setTimeout(s, 6000); }; s(); return new Promise(() => {}); };
  // Only one tab trades; the others just watch.
  if (navigator.locks) navigator.locks.request(KEY, run); else run();
  addEventListener('storage', e => { if (e.key === KEY) load(); });
}
