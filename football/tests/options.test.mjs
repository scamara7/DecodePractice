// Plays on which the quarterback decides after the snap: give it, keep it, or throw it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { scenario, runPlay } from '../src/football/scenario.js';
import { inMesh } from '../src/football/ai/options.js';
import { userPlayer } from '../src/sim/user.js';
import { DEFENSE } from '../src/football/playbook/index.js';

const still = () => ({ moveX: 0, moveY: 0, sprint: 0, camYaw: 0, actions: [] });
/** The user is the quarterback. when(sim) may return the buttons he presses in this step. */
function play(off, def, seed, when) {
  const sim = scenario({ seed, off, def, spot: 40, settings: { user: 0, auto: false } }), g = sim.game, seen = []; for (let i = 0; i < 20; i++) { sim.setUser(still()); sim.step(); } g.snap();
  for (let i = 0; i < 900 && g.phase === 'live'; i++) { const actions = when(sim) || []; sim.setUser({ ...still(), ...(Array.isArray(actions) ? { actions } : actions) }); sim.step(); for (const e of sim.takeEvents()) seen.push(e); }
  return { sim, seen, p: sim.play };
}

test('every defense leaves somebody for the quarterback to read', () => {
  for (const off of ['zread', 'rpoglance', 'rpobubble']) for (const d of DEFENSE) for (const flip of [false, true]) {
    if (d.id === 'goal' && off !== 'zread') continue; const sim = scenario({ seed: 3, off, def: d.id, flip, spot: 40 }), k = sim.players[sim.play.key]; assert.ok(k, `${off} against ${d.id}`); assert.notEqual(k.team, sim.play.offTeam);
    const s = Math.sign(sim.play.holeU), u = sim.toPlay(k.p.x, k.p.z, {}).u; if (off === 'zread') assert.ok(u * s < 0, 'the end on the back side'); for (const e of sim.offense()) assert.notEqual(e.ai.job?.man, k.id, `${e.slot} blocks the man who is left alone`);
  }
});

test('hands off the buttons: the back gets it', () => {
  for (const off of ['zread', 'rpoglance', 'rpobubble']) { const { p, sim, seen } = play(off, 'c3sky', 4, () => []); assert.ok(p.gave > 0.5 && p.gave < 1.1, `${off} ${p.gave}`); assert.ok(seen.some((e) => e.type === 'handoff')); assert.equal(p.kept, undefined); assert.ok(sim.game.result); }
});

test('Keep: he pulls it out and runs it himself, and the user steers him', () => {
  let asked = false; const { sim, p, seen } = play('zread', 'c3sky', 5, (s) => { if (inMesh(s)) { assert.equal(userPlayer(s).slot, 'QB'); if (s.play.t > 0.3 && !asked) { asked = true; return ['tuck']; } return []; } return { moveX: -0.8, moveY: 0.6, sprint: 1 }; });
  assert.ok(p.kept !== undefined && p.kept < 0.9); assert.ok(seen.some((e) => e.type === 'keep')); assert.equal(p.gave, undefined); assert.equal(sim.game.result.by, p.qb);
});

test('Throw: the pull turns the run into a pass to the receiver behind the linebacker', () => {
  let thrown = 0; for (const seed of [6, 7, 8, 9]) {
    let down = -1; const { p, seen } = play('rpoglance', 'c3sky', seed, (s) => { const t = s.play.t; if (down < 0 && s.play.ride !== undefined) { down = t; return ['chargeStart']; } if (down >= 0 && s.play.charge && t > down + 0.35) return ['chargeEnd']; return []; });
    assert.ok(p.pulled !== undefined); assert.equal(p.off.kind, 'pass'); if (seen.some((e) => e.type === 'throw')) { thrown++; assert.equal(p.thrown.to, p.reads[0]); }
  }
  assert.ok(thrown >= 3, `${thrown} of 4 throws got away`);
});

test('the same seed is the same play', () => {
  const once = () => { const sim = scenario({ seed: 11, off: 'zread', def: 'c4', spot: 40 }), r = runPlay(sim); return [r.yards, sim.play.kept, sim.play.gave, ...sim.players.map((e) => e.p.x)]; }; assert.deepEqual(once(), once());
});
