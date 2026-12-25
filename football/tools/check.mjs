// The gate every change to the simulation has to pass: every kind of play against every call, one whole game,
// nothing may throw, go NaN, leave the stadium or differ between two runs of the same seed.  node tools/check.mjs
import { scenario, runPlay } from '../src/football/scenario.js';
import { OFFENSE, DEFENSE } from '../src/football/playbook/index.js';
import { Sim } from '../src/sim/sim.js';
let animate = null;
try { const m = await import('../src/anim/motion.js'); const { existsSync } = await import('node:fs'); const f = new URL('../assets/anim/motion.bin', import.meta.url); if (existsSync(f)) { await m.loadMotion(f); animate = m; } } catch { /* motion library not there yet */ }
const fail = [], say = (m) => { if (fail.length < 25) fail.push(m); };
const bad = (sim, where) => {
  for (const e of sim.players) {
    if (!Number.isFinite(e.p.x + e.p.y + e.p.z + e.v.x + e.v.z + e.yaw)) return say(`${where}: ${e.slot} is NaN at ${sim.play.t.toFixed(2)}s`);
    if (Math.abs(e.p.x) > 40 || Math.abs(e.p.z) > 75 || e.p.y > 4 || e.p.y < -0.5) return say(`${where}: ${e.slot} at ${e.p.x.toFixed(1)}, ${e.p.y.toFixed(1)}, ${e.p.z.toFixed(1)}`);
    if (Math.hypot(e.v.x, e.v.z) > 13.5) return say(`${where}: ${e.slot} moves at ${Math.hypot(e.v.x, e.v.z).toFixed(1)} m/s`);
  }
  if (!Number.isFinite(sim.ball.p.x + sim.ball.p.y + sim.ball.p.z)) say(`${where}: ball is NaN`);
};
const t0 = performance.now(); let n = 0;
OFFENSE.forEach((o, i) => { for (let k = 0; k < 2; k++) {
  const d = DEFENSE[(i * 3 + k * 2) % DEFENSE.length], where = `${o.id} vs ${d.id}`;
  try {
    const sim = scenario({ seed: 100 + i * 7 + k, off: o.id, def: d.id, flip: k === 1, spot: 20 + (i * 9) % 70, hash: k ? 2.8 : -2.8, animate });
    const r = runPlay(sim, { each: (s) => bad(s, where) }); n++;
    if (!r) say(`${where}: never ended`);
  } catch (e) { say(`${where}: ${e.stack.split('\n').slice(0, 3).join(' ')}`); }
} });
const game = (seed) => { const s = new Sim({ seed, animate, settings: { fast: true, quarterLen: 240, auto: true } }); let i = 0; while (s.game.phase !== 'final' && i++ < 6e5) { s.step(); s.takeEvents(); if (i % 30 === 0) bad(s, `game ${seed}`); } if (s.game.phase !== 'final') say(`game ${seed} never finished (phase ${s.game.phase})`); return JSON.stringify([s.game.score, s.game.box.plays.length, s.players.map((p) => p.p.x)]); };
try { if (game(5) !== game(5)) say('same seed, different game'); } catch (e) { say('game: ' + e.stack.split('\n').slice(0, 3).join(' ')); }
if (fail.length) { console.log('CHECK FAILED\n' + fail.join('\n')); process.exit(1); }
console.log(`check ok: ${n} plays, 2 games, ${((performance.now() - t0) / 1000).toFixed(1)}s, motion ${animate ? 'on' : 'off'}`);
