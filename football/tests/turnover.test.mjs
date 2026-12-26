// He who loses the ball becomes a tackler at once, and the man he gets can do something about it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { scenario } from '../src/football/scenario.js';
import { userPlayer, turned } from '../src/sim/user.js';

const still = () => ({ moveX: 0, moveY: 0, sprint: 0, camYaw: 0, actions: [] });
/** A pass play of the user's team, until a man of the other side has the ball (or it lies on the ground). */
function lose(seed, how) {
  const sim = scenario({ seed, off: 'mesh', def: 'c3sky', settings: { user: 0, auto: false } }), g = sim.game; let cmd = still();
  const run = (n) => { for (let i = 0; i < n && g.phase !== 'dead'; i++) { sim.setUser(cmd); sim.step(); cmd = still(); } };
  run(20); g.snap(); run(80); const thief = sim.slot('FS'), b = sim.ball;
  if (how === 'taken') { sim.giveBall(thief); thief.ai.runner = true; } else { const q = sim.players[sim.play.qb]; q.hasBall = false; Object.assign(b, { state: 'loose', kind: 'fumble', live: true, holder: -1 }); b.p.x = q.p.x + 3; b.p.z = q.p.z; b.p.y = 0.2; }
  return { sim, thief, step(c) { sim.setUser({ ...still(), ...c }); sim.step(); } };
}

test('after an interception the user has a man on his feet who obeys the stick, at once and for the whole return', () => {
  for (const seed of [3, 8, 21, 40]) {
    const { sim, thief, step } = lose(seed, 'taken'); assert.ok(turned(sim)); step({}); const me = userPlayer(sim); assert.equal(me.team, 0, 'one of his own'); assert.equal(me.state, 'up');
    for (let i = 0; i < 24 && sim.game.phase === 'live'; i++) { const dx = thief.p.x - me.p.x, dz = thief.p.z - me.p.z, m = Math.hypot(dx, dz) || 1; step({ moveY: dz / m, moveX: -dx / m, sprint: 1 }); assert.equal(userPlayer(sim).id, me.id, 'he keeps him'); if (!me.engaged && me.state === 'up' && !me.lunge && !me.hold) assert.ok(Math.hypot(me.cmd.x, me.cmd.z) > 3, 'he runs where the thumb points'); }
  }
});

test('Switch works after a turnover, and the next play starts with nobody left over', () => {
  const { sim, step } = lose(5, 'taken'); step({}); const first = userPlayer(sim).id; step({ actions: ['switch'] }); const second = userPlayer(sim).id; assert.notEqual(second, first); assert.equal(sim.players[second].team, 0);
  for (let i = 0; i < 900 && sim.game.phase !== 'presnap'; i++) step({}); while (sim.game.phase !== 'presnap' && sim.game.phase !== 'final') { if (sim.game.phase === 'playcall') sim.game.autoCall?.('O'); step({}); } step({}); assert.equal(sim.play.userCover, sim.play.special ? sim.play.userCover : -1);
});

test('a loose ball is everybody\'s: the user of the offense gets the man who is nearest in time', () => {
  const { sim, step } = lose(11, 'lost'); assert.ok(turned(sim)); step({}); const me = userPlayer(sim); assert.equal(me.team, 0); assert.equal(me.state, 'up');
  const d = (e) => Math.hypot(e.p.x - sim.ball.p.x, e.p.z - sim.ball.p.z); assert.ok(d(me) < 9, `he stands ${d(me).toFixed(1)} m from it`);
});

test('two runs of the same turnover are the same', () => {
  const run = () => { const { sim, step } = lose(17, 'taken'); for (let i = 0; i < 200; i++) step({ moveY: 1, sprint: 1, actions: i % 40 === 9 ? ['tackle'] : [] }); return JSON.stringify(sim.players.map((e) => [e.p.x, e.p.z, e.state])); };
  assert.equal(run(), run());
});
