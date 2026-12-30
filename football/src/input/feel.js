// What the hands are told. A pad has a heavy motor and a light one: what his own body does is a light tick, what is done to
// him is heavy. Only what happens to the player's own man or his ball is felt: twenty men are hitting each other all the time.
//
//   feelOf(event, sim, me, team) -> [heavy 0..1, light 0..1, ms, times] or null      me = id of the man he controls
import { clamp01 } from '../core/math.js';

const OWN = { // events with `by`: he did it himself
  juke: [0.10, 0.50, 60], spin: [0.12, 0.45, 130], hurdle: [0.10, 0.45, 80], stiffarm: [0.35, 0.45, 70], beat: [0.15, 0.80, 45, 2], breakTackle: [0.45, 0.75, 130], miss: [0, 0.30, 50],
  tackle: [0.70, 0.50, 170], sack: [1, 0.80, 300], swat: [0.10, 0.40, 60], jam: [0.30, 0.35, 70], pumpfake: [0, 0.35, 50], keep: [0.10, 0.55, 80], fielded: [0.35, 0.60, 90], snap: [0, 0.35, 45],
};
const TEAM = { catch: [0.30, 0.60, 90], breakup: [0.35, 0.60, 100], intercept: [0.70, 0.90, 260], recover: [0.60, 0.80, 220], touchdown: [0.80, 1, 480] }; // his team did it
/** What a button does that has no event of its own: the ring jumps to another man, the arm goes back, he dips for the hit. Felt before it is seen to work. */
export const TICK = { look: 1, nextRead: 1, prevRead: 1, switch: 1, chargeStart: 1, chargeTo: 1, tackle: 1, hitstick: 1, dive: 1, strip: 1, swat: 1, pick: 1, catchSecure: 1, catchHigh: 1, catchRun: 1, truck: 1, stiffarm: 1, skill: 1 };

export function feelOf(e, sim, me, team) {
  const by = sim.players[e.by];
  if (e.type === 'hit') { if (e.a !== me && e.b !== me) return null; const k = clamp01(e.impulse / 620); return k < 0.08 ? null : [k, 0.25 + 0.6 * k, 90 + 190 * k]; }
  if (e.type === 'impact') return e.on === me || e.by === me ? [0.6 + 0.4 * e.big, 0.5 + 0.5 * e.big, 160 + 240 * e.big] : null; // a hit that has a name
  if (e.type === 'firstDown') return sim.play.offTeam === team ? [0.12, 0.70, 55, 3] : null; // three quick ones: the chains move
  if (e.type === 'throw') return e.by === me || by?.team === team ? [0.10 + 0.35 * clamp01((e.speed - 14) / 13), 0.45, 80] : null; // the harder the throw the heavier
  if (e.type === 'handoff') return e.to === me || e.by === me ? [0.15, 0.50, 70] : null;
  if (e.type === 'fumble') return by?.team === team ? [0.80, 0.80, 240] : null;
  if (e.type === 'sack' && e.on === me) return [1, 0.80, 320];
  if (e.type === 'touchdown') return e.team === team ? TEAM.touchdown : null;
  return e.by === me && OWN[e.type] || by && by.team === team && TEAM[e.type] || null;
}
