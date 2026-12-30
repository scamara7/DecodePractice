// How far do three pairs of thumbs get? A beginner, an average player and an expert (tools/play/thumbs.js) play the same
// situations through the real input code. Calls come from the call sheets of both sides, as they would in a game.
//   node tools/thumbs.mjs [plays each] [--level pro] [--kinds beginner,average,expert] [--handling quick|real] [--keys] [--only run|pass] [--seed 1] [--list]
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { registerHooks } from 'node:module';
const at = (p) => new URL(p, import.meta.url).href;
registerHooks({ resolve(spec, ctx, next) { return next(spec === 'three' ? at('../vendor/three/three.module.min.js') : spec, ctx); } });

const SIT = [[1, 10, 41], [2, 10, 9], [2, 8, 8], [2, 6, 7], [2, 4, 5], [2, 2, 4], [3, 1, 3], [3, 3, 4], [3, 5, 4], [3, 7, 4], [3, 10, 5]]; // down, to go, how often in a hundred
export async function work({ kind, n, seed = 1, level = 'pro', handling = 'quick', only = null, off = null, keys = false }) {
  const [{ scenario }, { callOffense, callDefense }, { YD }, { Hud, colourOf }, { createGlass }, { createThumbs }] = await Promise.all(['../src/football/scenario.js', '../src/football/callsheet.js', '../src/core/units.js', '../src/app/hud.js', './play/glass.js', './play/thumbs.js'].map((p) => import(at(p))));
  let s0 = seed * 7919 + 13; const rnd = () => { s0 = (Math.imul(s0, 1103515245) + 12345) >>> 0; return (s0 >>> 8) / 16777216; }; for (let i = 0; i < 9; i++) rnd(); let s1 = seed * 31 + 7; const own = () => { s1 = (Math.imul(s1, 1103515245) + 12345) >>> 0; return (s1 >>> 8) / 16777216; };
  const total = SIT.reduce((a, x) => a + x[2], 0), rows = [], G = createGlass({ settings: { handling } }); let sim = null, k = 0;
  while (rows.length < n) {
    let r = rnd() * total, sit = SIT[0]; for (const x of SIT) { r -= x[2]; if (r <= 0) { sit = x; break; } } const spot = Math.round(15 + rnd() * 60), flip = rnd() < 0.5;
    if (!sim || k % 8 === 0) sim = scenario({ seed: seed * 101 + k, off: 'stick', def: 'c1', spot, toGo: sit[1], down: sit[0], flip, settings: { user: 0, auto: false, difficulty: level } }); k++;
    const g = sim.game; g.possession = 0; g.down = sit[0]; g.los = (spot - 50) * YD; g.first = g.los + sit[1] * YD; g.quarter = 2; g.clock = sim.settings.quarterLen * 0.8; const o = callOffense(g), d = callDefense(g); if (only && o.kind !== only || off && o.id !== off) { if (k > n * 60) break; continue; }
    scenario({ off: o.id, def: d.id, spot, toGo: sit[1], down: sit[0], flip, sim }); const R = { off: o.id, def: d.id, kind: o.kind, down: sit[0], togo: sit[1], broke: 0, miss: 0, beat: 0 }, T = createThumbs(G, sim, kind, own, colourOf, keys); g.snap();
    const no = g.playNo; while (g.phase === 'live' && g.playNo === no && sim.play.t < 16) {
      const mode = Hud.prototype.mode.call(null, sim, 0); T.tick(1 / 60, mode); G.wait(1000 / 60); const cmd = G.input.poll(mode); cmd.team = 0; cmd.camYaw = 0; cmd.assist = 0.5; sim.setUser(cmd); sim.step();
      for (const e of sim.takeEvents()) { if (e.type === 'throw') { R.throwAt = sim.play.t; R.away = e.to < 0; } else if (e.type === 'catch') { R.cmp = true; R.air = (sim.ball.p.z - sim.play.losZ) * sim.play.dir / YD; } else if (e.type === 'intercept') R.pick = true; else if (e.type === 'sack') R.sack = true; else if (e.type === 'breakTackle') R.broke++; else if (e.type === 'miss') R.miss++; else if (e.type === 'beat' && e.runner) { R.beat++; if (e.fell) R.fell = (R.fell || 0) + 1; } else if (e.type === 'fumble') R.fum = true; }
    }
    T.end(); const res = g.result; Object.assign(R, { yards: res?.yards ?? 0, why: res?.why, t: sim.play.t, moves: T.did.moves, td: res?.why === 'td' || res?.td }); rows.push(R); if (g.phase !== 'live') { let q = 0; while (g.phase !== 'playcall' && q++ < 900) sim.step(); }
  }
  return rows;
}
if (!isMainThread) parentPort.postMessage(await work(workerData));
else if (process.argv[1]?.endsWith('thumbs.mjs')) {
  const a = process.argv.slice(2), opt = (k, d) => { const i = a.indexOf('--' + k); return i < 0 ? d : a[i + 1]; }, n = +(a[0] && !a[0].startsWith('--') ? a[0] : 40), kinds = opt('kinds', 'beginner,average,expert').split(','), t0 = Date.now(), pc = (x, y) => `${Math.round(100 * x / Math.max(1, y))}%`.padStart(4);
  const all = await Promise.all(kinds.map((kind) => new Promise((ok, no) => { const w = new Worker(new URL(import.meta.url), { workerData: { kind, n, seed: +opt('seed', 1), level: opt('level', 'pro'), handling: opt('handling', 'quick'), only: opt('only', null), off: opt('off', null), keys: a.includes('--keys') } }); w.on('message', ok); w.on('error', no); })));
  console.log(`${n} plays each, ${a.includes('--keys') ? 'keys' : 'thumbs'}, level ${opt('level', 'pro')}, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  all.forEach((rows, i) => {
    const N = rows.length, sum = (f) => rows.reduce((s, r) => s + (+f(r) || 0), 0), pass = rows.filter((r) => r.kind === 'pass'), runs = rows.filter((r) => r.kind === 'run'), th = pass.filter((r) => r.throwAt && !r.away), y = (l) => (l.reduce((s, r) => s + r.yards, 0) / Math.max(1, l.length)).toFixed(1).padStart(5), P = (f) => pass.reduce((s, r) => s + (+f(r) || 0), 0);
    console.log(`${kinds[i].padEnd(9)} yards/play ${y(rows)}  run ${y(runs)}  pass ${y(pass)}  complete ${pc(P((r) => r.cmp), th.length)}  picked ${pc(P((r) => r.pick), th.length)}  sacked ${pc(P((r) => r.sack), pass.length)}  throws after ${(th.reduce((s, r) => s + r.throwAt, 0) / Math.max(1, th.length)).toFixed(2)} s, ${(P((r) => r.cmp && r.air) / Math.max(1, P((r) => r.cmp))).toFixed(1)} deep + ${(P((r) => r.cmp && r.yards - r.air) / Math.max(1, P((r) => r.cmp))).toFixed(1)} after  broken ${(sum((r) => r.broke) / N).toFixed(2)}  missed ${(sum((r) => r.miss) / N).toFixed(2)}  beaten ${(sum((r) => r.beat) / N).toFixed(2)}  moves ${(sum((r) => r.moves) / N).toFixed(1)}  20+ ${pc(sum((r) => r.yards >= 20), N)}  lost ball ${pc(sum((r) => r.fum), N)}`);
    if (a.includes('--list')) for (const r of rows) console.log('   ', r.down, r.togo, r.off.padEnd(11), r.def.padEnd(9), String(r.why).padEnd(12), r.yards.toFixed(1).padStart(5), r.throwAt?.toFixed(2) ?? '', r.sack ? 'sack' : '', r.pick ? 'PICK' : '', 'moves', r.moves, 'broke', r.broke, 'miss', r.miss);
  });
  process.exit(0);
}
