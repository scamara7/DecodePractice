// A receiver in motion before the snap: what the defense does tells the passer what it plays.
import test from 'node:test';
import assert from 'node:assert/strict';
import { scenario, runPlay } from '../src/football/scenario.js';
import { Sim } from '../src/sim/sim.js';
import { YD } from '../src/core/units.js';

const still = () => ({ moveX: 0, moveY: 0, sprint: 0, camYaw: 0, actions: [] });
function motion(off, def, button, flip = false) {
  const sim = scenario({ seed: 9, off, def, flip, spot: 40, settings: { user: 0, auto: false, fast: false } }), seen = [], run = (n, c) => { for (let i = 0; i < n; i++) { sim.setUser(i || !c ? still() : { ...still(), actions: [c] }); sim.step(); for (const e of sim.takeEvents()) seen.push(e); } };
  run(5); const before = sim.players.map((e) => ({ ...e.p })); run(300, button); const g = sim.game, m = g.motion, u = (e) => sim.toPlay(e.p.x, e.p.z, {}).u / YD; return { sim, g, m, seen, before, u, run };
}

test('man coverage: the man who has him runs with him', () => {
  for (const flip of [false, true]) for (const def of ['c1', 'c2man', 'mike']) {
    const { sim, m, seen, u } = motion('mesh', def, flip ? 'motionL' : 'motionR', flip); assert.ok(m && m.set, `${def} arrived`); const tell = seen.find((e) => e.type === 'motionTell'), who = sim.players[tell.follow]; assert.ok(who, 'somebody follows'); assert.equal(who.assign.on, m.slot);
    assert.ok(Math.abs(u(who) - u(sim.players[m.id])) < 2, `${who.slot} at ${u(who)}, he at ${u(sim.players[m.id])}`); assert.equal(Math.sign(u(who)), flip ? -1 : 1);
  }
});

test('zone: nobody runs across, and every zone still has its man', () => {
  for (const def of ['c3sky', 'c2', 'c4', 'c3buzz', 'c6']) {
    const { sim, m, seen, before } = motion('mesh', def, 'motionR'); assert.ok(m && m.set); assert.ok(seen.find((e) => e.type === 'motionTell').follow < 0); const zones = sim.defense().filter((e) => e.assign.do === 'zone').map((e) => e.assign.zone + e.assign.side); assert.equal(new Set(zones).size, zones.length, zones.join());
    for (const d of sim.defense()) assert.ok(Math.hypot(d.p.x - before[d.id].x, d.p.z - before[d.id].z) < 7.5, `${def} ${d.slot} went too far for a zone`);
  }
});

test('his route starts from where he stands at the snap, moving or not', () => {
  const { sim, g, m, u } = motion('mesh', 'c3sky', 'motionR'), e = sim.players[m.id]; const at = u(e); g.snap(); const first = sim.toPlay(e.ai.legs[0].x, e.ai.legs[0].z, {}); assert.ok(Math.abs(first.u / YD - at) < 3.5, 'the first leg is beside him'); assert.equal(g.phase, 'live');
  for (let i = 0; i < 700 && g.phase === 'live'; i++) { sim.setUser(null); sim.settings.auto = true; sim.step(); } assert.ok(g.result);
});

test('turned around: the same button on the other side brings him back', () => {
  const sim = scenario({ seed: 9, off: 'mesh', def: 'c1', spot: 40, settings: { user: 0, auto: false, fast: false } }), g = sim.game; const go = (n, a) => { for (let i = 0; i < n; i++) { sim.setUser(i || !a ? still() : { ...still(), actions: [a] }); sim.step(); } }; go(60); const x = sim.slot('H').p.x; go(90, 'motionR'); // (a second to come over from the look they stood in while he chose) assert.ok(Math.abs(sim.slot('H').p.x - x) > 3); go(300, 'motionL'); assert.ok(Math.abs(sim.slot('H').p.x - x) < 0.6);
});

test('the computer uses it, and the same game comes out twice', () => {
  const once = () => { const sim = new Sim({ seed: 21, settings: { fast: true, auto: true, user: null, quarterLen: 60 } }); let n = 0, plays = 0; const was = sim.game.move.bind(sim.game); sim.game.move = (...a) => { const r = was(...a); if (r) n++; return r; }; sim.game.start?.(); for (let i = 0; i < 60 * 60 * 12 && sim.game.phase !== 'final'; i++) { sim.step(); for (const e of sim.takeEvents()) if (e.type === 'snap') plays++; } return [n, plays, ...sim.game.score, ...sim.players.map((e) => e.p.x)]; };
  const a = once(); assert.deepEqual(a, once()); assert.ok(a[0] >= 4 && a[0] >= a[1] * 0.08, `${a[0]} of ${a[1]}`); // hurried plays, kicks and options go without
});
