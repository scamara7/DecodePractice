// The live desk must agree with the Python that was tested on real history. The numbers come from lab/quant/fixture.py.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import * as D from '../desk.mjs';
import { Race, height } from '../race.mjs';
const X = JSON.parse(await readFile(new URL('./desk-fixture.json', import.meta.url))), N = 172800, FROM = X.open - 30 * 900 - 86400, near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} vs ${b}`);
const spots = D.COINS.map((_, c) => { const p = [], q = [], b = []; for (let i = 0; i < N; i++) { p.push(100 * Math.exp(.0005 * Math.sin(i / 37 + c) + .001 * Math.sin(i / 911 + 2 * c) + .0002 * Math.sin(i * 1.7 + c))); q.push(1000 * (1.1 + Math.sin(i / 5 + c))); b.push(q[i] * (.5 + .4 * Math.sin(i / 11 + 2 * c))); } return D.sums(p, q, b, FROM); }), tapes = X.trades.map(t => D.tape(t));
test('features and values match Python', () => {
  assert.deepEqual(X.model.names, D.NAMES);
  X.grid.forEach((t, g) => { const F = D.features(X.trades.map(r => D.tape(r, t)), spots, X.open, t, X.prev); for (let c = 0; c < 8; c++) { D.NAMES.forEach((n, i) => near(F[c + 1][i], X.features[g][c][i], 2e-3 * Math.max(1, Math.abs(X.features[g][c][i])), `${D.COINS[c + 1]} ${n} at ${t}`)); for (const s of [0, 1]) near(D.value(X.model, X.features[g][c], s), X.value[g][c][s], 1e-4, `value ${t} ${c} ${s}`); } }); near(D.value({ ...X.model, shift: -.02 }, X.features[0][0], 1), X.value[0][0][1] - .02, 1e-4, 'the weekly correction');
});
test('orders are placed, queued, pulled and filled as in the simulator', () => {
  for (const strict of [0, 1]) X.orders.forEach((r, c) => {
    const e = strict ? { signal: r.signal, share: r.share, side: r.strict[0], got: r.strict[1], paid: r.strict[2] } : r;
    const T = tapes[c + 1], R = X.trades[c + 1], V = Array.from({ length: 900 }, (_, s) => { const p = Math.min(1 - 1e-4, Math.max(1e-4, D.spotFair(spots[c + 1], X.open, s))); return Math.log(p / (1 - p)); }), O = new D.Order({ ...X.model.rule, enter: .04, keep: .03, strict }, 90, strict ? 400 : 40, strict ? 5000 : 300), book = s => ({ bid: T.b[s], ask: T.a[s] }); let i = R.findIndex(r => r[0] >= 241000);
    for (let s = 239; s < 779; s++) { const g = Math.min(Math.floor((s + 1 - 180) / 15), 39), at = 180 + 15 * g - 1; O.decide(e.signal[g], V[s] - V[at], book(s), (s + 1) * 1000 + 1000, s === at, strict ? e.share[g] : undefined); O.arrive(book(s + 1)); while (i < R.length && R[i][0] < (s + 1) * 1000 + 2000) { O.print(R[i][0], R[i][1], !!R[i][2], R[i][3]); i++; } if (O.got >= O.full) break; }
    assert.equal(O.got > 0 ? O.held : -1, e.side, D.COINS[c + 1]); near(O.got, e.got, 1e-3, 'contracts'); near(O.paid, e.paid, 1e-3, 'paid');
  });
  assert.ok(X.orders.filter(o => o.got > 0).length >= 3);
});
test('bets are shaped by their risk as in the simulator', () => { for (const [v, b, open, value, size] of X.shaped) { const [a, k] = D.shape(X.shape, v, b, open); near(a, value, 1e-9, `value at ${b}`); near(k, size, 1e-9, `size at ${b}`); } assert.ok(X.shaped.some(r => r[4] === 2) && X.shaped.some(r => r[4] < 1)); });
// The whole second-by-second loop of the live desk, with changes that take two seconds to arrive, must trade what the simulator trades.
class Quiet extends D.Desk { constructor(m) { super(m, null); this.spots = spots; this.polled = Infinity; } async fresh() {} async depth() { return {}; } save() {} }
test('the live loop trades what the simulator trades, with orders that take two seconds and half a second', async () => { for (const [wait, name] of [[2000, 'slow'], [500, 'fast']]) {
  class Replay extends Quiet { async prices() {} lag() { return 0; } arrival() { return this.sec * 1000 + wait; } opinion(x, c, w) { return X.orders[c - 1].signal[(w.mark - 180) / 15]; } }
  const R = new Replay(X.model), w = R.window(X.open, 300); w.tr = X.trades; w.prev = X.prev; w.O = D.COINS.map((_, c) => c ? new D.Order(X.model.rule, 90, 40, 300) : null);
  for (R.sec = 240; R.sec < 900; R.sec++) { D.COINS.forEach((_, c) => R.advance(c, w, R.sec * 1000)); await R.tickAt(R.sec, w); } D.COINS.forEach((_, c) => R.advance(c, w, 900000));
  X.orders.forEach((e, c) => { const O = w.O[c + 1]; assert.equal(O.got > 0 ? O.held : -1, e[name][0], `${D.COINS[c + 1]} ${name}`); near(O.got, e[name][1], 1e-3, 'contracts'); near(O.paid, e[name][2], 1e-3, 'paid'); }); assert.ok(X.orders.some(e => e[name][1] > 0) && X.orders.some(e => Math.abs(e[name][2] - e.paid) > 1));
} });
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
test('a new version starts a new paper account and keeps the old one', async () => {
  const dir = await mkdtemp(tmpdir() + '/desk-'), at = f => pathToFileURL(`${dir}/${f}`), model = v => ({ ...X.model, rule: { ...X.rule, name: v } }), read = f => readFile(at(f), 'utf8').then(JSON.parse);
  try {
    await writeFile(at('desk.json'), JSON.stringify({ cash: 24000, trades: [], sum: [3, 1, 90] }));
    const d = new D.Desk(model('v7'), at('desk.json')); await d.load(); assert.equal(d.S.cash, 25000); assert.equal((await read('desk-older.json')).cash, 24000); d.S.cash = 26000; await d.save();
    const e = new D.Desk(model('v7'), at('desk.json')); await e.load(); assert.equal(e.S.cash, 26000);
    const f = new D.Desk(model('v8'), at('desk.json')); await f.load(); assert.equal(f.S.cash, 25000); assert.equal((await read('desk-v7.json')).cash, 26000);
  } finally { await rm(dir, { recursive: true }); }
});
test('a window is sized after the one before has settled', () => {
  const d = new Quiet({ ...X.model, rule: { ...X.model.rule, size: 300, cap: 600, floor: .6 } }), w = d.window(X.open, d.size()), full = w.want; d.S.cash = 20000; d.begin(w); assert.ok(w.want < full && w.want === d.size()); assert.ok(w.O.slice(1).every(O => O.want === w.want && O.full === w.want)); assert.ok(!w.late);
});
test('a second read too early is replaced, and one that never comes is flat', () => {
  const d = new Quiet(X.model), n0 = 1000, row = (t, p) => [t * 1000, 1, 1, 1, p, 1, 0, 10, 1, 1, 5], seen = () => d.spots[0].close.slice(-3), fresh = () => { d.spots = [D.sums([100, 100], [10, 10], [5, 5], n0)]; }, S = () => d.spots[0];
  fresh(); d.put(0, [row(1002, 101), row(1003, 102)], 1004100); assert.deepEqual(seen(), [100, 101, 102]); assert.equal(S().firm, 1002);      // both are younger than two seconds: they only stand in
  d.put(0, [row(1002, 111)]); assert.deepEqual(seen(), [100, 111, 102]); assert.equal(S().firm, 1003); d.put(0, [row(1003, 112), row(1004, 113)], 1007100); assert.deepEqual(seen(), [111, 112, 113]); assert.equal(S().firm, 1005); assert.equal(S().n, S().lp.length); assert.equal(S().cs.length, S().n + 1); assert.equal(S().cq.at(-1), 50);
  fresh(); d.put(0, [row(1003, 103)]); assert.equal(S().n, 2); d.put(0, [row(1002, 102)], 1003100); assert.deepEqual(seen(), [100, 102, 103]);      // the stream lost one second: its next one waits until REST has the lost one
  fresh(); d.put(0, [row(1004, 104)], 1009000); assert.deepEqual(d.spots[0].close, [100, 100, 100, 100, 104]); assert.equal(S().firm, 1005);      // no trades in between
});
test('a silent stream is replaced, and other messages do no harm', t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1e12 }); const real = globalThis.WebSocket, W = []; performance.now = () => Date.now() - 1e12; globalThis.WebSocket = class { constructor() { W.push(this); } close() { this.closed = true; } };
  try {
    const d = new Quiet(X.model); d.stream(); W[0].onmessage({ data: '{"stream":"!serverShutdown","data":{"e":"serverShutdown"}}' }); W[0].onmessage({ data: 'x' }); t.mock.timers.tick(14000); assert.equal(W.length, 1);
    W[0].onmessage({ data: '{}' }); t.mock.timers.tick(15000); assert.equal(W.length, 1); const [first] = W, late = first.onclose; t.mock.timers.tick(9000); assert.ok(first.closed); t.mock.timers.tick(3000); assert.equal(W.length, 2); late(); t.mock.timers.tick(4000); assert.equal(W.length, 2);
  } finally { globalThis.WebSocket = real; delete performance.now; }
});
test('a missing price is asked for again, and a halted coin is not waited for', async () => {
  class S extends Quiet { async bars(c) { this.asked = (this.asked || 0) + 1; if (this.asked === 3) this.bar(c, { t: (this.spots[c].from + this.spots[c].n) * 1000, o: 1, h: 1, l: 1, c: 1, v: 1, T: 0, q: 1, n: 1, V: 1, Q: 1 }); } } const d = new S(X.model); d.spots = flat(0); let a = Date.now(); await d.prices([1], d.spots[1].from + d.spots[1].n + 1, 2500); assert.equal(d.asked, 3); assert.ok(Date.now() - a < 1200);
  d.spots = flat(-10); d.asked = 10; a = Date.now(); await d.prices([1], X.open + 240, 2500); assert.ok(Date.now() - a < 1300);
});
const RACE = { name: 'r', start: 250, goal: 10000, enter: .04, keep: .03, grow: .5, bets: { week: { days: 7, times: 1.5, swing: .771, aim: 1 }, month: { days: 28, times: 1.25, swing: .771, aim: 1 }, fast: 3, safe: 1 }, cap: 2000 }, M7 = { ...X.model, rule: { ...X.model.rule, name: 't', shape: X.shape, rho: .4, strict: 1 } };
test('a small account in the race trades what the simulator trades', async () => {
  class Replay extends Quiet { async prices() {} lag() { return 0; } arrival() { return this.sec * 1000 + 500; } opinion(x, c, w) { return X.orders[c - 1].signal[(w.mark - 180) / 15]; } }
  const d = new Replay(M7), w = d.window(X.open, 300); d.race = new Race(M7, { ...RACE, start: 18750, goal: 1e9, bets: { safe: 1 } }, null); w.tr = X.trades; w.prev = X.prev; d.race.begin(w); assert.equal(w.teams.length, 1); assert.equal(w.teams[0].want, 300);
  for (d.sec = 240; d.sec < 900; d.sec++) { D.COINS.forEach((_, c) => d.advance(c, w, d.sec * 1000)); await d.tickAt(d.sec, w); } D.COINS.forEach((_, c) => d.advance(c, w, 900000));
  X.race.forEach((e, c) => { const O = w.teams[0].O[c + 1]; assert.equal(O.got > 0 ? O.held : -1, e[0], D.COINS[c + 1]); near(O.got, e[1], 1e-3, 'contracts'); near(O.paid, e[2], 1e-3, 'paid'); }); assert.ok(X.race.filter(e => e[1] > 0).length >= 3); assert.equal(d.race.live[0].open.length, X.race.filter(e => e[1] > 0).length);
});
test('a hole in the list of trades is closed before anything newer is read, however often Kalshi refuses', async () => {
  const h = o => new Map(Object.entries({ cost: 50, limit: 600, remaining: 0, reset: 3, ...o }).map(([k, v]) => ['x-ratelimit-' + k, String(v)])); assert.equal(Math.round(D.pause(h({}))), 250); assert.equal(D.pause(h({ remaining: 49, reset: 2.755 })), 100); assert.equal(D.pause(new Map()), 250); assert.equal(D.pause(undefined), 250);
  const real = globalThis.fetch, d = new D.Desk(X.model, null), open = Math.floor(D.now() / 900000) * 900, asked = [], took = [], t0 = D.now(), old = i => new Date(t0 - i * 5).toISOString(); let n = 0; d.w = d.window(open, 100); d.w.since = t0 - 12000;
  // a page of 1,000 trades is five seconds: 12 seconds are three pages; every second request is refused
  globalThis.fetch = async u => { const c = new URL(u).searchParams.get('cursor'); asked.push(c); if (++n % 2) return { ok: false, status: 429, headers: h({ remaining: 49 }), arrayBuffer: async () => 0 }; const from = +(c || 0); return { ok: true, json: async () => ({ cursor: String(from + 1000), trades: Array.from({ length: 1000 }, (_, i) => ({ ticker: 'OTHER', trade_id: from + i, created_time: old(from + i) })) }) }; };
  d.take = (w, rows, polled) => { took.push([rows[0].trade_id, Math.round(polled - t0)]); if (took.length === 3) throw new Error('enough'); };
  try { await assert.rejects(d.feed(), /enough/); } finally { globalThis.fetch = real; }
  assert.deepEqual(asked, [null, null, '1000', '1000', '2000', '2000']); assert.deepEqual(took.map(t => t[0]), [0, 1000, 2000]); assert.deepEqual(took.slice(0, 2).map(t => t[1]), [-12000, -12000]); assert.ok(took[2][1] > -200 && took[2][1] < 1000, 'complete up to a tenth of a second before the first of them was asked for');
});
test('after a refusal the next question arrives when Kalshi has room again', async () => {
  const real = globalThis.fetch, d = new D.Desk(X.model, null), at = [], h = new Map(Object.entries({ cost: '50', limit: '600', remaining: '0', reset: '12' }).map(([k, v]) => ['x-ratelimit-' + k, v])); d.w = d.window(Math.floor(D.now() / 900000) * 900, 100); assert.equal(Math.round(D.pause(h)), 1000);
  globalThis.fetch = async () => { at.push(performance.now()); if (at.length > 1) d.w = { get late() { throw new Error('enough'); } }; await new Promise(r => setTimeout(r, 300)); return { ok: false, status: 429, headers: h, arrayBuffer: async () => 0 }; };
  try { await assert.rejects(d.feed(), /enough/); } finally { globalThis.fetch = real; } assert.ok(at[1] - at[0] > 980 && at[1] - at[0] < 1200, `${at[1] - at[0]} ms: a second after the first, not after its answer`);
});
test('a short or empty page does not close a hole', async () => {
  const real = globalThis.fetch, d = new D.Desk(X.model, null), open = Math.floor(D.now() / 900000) * 900, t0 = D.now(), asked = [], took = []; d.w = d.window(open, 100); d.w.since = t0 - 4000; const page = (from, n) => ({ cursor: String(from + n), trades: Array.from({ length: n }, (_, i) => ({ ticker: 'OTHER', trade_id: from + i, created_time: new Date(t0 - (from + i) * 5).toISOString() })) }), pages = [{ trades: [] }, page(0, 300), {}, { trades: [] }, page(300, 100), page(400, 600)];
  globalThis.fetch = async u => { asked.push(new URL(u).searchParams.get('cursor')); const p = pages.shift(); return { ok: true, json: async () => p }; }; d.take = (w, rows, polled) => { took.push([rows.length, polled > t0 - 1000]); if (!pages.length) throw new Error('enough'); };
  try { await assert.rejects(d.feed(), /enough/); } finally { globalThis.fetch = real; } assert.deepEqual(asked, [null, null, '300', '300', '300', '400']); assert.deepEqual(took, [[300, false], [100, false], [600, true]]);
});
test('runs start, end and start again as they should', () => {
  const r = new Race(M7, RACE, null), DAY = 86400, w = t => { const w = { open: t }; r.begin(w); return w; }, of = g => r.S.runs.filter(x => x.gear === g), T = 20000 * DAY + 3600;
  w(T); w(T); assert.deepEqual(['week', 'month', 'fast', 'safe'].map(g => of(g).length), [1, 1, 1, 1]); assert.equal(w(T + 900).teams.length, 4); w(T + DAY); assert.equal(of('week').length, 2); assert.equal(of('fast').length, 1); assert.equal(of('month').length, 1); assert.equal(of('month')[0].end, (T + 28 * DAY) * 1000); assert.equal(of('fast')[0].end, null);
  of('fast')[0].cash = 10001; of('week')[0].cash = 900; w(T + DAY + 900); assert.equal(of('fast')[0].result, 'there'); assert.equal(of('fast').length, 2); assert.equal(of('fast')[1].cash, 250); assert.equal(of('week')[0].result, null); of('week')[1].cash = 2; of('safe')[0].open = [{}]; assert.ok(w(T + 2 * DAY).teams.every(t => t.S.gear !== 'safe')); assert.equal(of('week')[1].result, 'broke');
  w(T + 7 * DAY); assert.equal(of('week')[0].result, 'late'); assert.equal(of('month')[0].result, null); w(T + 28 * DAY); assert.equal(of('month')[0].result, 'late'); assert.equal(of('month').length, 2); assert.ok(r.view().runs.length && r.view().runs.every(x => !x.result));
});
test('the shot bets by the deadline formula, as race.py does', () => {      // the numbers come from scipy: account, windows left, contracts
  const r = new Race(M7, RACE, null), T = 1e12, bet = (cash, left) => r.want({ gear: 'week', cash, end: T + left * 900000 }, T);
  for (const [cash, left, n] of [[250, 672, 43.86318], [250, 96, 116.05107], [40, 300, 13.3072], [2500, 400, 309.12118], [7000, 50, 956.63737], [9990, 4, 32.75379], [5000, 1, 2000]]) near(bet(cash, left), n, 1e-5 * n, `$${cash}, ${left} windows left`);
  const past = new Race(M7, { ...RACE, bets: { week: { days: 7, times: 1.5, swing: .771, aim: 1.02 } } }, null), beyond = (cash, left) => past.want({ gear: 'week', cash, end: T + left * 900000 }, T); near(beyond(250, 672), 44.0034, 1e-3, 'aimed past the goal'); near(beyond(9998, 240), 61.5048, 1e-3, 'just under the goal'); assert.ok(bet(9998, 240) < 1);      // aimed at the goal itself it would give up there
  const own = new Race({ ...M7, race: { swing: .771 / 2 } }, RACE, null); near(own.want({ gear: 'week', cash: 250, end: T + 672 * 900000 }, T), 2 * 43.86318, 1e-3, 'a model that moves the account half as much bets twice as much'); near(own.want({ gear: 'fast', cash: 1000 }, T), 48, 1e-9, 'without a deadline nothing changes');
  assert.equal(bet(0, 10), 0); assert.equal(bet(-1, 10), 0); assert.equal(height(1), 0); near(r.want({ gear: 'fast', cash: 1000 }, T), 48, 1e-9, 'fast');
});
test('a shot counts when its week is over, and only if the computer was on', () => {
  const r = new Race(M7, RACE, null), T = 1e12, W = 900000, run = (result, days, windows) => ({ gear: 'week', since: T, end: T + 672 * W, done: T + days * 96 * W, windows, result }), at = days => { const { tries, ...x } = r.tally('week', T + days * 96 * W); return Object.entries(x).filter(e => e[1]).flat().join(' '); };
  r.S.runs = [run('there', 3, 288), run('late', 7, 660), run('broke', 5, 470), run('late', 7, 224), run(null, 0, 10)]; assert.equal(at(6), 'early 1 asleep 1'); assert.equal(at(7), 'there 1 late 1 broke 1 asleep 1'); assert.equal(r.tally('week').tries, 5);
});
test('no order asks for more money than there is', () => {
  const r = new Race(M7, { ...RACE, start: 100, bets: { week: 1000 } }, null), w = { open: 86400 * 20000, val: [0, ...Array(8).fill([L(.7), L(.3)])], quote: [0, ...Array(8).fill([.5, .52])], big: [0, ...Array(8).fill([1, 1])] }; r.begin(w); r.look(w, 1000);
  const cost = w.teams[0].O.slice(1).reduce((x, O) => x + (O.plan.side >= 0 ? O.full * O.plan.price : 0), 0); assert.ok(cost > 99 && cost <= 100.0001, `${cost}`);
});
test('the real book decides what an order meets', () => {
  const real = [new Map([[.55, 120], [.5, 900]]), new Map([[.42, 60]])], go = (price, side = 0, book = { bid: .55, ask: .6 }) => { const O = new D.Order(rule, 100, 100, 400); O.send(side, price, 0, 1000); return [O.arrive(book, real), O.side, O.ahead]; };
  assert.deepEqual(go(.56), [{ refused: false, first: true }, 0, 0]); assert.deepEqual(go(.55), [{ refused: false, first: false }, 0, 120]); assert.deepEqual(go(.58), [{ refused: true, first: false }, -1, 0]); assert.deepEqual(go(.5), [{ refused: false, first: false }, 0, 900]); assert.deepEqual(go(.43, 1), [{ refused: false, first: true }, 1, 0]); assert.equal(go(.45, 1)[1], -1);
  const O = new D.Order(rule, 100, 100, 400); O.send(0, .56, 0, 1000); assert.equal(O.arrive({ bid: .55, ask: .6 }), null); assert.equal(O.side, 0);
  Object.assign(O, { got: 5, held: 0 }); O.send(1, .43, 0, 2000); assert.deepEqual(O.arrive({ bid: .55, ask: .6 }, real), { refused: false, first: true }); assert.equal(O.side, -1, 'the other side has filled in the meantime');
});
test('a damaged account file is put aside and a new account starts', async () => {
  const dir = await mkdtemp(tmpdir() + '/desk-'), at = f => pathToFileURL(`${dir}/${f}`), of = n => ({ desk: () => new D.Desk(X.model, at(n)), race: () => new Race(M7, RACE, at(n)) });
  for (const [kind, name, bad] of [['desk', 'a.json', '{"cash":'], ['desk', 'b.json', ''], ['race', 'c.json', '{}'], ['race', 'd.json', ''], ['race', 'e.json', '{"runs":[']]) {
    await writeFile(at(name), bad); const A = of(name)[kind](); await A.load(); assert.ok(kind === 'desk' ? A.S.cash === 25000 : A.S.runs.length === 0); const aside = (await readdir(dir)).filter(f => f.startsWith(name.slice(0, 1) + '-damaged-')); assert.equal(aside.length, 1); assert.equal(await readFile(at(aside[0]), 'utf8'), bad);
    await A.save(); assert.equal(A.unsaved, null); await of(name)[kind]().load(); assert.equal((await readdir(dir)).filter(f => f.startsWith(name.slice(0, 1))).length, 2, 'the new file is a good one');
  }
});
test('a save that fails stays on the screen until one works', async () => {
  const dir = await mkdtemp(tmpdir() + '/desk-'), at = f => pathToFileURL(`${dir}/${f}`); await writeFile(at('file'), 'not a folder'); const d = new D.Desk(X.model, at('file/desk.json')); d.race = new Race(M7, RACE, null);
  for (const status of ['trading', 'watching']) { d.status = status; await d.save(); assert.match(d.view().status, /^could not save: /); }
  d.file = at('desk.json'); await d.save(); assert.equal(d.view().status, 'watching'); d.race.unsaved = 'disk full'; assert.equal(d.view().status, 'could not save: disk full');
});
test('an account never has more at stake than it holds', () => {
  let s = 7; const rnd = () => (s = s * 16807 % 2147483647) / 2147483647, r = new Race(M7, RACE, null); let most = 0, tight = 0, filled = 0;
  for (let k = 0; k < 60; k++) {
    const S = { cash: 20 + rnd() * 400 }, w = { val: [], quote: [], big: [], teams: [{ S, want: 2000, O: D.COINS.map((_, i) => i ? new D.Order(r.rule, 50, 50, 2000) : null) }] }, O = w.teams[0].O.slice(1), at = () => O.reduce((x, o) => x + o.tied, 0);
    for (let g = 240; g <= 765; g += 15) {
      for (let c = 1; c < 9; c++) { const b = Math.round(5 + rnd() * 85) / 100; w.quote[c] = [b, +(b + .01 * (1 + Math.floor(rnd() * 3))).toFixed(2)]; const v = b + (rnd() - .4) * .25; w.val[c] = [L(Math.min(.98, Math.max(.02, v))), L(Math.min(.98, Math.max(.02, 1 - v + (rnd() - .5) * .1)))]; w.big[c] = [1, 1 + rnd()]; }
      r.look(w, g * 1000 + 500); assert.ok(at() <= S.cash + 1e-6, `${at()} of ${S.cash}`); most = Math.max(most, at() / S.cash); tight += at() > .9 * S.cash;
      for (let i = 0; i < 12; i++) { const c = 1 + Math.floor(rnd() * 8), o = w.teams[0].O[c], ms = g * 1000 + i * 1200; while (o.sent.length && o.sent[0].ms <= ms) o.arrive({ bid: w.quote[c][0], ask: w.quote[c][1] }); filled += o.print(ms, Math.min(.99, Math.max(.01, w.quote[c][0] + (rnd() - .5) * .3)), rnd() < .5, rnd() * 300) > 0; assert.ok(at() <= S.cash + 1e-6); }
    }
    assert.ok(O.reduce((x, o) => x + o.paid, 0) <= S.cash + 1e-6);
  }
  assert.ok(most > .999 && tight > 100 && filled > 200, `${most} ${tight} ${filled}`);
});

test('a clock that is wrong either way is put right, and setting it moves nothing', async () => {
  const real = globalThis.fetch, clock = Date.now, d = new Quiet(X.model), answer = (ms, then = () => 0) => async () => { await new Promise(r => setTimeout(r, 8)); const serverTime = clock() - 4 + ms; then(); return { ok: true, json: async () => ({ serverTime }) }; }, wrong = async ms => { globalThis.fetch = answer(ms); await d.clock(); return Math.abs(D.now() - clock() - ms); };
  try {
    assert.ok(d.jumped); for (const ms of [200, -30, 4500, -900, 0]) assert.ok(await wrong(ms) <= 8, `${ms}`); assert.ok(!d.jumped);
    globalThis.fetch = async () => null; await d.clock(); assert.ok(Math.abs(D.now() - clock()) <= 8 && !d.jumped);      // no answer: the time goes on as it was
    globalThis.fetch = async () => { await new Promise(r => setTimeout(r, 120)); const serverTime = clock(); return { ok: true, json: async () => ({ serverTime }) }; }; await d.clock(); assert.ok(Math.abs(D.now() - clock()) <= 8, 'answers that were slow on one way only do not spoil it');
    for (const h of [3600000, -3600000]) { Date.now = () => clock() + h; assert.ok(Math.abs(D.now() - clock()) <= 8 && d.jumped); } Date.now = clock; assert.ok(!d.jumped);
    let asked = 0;      // the computer sleeps for ten minutes while an answer is on its way: its stopwatch stands still
    globalThis.fetch = answer(0, () => { if (++asked === 2) { Date.now = () => clock() + 600000; globalThis.fetch = answer(600000); } }); await d.clock(); if (d.jumped) await d.clock(); assert.ok(!d.jumped && Math.abs(D.now() - clock() - 600000) <= 8);
    Date.now = () => clock() + 1200000; globalThis.fetch = async () => { await new Promise(r => setTimeout(r, 60)); const serverTime = clock() + 1200000; await new Promise(r => setTimeout(r, 60)); return { ok: true, json: async () => ({ serverTime }) }; }; await d.clock(); assert.ok(Math.abs(D.now() - clock() - 1200000) <= 25, 'when nothing is known the middle of the quickest answer counts');
  } finally { Date.now = clock; globalThis.fetch = real; await wrong(0); globalThis.fetch = real; }
});
test('a stopwatch that runs fast is put right by every ordinary answer, and a slow answer does not spoil the time', async () => {
  const real = globalThis.fetch, clock = Date.now, d = new Quiet(X.model), pass = (ms, ppm = 0) => { T += ms; P += ms * (1 + ppm / 1e6); }; let T = clock(), P = 0, net = [60, .5];
  Date.now = () => T; performance.now = () => P; globalThis.fetch = async () => { pass(net[0] * net[1]); const serverTime = T; pass(net[0] * (1 - net[1])); return { ok: true, json: async () => ({ serverTime }) }; };
  try {
    await d.clock(); for (let i = 0; i < 40; i++) { pass(900000, i % 2 ? 50 : -20); await d.clock(); assert.ok(Math.abs(D.now() - T) <= 1, `${D.now() - T} ms after ${i + 1} windows`); }
    net = [1000, .9]; await d.clock(); assert.ok(Math.abs(D.now() - T) <= 1, 'answers that were slow on one way only'); P -= 700; await d.clock(); assert.ok(Math.abs(D.now() - T) <= 101, 'but they do put right a time that is far off');
    net = [200, .5]; for (let i = 0; i < 8; i++) { pass(900000, 50); await d.clock(); } assert.ok(Math.abs(D.now() - T) <= 1, 'a line that stays slow becomes the usual one');
    T += 28800000; net = [2000, .9]; await d.clock(); net = [900, .5]; await d.clock(); assert.ok(Math.abs(D.now() - T) <= 1, 'after a sleep the old line says nothing about the new one');
  } finally { Date.now = clock; delete performance.now; globalThis.fetch = async () => ({ ok: true, json: async () => ({ serverTime: clock() }) }); await d.clock(); globalThis.fetch = real; assert.ok(Math.abs(D.now() - clock()) <= 8); }
});
test('the time is measured at the start and again in every new window', async () => {
  let asked = 0, turns = 0; const opened = new Set(); class Still extends D.Desk { async load() {} async clock() { asked++; this.ran = Date.now() - performance.now(); } async history() {} async prices() {} stream() {} feed() {} begin(w) { opened.add(w.open); } async tickAt() {} get streaming() { if (++turns > 2) throw new Error('enough'); return true; } set streaming(x) {} }
  await assert.rejects(new Still(X.model, null).run(), /enough/); assert.equal(asked, 1 + opened.size); assert.ok(opened.size);
});
test('looks without a complete list of trades are counted, also when nothing trades', async () => {
  let kept = 0; class Blind extends Quiet { async prices() {} lag() { return 0; } async books() {} save() { kept++; } } const d = new Blind(X.model), w = d.w = d.window(X.open, 100); w.tr = X.trades; w.prev = X.prev;
  await d.tickAt(240, w); d.polled = 0; await d.tickAt(255, w); assert.deepEqual(d.S.looks, [2, 1]); assert.ok(w.val.slice(1).every(v => v.every(Number.isNaN))); assert.equal(kept, 0); await d.tickAt(D.LAST, w); assert.deepEqual(d.S.looks, [3, 2]); assert.equal(kept, 1);
  d.race = { look() {}, save() { kept += 10; }, live: [] }; w.mark = 240; await d.tickAt(255, w); assert.equal(kept, 1); await d.tickAt(D.LAST, w); assert.equal(kept, 12, 'the $250 accounts also keep how long the computer was on');
});
test('the real books are read when the orders arrive, not when the look begins', async () => {
  class Books extends Quiet { arrival() { return this.sec * 1000 + 300; } opinion() { return [L(.6), L(.4)]; } async depth() { this.read = Date.now(); return { ETH: [new Map([[.49, 5]]), new Map([[.5, 5]])] }; } }
  const d = new Books(X.model), w = d.window(X.open, 400); d.spots = flat(0); w.tr = book; w.prev = X.prev; d.sec = 240; const t = Date.now(); await d.tickAt(240, w); assert.equal(d.read, undefined); await new Promise(r => setTimeout(r, 320)); assert.ok(d.read - t >= 245); assert.ok(w.real.books.ETH && w.real.ms > 0);
});
