// THE DESK: the 15-second model from lab/quant, running live on paper. `import { start } from './desk.mjs'` inside the server.
// Reads public data only (Kalshi trades, books and results, Binance 1-second prices). There is no code here that can place a real order.
// The arithmetic below mirrors lab/quant/ticks.py, tape.py and fine.py line for line; test/desk.test.js checks it against numbers Python made.
import { appendFile, readFile, writeFile, mkdir, rename } from 'node:fs/promises';

export const COINS = ['BTC', 'ETH', 'SOL', 'XRP', 'DOGE', 'BNB', 'HYPE', 'ZEC', 'NEAR'], GRID0 = 180, STEP = 15;
const clip = (x, a, b) => Math.min(b, Math.max(a, x)), logit = (p, e) => { p = clip(p, e, 1 - e); return Math.log(p / (1 - p)); }, sig = x => 1 / (1 + Math.exp(-x));
// Normal distribution function, accurate to about 1e-15 (Hart 1968, as given by West 2005).
export function ncdf(x) {
  if (x !== x) return NaN; const z = Math.abs(x); let c = 0;
  if (z <= 37) {
    const e = Math.exp(-z * z / 2);
    if (z < 7.07106781186547) {
      const b = ((((((3.52624965998911e-2 * z + .700383064443688) * z + 6.37396220353165) * z + 33.912866078383) * z + 112.079291497871) * z + 221.213596169931) * z + 220.206867912376), d = (((((((8.83883476483184e-2 * z + 1.75566716318264) * z + 16.064177579207) * z + 86.7807322029461) * z + 296.564248779674) * z + 637.333633378831) * z + 793.826512519948) * z + 440.413735824752);
      c = e * b / d;
    } else c = e / (z + 1 / (z + 2 / (z + 3 / (z + 4 / (z + .65))))) / 2.506628274631;
  }
  return x > 0 ? 1 - c : c;
}

// Bid and ask at the end of every second from the trades of one contract: [ms since the open, YES price, taker bought YES, contracts], in time order.
export function tape(trades, upto = 900) {
  const a = new Float64Array(900).fill(NaN), b = a.slice(), age = new Float64Array(900).fill(999), vb = new Float64Array(900), vs = new Float64Array(900); let A = NaN, B = NaN, ta = -1e9, tb = -1e9, i = 0;
  for (let s = 0; s < upto; s++) {
    while (i < trades.length && trades[i][0] < (s + 1) * 1000) { const [ms, p, yes, n] = trades[i++]; if (yes) { A = p; ta = ms; vb[s] += n; } else { B = p; tb = ms; vs[s] += n; } }
    let x = A, y = B; age[s] = Math.min(999, s + 1 - Math.max(ta, tb) / 1000);
    if (A === A && B === B) {
      const t = B < .1 || B > .9 ? .001 : .01;
      if (tb - ta > 1000) x = Math.min(A, B + 2 * t); else if (ta - tb > 1000) y = Math.max(B, A - 2 * t);
      if (x <= y) { if (tb >= ta) x = y + t; else y = x - t; }
    }
    a[s] = x; b[s] = y;
  }
  return { a, b, age, vb, vs };
}

// One coin's spot history as running sums. close, quote volume and taker-buy quote volume per second; index 0 is second `from`.
export function sums(close = [], qv = [], bv = [], from = 0) { const S = { from, n: 0, close: [], lp: [], cs: [0], c2: [0], cq: [0], cv: [0] }; for (let i = 0; i < close.length; i++) push(S, close[i], qv[i], bv[i]); return S; }
export function push(S, p, q, b) { const i = S.n++; S.close.push(p); S.lp.push(Math.log(p)); S.cs.push(S.cs[i] + p); S.c2.push(S.c2[i] + (i >= 10 ? (S.lp[i] - S.lp[i - 10]) ** 2 / 10 : 0)); S.cq.push(S.cq[i] + q); S.cv.push(S.cv[i] + 2 * b - q); }
// Chance of finishing above the opening price, from spot alone, at the end of second t of the window that opened at `open` (unix seconds).
// `late`: the newest price we have is this many seconds old.
export function spotFair(S, open, t, late = 0) {
  const o = open - S.from, u = o + t + 1 - late, v = w => (S.c2[u] - S.c2[Math.max(u - w, 0)]) / w, A = (S.cs[o] - S.cs[o - 60]) / 60, now = S.close[u - 1], s2 = .25 * v(900) + .35 * v(3600) + .4 * v(86400), left = 899 - t, rem = Math.min(left, 60);
  const avg = ((left < 60 ? S.cs[u] - S.cs[o + 840] : 0) + rem * now) / 60, eff = left >= 60 ? left - 40 : rem ** 3 / 10800; return ncdf(Math.log(avg / A) / Math.sqrt(Math.max(s2 * eff, 0) + 1.5e-4 ** 2));
}

export const SIGNED = ['lm', 'btc', 'eth', 'others', 'gap', 'gapb', 'd5', 'd15', 'd60', 'd180', 'bd5', 'bd15', 'bd60', 'z5', 'z15', 'z30', 'z60', 'z180', 'z600', 'z1800', 'z7200', 'b5', 'b15', 'b30', 'b60', 'b180', 'i60', 'i180', 'i600', 'o10', 'o30', 'o60', 'o300', 'bo10', 'bo30', 'bo60', 'k15', 'k60', 'k180', 'bk15', 'bk60', 'prev'];
export const NAMES = [...SIGNED, 't', 'spread', 'age', 'lv', 'cv', 'volr', 'volr2', 'sigma', 'bvolr', 'hour'];
// All coins' features at grid time t. tapes[c], spots[c] in COINS order; prev[c]: +1 if the window before finished YES, -1 if NO.
export function features(tapes, spots, open, t, prev, late = []) {
  const q = t - 1, F = COINS.map(() => ({})), at = (T, s) => logit((T.a[s] + T.b[s]) / 2, .002), w = (T, h, k) => { let x = 0; for (let s = Math.max(q + 1 - h, 0); s <= q; s++) x += k > 0 ? T.vb[s] + T.vs[s] : T.vb[s] - T.vs[s]; return x; };
  COINS.forEach((_, c) => {
    const T = tapes[c], S = spots[c], f = F[c], i = open - S.from + q - (late[c] || 0), v = h => (S.c2[i + 1] - S.c2[i + 1 - h]) / h, v3 = v(300), v36 = v(3600), vd = v(86399), sg = Math.sqrt(.25 * v(900) + .35 * v36 + .4 * vd + 1e-14);
    f.lm = at(T, q); f.gap = logit(spotFair(S, open, q, late[c] || 0), .002) - f.lm; for (const h of [5, 15, 60]) f['d' + h] = f.lm - at(T, q - h); f.d180 = f.lm - (q >= 180 ? at(T, q - 180) : 0); for (const h of [15, 60, 180]) f['k' + h] = w(T, h, -1) / (w(T, h, 1) + 50);
    for (const h of [5, 15, 30, 60, 180, 600, 1800, 7200]) f['z' + h] = clip((S.lp[i] - S.lp[i - h]) / (sg * Math.sqrt(h)), -6, 6); for (const h of [10, 30, 60, 300]) f['o' + h] = (S.cv[i + 1] - S.cv[i + 1 - h]) / (S.cq[i + 1] - S.cq[i + 1 - h] + 1e-9);
    f.volr = Math.log((v3 + 1e-14) / (v36 + 1e-14)); f.volr2 = Math.log((v36 + 1e-14) / (vd + 1e-14)); f.sigma = Math.log(sg); f.prev = prev[c]; f.t = t / 60; f.spread = T.a[q] - T.b[q]; f.age = Math.min(T.age[q], 60); f.lv = Math.log1p(w(T, 900, 1)); f.cv = Math.log1p(w(T, 60, 1)); f.hour = Math.floor(open % 86400 / 900) / 4;
  });
  const B = F[0], alts = F.slice(1).filter(f => Number.isFinite(f.lm)), tot = alts.reduce((x, f) => x + f.lm, 0);
  F.forEach((f, c) => {
    f.btc = B.lm; f.eth = F[1].lm; const mine = c && Number.isFinite(f.lm); f.others = alts.length - !!mine > 0 ? (tot - (mine ? f.lm : 0)) / (alts.length - !!mine) : 0; f.gapb = B.gap; for (const h of [5, 15, 60]) f['bd' + h] = B['d' + h]; for (const h of [5, 15, 30, 60, 180]) f['b' + h] = B['z' + h]; for (const h of [60, 180, 600]) f['i' + h] = clip(f['z' + h] - B['z' + h], -6, 6); for (const h of [10, 30, 60]) f['bo' + h] = B['o' + h]; f.bk15 = B.k15; f.bk60 = B.k60; f.bvolr = B.volr;
  });
  return F.map(f => NAMES.map(n => Number.isFinite(f[n]) ? f[n] : 0));
}

// Log-odds that a resting order on a side wins once filled: a mix of a linear model and a forest, both starting from Kalshi's own price.
export function value(M, x, side) {
  const s = side ? -1 : 1, v = x.map((k, i) => i < SIGNED.length ? k * s : k); let lin = v[0], tree = v[0]; for (let i = 0; i < SIGNED.length; i++) lin += v[i] * M.linear[i];
  for (const T of M.trees) { let i = 0; while (T.f[i] >= 0) i = v[T.f[i]] <= T.x[i] ? T.l[i] : T.r[i]; tree += T.x[i]; }
  const w = M.rule.mix ?? .5; return w * lin + (1 - w) * tree;
}
// Bets shaped by their risk (desk.shape in lab/quant): near 0 and 1 less value is asked for and more is bought, less in the weak hours. Returns the log-odds with
// the value over the bid stretched, and the size factor.
export function shape(h, value, b, open) {
  const v = clip(b * (1 - b), 1e-4, 1), w = clip(b + (sig(value) - b) * Math.min(.5 / Math.sqrt(v), h.stretch), 1e-4, 1 - 1e-4), t = Math.floor(open % 86400 / 900) / 4, [from, to, k] = h.weak; return [Math.log(w / (1 - w)), Math.min(.25 / v, h.big) * (t >= from && t < to ? k : 1)];
}
export const tick = b => b < .1 - 1e-9 || b >= .9 - 1e-9 ? .001 : .01;

// One contract's order and position. The same rules as orders.trade: `decide` at a grid time (`mark`) and every second, `print` for every real trade.
// `plan` is the order as it will stand once everything in `sent` has reached the exchange. Decisions build on the plan, so a change on its way is never sent again.
export class Order {
  constructor(rule, queue, crowd, want) { Object.assign(this, { rule, queue, crowd, want, full: want, side: -1, price: 0, ahead: 0, from: 0, got: 0, paid: 0, held: -1, left: crowd, plan: { side: -1, price: 0, ahead: 0 }, sent: [] }); }
  get busy() { return this.got < this.full && (this.side >= 0 || this.sent.length > 0); }
  send(side, price, ahead, ms) { this.plan = { side, price, ahead, ms }; this.sent.push(this.plan); }
  pull(ms) { if (this.plan.side >= 0) this.send(-1, 0, 0, ms); }
  // `book`: best YES bid and ask now; `value`: log-odds for [YES, NO]; `ms`: when a change made now would reach the exchange; `share`: part of `want` to ask for, per side.
  decide(value, drift, book, ms, mark, depth, share = [1, 1]) {
    if (this.got >= this.full) return; let { side, price, ahead } = this.plan; const R = this.rule, bid = d => d ? 1 - book.ask : book.bid, ask = d => d ? 1 - book.bid : book.ask, worth = d => sig(value[d] + R.kappa * (d ? -drift : drift));
    if (side >= 0) { const w = worth(side); if (!(w - price >= R.keep)) side = -1; else if (mark && bid(side) > price + 1e-6 && w - bid(side) > R.enter) { price = bid(side); ahead = depth?.[side] ?? this.queue; } }
    if (side < 0 && mark && book.bid === book.bid && book.ask === book.ask) {
      let best = R.enter; for (const d of [0, 1]) { if (this.got > 0 && d !== this.held) continue; const b = bid(d), a = ask(d), w = worth(d); if (!(b > R.least) || a >= 1 - R.least || !(w - b > best)) continue; best = w - b; side = d; if (!this.got) this.full = this.want * share[d]; const t = tick(b); if (a - b > 1.5 * t && w - b - t > R.keep) { price = b + t; ahead = 0; } else { price = b; ahead = depth?.[d] ?? this.queue; } }
    }
    if (side !== this.plan.side || side >= 0 && Math.abs(price - this.plan.price) > 1e-6) this.send(side, price, ahead, ms);
  }
  // The oldest change reaches the exchange: refused if it would cross the book by then, or if the other side has filled in the meantime.
  arrive(book) { const n = this.sent.shift(); if (!n) return; if (n.side >= 0 && (n.price >= (n.side ? 1 - book.bid : book.ask) - 1e-9 || this.got > 0 && n.side !== this.held)) n.side = -1; Object.assign(this, { side: n.side, price: n.price, ahead: n.ahead, from: n.ms, left: this.crowd }); }
  print(ms, p, yes, n) {
    if (this.side < 0 || ms < this.from || this.got >= this.full) return 0; const x = this.side ? 1 - p : p, seller = this.side ? yes : !yes; let f = 0;
    const dip = seller && x < this.price - 1e-6 && x > this.price - .07 * this.price * (1 - this.price) - .005;      // a shallow dip brings only what was really sold; see orders.trade
    if (dip && this.rule.strict) { f = n; this.ahead = 0; } else if (x < this.price - 1e-6 || x < this.price + 1e-6 && !seller) { f = n + this.left; this.left = 0; this.ahead = 0; } else if (x < this.price + 1e-6) { if (this.ahead >= n) this.ahead -= n; else { f = n - this.ahead; this.ahead = 0; } }
    f = Math.min(f, this.full - this.got); if (f > 0) { if (!this.got) { this.held = this.side; this.at = ms; } this.got += f; this.paid += f * this.price; } return f;
  }
}

// ---- live, on paper ----
const STREAM = 'wss://data-stream.binance.vision/stream?streams=' + COINS.map(c => c.toLowerCase() + 'usdt@kline_1s').join('/'), KAL = 'https://api.elections.kalshi.com/trade-api/v2', BIN = 'https://data-api.binance.vision/api/v3/klines', CASH = 25000, FIRST = 240, LAST = 765, OLD = 5, SHOWN = 100, sleep = ms => new Promise(r => setTimeout(r, ms));
export async function get(url, tries = 5) {
  for (let i = 0; ; i++) { const r = await fetch(url, { signal: AbortSignal.timeout(4000), headers: { 'user-agent': 'btc-terminal' } }).catch(() => null); if (r?.ok) return r.json(); await r?.arrayBuffer().catch(() => 0); if (i >= tries) throw new Error(`${r?.status || 'no answer'} from ${new URL(url).host}`); await sleep(350 + 200 * i); }
}
const names = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: '2-digit', month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
export const ticker = (coin, close) => { const p = Object.fromEntries(names.formatToParts(new Date(close * 1000)).map(x => [x.type, x.value])); return `KX${coin}15M-${p.year}${p.month.toUpperCase()}${p.day}${p.hour}${p.minute}-${p.minute}`; };

export class Desk {
  constructor(model, file) { this.M = model; this.file = file; this.status = 'starting'; this.spots = []; this.w = null; this.S = { cash: CASH, since: Date.now(), peak: CASH, open: [], trades: [], sum: [0, 0, 0], curve: [[Date.now(), CASH]] }; }
  // One write at a time: several coins can fill in the same moment.
  save() { return this.saving = (this.saving || Promise.resolve()).then(async () => { if (!this.file) return; await mkdir(new URL('.', this.file), { recursive: true }); const t = new URL(this.file.href + '.tmp'); await writeFile(t, JSON.stringify(this.S)); await rename(t, this.file); }).catch(e => { this.status = 'could not save: ' + e.message; }); }
  add(S, rows, closed) { for (const r of rows) { const t = r[0] / 1000, last = S.close.at(-1); if (!closed && r[0] + 1000 > Date.now()) continue; while (S.n && S.from + S.n < t) push(S, last, 0, 0); if (!S.n) S.from = t; if (S.from + S.n === t) push(S, +r[4], +r[7], +r[10]); } }
  // 25 hours of 1-second prices per coin; needed once, takes about half a minute.
  async history() {
    const end = Math.floor(Date.now() / 1000) - 2, from = end - 90000, jobs = COINS.flatMap((c, i) => Array.from({ length: 90 }, (_, k) => [i, k])), pages = COINS.map(() => []); let done = 0;
    await Promise.all(Array.from({ length: 12 }, async () => { for (let j; (j = jobs.shift());) { const [i, k] = j; pages[i][k] = await get(`${BIN}?symbol=${COINS[i]}USDT&interval=1s&startTime=${(from + k * 1000) * 1000}&limit=1000`); this.status = `loading prices ${Math.round(++done / 8.1)}%`; } }));
    this.spots = pages.map(p => { const S = sums(); for (const x of p) this.add(S, x); return S; });
  }
  async bars(c, tries) { const S = this.spots[c]; this.add(S, await get(`${BIN}?symbol=${COINS[c]}USDT&interval=1s&startTime=${(S.from + S.n) * 1000}&limit=1000`, tries)); if (S.n > 200000) { const k = S.n - 95000; this.spots[c] = Object.assign(S, { from: S.from + k, n: S.n - k, close: S.close.slice(k), lp: S.lp.slice(k), cs: S.cs.slice(k), c2: S.c2.slice(k), cq: S.cq.slice(k), cv: S.cv.slice(k) }); } }
  // Binance sends every finished second by itself, about 0.15 s after it ends. A missed one is fetched the slow way; so is everything while the stream is down.
  stream() {
    let W; const again = () => { this.heard = 0; setTimeout(() => this.stream(), 3000); }; try { W = new WebSocket(STREAM); } catch { return again(); } W.onclose = again; W.onerror = () => {};
    W.onmessage = m => { const { k } = JSON.parse(m.data).data; if (k.x) this.bar(COINS.indexOf(k.s.slice(0, -4)), k); };
  }
  bar(c, k) { const S = this.spots[c], t = k.t / 1000; if (!S) return; this.heard = Date.now(); if (t === S.from + S.n) this.add(S, [[k.t, k.o, k.h, k.l, k.c, k.v, k.T, k.q, k.n, k.V, k.Q]], true); else if (t > S.from + S.n) this.bars(c, 1).catch(() => 0); }
  get streaming() { return Date.now() - (this.heard || 0) < 3000; }
  // Waits until these coins' prices reach time t (unix seconds), `ms` at most. One coin that does not answer holds up nobody: `lag` sees that its price is old.
  async prices(list, t, ms) {
    const from = Date.now(); let asked = false;
    for (;;) { const old = list.filter(c => this.lag(c, t) > 0), now = Date.now() - from; if (!old.length || now >= ms) return; if (!asked && (!this.streaming || now > 350)) { asked = true; for (const c of old) this.bars(c, 1).catch(() => 0); } await sleep(10); }
  }
  lag(c, t) { return Math.max(0, t - this.spots[c].from - this.spots[c].n); }      // seconds between the newest price and time t
  // Every trade on Kalshi, a moment after every second, newest first: one request covers all nine coins, so no coin waits for its turn at the rate limit.
  // The list shows a trade 50 to 100 ms after it happened (99% within 0.1 s, all within 0.2 s), so an answer counts as complete only up to SHOWN ms before it was asked for.
  // After refused requests the newest trades still come first; the stretch in between is a gap, filled page by page, and nothing read so far is lost.
  async feed() {
    for (let next = 0; ;) {
      const t0 = Date.now(), w = this.w, newest = t0 >= next, gap = w?.gaps.at(-1); if (!w || w.late || !newest && !gap) { await sleep(Math.max(20, Math.min(200, next - t0))); continue; }
      const d = await get(`${KAL}/markets/trades?limit=1000${newest ? '' : '&cursor=' + gap.cur}`, 0).catch(() => null); if (!d) { await sleep(250); continue; }
      const to = newest ? w.since : gap.to, done = d.trades.length < 1000 || Date.parse(d.trades.at(-1).created_time) < to;
      if (newest) { next = Math.floor(t0 / 1000) * 1000 + 1010 + SHOWN; w.since = t0 - 700; w.read = t0 - SHOWN; if (!done) w.gaps.push({ cur: d.cursor, to }); } else if (done) w.gaps.splice(w.gaps.indexOf(gap), 1); else gap.cur = d.cursor;
      this.take(w, d.trades, Math.min(w.read, ...w.gaps.map(g => g.to)));
    }
  }
  take(w, rows, polled) {
    const add = COINS.map(() => []), time = (a, b) => a[0] - b[0];
    for (const t of rows) { const c = w.where.get(t.ticker); if (c === undefined || w.ids[c].has(t.trade_id)) continue; w.ids[c].add(t.trade_id); const ms = Date.parse(t.created_time) - w.open * 1000; if (!t.is_block_trade && ms > 0) add[c].push([ms, +t.yes_price_dollars, t.taker_outcome_side === 'yes', +t.count_fp]); }
    add.forEach((a, c) => { const T = w.tr[c]; a.sort(time); if (a.length && T.length && a[0][0] < T.at(-1)[0]) a = T.splice(w.seen[c]).concat(a).sort(time); for (const x of a) T.push(x); this.advance(c, w, polled - w.open * 1000); }); this.polled = polled;
  }
  // Waits until every trade before `t` has been read, two and a half seconds at most. Still blind after that: no new orders and the old ones are pulled.
  async fresh(t) { while ((this.polled || 0) < t && Date.now() < t + 2500) await sleep(40); }
  // Runs one contract's order through every trade up to `ms`, letting pending changes arrive at their own time.
  advance(c, w, ms) {
    const O = w.O[c], T = w.tr[c]; if (!O) return; const land = to => { while (O.sent.length && O.sent[0].ms <= to) { const s = Math.max(0, Math.min(899, Math.floor(O.sent[0].ms / 1000) - 1)), t = tape(T, s + 1); O.arrive({ bid: t.b[s], ask: t.a[s] }); } }; let fill = 0;
    for (; w.seen[c] < T.length && T[w.seen[c]][0] < ms; w.seen[c]++) { const t = T[w.seen[c]]; land(t[0]); fill += O.print(...t); }
    land(ms); if (fill) { this.S.open = this.S.open.filter(p => p.coin !== COINS[c] || p.close !== w.open + 900).concat({ coin: COINS[c], close: w.open + 900, side: O.held, n: O.got, paid: O.paid, want: w.want }); this.save(); }
  }
  // Orders are full size at the account's best level and shrink as it nears the floor, a share of that level it is never allowed to reach (goal.want in lab/quant).
  size() { const S = this.S, R = this.M.rule; return Math.round(Math.min(R.cap, R.size * Math.max(0, S.cash - R.floor * S.peak) / ((1 - R.floor) * CASH))); }
  window(open, want) { return { open, want, tr: COINS.map(() => []), ids: COINS.map(() => new Set()), where: new Map(COINS.map((c, i) => [ticker(c, open + 900), i])), since: open * 1000, gaps: [], mark: 0, seen: COINS.map(() => 0), val: [], said: [], big: [], v0: [], quote: [], good: [new Set(), new Set()], prev: COINS.map(() => 0), O: COINS.map((c, i) => i ? new Order(this.M.rule, this.M.depth[c], this.M.depth[c], want) : null) }; }
  opinion(x) { return [value(this.M, x, 0), value(this.M, x, 1)]; }
  arrival(w) { return Date.now() - w.open * 1000 + 300; }      // when an order sent now would be live, in ms since the open
  async tickAt(sec, w) {
    if (sec >= FIRST - 1 && sec < LAST && (sec + 1 - GRID0) % STEP === 0) w.book = this.depth(w).catch(() => ({}));      // sizes at the best prices, asked for a second early so that nobody waits for them
    const g = GRID0 + Math.floor((sec - GRID0) / STEP) * STEP, mark = g >= FIRST && g <= LAST && g > w.mark && sec - g <= 4, busy = COINS.map((_, c) => c).filter(c => w.O[c]?.busy), lag = (c, t) => this.lag(c, w.open + t), at = (c, t) => lag(c, t) > OLD ? NaN : logit(spotFair(this.spots[c], w.open, t - 1, lag(c, t)), 1e-4);
    if (sec >= LAST + STEP) { for (const c of busy) w.O[c].pull(this.arrival(w, sec)); return; }      // too late in the window: pull everything
    if (sec >= 120 && sec < FIRST && sec >= (w.ask || 0) && w.prev.includes(0)) { w.ask = sec + 35; w.prev = await this.before(w.open); return; }
    if (mark) {      // a mark the loop reached a little late still uses only what was known at its own time, as in training
      w.mark = g; const all = COINS.map((_, c) => c); await Promise.all([this.fresh((w.open + g) * 1000), this.prices(all, w.open + g, 2500)]); const depth = await Promise.race([w.book || {}, sleep(1).then(() => ({}))]), blind = !(this.polled >= (w.open + g) * 1000), T = w.tr.map(t => tape(t, g)), late = COINS.map((_, c) => lag(c, g)), X = features(T, this.spots, w.open, g, w.prev, late.map(s => Math.min(s, OLD))), old = c => late[c] > OLD;
      for (let c = 1; c < 9; c++) {
        const bid = T[c].b[g - 1], ask = T[c].a[g - 1]; w.val[c] = !blind && !old(c) && !old(0) && bid === bid && ask === ask && T[0].a[g - 1] === T[0].a[g - 1] ? this.opinion(X[c], c, w) : [NaN, NaN]; w.v0[c] = at(c, g); w.quote[c] = [bid, ask]; w.said[c] = [...w.val[c]]; w.big[c] = [1, 1];
        if (this.M.rule.shape && bid === bid && ask === ask) for (const d of [0, 1]) [w.val[c][d], w.big[c][d]] = shape(this.M.rule.shape, w.val[c][d], d ? 1 - ask : bid, w.open);
        for (const d of [0, 1]) if (sig(w.val[c][d]) - (d ? 1 - ask : bid) > this.M.rule.enter) w.good[d].add(c);
      }
      const share = w.good.map(s => 1 / (1 + (this.M.rule.rho || 0) * Math.max(0, s.size - 1)));      // many coins pointing one way are one bet
      for (let c = 1; c < 9; c++) { const [bid, ask] = w.quote[c]; w.O[c].decide(w.val[c], 0, { bid, ask }, this.arrival(w, sec), true, [0, 1].map(d => depth[COINS[c]]?.[d]?.get(+(d ? 1 - ask : bid).toFixed(3))), share.map((x, d) => x * w.big[c][d])); }
      this.react = (this.react || []).slice(-119).concat(this.arrival(w) - g * 1000);
      this.note?.(w, g, late);
    } else if (busy.length) {
      await this.prices(busy, w.open + sec, 800); for (const c of busy) { const t = tape(w.tr[c], sec); w.O[c].decide(w.val[c], at(c, sec) - w.v0[c], { bid: t.b[sec - 1], ask: t.a[sec - 1] }, this.arrival(w, sec), false); }
    }
  }
  async depth(w) { const T = Object.fromEntries(COINS.slice(1).map(c => [ticker(c, w.open + 900), c])), d = await get(`${KAL}/markets/orderbooks?tickers=${Object.keys(T).join('&tickers=')}`, 1); return Object.fromEntries(d.orderbooks.map(b => [T[b.ticker], ['yes_dollars', 'no_dollars'].map(k => new Map((b.orderbook_fp[k] || []).map(([p, n]) => [+(+p).toFixed(3), +n])))])); }
  // Which way each coin's last window finished.
  async before(open) { const d = await get(`${KAL}/markets?tickers=${COINS.map(c => ticker(c, open)).join()}`); return COINS.map(c => { const r = d.markets.find(m => m.ticker === ticker(c, open))?.result; return r === 'yes' ? 1 : r === 'no' ? -1 : 0; }); }
  async settle() {
    for (const close of new Set(this.S.open.map(p => p.close).filter(c => c * 1000 < Date.now()))) {
      const mine = this.S.open.filter(p => p.close === close), d = await get(`${KAL}/markets?tickers=${mine.map(p => ticker(p.coin, close)).join()}`); let any = false;
      for (const p of mine) { const r = d.markets.find(m => m.ticker === ticker(p.coin, close))?.result; if (r !== 'yes' && r !== 'no') continue; const won = (r === 'yes') === (p.side === 0), pnl = (won ? p.n : 0) - p.paid; this.S.open.splice(this.S.open.indexOf(p), 1); this.S.cash += pnl; this.S.peak = Math.max(this.S.peak, this.S.cash); this.S.trades.push({ ...p, won, pnl }); this.S.sum = this.S.sum.map((x, i) => x + [1, +won, p.paid][i]); any = true; }
      if (any) { this.S.trades = this.S.trades.slice(-5000); this.S.curve.push([Date.now(), Math.round(this.S.cash * 100) / 100]); if (this.S.curve.length > 4000) this.S.curve = this.S.curve.filter((_, i) => i % 2 === 0 || i > 3000); await this.save(); }
    }
  }
  async run() {
    if (this.file) Object.assign(this.S, await readFile(this.file, 'utf8').then(JSON.parse, () => ({}))); if (!this.S.sum[0]) this.S.sum = [this.S.trades.length, this.S.trades.filter(t => t.won).length, this.S.trades.reduce((a, t) => a + t.paid, 0)]; await this.history(); this.status = 'waiting for the next window'; this.stream(); this.feed(); let last = 0;
    for (;;) {
      await sleep(1000 - (Date.now() - (this.streaming ? 20 : 350)) % 1000); const t = Math.floor(Date.now() / 1000), open = Math.floor(t / 900) * 900, sec = t - open;
      try {
        if (!this.w || this.w.open !== open) { this.w = this.window(open, this.size()); this.w.late = sec > 60; }
        if (!this.w.late) { this.status = this.S.open.length || sec >= FIRST ? 'trading' : 'watching'; await this.tickAt(sec, this.w); }
        if (t - last >= 20) { last = t; if (this.S.open.length) this.settling ??= this.settle().catch(() => 0).finally(() => this.settling = null); if (sec > LAST || sec < FIRST) await this.prices(COINS.map((_, c) => c), t, 2500); }
      } catch (e) { this.status = 'hiccup: ' + e.message; }
    }
  }
  view() {
    const w = this.w, S = this.S; return { status: this.status, behind: this.polled && !w?.late ? Date.now() - this.polled : null, react: this.react?.length ? [...this.react].sort((a, b) => a - b)[this.react.length >> 1] : null, mark: w?.mark, cash: S.cash, start: CASH, since: S.since, peak: S.peak, size: w && w.want * (this.M.rule.shape?.big || 1), open: S.open, trades: S.trades.slice(-60).reverse(), count: S.sum[0], won: S.sum[1], staked: S.sum[2], curve: S.curve, close: w && w.open + 900,
      coins: COINS.slice(1).map((c, i) => { const O = w?.O[i + 1], v = w?.said[i + 1], q = w?.quote[i + 1]; return { coin: c, bid: q?.[0], ask: q?.[1], yes: v && sig(v[0]), no: v && sig(v[1]), side: O?.side, price: O?.price, got: O?.got, held: O?.held, paid: O?.paid }; }) };
  }
}
export let desk = null;
export async function start() {
  const model = JSON.parse(await readFile(new URL('./public/desk-model.json', import.meta.url))); desk = new Desk(model, new URL('./data/desk.json', import.meta.url));
  if (process.env.DESK_LOG) desk.note = (w, g, late) => appendFile(new URL('./data/desk-log.jsonl', import.meta.url), JSON.stringify({ open: w.open, g, at: Date.now() - (w.open + g) * 1000, behind: (w.open + g) * 1000 - desk.polled, late, n: w.tr.map(t => t.length), v: w.said.map((v, c) => v && [...w.quote[c], sig(v[0]), sig(v[1])].map(x => +x.toFixed(4))) }) + '\n').catch(() => {});      // what the model saw at every mark
  desk.run().catch(e => { desk.status = 'stopped: ' + e.message; }); return desk; }
