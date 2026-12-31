// A league that lives for years: eight teams, fourteen weeks, a semi-final and a championship, and what happens between
// seasons. Pure: the same seed and the same decisions give the same history. The screens read the league object `L` and
// change it only through the functions here; src/app/career.js keeps it on the phone.
//
//   L = { v, seed, user, year, phase, week, minutes, difficulty, quick (his games are short), own (he looks after his men himself, otherwise the coach does), focus, spring (this week's decision and what last week's brought, focus.js), teams { id: { id, men, depth, plan } }, games [], free [],
//         prospects [], visits, news [], history [], records {}, pid, note }
//   phase: 'regular' (weeks 0-13)  'playoffs' (14 semi-finals, 15 championship)  'review'  'resign'  'free'  'draft'  'camp'
//   game:  { w, h, a, seed, time, weather, temp, round?, r: null | { s [h, a], line, ot, t [2 packed team lines], m [[pid, line]], sc [[team, q, clock, h, a, text]], mine } }
import { Rng } from '../core/rng.js';
import { clamp } from '../core/math.js';
import { TEAMS, TEAM } from './teams.js';
import { buildRoster, overall, NEED } from './roster.js';
import { quickGame, strength, leagueNorm } from './quick-game.js';
import { DEFAULT_PLAN } from './gameplan.js';
import { habits } from './scout.js';
import { prepare, rested } from './focus.js';
import { addLine, packLine, packTeam } from './ledger.js';
import { weatherFor } from './climate.js';
import * as P from './people.js';
import * as News from './news.js';
import { makePlayer } from './ratings.js';
import { endSeason } from './offseason.js';

export const WEEKS = 14, VERSION = 1, CAP = 262;
export const IDS = TEAMS.map((t) => t.id);
/** A stream of chance for one purpose in one week, so that looking at something never changes what happens next. */
export const dice = (L, what) => new Rng(`${L.seed}:${L.year}:${L.week}:${what}`);

// ---------------------------------------------------------------- a new league
export function newLeague({ seed, user, minutes = 5, difficulty = 'pro', quick = true }) {
  const L = { v: VERSION, seed, user, year: 1, phase: 'regular', week: 0, minutes, difficulty, quick, focus: null, teams: {}, games: [], free: [], prospects: [], visits: 2, news: [], history: [], records: {}, pid: 1, note: null };
  for (const id of IDS) {
    const rng = new Rng(`${seed}:people:${id}`), r = buildRoster(TEAM[id]); for (const m of r.men) P.settleIn(m, rng, L.pid++);
    L.teams[id] = { id, men: r.men, depth: {}, plan: { ...DEFAULT_PLAN } }; sortDepth(L.teams[id]);
  }
  const rng = new Rng(`${seed}:street`); for (let i = 0; i < 44; i++) L.free.push(journeyman(L, rng, P.POSITIONS[i % (P.POSITIONS.length - 1)]));
  for (const id of IDS) underCap(L, id, rng);
  openSeason(L); return L;
}
/** At the start nobody may be over the cap: the dearest contracts are written down until they fit. */
function underCap(L, id) { const t = L.teams[id]; for (let i = 0; i < 60 && payroll(t) > CAP - 6; i++) { const m = t.men.reduce((a, b) => (b.pay > a.pay ? b : a)); m.pay = Math.round(m.pay * 9.2) / 10; } }
/** Somebody without a team: a useful back-up, seldom more. */
function journeyman(L, rng, pos) {
  let m; do m = buildOne(rng, pos, rng.normal(67, 3.5)); while (overall(m) > 78); m.pid = L.pid++; m.age = rng.int(23, 32); m.exp = m.age - 22; m.pot = Math.round(overall(m) + (m.age < 25 ? rng.range(0, 5) : 0)); m.years = 0; m.pay = P.MIN_PAY; return P.fresh(m);
}
const buildOne = (rng, pos, level) => makePlayer(pos, clamp(level, 54, 90), rng, { nums: new Set(), names: new Set() });

/** Everything that is new when a season starts: schedule, weather, draft class, empty lines. */
function openSeason(L) {
  L.phase = 'regular'; L.week = 0; L.news = []; L.games = schedule(L);
  for (const id of IDS) for (const m of L.teams[id].men) P.fresh(m); for (const m of L.free) P.fresh(m);
  const rng = dice(L, 'class'); L.prospects = P.draftClass(rng, L.pid); L.pid += L.prospects.length; L.visits = 2; plans(L); News.preview(L);
}
/** Everybody plays everybody twice, once at home and once away; the second round does not repeat the first in order. */
export function schedule(L) {
  const rng = new Rng(`${L.seed}:${L.year}:schedule`), n = IDS.length, ids = shuffle([...IDS], rng), rounds = [];
  for (let r = 0; r < n - 1; r++) { const day = []; for (let i = 0; i < n / 2; i++) { const a = i === 0 ? n - 1 : (r + i) % (n - 1), b = i === 0 ? r : (r - i + n - 1) % (n - 1); day.push((i === 0 ? r % 2 : i % 2) ? [ids[a], ids[b]] : [ids[b], ids[a]]); } rounds.push(day); }
  const first = shuffle(rounds.map((_, i) => i), rng); let second; do second = shuffle([...first], rng); while (second[0] === first[n - 2] || second.some((x, i) => x === first[i] && i < 2));
  const out = []; first.forEach((k, w) => rounds[k].forEach(([h, a]) => out.push({ w, h, a }))); second.forEach((k, w) => rounds[k].forEach(([h, a]) => out.push({ w: w + n - 1, h: a, a: h })));
  for (let w = 0; w < WEEKS; w++) { const night = rng.int(0, 3); out.filter((g) => g.w === w).forEach((g, i) => dress(L, g, rng, i === night ? 'night' : i % 2 ? 'dusk' : 'day')); }
  return out;
}
function dress(L, g, rng, slot) { Object.assign(g, weatherFor(rng, g.h, g.w, slot)); g.seed = rng.u32() % 1e9; g.r = null; return g; }
function shuffle(a, rng) { for (let i = a.length - 1; i > 0; i--) { const j = rng.int(0, i); [a[i], a[j]] = [a[j], a[i]]; } return a; }

// ---------------------------------------------------------------- looking things up
export const teamOf = (L, id) => L.teams[id];
export const gamesIn = (L, w) => L.games.filter((g) => g.w === w);
export const gameOf = (L, id, w = L.week) => L.games.find((g) => g.w === w && (g.h === id || g.a === id)) || null;
export const otherTeam = (g, id) => (g.h === id ? g.a : g.h);
export const playing = (L) => L.phase === 'regular' || L.phase === 'playoffs';
export const payroll = (t) => t.men.reduce((s, m) => s + m.pay, 0) + (t.dead || 0);
export const room = (t) => CAP - payroll(t);
export function findMan(L, pid) { for (const id of IDS) { const m = L.teams[id].men.find((x) => x.pid === pid); if (m) return { m, team: id }; } const f = L.free.find((x) => x.pid === pid); if (f) return { m: f, team: null }; const d = L.prospects.find((x) => x.pid === pid); return d ? { m: d, team: null, prospect: true } : null; }
export const nameOf = (m) => `${m.first} ${m.last}`, shortName = (m) => `${m.first[0]}. ${m.last}`;
export const weekName = (w) => (w < WEEKS ? `Week ${w + 1}` : w === WEEKS ? 'Semi-final' : 'Championship');

/** The men of a position in the order the coach wants them. */
export const depthOf = (t, pos) => { const by = new Map(t.men.map((m) => [m.pid, m])); return (t.depth[pos] || []).map((pid) => by.get(pid)).filter(Boolean); };
export function sortDepth(t) { for (const pos of P.POSITIONS) t.depth[pos] = t.men.filter((m) => m.pos === pos).sort((a, b) => overall(b) - overall(a)).map((m) => m.pid); return t; }
/** New men go in where they belong; the order the player has chosen for the others stays. */
export function keepDepth(t) {
  for (const pos of P.POSITIONS) {
    const have = t.men.filter((m) => m.pos === pos), order = (t.depth[pos] || []).filter((pid) => have.some((m) => m.pid === pid)), at = new Map(have.map((m) => [m.pid, overall(m)]));
    for (const m of have.filter((x) => !order.includes(x.pid)).sort((a, b) => overall(b) - overall(a))) { let i = order.findIndex((pid) => at.get(pid) < overall(m)); if (i < 0) i = order.length; order.splice(i, 0, m.pid); }
    t.depth[pos] = order;
  }
}
/** Tap two men: they change places. */
export function swapDepth(L, id, a, b) { const t = L.teams[id]; for (const pos in t.depth) { const D = t.depth[pos], i = D.indexOf(a), j = D.indexOf(b); if (i >= 0 && j >= 0) { [D[i], D[j]] = [D[j], D[i]]; return true; } } return false; }

/** The team as it plays this week, in the shape the simulation wants: { team, men, by }. */
export function gameRoster(L, id) { const t = L.teams[id], by = {}, men = []; for (const pos of P.POSITIONS) { by[pos] = depthOf(t, pos).map(P.gameday); men.push(...by[pos]); } men.forEach((m, i) => { m.id = i; m.depth = by[m.pos].indexOf(m); }); return { team: id, men, by }; }
let powers = { key: '', S: null, N: null };
/** Strength of every team this week, and the average team. */
export function powerTable(L) { const key = `${L.seed}:${L.year}:${L.week}:${L.phase}:${IDS.map((i) => L.teams[i].men.reduce((s, m) => s + (m.out ? 1 : 0) + m.legs + overall(m), 0).toFixed(3) + Object.values(L.teams[i].depth).map((d) => d[0]).join('')).join()}`; if (powers.key !== key) { const S = {}; for (const id of IDS) S[id] = strength(gameRoster(L, id)); powers = { key, S, N: leagueNorm(IDS.map((i) => S[i])) }; } return powers; }
// what ten points of each part of a team are worth on the scoreboard in fifteen-minute quarters (fitted to the quick simulator)
const WORTH = { short: 3.8, mid: 2.3, deep: 1.3, aware: 1.5, rec: 4.0, back: 1.4, pb: 4.7, rb: 1.5, rush: 4.4, runD: 2.2, man: 2.8, zone: 4.4, kick: 0.5, leg: 0.4, punt: 0.7 };
export const edgeOf = (L, id) => { const { S, N } = powerTable(L); let e = 0; for (const k in WORTH) e += (S[id][k] - N[k]) / 10 * WORTH[k]; return e * Math.pow(L.minutes / 15, 0.3); }
/** How far a result strays from the forecast, in points: a short game has fewer of them. */
const spread = (L) => 12.8 * Math.pow(L.minutes / 15, 0.15);
/** Points the home side is better by, and the chance that it wins. */
export function forecast(L, g) { const m = edgeOf(L, g.h) - edgeOf(L, g.a) + 1.3, sd = spread(L); return { margin: m, home: phi(m / sd) }; }
const phi = (z) => 1 / (1 + Math.exp(-1.66 * z));

// ---------------------------------------------------------------- the table
export function records(L) {
  const R = Object.fromEntries(IDS.map((id) => [id, { id, w: 0, l: 0, t: 0, pf: 0, pa: 0, home: [0, 0, 0], away: [0, 0, 0], run: 0, beat: [], met: {} }]));
  for (const g of L.games) {
    if (!g.r || g.w >= WEEKS) continue; const [h, a] = g.r.s;
    for (const [id, vs, x, y, where] of [[g.h, g.a, h, a, 'home'], [g.a, g.h, a, h, 'away']]) {
      const r = R[id], k = x > y ? 0 : x < y ? 1 : 2; r[['w', 'l', 't'][k]]++; r[where][k]++; r.pf += x; r.pa += y; r.run = k === 2 ? 0 : k === 0 ? Math.max(0, r.run) + 1 : Math.min(0, r.run) - 1; if (k === 0) r.beat.push(vs); const m = (r.met[vs] ||= [0, 0, 0]); m[k]++;
    }
  }
  return R;
}
export const pct = (r) => { const n = r.w + r.l + r.t; return n ? (r.w + r.t / 2) / n : 0; };
export const recordText = (r) => `${r.w}-${r.l}${r.t ? `-${r.t}` : ''}`;
/** Best first. Teams that are level are separated by, in this order: the games between them, strength of victory (how good the
 *  teams they beat are), net points, points scored, and a coin the league tossed before the season. row.why says which. */
export function standings(L, R = records(L)) {
  const same = (g, a, b) => Math.abs(g(a) - g(b)) < 1e-9, coin = Object.fromEntries(shuffle([...IDS], new Rng(`${L.seed}:${L.year}:coin`)).map((id, i) => [id, i]));
  const tests = [
    ['games between them', (group) => { const each = group.map((r) => group.reduce((s, o) => s + (r.met[o.id] || []).reduce((x, y) => x + y, 0), 0)); if (each.some((n) => n !== each[0] || !n)) return null; return (r) => { let w = 0, n = 0; for (const o of group) { const m = r.met[o.id]; if (m) { w += m[0] + m[2] / 2; n += m[0] + m[1] + m[2]; } } return w / n; }; }],
    ['strength of victory', () => (r) => (r.beat.length ? r.beat.reduce((s, id) => s + pct(R[id]), 0) / r.beat.length : 0)], ['net points', () => (r) => r.pf - r.pa], ['points scored', () => (r) => r.pf], ['coin toss', () => (r) => coin[r.id]],
  ];
  const split = (group) => {
    if (group.length < 2) return group;
    for (const [why, make] of tests) {
      const f = make(group); if (!f || group.every((r) => same(f, r, group[0]))) continue;
      const best = Math.max(...group.map(f)), top = group.filter((r) => Math.abs(f(r) - best) < 1e-9), rest = group.filter((r) => !top.includes(r)); if (rest.length) for (const r of top) r.why = why;
      return [...split(top), ...split(rest)]; // whoever is left starts again from the first test, as the real rules do
    }
    return group;
  };
  const rows = Object.values(R), levels = [...new Set(rows.map(pct))].sort((a, b) => b - a), out = levels.flatMap((p) => split(rows.filter((r) => pct(r) === p)));
  const lead = out[0]; out.forEach((r, i) => { r.seed = i + 1; r.gb = ((lead.w - r.w) + (r.l - lead.l)) / 2; }); return out;
}
/** The chance of each team to finish in the first four, first, and to win it all, from playing the rest of the season many times. */
export function odds(L, n = 500) {
  const key = `${L.seed}:${L.year}:${L.week}:${L.phase}`; if (odds.key === key) return odds.out;
  const sd = spread(L), rng = dice(L, 'odds'), R = records(L), E = Object.fromEntries(IDS.map((id) => [id, edgeOf(L, id)])), out = Object.fromEntries(IDS.map((id) => [id, { in: 0, top: 0, champ: 0 }])), left = L.games.filter((g) => !g.r && g.w < WEEKS);
  const duel = (a, b) => (E[a] - E[b] + 1.3 + rng.normal(0, sd) > 0 ? a : b), cup = L.games.filter((g) => g.w >= WEEKS);
  for (let i = 0; i < n; i++) {
    const W = {}, N = {}; for (const id of IDS) { W[id] = R[id].w + R[id].t / 2; N[id] = R[id].pf - R[id].pa; }
    for (const g of left) { const m = E[g.h] - E[g.a] + 1.3 + rng.normal(0, sd); W[m > 0 ? g.h : g.a]++; N[g.h] += m; N[g.a] -= m; }
    let four = cup.length ? null : [...IDS].sort((a, b) => W[b] - W[a] || N[b] - N[a]).slice(0, 4), two;
    if (cup.length) { const semi = cup.filter((g) => g.w === WEEKS); four = [semi[0].h, semi[1].h, semi[1].a, semi[0].a]; two = semi.map((g) => (g.r ? winner(g) : duel(g.h, g.a))); } else two = [duel(four[0], four[3]), duel(four[1], four[2])];
    const last = cup.find((g) => g.w > WEEKS); for (const id of four) out[id].in++; out[four[0]].top++; out[last?.r ? winner(last) : duel(two[0], two[1])].champ++;
  }
  for (const id of IDS) for (const k in out[id]) out[id][k] /= n; odds.key = key; odds.out = out; return out;
}
export const winner = (g) => (g.r ? (g.r.s[0] > g.r.s[1] ? g.h : g.r.s[1] > g.r.s[0] ? g.a : null) : null);
export const loser = (g) => { const w = winner(g); return w ? otherTeam(g, w) : null; };

// ---------------------------------------------------------------- playing a week
/** What every computer team works on this week: the call the opponent likes best. */
function plans(L) {
  if (!playing(L)) return; const rng = dice(L, 'plans');
  for (const g of gamesIn(L, L.week)) for (const id of [g.h, g.a]) {
    if (id === L.user && L.teams[id].plan.own) continue; /* (he makes his own plan) */ const vs = habits(otherTeam(g, id)), top = (list) => (rng.chance(0.7) ? list[0].id : rng.pick(list).id), tired = L.teams[id].men.reduce((s, m) => s + m.legs, 0) / L.teams[id].men.length < 0.84;
    L.teams[id].plan = { off: top(vs.def), def: top(vs.off), work: tired ? 0 : rng.weighted([0, 1, 2], [2, 6, 2]), lean: 0, shots: 0 };
  }
}
const seedFor = (L, g) => (g.seed + L.week * 7) >>> 0;
/** Everything the quick simulator (paper), or the played game, has to know about this game. focus: what he has decided this week, and for which side. */
export function gameSetup(L, g, paper = false) { const rosters = [gameRoster(L, g.h), gameRoster(L, g.a)], team = g.h === L.user ? 0 : 1, focus = g.h === L.user || g.a === L.user ? prepare(L, rosters, team, paper) : null; return { rosters, focus: focus && { ...focus, team }, plans: [L.teams[g.h].plan, L.teams[g.a].plan], home: g.h, away: g.a, time: g.time, weather: g.weather, minutes: L.minutes, difficulty: L.difficulty, seed: seedFor(L, g), userTeam: g.h === L.user ? 0 : 1 }; }
/** A game nobody plays. from: the situation it is taken over in (career.js, when he leaves early). */
/** How far the games on paper lean from the real league towards what the played game gives: tools/season-played.mjs shows both. */
export const liftOf = (minutes) => clamp((15 - minutes) / 10, 0, 1); // short games are drawn together, a full hour stays the real league
export function simulate(L, g, from = null) {
  const s = gameSetup(L, g, true), { N } = powerTable(L), side = (i) => ({ id: i ? g.a : g.h, roster: s.rosters[i], plan: s.plans[i], power: strength(s.rosters[i]) });
  const q = quickGame({ home: side(0), away: side(1), seed: s.seed, minutes: L.minutes, lift: liftOf(L.minutes), weather: g.weather, must: g.w >= WEEKS, norm: N, from: from || undefined });
  return { s: q.score, line: q.line, ot: q.overtime, team: q.team, rows: [...q.players.values()].map((r) => ({ ...r, pid: r.man.pid })), sc: q.scoring.map((x) => [x.team, x.q, x.clock, x.score[0], x.score[1], News.scoreText(x)]) };
}
/** Write a result into the book: the box score, every man's season, tired legs and injuries. off: whoever was given the week off. */
export function record(L, g, res, off = 0) {
  const rows = res.rows.filter((r) => r.pid); g.r = { s: res.s, line: res.line, ot: res.ot ? 1 : 0, t: res.team.map(packTeam), m: rows.map((r) => [r.pid, packLine(r)]), sc: res.sc, mine: res.mine ? 1 : 0 };
  const rng = dice(L, `hurt:${g.h}`), by = new Map(rows.map((r) => [r.pid, r])); g.hurt = [];
  for (const [i, id] of [[0, g.h], [1, g.a]]) {
    const t = L.teams[id], usual = 62 * (1 - Math.exp(-L.minutes / 2.9)), snaps = clamp(res.team[i].plays / usual, 0.3, 1.2), against = clamp(res.team[1 - i].plays / usual, 0.3, 1.2); // (a short game makes no shorter season: its few plays weigh as much)
    for (const pos of P.POSITIONS) { let rank = 0; for (const m of depthOf(t, pos)) {
      if (m.out || m.pid === off) continue; const start = rank++ < P.STARTERS[pos], r = by.get(m.pid), unit = P.unitOf(pos), load = unit === 'K' ? 0.05 : (start ? 0.92 : rank <= P.STARTERS[pos] * 2 ? 0.3 : 0.12) * (unit === 'O' ? snaps : against), touches = r ? (r.car || 0) + (r.rec || 0) * 0.7 + (r.sacked || 0) * 1.5 : 0;
      if (g.w < WEEKS) { m.st.g = (m.st.g || 0) + 1; if (r) addLine(m.st, { ...r, g: 0 }); } P.tire(m, load, touches * 15 / Math.max(6, L.minutes) * 0.8); const h = P.maybeHurt(m, clamp(load + touches * 0.012, 0, 1.5), rng); if (h) g.hurt.push([m.pid, h.what, h.weeks]);
    } }
  }
}
/** The user's game is done (res) or is simulated (null); everybody else plays; the week turns. Returns the week that was. */
export function finishWeek(L, res = null) {
  const w = L.week, mine = gameOf(L, L.user), off = rested(L); L.spring = off ? { w: w + 1, pid: off } : null; if (mine && !mine.r) record(L, mine, res || simulate(L, mine), off);
  for (const g of gamesIn(L, w)) if (!g.r) record(L, g, simulate(L, g));
  News.week(L, w);
  for (const id of IDS) { const t = L.teams[id]; for (const m of t.men) { P.rest(m, t.plan?.work ?? 1); if (m.pid === off) m.legs = 1; } } for (const m of L.free) if (m.hurt) P.rest(m, 1);
  L.week++; L.visits++;
  if (L.phase === 'regular' && L.week >= WEEKS) { L.phase = 'playoffs'; const S = standings(L), rng = dice(L, 'cup'); L.seeds = S.slice(0, 4).map((r) => r.id); L.games.push(dress(L, { w: WEEKS, h: S[0].id, a: S[3].id }, rng, 'dusk'), dress(L, { w: WEEKS, h: S[1].id, a: S[2].id }, rng, 'night')); News.bracket(L, S); }
  else if (L.phase === 'playoffs' && L.week === WEEKS + 1) { const two = gamesIn(L, WEEKS).map(winner).sort((a, b) => L.seeds.indexOf(a) - L.seeds.indexOf(b)); L.games.push(dress(L, { w: WEEKS + 1, h: two[0], a: two[1] }, dice(L, 'cup'), 'night')); }
  else if (L.phase === 'playoffs' && L.week > WEEKS + 1) return endSeason(L), w;
  streetHelp(L); for (const id of IDS) if (id !== L.user || !L.own) sortDepth(L.teams[id]); plans(L); return w;
}
/** Computer teams that have run out of healthy men at a position sign one, and let the last man of a crowded one go. */
function streetHelp(L) {
  for (const id of IDS) {
    if (id === L.user && L.own) continue; const t = L.teams[id];
    for (const pos of P.POSITIONS) {
      const fit = t.men.filter((m) => m.pos === pos && !m.out).length; if (fit >= P.STARTERS[pos]) continue;
      const c = L.free.filter((m) => m.pos === pos && !m.out).sort((a, b) => overall(b) - overall(a))[0]; if (!c) continue;
      const cut = t.men.filter((m) => m.pos !== pos && !m.out && t.men.filter((x) => x.pos === m.pos && !x.out).length > NEED[m.pos] - 1 && depthOf(t, m.pos).pop() === m).sort((a, b) => overall(a) - overall(b))[0] || t.men.filter((m) => m.hurt && m.hurt.weeks > 8).sort((a, b) => a.pay - b.pay)[0]; if (!cut && t.men.length >= P.ROSTER) continue;
      if (cut && t.men.length >= P.ROSTER) release(L, id, cut.pid, true); sign(L, id, c.pid, { pay: P.MIN_PAY, years: 1 });
    }
  }
}

// ---------------------------------------------------------------- hiring and firing
export function giveNumber(t, m) { const used = new Set(t.men.filter((x) => x !== m).map((x) => x.num)); if (used.has(m.num)) { const by = P.numbersFor(m.pos).filter((n) => !used.has(n)); m.num = by.length ? by[m.pid % by.length] : [...Array(99).keys()].find((n) => n && !used.has(n)); } }
/** A free agent joins. Fails with a reason when there is no room. */
export function sign(L, id, pid, deal) {
  const t = L.teams[id], i = L.free.findIndex((m) => m.pid === pid); if (i < 0) return 'He is gone'; if (t.men.length >= P.ROSTER && playing(L)) return `The roster is full at ${P.ROSTER}`; const m = L.free[i]; if (deal.pay > P.MIN_PAY && room(t) < deal.pay) return `He costs ${P.money(deal.pay)} and you have ${P.money(Math.max(0, room(t)))}`;
  L.free.splice(i, 1); m.pay = deal.pay; m.years = deal.years; m.want = null; t.men.push(m); giveNumber(t, m); keepDepth(t); return '';
}
/** Let a man go. Half of what is left of this year's pay stays on the books until the season is over. */
export function release(L, id, pid) { const t = L.teams[id], i = t.men.findIndex((m) => m.pid === pid); if (i < 0) return; const [m] = t.men.splice(i, 1); if (playing(L) || L.phase === 'camp') t.dead = Math.round(((t.dead || 0) + m.pay / 2) * 10) / 10; m.years = 0; m.want = { ...P.ask(m, 0.85), years: 1 }; L.free.push(m); keepDepth(t); return m; }

export function giveMan(L, t, m) { t.men.push(m); giveNumber(t, m); keepDepth(t); }
export const nextSeason = (L) => { for (const id of IDS) L.teams[id].dead = 0; openSeason(L); };
export { overall };
