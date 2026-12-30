// The quick simulator: a whole game, play by play on paper, in a few milliseconds. It is for the games nobody plays.
//
// The numbers at the top are the league as it really is (two regular seasons of public play-by-play data, 2024 and 2025);
// the men on the two rosters move them up and down. Everything is measured against `norm`, the average team of the
// league, so the league as a whole keeps its shape while good teams stay good. Same seed, same game.
//
// quickGame({ home, away: { id, roster, plan }, seed, minutes, weather, neutral, must, norm, from }) returns
//   { score, line, team[2], players: Map 'team:num' -> row, drives, scoring, calls } with the field names of stats.js.
//
// A played game uses it for the part nobody plays (paper.js): with `each` it tells every play as it goes and stops when the
// ball changes hands, or before the first snap `stop` says yes to; `what` begins with a 'punt', 'fg', 'try' or 'kickoff'
// instead of a play. `end` is then where it all stands.
import { Rng } from '../core/rng.js';
import { clamp, sigmoid } from '../core/math.js';
import { DEFENSE } from './playbook/index.js';
import { lineup } from './roster.js';
import { tendencyOf } from './tendencies.js';
import { rankOffense, rankDefense } from './callsheet.js';
import { coverFamily, playFamily, prepPoints } from './gameplan.js';

// Air yards of a throw: [from, to, share, completed, intercepted, yards after the catch]
const AIR = [
  [-5, 0, 0.216, 0.773, 0.008, 8.6], [1, 5, 0.309, 0.750, 0.012, 4.1], [6, 10, 0.175, 0.633, 0.020, 3.2], [11, 15, 0.115, 0.561, 0.032, 3.4],
  [16, 20, 0.083, 0.502, 0.042, 4.1], [21, 30, 0.063, 0.376, 0.050, 5.0], [31, 46, 0.038, 0.293, 0.068, 6.0],
];
// How the kind of concept moves the throw up and down the field, one factor per row of AIR.
const DEPTH = { Screens: [6, 0.8, 0.1, 0.05, 0.02, 0, 0], 'Play action': [0.6, 0.7, 1.0, 1.5, 1.5, 1.6, 1.8], quick: [0.9, 1.6, 1.2, 0.6, 0.4, 0.35, 0.3], cross: [0.55, 0.8, 1.2, 1.5, 1.35, 1.25, 1.2], deep: [0.6, 0.5, 0.8, 1.35, 2.1, 2.4, 2.9] };
const RUN = [[0, -7], [0.02, -4], [0.05, -2], [0.10, -0.2], [0.18, 0.3], [0.25, 1.2], [0.5, 3.1], [0.75, 6.1], [0.9, 10.2], [0.95, 14.2], [0.985, 24], [0.995, 42], [1, 75]];
// What beats what: a bonus for the offense when the concept meets the coverage it was drawn up for.
const EDGE = { 'Man beaters': { man: 0.24, pressure: 0.1, three: -0.06, two: -0.1 }, 'Zone beaters': { three: 0.16, two: 0.16, man: -0.12, pressure: -0.1 }, 'Play action': { three: 0.12, man: 0.05, two: -0.02, pressure: -0.05 }, Screens: { pressure: 0.35, man: 0.05, three: 0, two: -0.05 }, Quick: { pressure: 0.3, three: 0.05, two: -0.05, man: -0.05 }, Shots: { three: 0, two: -0.18, man: 0.12, pressure: 0.05 } };
const RUN_EDGE = { three: -0.1, two: 0.22, man: 0, pressure: -0.05 };
const FIELD_POS = ['QB', 'HB', 'WR', 'WR', 'WR', 'TE', 'T', 'T', 'G', 'G', 'C'], DEF_POS = ['DE', 'DE', 'DT', 'DT', 'OLB', 'MLB', 'CB', 'CB', 'CB', 'FS', 'SS'];

const row = () => ({ cmp: 0, att: 0, passYds: 0, passTD: 0, int: 0, sacked: 0, car: 0, rushYds: 0, rushLong: 0, rushTD: 0, tgt: 0, rec: 0, recYds: 0, recLong: 0, recTD: 0, tkl: 0, tfl: 0, sack: 0, pick: 0, pd: 0, ff: 0, fgm: 0, fga: 0, fgLong: 0, xpm: 0, xpa: 0, punts: 0, puntYds: 0 });
const box = () => ({ plays: 0, passAtt: 0, comp: 0, passYds: 0, passTD: 0, ints: 0, sacks: 0, sackYds: 0, rushes: 0, rushYds: 0, rushTD: 0, scrambles: 0, first: 0, third: 0, thirdConv: 0, fourth: 0, fourthConv: 0, red: 0, redTD: 0, fumbles: 0, fumblesLost: 0, fga: 0, fgm: 0, punts: 0, penalties: 0, penYds: 0, poss: 0 });

const mean = (L, f) => { let s = 0; for (const x of L) s += f(x); return s / (L.length || 1); };
const catching = (m) => m.rt.routeRun * 0.4 + m.rt.hands * 0.35 + m.rt.speed * 0.25;
const running = (m) => m.rt.speed * 0.3 + m.rt.elusive * 0.35 + m.rt.trucking * 0.15 + m.rt.carrying * 0.2;
const rushing = (m) => Math.max(m.rt.passRushPower, m.rt.passRushFinesse);
/** What a roster is worth in each part of the game. */
export function strength(roster) {
  const o = lineup(roster, FIELD_POS), d = lineup(roster, DEF_POS), q = o[0].rt, line = o.slice(6), R = d.slice(0, 4), B = d.slice(4, 6), S = d.slice(6), k = lineup(roster, ['K', 'P']);
  return {
    o, d, k, short: q.accShort, mid: q.accMid, deep: q.accDeep, aware: q.awareness, legs: q.speed, rec: mean(o.slice(2, 6), catching), back: running(o[1]),
    pb: mean(line, (m) => m.rt.passBlock), rb: mean(line, (m) => m.rt.runBlock) * 0.9 + o[5].rt.runBlock * 0.1, rush: mean(R, rushing) * 0.8 + Math.max(...R.map(rushing)) * 0.2,
    runD: mean(R, (m) => m.rt.blockShed) * 0.45 + mean(R, (m) => m.rt.strength) * 0.15 + mean(B, (m) => m.rt.tackle) * 0.25 + mean(S, (m) => m.rt.tackle) * 0.15,
    man: mean(S, (m) => m.rt.manCover) * 0.8 + mean(B, (m) => m.rt.manCover) * 0.2, zone: mean(S, (m) => m.rt.zoneCover) * 0.75 + mean(B, (m) => m.rt.zoneCover) * 0.25,
    kick: k[0].rt.kickAcc, leg: k[0].rt.kickPower, punt: k[1].rt.kickPower,
  };
}
const FEATURES = ['short', 'mid', 'deep', 'aware', 'legs', 'rec', 'back', 'pb', 'rb', 'rush', 'runD', 'man', 'zone', 'kick', 'leg', 'punt'];
/** The average team of a league, from the strengths of all its teams. */
export const leagueNorm = (list) => Object.fromEntries(FEATURES.map((k) => [k, mean(list, (s) => s[k])]));

/** Seconds the clock runs between snaps in the played game, for a quarter this long: the same rule as Game.next. */
export const runoff = (minutes) => 37.5 * minutes / 15;
const LIVE = 5.6;

export function quickGame(o) {
  const rng = new Rng(o.seed), sides = [o.home, o.away], S = sides.map((s) => s.power || strength(s.roster)), N = o.norm || leagueNorm(S), T = sides.map((s) => tendencyOf(s.id)), F = o.from || {};
  const ql = (o.minutes || 15) * 60, slow = runoff(o.minutes || 15) * (1 - 0.2 * (o.lift ?? 0)), wet = o.weather === 'rain' ? 1 : o.weather === 'snow' ? 1.4 : 0;
  const g = { score: F.score ? [...F.score] : [0, 0], line: F.line ? F.line.map((l) => [...l]) : [[0, 0, 0, 0], [0, 0, 0, 0]], q: F.quarter || 1, clock: F.clock ?? ql, poss: F.possession ?? rng.int(0, 1), ytg: 70, down: 1, togo: 10, to: F.timeouts ? [...F.timeouts] : [3, 3], ot: false, done: false };
  const second = F.second ?? 1 - g.poss, team = [box(), box()], rows = new Map(), drives = [], scoring = [], calls = [{}, {}]; let drive = null, otHad = [0, 0], at = null;
  const R = (t, m) => { const k = t + ':' + m.num; let r = rows.get(k); if (!r) rows.set(k, (r = { team: t, num: m.num, man: m, pos: m.pos, ...row() })); return r; };
  // men who come off the bench for some of the snaps
  const pool = sides.map((s, t) => { const by = (p, n) => (s.roster.by[p] || []).filter((m) => !m.out).slice(0, n), st = S[t]; return { hb: by('HB', 3), wr: by('WR', 5), te: by('TE', 2), dl: [...by('DE', 4), ...by('DT', 4)], qb: st.o[0] }; });
  const G = { sim: { settings: { quarterLen: ql }, teams: sides }, togo: 10, ytg: 70, toGoYards() { return this.togo; }, yardsToGoal() { return this.ytg; } };
  const K = o.lift ?? 0; // 0: the real league. 1: the game as it comes out on the field here, where throws and runs gain a little more
  const D = (a, b) => (a - b) / 10, home = o.neutral ? 0 : 0.011;

  const addPoints = (t, n, note) => { g.score[t] += n; const q = g.q - 1; while (g.line[0].length <= q) { g.line[0].push(0); g.line[1].push(0); } g.line[t][q] += n; if (note) scoring.push({ team: t, q: g.q, clock: Math.max(0, Math.round(g.clock)), points: n, score: [...g.score], ...note }); };
  const begin = (t, ytg) => { g.poss = t; g.ytg = clamp(Math.round(ytg), 1, 99); g.down = 1; g.togo = Math.min(10, g.ytg); drive = { team: t, start: 100 - g.ytg, plays: 0, yards: 0, result: 'END', q: g.q, red: false }; drives.push(drive); };
  const kickoff = (to) => begin(to, 100 - clamp(rng.normal(30, 5.5), 12, 62) + (rng.chance(0.012) ? -35 : 0));
  /** Time passes. Returns true when the half or the game is over. */
  const run = (sec) => {
    g.clock -= sec; team[g.poss].poss += sec; if (g.clock > 0) return false; g.clock = 0;
    if (g.ot) { g.done = true; return true; }
    if (g.q === 1 || g.q === 3) { g.q++; g.clock = ql; return false; }
    if (g.q === 2) { g.q = 3; g.clock = ql; g.to = [3, 3]; kickoff(second); return true; }
    if (g.score[0] !== g.score[1]) { g.done = true; return true; }
    g.ot = true; g.q = 5; g.clock = Math.min(ql, 600); g.to = [2, 2]; otHad = [0, 0]; kickoff(rng.int(0, 1)); return true;
  };
  /** One line of the story, with the situation it began in. */
  const now = () => { if (o.each) at = { down: g.down, togo: Math.max(1, Math.round(g.togo)), ytg: g.ytg, q: g.q, clock: Math.max(0, g.clock) }; }, line = (x) => { if (o.each) o.each({ ...at, ...x }); };
  /** After a score or a turnover: does overtime go on? Both sides get the ball once, then the next points win. */
  const over = () => { if (g.ot && otHad[0] && otHad[1] && g.score[0] !== g.score[1]) g.done = true; return g.done; };
  const change = (t, ytg) => { if (g.ot) otHad[1 - t]++; if (!over()) begin(t, ytg); };
  const conv = (t, who) => { // one or two
    const lead = g.score[t] - g.score[1 - t], late = g.q >= 4, two = !g.ot && late && [-2, -5, -10, 1, 5].includes(lead) || rng.chance(0.03);
    if (two) { const ok = rng.chance(0.49); line({ how: 'try', two, good: ok, y: 0 }); if (ok) { addPoints(t, 2); scoring[scoring.length - 1].score = [...g.score]; } scoring[scoring.length - 1].extra = ok ? 'two' : 'twoFail'; return; }
    const K = R(t, S[t].k[0]), ok = rng.chance(clamp(0.955 + D(S[t].kick, N.kick) * 0.02 - wet * 0.01, 0.8, 0.995)); line({ how: 'try', two, good: ok, y: 0, by: S[t].k[0] }); K.xpa++; if (ok) { K.xpm++; addPoints(t, 1); scoring[scoring.length - 1].score = [...g.score]; } scoring[scoring.length - 1].extra = ok ? 'one' : 'miss'; void who;
  };
  const touchdown = (t, note) => { const off = t === drive.team; if (off) { drive.result = 'TD'; if (drive.red) team[t].redTD++; } addPoints(t, 6, { type: 'TD', ...note }); if (g.ot && (otHad[1 - t] || !off)) { g.done = true; return; } conv(t); if (g.ot) otHad[t]++; if (!over()) kickoff(1 - t); };
  const tackler = (t, w) => { // w: share of [line, linebackers, corners, safeties]
    const d = S[t].d, x = rng.next() * (w[0] + w[1] + w[2] + w[3]);
    if (x < w[0]) return rng.pick(pool[t].dl); if (x < w[0] + w[1]) return rng.chance(0.55) ? d[5] : d[4]; if (x < w[0] + w[1] + w[2]) return d[6 + rng.int(0, 2)]; return rng.chance(0.42) ? d[9] : d[10];
  };
  const kickFG = (t) => {
    const dist = g.ytg + 17.5, p = clamp(1.035 - Math.pow(Math.max(0, dist - 22) / 53, 2.3), 0.15, 0.995), ok = rng.chance(sigmoid(Math.log(p / (1 - p)) + D(S[t].kick, N.kick) * 0.45 + (dist > 48 ? D(S[t].leg, N.leg) * 0.4 : 0) - wet * 0.25)), K = R(t, S[t].k[0]);
    line({ how: 'fg', good: ok, y: Math.round(dist), by: S[t].k[0] }); team[t].fga++; K.fga++; run(4); if (ok) { team[t].fgm++; K.fgm++; K.fgLong = Math.max(K.fgLong, Math.round(dist)); drive.result = 'FG'; addPoints(t, 3, { type: 'FG', yards: Math.round(dist), by: S[t].k[0] }); if (g.ot) otHad[t]++; if (!over() && !g.done) kickoff(1 - t); } else { drive.result = 'MISS'; change(1 - t, Math.min(80, 100 - g.ytg - 7)); }
  };
  const punt = (t) => {
    const P = R(t, S[t].k[1]), net = rng.normal(41.8 + D(S[t].punt, N.punt) * 2.4 - wet, 8.5), long = g.ytg < 62 ? 0.55 : 1; let spot = g.ytg - clamp(net * (long < 1 ? 0.92 : 1), 18, 66); if (spot < 0) spot = rng.chance(0.45) ? 20 : rng.int(3, 12); spot = Math.max(2, spot); line({ how: 'punt', y: Math.round(g.ytg - spot), by: S[t].k[1] });
    team[t].punts++; P.punts++; P.puntYds += g.ytg - spot; drive.result = 'PUNT'; run(7); if (!g.done) change(1 - t, 100 - spot);
  };

  if (F.ytg !== undefined) { begin(g.poss, F.ytg); g.down = F.down; g.togo = F.togo; } else kickoff(g.poss);
  if (o.what) { now(); const t = g.poss; if (o.what === 'punt') punt(t); else if (o.what === 'fg') kickFG(t); else { if (o.what === 'try') { addPoints(t, 0, { type: 'TD' }); conv(t); } kickoff(1 - t); } }
  let guard = 0, stopped = false;
  while (!g.done && guard++ < 900) {
    if (o.each && (drives.length > 1 || (stopped = !!o.stop && o.stop(g)))) break; now();
    const t = g.poss, d = 1 - t, A = S[t], B = S[d], lead = g.score[t] - g.score[d], late = (g.q === 4 || g.ot) && g.clock < ql / 3 + 60, twoMin = (g.q === 2 || g.q >= 4) && g.clock < 120 * Math.min(1, ql / 600 + 0.2), chase = twoMin && (g.q === 2 ? g.ytg < 78 : lead <= 0), plan = sides[t].plan, dplan = sides[d].plan;
    // take a knee
    if (g.q >= 4 && lead > 0 && !g.ot && g.clock < (4 - g.down) * (slow + 6) + 3 - g.to[d] * slow * 0.8) { line({ how: 'knee', y: 0 }); if (run(slow + 3)) continue; g.down++; if (g.down > 4) { drive.result = 'DOWNS'; change(d, 100 - g.ytg); } continue; }
    if (g.down === 4) {
      const need = g.togo, must = g.q >= 4 && lead < 0 && g.clock < 240 * Math.min(1, ql / 700), bold = T[t].go + 0.06;
      const go = must ? (lead < -3 || g.ytg > 42 ? 0.95 : 0.1) : lead > 0 && late ? 0.12 : g.ytg > 60 ? (need < 1.6 ? 0.16 : 0.02) : g.ytg > 38 ? (need < 2.5 ? 0.62 : need < 5 ? 0.32 : 0.07) : g.ytg > 5 ? (need < 1.6 ? 0.55 : need < 3 ? 0.2 : 0.03) : (need < 2.5 ? 0.55 : 0.2);
      if (!rng.chance(clamp(go + (go > 0.03 ? bold : 0), 0, 0.97))) { if (g.ytg + 17.5 <= 57.5 + D(A.leg, N.leg) * 3 - wet * 5) kickFG(t); else punt(t); continue; }
    }
    if (twoMin && g.q === 2 && g.clock < 9 && g.ytg < 37) { kickFG(t); continue; } if (g.q >= 4 && g.clock < 9 && lead <= 0 && lead >= -3 && g.ytg < 40) { kickFG(t); continue; }

    // flags before the snap and holding
    if (rng.chance(0.1 * (o.flags ?? 1))) {
      const off = rng.chance(0.56), who = off ? t : d, x = rng.next(); let y = off ? (x < 0.45 ? 5 : 10) : x < 0.5 ? 5 : x < 0.85 ? Math.min(15, 4 + rng.int(0, 14)) : 15;
      y = off ? Math.min(y, Math.floor((100 - g.ytg) / 2)) : Math.min(y, Math.max(1, Math.floor(g.ytg / 2))); team[who].penalties++; team[who].penYds += y; line({ how: 'flag', on: who, y });
      if (off) { g.ytg += y; g.togo += y; } else { g.ytg -= y; if (y > 5 && x > 0.6 || y >= g.togo) { g.down = 1; g.togo = Math.min(10, g.ytg); team[t].first++; } else g.togo -= y; } run(3); continue;
    }

    // the two calls
    const lng = g.togo; let pRun = g.down === 1 ? 0.5 : g.down === 2 ? (lng > 7 ? 0.35 : lng < 3 ? 0.6 : 0.45) : lng <= 1.5 ? 0.62 : lng < 4 ? 0.2 : 0.09;
    if (g.ytg <= 5) pRun += 0.1; if (chase) pRun *= 0.35; else if (late) pRun = clamp(pRun + (lead > 0 ? 0.24 : lead < -8 ? -0.25 : lead < 0 ? -0.12 : 0), 0.04, 0.92); else if (g.q >= 3) pRun = clamp(pRun + clamp(lead, -17, 17) * 0.007, 0.05, 0.9);
    pRun = clamp(pRun + T[t].run + (plan?.lean || 0) * 0.09 + D(A.rb + A.back - N.rb - N.back, A.mid + A.rec - N.mid - N.rec) * 0.02, 0.03, 0.95);
    G.possession = t; G.score = g.score; G.quarter = g.q; G.clock = g.clock; G.down = g.down; G.togo = g.togo; G.ytg = g.ytg; // the play itself comes from the same call sheet the played game uses
    const isRun = rng.chance(pRun), list = rankOffense(G).filter((x) => (x.play.kind === 'run') === isRun), off = rng.weighted(list, list.map((x) => x.w * (x.play.group === 'Shots' ? 1 + (plan?.shots || 0) * 0.7 : 1))).play, book = rankDefense(G), def = rng.weighted(book, book.map((x) => x.w)).call, fam = FAMILY[def.id], kind = playFamily(off);
    const ready = (plan && plan.off === fam ? prepPoints(plan.work) : 0) / 10 - (dplan && dplan.def === kind ? prepPoints(dplan.work) : 0) / 10; // in units of ten rating points
    calls[t][off.id] = (calls[t][off.id] || 0) + 1; calls[d][def.id] = (calls[d][def.id] || 0) + 1;
    const X = team[t], Q = R(t, pool[t].qb), was = { down: g.down, togo: g.togo }, edge = home * (t === 0 ? 1 : -1); let y = 0, stop = false, turn = null, td = null, note = null, how = 'run', by = null, from = null;
    X.plays++; drive.plays++; if (g.down === 3) X.third++; if (g.down === 4) X.fourth++; if (g.ytg <= 20 && !drive.red) { drive.red = true; X.red++; }

    if (isRun) {
      const H = pool[t].hb, u = rng.next(), c = u < 0.05 ? pool[t].qb : u < 0.77 || H.length < 2 ? H[0] || pool[t].qb : u < 0.96 || H.length < 3 ? H[1] : H[2], C = R(t, c), z = D(A.rb, N.rb) * 0.6 + D(running(c), N.back) * (c.pos === 'QB' ? 0 : 0.45) - D(B.runD, N.runD) * 0.85 + RUN_EDGE[fam] + ready * 0.35 + edge * 4;
      y = quantile(RUN, clamp(rng.next() + 0, 0, 1)); y += (g.down >= 3 && lng <= 2 ? 0.7 : 0) + z * 0.8 + (y > 4 ? z * y * 0.10 : 0) + (y > 1 ? K * (0.35 + y * 0.12) : 0); if (g.ytg <= 6 && y > 1) y *= 0.86; y = Math.round(Math.max(y, -(100 - g.ytg) - 1)); if (y >= g.ytg) { y = g.ytg; td = t; }
      by = c; X.rushes++; X.rushYds += y; C.car++; C.rushYds += y; C.rushLong = Math.max(C.rushLong, y); if (td !== null) { X.rushTD++; C.rushTD++; note = { how: 'run', by: c, yards: y }; }
      if (td === null) { const m = tackler(d, y < 1 ? [6, 3, 0.4, 1] : y < 8 ? [3.4, 4.6, 1.2, 2.2] : [0.3, 1.8, 3, 4]), M = R(d, m); stop = rng.chance(y > 6 ? 0.2 : 0.09); if (!stop || rng.chance(0.6)) { M.tkl++; if (y < 0) M.tfl++; } if (rng.chance((0.015 + wet * 0.003) * (1.6 - c.rt.carrying / 140))) { X.fumbles++; M.ff++; if (rng.chance(0.5)) turn = { why: 'FUMBLE', by: m, at: g.ytg - y }; } }
    } else {
      const hot = fam === 'pressure', slowPlay = kind === 'deep' ? 1.45 : kind === 'quick' ? 0.6 : 1.05, pass = D(B.rush, N.rush) - D(A.pb, N.pb), pSack = 0.0575 * (1 - 0.36 * K) * slowPlay * Math.exp(0.55 * pass - 0.18 * D(A.aware, N.aware) - 0.25 * ready + (hot ? 0.4 : 0)) * (lng > 8 && g.down === 3 ? 1.35 : 1) * (g.ytg < 6 ? 0.6 : 1), qb = pool[t].qb;
      if (rng.chance(pSack)) {
        y = -Math.min(100 - g.ytg, clamp(Math.round(rng.normal(6.6, 2.7)), 1, 16)); X.sacks++; X.sackYds -= y; Q.sacked++;
        const m = hot && rng.chance(0.35) ? rng.pick([B.d[8], B.d[4], B.d[5]]) : rng.weighted(pool[d].dl, pool[d].dl.map((q, i) => Math.exp((Math.min(96, rushing(q)) - 84) / 11) * (q.pos === 'DE' ? 1.35 : 0.8) * ((i % 4) < 2 ? 1 : 0.45))), M = R(d, m); M.sack++; M.tkl++; M.tfl++; how = 'sack'; by = m; from = qb;
        if (rng.chance(0.13)) { X.fumbles++; M.ff++; if (rng.chance(0.5)) turn = { why: 'FUMBLE', by: rng.pick(pool[d].dl), at: g.ytg - y }; }
      } else if (rng.chance(clamp(0.036 * Math.exp(D(A.legs, N.legs) * 0.55) * (fam === 'man' ? 1.5 : 1) * (slowPlay + 0.2) * (lng > 6 ? 1.1 : 0.9), 0, 0.3))) {
        y = Math.round(clamp(-1 + 8.4 * Math.pow(-Math.log(1 - rng.next()), 0.9) * (0.85 + D(A.legs, N.legs) * 0.12), -3, 70)); if (y >= g.ytg) { y = g.ytg; td = t; } how = 'scramble'; by = qb;
        X.rushes++; X.scrambles++; X.rushYds += y; Q.car++; Q.rushYds += y; Q.rushLong = Math.max(Q.rushLong, y); if (td !== null) { X.rushTD++; Q.rushTD++; note = { how: 'run', by: qb, yards: y }; } else { stop = rng.chance(0.38); const M = R(d, tackler(d, [1, 4, 2, 3])); M.tkl++; }
      } else {
        const zone = fam === 'three' || fam === 'two', cover = zone ? D(B.zone, N.zone) : D(B.man, N.man), dp = DEPTH[off.group] || DEPTH[kind];
        const k = rng.weighted(IDX, AIR.map((a, i) => (a[0] > g.ytg + 8 ? 0 : a[2] * dp[i] * (g.down >= 3 && a[1] >= lng - 1 && a[0] < lng + 12 ? 1.75 : 1) * (chase && i > 2 ? 1.25 : 1)))), a = AIR[k];
        const men = pool[t], pickFrom = [], w = []; const add = (m, v) => { if (m) { pickFrom.push(m); w.push(v * Math.exp((catching(m) - (m.pos === 'HB' ? 68 : m.pos === 'TE' ? 78 : 84)) / 16)); } };
        men.wr.forEach((m, i) => add(m, [0.26, 0.21, 0.155, 0.035, 0.015][i] * (k > 3 ? 1.35 : k === 0 ? 0.7 : 1))); men.te.forEach((m, i) => add(m, [0.19, 0.05][i] * (k > 4 ? 0.55 : k === 0 ? 0.8 : 1.05))); men.hb.forEach((m, i) => add(m, [0.12, 0.05, 0.01][i] * (k === 0 ? 2.6 : k === 1 ? 0.9 : 0.08)));
        const m = rng.weighted(pickFrom, w), M = R(t, m), acc = k < 3 ? D(A.short, N.short) : k < 5 ? D(A.mid, N.mid) : D(A.deep, N.deep), z = acc * 0.62 + D(catching(m), m.pos === 'HB' ? N.rec - 14 : N.rec) * 0.34 - cover * 0.62 + (EDGE[off.group]?.[fam] ?? 0) - pass * 0.22 + ready * 0.28 + edge * 5 - wet * 0.12;
        const pc = sigmoid(Math.log(a[3] / (1 - a[3])) + z - (g.ytg < 12 ? 0.42 : g.ytg < 20 ? 0.15 : 0) + 0.06 + 0.2 * K), pi = clamp(a[4] * Math.exp(-0.75 * z - 0.3 * D(A.aware, N.aware)) * (late && lead < 0 ? 1.35 : 0.96), 0.001, 0.25), u = rng.next();
        X.passAtt++; Q.att++; M.tgt++; how = 'pass'; by = m; from = qb;
        if (u < pi) { const thief = k < 2 ? rng.pick([B.d[4], B.d[5], B.d[7], B.d[8], B.d[10]]) : rng.weighted(B.d.slice(5), [0.9, 1.5, 1.4, 1, 1.5, 1.1]), at = clamp(g.ytg - rng.range(a[0], a[1]), -6, 97); X.ints++; Q.int++; R(d, thief).pick++; R(d, thief).pd++; turn = { why: 'INT', by: thief, at }; y = 0; }
        else if (u < pi + pc * (1 - a[4])) {
          const air = Math.min(rng.int(a[0], Math.min(a[1], Math.max(a[0], g.ytg + 6))), g.ytg), yac = a[5] * (1 + 0.32 * K + z * 0.12 + (fam === 'man' ? 0.06 : 0)) * Math.pow(-Math.log(1 - rng.next()), 1.3) / 1.166; y = Math.round(air + (air >= g.ytg ? 0 : Math.max(0, yac))); if (y >= g.ytg) { y = g.ytg; td = t; } y = Math.max(y, -(100 - g.ytg));
          X.comp++; X.passYds += y; Q.cmp++; Q.passYds += y; M.rec++; M.recYds += y; M.recLong = Math.max(M.recLong, y);
          if (td !== null) { X.passTD++; Q.passTD++; M.recTD++; note = { how: 'pass', by: m, from: qb, yards: y }; }
          else { stop = rng.chance(y < 4 ? 0.1 : 0.24); const h = tackler(d, k < 2 ? [0.4, 3.4, 3.4, 2] : [0.1, 1.4, 4.4, 3.2]), E = R(d, h); if (!stop || rng.chance(0.6)) { E.tkl++; if (y < 0) E.tfl++; } if (rng.chance(0.0105 + wet * 0.002)) { X.fumbles++; E.ff++; if (rng.chance(0.5)) turn = { why: 'FUMBLE', by: h, at: g.ytg - y }; } }
        } else { how = 'inc'; stop = true; if (rng.chance(0.42)) R(d, rng.weighted(B.d.slice(4), [0.6, 0.6, 1.8, 1.8, 1.3, 0.8, 0.9])).pd++; }
      }
    }
    drive.yards += turn ? 0 : y;
    const made = td === t || (!turn && y >= was.togo); if (made) { X.first++; if (was.down === 3) X.thirdConv++; if (was.down === 4) X.fourthConv++; }
    if (turn) { how = turn.why === 'INT' ? 'int' : 'fumble'; by = turn.by; } line({ how, by, from, y, td: td !== null, first: made && td === null, off: off.id, def: def.id });
    // the clock
    const hurry = chase || (late && lead < -8 && g.clock < ql * 0.5); let sec = LIVE + (stop && !(g.q % 2 === 1) || (stop && !isRun && y === 0) || td !== null || turn ? 0 : slow * (hurry ? 0.42 : g.ot ? 0.66 : late && lead > 0 ? 1.3 : 1) + T[t].tempo * slow / 37);
    if (sec > LIVE + 4) { const who = late && lead < 0 && chase ? t : late && lead > 0 && g.clock < 150 ? d : -1; if (who >= 0 && g.to[who] > 0 && rng.chance(0.75)) { g.to[who]--; sec = LIVE; } }

    if (turn) {
      drive.result = turn.why; if (turn.why === 'FUMBLE') X.fumblesLost++; run(LIVE);
      const back = turn.at < 0 ? 0 : Math.max(0, rng.next() < 0.45 ? 0 : 9 * -Math.log(1 - rng.next())), own = turn.at <= 0 ? 80 : turn.at; // yards the other way
      if (g.done && !g.ot) continue; if (100 - turn.at - back <= 0 || rng.chance(turn.why === 'INT' ? 0.06 : 0.03)) { g.poss = d; touchdown(d, { how: turn.why === 'INT' ? 'pick' : 'fumble', by: turn.by, yards: Math.round(100 - turn.at) }); } else change(d, clamp(turn.at <= 0 ? 80 : 100 - (own) - back, 1, 99)); continue;
    }
    if (td !== null) { const ended = g.clock <= LIVE && !g.ot; g.clock = Math.max(0.5, g.clock - LIVE); touchdown(t, note); if (ended && !g.done) run(1); continue; }
    g.ytg -= y;
    if (g.ytg >= 100) { drive.result = 'SAFETY'; addPoints(d, 2, { type: 'SAFETY' }); if (g.ot) { g.done = true; continue; } if (!run(LIVE)) begin(d, 65); continue; }
    if (made) { g.down = 1; g.togo = Math.min(10, g.ytg); } else { g.down++; g.togo -= y; }
    if (run(sec)) continue;
    if (g.down > 4) { drive.result = 'DOWNS'; change(d, 100 - g.ytg); }
  }
  if (o.must && g.score[0] === g.score[1]) { const t = rng.int(0, 1), dist = rng.int(28, 46); addPoints(t, 3, { type: 'FG', yards: dist, by: S[t].k[0] }); const K = R(t, S[t].k[0]); K.fga++; K.fgm++; team[t].fga++; team[t].fgm++; } // the second overtime ends with the first kick
  return { score: g.score, line: g.line, team, players: rows, drives, scoring, calls, overtime: g.ot, end: { poss: g.poss, ytg: g.ytg, down: g.down, togo: g.togo, q: g.q, clock: g.clock, to: g.to, done: g.done, stopped } };
}

const IDX = AIR.map((_, i) => i);
const FAMILY = Object.fromEntries(DEFENSE.map((d) => [d.id, coverFamily(d)]));
function quantile(tab, u) { for (let i = 1; i < tab.length; i++) if (u <= tab[i][0]) { const [a, x] = tab[i - 1], [b, y] = tab[i]; return x + (y - x) * (u - a) / (b - a); } return tab[tab.length - 1][1]; }
