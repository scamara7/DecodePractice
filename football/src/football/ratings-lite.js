// Temporary stand-in until src/football/ratings.js arrives.
import { clamp, lerp } from '../core/math.js';
const T = { // speed, accel, agility, strength, height, mass
  QB: [70, 78, 76, 62, 1.91, 100], HB: [89, 91, 89, 70, 1.79, 97], FB: [78, 82, 74, 78, 1.83, 111], WR: [91, 91, 90, 58, 1.85, 91], TE: [82, 84, 78, 74, 1.95, 114],
  T: [58, 72, 62, 91, 1.97, 143], G: [57, 72, 62, 92, 1.93, 142], C: [58, 74, 64, 89, 1.91, 138], DE: [79, 85, 74, 82, 1.93, 121], DT: [64, 78, 64, 92, 1.9, 140],
  OLB: [84, 87, 82, 76, 1.87, 106], MLB: [83, 86, 80, 78, 1.87, 108], CB: [92, 92, 91, 58, 1.82, 88], FS: [90, 90, 87, 62, 1.84, 91], SS: [89, 89, 85, 67, 1.84, 95], K: [60, 65, 60, 45, 1.83, 88], P: [60, 65, 60, 45, 1.87, 95], LS: [55, 65, 60, 75, 1.88, 111],
};
let n = 0;
export function makePlayer(pos, level, rng) {
  const t = T[pos], d = (level - 80) * 0.35, r = (b, s = 4) => clamp(Math.round(rng.normal(b + d, s)), 30, 99);
  const rt = { speed: r(t[0], 3), accel: r(t[1], 3), agility: r(t[2], 3), strength: r(t[3], 3), awareness: r(level), throwPower: r(86), accShort: r(level + 3), accMid: r(level), accDeep: r(level - 4), hands: r(pos === 'WR' ? 86 : pos === 'TE' ? 81 : pos === 'HB' ? 72 : 55), routeRun: r(level), release: r(level), contested: r(level - 4), carrying: r(85), trucking: r(74), elusive: r(80), passBlock: r(level), runBlock: r(level), passRushPower: r(level), passRushFinesse: r(level - 4), blockShed: r(level - 2), tackle: r(level), hitPower: r(level - 4), manCover: r(level), zoneCover: r(level), press: r(level), pursuit: r(level), playRec: r(level), stamina: r(88) };
  const height = rng.normal(t[4], 0.03), mass = rng.normal(t[5], 4);
  return { pos, num: rng.int(1, 99), first: 'A', last: 'Player' + (n++), height, mass, rt, look: { skin: rng.next() }, ph: physicalFor(rt, height, mass) };
}
export function physicalFor(rt, height, mass) {
  const vmax = 5.25 + 0.051 * rt.speed, k = (rt.accel - 40) / 59;
  return { height, mass, vmax, tau: lerp(1.4, 0.85, Math.pow(clamp(k, 0, 1), 0.8)), alat: lerp(5.6, 9.0, clamp((rt.agility - 40) / 59, 0, 1)), brake: lerp(5.2, 8.6, clamp((rt.agility - 40) / 59, 0, 1)), turn: lerp(6, 11, clamp((rt.agility - 40) / 59, 0, 1)), reach: height * 1.33, jump: lerp(0.6, 0.98, (rt.speed - 50) / 49), radius: 0.24 + (mass - 80) * 0.0016, scale: height / 1.88, bulk: clamp((mass - 85) / 60, 0, 1) };
}
