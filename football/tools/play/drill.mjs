// How well does somebody with a controller do? The same two hands as in the films (pilot.js) on the real input code (glass.js),
// without a browser: hundreds of plays in a minute, compared with what the computer's own men do on the same calls.
//   node tools/play/drill.mjs [plays] [--w 2] [--off a,b] [--def a,b] [--only pass|run] [--pro] [--seed n] [--list] [--diary]
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { scenario, runPlay } from '../../src/football/scenario.js';
import { callOffense, callDefense } from '../../src/football/callsheet.js';
import { OFF, DEF } from '../../src/football/playbook/index.js';
import { YD, FIELD } from '../../src/core/units.js';
import { userPlayer } from '../../src/sim/user.js';
import { hands } from '../../src/input/bindings.js';
import { registerHooks } from 'node:module';
registerHooks({ resolve(spec, ctx, next) { return next(spec === 'three' ? new URL('../../vendor/three/three.module.min.js', import.meta.url).href : spec, ctx); } });

const IDS = ['POR', 'ORL', 'SAT', 'SLC', 'STL', 'COL', 'MEM', 'SAC'];
/** Just enough of the page for the pilot: where the men stand in the picture, and a controller that the real input code reads. */
async function rig(passing) {
  const [{ createGlass, El }, { Hud }] = await Promise.all([import('./glass.js'), import('../../src/app/hud.js')]), pad = { connected: true, id: 'xbox', index: 0, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ value: 0, pressed: false })) };
  const G = createGlass({ pads: [pad], w: 1280, h: 720, settings: { passing } }), app = { userId: -1, width: 1280, height: 720, replay: null, director: { yaw: 0 }, show: {}, session: { sim: null }, hud: { m: { mode: 'watch', passing: null, settings: { passing } } }, ui: { screen: 'game', root: { querySelector: () => null } } }, man = new Map(), a = {}, q = {};
  function look(sim) {
    app.session.sim = sim; app.director.yaw = sim.play.dir > 0 ? 0 : Math.PI; const u = userPlayer(sim), m = app.hud.m; app.userId = u ? u.id : -1; m.mode = Hud.prototype.mode.call(null, sim, 0); m.passing = null; G.root.kids = []; if (!/offPre|pass|rpo/.test(m.mode)) return;
    if (!sim.play.snapped) hands(sim.play.reads.map((id) => { const r = sim.players[id], h = r.ai.home || r.p; sim.toPlay(h.x, h.z, a); return { id, u: a.u, back: r.slot === 'RB' && a.d < -3 * YD }; }), man);
    sim.toPlay(sim.players[sim.play.qb].p.x, sim.players[sim.play.qb].p.z, q); m.passing = { receivers: sim.play.reads.map((id) => { const r = sim.players[id]; sim.toPlay(r.p.x, r.p.z, a); const b = Math.max(3, a.d - q.d + 9); return { id, man: man.get(id) || 0, x: 640 + a.u * 860 / b, y: 220 + 2400 / b }; }) };
    G.root.kids = m.passing.receivers.map((r) => new El({ look: `${r.id}`, man: `${r.man}`, read: '1' }, { x: r.x, y: r.y, r: 20 }));
  }
  function read(sim) { G.wait(1000 / 60); const c = G.input.poll(app.hud.m.mode); c.team = 0; c.camYaw = app.director.yaw; c.assist = 0.5; sim.setUser(c); }
  G.frame(); return { app, PLAY: { pad }, look, read }; // (the first picture finds the controller)
}
async function work({ n, seed, off, def, only, user, diary, passing }) {
  const { createPilot } = await import('./pilot.js'), rows = [], r = user ? await rig(passing) : null; let s0 = seed * 7919 + 13; const rnd = () => { s0 = (Math.imul(s0, 1103515245) + 12345) >>> 0; return (s0 >>> 8) / 16777216; }; for (let i = 0; i < 9; i++) rnd();
  for (let k = 0; rows.length < n; k++) {
    const down = 1 + Math.floor(rnd() * 3), togo = down === 1 ? 10 : 2 + Math.floor(rnd() * 10), spot = Math.round(15 + rnd() * 60), flip = rnd() < 0.5; let sim = scenario({ seed: seed * 101 + k, off: 'stick', def: 'c1', spot, toGo: togo, down, flip, home: IDS[k % 8], away: IDS[(k + 1 + (k / 8 | 0) % 7) % 8] }); const g = sim.game; g.down = down;
    const o = off ? OFF[off[k % off.length]] : callOffense(g), d = def ? DEF[def[k % def.length]] : callDefense(g); if (only && o.kind !== only) continue;
    sim = scenario({ off: o.id, def: d.id, spot, toGo: togo, down, flip, sim }); const ev = [], R = { off: o.id, def: d.id, kind: o.kind, T: 0 }; let each = null;
    if (user) { Object.assign(sim.settings, { user: 0, auto: false }); const p = createPilot(r.app, r.PLAY, { seed: seed * 31 + k, diary }); r.app.pilot = p; each = () => { r.look(sim); p.think(1 / 60); r.read(sim); }; r.look(sim); R.log = p.log; }
    const res = runPlay(sim, { events: ev, each }); R.yards = res.yards; R.why = res.why; R.t = res.t;
    for (const e of ev) { if (e.type === 'throw') { R.throwAt = e.at; R.away = e.to < 0; R.to = sim.players[e.to]?.slot; } if (e.type === 'catch') R.cmp = true; if (e.type === 'intercept') R.int = true; if (e.type === 'sack') R.sack = true; if (e.type === 'drop') R.drop = true; if (e.type === 'breakup') R.pbu = true; if (['juke', 'spin', 'stiffarm', 'hurdle'].includes(e.type)) R.moves = (R.moves || 0) + 1; }
    if (R.throwAt && sim.play.thrown) R.air = sim.play.thrown.air / YD; rows.push(R); void FIELD;
  }
  return rows;
}
if (!isMainThread) work(workerData).then((r) => parentPort.postMessage(r));
else {
  const a = process.argv.slice(2), opt = (k) => { const i = a.indexOf('--' + k); return i < 0 ? null : a[i + 1]; }, N = +(a[0] && !a[0].startsWith('--') ? a[0] : 240), W = +(opt('w') || 2), seed = +(opt('seed') || 1), t0 = Date.now();
  const go = async (user) => (await Promise.all(Array.from({ length: W }, (_, i) => new Promise((ok, no) => { const w = new Worker(new URL(import.meta.url), { workerData: { n: Math.ceil(N / W), seed: seed * 50 + i, only: opt('only'), passing: a.includes('--pro') ? 'pro' : 'tap', off: opt('off')?.split(','), def: opt('def')?.split(','), user, diary: a.includes('--diary') } }); w.on('message', ok); w.on('error', no); })))).flat();
  const tell = (name, R) => { const P = R.filter((r) => r.kind === 'pass'), A = P.filter((r) => r.throwAt), C = A.filter((r) => r.cmp && !r.int), L = R.filter((r) => r.kind === 'run'), pc = (x, y) => (y ? (100 * x / y).toFixed(1) : '-').padStart(5), av = (l, f) => (l.length ? l.reduce((s, r) => s + f(r), 0) / l.length : NaN).toFixed(2).padStart(6);
    console.log(`${name.padEnd(9)} dropbacks ${P.length} attempts ${A.length} comp ${pc(C.length, A.length)}% Y/A ${av(A, (r) => (r.cmp && !r.int ? r.yards : 0))} int ${pc(A.filter((r) => r.int).length, A.length)}% sack ${pc(P.filter((r) => r.sack).length, P.length)}% away ${pc(A.filter((r) => r.away).length, A.length)}% ran ${pc(P.filter((r) => !r.throwAt && !r.sack).length, P.length)}% throw at ${av(A, (r) => r.throwAt)} s air ${av(A.filter((r) => !r.away), (r) => r.air ?? 0)} drop ${pc(A.filter((r) => r.drop).length, A.length)}% broken up ${pc(A.filter((r) => r.pbu).length, A.length)}% | runs ${L.length} yards ${av(L, (r) => r.yards)} moves ${av(R, (r) => r.moves || 0)}`); };
  const [me, cpu] = await Promise.all([go(true), go(false)]); tell('pilot', me); tell('computer', cpu); console.log(((Date.now() - t0) / 1000).toFixed(0) + ' s');
  if (a.includes('--list')) for (const r of me.slice(0, +(opt('list')) || 40)) if (r.throwAt) console.log(r.off, r.def, r.why, r.yards?.toFixed(0), (r.throwAt || 0).toFixed(1), r.to, r.cmp ? 'caught' : r.int ? 'INT' : r.drop ? 'drop' : r.pbu ? 'broken up' : '', r.log.filter((x) => x.what === 'throw').map((x) => x.to).join());
  if (a.includes('--diary')) for (const r of me.slice(0, +(opt('diary')) || 6)) { console.log('\n' + r.off, r.def, r.why, r.yards?.toFixed(0)); for (const x of r.log) console.log('   ', x.what === 'read' ? `${x.T.toFixed(2)} on ${x.on} ${x.v}/${x.gap}${x.ready ? '' : '~'} for ${x.ft} rush ${x.press} | ${x.all}` : `${x.t.toFixed(2)} ${x.what} ${x.to || ''}`); }
}
