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
