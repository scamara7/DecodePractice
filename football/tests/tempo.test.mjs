// Tap, snap, play, hit, next. Counts taps and seconds of a quick game the way a person has them: he needs 0.6 seconds to look at the
// cards and 0.6 more for his thumb. The seconds are the simulation's; on the screen a quick game runs FAST times as fast (src/app/app.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { Sim } from '../src/sim/sim.js';
import { OFFENSE, DEFENSE, DEF } from '../src/football/playbook/index.js';
import { playCard, callCard } from '../src/app/cards.js';
import { firstSteps, suggest, withKick } from '../src/football/advice.js';
import { headline, storyOf } from '../src/app/story.js';
import { kickoffOf, book, record, changeSetup } from '../src/ui/setup.js';

const D = 1 / 60, HIM = 0, EYE = 0.6, THUMB = 0.6, FAST = 1.15;
const quick = (seed, o = {}) => new Sim({ seed, home: 'POR', away: 'ORL', settings: { user: HIM, auto: false, quarterLen: 120, difficulty: 'pro', quick: true, defense: 'big', ...o } });

/**
 * Somebody plays until stop() says so. The computer has the thumbs once the ball is snapped, everything before and after is his:
 * he takes the first card (or pick(g)), snaps, and tap: seconds after the whistle at which he taps the grass, if he does.
 * Returns what happened: [{ at, what: 'cards' | 'call' | 'snap' | 'whistle' | 'told' | 'final', mine, taps, ... }]
 */
function person(sim, { stop = () => false, pick = null, tap = 0, most = 900, eye = EYE } = {}) {
  const g = sim.game, log = []; let t = 0, taps = 0, last = ''; const note = (what, more = {}) => log.push({ at: t, what, mine: g.possession === HIM, taps, no: g.playNo, half: g.quarter > 2, ...more });
  while (g.phase !== 'final' && t < most && !stop(g, log)) {
    if (g.phase !== last) { if (g.phase === 'playcall') note('cards', { down: g.down, ytg: g.yardsToGoal() }); else if (g.phase === 'dead') note('whistle', { why: g.result?.why, turnover: !!g.result?.turnover, kick: !!g.result?.kick, score: g.score.join() }); else if (g.phase === 'paper') note('told', { rows: g.paper.rows.length, least: Math.min(9, ...g.paper.rows.slice(0, -1).map((x) => x.stay)) }); else if (g.phase === 'live') note('snap', { down: g.down, ytg: g.yardsToGoal(), kick: !!sim.play.special }); last = g.phase; }
    if (g.choice) { taps++; g.choose((g.choice.options.find((o) => o.primary) || g.choice.options[0]).id); }
    if (g.phase === 'playcall' && g.phaseT >= eye) { taps++; const O = g.possession === HIM, kick = O && g.kicks().find((k) => k.best); g.callPlay(O ? 'O' : 'D', kick ? kick.id : pick ? pick(g) : g.advice[0].id, false); note('call'); last = g.phase; }
    if (g.phase === 'presnap' && g.possession === HIM && g.phaseT >= THUMB && !sim.play.special && !sim.play.snapped && !g.hasty) { taps++; g.snap(); }
    if (tap && g.phase === 'dead' && g.phaseT >= tap && last === 'dead') { taps++; g.skip(); last = 'tapped'; }
    const away = g.phase === 'live' || g.phase === 'presnap'; sim.settings.user = away ? null : HIM; sim.step(); sim.settings.user = HIM; sim.takeEvents(); t += D;
  }
  if (g.phase === 'final') note('final'); return log;
}
/** Seconds and taps from every whistle after a play of his own to the next event of that kind, while he keeps the ball. */
const after = (log, what) => log.flatMap((x, i) => { if (x.what !== 'whistle' || !x.mine || x.kick || x.why === 'touchdown' || x.turnover) return []; const n = log.slice(i + 1).find((y) => y.what === what || y.what === 'whistle' || y.what === 'told' || y.what === 'final'); return n && n.what === what && n.mine && !n.kick ? [{ s: n.at - x.at, taps: n.taps - x.taps, why: x.why }] : []; });
const mean = (a) => a.reduce((s, v) => s + v, 0) / (a.length || 1), most = (a) => Math.max(...a);

test('One tap to football: his men stand at the line with the ball, four plays lie there, and two taps later it is snapped', () => {
  for (let card = 0; card < 4; card++) {
    const sim = quick(5 + card), g = sim.game; sim.step(); assert.equal(g.phase, 'playcall'); assert.ok(g.lined && g.mine(g.possession), 'his ball, and nobody has to walk anywhere');
    assert.equal(Math.round(g.yardsToGoal()), 75); assert.deepEqual([g.down, Math.round(g.toGoYards())], [1, 10]); assert.equal(g.advice.length, 4); assert.equal(new Set(g.advice.map((x) => x.id)).size, 4);
    for (const e of sim.players) assert.ok(e.onField && Math.hypot(e.p.x - e.ai.home.x, e.p.z - e.ai.home.z) < 3, `${e.slot} is at his place, or takes the last step to it`);
    const log = person(sim, { pick: (G) => G.advice[card].id, stop: (G) => G.phase === 'live' }); assert.equal(g.phase, 'live'); const snap = log[0].at + sim.t; assert.ok(snap < 2, `the ball is snapped after ${snap.toFixed(2)} s`); assert.equal(log.filter((x) => x.what === 'call').length + 1, 2);
  }
});

test('Between plays: the cards are there before two and a half seconds are over, the ball can be snapped before four, two taps', () => {
  const cards = [], snaps = []; for (const seed of [2, 7]) { const log = person(quick(seed, { defense: 'none' }), { most: 230 }); cards.push(...after(log, 'cards')); snaps.push(...after(log, 'snap')); }
  assert.ok(cards.length > 18, `${cards.length} plays`); assert.ok(most(cards.map((x) => x.s)) <= 2.5, `cards after ${most(cards.map((x) => x.s)).toFixed(2)} s at most`); assert.ok(mean(cards.map((x) => x.s)) < 1.7, `${mean(cards.map((x) => x.s)).toFixed(2)} s on average`);
  assert.ok(most(snaps.map((x) => x.s)) <= 4, `snap after ${most(snaps.map((x) => x.s)).toFixed(2)} s at most`); assert.ok(snaps.every((x) => x.taps === 2), 'a card and the snap');
  const quicker = after(person(quick(2, { defense: 'none' }), { most: 90, tap: 0.35 }), 'cards'); assert.ok(quicker.length > 5 && most(quicker.map((x) => x.s)) < 0.6, 'a tap on the grass and the cards are there');
});

test('His touchdown: at the next cards within eight seconds, with presses within one and a half; a plunge is a touchdown like any other', () => {
  const calls = ['glpower', 'dive', 'sneak']; let plunges = 0;
  for (const [seed, gap] of [[1, 0], [2, 0], [3, 0.35], [4, 0.35], [5, 0.35], [6, 0.35]]) {
    const sim = quick(seed, { difficulty: 'rookie' }), g = sim.game; let t = 0, n = 0; sim.step();
    while (n++ < 60000 && !(g.phase === 'dead' && g.result.why === 'touchdown' && sim.play.offTeam === HIM)) {
      if (g.phase === 'dead' && g.result) assert.ok(!(sim.play.offTeam === HIM && g.result.yards > 1.4 && !sim.play.special && g.phaseT < D * 1.5), `over the line and not a touchdown but "${g.result.why}"`);
      if (g.phase === 'playcall') { g.takeOver(HIM, 98.6); g.callPlay('O', calls[n % 3], false); } else if (g.phase === 'dead' || g.phase === 'paper') g.skip(); else if (g.phase === 'presnap' && g.phaseT > 0.6 && !sim.play.special && !sim.play.snapped) g.snap();
      const free = g.phase === 'live' || g.phase === 'presnap'; sim.settings.user = free ? null : HIM; sim.step(); sim.settings.user = HIM; sim.takeEvents();
    }
    assert.equal(g.result.why, 'touchdown'); if (sim.players[g.result.by]?.state !== 'up') plunges++; const score = g.score[HIM]; let next = 0.6;
    while (g.phase !== 'playcall' && g.phase !== 'final' && t < 20) { if (gap && t >= next) { g.skip(); next = t + gap; } sim.step(); sim.takeEvents(); t += D / FAST; }
    assert.ok(t < (gap ? 1.75 : 8.7), `seed ${seed}: ${t.toFixed(2)} s`); assert.ok(g.score[HIM] >= score, 'and the point is on the board or it is not, but nobody waits for it');
  }
  assert.ok(plunges > 0, 'one of them was on the ground');
});

test('A line under the score speaks of the play that has just ended, once, and is gone with the call', async () => {
  const { createView } = await import('../tools/eyes.mjs'), v = createView({ size: '848x988', seed: 2, user: HIM, sim: { settings: { user: HIM, auto: false, quarterLen: 60, difficulty: 'rookie', quick: true, defense: 'big' } } }), { sim, app } = v, g = sim.game;
  let was = null, lines = 0, sheets = 0, t = 0;
  while (g.phase !== 'final' && t < 420) {
    if (g.choice) g.choose((g.choice.options.find((o) => o.primary) || g.choice.options[0]).id); const mine = g.possession === HIM;
    if (g.phase === 'playcall' && g.phaseT >= 1) { const a = app.show.air(), key = a ? `${a.title || a.last}: ${a.line}` : ''; sheets++; if (key) { lines++; assert.notEqual(key, was, `play ${g.playNo + 1}: said again`); was = key; } g.callPlay(mine ? 'O' : 'D', g.advice[0].id, false); }
    if (g.phase === 'presnap') { assert.ok(!app.show.air() || g.phaseT < 0.4, 'gone with the call'); if (mine && g.phaseT >= 0.7 && !sim.play.special && !sim.play.snapped && !g.hasty) g.snap(); }
    if (g.phase === 'dead' && g.phaseT > 1) g.skip(); const live = g.phase === 'live' || g.phase === 'presnap'; sim.settings.user = live ? null : HIM; v.step(1 / 60); sim.settings.user = HIM; t += 1 / 60;
  }
  assert.ok(sheets > 8 && lines > 2, `${lines} lines on ${sheets} sheets`);
});

test('Their ball: told in a few seconds, or only the downs that matter, and one tap brings it back', () => {
  const told = person(quick(3, { defense: 'none' }), { most: 260 }), all = told.flatMap((x, i) => (x.what === 'told' && told[i + 1] ? [{ s: (told[i + 1].at - x.at) / FAST, half: told[i + 1].half !== x.half }] : [])), waits = all.filter((x) => !x.half).map((x) => x.s); // (around the half two of theirs can follow each other, and the break itself takes its time)
  assert.ok(all.length >= 3 && waits.length >= 2, `${all.length} drives`); assert.ok(all.every((x) => x.s < 9), 'with the half between them nine seconds at most'); assert.ok(most(waits) < 6 && mean(waits) < 4.8, `he has the ball again after ${mean(waits).toFixed(1)} s, ${most(waits).toFixed(1)} s at most`); assert.ok(!told.some((x) => x.what === 'cards' && !x.mine), 'he never has to defend');
  for (const x of told) if (x.what === 'told') assert.ok(x.rows <= 5 && x.least > 0.5, `${x.rows} lines, ${x.least.toFixed(2)} s each: he can read them`);
  const big = person(quick(3), { most: 300 }).filter((x) => x.what === 'cards' && !x.mine); assert.ok(big.length >= 2, 'he does defend'); assert.ok(big.every((x) => x.down >= 3 || x.ytg <= 20.5), 'third and fourth down, or inside the twenty');
  const sim = quick(4, { defense: 'all' }), g = sim.game; person(sim, { stop: (G) => G.phase === 'playcall' && G.possession !== HIM }); assert.equal(g.phase, 'playcall'); const from = sim.t; g.giveBack(); person(sim, { stop: (G) => G.phase === 'playcall' && G.possession === HIM }); assert.ok(sim.t - from < 7.5, `one tap, and it is his ball ${(sim.t - from).toFixed(1)} s later`);
});

test('A quick game lasts six to eight minutes, has a half and an end, and overtime gives each side one drive', () => {
  // somebody who looks two seconds at the cards; the replays of its best moments (half a minute to a minute) come on top
  for (const seed of [1, 6]) { const sim = quick(seed), log = person(sim, { eye: 2 }), min = log[log.length - 1].at / 60 / FAST, own = log.filter((x) => x.what === 'snap' && x.mine).length; assert.equal(sim.game.phase, 'final'); assert.ok(min > 4.9 && min < 7.8, `${min.toFixed(1)} minutes`); assert.ok(own >= 15, `${own} plays of his own`);
    const S = storyOf(sim), last = sim.game.box.scores.at(-1); assert.ok(S.title.length < 44 && S.star.line && S.figures.length === 3 && S.figures.every((f) => f.every((x) => String(x).length)), JSON.stringify(S)); assert.deepEqual(last ? last.score : [0, 0], sim.game.score, 'every point is in the books'); }
  const sim = quick(8), g = sim.game; person(sim, { stop: (G) => G.phase === 'playcall' }); g.quarter = 4; g.clock = 0.5; g.score[0] = g.score[1] = 10;
  const log = person(sim, { most: 400 }), extra = []; for (const x of log) if ((x.what === 'cards' || x.what === 'told') && extra[extra.length - 1] !== x.mine) extra.push(x.mine); assert.equal(g.phase, 'final'); assert.ok(g.quarter > 4, 'there was an overtime'); assert.ok(g.untimed() && g.clock === 0, 'without a clock'); assert.ok(extra.includes(false) && extra.includes(true), 'both had the ball');
});

test('Somebody new: plays that work against a defense that sits back, no flags, and after four plays he is one like everybody', () => {
  let gained = 0, won = 0; const N = 12; for (let seed = 1; seed <= N; seed++) {
    const sim = quick(seed * 11, { first: true, defense: 'none' }), g = sim.game, seen = []; let before = 0;
    person(sim, { most: 60, stop: (G) => { if (G.phase === 'playcall' && G.possession === HIM && G.playNo !== before) { before = G.playNo; if (firstSteps(G)) { seen.push(G.call.def?.id); assert.ok(G.easy); } } return G.possession !== HIM || G.box.plays.length >= 4; } });
    assert.ok(seen.length >= 1 && seen.every((id) => ['c4', 'c3sky', undefined].includes(id)), seen.join()); assert.ok(!(g.box.flags || []).length, 'no flag'); const two = g.box.plays.slice(0, 2).reduce((s, x) => s + (x.yards || 0), 0); gained += two; if (two >= 10) won++;
  }
  assert.ok(gained / N > 9, `the first two plays gain ${(gained / N).toFixed(1)} yards`); assert.ok(won >= N / 2, `${won} of ${N} have a first down after two plays`); assert.equal(firstSteps(quick(3).game), null);
});

test('The coach has more than one idea, does not repeat what has just failed, and knows when to go for it', () => {
  const sim = quick(3), g = sim.game; sim.step(); const at = (down, togo, own, o = {}) => { g.down = down; g.los = g.dir * (own - 50) * 0.9144; g.first = g.los + g.dir * togo * 0.9144; Object.assign(g, { quarter: 1, clock: 100 }, o); };
  for (const [name, set, least] of [['first and ten', () => at(1, 10, 40), 6], ['third and long', () => at(3, 9, 40), 4], ['third and short', () => at(3, 1, 40), 3], ['the last minute, behind', () => at(1, 10, 40, { quarter: 4, clock: 25, score: [0, 5] }), 4]]) {
    set(); const seen = new Set(); let was = null; g.box.plays.length = 0;
    for (g.playNo = 1; g.playNo <= 15; g.playNo++) { const S = suggest(sim, 'O'); assert.equal(new Set(S.map((x) => x.id)).size, 4, `${name}: four plays`); assert.notEqual(S[0].id, was, `${name}: ${was} has just failed`); was = S[0].id; seen.add(was); g.box.plays.push({ team: g.possession, off: was, def: 'c3sky', kind: 'pass', yards: 1, air: 5 }); }
    assert.ok(seen.size >= least, `${name}: ${[...seen].join()}`);
  }
  g.box.plays.length = 0; const table = () => withKick(g, g.kicks(), suggest(sim, 'O')).map((x) => x.id), kick = (l) => l.findIndex((id) => id === 'fg' || id === 'punt');
  at(4, 8, 25); assert.equal(kick(table()), 0, 'fourth and eight at his own 25: away with it'); at(4, 8, 80); assert.equal(table()[0], 'fg'); at(4, 8, 45, { quarter: 4, clock: 30, score: [0, 5] }); assert.equal(kick(table()), 3, 'no time left: a kick would be the end of it');
});

test('Everybody begins as a rookie, his second win makes him a pro, and the drives he does not play know the level', () => {
  const level = () => kickoffOf({}).difficulty; assert.equal(level(), 'rookie'); assert.equal(record(), ''); assert.equal(book(true, 'POR', 'SAT'), 'You are 1-0'); assert.equal(level(), 'rookie'); assert.equal(book(false, 'POR', 'COL'), 'You are 1-1');
  assert.match(book(true, 'POR', 'COL'), /Pro/); assert.equal(level(), 'pro'); assert.equal(book(true, 'POR', 'SLC'), '2 wins in a row'); changeSetup('difficulty', 'rookie'); book(true, 'POR', 'STL'); assert.equal(level(), 'rookie', 'he wants it that way'); assert.equal(record(), '4-1');
  const theirs = (difficulty) => { const sim = quick(9, { defense: 'none', difficulty }), g = sim.game; let points = 0; sim.step(); for (let i = 0; i < 60; i++) { g.quarter = 1; g.clock = 110; g.score[0] = g.score[1] = 0; g.takeOver(1, 29); for (let k = 0; g.phase === 'paper' && k < 200; k++) { g.skip(); sim.step(); } points += g.score[1]; } return points / 60; };
  const easy = theirs('rookie'), pro = theirs('pro'), hard = theirs('real'); assert.ok(easy < pro && pro < hard, `${easy.toFixed(1)}, ${pro.toFixed(1)}, ${hard.toFixed(1)} points a drive`); assert.ok(easy < 2.1 && pro > 1.6 && pro < 2.8, `${easy.toFixed(1)}, ${pro.toFixed(1)}`);
});

test('The cards say what a play is in a few plain words', () => {
  for (const c of [...OFFENSE.map((p) => playCard(p)), ...DEFENSE.map((d) => callCard(DEF[d.id]))]) { assert.ok(c.note && c.note.length <= 28, `${c.name}: "${c.note}"`); assert.ok(!/cover \d|personnel|shell|coverage/i.test(c.note), `${c.name}: "${c.note}"`); }
});

test('The headline says how it went', () => {
  const city = (t) => ['Portland', 'Orlando'][t], say = (quarter, ...scores) => headline({ quarter, score: scores.length ? scores.at(-1).slice(-2) : [0, 0], box: { scores: scores.map(([team, q, clock, h, a]) => ({ team, q, clock, score: [h, a] })) } }, city);
  assert.equal(say(4), '0 all. Nobody wins it.'); assert.equal(say(4, [1, 2, 50, 0, 7], [0, 4, 12.6, 8, 7]), 'Portland wins it with 0:12 left'); assert.equal(say(4, [1, 2, 50, 0, 7], [0, 4, 0.2, 8, 7]), 'Portland wins it on the last play');
  assert.equal(say(4, [1, 1, 50, 0, 7], [1, 2, 9, 0, 14], [0, 3, 80, 8, 14], [0, 4, 100, 16, 14]), 'Down 14, Portland comes back'); assert.equal(say(4, [1, 1, 60, 0, 7]), 'Portland never scores'); assert.equal(say(4, [1, 1, 60, 0, 7], [1, 2, 60, 0, 14], [1, 3, 60, 0, 21], [0, 4, 60, 3, 21]), 'Orlando runs away with it');
  assert.equal(say(4, [0, 1, 60, 10, 0], [1, 4, 60, 10, 7]), 'Portland holds on'); assert.equal(say(5, [0, 1, 60, 10, 0], [1, 4, 60, 10, 10], [1, 5, 0, 10, 13]), 'Orlando wins it in overtime'); assert.equal(say(4, [1, 1, 60, 0, 3], [0, 2, 60, 7, 3], [0, 3, 60, 14, 3]), 'Portland wins by 11');
});
