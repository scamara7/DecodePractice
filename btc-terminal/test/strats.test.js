import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as L from '../public/strats.js';
const raw = JSON.parse(readFileSync(new URL('../public/history.json', import.meta.url)));
const N = 700, cutRaw = { ...raw, markets: raw.markets.slice(0, N) }, data = L.prepare(cutRaw);
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} vs ${b}`);

test('history: each result agrees with the next contract strike', () => {
  const m = raw.markets; let n = 0, ok = 0;
  for (let i = 1; i < m.length; i++) if (m[i][0] - m[i - 1][0] === 900) { n++; ok += (m[i][1] >= m[i - 1][1]) === !!m[i - 1][2]; }
  assert.ok(n > 1000 && ok / n > 0.999, `${ok}/${n}`);
});
test('no strategy can see the future', () => {
  // Rewrite everything after minute 6 of the last contract, including its result. Decisions up to then must not move.
  const f = structuredClone(cutRaw), m = f.markets.at(-1), at = m[0] - 900 + 6 * 60;
  for (let i = 6; i < 15; i++) m[4][i] = [10, 20]; m[2] = 1 - m[2];
  for (let i = (at - f.t0) / 60; i < f.btc.length; i++) f.btc[i] = 1;
  const a = data.at(-1), b = L.prepare(f).at(-1);
  for (const s of L.STRATS) for (let i = 0; i < 6; i++) assert.equal(!!a.xs[i] && s.f(a.xs[i], L.defaults(s)), !!b.xs[i] && s.f(b.xs[i], L.defaults(s)), s.name);
});
test('one entry per contract, priced at the ask plus slippage and fees', () => {
  const t = L.backtest(data, L.byId.up); assert.equal(new Set(t.map(x => x.close)).size, t.length);
  const x = t[5], m = data.find(d => d.close === x.close); near(x.px, m.q[0][1] / 1000 + 0.01); near(x.pnl, 100 * (m.res - x.px) - x.fees);
});
test('delay fills at the later quote', () => {
  const x = L.backtest(data, L.byId.up, {}, { ...L.ASSUME, slip: 0, delay: 1 })[5]; near(x.px, data.find(d => d.close === x.close).q[1][1] / 1000);
});
test('take profit exits at the bid and pays a second fee', () => {
  const as = { ...L.ASSUME, slip: 0, tp: 10 }, t = L.backtest(data, L.byId.up, {}, as).filter(x => x.exit); assert.ok(t.length > 20);
  for (const x of t) { assert.ok(x.got >= x.px + 0.1 - 1e-9); near(x.pnl, 100 * (x.got - x.px) - x.fees); }
});
test('the verdict gets stricter as more strategies are tried', () => {
  const tr = { n: 100, pnl: 5 }, h = { n: 100, pnl: 5, p: 0.01 }; assert.equal(L.verdict(tr, h, 1)[0], 'SURVIVED'); assert.equal(L.verdict(tr, h, 16)[0], 'MAYBE JUST LUCK');
});
test('buying near-certainties without a loss yet is not called riskless', () => {
  const t = Array.from({ length: 40 }, () => ({ qty: 100, px: 0.95, got: 1, win: true, fees: 0.3, pnl: 4.7 })); assert.ok(L.stats(t).z < 2);
});
test('limit orders: fills follow the tape, cost no fee, and strict is a subset of hopeful', () => {
  const go = maker => L.backtest(data, L.byId.coin, {}, { ...L.ASSUME, maker, wait: 3 }), s = go(1), h = go(2), H = new Set(h.map(x => x.close));
  assert.ok(s.length > 100 && s.length < h.length && s.every(x => H.has(x.close))); assert.equal(h.length + h.missed.length, s.length + s.missed.length);
  for (const x of s) {
    const q = data.find(d => d.close === x.close).q; assert.equal(x.fees, 0); near(x.px, x.side === 'yes' ? q[0][0] / 1000 : 1 - q[0][1] / 1000);
    assert.ok(q.slice(1, 4).some(z => z && z[2] != null && (x.side === 'yes' ? z[2] < q[0][0] : z[3] > q[0][1])));
  }
});
test('a limit order cannot fill on trades from before it was placed', () => {
  const xs = data[0].xs, q = Array(15).fill([500, 510, 505, 505]); q[0] = [500, 510, 100, 900];
  assert.equal(L.backtest([{ close: 900, strike: 1, res: 1, q, xs }], L.byId.up, {}, { ...L.ASSUME, maker: 2 }).length, 0);
});
