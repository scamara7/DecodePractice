// The gate every change to the simulation has to pass: every kind of play against every call, every kick, one whole game,
// nothing may throw, go NaN, leave the stadium or differ between two runs of the same seed.  node tools/check.mjs
import { scenario, runPlay } from '../src/football/scenario.js';
import { OFFENSE, DEFENSE } from '../src/football/playbook/index.js';
import { Sim } from '../src/sim/sim.js';
import { setKick } from '../src/football/special.js';
import { YD, FIELD } from '../src/core/units.js';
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
const t0 = performance.now(); let n = 0; const part = process.argv[2];
if (!part) { // three parts that do not depend on each other, side by side: the plays, and the same game twice
  const { spawn } = await import('node:child_process'), run = (a) => new Promise((ok) => { const c = spawn(process.execPath, [new URL(import.meta.url).pathname, a]); let out = ''; c.stdout.on('data', (d) => (out += d)); c.stderr.on('data', (d) => (out += d)); c.on('close', (code) => ok({ code, out: out.trim() })); });
  const [p, a, b] = await Promise.all([run('plays'), run('game'), run('game')]), same = a.out.split('\n').pop() === b.out.split('\n').pop(), ok = !p.code && !a.code && !b.code && same;
  console.log([p.out, a.code ? a.out : '', b.code ? b.out : '', same ? '' : 'same seed, different game'].filter(Boolean).join('\n')); console.log(ok ? `check ok: two identical games, ${((performance.now() - t0) / 1000).toFixed(1)}s` : 'CHECK FAILED'); process.exit(ok ? 0 : 1);
}
if (part === 'plays') OFFENSE.forEach((o, i) => { for (let k = 0; k < 2; k++) {
  const d = DEFENSE[(i * 3 + k * 2) % DEFENSE.length], where = `${o.id} vs ${d.id}`;
  try {
    const sim = scenario({ seed: 100 + i * 7 + k, off: o.id, def: d.id, flip: k === 1, spot: 20 + (i * 9) % 70, hash: k ? 2.8 : -2.8, animate });
    const r = runPlay(sim, { each: (s) => bad(s, where) }); n++;
    if (!r) say(`${where}: never ended`);
  } catch (e) { say(`${where}: ${e.stack.split('\n').slice(0, 3).join(' ')}`); }
} });
if (part === 'plays') for (const [kind, spot] of [['kickoff', 35], ['onside', 35], ['safetykick', 20], ['punt', 20], ['punt', 55], ['fieldgoal', 60], ['fieldgoal', 85], ['pat', 85]]) for (let seed = 1; seed < 3; seed++) { // every kick
  const where = `${kind} from ${spot}, seed ${seed}`; try {
    const s = new Sim({ seed, animate, settings: { fast: true, quarterLen: 900, auto: true } }), g = s.game; g.possession = 0; g.attack = 1; g.quarter = 1; g.choice = null; g.trying = kind === 'pat' ? 0 : null; g.los = (spot - 50) * YD; g.down = 4; g.first = Math.min(FIELD.GOAL_Z, g.los + 6 * YD); g.openDrive(30);
    setKick(g, kind); g.snap(); let i = 0; while (g.phase !== 'dead' && i++ < 1800) { s.step(); s.takeEvents(); if (i % 10 === 0) bad(s, where); } n++; if (g.phase !== 'dead' || !g.up) say(`${where}: never ended`);
  } catch (e) { say(`${where}: ${e.stack.split('\n').slice(0, 3).join(' ')}`); }
}
const game = (seed) => { const s = new Sim({ seed, animate, settings: { fast: true, quarterLen: 180, auto: true } }); let i = 0; while (s.game.phase !== 'final' && i++ < 6e5) { s.step(); s.takeEvents(); if (i % 30 === 0) bad(s, `game ${seed}`); } if (s.game.phase !== 'final') say(`game ${seed} never finished (phase ${s.game.phase})`); return JSON.stringify([s.game.score, s.game.box.plays.length, s.players.map((p) => p.p.x)]); };
let played = ''; if (part === 'game') try { played = game(5); } catch (e) { say('game: ' + e.stack.split('\n').slice(0, 3).join(' ')); }
if (fail.length) { console.log('CHECK FAILED\n' + fail.join('\n')); process.exit(1); }
console.log(part === 'game' ? played : `${n} plays, motion ${animate ? 'on' : 'off'}`);
