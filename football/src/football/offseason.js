// From the last whistle of one season to the first of the next: awards, goodbyes, contracts, three days of free agency, the
// draft and a summer of growing older. One phase at a time; every phase can be left with one tap and the computer teams do
// the same work with the same rules.
import { clamp } from '../core/math.js';
import { overall, NEED } from './roster.js';
import { makePlayer } from './ratings.js';
import { addLine, worth, packLine, unpackLine } from './ledger.js';
import * as P from './people.js';
import * as News from './news.js';
import { IDS, CAP, WEEKS, dice, standings, records, recordText, winner, loser, room, payroll, sign, release, keepDepth, sortDepth, giveNumber, nextSeason, giveMan } from './season.js';

export const ROUNDS = 6, FREE_DAYS = 3;
const everyone = (L) => IDS.flatMap((id) => L.teams[id].men.map((m) => ({ m, team: id })));

// ---------------------------------------------------------------- awards
/** Eleven and eleven: the best season at every spot, by the numbers where there are numbers and by the ratings where there are none. */
function allLeague(L, all, rank) {
  const spot = { QB: 1, HB: 1, WR: 3, TE: 1, T: 2, G: 2, C: 1, DE: 2, DT: 2, OLB: 1, MLB: 1, CB: 3, FS: 1, SS: 1, K: 1, P: 1 }, line = 'T G C'.split(' ');
  const score = ({ m, team }) => (line.includes(m.pos) ? overall(m) + (9 - rank[team]) * 0.5 + (m.st.g || 0) * 0.3 : m.pos === 'P' ? (m.st.puntYds || 0) / (m.st.punts || 99) : worth(m.st) + overall(m) * 0.15);
  return Object.entries(spot).flatMap(([pos, n]) => all.filter((x) => x.m.pos === pos && (m9(x.m) || pos === 'P')).sort((a, b) => score(b) - score(a)).slice(0, n).map((x) => x.m.pid));
}
const m9 = (m) => (m.st.g || 0) >= 7;
export function endSeason(L) {
  const S = standings(L), rank = Object.fromEntries(S.map((r) => [r.id, r.seed])), all = everyone(L), last = L.games.find((g) => g.w === WEEKS + 1), champ = winner(last), second = loser(last);
  const best = (list, f) => list.reduce((a, b) => (!a || f(b) > f(a) ? b : a), null), val = (x) => worth(x.m.st) + (9 - rank[x.team]) * 3 + (x.m.pos === 'QB' ? 14 : 0), off = all.filter((x) => P.unitOf(x.m.pos) === 'O'), def = all.filter((x) => P.unitOf(x.m.pos) === 'D');
  const tag = (x, why) => x && { pid: x.m.pid, name: `${x.m.first} ${x.m.last}`, pos: x.m.pos, team: x.team, line: packLine(x.m.st), why }, final = last.r.m.map(([pid, l]) => ({ pid, r: unpackLine(l), x: all.find((q) => q.m.pid === pid) })).filter((q) => q.x && q.x.team === champ).sort((a, b) => worth(b.r) + (b.x.m.pos === 'QB' ? 6 : 0) - worth(a.r) - (a.x.m.pos === 'QB' ? 6 : 0))[0];
  const mvp = best(all, val), opoy = best(off.filter((x) => x.m.pos !== 'QB'), (x) => worth(x.m.st)), dpoy = best(def, (x) => worth(x.m.st)), roy = best(all.filter((x) => x.m.exp === 0), (x) => worth(x.m.st) + overall(x.m) * 0.1);
  const mine = S.find((r) => r.id === L.user), leaders = Object.fromEntries([['passYds', 'pass'], ['rushYds', 'rush'], ['recYds', 'rec'], ['sack', 'sack'], ['pick', 'pick']].map(([k, id]) => { const x = best(all, (q) => q.m.st[k] || 0); return [id, { pid: x.m.pid, name: `${x.m.first} ${x.m.last}`, team: x.team, v: x.m.st[k] || 0 }]; }));
  const h = { y: L.year, champ, second, score: champ === last.h ? last.r.s : [...last.r.s].reverse(), table: S.map((r) => [r.id, recordText(r), r.pf, r.pa]), me: { id: L.user, seed: mine.seed, rec: recordText(mine), end: champ === L.user ? 'champion' : second === L.user ? 'final' : mine.seed <= 4 ? 'semi' : 'out' }, awards: { mvp: tag(mvp), off: tag(opoy), def: tag(dpoy), rookie: roy && (worth(roy.m.st) > 4) ? tag(roy) : null, final: final ? { ...tag(final.x), line: packLine(final.r) } : null }, all: allLeague(L, all, rank), leaders, minutes: L.minutes };
  h.allNames = h.all.map((pid) => { const x = all.find((q) => q.m.pid === pid); return [pid, `${x.m.first} ${x.m.last}`, x.m.pos, x.team]; });
  L.history.push(h); L.phase = 'review'; setRecords(L, all);
  for (const { m, team } of all) { if (m.st.g) m.past.push([L.year, team, packLine(m.st)]); m.won = (m.won || 0) + (team === champ ? 1 : 0); }
  for (const [k, a] of Object.entries(h.awards)) if (a) { const x = all.find((q) => q.m.pid === a.pid); (x.m.honors ||= []).push([L.year, k]); } for (const pid of h.all) { const x = all.find((q) => q.m.pid === pid); (x.m.honors ||= []).push([L.year, 'all']); }
  News.season(L, h);
}
export const RECORDS = [['passYds', 'Passing yards'], ['passTD', 'Touchdown passes'], ['rushYds', 'Rushing yards'], ['rushTD', 'Rushing touchdowns'], ['rec', 'Catches'], ['recYds', 'Receiving yards'], ['recTD', 'Receiving touchdowns'], ['sack', 'Sacks'], ['pick', 'Interceptions'], ['tkl', 'Tackles']];
/** The book of records: best season and best career for each number. */
function setRecords(L, all) {
  const R = L.records; R.season ||= {}; R.career ||= {};
  for (const [k] of RECORDS) for (const { m, team } of all) {
    const v = m.st[k] || 0, c = careerOf(m, true)[k] || 0, row = (x) => ({ v: x, name: `${m.first} ${m.last}`, pid: m.pid, team, y: L.year });
    if (v && (!R.season[k] || v > R.season[k].v)) R.season[k] = row(v); if (c && (!R.career[k] || c > R.career[k].v)) R.career[k] = row(c);
  }
}
/** All his years added up. now: with the season that is being played. */
export function careerOf(m, now = false) { const o = {}; for (const [, , l] of m.past) addLine(o, unpackLine(l)); if (now) addLine(o, m.st); return o; }

// ---------------------------------------------------------------- goodbyes and contracts
/** Retirements, then every contract is a year shorter. Leaves the men who need a new one in L.expiring. */
export function toResign(L) {
  const rng = dice(L, 'retire'); L.phase = 'resign'; L.gone = []; L.expiring = []; L.kept = [];
  for (const id of IDS) {
    const t = L.teams[id]; t.dead = 0;
    for (const m of [...t.men]) {
      m.hurt = null; m.out = false; // by the time contracts are talked about everybody walks again
      if (P.retires(m, rng)) { t.men.splice(t.men.indexOf(m), 1); L.gone.push({ pid: m.pid, name: `${m.first} ${m.last}`, pos: m.pos, age: m.age, team: id, line: packLine(careerOf(m)), years: m.past.length, honors: (m.honors || []).length, won: m.won || 0 }); continue; }
      if (--m.years <= 0) { m.want = P.ask(m, rng.range(0.92, 1.18)); L.expiring.push(m.pid); }
    }
    keepDepth(t);
  }
  L.free = L.free.filter((m) => m.age < 33 && rng.chance(0.75)); for (const m of L.free) { m.hurt = null; m.out = false; } News.goodbyes(L);
}
/** Keep one of your own. Returns a reason when it cannot be done. */
export function keep(L, pid) {
  const t = L.teams[L.user], m = t.men.find((x) => x.pid === pid); if (!m?.want) return 'His contract is settled'; const more = m.want.pay - m.pay; if (room(t) < more) return `Short by ${P.money(more - room(t))}. Let somebody go first.`;
  m.pay = m.want.pay; m.years = m.want.years; m.want = null; L.expiring = L.expiring.filter((x) => x !== pid); L.kept.push(pid); return '';
}
/** Your last word, then the computer teams decide about theirs and the market opens. */
export function toFree(L) {
  const rng = dice(L, 'keep');
  for (const id of IDS) {
    const t = L.teams[id], due = t.men.filter((m) => m.want).sort((a, b) => overall(b) - overall(a));
    if (id !== L.user) { let sum = payroll(t) - due.reduce((s, m) => s + m.pay, 0); for (const m of due) { const depth = t.men.filter((x) => x.pos === m.pos && overall(x) > overall(m)).length, need = depth < NEED[m.pos], fair = overall(m) > 70 || m.pay < 3; if (need && fair && sum + m.want.pay < CAP - 14 - (t.men.length < 40 ? 6 : 0) && rng.chance(0.86)) { m.pay = m.want.pay; m.years = m.want.years; m.want = null; sum += m.pay; } } }
    for (const m of t.men.filter((x) => x.want)) { t.men.splice(t.men.indexOf(m), 1); m.years = 0; m.from = id; L.free.push(m); }
    if (id !== L.user) while (payroll(t) > CAP - 4) { const worst = t.men.filter((m) => m.pay > 3).sort((a, b) => (b.pay - P.market(b)) - (a.pay - P.market(a)))[0]; if (!worst) break; release(L, id, worst.pid); }
    keepDepth(t);
  }
  L.expiring = []; L.phase = 'free'; L.day = 1; L.moves = []; price(L, dice(L, 'price'));
}
function price(L, rng) { for (const m of L.free) if (!m.want) m.want = P.ask(m, rng.range(0.95, 1.15)); L.free.sort((a, b) => overall(b) - overall(a)); }
/** How badly a team wants him: better than what it has, at a place where it is thin. */
function wanted(t, m) { const at = t.men.filter((x) => x.pos === m.pos).map(overall).sort((a, b) => b - a), n = P.STARTERS[m.pos], o = overall(m), last = at[n - 1] ?? 55; return (o - last) * 1.2 + (at.length < NEED[m.pos] ? 5 : -7) + (at.length < n ? 14 : 0); }
/** A day of free agency: the computer teams sign the men they want most; whoever is left asks for less. all: his team is looked after as well. */
export function freeDay(L, all = false) {
  const rng = dice(L, `free${L.day}`), order = [...IDS].filter((id) => all || id !== L.user), turns = [9, 14, 30][L.day - 1] ?? 30;
  for (let k = 0; k < turns; k++) {
    const id = order[k % order.length], t = L.teams[id]; if (t.men.length >= P.ROSTER - 5) continue; const spare = (P.ROSTER - 6 - t.men.length) * P.MIN_PAY, list = L.free.filter((m) => m.want.pay <= room(t) - spare - 3);
    const c = list.map((m) => [m, wanted(t, m) + rng.normal(0, 2.5)]).sort((a, b) => b[1] - a[1])[0]; if (!c || c[1] < 1) continue; const { pay, years } = c[0].want, from = c[0].from; if (!sign(L, id, c[0].pid, { pay, years })) L.moves.push({ pid: c[0].pid, name: `${c[0].first} ${c[0].last}`, pos: c[0].pos, team: id, from, pay, years, day: L.day, o: overall(c[0]) });
  }
  for (const m of L.free) m.want.pay = Math.max(P.MIN_PAY, Math.round(m.want.pay * 8.4) / 10); News.market(L); L.day++;
}

// ---------------------------------------------------------------- the draft
export function toDraft(L) {
  while (L.day <= FREE_DAYS) freeDay(L); const h = L.history[L.history.length - 1], seeds = h.table.map((r) => r[0]).filter((id) => id !== h.champ && id !== h.second).reverse();
  L.phase = 'draft'; L.order = [...seeds, h.second, h.champ]; L.pick = 0; L.picks = []; L.prospects.sort((a, b) => P.draftValue(b) - P.draftValue(a)); return L;
}
export const onClock = (L) => L.order[L.pick % IDS.length];
export const draftOver = (L) => L.phase === 'draft' && L.pick >= ROUNDS * IDS.length;
export const needOf = (t, pos) => { const at = t.men.filter((x) => x.pos === pos).map(overall).sort((a, b) => b - a), n = P.STARTERS[pos]; return (NEED[pos] - at.length) * 1.6 + Math.max(0, 78 - (at[n - 1] ?? 50)) * 0.45; };
export function draft(L, pid) {
  const i = L.prospects.findIndex((m) => m.pid === pid), id = onClock(L); if (i < 0) return null; const [m] = L.prospects.splice(i, 1), t = L.teams[id]; m.pay = P.rookiePay(L.pick); m.years = 4; m.pick = { y: L.year, n: L.pick + 1, round: Math.floor(L.pick / IDS.length) + 1, team: id }; t.men.push(m); giveNumber(t, m); keepDepth(t);
  L.picks.push({ n: L.pick + 1, pid, name: `${m.first} ${m.last}`, pos: m.pos, team: id, guess: m.guess }); L.pick++; return m;
}
/** The computer's pick for the team on the clock: its board, its needs, and a little stubbornness. */
export function autoPick(L) {
  const id = onClock(L), t = L.teams[id], rng = dice(L, `pick${L.pick}`), c = L.prospects.map((m) => [m, P.draftValue(m) + needOf(t, m.pos) * 1.15 + rng.normal(0, 1.7)]).sort((a, b) => b[1] - a[1])[0]; return c ? draft(L, c[0].pid) : null;
}
/** Everybody picks until it is the user's turn or the draft is over. */
export function draftOn(L, all = false) { while (!draftOver(L) && (all || onClock(L) !== L.user)) autoPick(L); }

// ---------------------------------------------------------------- the summer
/** Nobody knows how much he has left until he has run through a summer: everyone is a year older, for better or worse. */
export function toCamp(L) {
  draftOn(L, true); News.drafted(L); const rng = dice(L, 'summer'); L.phase = 'camp'; L.grown = [];
  for (const m of L.prospects) { m.years = 0; m.want = { pay: P.MIN_PAY, years: 3 }; L.free.push(m); } L.prospects = [];
  for (const id of IDS) for (const m of L.teams[id].men) { const d = P.ageOne(m, rng); m.hurt = null; m.out = false; m.legs = 1; if (Math.abs(d) >= 2) L.grown.push([m.pid, d, id]); }
  for (const m of L.free) P.ageOne(m, rng); L.free = L.free.filter((m) => overall(m) > 60 && !(m.age > 33)).sort((a, b) => overall(b) - overall(a)).slice(0, 70); for (const m of L.free) m.want = { pay: Math.max(P.MIN_PAY, Math.round(P.market(m) * 6) / 10), years: 1 };
  for (const id of IDS) if (id !== L.user) { squad(L, id, rng); sortDepth(L.teams[id]); } keepDepth(L.teams[L.user]); News.camp(L);
}
/** Cut and fill to exactly the 46 a team needs. */
export function squad(L, id, rng = dice(L, 'squad' + id)) {
  const t = L.teams[id], add = (pos) => { const c = L.free.filter((m) => m.pos === pos).sort((a, b) => overall(b) - overall(a))[0]; if (c) sign(L, id, c.pid, { pay: P.MIN_PAY, years: 2 }); else giveMan(L, t, makeStreet(L, rng, pos)); };
  for (const pos of P.POSITIONS) { while (t.men.filter((m) => m.pos === pos).length > NEED[pos] + 1) release(L, id, t.men.filter((m) => m.pos === pos).sort((a, b) => value(a) - value(b))[0].pid); while (t.men.filter((m) => m.pos === pos).length < NEED[pos]) add(pos); }
  while (t.men.length > P.ROSTER) { const c = t.men.filter((m) => t.men.filter((x) => x.pos === m.pos).length > NEED[m.pos]).sort((a, b) => value(a) - value(b))[0]; if (!c) break; release(L, id, c.pid); }
  while (payroll(t) > CAP) { const c = t.men.filter((m) => m.pay > 2).sort((a, b) => (b.pay - P.market(b)) - (a.pay - P.market(a)))[0]; if (!c) break; release(L, id, c.pid); add(c.pos); }
  keepDepth(t);
}
const value = (m) => overall(m) + Math.max(0, m.pot - overall(m)) * 0.35 + (m.exp === 0 ? 3 : 0);
function makeStreet(L, rng, pos) { const m = makePlayer(pos, clamp(rng.normal(69, 3), 58, 78), rng, { nums: new Set(), names: new Set() }); m.pid = L.pid++; m.age = rng.int(23, 30); m.exp = m.age - 22; m.pot = Math.round(overall(m)) + 1; m.years = 1; m.pay = P.MIN_PAY; return P.fresh(m); }
/** What stands between the user and the first week: '' when the team is ready. */
export function notReady(L) {
  const t = L.teams[L.user]; if (t.men.length > P.ROSTER) return `${t.men.length - P.ROSTER} over the limit of ${P.ROSTER}`; if (room(t) < -0.05) return `${P.money(-room(t))} over the cap`; return '';
}
/** The whole summer in one tap, from wherever it stands: the best of his men stay, the coach signs, drafts and cuts as the seven others do. */
export function summer(L) {
  if (L.phase === 'review') toResign(L);
  if (L.phase === 'resign') { for (const m of L.teams[L.user].men.filter((x) => L.expiring.includes(x.pid)).sort((a, b) => overall(b) - overall(a))) if (overall(m) > 68 || L.teams[L.user].men.filter((x) => x.pos === m.pos).length <= NEED[m.pos]) keep(L, m.pid); toFree(L); }
  if (L.phase === 'free') { while (L.day <= FREE_DAYS) freeDay(L, true); toDraft(L); }
  if (L.phase === 'draft') toCamp(L); squad(L, L.user); sortDepth(L.teams[L.user]); return toSeason(L);
}
export function toSeason(L) { squad(L, L.user); L.year++; L.grown = L.moves = L.gone = L.kept = L.picks = L.order = null; for (const id of IDS) for (const m of L.teams[id].men) m.want = m.from = null; nextSeason(L); return L; }
void records;
