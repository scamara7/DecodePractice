// The front of the season: the decision of the week, the headlines, the watched result, the cup and the next year. No browser: the career runs on a
// stand-in for the app, exactly the calls the page makes.   node --test tests/week.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { Career } from '../src/app/career.js';
import * as S from '../src/football/season.js';
import { offers, choose, focusOf, prepare, brought } from '../src/football/focus.js';
import { ahead, after, starOf } from '../src/football/news.js';
import { summer, toResign, toFree, freeDay, toDraft, draftOn, toCamp, FREE_DAYS } from '../src/football/offseason.js';
import { OFF } from '../src/football/playbook/index.js';

const app = () => ({ cups: 0, progress: { title() { app.cups++; } }, ui: { toast() {} } });
const league = (seed = 7, user = 'POR') => S.newLeague({ seed, user, minutes: 2, difficulty: 'pro', quick: true });
const clean = (s, max, what) => { assert.ok(typeof s === 'string' && s.length > 3, `${what}: empty`); assert.ok(!/undefined|NaN|null|\[object/.test(s), `${what}: "${s}"`); assert.ok(s.length <= max, `${what}: ${s.length} letters: "${s}"`); };

test('every week three different things to work on, each with a picture and its gain, and one of them counts', () => {
  const seen = new Set();
  for (const user of ['POR', 'MEM']) for (const L = league(3, user); S.playing(L) && S.gameOf(L, user); S.finishWeek(L)) {
    const all = offers(L); assert.equal(all.length, 3); assert.equal(new Set(all.map((x) => x.id)).size, 3);
    for (const x of all) { seen.add(x.id); clean(x.name, 24, 'name'); clean(x.gain, 104, 'gain'); assert.ok(x.art.shirt !== undefined || x.art.big || x.art.icon || OFF[x.art.play], 'picture'); }
    assert.equal(focusOf(L).id, all[1].id); choose(L, all[2].id); assert.equal(focusOf(L).id, all[2].id); choose(L, 'nothing'); assert.equal(focusOf(L).id, all[2].id); choose(L, all[S.playing(L) && L.week % 2 ? 0 : 1].id);
  }
  for (const id of ['run', 'shot', 'rest', 'trick', 'third', 'signals', 'rush', 'ball']) assert.ok(seen.has(id), `${id} never comes`);
});

test('whoever rests does not play, is fresh afterwards and better in the next game', () => {
  let n = 0;
  for (const seed of [1, 2, 3]) for (const L = league(seed); L.week < S.WEEKS;) {
    const F = offers(L)[0]; if (F.id !== 'rest') { S.finishWeek(L); continue; }
    n++; choose(L, 'rest'); const g = S.gameOf(L, L.user), m = L.teams[L.user].men.find((x) => x.pid === F.pid); S.finishWeek(L); assert.ok(!g.r.m.some(([pid]) => pid === F.pid), 'he has numbers from a game he did not play'); assert.equal(m.legs, 1); clean(brought(L, F, g, 0), 90, 'brought');
    const next = S.gameOf(L, L.user); if (!next || m.out) continue; const rosters = S.gameSetup(L, next).rosters, me = next.h === L.user ? 0 : 1, him = rosters[me].men.find((x) => x.pid === F.pid); assert.ok(him.rt.agility > m.rt.agility, 'no spring in his legs');
  }
  assert.ok(n > 3, 'nobody is ever tired');
});

test('the work goes into the game rosters and nowhere else', () => {
  const L = league(5), g = S.gameOf(L, L.user), me = g.h === L.user ? 0 : 1;
  for (const id of ['run', 'shot', 'rush', 'ball']) {
    const s = S.gameSetup(L, g), own = s.rosters[me].men, before = JSON.stringify(L.teams), all = offers(L); if (!all.some((x) => x.id === id)) continue; choose(L, id); prepare(L, s.rosters, me, false); assert.equal(JSON.stringify(L.teams), before, 'the men of the league have changed');
    if (id === 'rush') assert.ok(own.some((m) => m.pos === 'DE' && m.rt.passRushFinesse > L.teams[L.user].men.find((x) => x.pid === m.pid).rt.passRushFinesse));
  }
});

test('a headline before and after every game, for every team, that fits and says something', () => {
  const heads = new Map();
  for (const user of S.IDS) for (const L = league(11, user); S.playing(L);) {
    const g = S.gameOf(L, user), w = L.week; if (g) { const a = ahead(L, g); clean(a.head, 44, 'before'); clean(a.line, 130, 'line before'); heads.set(a.head, (heads.get(a.head) || 0) + 1); assert.ok(starOf(L, S.otherTeam(g, user)), 'nobody to watch'); }
    S.finishWeek(L); const b = after(L, w); assert.equal(!!b, !!g); if (b) { clean(b.head, 76, 'after'); clean(b.line, 130, 'line after'); assert.equal(b.won, S.winner(g) ? S.winner(g) === user : null); assert.ok(b.star, 'no man of the game'); }
  }
  assert.ok(Math.max(...heads.values()) < 16, `one headline ${Math.max(...heads.values())} times`);
});

test('the whole summer in one call, from every step of it', () => {
  const steps = [() => {}, toResign, (L) => { toResign(L); toFree(L); freeDay(L); }, (L) => { toResign(L); toFree(L); while (L.day < FREE_DAYS) freeDay(L); toDraft(L); draftOn(L); }, (L) => { toResign(L); toFree(L); toDraft(L); draftOn(L); while (L.phase === 'draft' && L.pick < L.order?.length) summer(L); if (L.phase === 'draft') toCamp(L); }];
  for (const step of steps) { const L = league(13, 'ORL'); while (S.playing(L)) S.finishWeek(L); assert.equal(L.phase, 'review'); step(L); if (L.phase !== 'regular') summer(L); assert.equal(L.phase, 'regular'); assert.equal(L.year, 2); assert.equal(L.week, 0); assert.ok(L.teams.ORL.men.length >= 46, 'men are missing'); assert.equal(offers(L).length, 3); }
});

test('the page can walk through two years with one button', () => {
  const a = app(), C = new Career(a); C.act({ do: 'create', slot: 0, user: 'SAC', seed: 21, difficulty: 'pro', quick: true }); assert.equal(C.L.quick, true); let games = 0;
  for (let i = 0; i < 60 && C.L.year < 3; i++) {
    if (!S.playing(C.L)) { assert.ok(C.L.history.length, 'no cup'); C.act({ do: 'summer' }); continue; }
    if (!S.gameOf(C.L, 'SAC')) { C.act({ do: 'simTo', week: 16 }); assert.equal(C.was, null); continue; }
    C.act({ do: 'focus', id: offers(C.L)[i % 3].id }); C.act({ do: 'sim' }); games++; assert.ok(C.was && !C.was.seen, 'nothing to watch'); const A = after(C.L, C.was.w); assert.ok(A.g.r.sc.every((x) => x.length === 6)); if (A.g.r.sc.length) assert.deepEqual(A.g.r.sc.at(-1).slice(3, 5), A.g.r.s, 'the last score is not the result'); C.act({ do: 'seen' }); assert.equal(C.was, null);
  }
  assert.equal(C.L.year, 3); assert.ok(games >= 28);
});

test('scores of drives that are only told stand in the list, points after belong to their touchdown', () => {
  const C = new Career(app()); Object.assign(C, { sc: [], score: [0, 0] }); const by = { last: 'Reed' }, from = { last: 'Cole' };
  C.tell([{ how: 'pass', by, from, q: 1, clock: 40, y: 22, td: true, points: [0, 6] }, { how: 'try', q: 1, clock: 40, good: true, points: [0, 1] }]); C.tell([{ how: 'fg', by, q: 2, clock: 9, y: 38, points: [0, 3] }, { how: 'run', by, q: 2, clock: 5, y: 4, points: [0, 0] }]);
  assert.deepEqual(C.sc, [[1, 1, 40, 0, 7, 'Reed, 22-yard pass from Cole, kick good'], [1, 2, 9, 0, 10, 'Reed, 38-yard field goal']]);
});
