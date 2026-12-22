import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../public/strats.js';
import * as C from '../lab/arena-core.mjs';
const S = L.byId.closer, P = L.defaults(S), x = (left, bid, ask, jump = 0) => ({ i: 15 - left, bid, ask, jump: () => jump });
test('the closer waits for 5 to 3 minutes left and buys the leader', () => {
  for (const [left, want] of [[14, null], [6, null], [5, 'yes'], [4, 'yes'], [3, 'yes'], [2, null], [1, null]]) assert.equal(S.f(x(left, 0.8, 0.82), P) || null, want, String(left));
  assert.equal(S.f(x(4, 0.18, 0.2), P), 'no');
});
test('it goes early only when the leader just moved a lot its way', () => {
  assert.equal(S.f(x(10, 0.8, 0.82, 0.25), P), 'yes'); assert.ok(!S.f(x(10, 0.8, 0.82, 0.1), P)); assert.ok(!S.f(x(10, 0.8, 0.82, -0.25), P)); assert.equal(S.f(x(10, 0.18, 0.2, -0.25), P), 'no'); assert.ok(!S.f(x(2, 0.8, 0.82, 0.25), P)); assert.ok(!S.f(x(10, 0.8, 0.82, 0.25), { ...P, m: 0 }));
});
test('the tournament timing rule matches', () => {
  for (const [a, w] of [[[5, 0, 0], true], [[3, 0, 0], true], [[2, 1, 9], false], [[9, 0, 0], false], [[9, -0.2, 0], true], [[9, 0, 2.6], true]]) assert.equal(C.allowed(...a), w, String(a));
});
