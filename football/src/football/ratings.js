// What a man can do, in numbers from 0 to 99, and what those numbers mean for his body. Every position has a few kinds of
// player, because a team of averages is nobody's team: a power back and a scat back lose yards in different ways.
import { clamp, lerp } from '../core/math.js';
import { nameFor } from './names.js';

// speed, accel, agility, strength, height m, mass kg: the typical starter
const BODY = {
  QB: [70, 78, 76, 62, 1.91, 100], HB: [89, 91, 89, 70, 1.79, 97], FB: [77, 82, 72, 80, 1.83, 111], WR: [91, 91, 90, 58, 1.85, 91], TE: [82, 84, 78, 74, 1.95, 114],
  T: [58, 72, 62, 91, 1.97, 143], G: [57, 72, 62, 92, 1.93, 142], C: [58, 74, 64, 89, 1.91, 138], DE: [79, 85, 74, 82, 1.93, 121], DT: [64, 78, 64, 92, 1.90, 140],
  OLB: [84, 87, 82, 76, 1.87, 106], MLB: [83, 86, 80, 78, 1.87, 108], CB: [92, 92, 91, 58, 1.82, 88], FS: [90, 90, 87, 62, 1.84, 91], SS: [89, 89, 85, 67, 1.84, 95],
  K: [60, 65, 60, 45, 1.83, 88], P: [60, 65, 60, 45, 1.87, 95], LS: [55, 65, 60, 75, 1.88, 111],
};

/** kind: [share, body changes (same order as BODY), rating changes]. */
const KINDS = {
  QB: { pocket: [4, [-6, -4, -4, 4, 0.02, 3], { throwPower: 4, awareness: 4, accMid: 2 }], runner: [3, [14, 8, 9, 2, -0.01, 0], { accShort: -2, accMid: -3, accDeep: -2, elusive: 14 }], gunslinger: [2, [0, 0, 0, 2, 0.02, 3], { throwPower: 8, accDeep: 6, accShort: -3, awareness: -5 }], conductor: [2, [-3, 0, 0, -3, -0.03, -4], { throwPower: -5, accShort: 6, accMid: 4, awareness: 6 }] },
  HB: { power: [3, [-3, -2, -7, 9, 0.02, 9], { trucking: 14, stiffArm: 10, elusive: -8, carrying: 2 }], scat: [3, [5, 4, 5, -7, -0.03, -7], { elusive: 11, trucking: -14, stiffArm: -8, hands: 6 }], complete: [3, [0, 0, 0, 0, 0, 0], { hands: 4, elusive: 2 }] },
  WR: { tall: [3, [-1, -2, -4, 7, 0.06, 6], { contested: 11, release: 2, routeRun: -2 }], burner: [3, [5, 3, 1, -4, -0.03, -5], { release: 3, contested: -8, hands: -2 }], technician: [3, [-3, 0, 3, 0, -0.02, -1], { routeRun: 7, hands: 5 }] },
  TE: { move: [3, [5, 3, 4, -6, 0.01, -4], { hands: 5, routeRun: 5, runBlock: -8 }], anchor: [2, [-5, -3, -4, 7, 0.02, 7], { hands: -5, routeRun: -7, runBlock: 9, passBlock: 6 }] },
  DE: { bend: [3, [5, 5, 6, -6, 0, -8], { passRushFinesse: 9, passRushPower: -5, blockShed: -4 }], bull: [3, [-4, -3, -4, 6, 0.01, 7], { passRushPower: 8, passRushFinesse: -6, blockShed: 5 }] },
  DT: { nose: [2, [-6, -5, -6, 4, -0.01, 10], { passRushPower: -4, passRushFinesse: -8, blockShed: 6 }], three: [3, [4, 4, 5, -2, 0.01, -7], { passRushFinesse: 8, passRushPower: 3 }] },
  OLB: { cover: [3, [2, 2, 4, -5, 0, -3], { zoneCover: 7, manCover: 7, hitPower: -5 }], thumper: [2, [-2, -2, -4, 6, 0, 4], { hitPower: 8, blockShed: 6, zoneCover: -6, manCover: -8 }] },
  MLB: { cover: [2, [2, 2, 4, -5, 0, -3], { zoneCover: 7, manCover: 6, hitPower: -5 }], thumper: [3, [-2, -1, -3, 5, 0, 4], { hitPower: 8, blockShed: 7, zoneCover: -5, playRec: 3 }] },
  CB: { press: [3, [0, 0, -2, 6, 0.04, 4], { press: 9, manCover: 3, zoneCover: -4 }], zone: [3, [-1, 0, 0, 2, 0.01, 1], { zoneCover: 8, manCover: -4, press: -5, hands: 6 }], slot: [2, [1, 2, 4, -3, -0.04, -4], { manCover: 3, tackle: 4 }] },
  FS: { center: [3, [2, 1, 1, -3, 0, -1], { zoneCover: 5, hands: 6, hitPower: -5 }], box: [1, [-1, 0, -1, 4, 0.01, 3], { tackle: 5, hitPower: 6, zoneCover: -4 }] },
  SS: { box: [3, [-1, 0, -1, 5, 0.01, 4], { tackle: 5, hitPower: 8, zoneCover: -4 }], cover: [2, [2, 1, 2, -4, 0, -3], { zoneCover: 6, manCover: 5, hitPower: -5 }] },
};

/** Numbers a man may wear, by position. */
const NUMBERS = {
  QB: [[1, 19]], HB: [[0, 9], [20, 39]], FB: [[30, 49]], WR: [[0, 19], [80, 89]], TE: [[80, 89], [40, 49]], T: [[60, 79]], G: [[60, 79]], C: [[50, 69]], DE: [[90, 99], [50, 58]], DT: [[90, 99], [70, 79]],
  OLB: [[40, 59], [0, 9]], MLB: [[40, 59]], CB: [[0, 9], [20, 39]], FS: [[20, 39], [1, 9]], SS: [[20, 39], [1, 9]], K: [[1, 19]], P: [[1, 19]], LS: [[40, 49]],
};

export const numbersFor = (pos) => NUMBERS[pos].flatMap(([a, b]) => Array.from({ length: b - a + 1 }, (_, i) => a + i));

export function makePlayer(pos, level, rng, used) {
  const kinds = KINDS[pos], kind = kinds ? rng.weighted(Object.keys(kinds), Object.values(kinds).map((k) => k[0])) : 'standard', [, b, extra] = kinds ? kinds[kind] : [1, [0, 0, 0, 0, 0, 0], {}];
  const t = BODY[pos], d = (level - 80) * 0.35, r = (base, sd = 4) => clamp(Math.round(rng.normal(base, sd)), 30, 99), body = (i) => r(t[i] + b[i] + d, 2.4), skill = (base) => r(base, 3.4), L = level;
  const catcher = { WR: 86, TE: 81, HB: 73, CB: 62, FS: 62, SS: 58, OLB: 54, MLB: 54 }[pos] ?? 48;
  const rt = {
    speed: body(0), accel: body(1), agility: body(2), strength: body(3), awareness: skill(L), stamina: r(pos === 'DT' || pos === 'DE' ? 82 : 88),
    throwPower: pos === 'QB' ? r(87 + d, 3) : 40, accShort: pos === 'QB' ? skill(L + 4) : 40, accMid: pos === 'QB' ? skill(L) : 35, accDeep: pos === 'QB' ? skill(L - 5) : 30,
    hands: r(catcher + d, 3.4), routeRun: skill(L), release: skill(L), contested: skill(L - 4), carrying: skill(pos === 'HB' ? 88 : 78), trucking: skill({ HB: 74, TE: 72, FB: 80, QB: 54 }[pos] ?? 60), elusive: skill({ HB: 82, WR: 76, CB: 72, TE: 60, QB: 64 }[pos] ?? 52), stiffArm: skill({ HB: 74, TE: 72 }[pos] ?? 60),
    passBlock: skill('T G C'.includes(pos) ? L : pos === 'HB' || pos === 'TE' ? 62 : 50), runBlock: skill('T G C'.includes(pos) ? L : pos === 'TE' || pos === 'FB' ? 74 : pos === 'WR' ? 56 : 45),
    passRushPower: skill(L), passRushFinesse: skill(L - 4), blockShed: skill(L - 2), tackle: skill(L - (pos === 'CB' ? 8 : 0)), hitPower: skill(L - (pos === 'CB' ? 14 : 4)), manCover: skill(L), zoneCover: skill(L), press: skill(L), pursuit: skill(L), playRec: skill(L), kickPower: pos === 'K' || pos === 'P' ? skill(L + 6) : 30, kickAcc: pos === 'K' || pos === 'P' ? skill(L + 4) : 30,
  };
  for (const k in extra) rt[k] = clamp(rt[k] + extra[k], 30, 99);
  const height = rng.normal(t[4] + b[4], 0.024), mass = rng.normal(t[5] + b[5], 3), name = nameFor(rng, used.names);
  return { pos, kind, num: numberFor(pos, rng, used.nums), ...name, height, mass, rt, look: lookFor(pos, rng), ph: physicalFor(rt, height, mass) };
}

function numberFor(pos, rng, used) {
  const free = []; for (const [a, b] of NUMBERS[pos]) for (let n = a; n <= b; n++) if (!used.has(n)) free.push(n);
  let n = free.length ? rng.pick(free) : -1; if (n < 0) for (n = 2; used.has(n); n++); used.add(n); return n;
}

/** What he wears besides the uniform. Skilled men dress up, linemen tape up. */
function lookFor(pos, rng) {
  const skill = 'WR CB HB FS SS'.includes(pos), line = 'T G C DT DE'.includes(pos), x = rng.next();
  return {
    skin: rng.chance(0.68) ? rng.range(0.52, 1) : rng.range(0.04, 0.46), gloves: pos === 'QB' ? rng.chance(0.12) : pos !== 'K' && pos !== 'P' && rng.chance(line ? 0.8 : 0.94), visor: rng.chance(skill ? 0.34 : pos === 'QB' ? 0.12 : 0.14), towel: rng.chance(pos === 'QB' ? 0.75 : skill ? 0.5 : line ? 0.3 : 0.25),
    sleeves: x < (skill ? 0.34 : 0.16) ? 'long' : x < (line ? 0.55 : 0.5) ? 'elbow' : x < 0.82 ? 'wrist' : false,
  };
}

export function physicalFor(rt, height, mass) {
  const vmax = 5.25 + 0.051 * rt.speed, k = clamp((rt.accel - 40) / 59, 0, 1), g = clamp((rt.agility - 40) / 59, 0, 1);
  return { height, mass, vmax, tau: lerp(1.4, 0.85, Math.pow(k, 0.8)), alat: lerp(5.6, 9.0, g), brake: lerp(5.2, 8.6, g), turn: lerp(6, 11, g), reach: height * 1.33, jump: lerp(0.6, 0.98, (rt.speed - 50) / 49), radius: 0.24 + (mass - 80) * 0.0016, scale: height / 1.88, bulk: clamp((mass * (1.88 / height) ** 3 - 86) / 52, 0, 1) };      // the shape of his body: a back of 97 kilos is short and thick, a passer of 100 tall and slim
}
