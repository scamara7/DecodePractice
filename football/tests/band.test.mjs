import test from 'node:test';
import assert from 'node:assert/strict';
import { Sim } from '../src/sim/sim.js';
import { Band } from '../src/audio/band.js';
import { createAudio } from '../src/audio/audio.js';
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
test('what is changed at the line is heard, and so are a pump fake and a ball that slips out of the hands', () => {
  const sim = new Sim({ seed: 12, settings: { fast: false, quarterLen: 120, auto: true } }), camera = { x: 0, y: 6, z: -20 }, audio = createAudio({ seed: 3 }); audio.record().catch(() => {}); while (sim.game.phase !== 'presnap' || sim.play.special) { sim.step(); if (sim.game.choice) sim.game.choose(sim.game.choice.options[0].id); if (sim.t > 200) break; }
  const cues = () => audio.tape().cues.filter((c) => c.k === 'p'); audio.update(1 / 60, { sim, camera, yaw: 0, homeBias: 0.6 });
  for (const [e, want] of [[{ type: 'adjust', kind: 'coverage', id: 'press' }, /defense/], [{ type: 'adjust', kind: 'protection', id: 'max' }, /mike/], [{ type: 'hotRoute', by: 0, route: 'go' }, /call/], [{ type: 'audible', off: true }, /kill/], [{ type: 'pumpfake', by: sim.play.qb }, /whoosh/], [{ type: 'squirt', by: 0 }, /loose/]]) { const n = cues().length; audio.event(e, { sim, camera, homeBias: 0.6 }); assert.ok(cues().slice(n).some((c) => want.test(c.c)), e.type); }
});
test('every sound can be played again and again, also when two files have one of the same name', { timeout: 60000 }, () => {
  const sim = new Sim({ seed: 11, settings: { fast: false, quarterLen: 120, auto: true, user: 0, quick: true, defense: 'big' } }), camera = { x: 0, y: 6, z: -20 }, heard = new Map();
  for (let seed = 1; seed <= 6; seed++) { // the crowd shouts "defense" on third down, and so do three of the men: once the crowd looked for another recording of its only one, for ever
    const audio = createAudio({ seed }); audio.record().catch(() => {}); let n = 0; while (sim.game.phase !== 'final' && n++ < 60 * 240) { sim.step(); if (sim.game.choice) sim.game.choose(sim.game.choice.options[0].id); for (const e of sim.takeEvents()) audio.event(e, { sim, camera, homeBias: 0.6 }); audio.update(1 / 60, { sim, camera, yaw: 0, homeBias: 0.6 }); if (sim.game.phase === 'final') break; }
    for (const c of audio.tape().cues) if (c.k === 'p') { assert.ok(BANK[c.f]?.[c.c]?.[c.i], `${c.f} ${c.c} ${c.i}`); heard.set(`${c.f} ${c.c}`, (heard.get(`${c.f} ${c.c}`) || 0) + 1); }
  }
  assert.ok(heard.get('crowd defense') > 1 && heard.get('men defense') > 1, [...heard].filter(([k]) => k.endsWith('defense')).join());
});
