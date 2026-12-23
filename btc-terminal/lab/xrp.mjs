// Training camp for XRP only. Signals come from XRP and BTC. Entries follow the late-window rule in arena-core.mjs.
//   node lab/xrp.mjs freeze   saves the late tournament's XRP champion to lab/xrp-frozen.json
//   node lab/xrp.mjs walk     walk-forward: train on the past, trade the next stretch, five times, two ways of scoring
//   node lab/xrp.mjs train    eight tournaments of 131,072 on Oct 24 to Dec 22; freezes the best as "trained"
//   node lab/xrp.mjs exam     scores everything frozen on Oct 3 to 23, which no training ever reads
//   node lab/xrp.mjs year     the same frozen rules on Apr 1 to Oct 2, from bars rebuilt out of the trades (first: python3 lab/quant/bars.py)
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import * as C from './arena-core.mjs';

const at = p => new URL(p, import.meta.url), SPLIT = Date.parse('2026-10-23T23:45Z') / 1000, BLOCKS = 4;
// "steady": profit per unit of risk in four separate stretches, mean minus spread, so one lucky week cannot win.
export function steady(s, g, from, to, min) {
  const T = s.trades(g, from, to); if (T.n < min) return -9; const z = []; let i = 0;
  for (let b = 1; b <= BLOCKS; b++) { const end = from + (to - from) * b / BLOCKS; let p = 0, v = 0, q = 0; for (; i < T.n && T.slot[i] < end; i++) { const x = T.px[i], e = T.win[i] - x - (T.maker ? 0 : 0.07 * x * (1 - x)); p += e; v += x * (1 - x); q += e * e; } z.push(p / Math.sqrt(Math.max(v, q, 0.5))); }
  const m = z.reduce((a, b) => a + b) / BLOCKS; return m - Math.sqrt(z.reduce((a, b) => a + (b - m) ** 2, 0) / BLOCKS);
}
if (!isMainThread) {
  const { d, pop, fit } = workerData, s = C.scorer(d);
  parentPort.on('message', ({ a, b, from, to, paths, seed, min, how }) => { for (let i = a; i < b; i++) { const g = pop.subarray(i * C.G, (i + 1) * C.G); fit[i] = how === 'steady' ? steady(s, g, from, to, min) : s.score(g, from, to, paths, seed, min)[0]; } parentPort.postMessage(0); });
}
const share = (T, n) => new T(new SharedArrayBuffer(n * T.BYTES_PER_ELEMENT));
function camp(d, size) {
  const pop = share(Int32Array, size * C.G), fit = share(Float64Array, size), nw = os.availableParallelism(), ws = Array.from({ length: nw }, () => new Worker(new URL(import.meta.url), { workerData: { d, pop, fit } })), g = i => pop.subarray(i * C.G, (i + 1) * C.G), main = C.scorer(d);
  const score = (n, o) => new Promise((ok, no) => { const step = Math.ceil(n / nw / 16); let next = 0, busy = 0; const feed = w => { if (next >= n) { if (!busy) ok(); return; } busy++; const a = next; next = Math.min(n, a + step); w.once('message', () => { busy--; feed(w); }); w.postMessage({ a, b: next, ...o }); }; ws.forEach(w => { w.removeAllListeners('error'); w.once('error', no); feed(w); }); });
  // One tournament on slots [0, end): evolve on the first 3/4 (or `evo`), judge the last 64 on the rest.
  async function run(seed, end, how, seeds = [], evo = 0.75) {
    const r = C.rng(seed), cut = Math.floor(end * evo); for (let i = 0; i < size; i++) C.random(g(i), r, 1, i % 4 === 0); seeds.forEach((x, i) => g(i).set(x));
    for (let n = size, k = 0; n > 1; k++) { const judge = n <= 64; await score(n, { from: judge ? cut : 0, to: judge ? end : cut, paths: Math.min(1400, 4 * 2 ** k), seed: 9000 + k, min: judge ? 15 : 40, how }); const keep = Array.from({ length: n }, (_, i) => i).sort((a, b) => fit[b] - fit[a]).slice(0, n / 2).map(i => g(i).slice()), q = Math.max(1, n / 4); keep.forEach((x, i) => { if (i >= q) C.modify(x, keep[Math.floor(r() * q)], r, 1); g(i).set(x); }); n /= 2; }
    const x = g(0).slice(); if (how === 'steady') { let best = -9; for (let i = 0; i < C.SIZES.length; i++) { const y = x.slice(); y[4] = i; const b = main.bankrolls(y, main.trades(y, 0, end), 0, end, 700, 5, false); if (b.prog > best) { best = b.prog; x[4] = i; } } } return x;
  }
  return { run, main, stop: () => Promise.all(ws.map(w => w.terminate())) };
}
const read = async p => JSON.parse(await readFile(at(p)));
// One file per coin for [Oct 24, Dec 22] (training) or [Oct 3, Oct 23] (exam).
export async function load(exam) {
  const out = {}; for (const c of ['BTC', 'XRP']) { const o = await read(`../data/old/${c}.json`), n = await read(`../data/${c}.json`), quoted = m => m[4].some(q => q);
    if (exam) { out[c] = { ...o, markets: o.markets.filter(m => m[0] <= SPLIT && quoted(m)) }; continue; }
    const btc = o.btc.slice(), gap = (n.t0 - o.t0) / 60; n.btc.forEach((v, i) => { if (v != null || btc[gap + i] == null) btc[gap + i] = v; }); for (let i = 0; i < btc.length; i++) btc[i] ??= null;
    const seen = new Map([...o.markets.filter(m => m[0] > SPLIT && quoted(m)), ...n.markets].map(m => [m[0], m])); out[c] = { t0: o.t0, btc, markets: [...seen.values()].sort((a, b) => a[0] - b[0]) }; }
  return out;
}
const only = d => C.only(d, d.coins.indexOf('XRP')), pct = x => (x * 100).toFixed(1) + '%', day = s => new Date(s * 1000).toISOString().slice(0, 10), frozen = at('xrp-frozen.json');
const pull = (T, tag) => Array.from({ length: T.n }, (_, i) => { const p = T.px[i]; return { slot: T.slot[i], p, win: T.win[i], e: T.win[i] - p - (T.maker ? 0 : 0.07 * p * (1 - p)), tag }; });
const sum = t => { const by = new Map(); let c = 0, e = 0, v = 0, w = 0; for (const x of t) { by.set(x.slot, (by.get(x.slot) || 0) + x.e); e += x.e; c += x.p; v += x.p * (1 - x.p); w += x.win; } const s = [...by.values()].reduce((a, x) => a + x * x, 0); return { n: t.length, roi: c ? e / c : 0, z: e / Math.sqrt(Math.max(v, s) || 1), win: w / (t.length || 1), avg: c / (t.length || 1) }; };
const what = isMainThread && process.argv[1]?.endsWith('xrp.mjs') ? process.argv[2] : null, SIZE = Number(process.argv[3] || 131072);
if (what === 'freeze') {
  const files = {}; for (const c of ['BTC', 'ETH', 'SOL', 'XRP', 'DOGE', 'BNB', 'HYPE', 'ZEC', 'NEAR']) files[c] = await read(`../data/${c}.json`);
  const d = C.build(files, { late: true, evolve: 0.7 }), x = only(d), k = camp(x, 131072), g = await k.run(1004, x.slots, 'goal', [], 0.7), model = C.describe(g, x), was = (await read('../public/arena-late.json')).events.find(e => e.event === 'XRP' && !e.scrambled).model; await k.stop();
  if (JSON.stringify(model) !== JSON.stringify(was)) throw new Error('did not reproduce the champion: ' + JSON.stringify(model)); await writeFile(frozen, JSON.stringify({ champion: { g: [...g], cuts: d.cuts, model } })); console.log('frozen', JSON.stringify(model));
}
if (what === 'walk') {
  const files = await load(false), out = { goal: [], steady: [], goalScrambled: [], steadyScrambled: [] }, folds = [0.5, 0.6, 0.7, 0.8, 0.9], SEEDS = [1, 2], rows = [];
  for (const scramble of [0, 777]) for (const f of folds) {
    const d = only(C.build(files, { late: true, scramble, evolve: f })), a = Math.floor(d.slots * f), b = Math.min(d.slots, Math.floor(d.slots * (f + 0.1))), k = camp(d, SIZE);
    for (const how of ['goal', 'steady']) for (const s of SEEDS) { const g = await k.run(s * 100 + f * 10, a, how), t = pull(k.main.trades(g, a, b), s), key = how + (scramble ? 'Scrambled' : ''); out[key].push(...t); const q = sum(t), tr = k.main.edge(k.main.trades(g, 0, a)); rows.push({ how: key, seed: s, from: day(d.first + a * 900), practice: pct(tr.roi), n: q.n, next: pct(q.roi), z: +q.z.toFixed(2) }); console.log(JSON.stringify(rows.at(-1))); } await k.stop();
  }
  const res = Object.fromEntries(Object.entries(out).map(([k, t]) => [k, { ...sum(t), seeds: SEEDS.map(s => sum(t.filter(x => x.tag === s))) }])); console.log(JSON.stringify(res, null, 1)); await writeFile(at('../data/xrp-walk.json'), JSON.stringify({ rows, res }));
}
if (what === 'train') {
  const F = await read('xrp-frozen.json'), how = process.argv[4] || 'steady', b = C.build(await load(false), { late: true, evolve: 1 }), d = only(b), k = camp(d, SIZE), cand = [];
  for (let s = 1; s <= 8; s++) { const g = await k.run(5000 + s, d.slots, how, cand.map(x => x.g)), e = k.main.edge(k.main.trades(g, 0, d.slots)); cand.push({ g, s: steady(k.main, g, 0, d.slots, 40), e }); console.log(s, cand.at(-1).s.toFixed(2), e.n, pct(e.roi), e.z.toFixed(2), JSON.stringify(C.describe(g, d))); } await k.stop();
  cand.sort((x, y) => y.s - x.s); const w = cand[0]; F.trained = { g: [...w.g], cuts: b.cuts, model: C.describe(w.g, d), how, tried: 8 * SIZE, train: w.e, steady: w.s, from: d.first, to: d.first + (d.slots - 1) * 900 }; await writeFile(frozen, JSON.stringify(F)); console.log('frozen', JSON.stringify(F.trained.model));
}
if (what === 'exam') {
  const F = await read('xrp-frozen.json'), files = await load(true), out = {}; for (const n of ['champion', 'trained']) { if (!F[n]) continue; const d = only(C.build(files, { late: true, cuts: F[n].cuts })), s = C.scorer(d), g = Int32Array.from(F[n].g), T = s.trades(g, 0, d.slots), e = s.edge(T), b = s.bankrolls(g, T, 0, d.slots, 1400, 4242, true); let E = C.START, i = 0; const real = [E]; for (let q = 0; q < d.slots; q += 96) { let j = i; while (j < T.n && T.slot[j] < q + 96) j++; E = s.play(T, i, j, E, C.SIZES[g[4]], g[3]); real.push(Math.round(E)); i = j; } out[n] = { ...e, hit: b.hit, bust: b.bust, median: Math.round(b.ends.sort((x, y) => x - y)[700]), real, model: F[n].model, train: F[n].train }; console.log(n, day(d.first), day(d.first + d.slots * 900), 'slots', d.slots, JSON.stringify({ ...out[n], model: 0 })); }
  let walk = null; try { walk = await read('../data/xrp-walk.json'); } catch { /* optional */ } await writeFile(at('../public/xrp.json'), JSON.stringify({ ...out, walk, tried: F.trained?.tried, from: files.XRP.markets[0][0], to: files.XRP.markets.at(-1)[0], contracts: files.XRP.markets.length }));
}
if (what === 'year') {
  const F = await read('xrp-frozen.json'), A = Date.parse('2026-04-01T00:15Z') / 1000, Z = Date.parse('2026-10-03T00:00Z') / 1000, files = {}, out = await read('../public/xrp.json'), month = s => new Date(s * 1000 - 1000).toISOString().slice(0, 7);
  for (const c of ['BTC', 'XRP']) { const o = await read(`../data/year/${c}.bars.json`); files[c] = { ...o, markets: o.markets.filter(m => m[0] >= A && m[0] <= Z && m[4].some(q => q)) }; }
  out.year = { from: A, to: Z, contracts: files.XRP.markets.length };
  for (const n of ['champion', 'trained']) {
    const d = only(C.build(files, { late: true, cuts: F[n].cuts })), s = C.scorer(d), t = pull(s.trades(Int32Array.from(F[n].g), 0, d.slots), n), by = {}; for (const x of t) (by[month(d.first + x.slot * 900)] ||= []).push(x);
    out.year[n] = { ...sum(t), months: Object.entries(by).filter(([k]) => k < '2026-10').map(([k, v]) => { const q = sum(v); return { month: k, n: q.n, roi: q.roi, z: q.z }; }) }; console.log(n, JSON.stringify(out.year[n]));
  }
  await writeFile(at('../public/xrp.json'), JSON.stringify(out));
}
