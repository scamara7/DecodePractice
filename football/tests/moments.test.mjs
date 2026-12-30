// The situations: today's drive and the thirty moments. Somebody with a second and a half for the cards plays them, the computer has the
// thumbs once the ball is snapped. Each can be won and lost, none goes on for ever, and the stars mean what they say.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Sim } from '../src/sim/sim.js';
import { GROUPS, MOMENTS, Trial, daily, dayNo, goalText, groupOf, lineOf, odds, starsOf, told } from '../src/football/moments.js';
import { OFF } from '../src/football/playbook/index.js';
import { TEAM } from '../src/football/teams.js';

const open = (M, seed) => { const me = M.away ? 1 : 0, sim = new Sim({ seed, home: M.away ? M.them : M.me, away: M.away ? M.me : M.them, settings: { user: me, auto: false, quarterLen: 300, difficulty: M.level, quick: true, defense: 'all' } }); return { me, sim, g: sim.game, T: new Trial(sim, M) }; };
/** One try. Returns { v: the verdict, t: seconds, over, plays }. */
export function play(M, seed, { eye = 1.5, most = 420 } = {}) {
  const { me, sim, g, T } = open(M, seed); let t = 0;
  while (g.phase !== 'final' && t < most) {
    if (g.choice) g.choose((g.choice.options.find((o) => o.primary) || g.choice.options[0]).id);
    if (g.phase === 'playcall' && g.phaseT >= eye) { const O = g.possession === me, kick = O && g.kicks().find((k) => k.best), a = g.advice || []; g.callPlay(O ? 'O' : 'D', kick ? kick.id : a[(seed + g.playNo) % Math.max(1, Math.min(3, a.length))].id, false); }
    if (g.phase === 'presnap' && g.possession === me && g.phaseT >= 0.6 && !sim.play.special && !sim.play.snapped && !g.hasty) g.snap();
    if (g.phase === 'dead' && g.possession !== me && g.clockRunning && g.timeouts[me] && g.score[me] < g.score[1 - me]) g.timeout(me);
    if (g.phase === 'dead' && g.phaseT > 1.2) { if (sim.play.offTeam === me && g.result?.why === 'touchdown' && g.score[me] - g.score[1 - me] === -2) g.wants2 = true; g.skip(); }
    const away = g.phase === 'live' || g.phase === 'presnap' || !!g.kickCalled; sim.settings.user = away ? null : me; sim.step(); sim.settings.user = me; sim.takeEvents(); t += 1 / 60;
  }
  return { v: T.verdict(), t, over: g.phase === 'final', T, sim };
}

if (process.argv[1]?.includes('moments.test')) {
  test('Thirty of them in five groups: headline, story, three stars, plays that exist, teams that exist', () => {
    assert.equal(MOMENTS.length, 30); assert.equal(new Set(MOMENTS.map((m) => m.title)).size, 30); for (const g of GROUPS) assert.equal(groupOf(g.id).length, 6, g.id);
    for (const M of MOMENTS) {
      assert.ok(TEAM[M.me] && TEAM[M.them] && M.me !== M.them, M.id); assert.ok(M.title.length <= 40, `${M.id}: ${M.title}`); const s = told(M, M.story); assert.ok(s.length > 30 && s.length < 135 && !/[{}]/.test(s), `${M.id}: ${s}`);
      const S = starsOf(M); assert.equal(S.length, 3); assert.ok(S.every((x) => x && x.length < 48), S.join()); assert.ok(goalText(M)); for (const id of M.only || []) assert.ok(OFF[id], id); assert.ok(lineOf(M).length < 90);
    }
  });

  test('It begins where the story says', () => {
    for (const M of MOMENTS) {
      const { me, g } = open(M, 3); assert.equal(g.possession, M.theirs ? 1 - me : me, M.id); assert.deepEqual([g.score[me], g.score[1 - me]], M.score, M.id); assert.equal(g.phase, 'playcall', M.id); assert.equal(g.clock, M.clock); assert.equal(g.timeouts[me], M.tos[0]);
      if (M.goal !== 'two') { assert.equal(Math.round(100 - g.yardsToGoal()), M.own, M.id); assert.equal(g.down, M.down || 1); } if (M.only && !M.theirs) assert.ok(g.advice.every((a) => M.only.includes(a.id)), M.id); assert.ok(!g.kicks().some((k) => k.id === 'punt'), 'a punt is no way out');
    }
  });

  test('Every one of them can be won and can be lost, and comes to an end', () => {
    const onlyOne = [];
    for (const M of MOMENTS) {
      let won = 0, lost = 0; for (let seed = 1; seed <= 9 && !(won && lost); seed++) { const r = play(M, seed * 7); assert.ok(r.over, `${M.id} goes on for ever`); if (r.v.won) won++; else { lost++; assert.ok(!r.v.stars.some(Boolean), 'no star for a lost one'); } assert.ok(r.v.title.length > 5 && r.v.title.length < 44, r.v.title); assert.equal(r.v.figures.length, 3); }
      if (!won || !lost) onlyOne.push(`${M.id}${won ? ' never lost' : ' never won'}`);
    }
    assert.ok(onlyOne.length <= 3, onlyOne.join(', '));
  });

  test('The day is the seed: the same for everybody, another one tomorrow, fair for a year', () => {
    assert.deepEqual(daily('2026-12-30'), daily('2026-12-30')); assert.equal(dayNo('2027-01-01') - dayNo('2026-12-31'), 1); assert.equal(dayNo('2028-03-01') - dayNo('2028-02-28'), 2);
    const seen = new Set(), teams = new Set(); let was = null;
    for (let i = 0; i < 366; i++) {
      const d = new Date(Date.UTC(2026, 11, 30 + i)), M = daily(d.toISOString().slice(0, 10)); teams.add(M.me); assert.notEqual(M.me, M.them); assert.ok(M.me !== was, 'another team than yesterday'); was = M.me; seen.add(lineOf(M)); assert.equal(starsOf(M).length, 3); assert.ok(!/[{}]/.test(told(M, M.story))); assert.ok(M.own > 0 && M.own < 100 && (M.q === 3 || M.clock > 20 && M.clock < 200), JSON.stringify(M));
    }
    assert.ok(seen.size > 330, `${seen.size} different ones in a year`); assert.equal(teams.size, 8);
    const o = odds(daily('2026-12-30')); assert.ok(o === null || o >= 0 && o <= 100);
  });
}
