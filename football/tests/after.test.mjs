// Life after the whistle: who is honoured, that men get back on their feet, and that nobody jumps while the picture is on him.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Sim } from '../src/sim/sim.js';
import { honour, decider } from '../src/football/ai/after.js';

const game = (seed) => new Sim({ seed, settings: { user: null, auto: true, quarterLen: 60, difficulty: 'pro' } });

for (const seed of [3, 11, 24]) test(`watched game ${seed}: to the end, no jumps after the whistle, a player of the game`, () => {
  const s = game(seed), g = s.game, was = s.players.map((e) => ({ x: e.p.x, z: e.p.z })); let deads = 0, up = 0, last = '', jumps = 0, ticks = 0, honours = 0;
  while (g.phase !== 'final' && ticks++ < 200000) {
    s.step(); s.takeEvents();
    if (g.phase === 'dead' && last === 'dead') for (const e of s.players) { const w = was[e.id]; if (e.onField && Math.hypot(e.p.x - w.x, e.p.z - w.z) > 0.6) jumps++; }
    if (g.phase === 'dead' && last !== 'dead') { deads++; const h = honour(s); if (h) { honours++; assert.ok(h.by >= 0 && h.by < 22 && s.players[h.by].team === h.team); } }
    if (g.phase === 'dead' && g.phaseT > 2.5 && g.phaseT < 2.5 + 1 / 60 + 1e-6) up += s.players.filter((e) => e.onField && (e.state === 'up' || e.state === 'getup')).length / 22;
    for (const e of s.players) { assert.ok(Number.isFinite(e.p.x + e.p.z), 'position is a number'); was[e.id].x = e.p.x; was[e.id].z = e.p.z; }
    last = g.phase;
  }
  for (let i = 0; i < 600; i++) s.step();
  assert.equal(g.phase, 'final'); assert.ok(deads > 10); assert.ok(honours > 0);
  assert.equal(jumps, 0, `${jumps} jumps`); assert.ok(up / deads > 0.9, `on their feet after 2.5 s: ${(up / deads).toFixed(2)}`);
  const best = decider(g), win = g.score[0] === g.score[1] ? -1 : g.score[0] > g.score[1] ? 0 : 1; assert.ok(best); if (win >= 0) { assert.equal(best.team, win); assert.equal(s.players[s.play.honour.by].num, best.num); }
});
