import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../lab/arena-core.mjs';

// Made-up markets: random-walk coins, quotes from the toy model.
import { probAbove } from '../public/ta.js';
function fake(seed, days = 14) {
  const r = C.rng(seed), gauss = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(6.283185 * r()), t0 = 1.79e9 - 1.79e9 % 86400, n = days * 1440 + 200, btc = [100]; while (btc.length < n) btc.push(btc.at(-1) * Math.exp(0.0006 * gauss()));
  const markets = []; for (let c = t0 + 200 * 60 + 900 - (200 * 60) % 900; (c - t0) / 60 < n; c += 900) { const at = s => btc[(s - 60 - t0) / 60], K = at(c - 900), q = [], v = []; for (let i = 1; i <= 15; i++) { const p = Math.min(0.98, Math.max(0.02, probAbove(at(c - 900 + i * 60), K, 0.0006 * Math.sqrt(525600), 900 - i * 60))), b = Math.max(1, Math.round(p * 1000) - 5); q.push([b, b + 10, b - 8, b + 18]); v.push(5000 + Math.floor(r() * 9000)); } markets.push([c, K, at(c) >= K ? 1 : 0, 1, q, v]); }
  return { t0, btc, markets };
}
const files = { AAA: fake(1), BBB: fake(2), CCC: fake(3) }, d = C.build(files), S = C.scorer(d), ALL = 7, W = 14 * d.A * 2;
const has = (f, b, i) => d.le[(f * C.BINS + b) * d.words + (i >>> 5)] >>> (i & 31) & 1;

test('fast bitset scan matches a plain loop', () => {
  const r = C.rng(5), g = new Int32Array(C.G); let total = 0;
  for (let n = 0; n < 60; n++) {
    C.random(g, r, ALL, n % 5 === 0); if (n % 2) C.modify(g, g.slice(), r, ALL);
    const from = 100, to = 900, fires = i => { for (let c = 0; c < g[0]; c++) { const o = C.CL + c * C.CLEN; let ok = true; for (let k = 0; k < g[o]; k++) { const [f, op, b] = g.subarray(o + 1 + k * 3, o + 4 + k * 3); ok &&= !!has(f, C.BINS - 1, i) && !!has(f, b, i) === !op; } if (ok) return true; } return false; }, want = [];
    for (let s = from; s < to; s++) { const seen = new Set(); for (let i = s * W; i < (s + 1) * W; i++) { const a = (i >> 1) % d.A, no = i & 1, p = g[3] ? d.bid[i] : d.px[i]; if (!(g[1] >> a & 1) || seen.has(a) || (g[2] === 1 && no) || (g[2] === 2 && !no) || !fires(i) || fires(i ^ 1) || !(p > 0.001 && p < 0.995) || d.cap[i] < 1) continue; seen.add(a); if (g[3] && !d.fill[i]) continue; want.push([s, a, d.win[i], p]); } }
    const T = S.trades(g, from, to), got = Array.from({ length: T.n }, (_, i) => [T.slot[i], T.coin[i], T.win[i], T.px[i]]); assert.deepEqual(got, want); total += T.n;
  }
  assert.ok(total > 1000);
});
test('signals cannot see the future', () => {
  const f = structuredClone(files), t = 6; for (const c of Object.keys(f)) { const m = f[c].markets.at(-1), at = m[0] - 900 + t * 60; m[2] = 1 - m[2]; for (let i = t; i < 15; i++) { m[4][i] = [10, 20, 5, 990]; m[5][i] = 1; } for (let i = (at - f[c].t0) / 60; i < f[c].btc.length; i++) f[c].btc[i] = 1; }
  const e = C.build(f), lo = (d.slots - 1) * W, hi = lo + t * d.A * 2; assert.equal(e.N, d.N);
  for (let k = 0; k < C.FEATURES.length * C.BINS; k++) for (let i = lo; i < hi; i++) assert.equal(d.le[k * d.words + (i >>> 5)] >>> (i & 31) & 1, e.le[k * d.words + (i >>> 5)] >>> (i & 31) & 1, C.FEATURES[Math.floor(k / C.BINS)][0]);
});
test('a fair game reaches the goal about start/goal of the time, and fees only make it worse', () => {
  const r = C.rng(9), n = 6000, T = { n, slot: Int32Array.from({ length: n }, (_, i) => i), px: new Float64Array(n).fill(0.5), win: Uint8Array.from({ length: n }, () => r() < 0.5 ? 1 : 0), cap: new Int32Array(n).fill(1e6) }, g = new Int32Array(C.G); g[4] = 8; g[3] = 1;
  const odds = maker => { let hit = 0; const N = 4000; for (let i = 0; i < N; i++) { const q = { ...T, win: Uint8Array.from({ length: 400 }, () => r() < 0.5 ? 1 : 0) }; hit += S.play(q, 0, 400, C.START, 0.5, maker) >= C.GOAL; } return hit / N; };
  const fair = odds(1), taxed = odds(0); assert.ok(fair > 0.02 && fair < 0.06, 'fair ' + fair); assert.ok(taxed < fair);
});
test('money adds up over one slot, and size respects the volume cap', () => {
  const T = { n: 2, slot: [0, 0], px: [0.4, 0.5], win: [1, 0], cap: [100, 1e6] }; // half of 1400 each: 100 (capped) at 40c, 1319 at 50c
  const cash1 = 1400 - 40 - 1.68, q2 = Math.floor(Math.min(700, cash1 / 1.03) / 0.5), want = cash1 - q2 * 0.5 - Math.ceil(7 * q2 * 0.25 - 1e-9) / 100 + 100;
  assert.ok(Math.abs(S.play(T, 0, 2, 1400, 0.5, 0) - want) < 1e-6);
});
test('modified genomes stay valid', () => {
  const r = C.rng(3), g = new Int32Array(C.G), m = new Int32Array(C.G); C.random(m, r, ALL); C.random(g, r, ALL);
  for (let n = 0; n < 20000; n++) { C.modify(g, m, r, ALL); assert.ok(g[0] >= 1 && g[0] <= 2 && g[1] >= 1 && g[1] <= ALL && g[2] <= 2 && g[4] < C.SIZES.length); for (let c = 0; c < g[0]; c++) { const o = C.CL + c * C.CLEN; assert.ok(g[o] >= 1 && g[o] <= 4); for (let k = 0; k < g[o]; k++) assert.ok(g[o + 1 + k * 3] < C.FEATURES.length && g[o + 2 + k * 3] <= 1 && g[o + 3 + k * 3] >= 0 && g[o + 3 + k * 3] <= C.BINS - 2); } }
});
test('a one-coin cut gives the same trades as masking the full set', () => {
  const r = C.rng(8), g = new Int32Array(C.G), o = C.scorer(C.only(d, 1)); let n = 0;
  for (let k = 0; k < 40; k++) { C.random(g, r, ALL); g[1] = 2; const a = S.trades(g, 50, 800), x = [...a.slot.slice(0, a.n), ...a.px.slice(0, a.n), ...a.win.slice(0, a.n)]; g[1] = 1; const b = o.trades(g, 50, 800); assert.deepEqual([...b.slot.slice(0, b.n), ...b.px.slice(0, b.n), ...b.win.slice(0, b.n)], x); n += b.n; } assert.ok(n > 500);
});
