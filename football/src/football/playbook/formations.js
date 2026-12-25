// Where eleven men stand, in yards in play space (u right, d downfield). Written strong right; a flipped call mirrors it.
import { ROUTES } from './routes.js';

const LINE = { LT: [-3.3, -1.15], LG: [-1.65, -0.95], C: [0, -0.55], RG: [1.65, -0.95], RT: [3.3, -1.15] };

/** `pos` says who has to stand there when it is not the usual man. Seven are always on the line, the ends can catch. */
export const FORMATIONS = {
  gunDoubles: { name: 'Gun Doubles', personnel: '11', gun: true,
    spots: { QB: [0, -5], RB: [-1.9, -5.3], X: [-17, -0.6], H: [-9, -1.6], Y: [4.9, -0.9], Z: [16, -1.6] } },
  gunTrips: { name: 'Gun Trips', personnel: '11', gun: true,
    spots: { QB: [0, -5], RB: [-1.9, -5.3], X: [-16, -0.6], Y: [4.9, -0.9], H: [9.5, -1.6], Z: [17, -1.6] } },
  gunBunch: { name: 'Gun Bunch', personnel: '11', gun: true,
    spots: { QB: [0, -5], RB: [-1.9, -5.3], X: [-15, -0.6], Y: [8.4, -0.7], H: [6.9, -1.9], Z: [10, -1.9] } },
  gunSpread: { name: 'Gun Spread', personnel: '10', gun: true,
    spots: { QB: [0, -5], RB: [-1.9, -5.3], X: [-17, -0.6], H: [-8.6, -1.6], Y: [8.6, -1.6], Z: [17, -0.6] }, pos: { Y: 'WR' } },
  gunOpen: { name: 'Gun Trips Open', personnel: '10', gun: true,
    spots: { QB: [0, -5], RB: [-1.9, -5.3], X: [-16, -0.6], Y: [6.9, -1.6], H: [11.8, -1.6], Z: [17.6, -0.6] }, pos: { Y: 'WR' } },
  gunEmpty: { name: 'Gun Empty', personnel: '11', gun: true,
    spots: { QB: [0, -5], RB: [-10, -1.6], X: [-18, -0.6], Y: [5, -0.9], H: [10, -1.6], Z: [18, -1.6] } },
  pistol: { name: 'Pistol Slot', personnel: '11', gun: true,
    spots: { QB: [0, -4.2], RB: [0, -7.2], X: [-15, -0.6], H: [-7.8, -1.6], Y: [4.9, -0.9], Z: [14, -1.6] } },
  singleback: { name: 'Singleback Ace', personnel: '11', gun: false,
    spots: { QB: [0, -1.25], RB: [0, -7.2], X: [-15, -0.6], H: [-8, -1.6], Y: [4.9, -0.9], Z: [14, -1.6] } },
  aceTight: { name: 'Ace Two Tight', personnel: '12', gun: false,
    spots: { QB: [0, -1.25], RB: [0, -7.2], X: [-14, -0.6], H: [-4.95, -1.5], Y: [4.95, -0.9], Z: [13, -1.6] }, pos: { H: 'TE' } },
  iForm: { name: 'I Form', personnel: '21', gun: false,
    spots: { QB: [0, -1.25], RB: [0, -7.4], H: [0, -4.5], X: [-14, -0.6], Y: [4.9, -0.9], Z: [13, -1.6] }, pos: { H: 'FB' } },
  goalLine: { name: 'Goal Line', personnel: '23', gun: false,
    spots: { QB: [0, -1.25], RB: [0, -6.6], H: [0, -4.2], X: [6.6, -1.5], Y: [4.95, -0.9], Z: [-4.95, -0.9] }, pos: { H: 'FB', X: 'TE', Z: 'TE' } },
};
const DEFAULT_POS = { QB: 'QB', RB: 'HB', X: 'WR', Z: 'WR', H: 'WR', Y: 'TE', LT: 'T', LG: 'G', C: 'C', RG: 'G', RT: 'T' };
const MIRROR = { LT: 'RT', RT: 'LT', LG: 'RG', RG: 'LG' };

/**
 * Where all eleven stand for a play. roomL and roomR = yards from the ball to the offense's left and right sidelines, so
 * wide receivers never line up out of bounds.
 */
export function alignOffense(play, { flip = false, roomL = 26, roomR = 26 } = {}) {
  const f = FORMATIONS[play.formation], out = {};
  const put = (slot, u, d, pos) => { if (flip) u = -u; out[slot] = { u: Math.max(-roomL + 3, Math.min(roomR - 3, u)), d, pos, stance: stanceFor(slot, pos, f) }; };
  for (const s in LINE) put(flip ? MIRROR[s] || s : s, LINE[s][0], LINE[s][1], DEFAULT_POS[s]);
  for (const s in f.spots) put(s, f.spots[s][0], f.spots[s][1], (f.pos && f.pos[s]) || DEFAULT_POS[s]);
  return out;
}
function stanceFor(slot, pos, f) {
  if (slot === 'C') return 'center';
  if (slot === 'QB') return f.gun ? 'qbGun' : 'qbUnder';
  if (slot === 'RB') return Math.abs(f.spots.RB[0]) > 6 ? 'wr' : 'back';
  if (slot === 'LT' || slot === 'RT') return f.gun ? 'two' : 'three';
  if (slot === 'LG' || slot === 'RG') return 'three';
  return pos === 'TE' ? 'te' : pos === 'FB' ? 'back' : 'wr';
}

/**
 * A route as a play writes it: 'dig', or with an arrow when the man goes to one side wherever he lines up: 'flat>' to the
 * strong side, 'flat<' to the weak one. Returns { name, side }; side = +1 when his sideline is on the right.
 */
export function routeSpec(spec, u, flip = false) {
  const last = spec[spec.length - 1], arrow = last === '>' ? 1 : last === '<' ? -1 : 0, f = flip ? -1 : 1;
  return arrow ? { name: spec.slice(0, -1), side: arrow * f } : { name: spec, side: Math.sign(u || f) };
}
/** Absolute way-points (yards, play space) of a route for a man lined up at (u, d). */
export function routePoints(name, u, d, side) { const R = ROUTES[name], from = R.line ? 0 : d; return R.legs.map(([inside, depth, how]) => ({ u: u - side * inside, d: from + depth, how })); }
