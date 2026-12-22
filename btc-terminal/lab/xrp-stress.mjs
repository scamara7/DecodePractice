// Tries to break the two frozen XRP models: worse fills, single rules, single weeks, and a random-strategy yardstick.
import { readFile, writeFile } from 'node:fs/promises';
import * as C from './arena-core.mjs';
import { load } from './xrp.mjs';
const F = JSON.parse(await readFile(new URL('xrp-frozen.json', import.meta.url))), exam = await load(true), rest = await load(false), T1 = Date.parse('2026-11-02T00:00Z') / 1000, xrp = d => C.only(d, d.coins.indexOf('XRP')), out = {}, f = e => ({ n: e.n, 'ROI %': +(e.roi * 100).toFixed(1), z: +e.z.toFixed(2) });
for (const n of ['champion', 'trained']) {
  const a = xrp(C.build(exam, { late: true, cuts: F[n].cuts })), b = xrp(C.build(rest, { late: true, cuts: F[n].cuts })), g = Int32Array.from(F[n].g), A = C.scorer(a), B = C.scorer(b), oct = Math.round((T1 - b.first) / 900), rows = {}, go = (s, g, x, y) => f(s.edge(s.trades(g, x, y)));
  rows['Oct 3-23 as tested'] = go(A, g, 0, a.slots); rows['Oct 24-Nov 1'] = go(B, g, 0, oct); rows['Nov 2-Dec 22 (practice)'] = go(B, g, oct, b.slots);
  for (let w = 0; w < 3; w++) rows[`Oct 3-23, week ${w + 1}`] = go(A, g, w * 672, Math.min(a.slots, (w + 1) * 672));
  for (const c of [0, 1]) if (g[0] > 1) { const h = g.slice(); h[0] = 1; h.set(g.subarray(C.CL + c * C.CLEN, C.CL + (c + 1) * C.CLEN), C.CL); rows[`Oct 3-23, rule ${c + 1} alone`] = go(A, h, 0, a.slots); }
  { const h = g.slice(); h[3] ^= 1; rows['Oct 3-23, market orders'] = go(A, h, 0, a.slots); }
  for (const w of [0.01, 0.02]) { const t = A.trades(g, 0, a.slots); for (let i = 0; i < t.n; i++) t.px[i] += w; rows[`Oct 3-23, paying ${w * 100}c more`] = f(A.edge(t)); }
  // Random late-window strategies of similar activity and price, as a yardstick for luck on the same weeks.
  const r = C.rng(31), me = A.edge(A.trades(g, 0, a.slots)), h = new Int32Array(C.G); let k = 0, better = 0, s = 0, tries = 0; while (k < 4000 && tries++ < 400000) { C.random(h, r, 1); h[3] = g[3]; const e = A.edge(A.trades(h, 0, a.slots)); if (e.n < me.n / 2 || e.n > me.n * 2 || Math.abs(e.avg - me.avg) > 0.12) continue; k++; s += e.roi; if (e.z >= me.z) better++; }
  rows['random look-alikes, average'] = { n: k, 'ROI %': +(s / k * 100).toFixed(1), z: NaN }; out[n] = { rows, luck: better / k }; console.log(n); console.table(rows); console.log('random look-alikes doing as well:', (better / k * 100).toFixed(1) + '%');
}
const p = new URL('../public/xrp.json', import.meta.url), x = JSON.parse(await readFile(p)); x.stress = out; await writeFile(p, JSON.stringify(x));
