// Every play against every call: where does somebody always win? A pair that gives thirty yards every time is a hole in the
// defense, not football, and people find it on the first evening.
//   node tools/matrix.mjs [n] [--w 3] [--off a,b] [--def a,b] [--seed 1] [--json file] [--only pass|run] [--all]
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { writeFileSync } from 'node:fs';
const ROOT = new URL('../', import.meta.url).href;
const { scenario, runPlay } = await import(ROOT + 'src/football/scenario.js'), { OFFENSE, DEFENSE } = await import(ROOT + 'src/football/playbook/index.js');
const IDS = ['POR', 'ORL', 'SAT', 'SLC', 'STL', 'COL', 'MEM', 'SAC'];

function pair(off, def, n, seed) {
  const R = { off, def, n: 0, y: 0, cmp: 0, att: 0, int: 0, sack: 0, big: 0, none: 0, to: {}, list: [] };
  for (let i = 0; i < n; i++) {
    const sim = scenario({ seed: seed * 1000 + i, off, def, spot: 28 + (i * 11) % 24, flip: i % 2 === 1, home: IDS[(i + seed) % 8], away: IDS[(i * 3 + seed + 1) % 8 === (i + seed) % 8 ? (i + 5 + seed) % 8 : (i * 3 + seed + 1) % 8] }), r = runPlay(sim), th = sim.play.thrown, y = Math.min(r.yards || 0, 40);
    R.n++; R.y += y; R.list.push(Math.round(y)); if (y >= 20) R.big++; if (sim.play.off.kind === 'pass') { if (!th) R.none++; else { R.att++; const s = th.away ? 'away' : th.to >= 0 ? sim.players[th.to].slot : '-'; R.to[s] = (R.to[s] || 0) + 1; if (r.turnover) R.int++; else if (r.why !== 'incomplete') R.cmp++; } if (!th && (r.yards || 0) <= 0) R.sack++; }
  }
  return R;
}
if (!isMainThread) { for (const [o, d] of workerData.pairs) parentPort.postMessage(pair(o, d, workerData.n, workerData.seed)); }
else {
  const a = process.argv.slice(2), opt = (k, d) => { const i = a.indexOf('--' + k); return i < 0 ? d : a[i + 1]; }, n = +(a[0] && !a[0].startsWith('-') ? a[0] : 8), W = +opt('w', 3), only = opt('only', 'pass'), offs = opt('off') ? opt('off').split(',') : OFFENSE.filter((p) => p.kind === only && p.group !== 'Goal line').map((p) => p.id), defs = opt('def') ? opt('def').split(',') : DEFENSE.filter((d) => !['goal', 'prevent'].includes(d.id)).map((d) => d.id);
  const pairs = offs.flatMap((o) => defs.map((d) => [o, d])), rows = [], t0 = Date.now(); let open = W;
  const done = () => {
    const by = Object.fromEntries(rows.map((r) => [r.off + '|' + r.def, r])), f = (x, w = 5) => String(x).padStart(w); console.log(''.padEnd(10) + defs.map((d) => d.padStart(7)).join('') + '    all'); let N = 0, Y = 0;
    for (const o of offs) { let s = 0, m = 0; console.log(o.padEnd(10) + defs.map((d) => { const r = by[o + '|' + d]; s += r.y; m += r.n; return f((r.y / r.n).toFixed(1), 7); }).join('') + f((s / m).toFixed(1), 7)); N += m; Y += s; }
    console.log('all'.padEnd(10) + defs.map((d) => { const q = rows.filter((r) => r.def === d); return f((q.reduce((x, r) => x + r.y, 0) / q.reduce((x, r) => x + r.n, 0)).toFixed(1), 7); }).join('') + f((Y / N).toFixed(1), 7));
    const odd = rows.filter((r) => r.y / r.n > 14 || r.y / r.n < 1.2 || r.none >= r.n * 0.5 || r.int >= Math.max(2, r.n * 0.3)).sort((x, y) => y.y / y.n - x.y / x.n); console.log(`\n${odd.length} of ${rows.length} pairs look wrong`); for (const r of odd) console.log(`${r.off} against ${r.def}: ${(r.y / r.n).toFixed(1)} yards, ${r.cmp}/${r.att}, int ${r.int}, no throw ${r.none}, to ${JSON.stringify(r.to)} [${r.list}]`);
    console.log(`${((Date.now() - t0) / 1000).toFixed(0)} s`); if (opt('json')) writeFileSync(opt('json'), JSON.stringify(rows));
  };
  for (let w = 0; w < W; w++) { const mine = pairs.filter((_, i) => i % W === w), k = new Worker(new URL(import.meta.url), { workerData: { pairs: mine, n, seed: +opt('seed', 1) } }); k.on('message', (r) => rows.push(r)); k.on('error', (e) => { console.error(e); process.exit(1); }); k.on('exit', () => { if (!--open) done(); }); }
}
