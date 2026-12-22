// THE CLOSER: buy the leader with 5 to 3 minutes left, earlier only after a big move.
//   node lab/closer.mjs tune    tries every setting on data/ and freezes the best in lab/closer-frozen.json
//   node lab/closer.mjs exam    scores the frozen setting, and the plain rule as described, once on data/old/
import { readFile, writeFile } from 'node:fs/promises';
import * as L from '../public/strats.js';
import * as C from './arena-core.mjs';
const [what = 'tune'] = process.argv.slice(2), COINS = ['BTC', 'ETH', 'SOL', 'XRP', 'DOGE', 'BNB', 'HYPE', 'ZEC', 'NEAR'], S = L.byId.closer, at = p => new URL(p, import.meta.url), frozen = at('closer-frozen.json');
const load = async (dir, span) => Promise.all(COINS.map(async c => { const h = JSON.parse(await readFile(at(`../data/${dir}${c}.json`))); h.markets = h.markets.filter(m => m[4].some(q => q)); if (span) h.markets = h.markets.filter(m => m[0] > span[0] && m[0] <= span[1]); return { c, h, d: L.prepare(h) }; }));
export function pooled(sets, params, maker, only) {
  const t = sets.filter(s => !only || s.c === only).flatMap(({ c, h, d }) => { const vol = new Map(h.markets.map(m => [m[0], m[5]])); return L.backtest(d, S, params, { ...L.ASSUME, tick: 1, maker }).map(x => ({ ...x, c, cap: Math.floor(vol.get(x.close)[x.i - 1] * C.MAX_SHARE) })); }).sort((a, b) => a.close - b.close || a.i - b.i);
  // Coins move together: the error bar treats each 15-minute slot as one bet, never tighter than prices imply.
  const n = t.length, pnl = t.reduce((s, x) => s + x.pnl, 0), m = pnl / (n || 1), slot = new Map(); let imp = 0; for (const x of t) { slot.set(x.close, (slot.get(x.close) || 0) + x.pnl - m); imp += 1e4 * x.px * (1 - x.px); }
  const v = Math.max(imp, [...slot.values()].reduce((s, x) => s + x * x, 0)), cost = t.reduce((s, x) => s + 100 * x.px + x.fees, 0); return { t, n, pnl, roi: cost ? pnl / cost : 0, z: v ? pnl / Math.sqrt(v) : 0, win: n ? t.filter(x => x.win).length / n : 0, avg: n ? t.reduce((s, x) => s + x.px, 0) / n : 0 };
}
const first = Infinity;
export function bank(r, maker, paths = 1400) { // $1,400 trying for $30,000 in 30 days, best bet size chosen by the caller
  const s0 = Math.min(first, ...r.t.map(x => x.close)), T = { n: r.n, slot: r.t.map(x => (x.close - s0) / 900), px: r.t.map(x => x.px), win: r.t.map(x => +x.win), cap: r.t.map(x => x.cap) }, slots = (r.t.at(-1).close - s0) / 900 + 1, sc = C.scorer({ A: 1, slots: 1, words: 1 });
  return C.SIZES.map((size, i) => { const g = new Int32Array(C.G); g[3] = maker ? 1 : 0; g[4] = i; const b = sc.bankrolls(g, T, 0, slots, paths, 77, true), e = b.ends.sort((a, c) => a - c); let E = C.START; const real = [E]; for (let d = 0, k = 0; d < slots; d += 96) { let j = k; while (j < T.n && T.slot[j] < d + 96) j++; E = sc.play(T, k, j, E, size, g[3]); real.push(Math.round(E)); k = j; } return { size, hit: b.hit, bust: b.bust, median: Math.round(e[paths >> 1]), real }; });
}
const show = (n, r) => ({ rule: n, trades: r.n, 'win %': +(r.win * 100).toFixed(2), 'paid ¢': +(r.avg * 100).toFixed(2), 'ROI %': +(r.roi * 100).toFixed(2), z: +r.z.toFixed(2) });
const lead = sets => Array.from({ length: 14 }, (_, k) => { const i = k + 1; let n = 0, w = 0, a = 0, e = 0; for (const { d } of sets) for (const m of d) { const x = m.xs[i - 1]; if (!x || x.bid + x.ask === 1) continue; const yes = x.bid + x.ask > 1, p = yes ? x.ask : 1 - x.bid; if (p >= 0.999) continue; const win = yes === !!m.res; n++; w += win; a += p; e += win - p - 0.07 * p * (1 - p); } return { left: 15 - i, n, win: w / n, paid: a / n, edge: e / n }; });
if (process.argv[1]?.endsWith('closer.mjs')) {
  const plain = L.defaults(S);
  if (what === 'tune') {
    const sets = await load(''), out = [];
    // Fast copy of the rule for the search; the winner is re-scored with the real backtester below.
    const flat = sets.flatMap(({ d, h }) => d.map(m => ({ close: m.close, res: m.res, q: m.q, s: m.xs.map((x, k) => { if (!x) return null; const yes = x.bid + x.ask > 1, j = x.jump(3), px = yes ? x.ask : 1 - x.bid; let f = 0; for (let u = k + 1; u <= Math.min(14, k + 3); u++) { const z = m.q[u]; if (z && z[2] != null && (yes ? z[2] < m.q[k][0] : z[3] > m.q[k][1])) f = 1; } return { px, bid: yes ? x.bid : 1 - x.ask, j: j == null ? -1 : yes ? j : -j, win: +(yes === !!m.res), f }; }) }))).sort((a, b) => a.close - b.close);
    for (const maker of [0, 1]) for (const a of [3, 4, 5, 6, 7]) for (let b = 1; b <= Math.min(a, 5); b++) for (const c of [50, 60, 70, 80, 90, 95, 98]) for (const d of [80, 90, 95, 98, 99, 99.5]) { if (d <= c) continue; for (const mv of [0, 15, 20, 30, 40]) {
      let n = 0, pnl = 0, imp = 0, cost = 0, sq = 0, cur = 0, close = 0; for (const m of flat) { if (m.close !== close) { sq += cur * cur; cur = 0; close = m.close; } for (let k = 0; k < 15 - b; k++) { const x = m.s[k]; if (!x || x.px < c / 100 || x.px > d / 100) continue; const left = 14 - k; if (left > a && !(mv && x.j >= mv / 100 - 1e-9)) continue; const p = maker ? x.bid : x.px + (x.px > 0.9 || x.px < 0.1 ? 0.001 : 0.01); if (p >= 0.999) continue; if (maker && !x.f) break; const fee = maker ? 0 : 0.07 * p * (1 - p), e = x.win - p - fee; n++; pnl += e; cur += e; cost += p + fee; imp += p * (1 - p); break; } } sq += cur * cur;
      if (n >= 300) out.push({ maker, params: { a, b, c, d, m: mv }, n, roi: pnl / cost, z: pnl / Math.sqrt(Math.max(imp, sq)) });
    } }
    out.sort((x, y) => y.z - x.z); console.log(out.length, 'settings tried; in profit:', out.filter(x => x.roi > 0).length); console.table(out.slice(0, 8).map(x => ({ order: x.maker ? 'limit' : 'market', ...x.params, n: x.n, 'ROI %': +(x.roi * 100).toFixed(2), z: +x.z.toFixed(2) })));
    const best = out[0], r = pooled(sets, best.params, best.maker), sizes = bank(r, best.maker, 400).sort((x, y) => y.hit - x.hit || y.median - x.median);
    console.table([show('as you said it, market', pooled(sets, plain, 0)), show('as you said it, limit', pooled(sets, plain, 1)), show('best tuned', r)]); console.log('bet size', sizes[0].size, 'practice hit rate', sizes[0].hit, 'median', sizes[0].median);
    await writeFile(frozen, JSON.stringify({ params: best.params, maker: best.maker, size: sizes[0].size, tried: out.length, profitable: out.filter(x => x.roi > 0).length, practice: { n: r.n, roi: r.roi, z: r.z, win: r.win, avg: r.avg, hit: sizes[0].hit, median: sizes[0].median }, plain: [0, 1].map(k => { const { t, ...q } = pooled(sets, plain, k); return q; }), lead: lead(sets) }, null, 1) + '\n');
  } else {
    // Two sealed stretches. The first was scored first; the second had to come from Kalshi's slow archive.
    const f = JSON.parse(await readFile(frozen)), strip = ({ t, ...q }) => q, T = d => Date.parse(d) / 1000, spans = { first: [T('2026-10-23T23:45Z'), 1e11], second: [0, T('2026-10-23T23:45Z')] }, out = {};
    const score = sets => { const r = pooled(sets, f.params, f.maker), ps = [0, 1].map(k => pooled(sets, plain, k)), all = bank(r, f.maker), b = all.find(x => x.size === f.size); return { exam: { ...strip(r), ...b, coins: Object.fromEntries(COINS.map(c => [c, strip(pooled(sets, f.params, f.maker, c))])) }, sizes: all.map(({ real, ...x }) => ({ ...x, end: real.at(-1) })), examPlain: ps.map(strip), examLead: lead(sets), from: sets[0].d[0].close, to: sets[0].d.at(-1).close, contracts: sets.reduce((s, x) => s + x.d.length, 0), rows: [show('as you said it, market', ps[0]), show('as you said it, limit', ps[1]), show('frozen tuned', r)] }; };
    for (const [k, span] of [...Object.entries(spans), ['both', null]]) { const sets = await load('old/', span); if (!sets[0].d.length) continue; const { rows, ...x } = score(sets); out[k] = x; console.log(k, new Date(x.from * 1e3).toISOString().slice(0, 10), new Date(x.to * 1e3).toISOString().slice(0, 10), x.contracts); console.table(rows); console.table(x.sizes); }
    await writeFile(at('../public/closer.json'), JSON.stringify({ ...f, ...out.both, first: out.first?.exam, second: out.second?.exam }));
  }
}
