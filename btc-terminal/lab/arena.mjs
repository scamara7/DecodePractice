// 131,072 strategies enter, one leaves. Each round the worse half is cut, the top quarter stays as it is and the
// quarter in between is modified. See arena-core.mjs for the rules of play.
// Usage: node lab/arena.mjs [COIN|ALL|EACH=EACH] [population=131072] [seed=1] [late]      writes public/arena.json
// late: entries only with 5 to 3 minutes left unless something moved. Learns from all of data/, sits its exam on
// data/old/ (node lab/fetch.mjs 30 old), and writes public/arena-late.json.
// ARENA_DATA=dir reads other data; ARENA_PLANT=0.12 hides a fake edge to prove the search can find one (writes nothing).
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import os from 'node:os';
import { pathToFileURL } from 'node:url';
import * as C from './arena-core.mjs';

if (!isMainThread) {
  const { d, pop, fit, hit } = workerData, s = C.scorer(d);
  parentPort.on('message', ({ a, b, from, to, paths, seed, min }) => { for (let i = a; i < b; i++) [fit[i], hit[i]] = s.score(pop.subarray(i * C.G, (i + 1) * C.G), from, to, paths, seed, min); parentPort.postMessage(0); });
} else {
  const [who = 'EACH', P = 131072, seed = 1, mode = ''] = process.argv.slice(2), size = Number(P), dir = process.env.ARENA_DATA ? pathToFileURL(process.env.ARENA_DATA + '/') : new URL('../data/', import.meta.url), plant = Number(process.env.ARENA_PLANT || 0), files = {}, older = {}, late = mode === 'late', [EVO, JUD] = late ? [0.7, 1] : [C.EVOLVE, C.JUDGE];
  if (!(size >= 4 && Number.isInteger(Math.log2(size)))) throw new Error('population must be a power of two');
  const order = ['BTC', 'ETH', 'SOL', 'XRP', 'DOGE', 'BNB', 'HYPE', 'ZEC', 'NEAR'], have = (await readdir(dir)).map(f => f.replace('.json', '')); for (const c of order) if (have.includes(c)) files[c] = JSON.parse(await readFile(new URL(c + '.json', dir)));
  if (late) for (const c of Object.keys(files)) { const o = older[c] = JSON.parse(await readFile(new URL(`old/${c}.json`, dir))); o.markets = o.markets.filter(m => m[4].some(q => q)); } // contracts without quotes would count as empty days
  const events = who === 'EACH' ? ['ALL', ...Object.keys(files)] : [who], share = (T, n) => new T(new SharedArrayBuffer(n * T.BYTES_PER_ELEMENT)), pct = x => (x * 100).toFixed(1) + '%', all = [];
  for (const scramble of [0, 777]) {
    const full = C.build(files, { scramble, plant, late, evolve: EVO }), fullX = late ? C.build(older, { scramble, plant, late, cuts: full.cuts }) : full;
    for (const ev of events) {
    if (ev !== 'ALL' && !files[ev]) throw new Error('no data for ' + ev);
    const d = ev === 'ALL' ? full : C.only(full, full.coins.indexOf(ev)), dx = !late ? d : ev === 'ALL' ? fullX : C.only(fullX, fullX.coins.indexOf(ev)), pop = share(Int32Array, size * C.G), fit = share(Float64Array, size), hit = share(Float64Array, size), nw = os.availableParallelism(), workers = Array.from({ length: nw }, () => new Worker(new URL(import.meta.url), { workerData: { d, pop, fit, hit } })), main = C.scorer(d), judgeX = late ? C.scorer(dx) : main;
    const score = (n, o) => new Promise((ok, no) => { const step = Math.max(1, Math.ceil(n / nw / 16)); let next = 0, busy = 0; const feed = w => { if (next >= n) { if (!busy) ok(); return; } busy++; const a = next; next = Math.min(n, a + step); w.once('message', () => { busy--; feed(w); }); w.postMessage({ a, b: next, ...o }); }; workers.forEach(w => { w.removeAllListeners('error'); w.once('error', no); feed(w); }); });
    const cut1 = Math.floor(d.slots * EVO), cut2 = Math.floor(d.slots * JUD), x0 = late ? 0 : cut2;
      const t0 = Date.now(), r = C.rng(Number(seed) * 1000 + events.indexOf(ev)), mask = (1 << d.A) - 1, at = i => pop.subarray(i * C.G, (i + 1) * C.G), rounds = [];
      for (let i = 0; i < size; i++) C.random(at(i), r, mask, i % 4 === 0);
      let n = size, idx, last;
      for (let k = 0; n > 1; k++) {
        const judge = n <= 64, paths = Math.min(1400, 4 * 2 ** k), [from, to] = judge ? [cut1, cut2] : [0, cut1];
        await score(n, { from, to, paths, seed: 9000 + k, min: judge ? 15 : 40 });
        idx = Array.from({ length: n }, (_, i) => i).sort((a, b) => fit[b] - fit[a]); const ok = idx.filter(i => fit[i] > -9);
        rounds.push({ n, paths, judge, best: hit[idx[0]], median: ok.length ? hit[ok[ok.length >> 1]] : 0, survivors: ok.length });
        const keep = idx.slice(0, n / 2).map(i => at(i).slice()); if (n === 64) last = keep.slice(0, 16).map(g => g.slice());
        const q = Math.max(1, n / 4); keep.forEach((g, i) => { if (i >= q) C.modify(g, keep[Math.floor(r() * q)], r, mask); at(i).set(g); }); n /= 2;
      }
      const g = at(0).slice(), exam = (g, paths, keep) => { const main = judgeX, T = main.trades(g, x0, dx.slots), e = main.edge(T), per = {}; for (let i = 0; i < T.n; i++) { const c = d.coins[T.coin[i]]; (per[c] ||= [0, 0])[0]++; per[c][1] += T.win[i]; } const b = main.bankrolls(g, T, x0, dx.slots, paths, 4242, keep); let E = C.START; const real = [E]; for (let s = x0, i = 0; s < dx.slots; s += 96) { let j = i; while (j < T.n && T.slot[j] < s + 96) j++; E = main.play(T, i, j, E, C.SIZES[g[4]], g[3]); real.push(Math.round(E)); i = j; } return { ...e, ...b, per, real }; };
      const x = exam(g, 1400, true), sorted = [...x.ends].sort((a, b) => a - b), fan = [0.05, 0.25, 0.5, 0.75, 0.95].map(q => Array.from({ length: C.HORIZON + 1 }, (_, k) => Math.round(x.daily.map(a => a[k]).sort((a, b) => a - b)[Math.floor(q * 1399)]))), Tr = main.edge(main.trades(g, 0, cut1)), J = main.edge(main.trades(g, cut1, cut2));
      const res = { event: ev, scrambled: !!scramble, rounds, model: C.describe(g, d), train: Tr, judge: J, exam: { n: x.n, roi: x.roi, z: x.z, win: x.win, avg: x.avg, hit: x.hit, bust: x.bust, median: sorted[700], real: x.real, per: x.per }, fan, finalists: last.map(g => { const e = exam(g, 200); return { hit: e.hit, roi: e.roi, n: e.n }; }) };
      all.push(res); const m = res.model;
      console.log(`${scramble ? 'SCRAMBLED ' : ''}${ev} (${((Date.now() - t0) / 1000).toFixed(0)}s): evolved to ${pct(Math.max(...rounds.filter(q => !q.judge && q.paths >= 256).map(q => q.best), 0))} hit, judged ${pct(rounds.at(-1).best)} | EXAM ${pct(x.hit)} hit $30k, median $${sorted[700].toFixed(0)}, broke ${pct(x.bust)}, ${x.n} trades, ROI ${pct(x.roi)}, z ${x.z.toFixed(2)}, straight run $${x.real.at(-1)}\n    ${m.order}, ${pct(m.size)}, ${m.side}, ${m.coins.join('+')}: ${m.rules.map(q => q.join(' AND ')).join('  OR  ')}`);
    await Promise.all(workers.map(w => w.terminate()));
    }
    if (!scramble) all.meta = { made: new Date().toISOString(), coins: full.coins, contracts: Object.values(files).reduce((s, f) => s + f.markets.length, 0), from: full.first, late, exam: late ? fullX.first : full.first + Math.floor(full.slots * JUD) * 900, to: late ? fullX.first + (fullX.slots - 1) * 900 : full.first + (full.slots - 1) * 900, examContracts: late ? Object.values(older).reduce((s, f) => s + f.markets.length, 0) : 0, size, start: C.START, goal: C.GOAL, horizon: C.HORIZON };
  }
  if (who === 'EACH' && !plant) await writeFile(new URL(late ? '../public/arena-late.json' : '../public/arena.json', import.meta.url), JSON.stringify({ ...all.meta, events: all }));
}
