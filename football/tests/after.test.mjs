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

test('after the whistle: nobody stops dead or stands about in a stance, everyone has his own way, and a man on the ground is given a hand', async () => {
  const { scenario } = await import('../src/football/scenario.js'), motion = await import('../src/anim/motion.js'), { fileURLToPath } = await import('node:url'); await motion.loadMotion(fileURLToPath(new URL('../assets/anim/motion.bin', import.meta.url)));
  let hands = 0, hard = 0, steps = 0, ready = 0, men = 0; const poses = new Set(), left = new Set(), paces = new Set();
  for (const [seed, off, def] of [[20, 'izr', 'c3sky'], [22, 'ozr', 'mike'], [26, 'duo', 'tampa2'], [23, 'slantflat', 'palms']]) {
    const s = scenario({ seed, off, def, spot: 40, animate: motion, settings: { fast: false, user: null, auto: true, quarterLen: 900, difficulty: 'pro' } }), g = s.game; for (let k = 0; k < 40; k++) s.step(); g.snap(); for (let k = 0; k < 900 && g.phase === 'live'; k++) { s.step(); s.takeEvents(); }
    s.settings.user = 0; s.settings.auto = false; g.hold = true; const was = s.players.map(() => 0), gone = s.players.map(() => 0), fast = s.players.map(() => 0); // somebody looks at it again, so they have all the time
    for (let k = 0; k < 270 && g.phase === 'dead'; k++) {
      s.step(); s.takeEvents(); const t = g.phaseT;
      for (const e of s.players) {
        if (!e.onField) continue; const v = Math.hypot(e.v.x, e.v.z), free = e.state === 'up' && !e.body && !e.act; if (free && e.ai.calm && was[e.id] > 0 && t > 0.6) { steps++; if ((was[e.id] - v) * 60 > 6) hard++; } was[e.id] = free ? v : 0;
        if (free && t > 2) { poses.add(e.anim.still); if (e.anim.still === 'ready') ready++; men++; } if (!gone[e.id] && free && t > 0.9 && v > 0.9 && e.ai.helps < 0) { gone[e.id] = t; left.add(Math.round(t * 5)); } fast[e.id] = Math.max(fast[e.id], t > 2 ? v : 0);
        const a = e.hands.R; if (a.w > 0.5) for (const o of s.players) for (const b of [o.hands.L, o.hands.R]) if (o !== e && o.team === e.team && o.state === 'getup' && b.w > 0.5 && Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < 0.02) hands++;
      }
    }
    for (const v of fast) paces.add(Math.round(v * 3));
  }
  console.log('#', hands, 'ticks hand in hand,', hard, 'hard stops in', steps, 'steps,', ready, 'of', men, 'in a ready stance,', [...poses].join(' '), left.size, 'moments', paces.size, 'paces');
  assert.ok(hands > 20, `ticks hand in hand: ${hands}`); assert.ok(hard / steps < 0.01, `${hard} hard stops in ${steps} steps`); assert.ok(ready / men < 0.02, `${ready} of ${men} in a ready stance`);
  assert.ok(poses.size >= 3, [...poses].join(' ')); assert.ok(left.size >= 8, `different moments to go: ${left.size}`); assert.ok(paces.size >= 6, `different paces: ${paces.size}`);
});
