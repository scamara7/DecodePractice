// The live desk must agree with the Python that was tested on real history. The numbers come from lab/quant/fixture.py.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as D from '../desk.mjs';
const X = JSON.parse(await readFile(new URL('./desk-fixture.json', import.meta.url))), N = 172800, FROM = X.open - 30 * 900 - 86400, near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} vs ${b}`);
const spots = D.COINS.map((_, c) => { const p = [], q = [], b = []; for (let i = 0; i < N; i++) { p.push(100 * Math.exp(.0005 * Math.sin(i / 37 + c) + .001 * Math.sin(i / 911 + 2 * c) + .0002 * Math.sin(i * 1.7 + c))); q.push(1000 * (1.1 + Math.sin(i / 5 + c))); b.push(q[i] * (.5 + .4 * Math.sin(i / 11 + 2 * c))); } return D.sums(p, q, b, FROM); }), tapes = X.trades.map(t => D.tape(t));
test('features and values match Python', () => {
  assert.deepEqual(X.model.names, D.NAMES);
  X.grid.forEach((t, g) => { const F = D.features(X.trades.map(r => D.tape(r, t)), spots, X.open, t, X.prev); for (let c = 0; c < 8; c++) { D.NAMES.forEach((n, i) => near(F[c + 1][i], X.features[g][c][i], 2e-3 * Math.max(1, Math.abs(X.features[g][c][i])), `${D.COINS[c + 1]} ${n} at ${t}`)); for (const s of [0, 1]) near(D.value(X.model, X.features[g][c], s), X.value[g][c][s], 1e-4, `value ${t} ${c} ${s}`); } });
});
test('orders are placed, queued, pulled and filled as in the simulator', () => {
  for (const strict of [0, 1]) X.orders.forEach((r, c) => {
    const e = strict ? { signal: r.signal, share: r.share, side: r.strict[0], got: r.strict[1], paid: r.strict[2] } : r;
    const T = tapes[c + 1], R = X.trades[c + 1], V = Array.from({ length: 900 }, (_, s) => { const p = Math.min(1 - 1e-4, Math.max(1e-4, D.spotFair(spots[c + 1], X.open, s))); return Math.log(p / (1 - p)); }), O = new D.Order({ ...X.model.rule, enter: .04, keep: .03, strict }, 90, strict ? 400 : 40, strict ? 5000 : 300), book = s => ({ bid: T.b[s], ask: T.a[s] }); let i = R.findIndex(r => r[0] >= 241000);
    for (let s = 239; s < 779; s++) { const g = Math.min(Math.floor((s + 1 - 180) / 15), 39), at = 180 + 15 * g - 1; O.decide(e.signal[g], V[s] - V[at], book(s), (s + 1) * 1000 + 1000, s === at, undefined, strict ? e.share[g] : undefined); O.arrive(book(s + 1)); while (i < R.length && R[i][0] < (s + 1) * 1000 + 2000) { O.print(R[i][0], R[i][1], !!R[i][2], R[i][3]); i++; } if (O.got >= O.full) break; }
    assert.equal(O.got > 0 ? O.held : -1, e.side, D.COINS[c + 1]); near(O.got, e.got, 1e-3, 'contracts'); near(O.paid, e.paid, 1e-3, 'paid');
  });
  assert.ok(X.orders.filter(o => o.got > 0).length >= 3);
});
test('bets are shaped by their risk as in the simulator', () => { for (const [v, b, open, value, size] of X.shaped) { const [a, k] = D.shape(X.shape, v, b, open); near(a, value, 1e-9, `value at ${b}`); near(k, size, 1e-9, `size at ${b}`); } assert.ok(X.shaped.some(r => r[4] === 2) && X.shaped.some(r => r[4] < 1)); });
// The whole second-by-second loop of the live desk, with changes that take two seconds to arrive, must trade what the simulator trades.
class Quiet extends D.Desk { constructor(m) { super(m, null); this.spots = spots; this.polled = Infinity; } async fresh() {} async depth() { return {}; } save() {} }
test('the live loop with a two-second reaction trades what the simulator trades', async () => {
  class Replay extends Quiet { async prices() {} lag() { return 0; } arrival() { return this.sec * 1000 + 2000; } opinion(x, c, w) { return X.orders[c - 1].signal[(w.mark - 180) / 15]; } }
  const R = new Replay(X.model), w = R.window(X.open, 300); w.tr = X.trades; w.prev = X.prev; w.O = D.COINS.map((_, c) => c ? new D.Order(X.model.rule, 90, 40, 300) : null);
  for (R.sec = 240; R.sec < 900; R.sec++) { D.COINS.forEach((_, c) => R.advance(c, w, R.sec * 1000)); await R.tickAt(R.sec, w); } D.COINS.forEach((_, c) => R.advance(c, w, 900000));
  X.orders.forEach((e, c) => { const O = w.O[c + 1]; assert.equal(O.got > 0 ? O.held : -1, e.slow[0], D.COINS[c + 1]); near(O.got, e.slow[1], 1e-3, 'contracts'); near(O.paid, e.slow[2], 1e-3, 'paid'); }); assert.ok(X.orders.some(e => e.slow[1] > 0) && X.orders.some(e => Math.abs(e.slow[2] - e.paid) > 1));
});
const L = p => Math.log(p / (1 - p)), rule = { enter: .03, keep: .02, kappa: 1, least: .015, strict: 1 };
test('a change on its way is not sent again, and arrives when it was sent', () => {
  const O = new D.Order(rule, 100, 100, 400); O.decide([L(.6), L(.4)], 0, { bid: .55, ask: .57 }, 242000, true); O.arrive({ bid: .55, ask: .57 }); assert.equal(O.side, 0);
  for (let s = 245; s < 250; s++) O.decide([L(.6), L(.4)], -1, { bid: .45, ask: .47 }, s * 1000 + 2000, false); assert.equal(O.sent.length, 1); assert.equal(O.sent[0].ms, 247000); O.arrive({ bid: .45, ask: .47 }); assert.equal(O.side, -1); assert.equal(O.busy, false);
  // half filled on YES while a move to NO is on its way: the move is refused
  const P = new D.Order(rule, 100, 0, 400); P.decide([L(.6), L(.4)], 0, { bid: .55, ask: .57 }, 1000, true); P.arrive({ bid: .55, ask: .57 }); P.decide([L(.3), L(.7)], 0, { bid: .55, ask: .57 }, 3000, true); assert.equal(P.sent[0].side, 1); P.print(2000, .5, false, 50); assert.equal(P.got, 50); P.arrive({ bid: .55, ask: .57 }); assert.equal(P.side, -1);
});
const flat = age => D.COINS.map((_, c) => D.sums(Array.from({ length: 90000 }, (_, i) => 100 + Math.sin(i / 50 + c) * .1), Array(90000).fill(1), Array(90000).fill(.5), X.open + 240 - age - 90000)), book = D.COINS.map(() => [[1000, .5, true, 10], [1500, .49, false, 10], [200000, .5, true, 10], [200100, .49, false, 10]]);
test('prices that have stopped mean no opinion: no new orders, and the old ones are pulled', async () => {
  for (const [age, orders] of [[0, 8], [40, 0]]) {
    class Stale extends Quiet { async bars() {} arrival() { return 1; } opinion() { return [L(.6), L(.4)]; } } const S = new Stale(X.model), w = S.window(X.open, 400); S.spots = flat(age); w.tr = book; w.prev = X.prev;
    await S.tickAt(240, w); assert.equal(w.O.filter(o => o?.sent.length).length, orders, `prices ${age} s old`); if (age) continue;
    w.O.slice(1).forEach(o => o.arrive({ bid: .49, ask: .5 })); await S.tickAt(246, w); assert.equal(w.O.filter(o => o?.sent[0]?.side === -1).length, 8, 'six seconds later'); }
});
test('one coin without prices does not hold up the others', async () => {
  class Half extends Quiet { arrival() { return 1; } async bars(c) { if (c === 1) return new Promise(() => {}); this.spots[c] = flat(-10)[c]; } } const H = new Half(X.model), w = H.window(X.open, 400); H.spots = flat(0); w.mark = 240;
  for (const c of [1, 2]) { Object.assign(w.O[c], { side: 0, price: .55, plan: { side: 0, price: .55 } }); w.val[c] = [L(.05), L(.95)]; w.v0[c] = 0; } const t = Date.now(); await H.tickAt(249, w); assert.ok(Date.now() - t < 1500); for (const c of [1, 2]) assert.equal(w.O[c].sent[0].side, -1, D.COINS[c]);
});
test('totals keep counting when old trades leave the list', async () => {
  const S = new Quiet(X.model), real = globalThis.fetch; globalThis.fetch = async () => ({ ok: true, json: async () => ({ markets: [{ ticker: D.ticker('ETH', 900), result: 'yes' }] }) });
  try { S.S.trades = Array(5000).fill({ coin: 'ETH', won: true, paid: 49, pnl: 1 }); S.S.sum = [5000, 5000, 245000]; for (const side of [0, 1]) S.S.open.push({ coin: 'ETH', close: 900, side, n: 100, paid: 49 }); await S.settle(); } finally { globalThis.fetch = real; }
  const v = S.view(); assert.deepEqual([v.count, v.won, v.staked, S.S.trades.length], [5002, 5001, 245098, 5000]); assert.equal(v.cash, 25000 + 51 - 49);
});
test('prices come by stream, a missed second is fetched, and nobody waits when they are there', async () => {
  class S extends Quiet { async bars(c) { this.asked = (this.asked || []).concat(c); } } const d = new S(X.model); d.spots = flat(0); const n = d.spots[2].n, t = d.spots[2].from + n, k = (t, c) => ({ t: t * 1000, o: 1, h: 1, l: 1, c, v: 1, T: 0, q: 5, n: 1, V: 1, Q: 2 });
  assert.equal(d.streaming, false); d.bar(2, k(t, '101.5')); assert.ok(d.streaming); assert.equal(d.spots[2].n, n + 1); assert.equal(d.spots[2].close.at(-1), 101.5); d.bar(2, k(t, '7')); assert.equal(d.spots[2].n, n + 1); d.bar(2, k(t + 3, '102')); assert.equal(d.spots[2].n, n + 1); assert.deepEqual(d.asked, [2]);
  const a = Date.now(); await d.prices([2], t + 1, 500); assert.ok(Date.now() - a < 100); d.asked = []; await d.prices([2, 3], t + 1, 60); assert.deepEqual(d.asked, []); d.heard = 0; await d.prices([2, 3], t + 1, 60); assert.deepEqual(d.asked, [3]);
});
test('orders shrink towards the floor and are full size at a new best', () => {
  const d = new Quiet({ ...X.model, rule: { ...X.model.rule, size: 300, cap: 600, floor: .6 } }), size = (cash, peak) => { Object.assign(d.S, { cash, peak }); return d.size(); };
  assert.deepEqual([size(25000, 25000), size(20000, 25000), size(15000, 25000), size(14000, 25000), size(40000, 40000), size(90000, 90000)], [300, 150, 0, 0, 480, 600]);
});
