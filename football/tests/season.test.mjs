// Season mode: the league on paper from the first week to the next year.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../src/football/season.js';
import * as O from '../src/football/offseason.js';
import { pack, unpack } from '../src/football/save.js';
import { unpackTeam, unpackLine } from '../src/football/ledger.js';
import { habits } from '../src/football/scout.js';

const year = (L) => { while (S.playing(L)) S.finishWeek(L, null); };
const summer = (L) => { O.toResign(L); O.toFree(L); while (L.day <= O.FREE_DAYS) O.freeDay(L); O.toDraft(L); O.draftOn(L, true); O.toCamp(L); };

test('every team meets every other team twice, once at home, one game a week', () => {
  const L = S.newLeague({ seed: 3, user: 'POR' }), met = new Map();
  for (let w = 0; w < S.WEEKS; w++) { const seen = new Set(); for (const g of S.gamesIn(L, w)) { for (const id of [g.h, g.a]) { assert.ok(!seen.has(id)); seen.add(id); } met.set(`${g.h}-${g.a}`, (met.get(`${g.h}-${g.a}`) || 0) + 1); } assert.equal(seen.size, 8); }
  assert.equal(met.size, 56); assert.ok([...met.values()].every((n) => n === 1));
});
test('the table adds up and the first four play on', () => {
  const L = S.newLeague({ seed: 4, user: 'SAC' }); for (let i = 0; i < S.WEEKS; i++) S.finishWeek(L, null);
  const T = S.standings(L); assert.equal(T.reduce((s, r) => s + r.w - r.l, 0), 0); assert.equal(T.reduce((s, r) => s + r.pf - r.pa, 0), 0); for (let i = 1; i < 8; i++) assert.ok(S.pct(T[i - 1]) >= S.pct(T[i]));
  const semi = S.gamesIn(L, S.WEEKS); assert.deepEqual(semi.map((g) => [g.h, g.a]), [[T[0].id, T[3].id], [T[1].id, T[2].id]]); year(L); assert.equal(L.phase, 'review'); assert.ok(S.winner(L.games.at(-1)));
});
test('the box score of a game agrees with itself', () => {
  const L = S.newLeague({ seed: 5, user: 'ORL' }); S.finishWeek(L, null);
  for (const g of S.gamesIn(L, 0)) g.r.t.map(unpackTeam).forEach((t, i) => {
    const id = i ? g.a : g.h, men = g.r.m.filter(([pid]) => S.findMan(L, pid).team === id).map(([, l]) => unpackLine(l)), sum = (k) => men.reduce((s, r) => s + (r[k] || 0), 0);
    assert.equal(sum('passYds'), t.passYds); assert.equal(sum('recYds'), t.passYds); assert.equal(sum('rushYds'), t.rushYds); assert.equal(sum('rec'), t.comp); assert.equal(g.r.line[i].reduce((a, b) => a + b, 0), g.r.s[i]);
  });
});
test('a season saved at any step goes on exactly as it would have', () => {
  let A = S.newLeague({ seed: 6, user: 'COL' }), B = unpack(pack(A));
  for (let i = 0; i < 16; i++) { S.finishWeek(A, null); S.finishWeek(B, null); B = unpack(pack(B)); } summer(A); summer(B); O.toSeason(A); O.toSeason(B); assert.equal(pack(A), pack(B));
});
test('ten years: rosters full, under the cap, the league keeps its level, the save stays small', () => {
  const t0 = process.cpuUsage(), L = S.newLeague({ seed: 7, user: 'SLC' }), level = () => { const all = S.IDS.flatMap((id) => L.teams[id].men); return all.reduce((s, m) => s + S.overall(m), 0) / all.length; }, first = level(), champs = new Set();
  for (let y = 0; y < 10; y++) { year(L); champs.add(L.history.at(-1).champ); summer(L); if (O.notReady(L)) O.squad(L, L.user); O.toSeason(L); for (const id of S.IDS) { assert.ok(L.teams[id].men.length <= 49 && L.teams[id].men.length >= 44, `${id} ${L.teams[id].men.length}`); assert.ok(S.payroll(L.teams[id]) <= S.CAP + 0.1); assert.ok(L.teams[id].men.every((m) => !L.free.includes(m))); } }
  assert.equal(L.history.length, 10); assert.ok(champs.size >= 2); assert.ok(Math.abs(level() - first) < 4, `${first} ${level()}`); assert.ok(pack(L).length < 700000); const used = process.cpuUsage(t0); assert.ok((used.user + used.system) / 1e6 < 60, 'seconds of computing time, whatever else the machine is doing');
});
test('the scouting report adds up to a hundred', () => { for (const id of S.IDS) for (const k of ['off', 'def']) assert.ok(Math.abs(habits(id)[k].reduce((s, x) => s + x.share, 0) - 1) < 1e-6); });
test('a tied playoff game goes into another overtime, a tied league game ends', async () => {
  const { Sim } = await import('../src/sim/sim.js');
  for (const must of [true, false]) { const s = new Sim({ seed: 3, settings: { auto: true, fast: true, quarterLen: 180, must } }), g = s.game; g.choice = null; g.quarter = 5; g.had = [true, true]; g.timeouts = [2, 2]; g.clock = 0; g.endQuarter(); assert.equal(g.phase === 'final', !must); if (must) { assert.equal(g.quarter, 6); let i = 0; while (g.phase !== 'final' && i++ < 400000) { s.step(); s.takeEvents(); } assert.equal(g.phase, 'final'); assert.notEqual(g.score[0], g.score[1]); } }
});
