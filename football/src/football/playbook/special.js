// The kicking game on paper: who stands where when a kick is called. Same ruler as the rest of the playbook: u = yards to
// the offense's (kicking team's) right of the ball, d = yards downfield of it. Every spot carries the man's job:
// `role` for the brains in ai/special.js, `lane` for the men who cover, `on` for the men who have somebody to block.
const S = (u, d, pos, stance, role, more) => ({ u, d, pos, stance, role, ...more });

/** What the call looks like to the rest of the game: the same few fields an ordinary play has. */
const play = (id, name, tip) => ({ id, name, kind: 'kick', group: 'Kick', formation: 'kick', tip, routes: {}, reads: [] });
export const KICKS = {
  fieldgoal: play('fieldgoal', 'Field goal', 'Snap to kick in a second and a quarter. Any longer and the edge gets there.'),
  pat: play('pat', 'Extra point', 'Thirty-three yards, straight on.'),
  punt: play('punt', 'Punt', 'Height is worth more than length: it lets the gunners get there with the ball.'),
  kickoff: play('kickoff', 'Kickoff', 'Nobody moves until the ball comes down. Land it between the goal line and the 20.'),
  safetykick: play('safetykick', 'Free kick', 'After a safety the ball is kicked from the 20.'),
  onside: play('onside', 'Onside kick', 'It has to travel ten yards. After that it belongs to whoever is lying on it.'),
};
const front = (id, name, tip) => ({ id, name, kind: 'return', group: 'Return', tip, front: '' });
export const RETURNS = {
  fieldgoal: front('fgblock', 'Block', 'Up the middle for the low ball, around the edge for the slow one.'), pat: front('fgblock', 'Block', 'Up the middle for the low ball, around the edge for the slow one.'),
  punt: front('puntreturn', 'Return', 'Hold up the gunners first. The return starts with the men nobody watches.'),
  kickoff: front('kickreturn', 'Return', 'Five yards between the two lines. Pick a seam and hit it at full speed.'),
  safetykick: front('kickreturn', 'Return', 'Set the wall, then run off it.'), onside: front('hands', 'Hands team', 'The first line blocks, the second line catches.'),
};

const HOLD = 7.5;               // yards behind the line
const PUNT = 14;
/** Field goal and extra point: nine men foot to foot, a holder, a kicker. */
function placeKick() {
  const A = {
    C: S(0, -0.35, 'LS', 'center', 'snap'), LG: S(-0.86, -0.55, 'G', 'three', 'wall'), RG: S(0.86, -0.55, 'G', 'three', 'wall'), LT: S(-1.72, -0.7, 'T', 'three', 'wall'), RT: S(1.72, -0.7, 'T', 'three', 'wall'),
    LE: S(-2.58, -0.85, 'T', 'three', 'wall'), RE: S(2.58, -0.85, 'TE', 'three', 'wall'), LW: S(-3.4, -1.5, 'TE', 'two', 'wall'), RW: S(3.4, -1.5, 'TE', 'two', 'wall'),
    H: S(0.5, -HOLD, 'P', 'holder', 'hold'), K: S(-2.2, -HOLD - 2.7, 'K', 'kicker', 'kick'),
  };
  const D = { E1: S(-4.7, 0.9, 'CB', 'two', 'edge', { side: -1 }), E2: S(5.05, 0.9, 'CB', 'two', 'edge', { side: 1 }), B: S(0.5, 26, 'FS', 'safety', 'deep') };
  ['DE', 'DT', 'DT', 'DT', 'DT', 'DE', 'OLB'].forEach((p, i) => { D['R' + (i + 1)] = S([-3.1, -2.1, -1.2, -0.3, 0.6, 1.5, 2.4][i], 0.85, p, 'three', 'push'); }); D.L = S(3.3, 1.3, 'OLB', 'two', 'push');
  // everybody has the man on his outside shoulder; the edge on the kicker's far side is left to run the long way round
  for (const [o, d] of [['LW', 'E1'], ['LE', 'R1'], ['LT', 'R2'], ['LG', 'R3'], ['C', 'R4'], ['RG', 'R5'], ['RT', 'R6'], ['RE', 'R7'], ['RW', 'L']]) A[o].on = d;
  return { A, D, ball: [0, 0], spot: [0, -HOLD] };
}
function punt({ roomL, roomR, deep }) {
  const g = (r) => Math.min(17, r - 3);
  const A = {
    C: S(0, -0.35, 'LS', 'center', 'snap', { lane: 0 }), LG: S(-1.25, -0.8, 'OLB', 'two', 'shield', { lane: -6 }), RG: S(1.25, -0.8, 'OLB', 'two', 'shield', { lane: 6 }), LT: S(-2.6, -1.1, 'TE', 'two', 'shield', { lane: -11 }), RT: S(2.6, -1.1, 'TE', 'two', 'shield', { lane: 11 }),
    LW: S(-3.9, -1.7, 'DE', 'two', 'shield', { lane: -16 }), RW: S(3.9, -1.7, 'MLB', 'two', 'shield', { lane: 16 }), PP: S(1.3, -5.2, 'SS', 'two', 'shield', { lane: 2 }),
    GL: S(-g(roomL), -0.8, 'CB', 'wr', 'gunner', { lane: -13 }), GR: S(g(roomR), -0.8, 'WR', 'wr', 'gunner', { lane: 13 }), P: S(0, -PUNT, 'P', 'punter', 'punt'),
  };
  const D = {
    J1: S(-g(roomL) - 0.7, 1.4, 'CB', 'db', 'jam', { on: 'GL' }), J2: S(-g(roomL) + 0.9, 1.4, 'WR', 'db', 'jam', { on: 'GL' }), J3: S(g(roomR) + 0.7, 1.4, 'CB', 'db', 'jam', { on: 'GR' }),
    R1: S(-4.6, 1, 'OLB', 'two', 'rush', { on: 'LW' }), R2: S(-2.3, 1, 'DE', 'three', 'rush', { on: 'LT' }), R3: S(-0.8, 1, 'MLB', 'three', 'rush', { on: 'LG' }), R4: S(0.8, 1, 'DE', 'three', 'rush', { on: 'RG' }), R5: S(2.3, 1, 'OLB', 'three', 'rush', { on: 'RT' }), R6: S(g(roomR) - 0.9, 1.4, 'SS', 'db', 'jam', { on: 'GR' }),
    U: S(3.2, 6, 'FS', 'two', 'up', { on: 'PP' }), RET: S(0, deep, 'HB', 'safety', 'return'),
  };
  return { A, D, ball: [0, 0], spot: [0, -PUNT] };
}
const COVER = ['CB', 'SS', 'OLB', 'WR', 'MLB', 'DE', 'OLB', 'FS', 'CB', 'WR'], WALL = ['TE', 'OLB', 'MLB', 'DE', 'TE', 'OLB', 'MLB', 'SS', 'FS'];
/** The kickoff since 2024: ten men wait on the receivers' 40, the wall five yards in front of them, and only the ball moves. */
function kickoff() {
  const A = { K: S(-2.4, -7.5, 'K', 'kicker', 'kick') }, D = {}, us = [-23, -18, -13, -8, -3.2, 3.2, 8, 13, 18, 23];
  us.forEach((u, i) => { A['C' + (i + 1)] = S(u, 25, COVER[i], 'lb', 'cover', { lane: u }); });
  [-21, -15.5, -10.5, -5.4, 0, 5.4, 10.5, 15.5, 21].forEach((u, i) => { D['W' + (i + 1)] = S(u, i === 3 || i === 5 ? 33.4 : 30, WALL[i], 'two', 'wall'); });
  D.RET = S(-7, 63, 'HB', 'safety', 'return'); D.RET2 = S(9, 63, 'WR', 'safety', 'return');
  return { A, D, ball: [0, 0], spot: [0, 0] };
}
/** Everybody lines up with the ball: free kicks after a safety, and kicks that are meant to be recovered. */
function oldKickoff(onside) {
  const A = { K: S(-2, -6.5, 'K', 'kicker', 'kick') }, D = {};
  (onside ? [-9, -6, -3.5, 3, 5, 7, 9, 11, 13, 16] : [-23, -18, -13, -8, -3.5, 3.5, 8, 13, 18, 23]).forEach((u, i) => { A['C' + (i + 1)] = S(u, -1.2, COVER[i], 'lb', 'cover', { lane: onside ? u : u * 0.95 }); });
  if (onside) { [-9, -3, 3, 6.5, 10, 14.5].forEach((u, i) => { D['W' + (i + 1)] = S(u, 11, ['WR', 'TE', 'WR', 'CB', 'WR', 'TE'][i], 'two', 'hands'); }); [-4, 5, 12].forEach((u, i) => { D['W' + (i + 7)] = S(u, 16, ['HB', 'WR', 'SS'][i], 'two', 'hands'); }); D.RET2 = S(8, 24, 'WR', 'two', 'hands'); D.RET = S(0, 38, 'HB', 'safety', 'return'); }
  else { [-18, -9, 0, 9, 18].forEach((u, i) => { D['W' + (i + 1)] = S(u, 14, WALL[i], 'two', 'wall'); }); [-13, -4.5, 4.5, 13].forEach((u, i) => { D['W' + (i + 6)] = S(u, 28, WALL[i + 5], 'two', 'wall'); }); D.RET = S(-6, 58, 'HB', 'safety', 'return'); D.RET2 = S(9, 54, 'WR', 'safety', 'return'); }
  return { A, D, ball: [0, 0], spot: [0, 0] };
}

/** Both elevens for a kick. room = yards to each sideline, toGoal = yards from the ball to the goal line. */
export function alignSpecial(kind, { roomL = 26, roomR = 26, toGoal = 65 } = {}) {
  if (kind === 'fieldgoal' || kind === 'pat') return placeKick();
  if (kind === 'punt') return punt({ roomL, roomR, deep: Math.min(45, toGoal - 7) });
  return kind === 'kickoff' ? kickoff() : oldKickoff(kind === 'onside');
}
