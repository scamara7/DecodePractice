// His career: what one game writes into it, forty goals that can be reached, levels that bring something, and the row of days.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Sim } from '../src/sim/sim.js';
import { Count, GIFTS, GOALS, PARTS, TOP, add, addStars, addTitle, join, levelOf, near, needs, newCareer, share } from '../src/football/goals.js';
import { TEAMS } from '../src/football/teams.js';
import { EARNED, contrast, lab, pickKits, clash } from '../src/football/uniforms.js';
import { Progress } from '../src/app/progress.js';
import { Challenges, dayKey } from '../src/app/challenges.js';
import { daily, MOMENTS } from '../src/football/moments.js';
import { Kept } from '../src/app/kept.js';
import { nextOn, roadOf } from '../src/football/road.js';
import { ahead, book, matchSetup, road } from '../src/ui/setup.js';

const game = (seed, more = {}) => new Sim({ seed, home: 'POR', away: 'STL', settings: { user: 0, auto: false, quarterLen: 60, difficulty: 'rookie', quick: true, defense: 'big', ...more } });
function run(sim, see) {
  const g = sim.game; let t = 0; while (g.phase !== 'final' && t < 1500) {
    if (g.choice) g.choose((g.choice.options.find((o) => o.primary) || g.choice.options[0]).id); if (g.phase === 'playcall' && g.phaseT >= 1) { const a = g.advice || []; g.callPlay(g.possession ? 'D' : 'O', a[g.playNo % Math.min(3, a.length)].id, false); }
    if (g.phase === 'presnap' && g.possession === 0 && g.phaseT >= 0.6 && !sim.play.special && !sim.play.snapped && !g.hasty) g.snap(); if (g.phase === 'dead' && g.phaseT > 1.2) g.skip();
    const away = g.phase === 'live' || g.phase === 'presnap' || !!g.kickCalled; sim.settings.user = away ? null : 0; sim.step(); sim.settings.user = 0; see(sim.takeEvents()); t += 1 / 60;
  } return sim;
}

test('what is counted during a game is what the box score says afterwards', () => {
  const sim = game(5), C = new Count(sim, 0); run(sim, (ev) => { for (const e of ev) C.event(e); C.tick(); }); const r = C.end(), T = sim.game.box.team[0], g = sim.game;
  assert.equal(g.phase, 'final'); assert.ok(Math.abs(r.yards - (T.passYds + T.rushYds - T.sackYds)) < 12, `${r.yards} against ${T.passYds + T.rushYds - T.sackYds}`); assert.equal(r.tdPass, T.passTD); assert.equal(r.sacks, g.box.plays.filter((p) => p.team === 1 && p.res === 'sack').length, 'those he was there for, not those he was told about'); assert.equal(r.by, g.score[0] - g.score[1]); assert.ok(r.hit > 500 && r.hit < 5000); assert.ok(r.speed > 10 && r.speed < 25); assert.ok(Object.keys(r.calls).length > 3); assert.ok(r.hands > 0 && r.first > 0);
});
test('forty goals in five parts, each with words, and none of them is there from the start', () => {
  const S = newCareer(); assert.equal(GOALS.length, 40); for (const p of PARTS) assert.equal(GOALS.filter((g) => g.g === p.id).length, 8); assert.equal(new Set(GOALS.map((g) => g.name)).size, 40);
  for (const g of GOALS) { assert.equal(share(S, g), 0, g.id); assert.ok(g.text.length < 64 && !/[.]$/.test(g.text), g.text); assert.ok(g.xp >= 50 && g.xp <= 500); } assert.equal(near(S).length, 3);
});
test('a game pays, goals are reached once, levels go up and every one brings something', () => {
  const S = newCareer(), r = { yards: 250, rush: 90, pass: 160, td: 3, tdPass: 2, long: 22, brokenOne: 1, broken: 5, sacks: 1, takes: 0, won: 1, by: 10, hit: 1500, calls: { mesh: 3 } }, a = add(S, r, { level: 'rookie' });
  assert.ok(a.goals.some((g) => g.id === 'won1') && a.goals.some((g) => g.id === 'long15')); assert.equal(a.xp, S.xp); assert.equal(a.to.level, levelOf(S.xp).level); assert.ok(a.to.level >= 2, 'the first win is worth a level'); assert.equal(a.gifts.length, a.to.level - 1);
  const b = add(S, r, { level: 'pro' }); assert.ok(!b.goals.some((g) => g.id === 'won1')); assert.ok(b.goals.some((g) => g.id === 'pro1')); assert.equal(S.run, 2); assert.equal(S.all.yards, 500); add(S, { ...r, won: 0, by: -3 }, { level: 'pro' }); assert.equal(S.run, 0); assert.equal(S.runBest, 2); assert.equal(S.lost, 1);
  const part = add(S, r, { part: true }); assert.ok(part.xp < b.xp); assert.equal(S.games, 3, 'a situation is not a game'); const s = addStars(S, 2, 15, 1); assert.ok(s.goals.some((g) => g.id === 'stars15')); assert.equal(addTitle(S).goals[0].id, 'title1'); assert.equal(join(null, s), s); assert.equal(join(a, b).xp, a.xp + b.xp);
  let xp = 0; for (let l = 1; l < TOP; l++) { assert.equal(levelOf(xp).level, l); assert.equal(GIFTS.filter((g) => g.level === l + 1).length, 1); xp += needs(l); } assert.equal(levelOf(xp).level, TOP); assert.equal(levelOf(1e9).f, 1);
});
test('the earned uniforms can be read and told apart from every other team', () => {
  for (const t of TEAMS) for (const k of EARNED) { const u = t.uniforms[k], j = u.jersey; assert.ok(Math.abs(lab(j.number)[0] - lab(j.base)[0]) > 28 || contrast({ ...u, jersey: { base: j.number } }, u) > 28, `${t.id} ${k}`); for (const o of TEAMS) if (o !== t) { const K = pickKits(t, o, [k, null], 0); assert.equal(K[0], k); assert.ok(!clash(t, K[0], o, K[1]), `${t.id} ${k} against ${o.id}`); } }
});
test('today, yesterday and the day after a month: the row of days, stars that stay, one opens the next', () => {
  const app = { progress: { stars() {} }, session: { sim: null }, bus: { emit() {} } }, C = new Challenges(app); C.done = {}; C.days = {};
  assert.equal(dayKey(1, new Date(2026, 11, 31)), '2027-01-01'); assert.equal(dayKey(-1, new Date(2028, 2, 1)), '2028-02-29'); assert.ok(C.wait() > 0 && C.wait() <= 86400); assert.equal(C.streak, 0); assert.equal(C.row(7).length, 7); assert.ok(C.row(7)[6].today);
  C.days[dayKey(-1)] = { s: 1, n: 1 }; C.days[dayKey(-2)] = { s: 7, n: 2 }; assert.equal(C.streak, 2, 'today is still to come'); C.days[dayKey()] = { s: 0, n: 3 }; assert.equal(C.streak, 2); C.days[dayKey()].s = 3; assert.equal(C.streak, 3); C.days[dayKey(-2)].s = 0; assert.equal(C.streak, 2);
  const [a, b] = MOMENTS; assert.ok(C.open(a) && !C.open(b)); C.done[a.id] = { s: 1, n: 1 }; assert.ok(C.open(b)); assert.equal(C.next(a), b); assert.equal(C.stars, 1); C.done[a.id].s = 7; assert.equal(C.stars, 3); assert.equal(MOMENTS.filter((m) => C.open(m)).length, 6); assert.equal(C.day('2026-12-30').title, daily('2026-12-30').title);
});
test('what is worn has to be earned', () => {
  const P = new Progress({ bus: { emit() {} } }); P.S = newCareer(); P.wear('finish', 'matte'); assert.equal(P.worn('finish'), ''); P.S.xp = 1000; P.wear('finish', 'matte'); assert.equal(P.worn('finish'), 'matte'); P.wear('finish', 'matte'); assert.equal(P.worn('finish'), ''); assert.deepEqual(P.kits(TEAMS[0], TEAMS[1], 0), pickKits(TEAMS[0], TEAMS[1])); P.S.xp = 1e6; P.wear('kit', 'dark'); assert.equal(P.kits(TEAMS[0], TEAMS[1], 0)[0], 'dark'); assert.equal(P.kits(TEAMS[0], TEAMS[1], 1)[1], 'dark');
});
test('a goal is his in the moment he reaches it, he hears of it, and it counts once', () => {
  const heard = [], sim = game(9), app = { session: { sim, card: null }, trials: {}, ui: { toast: (t) => heard.push(t) }, bus: { emit() {} } }, P = new Progress(app), plain = newCareer(), C = new Count(sim, 0); let mid = 0; P.S = newCareer(); P.begin();
  run(sim, (ev) => { for (const e of ev) { P.event(e); C.event(e); } C.tick(); P.tick(); if (sim.game.phase !== 'final') mid = Object.keys(P.S.got).length; });
  const r = add(plain, C.end(), { level: 'rookie' }); assert.ok(mid >= 1, 'something before the end'); assert.deepEqual(Object.keys(P.S.got).sort(), Object.keys(plain.got).sort()); assert.equal(P.S.xp, plain.xp); assert.equal(P.report.xp, r.xp); assert.equal(P.report.goals.length, r.goals.length); assert.equal(P.report.from.level, 1); assert.deepEqual(P.report.to, r.to);
  assert.ok(heard.length && heard.length <= mid && heard.every((t, i) => t.startsWith(`Goal ${i + 1} of 40: `) && t.length < 36), heard.join(', '));
});
test('what a new level brings is worn at once, until he chooses for himself', () => {
  const P = new Progress({}), S = P.S = newCareer(), earn = (xp) => P.pay(addStars(S, xp / 40, 0, 0)); earn(400); assert.equal(P.level.level, 2); assert.equal(P.worn('finish'), 'matte'); assert.equal(P.report.gifts[0].on, true);
  assert.equal(P.paint, '', 'he puts it on when the bar is there'); P.unveil(); assert.equal(P.paint, 'matte'); earn(4000); assert.equal(P.level.level, 7); assert.equal(P.worn('finish'), 'metallic'); assert.equal(P.paint, 'matte'); assert.equal(P.worn('joy'), 'tdSlide'); assert.equal(P.worn('kit'), 'dark'); assert.equal(P.worn('ball'), '', 'the ball is up to him'); P.leave(); assert.equal(P.paint, 'metallic');
  P.wear('finish', 'matte'); P.wear('joy', 'tdSlide'); earn(20000); assert.equal(P.worn('finish'), 'matte', 'his own choice stays'); assert.equal(P.worn('joy'), '', 'and so does nothing'); assert.equal(P.worn('kit'), GIFTS.filter((g) => g.kind === 'kit' && g.level <= P.level.level).pop().id);
});
test('the road: seven teams, each win opens the next, all seven beaten start it again a level harder', () => {
  for (const t of TEAMS) { const L = roadOf(t.id); assert.equal(L.length, 7); assert.equal(new Set(L.map((s) => s.id)).size, 7); assert.ok(!L.some((s) => s.id === t.id)); assert.ok(L.filter((s) => s.away).length >= 3); for (const s of L) assert.ok(s.line.length <= 30, s.line); assert.equal(nextOn(t.id, []).n, 1); }
  const S = matchSetup(); Object.assign(S, { beat: [], lap: 0, slump: 0, won: 0, lost: 0, run: 0, own: false, difficulty: 'rookie' }); let last = ''; const seen = [];
  for (let i = 0; i < 7; i++) { const s = ahead('MEM'); seen.push(s.difficulty); assert.equal(s.n, i + 1); assert.equal(road('MEM').filter((x) => x.done).length, i); last = book(true, 'MEM', s.id); }
  assert.deepEqual(seen, ['rookie', 'rookie', 'pro', 'pro', 'pro', 'pro', 'allpro']); assert.equal(last, 'You have beaten them all'); assert.equal(S.lap, 1); assert.equal(ahead('MEM').n, 1); assert.equal(ahead('MEM').difficulty, 'pro');
  const them = ahead('MEM').id; book(false, 'MEM', them); assert.equal(ahead('MEM').id, them, 'the same team again'); assert.match(book(false, 'MEM', them), /Rookie/); assert.equal(ahead('MEM').difficulty, 'rookie', 'a step easier after two losses'); assert.match(book(true, 'MEM', them), /All-Pro/); S.own = true; S.difficulty = 'real'; assert.equal(ahead('MEM').difficulty, 'real', 'he has chosen for himself');
});
test('a game that is left in the middle goes on where it was', async () => {
  const app = { teams: [TEAMS[0], TEAMS[4]], kits: ['home', 'away'], settings: { time: 'night', weather: 'clear' }, session: { sim: game(9) }, progress: { count: null, begin(from) { this.count = new Count(app.session.sim, 0, from); } }, startGame(o) { asked = o; app.session = { sim: game(10, o.rules) }; app.kept.begin(true); app.progress.begin(); return Promise.resolve(true); } }; let asked = null, n = 0;
  app.kept = new Kept(app); app.kept.begin(true); app.progress.begin(); const { sim } = app.session, g = sim.game;
  run(sim, (ev) => { for (const e of ev) app.progress.count?.event(e); app.progress.count?.tick(); if (n < 9 && g.phase !== 'final') { const was = app.kept.o; app.kept.tick(); if (app.kept.o !== was) n++; } }); const { snap, go, count } = app.kept.o, W = app.kept.waits;
  assert.equal(n, 9); assert.equal(W.me, snap.score[0]); assert.equal(W.quarter, snap.quarter); assert.equal(go.home, 'POR'); assert.ok(count.yards > 0); JSON.parse(JSON.stringify(app.kept.o));
  await app.kept.resume(); const h = app.session.sim.game; assert.equal(asked.again, true); assert.equal(asked.rules.quarterLen, 60); assert.deepEqual(h.score, snap.score); assert.ok(h.quarter === snap.quarter || snap.clock < 1 && h.quarter === snap.quarter + 1); assert.equal(app.progress.count.r.yards, count.yards); assert.ok(app.kept.o, 'still kept until the next whistle');
  run(app.session.sim, () => app.kept.tick()); assert.equal(app.session.sim.game.phase, 'final'); assert.equal(app.kept.o, null, 'nothing waits when it is over'); assert.ok(app.session.sim.game.score[0] >= snap.score[0]);
});
