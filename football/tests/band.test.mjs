import test from 'node:test';
import assert from 'node:assert/strict';
import { Sim } from '../src/sim/sim.js';
import { Band } from '../src/audio/band.js';
import { Stands } from '../src/audio/stands.js';
import { BANK } from '../src/audio/bank.js';
import { TEAMS } from '../src/football/teams.js';

test('every team has its own song', () => { const list = Array.isArray(TEAMS) ? TEAMS : Object.values(TEAMS); for (const t of list) assert.ok(BANK.band[`song_${t.id}`], t.id); });
test('no music while the ball is live, a hush for the home offense, a roar for the home defense', () => {
  const sim = new Sim({ seed: 8, settings: { fast: false, quarterLen: 240, auto: true, user: null } }), played = []; let on = null, bad = 0, home = [0, 0], away = [0, 0], i = 0;
  const band = new Band((clip, p) => { assert.ok(BANK.band[clip], clip); played.push(clip); on = { seconds: 5, clip, end: Infinity, fade() { if (on === this) on = null; } }; const me = on; me.seconds = BANK.band[clip][0][1]; me.end = p.loop ? Infinity : i / 60 + me.seconds; return me; }), stands = new Stands();
  for (; i < 60 * 60 * 14 && sim.game.phase !== 'final'; i++) {
    sim.step(); const ev = sim.takeEvents(); for (const e of ev) { stands.event(e, sim); band.event(e, sim); } const b = stands.update(1 / 60, sim, 0.3); band.update(1 / 60, sim, false); const g = sim.game;
    if (g.phase === 'live' && sim.play.t > 0.3 && on && on.end > i / 60 && !on.clip.startsWith('song') && g.trying === null) bad++;
    if (g.phase === 'presnap' && g.phaseT > 1.6 && g.down === 3 && !sim.play.special) { const x = sim.play.offTeam === 0 ? home : away; x[0] += b.L; x[1]++; }
  }
  assert.equal(bad, 0); assert.ok(played.length > 4, played.join()); assert.ok(new Set(played).size > 3, played.join());
  assert.ok(home[1] && away[1] && away[0] / away[1] > 1.6 * home[0] / home[1], `third down: home ball ${(home[0] / home[1]).toFixed(2)}, visitors ${(away[0] / away[1]).toFixed(2)}`);
});
test('a crowd that has lost the game goes quiet, a close one does not', () => {
  const loud = (score) => { const sim = new Sim({ seed: 3, settings: { fast: false, quarterLen: 300, auto: true, user: null } }), st = new Stands(); while (!(sim.game.phase === 'presnap' && sim.play.offTeam === 1 && !sim.play.special)) { sim.step(); sim.takeEvents(); } const g = sim.game; g.quarter = 4; g.clock = 70; g.score[0] = score[0]; g.score[1] = score[1]; g.down = 3; let L = 0; for (let i = 0; i < 400; i++) L = st.update(1 / 60, sim, 0.3).L; return L; };
  const close = loud([17, 20]), lost = loud([3, 31]); assert.ok(lost < close * 0.55, `close ${close.toFixed(2)}, lost ${lost.toFixed(2)}`);
});
