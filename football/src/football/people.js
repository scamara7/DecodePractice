// The men of the league over the years: how old they are, what they are paid, how they get better and worse, when they get
// hurt and when they stop. Everything random comes from the generator that is handed in.
import { clamp } from '../core/math.js';
import { makePlayer, physicalFor } from './ratings.js';
import { overall, NEED } from './roster.js';

export const POSITIONS = Object.keys(NEED);
export const ROSTER = POSITIONS.reduce((s, p) => s + NEED[p], 0);
export const POS_NAME = { QB: 'Quarterback', HB: 'Running back', FB: 'Fullback', WR: 'Wide receiver', TE: 'Tight end', T: 'Tackle', G: 'Guard', C: 'Center', DE: 'Defensive end', DT: 'Defensive tackle', OLB: 'Outside linebacker', MLB: 'Middle linebacker', CB: 'Cornerback', FS: 'Free safety', SS: 'Strong safety', K: 'Kicker', P: 'Punter', LS: 'Long snapper' };
/** How many of a position are on the field in the base sets: the men above the line on the depth chart. */
export const STARTERS = { QB: 1, HB: 1, FB: 1, WR: 3, TE: 1, T: 2, G: 2, C: 1, DE: 2, DT: 2, OLB: 1, MLB: 1, CB: 3, FS: 1, SS: 1, K: 1, P: 1, LS: 1 };
export const OFF_POS = ['QB', 'HB', 'FB', 'WR', 'TE', 'T', 'G', 'C'], DEF_POS = ['DE', 'DT', 'OLB', 'MLB', 'CB', 'FS', 'SS'], KICK_POS = ['K', 'P', 'LS'];
export const unitOf = (pos) => (OFF_POS.includes(pos) ? 'O' : DEF_POS.includes(pos) ? 'D' : 'K');

const PEAK = { QB: [27, 34], HB: [23, 26], FB: [24, 30], WR: [25, 29], TE: [26, 30], T: [26, 31], G: [26, 31], C: [27, 32], DE: [25, 30], DT: [25, 30], OLB: [25, 29], MLB: [25, 30], CB: [24, 28], FS: [25, 30], SS: [25, 30], K: [26, 38], P: [26, 38], LS: [26, 38] };
// A year of a man rated 90, in millions. A star quarterback costs a fifth of the team; a star safety a twelfth.
const PRICE = { QB: 46, HB: 13, FB: 3.2, WR: 27, TE: 14, T: 24, G: 19, C: 15, DE: 29, DT: 23, OLB: 14, MLB: 15, CB: 21, FS: 15, SS: 14, K: 5, P: 3.4, LS: 1.4 };
export const MIN_PAY = 0.9;
const BODY = ['speed', 'accel', 'agility', 'strength', 'stamina', 'throwPower', 'kickPower'];
const HEAD = ['awareness', 'playRec'];
export const ovr = (m) => Math.round(overall(m));

/** What the market pays for this man, in millions a year. */
export function market(m) { const o = overall(m), old = Math.max(0, m.age - PEAK[m.pos][1]); return Math.max(MIN_PAY, round1(PRICE[m.pos] * (o > 90 ? 1 + Math.min(0.26, (o - 90) * 0.035) : Math.exp((o - 90) / 8.2)) * Math.max(0.35, 1 - old * 0.13))); }
const round1 = (v) => Math.round(v * 10) / 10;
/** What he asks to stay or to come: { pay, years }. Young men want years, old men take what there is. */
export function ask(m, eager = 1) { const p = PEAK[m.pos]; return { pay: Math.max(MIN_PAY, round1(market(m) * eager)), years: m.age >= p[1] + 2 ? 1 : m.age >= p[1] - 1 ? 3 : m.age <= 26 ? 5 : 4 }; }
export const money = (v) => `$${v.toFixed(1)}M`;

/** Turn one of the 46 of roster.js into somebody with a birthday and a contract. */
export function settleIn(m, rng, pid) {
  const [a, b] = PEAK[m.pos], first = m.depth < STARTERS[m.pos];
  m.pid = pid; m.age = Math.round(clamp(rng.normal(first ? (a + b) / 2 : 25, first ? 2.8 : 2.4), 22, b + 5)); m.exp = Math.max(overall(m) > 85 ? 1 : 0, m.age - 22 - (rng.chance(0.3) ? 1 : 0));
  m.pot = clamp(Math.round(overall(m) + (m.age < a ? Math.abs(rng.normal(0, 4.5)) + (a - m.age) * 0.9 : 0)), 40, 99);
  m.years = rng.weighted([1, 2, 3, 4], [2.2, 2.6, 2.4, 1.8]); m.pay = m.exp < 4 ? rookiePay(rng.int(0, 47)) : Math.max(MIN_PAY, round1(market(m) * rng.range(0.78, 1.06)));
  return fresh(m);
}
/** The fields every season starts with. */
export function fresh(m) { m.st = {}; m.past ||= []; m.legs = 1; m.hurt = null; m.out = false; m.stamina = 1; return m; }
/** First contracts are fixed by the draft pick: four years, from 9 million at the top to the minimum. */
export const rookiePay = (pick) => Math.max(MIN_PAY, round1(9.2 * Math.exp(-pick / 13)));

// ---------------------------------------------------------------- a year goes by
/** One off-season of growing or fading. Returns the change in his overall. */
export function ageOne(m, rng) {
  const [a, b] = PEAK[m.pos], was = overall(m); m.age++; m.exp++; let skill, body;
  if (m.age <= a) { const room = Math.max(0, m.pot - was); skill = clamp(room * rng.range(0.15, 0.6) + rng.normal(0.2, 1.5), -2.5, 9); body = clamp(rng.normal(0.25, 0.7), -1, 2); }
  else if (m.age <= b) { skill = rng.normal(-0.15, 1.5); body = rng.normal(-0.3, 0.6); }
  else { const over = m.age - b; skill = rng.normal(-0.9 - over * 0.55, 1.6); body = rng.normal(-0.8 - over * 0.45, 0.8); }
  for (const k in m.rt) {
    if (m.rt[k] < 52 && !BODY.includes(k)) continue; // work he is never asked to do
    const d = BODY.includes(k) ? body : HEAD.includes(k) ? Math.max(skill, 0.7) : skill; m.rt[k] = clamp(Math.round(m.rt[k] + d + rng.range(-0.5, 0.5)), 25, 99);
  }
  m.ph = physicalFor(m.rt, m.height, m.mass);
  if (m.pot < overall(m)) m.pot = Math.round(overall(m)); if (m.age > a) m.pot = Math.round(Math.max(overall(m), m.pot - 2));
  m.grew = Math.round(overall(m)) - Math.round(was); return m.grew;
}
/** Does he stop playing? Most men are told by the league; a few choose the day. */
export function retires(m, rng) { const b = PEAK[m.pos][1], over = m.age - b; if (over < 1) return false; const o = overall(m); return rng.chance(clamp(0.06 + over * 0.13 + (76 - o) * 0.025, 0.02, 0.97)); }

// ---------------------------------------------------------------- hurt and tired
// [name, share, shortest and longest absence in weeks]
const HURT = [['ankle', 5, 1, 4], ['hamstring', 5, 1, 4], ['knee', 3.4, 2, 8], ['shoulder', 3, 1, 6], ['concussion', 2.6, 1, 2], ['ribs', 1.8, 1, 3], ['calf', 1.8, 1, 3], ['groin', 1.7, 1, 3], ['foot', 1.4, 2, 7], ['hand', 1.2, 1, 3], ['knee ligament', 0.7, 12, 20], ['Achilles', 0.35, 14, 22]];
/** The chance that a man who plays most of a game cannot play the next one: about one a game for each team. */
const RISK = { QB: 0.018, HB: 0.05, FB: 0.03, WR: 0.038, TE: 0.036, T: 0.027, G: 0.027, C: 0.024, DE: 0.034, DT: 0.032, OLB: 0.037, MLB: 0.036, CB: 0.037, FS: 0.034, SS: 0.036, K: 0.004, P: 0.004, LS: 0.004 };
export function maybeHurt(m, share, rng) {
  if (!rng.chance(RISK[m.pos] * share * (1 + (1 - m.legs) * 2.2) * (m.age > 31 ? 1.25 : 1))) return null;
  const [what, , lo, hi] = rng.weighted(HURT, HURT.map((h) => h[1])); m.hurt = { what, weeks: rng.int(lo, hi) }; m.out = true; return m.hurt;
}
/** A week of rest. work: 0 light, 1 normal, 2 hard. */
export function rest(m, work) { if (m.hurt && --m.hurt.weeks <= 0) { m.hurt = null; m.out = false; } m.legs = Math.round(clamp(m.legs + (1 - m.legs) * [0.85, 0.62, 0.38][work] + [0.03, 0.01, 0][work], 0.3, 1) * 100) / 100; }
/** What a game takes out of him. load: share of the snaps, touches: how often he was hit with the ball. */
export function tire(m, load, touches) { const old = clamp((m.age - 27) * 0.012, 0, 0.09), big = 'T G C DT DE'.includes(m.pos) ? 0.02 : 0; m.legs = Math.round(clamp(m.legs - load * (0.11 + old + big) - touches * 0.0065, 0.3, 1) * 100) / 100; }
/** Points taken off his body ratings while his legs are heavy: none above 85, five at 50. */
export const heavy = (m) => Math.max(0, (0.88 - m.legs) * 13);

/** The man as he will play on Sunday: the same person, with the ratings his legs allow. */
export function gameday(m) {
  const d = heavy(m), rt = d < 0.5 ? m.rt : { ...m.rt }; if (d >= 0.5) { for (const k of ['speed', 'accel', 'agility', 'stamina']) rt[k] = Math.max(25, Math.round(m.rt[k] - d)); for (const k of ['routeRun', 'passBlock', 'runBlock', 'passRushPower', 'passRushFinesse', 'manCover', 'zoneCover', 'tackle', 'pursuit']) rt[k] = Math.round(m.rt[k] - d * 0.5); }
  return { ...m, rt, ph: rt === m.rt ? m.ph : physicalFor(rt, m.height, m.mass), stamina: 0.6 + 0.4 * m.legs, st: undefined, past: undefined };
}

// ---------------------------------------------------------------- the draft
const CLASS = { QB: 5, HB: 6, FB: 1, WR: 10, TE: 4, T: 7, G: 5, C: 3, DE: 7, DT: 6, OLB: 5, MLB: 4, CB: 8, FS: 3, SS: 3, K: 1, P: 1, LS: 1 };
const SCHOOL = `Alder State|Bluewater|Cedar Valley|Central Plains|Coastal Tech|Dry Creek|Eastern Ridge|Fort Harlan|Glacier Tech|Great Bend|Harbor City|High Desert|Iron County|Kestrel|Lakeshore|Magnolia A&T|Mesa Verde Tech|Northgate|Owl Creek|Palmetto Bay|Piedmont Tech|Prairie Junction|Red River State|Rolling Hills|Sandhills|Sierra Tech|South Delta|Saltwater State|Three Rivers|Timberline|Upper Peninsula Tech|West Bayou|Whitewater State|Wind River`.split('|');
/** A class of prospects, best guesses first. seen: how sure the league is about him, in rating points either way. */
export function draftClass(rng, pid) {
  const used = { nums: new Set(), names: new Set() }, out = [];
  for (const pos in CLASS) for (let i = 0; i < CLASS[pos]; i++) {
    used.nums = new Set(); if (used.names.size > 150) used.names = new Set(); const good = rng.next(), level = clamp(70 - i * 0.4 + rng.normal(0, 4.6) + (good < 0.05 ? 8 : 0), 56, 86), m = makePlayer(pos, level, rng, used);
    m.pid = pid++; m.age = rng.weighted([21, 22, 23], [4, 5, 2]); m.exp = 0; m.pot = clamp(Math.round(overall(m) + 2 + Math.abs(rng.normal(0, 7.5)) + (23 - m.age)), 50, 98); m.school = rng.pick(SCHOOL);
    m.sure = 6; m.guess = clamp(Math.round((overall(m) * 0.54 + m.pot * 0.46) + rng.normal(0, 4.2)), 45, 97); m.speed40 = +(5.9 - m.rt.speed * 0.0163 + rng.normal(0, 0.02)).toFixed(2); m.years = 4; m.pay = 0; fresh(m); out.push(m);
  }
  return out.sort((a, b) => draftValue(b) - draftValue(a));
}
/** Where a prospect belongs on a board: what they think he becomes, and what his position is worth. */
export const draftValue = (m) => m.guess + ({ QB: 4, DE: 2, T: 2, CB: 1.5, WR: 1.5, DT: 0.5, HB: -1.5, FB: -14, K: -16, P: -17, LS: -22, FS: -1, SS: -1, TE: -1, G: -1, C: -1 }[m.pos] || 0);
/** Bring him in for a workout: the guess moves to the truth and the range closes. */
export function workout(m) { const truth = overall(m) * 0.54 + m.pot * 0.46; m.guess = Math.round(m.guess * 0.25 + truth * 0.75); m.sure = 2; }

/** Two sentences a scout would write, from the numbers he can see. */
const NOTE = {
  speed: ['Runs by people', 'Lacks deep speed'], accel: ['Gets to full speed in a hurry', 'Takes time to build up'], agility: ['Changes direction without slowing', 'Stiff in the hips'], strength: ['Strong at the point of attack', 'Gets moved by power'],
  awareness: ['Knows where everybody will be', 'Still guessing before the snap'], accShort: ['Accurate underneath', 'Sprays easy throws'], accMid: ['Puts it between the numbers at fifteen yards', 'Loses the ball over the middle'], accDeep: ['Drops it in the bucket deep', 'Deep ball floats'], throwPower: ['Every throw is on the table', 'The far sideline is a problem'],
  hands: ['Catches what he touches', 'Drops too many'], routeRun: ['Clean out of his breaks', 'Rounds off his routes'], release: ['Hard to jam', 'Pressed out of routes'], contested: ['Wins with a man on him', 'Needs to be open'], carrying: ['Keeps the ball', 'Puts the ball on the ground'], trucking: ['Runs through arm tackles', 'Goes down on contact'], elusive: ['Makes the first man miss', 'Gets what is blocked'],
  passBlock: ['Quiet feet in protection', 'Gets beaten outside'], runBlock: ['Moves people in the run game', 'Leans instead of driving'], passRushPower: ['Walks blockers into the quarterback', 'No push when he is blocked'], passRushFinesse: ['Wins with his hands', 'One move and no counter'], blockShed: ['Gets off blocks', 'Stays blocked'], tackle: ['Sure tackler', 'Misses in space'],
  manCover: ['Sticks to his man', 'Gives up separation'], zoneCover: ['Reads the quarterback', 'Late to pass off routes'], playRec: ['Diagnoses quickly', 'Bites on play action'], pursuit: ['Never out of a play', 'Takes bad angles'], hitPower: ['Hits', 'Does not finish'], press: ['Puts hands on people at the line', 'Plays off, all the time'], kickPower: ['Leg for sixty', 'Short leg'], kickAcc: ['Splits them', 'Sprays his kicks'],
};
const WATCH = { QB: ['accShort', 'accMid', 'accDeep', 'throwPower', 'awareness', 'speed'], HB: ['speed', 'elusive', 'trucking', 'carrying', 'hands', 'accel'], FB: ['runBlock', 'strength', 'hands'], WR: ['speed', 'routeRun', 'hands', 'release', 'contested'], TE: ['hands', 'routeRun', 'runBlock', 'speed', 'contested'], T: ['passBlock', 'runBlock', 'strength', 'agility', 'awareness'], G: ['runBlock', 'passBlock', 'strength', 'awareness'], C: ['awareness', 'runBlock', 'passBlock', 'strength'], DE: ['passRushFinesse', 'passRushPower', 'blockShed', 'accel', 'strength'], DT: ['strength', 'passRushPower', 'blockShed', 'accel'], OLB: ['tackle', 'zoneCover', 'speed', 'manCover', 'hitPower', 'blockShed'], MLB: ['playRec', 'tackle', 'zoneCover', 'blockShed', 'speed'], CB: ['manCover', 'zoneCover', 'speed', 'press', 'hands', 'tackle'], FS: ['zoneCover', 'speed', 'playRec', 'hands', 'tackle'], SS: ['tackle', 'hitPower', 'zoneCover', 'manCover', 'speed'], K: ['kickPower', 'kickAcc'], P: ['kickPower', 'kickAcc'], LS: ['strength', 'awareness'] };
/** The ratings that say most about a man at his position, best first. */
export const watched = (m) => WATCH[m.pos].map((k) => [k, m.rt[k]]);
export function scoutNote(m) {
  const base = overall(m), L = WATCH[m.pos].map((k) => [k, m.rt[k] - base - (k === 'speed' || k === 'accel' ? ({ WR: 12, HB: 9, CB: 10, FS: 14, SS: 14, OLB: 10, MLB: 10, TE: 6, DE: 2 }[m.pos] || 0) : 0)]).sort((a, b) => b[1] - a[1]);
  return `${NOTE[L[0][0]][0]}. ${NOTE[L[L.length - 1][0]][1]}.`;
}
export const KEY_NAME = { speed: 'Speed', accel: 'Burst', agility: 'Agility', strength: 'Strength', awareness: 'Awareness', accShort: 'Short throws', accMid: 'Middle throws', accDeep: 'Deep throws', throwPower: 'Arm', hands: 'Hands', routeRun: 'Routes', release: 'Release', contested: 'In traffic', carrying: 'Ball security', trucking: 'Power', elusive: 'Elusive', passBlock: 'Pass blocking', runBlock: 'Run blocking', passRushPower: 'Power rush', passRushFinesse: 'Speed rush', blockShed: 'Block shedding', tackle: 'Tackling', manCover: 'Man coverage', zoneCover: 'Zone coverage', playRec: 'Recognition', pursuit: 'Pursuit', hitPower: 'Hitting', press: 'Press', kickPower: 'Leg', kickAcc: 'Accuracy' };

/** Every shirt a man of this position may wear. */
export { numbersFor } from './ratings.js';

/** The man who makes room when the roster is full: the last one at the same place, or the lowest rated back-up of all. */
export function spare(L, pos) { const men = L.teams[L.user].men, last = (list) => [...list].sort((a, b) => overall(a) - overall(b))[0], at = men.filter((m) => m.pos === pos); return at.length > STARTERS[pos] ? last(at) : last(men.filter((m) => men.filter((x) => x.pos === m.pos).length > STARTERS[m.pos])); }
