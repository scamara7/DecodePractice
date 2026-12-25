// Offense: formations, passing concepts, runs. Everything in yards in play space (u right, d downfield).
import { ROUTES } from './routes.js';

const LINE = { LT: [-3.3, -1.15], LG: [-1.65, -0.95], C: [0, -0.55], RG: [1.65, -0.95], RT: [3.3, -1.15] };

/** Formations are written strong right; `flip` mirrors them. `pos` is who has to stand there. */
export const FORMATIONS = {
  gunDoubles: { name: 'Gun Doubles', personnel: '11', gun: true,
    spots: { QB: [0, -5], RB: [-1.9, -5.3], X: [-17, -0.6], H: [-9, -1.6], Y: [4.9, -0.9], Z: [16, -1.6] } },
  gunTrips: { name: 'Gun Trips', personnel: '11', gun: true,
    spots: { QB: [0, -5], RB: [-1.9, -5.3], X: [-16, -0.6], Y: [4.9, -0.9], H: [9.5, -1.6], Z: [17, -1.6] } },
  gunBunch: { name: 'Gun Bunch', personnel: '11', gun: true,
    spots: { QB: [0, -5], RB: [-1.9, -5.3], X: [-15, -0.6], Y: [8.4, -0.7], H: [6.9, -1.9], Z: [10, -1.9] } },
  gunEmpty: { name: 'Gun Empty', personnel: '11', gun: true,
    spots: { QB: [0, -5], RB: [-10, -1.6], X: [-18, -0.6], Y: [5, -0.9], H: [10, -1.6], Z: [18, -1.6] } },
  singleback: { name: 'Singleback Ace', personnel: '11', gun: false,
    spots: { QB: [0, -1.25], RB: [0, -7.2], X: [-15, -0.6], H: [-8, -1.6], Y: [4.9, -0.9], Z: [14, -1.6] } },
  iForm: { name: 'I Form', personnel: '21', gun: false,
    spots: { QB: [0, -1.25], RB: [0, -7.4], H: [0, -4.5], X: [-14, -0.6], Y: [4.9, -0.9], Z: [13, -1.6] }, pos: { H: 'FB' } },
};
const DEFAULT_POS = { QB: 'QB', RB: 'HB', X: 'WR', Z: 'WR', H: 'WR', Y: 'TE', LT: 'T', LG: 'G', C: 'C', RG: 'G', RT: 'T' };

const P = (id, name, group, formation, routes, reads, extra) => ({ id, name, group, kind: 'pass', formation, routes, reads, drop: 'five', ...extra });
const R = (id, name, group, formation, scheme, hole, extra) => ({ id, name, group, kind: 'run', formation, scheme, hole, routes: {}, reads: [], ...extra });

export const OFFENSE = [
  P('stick', 'Stick', 'Quick', 'gunTrips', { X: 'slant', Y: 'stick', H: 'speedOut', Z: 'go', RB: 'flat' }, ['Y', 'H', 'X', 'RB', 'Z'],
    { drop: 'three', tip: 'Read the flat defender: if he widens with the out, the stick is open inside him.' }),
  P('slantflat', 'Slant Flat', 'Quick', 'gunDoubles', { X: 'slant', H: 'arrow', Y: 'arrow', Z: 'slant', RB: 'check' }, ['X', 'H', 'Z', 'Y', 'RB'],
    { drop: 'three', tip: 'The curl-flat defender cannot cover both. Throw the slant behind him when he jumps the flat.' }),
  P('spacing', 'Spot', 'Quick', 'gunBunch', { X: 'dig', Y: 'corner', H: 'arrow', Z: 'spot', RB: 'swing' }, ['Z', 'H', 'Y', 'X', 'RB'],
    { drop: 'three', tip: 'Three levels on one side: corner, spot, flat. One defender is always wrong.' }),
  P('mesh', 'Mesh', 'Man beaters', 'gunDoubles', { X: 'drag', H: 'corner', Y: 'mesh', Z: 'dig', RB: 'wheel' }, ['H', 'X', 'Y', 'Z', 'RB'],
    { tip: 'Crossers rub man coverage. Against zone they settle in the windows.' }),
  P('smash', 'Smash', 'Zone beaters', 'gunDoubles', { X: 'hitch', H: 'corner', Y: 'corner', Z: 'hitch', RB: 'check' }, ['H', 'X', 'Y', 'Z', 'RB'],
    { tip: 'High-low the corner. If he sinks under the corner route, take the hitch.' }),
  P('flood', 'Sail', 'Zone beaters', 'gunTrips', { X: 'post', Y: 'arrow', H: 'sail', Z: 'go', RB: 'check' }, ['H', 'Y', 'Z', 'X', 'RB'],
    { tip: 'Three receivers in one deep third. The go clears it, the sail lands behind the flat defender.' }),
  P('dagger', 'Dagger', 'Shots', 'gunDoubles', { X: 'dig', H: 'seam', Y: 'drag', Z: 'comeback', RB: 'check' }, ['X', 'Y', 'H', 'Z', 'RB'],
    { drop: 'seven', tip: 'The seam pulls the safety, the dig comes in behind the linebackers.' }),
  P('verts', 'Four Verticals', 'Shots', 'gunDoubles', { X: 'go', H: 'seam', Y: 'seam', Z: 'go', RB: 'check' }, ['H', 'Y', 'X', 'Z', 'RB'],
    { drop: 'seven', tip: 'Hold the deep safety with your eyes, then throw the seam away from him.' }),
  P('curlflat', 'Curl Flat', 'Zone beaters', 'singleback', { X: 'curl', H: 'arrow', Y: 'arrow', Z: 'curl', RB: 'check' }, ['X', 'H', 'Z', 'Y', 'RB'],
    { drop: 'five', tip: 'Throw opposite the curl-flat defender, on time, as the receiver turns.' }),
  P('drive', 'Drive', 'Man beaters', 'gunTrips', { X: 'post', Y: 'basic', H: 'drag', Z: 'curl', RB: 'flat' }, ['H', 'Y', 'Z', 'X', 'RB'],
    { tip: 'Shallow then basic: the linebacker who chases the drag opens the dig.' }),
  R('izr', 'Inside Zone', 'Runs', 'gunDoubles', 'insideZone', 1.0, { tip: 'Press the A gap, then bend it back if the front flows over.' }),
  R('ozr', 'Outside Zone', 'Runs', 'singleback', 'outsideZone', 5.2, { tip: 'Aim at the tight end, one cut, get north.' }),
  R('duo', 'Duo', 'Runs', 'iForm', 'duo', 1.7, { tip: 'Double teams inside. Make the middle linebacker commit first.' }),
  R('powero', 'Power', 'Runs', 'iForm', 'power', 3.0, { tip: 'Down blocks, kick out, and the guard pulls through. Follow him.' }),
  R('draw', 'Draw', 'Runs', 'gunTrips', 'draw', 0.8, { tip: 'Show pass, let the rush run past you.' }),
];
export const OFF = Object.fromEntries(OFFENSE.map((p) => [p.id, p]));

/**
 * Where all eleven stand for a play. side = 'L' mirrors the call. room = yards from the ball to the
 * offense's left and right sidelines, so wide receivers never line up out of bounds.
 */
export function alignOffense(play, { flip = false, roomL = 26, roomR = 26 } = {}) {
  const f = FORMATIONS[play.formation], out = {};
  const put = (slot, u, d, pos) => {
    if (flip) u = -u;
    u = Math.max(-roomL + 3, Math.min(roomR - 3, u));
    out[slot] = { u, d, pos, stance: stanceFor(slot, f) };
  };
  for (const s in LINE) put(flip ? MIRROR[s] || s : s, LINE[s][0], LINE[s][1], DEFAULT_POS[s]);
  for (const s in f.spots) put(s, f.spots[s][0], f.spots[s][1], (f.pos && f.pos[s]) || DEFAULT_POS[s]);
  return out;
}
const MIRROR = { LT: 'RT', RT: 'LT', LG: 'RG', RG: 'LG' };
function stanceFor(slot, f) {
  if (slot === 'C') return 'center';
  if (slot === 'QB') return f.gun ? 'qbGun' : 'qbUnder';
  if (slot === 'RB') return 'back';
  if (slot === 'LT' || slot === 'RT') return f.gun ? 'two' : 'three';
  if (slot === 'LG' || slot === 'RG') return 'three';
  if (slot === 'Y') return 'te';
  return f.pos && f.pos[slot] === 'FB' ? 'back' : 'wr';
}

/** Absolute way-points (yards, play space) of a route for a man lined up at (u, d). */
export function routePoints(name, u, d, side) {
  const r = ROUTES[name];
  return r.legs.map(([inside, depth, how]) => ({ u: u - side * inside, d: d + depth, how }));
}
