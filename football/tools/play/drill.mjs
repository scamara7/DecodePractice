// How well does somebody with a controller do? The same two hands as in the films (pilot.js), without a browser: hundreds of
// plays in a minute, compared with what the computer's own men do on the same calls.
//   node tools/play/drill.mjs [plays] [--w 2] [--off a,b] [--def a,b] [--only pass|run] [--seed n] [--list]
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { scenario, runPlay } from '../../src/football/scenario.js';
import { callOffense, callDefense } from '../../src/football/callsheet.js';
import { OFF, DEF } from '../../src/football/playbook/index.js';
import { YD, FIELD } from '../../src/core/units.js';
import { userPlayer } from '../../src/sim/user.js';
import { awake, PAD } from '../../src/input/bindings.js';

const IDS = ['POR', 'ORL', 'SAT', 'SLC', 'STL', 'COL', 'MEM', 'SAC'], FLICK = { left: 'jukeL', right: 'jukeR', up: 'truck', down: 'spin' };
function rig() { // just enough of the page for the pilot, and of the input code for his pad
  const pad = { axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ value: 0, pressed: false })) }, was = new Uint8Array(17), app = { userId: -1, width: 1920, height: 1080, replay: null, director: { yaw: 0 }, show: {}, session: { sim: null }, hud: { m: { mode: 'watch', passing: null } }, ui: { screen: 'game', root: { querySelector: () => null } } };
  let armed = true, charging = false;
  function mode(sim) { const g = sim.game, c = sim.carrier(), p = sim.play; if (g.phase === 'presnap') return 'offPre'; if (g.phase !== 'live') return 'watch'; if (c && c.team === 0) return p.offTeam === 0 && c.id === p.qb && !c.ai.runner && p.off.kind !== 'run' ? 'pass' : 'run'; return sim.ball.state === 'air' && sim.ball.kind === 'pass' ? 'air' : 'watch'; }
  function look(sim) { // what is on his screen
    app.session.sim = sim; app.director.yaw = sim.play.dir > 0 ? 0 : Math.PI; const u = userPlayer(sim), m = app.hud.m; app.userId = u ? u.id : -1; m.mode = mode(sim); if (m.mode !== 'pass') { m.passing = null; charging = false; return; } const q = sim.players[sim.play.qb], o = {};
    m.passing = { receivers: sim.play.reads.map((id) => { const r = sim.players[id], a = sim.toPlay(r.p.x, r.p.z, o), b = a.d - sim.toPlay(q.p.x, q.p.z, {}).d + 9; return { id, x: 960 + a.u * 1300 / Math.max(2, b), y: 330 + 3600 / Math.max(4, b) }; }) };
  }
  function read(sim) { // input.js in small
    const acts = [], m = app.hud.m.mode, edge = []; pad.buttons.forEach((b, i) => { const on = b.value > (was[i] ? 0.25 : 0.45); if (on && !was[i]) edge.push(i); if (!on && was[i] && i === PAD.RT && charging) { charging = false; acts.push('chargeEnd'); } was[i] = on ? 1 : 0; });
    for (const c of awake(m, 'O')) if (PAD[c.pad] !== undefined && c.id !== 'sprint' && edge.includes(PAD[c.pad])) { if (c.id === 'charge') { charging = true; acts.push('chargeStart'); } else if (c.id !== 'adjust' && c.id !== 'flip') acts.push(c.id); }
    const rx = pad.axes[2], ry = pad.axes[3], l = Math.hypot(rx, ry);
    if (l < 0.35) armed = true; else if (armed && l > 0.7) { armed = false; if (m === 'pass') { const all = app.hud.m.passing.receivers, f = all.find((r) => r.id === sim.play.focus); let best = null, cost = 1e9; for (const r of all) { const x = r.x - (f?.x ?? 960), y = r.y - (f?.y ?? 540), al = (x * rx + y * ry) / l, off = Math.abs(x * ry - y * rx) / l; if (r !== f && al > 4 && al + off * 1.6 < cost) { cost = al + off * 1.6; best = r; } } if (best) acts.push({ look: best.id }); } else if (m === 'run') acts.push(FLICK[Math.abs(rx) > Math.abs(ry) ? (rx < 0 ? 'left' : 'right') : ry < 0 ? 'up' : 'down']); }
    sim.userCmd = { moveX: pad.axes[0], moveY: -pad.axes[1], sprint: m === 'pass' ? 0 : pad.buttons[PAD.RT].value, camYaw: app.director.yaw, actions: acts };
  }
  return { app, PLAY: { pad }, look, read };
}
async function work({ n, seed, off, def, only, user, diary }) {
  const { createPilot } = await import('./pilot.js'), rows = []; let s0 = seed * 7919 + 13; const rnd = () => { s0 = (Math.imul(s0, 1103515245) + 12345) >>> 0; return (s0 >>> 8) / 16777216; }; for (let i = 0; i < 9; i++) rnd();
  for (let k = 0; rows.length < n; k++) {
    const down = 1 + Math.floor(rnd() * 3), togo = down === 1 ? 10 : 2 + Math.floor(rnd() * 10), spot = Math.round(15 + rnd() * 60), flip = rnd() < 0.5; let sim = scenario({ seed: seed * 101 + k, off: 'stick', def: 'c1', spot, toGo: togo, down, flip, home: IDS[k % 8], away: IDS[(k + 1 + (k / 8 | 0) % 7) % 8] }); const g = sim.game; g.down = down;
    const o = off ? OFF[off[k % off.length]] : callOffense(g), d = def ? DEF[def[k % def.length]] : callDefense(g); if (only && o.kind !== only) continue;
    sim = scenario({ off: o.id, def: d.id, spot, toGo: togo, down, flip, sim }); const ev = [], R = { off: o.id, def: d.id, kind: o.kind, T: 0 }; let each = null;
    if (user) { sim.settings.user = 0; const r = rig(), p = createPilot(r.app, r.PLAY, { seed: seed * 31 + k, diary }); r.app.pilot = p; each = () => { r.look(sim); p.think(1 / 60); r.read(sim); }; r.look(sim); R.log = p.log; }
    const res = runPlay(sim, { events: ev, each }); R.yards = res.yards; R.why = res.why; R.t = res.t;
    for (const e of ev) { if (e.type === 'throw') { R.throwAt = e.at; R.away = e.to < 0; R.to = sim.players[e.to]?.slot; } if (e.type === 'catch') R.cmp = true; if (e.type === 'intercept') R.int = true; if (e.type === 'sack') R.sack = true; if (e.type === 'drop') R.drop = true; if (e.type === 'breakup') R.pbu = true; if (['juke', 'spin', 'stiffarm', 'hurdle'].includes(e.type)) R.moves = (R.moves || 0) + 1; }
    if (R.throwAt && sim.play.thrown) R.air = sim.play.thrown.air / YD; rows.push(R); void FIELD;
  }
  return rows;
}
if (!isMainThread) work(workerData).then((r) => parentPort.postMessage(r));
else {
  const a = process.argv.slice(2), opt = (k) => { const i = a.indexOf('--' + k); return i < 0 ? null : a[i + 1]; }, N = +(a[0] && !a[0].startsWith('--') ? a[0] : 240), W = +(opt('w') || 2), seed = +(opt('seed') || 1), t0 = Date.now();
  const go = async (user) => (await Promise.all(Array.from({ length: W }, (_, i) => new Promise((ok, no) => { const w = new Worker(new URL(import.meta.url), { workerData: { n: Math.ceil(N / W), seed: seed * 50 + i, only: opt('only'), off: opt('off')?.split(','), def: opt('def')?.split(','), user, diary: a.includes('--diary') } }); w.on('message', ok); w.on('error', no); })))).flat();
  const tell = (name, R) => { const P = R.filter((r) => r.kind === 'pass'), A = P.filter((r) => r.throwAt), C = A.filter((r) => r.cmp && !r.int), L = R.filter((r) => r.kind === 'run'), pc = (x, y) => (y ? (100 * x / y).toFixed(1) : '-').padStart(5), av = (l, f) => (l.length ? l.reduce((s, r) => s + f(r), 0) / l.length : NaN).toFixed(2).padStart(6);
    console.log(`${name.padEnd(9)} dropbacks ${P.length} attempts ${A.length} comp ${pc(C.length, A.length)}% Y/A ${av(A, (r) => (r.cmp && !r.int ? r.yards : 0))} int ${pc(A.filter((r) => r.int).length, A.length)}% sack ${pc(P.filter((r) => r.sack).length, P.length)}% away ${pc(A.filter((r) => r.away).length, A.length)}% ran ${pc(P.filter((r) => !r.throwAt && !r.sack).length, P.length)}% throw at ${av(A, (r) => r.throwAt)} s air ${av(A.filter((r) => !r.away), (r) => r.air ?? 0)} drop ${pc(A.filter((r) => r.drop).length, A.length)}% broken up ${pc(A.filter((r) => r.pbu).length, A.length)}% | runs ${L.length} yards ${av(L, (r) => r.yards)} moves ${av(R, (r) => r.moves || 0)}`); };
  const [me, cpu] = await Promise.all([go(true), go(false)]); tell('pilot', me); tell('computer', cpu); console.log(((Date.now() - t0) / 1000).toFixed(0) + ' s');
  if (a.includes('--list')) for (const r of me.slice(0, +(opt('list')) || 40)) if (r.throwAt) console.log(r.off, r.def, r.why, r.yards?.toFixed(0), (r.throwAt || 0).toFixed(1), r.to, r.cmp ? 'caught' : r.int ? 'INT' : r.drop ? 'drop' : r.pbu ? 'broken up' : '', r.log.filter((x) => x.what === 'throw').map((x) => x.to).join());
  if (a.includes('--diary')) for (const r of me.slice(0, +(opt('diary')) || 6)) { console.log('\n' + r.off, r.def, r.why, r.yards?.toFixed(0)); for (const x of r.log) console.log('   ', x.what === 'read' ? `${x.T.toFixed(2)} on ${x.on} ${x.v}/${x.gap}${x.ready ? '' : '~'} for ${x.ft} rush ${x.press} | ${x.all}` : `${x.t.toFixed(2)} ${x.what} ${x.to || ''}`); }
}
