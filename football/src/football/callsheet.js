// What the computer calls. Both coaches look at the same things: down and distance, the spot on the field, the score and
// the clock, what they like to do anyway (tendencies.js), and what the other side has shown them today.
//
// Shares follow the real league: about half runs on first down, five passes in six on third and medium, a quarter of all
// passes off a run fake, a tenth of them screens; Cover 3 most of all, then Cover 1, Quarters and Cover 2, a blitz on
// every fourth pass or so.
import { clamp, clamp01, lerp } from '../core/math.js';
import { OFFENSE, OFF, DEFENSE, DEF, FORMATIONS, VERSUS } from './playbook/index.js';
import { tendencyOf } from './tendencies.js';

/** The moment as a coach sees it. */
export function situation(g) {
  const o = g.possession, len = g.sim.settings.quarterLen, scale = 900 / len, first = g.quarter <= 2, left = (g.clock + ((g.quarter % 2) === 1 && g.quarter < 5 ? len : 0)) * scale, lead = g.score[o] - g.score[1 - o];
  const late = !first && left < 900, half = left < 125, need = -lead;
  return { down: g.down, toGo: g.toGoYards(), goal: g.yardsToGoal(), lead, left, half, quarter: g.quarter,
    hurry: half && (first || need > 0) || late && need > 8 && left < 420, milk: late && lead > 0 && left < 360 };
}

// How the kinds of plays share the work in each kind of situation. Rows: groups of the playbook.
const PASS = {
  first:  { Quick: 27, Screens: 14, 'Play action': 36, 'Man beaters': 7, 'Zone beaters': 11, Shots: 5 },
  second: { Quick: 29, Screens: 15, 'Play action': 24, 'Man beaters': 12, 'Zone beaters': 15, Shots: 5 },
  long:   { Quick: 25, Screens: 18, 'Play action': 14, 'Man beaters': 15, 'Zone beaters': 21, Shots: 7 },
  medium: { Quick: 34, Screens: 6, 'Play action': 4, 'Man beaters': 30, 'Zone beaters': 21, Shots: 5 },
  third:  { Quick: 13, Screens: 13, 'Play action': 1, 'Man beaters': 25, 'Zone beaters': 30, Shots: 18 },
  short:  { Quick: 45, Screens: 3, 'Play action': 16, 'Man beaters': 28, 'Zone beaters': 7, Shots: 1 },
  hurry:  { Quick: 34, Screens: 4, 'Play action': 0, 'Man beaters': 17, 'Zone beaters': 31, Shots: 14 },
};
/** The chance of a run. Neutral score, middle of the game. */
function runShare(s) {
  const t = s.toGo;
  if (s.goal <= 3) return s.down < 4 ? 0.62 : 0.5; if (s.down === 1) return 0.49; if (s.down === 2) return t <= 3 ? 0.58 : t <= 6 ? 0.46 : t <= 9 ? 0.38 : 0.28;
  return t <= 1.2 ? 0.72 : t <= 2.5 ? 0.42 : t <= 5 ? 0.12 : t <= 9 ? 0.07 : 0.10;
}
const kindOf = (s) => (s.hurry ? 'hurry' : s.down >= 3 ? (s.toGo <= 2.5 ? 'short' : s.toGo <= 6.5 ? 'medium' : 'third') : s.toGo <= 2.5 ? 'short' : s.down === 1 ? 'first' : s.toGo >= 8 ? 'long' : 'second');

/** Every play with its weight for this moment. Used by the computer and, with other eyes, by the coach on the headset. */
export function rankOffense(g) {
  const s = situation(g), T = tendencyOf(g.sim.teams[g.possession].id), kind = kindOf(s), share = PASS[kind], big = s.goal <= 3 || s.toGo <= 1.2, out = [];
  let run = clamp(runShare(s) + T.run + (s.milk ? 0.28 : 0) - (s.hurry ? 0.42 : 0) - (s.lead < -9 && s.quarter >= 3 ? 0.14 : 0) + (s.lead > 9 && s.quarter >= 3 ? 0.10 : 0), 0.02, 0.92);
  const sum = {}; for (const p of OFFENSE) sum[p.group] = (sum[p.group] || 0) + p.w * (T.off[p.id] ?? 1);
  sum.Runs += sum.Options || 0; // options are runs until the quarterback says otherwise
  const total = Object.values(share).reduce((a, b) => a + b, 0), goalLine = big ? (s.goal <= 3 ? 0.5 : 0.42) : 0;
  for (const p of OFFENSE) {
    const own = p.w * (T.off[p.id] ?? 1); let w;
    if (p.group === 'Goal line') w = goalLine * (p.kind === 'run' ? run : 1 - run) * (p.id === 'sneak' ? (s.toGo <= 1.3 ? 1.5 : 0) : p.id === 'glpower' ? 0.5 : 0.4);
    else if (p.kind === 'run') { w = run * (1 - goalLine) * own / sum.Runs; if (p.id === 'draw' && s.toGo > 7) w *= 4; if (s.goal <= 3 && (p.id === 'toss' || p.id === 'draw')) w *= 0.3; }
    else {
      w = (1 - run) * (1 - goalLine * 0.6) * (share[p.group] / total) * own / sum[p.group];
      if (s.goal < 20 && p.group === 'Shots') w *= s.goal < 11 ? 0.1 : 0.45; if (s.goal < 9 && (p.id === 'deepouts' || p.id === 'ycross' || p.id === 'levels' || p.id === 'papost' || p.id === 'leak')) w *= 0.3; if (s.goal < 7 && p.group === 'Screens') w *= 0.3;
      if (s.hurry && !FORMATIONS[p.formation].gun) w *= 0.15; if (s.goal < 12 && (p.id === 'whip' || p.id === 'slantflat' || p.id === 'spacing' || p.id === 'mesh')) w *= 1.8;
    }
    if (w > 0) out.push({ play: p, w });
  }
  return out;
}
export function callOffense(g) {
  const list = rankOffense(g), last = g.box ? g.box.plays.filter((r) => r.team === g.possession).slice(-3).map((r) => r.off) : [];
  return g.sim.rng.game.weighted(list, list.map((x) => x.w * (last.includes(x.play.id) ? 0.35 : 1))).play;  // nobody runs the same play three times in a row
}

/**
 * They remember. How sure the defense is of a play when it comes once more: 0 it is new to them, 1 they are waiting for it. What came lately
 * counts most. Three times in a short while is enough for a professional; the beginner's opponent needs four, the best ones two.
 */
const MEMORY = { rookie: 4, pro: 3, allpro: 2.5, real: 2 };
export function known(g, id) {
  const rows = g.box ? g.box.plays.filter((r) => r.team === g.possession && r.kind !== 'special').slice(-12) : []; let n = 0;
  rows.forEach((r, i) => { if (r.off === id) n += Math.min(1, 1.2 - 0.08 * (rows.length - i)); }); if (g.film?.[g.possession]?.id === id) n += 1.8; return clamp01((n + 1.4 - (MEMORY[g.sim.settings.difficulty] ?? 3)) / 1.4);
}
/** Halftime: each staff goes over the film and finds the play that has hurt it most. For the rest of the day its men are ready for it (known). { id, n, yards } or null. */
export function film(g, team) {
  const by = {}; for (const r of g.box.plays) if (r.team === team && r.kind !== 'special' && OFF[r.off]) { const q = by[r.off] ||= { id: r.off, n: 0, yards: 0 }; q.n++; if (r.res !== 'int') q.yards += r.yards; }
  return Object.values(by).filter((q) => q.n > 1 && q.yards / q.n >= 6).sort((a, b) => b.yards - a.yards)[0] || null;
}
/** What the offense has done lately, as far as the defense can see: share of runs and of deep throws. */
function shown(g) {
  const rows = g.box ? g.box.plays.filter((r) => r.team === g.possession && r.kind !== 'special').slice(-16) : []; let run = 0, deep = 0, n = 0; for (const r of rows) { n++; if (r.kind === 'run') run++; else if ((r.air ?? 0) > 17) deep++; }
  return { run: (run + 4) / (n + 8.5), deep: (deep + 1) / (n + 10) };
}
/** Inside the ten nobody has to be afraid of the long one: they come, and they put somebody on every man and somebody on the flats. */
const NEAR = { blitz1: 1.7, zero: 1.8, creep: 1.5, c2: 1.8, c6: 1.2, c3buzz: 0.5, c4: 0.6, palms: 0.6, tampa2: 0.5, mike: 0.7, fire3: 0.8 };
export function rankDefense(g) {
  const s = situation(g), T = tendencyOf(g.sim.teams[1 - g.possession].id), h = shown(g), long = clamp01((s.toGo - 5) / 5) * (s.down >= 3 ? 1 : s.down === 2 ? 0.4 : 0), third = s.down >= 3 ? clamp01((s.toGo - 1.5) / 1.5) * clamp01((10 - s.toGo) / 3) : 0, short = clamp01((3 - s.toGo) / 2) * (s.down >= 2 ? 1 : 0), red = clamp01((14 - s.goal) / 8), last = s.half && s.left < 45 && s.goal > 35 || s.half && s.lead < 0 && s.lead > -9 && s.left < 60 && s.quarter >= 4 && s.goal > 30, habits = OFFENSE.map((p) => ({ p, k: known(g, p.id) })).filter((x) => x.k > 0);
  return DEFENSE.map((d) => {
    let w = d.w * (T.def[d.id] ?? 1);
    if (d.id === 'goal') w = s.goal <= 2.6 ? 9 : s.toGo <= 1.2 && s.down >= 3 ? 3 : 0; else if (d.id === 'prevent') w = last ? 14 : 0; else if (d.id === 'drop8') w = s.down >= 3 && s.toGo >= 8 ? 1.0 : 0;
    else if (s.goal <= 2.6) w *= d.group === 'Man' ? 0.8 : d.id === 'zero' ? 2 : 0.15;
    if (d.group === 'Pressure') w *= lerp(1, 1.7, Math.max(long, third)) * lerp(1, 1.3, short); if (d.group === 'Man') w *= lerp(1, 1.5, Math.max(short, red, third)); if (d.id === 'c2man') w *= lerp(1, 4, Math.max(long, third * 0.6));
    if (third && d.group !== 'Pressure' && d.group !== 'Man' && d.id !== 'palms') w *= lerp(1, 0.6, third); // the down that decides: they get close to everybody, or they come
    if (d.shell === 2 && d.group !== 'Man') w *= lerp(1, 0.55, short) * lerp(1.25, 0.8, clamp01((h.run - 0.3) / 0.35)) * lerp(0.9, 1.4, clamp01(h.deep * 4)); if (d.id === 'c3sky' || d.id === 'c1') w *= lerp(0.8, 1.35, clamp01((h.run - 0.3) / 0.35));
    for (const { p, k } of habits) w *= lerp(1, VERSUS[p.id]?.[1].includes(d.id) ? 3.5 : VERSUS[p.id]?.[0].includes(d.id) ? 0.25 : 1, k);          // the calls that stop what they keep seeing
    if (s.goal > 2.6 && s.goal < 11) w *= NEAR[d.id] ?? 1; if (d.id === 'zero') w *= s.toGo > 12 ? 0.3 : 1; if (last && d.id !== 'prevent') w *= d.group === 'Pressure' ? 0.3 : 0.7;
    return { call: d, w };
  }).filter((x) => x.w > 0);
}
/** (settings.they: what the story of a situation says about this defense, as weights for its groups of calls, src/football/moments.js) */
export function callDefense(g) { const list = rankDefense(g), they = g.sim.settings.they; return g.sim.rng.game.weighted(list, list.map((x) => x.w * (they?.[x.call.group] ?? 1))).call; }
export { OFF, DEF };
