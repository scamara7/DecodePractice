// A small, real playbook in exactly the shape the play art reads. It documents the fields, feeds the test
// page and the unit tests, and is what practice mode shows until the game hands the interface its own book.
//
// Everything is in yards in play space: u to the offense's right of the ball, d downfield of the line of
// scrimmage (negative = backfield). Plays are written for the right; flip mirrors u.
//
// Play (offense)
//   id, name, formation, personnel ('11'), group, type: 'pass' | 'run' | 'pa' | 'screen' | 'kick'
//   note      five words or fewer: what it is for            why   one plain sentence, used as the reason
//   players   { SLOT: { u, d, job, path, end, read, bend, motion, option } }
//     u, d    where he lines up
//     job     'route' | 'run' (has the ball) | 'block' | 'lead' | 'fake' | 'qb'
//     path    [[u, d], ...] the points he goes through after the start
//     end     'arrow' (default) | 'sit' (settles there) | 'block' (T bar) | 'none'
//     read    1..5, his place in the progression. 1 is drawn in the team's colour
//     bend    true draws the path as one smooth curve (swings, wheels, mesh points)
//     motion  [[u, d], ...] points before the snap, ending at the start. Dashed
//     option  [[u, d], ...] the second branch of an option route. Thin
//
// Call (defense)
//   id, name, front, shell, group, note, why
//   players   { SLOT: { u, d, job, path, man, zone } }
//     job     'rush' | 'man' | 'zone' | 'spy'
//     path    rush lane, or the drop to the landmark
//     man     the offensive slot he takes
//     zone    { u0, u1, d0, d1, kind: 'deep' | 'under' | 'flat', label }
//
// Slots are the ones in docs/ARCHITECTURE.md.

const line = (jobs = {}) => {
  const at = { LT: [-2.9, -0.9], LG: [-1.45, -0.6], C: [0, -0.35], RG: [1.45, -0.6], RT: [2.9, -0.9] };
  const out = {};
  for (const [slot, [u, d]] of Object.entries(at)) out[slot] = { u, d, job: 'block', path: [[u * 1.12, d - 1.1]], end: 'block', ...(jobs[slot] || {}) };
  return out;
};
/** Zone steps for a run to the right: everybody covers the same angle. */
const zoneRight = () => Object.fromEntries(['LT', 'LG', 'C', 'RG', 'RT'].map((s, i) => {
  const u = -2.9 + i * 1.45, d = [-0.9, -0.6, -0.35, -0.6, -0.9][i];
  return [s, { path: [[u + 1.5, d + 2.1]] }];
}));

export const PLAYS = [
  {
    id: 'dagger', name: 'Dagger', formation: 'Gun trips right', personnel: '11', group: 'Dropback', type: 'pass',
    note: 'Beats two safeties high', why: 'They have sat in two-high on five of six early downs. The seam lifts the safety and the dig comes open behind him.',
    players: {
      ...line(),
      QB: { u: 0, d: -5, job: 'qb' },
      RB: { u: -1.9, d: -5.2, job: 'route', path: [[-3.6, -1.6], [-4.4, 3.4]], end: 'sit', read: 4 },
      X: { u: -16.5, d: -0.4, job: 'route', path: [[-16.5, 13], [-13.8, 11.4]], end: 'sit' },
      Y: { u: 5.4, d: -0.6, job: 'route', path: [[4.6, 2.4], [-7.5, 5]], read: 2 },
      H: { u: 9.4, d: -1.2, job: 'route', path: [[9.2, 22]], read: 3 },
      Z: { u: 15.6, d: -0.8, job: 'route', path: [[15.6, 14.5], [2.4, 14.5]], read: 1 },
    },
  },
  {
    id: 'mesh', name: 'Mesh', formation: 'Gun doubles', personnel: '11', group: 'Dropback', type: 'pass',
    note: 'Beats man coverage', why: 'Orlando plays man on third and short. Two crossers run their defenders into each other.',
    players: {
      ...line(),
      QB: { u: 0, d: -5, job: 'qb' },
      RB: { u: 1.9, d: -5, job: 'route', path: [[6, -3.4], [10.6, -0.6], [12.6, 6], [13, 15]], bend: true, read: 3 },
      X: { u: -12.5, d: -0.4, job: 'route', path: [[-9.6, 4.4], [9.4, 5]], read: 1 },
      H: { u: -7.4, d: -1.2, job: 'route', path: [[-7.4, 12.5], [-1, 10.6]], end: 'sit', read: 4 },
      Y: { u: 5, d: -0.7, job: 'route', path: [[2.6, 5.4], [-10.4, 6.4]], read: 2 },
      Z: { u: 16, d: -0.8, job: 'route', path: [[16, 11], [20, 20]] },
    },
  },
  {
    id: 'fourvert', name: 'Four verticals', formation: 'Gun spread', personnel: '10', group: 'Shot', type: 'pass',
    note: 'Beats one safety high', why: 'One safety cannot cover two seams. Look him off, then throw the other one.',
    players: {
      ...line(),
      QB: { u: 0, d: -5, job: 'qb' },
      RB: { u: -1.9, d: -5, job: 'route', path: [[-2.6, -0.6], [-1.2, 5]], end: 'sit', read: 4 },
      X: { u: -18, d: -0.4, job: 'route', path: [[-18.4, 23]], read: 3 },
      H: { u: -8, d: -1.2, job: 'route', path: [[-6.6, 23]], read: 2 },
      Y: { u: 8, d: -1.2, job: 'route', path: [[6.6, 23]], read: 1 },
      Z: { u: 18, d: -0.4, job: 'route', path: [[18.4, 23]] },
    },
  },
  {
    id: 'smash', name: 'Smash', formation: 'Gun doubles', personnel: '11', group: 'Quick', type: 'pass',
    note: 'Beats cover two corners', why: 'The corner has to choose: the hitch in front of him or the corner route behind him.',
    players: {
      ...line(),
      QB: { u: 0, d: -5, job: 'qb' },
      RB: { u: 1.9, d: -5, job: 'route', path: [[3.4, -1.4], [3.8, 3.6]], end: 'sit', read: 4 },
      X: { u: -16.5, d: -0.4, job: 'route', path: [[-16.5, 6.4], [-15.2, 5]], end: 'sit' },
      H: { u: -8.4, d: -1.2, job: 'route', path: [[-8.4, 10.5], [-16, 19]], read: 3 },
      Y: { u: 7.6, d: -1.2, job: 'route', path: [[7.6, 11], [16, 20]], read: 1 },
      Z: { u: 16, d: -0.4, job: 'route', path: [[16, 6.4], [14.7, 5]], end: 'sit', read: 2 },
    },
  },
  {
    id: 'stick', name: 'Stick', formation: 'Gun trips right', personnel: '11', group: 'Quick', type: 'pass',
    note: 'Five yards, on time', why: 'Their linebackers are dropping to twelve yards. Take the five they are giving you.',
    players: {
      ...line(),
      QB: { u: 0, d: -5, job: 'qb' },
      RB: { u: -1.9, d: -5, job: 'route', path: [[-6, -3.6], [-11, -1.4]], bend: true, read: 4 },
      X: { u: -16.5, d: -0.4, job: 'route', path: [[-16.5, 2.4], [-9.6, 7]], read: 3 },
      Y: { u: 5.4, d: -0.6, job: 'route', path: [[5.4, 5.6], [7.6, 5]], end: 'sit', read: 1 },
      H: { u: 9.4, d: -1.2, job: 'route', path: [[13, 1.2], [19, 2]], read: 2 },
      Z: { u: 16, d: -0.4, job: 'route', path: [[16.6, 21]] },
    },
  },
  {
    id: 'boot', name: 'Boot flood', formation: 'Ace, tight right', personnel: '12', group: 'Play action', type: 'pa',
    note: 'Beats a crowded box', why: 'The linebackers have been stepping up on every run. Fake it, roll away and read high to low.',
    players: {
      LT: { u: -2.9, d: -0.9, job: 'block', path: [[-4.2, 0.8]], end: 'block' }, LG: { u: -1.45, d: -0.6, job: 'block', path: [[-2.8, 1]], end: 'block' },
      C: { u: 0, d: -0.35, job: 'block', path: [[-1.3, 1.2]], end: 'block' }, RG: { u: 1.45, d: -0.6, job: 'block', path: [[0.2, 1]], end: 'block' },
      RT: { u: 2.9, d: -0.9, job: 'block', path: [[1.6, 0.8]], end: 'block' },
      QB: { u: 0, d: -1.3, job: 'qb', path: [[-1.6, -5], [4, -6.6], [10.4, -5.4]], bend: true },
      RB: { u: 0, d: -7, job: 'fake', path: [[-2, -3.6], [-5, 0]] },
      TE2: { u: -4.4, d: -0.9, job: 'route', path: [[-3, 1.6], [13.4, 9.4]], read: 2 },
      Y: { u: 4.4, d: -0.9, job: 'route', path: [[5.4, -0.2], [15, 2.2]], read: 3 },
      X: { u: -15.5, d: -0.4, job: 'route', path: [[-15, 12], [4, 20.4]], read: 4 },
      Z: { u: 13.6, d: -0.8, job: 'route', path: [[13.6, 14.4], [18.6, 11.6]], end: 'sit', read: 1 },
    },
  },
  {
    id: 'widezone', name: 'Wide zone', formation: 'Ace, slot right', personnel: '11', group: 'Run', type: 'run',
    note: 'One cut, then go', why: 'Four yards a carry to the right today, and their end keeps losing the edge.',
    players: {
      ...line(zoneRight()),
      QB: { u: 0, d: -1.3, job: 'qb', path: [[2, -4.4]], end: 'none' },
      RB: { u: 0, d: -7.2, job: 'run', path: [[5.2, -2.6], [7.2, 1], [8, 9]], option: [[5.2, -2.6], [4, 1.4], [3.4, 6]] },
      Y: { u: 4.4, d: -0.9, job: 'block', path: [[6, 1.4]], end: 'block' },
      X: { u: -14, d: -0.4, job: 'block', path: [[-12.6, 4]], end: 'block' },
      H: { u: 8.4, d: -1.2, job: 'block', path: [[9.6, 3]], end: 'block' },
      Z: { u: 14.6, d: -0.4, job: 'block', path: [[14.8, 4.4]], end: 'block' },
    },
  },
  {
    id: 'counter', name: 'Counter', formation: 'Pistol, wing right', personnel: '12', group: 'Run', type: 'run',
    note: 'Two pullers, one gap', why: 'Their linebackers chase the first step. Show them right and hit it left behind two pullers.',
    players: {
      LT: { u: -2.9, d: -0.9, job: 'block', path: [[-1.9, 1.6]], end: 'block' }, LG: { u: -1.45, d: -0.6, job: 'block', path: [[-0.6, 1.8]], end: 'block' },
      C: { u: 0, d: -0.35, job: 'block', path: [[1.2, 1.2]], end: 'block' },
      RG: { u: 1.45, d: -0.6, job: 'lead', path: [[0.8, -2.2], [-4.6, -2.2], [-5.6, 0.6]], end: 'block', bend: true },
      RT: { u: 2.9, d: -0.9, job: 'lead', path: [[2.2, -3.1], [-2.6, -3.1], [-4.1, 2.8]], end: 'block', bend: true },
      QB: { u: 0, d: -4, job: 'qb' },
      RB: { u: 0, d: -7.2, job: 'run', path: [[1.6, -5.8], [-3.2, -2], [-4.4, 1], [-5, 9]] },
      Y: { u: 4.4, d: -0.9, job: 'block', path: [[2.8, 0.8]], end: 'block' }, TE2: { u: -4.4, d: -0.9, job: 'block', path: [[-3.8, 1.9]], end: 'block' },
      X: { u: -14, d: -0.4, job: 'block', path: [[-13, 4]], end: 'block' }, Z: { u: 14, d: -0.4, job: 'block', path: [[12, 4]], end: 'block' },
    },
  },
  {
    id: 'duo', name: 'Duo', formation: 'Under, tight wings', personnel: '13', group: 'Run', type: 'run',
    note: 'Short yardage, downhill', why: 'You need one yard. Two double teams move the line of scrimmage by themselves.',
    players: {
      LT: { u: -2.9, d: -0.9, job: 'block', path: [[-2.6, 1.7]], end: 'block' }, LG: { u: -1.45, d: -0.6, job: 'block', path: [[-1.2, 1.7]], end: 'block' },
      C: { u: 0, d: -0.35, job: 'block', path: [[0.5, 1.7]], end: 'block' }, RG: { u: 1.45, d: -0.6, job: 'block', path: [[1.6, 1.7]], end: 'block' },
      RT: { u: 2.9, d: -0.9, job: 'block', path: [[2.9, 1.7]], end: 'block' },
      QB: { u: 0, d: -1.3, job: 'qb', path: [[0.8, -4]], end: 'none' },
      RB: { u: 0, d: -7, job: 'run', path: [[0.9, -2.4], [1, 3], [2.6, 8]] },
      Y: { u: 4.4, d: -0.9, job: 'block', path: [[4.2, 1.5]], end: 'block' }, TE2: { u: -4.4, d: -0.9, job: 'block', path: [[-4.2, 1.5]], end: 'block' },
      H: { u: 5.9, d: -1.8, job: 'block', path: [[6.2, 1]], end: 'block' }, X: { u: -13, d: -0.4, job: 'block', path: [[-12, 3]], end: 'block' },
    },
  },
  {
    id: 'rbscreen', name: 'Back screen', formation: 'Gun doubles', personnel: '11', group: 'Screen', type: 'screen',
    note: 'Beats the blitz', why: 'They have brought five or more on the last three passing downs. Let them come, then throw over them.',
    players: {
      LT: { u: -2.9, d: -0.9, job: 'block', path: [[-3.4, -2.6]], end: 'block' },
      LG: { u: -1.45, d: -0.6, job: 'lead', path: [[-1.8, -2], [-6, -1], [-8, 5]], end: 'block' },
      C: { u: 0, d: -0.35, job: 'lead', path: [[-0.6, -2], [-4.4, -1], [-4.6, 5.4]], end: 'block' },
      RG: { u: 1.45, d: -0.6, job: 'block', path: [[1.5, -2.2]], end: 'block' }, RT: { u: 2.9, d: -0.9, job: 'block', path: [[3.3, -2.4]], end: 'block' },
      QB: { u: 0, d: -5, job: 'qb', path: [[0.8, -8]], end: 'none' },
      RB: { u: -1.9, d: -5, job: 'route', path: [[-2.8, -3], [-6.6, -3.2]], end: 'sit', read: 1 },
      X: { u: -15, d: -0.4, job: 'route', path: [[-15, 14]] }, H: { u: -8, d: -1.2, job: 'route', path: [[-8, 6], [2, 13]] },
      Y: { u: 6, d: -0.8, job: 'route', path: [[6, 12]] }, Z: { u: 15.6, d: -0.4, job: 'route', path: [[15.6, 16]] },
    },
  },
  {
    id: 'punt', name: 'Punt', formation: 'Spread punt', personnel: 'ST', group: 'Kick', type: 'kick',
    note: 'Give it away, far away', why: 'Fourth and nine from your own thirty. The odds say kick it.',
    players: {
      ...line({ LT: { path: [[-4, 14]], end: 'arrow' }, LG: { path: [[-2, 14]], end: 'arrow' }, C: { path: [[0, 14]], end: 'arrow' }, RG: { path: [[2, 14]], end: 'arrow' }, RT: { path: [[4, 14]], end: 'arrow' } }),
      QB: { u: 0, d: -7.6, job: 'qb' }, X: { u: -15, d: -0.4, job: 'route', path: [[-11, 20]] }, Z: { u: 15, d: -0.4, job: 'route', path: [[11, 20]] },
      Y: { u: 4.4, d: -1, job: 'route', path: [[6, 14]] }, TE2: { u: -4.4, d: -1, job: 'route', path: [[-6, 14]] }, RB: { u: -1.4, d: -5, job: 'block', path: [[-1.4, -3.6]], end: 'block' },
    },
  },
  {
    id: 'fieldgoal', name: 'Field goal', formation: 'Tight wings', personnel: 'ST', group: 'Kick', type: 'kick',
    note: 'Three points', why: 'Forty-three yards with no wind is a kick he makes four times in five.',
    players: {
      ...line({ LT: { path: [[-3, 0.6]] }, LG: { path: [[-1.5, 0.8]] }, C: { path: [[0, 1]] }, RG: { path: [[1.5, 0.8]] }, RT: { path: [[3, 0.6]] } }),
      QB: { u: 0, d: -7, job: 'qb' }, RB: { u: -1.9, d: -8.6, job: 'run', path: [[-0.4, -7.2], [0, 22]] },
      Y: { u: 4.4, d: -0.9, job: 'block', path: [[4.6, 0.6]], end: 'block' }, TE2: { u: -4.4, d: -0.9, job: 'block', path: [[-4.6, 0.6]], end: 'block' },
      X: { u: -5.8, d: -1.8, job: 'block', path: [[-6.2, -0.4]], end: 'block' }, Z: { u: 5.8, d: -1.8, job: 'block', path: [[6.2, -0.4]], end: 'block' },
    },
  },
];

const four = (o = {}) => ({
  DE1: { u: -4.2, d: 0.9, job: 'rush', path: [[-3.8, -2.2], [-1.4, -4.6]], ...(o.DE1 || {}) },
  DT1: { u: -1.5, d: 0.9, job: 'rush', path: [[-1.1, -3]], ...(o.DT1 || {}) },
  DT2: { u: 1.5, d: 0.9, job: 'rush', path: [[1.1, -3]], ...(o.DT2 || {}) },
  DE2: { u: 4.2, d: 0.9, job: 'rush', path: [[3.8, -2.2], [1.4, -4.6]], ...(o.DE2 || {}) },
});

export const CALLS = [
  {
    id: 'quarters', name: 'Quarters match', front: 'Nickel 4-2-5', shell: 'Two high', group: 'Two high', note: 'Nothing over the top',
    why: 'They need twelve yards. Keep four defenders deep and make them drive.',
    players: {
      ...four(),
      MLB: { u: -2, d: 5, job: 'zone', path: [[-3, 6.6]], zone: { u0: -8, u1: 0, d0: 2.4, d1: 9, kind: 'under', label: 'Hook' } },
      WLB: { u: 3, d: 5, job: 'zone', path: [[4, 6.6]], zone: { u0: 0.4, u1: 8.4, d0: 2.4, d1: 9, kind: 'under', label: 'Hook' } },
      NB: { u: 9.6, d: 5, job: 'zone', path: [[13.6, 6]], zone: { u0: 9, u1: 20, d0: 2.4, d1: 9, kind: 'flat', label: 'Flat' } },
      CB1: { u: -16.4, d: 7, job: 'zone', path: [[-16, 14]], zone: { u0: -21.5, u1: -10.8, d0: 11, d1: 23, kind: 'deep', label: 'Quarter' } },
      SS: { u: -6, d: 11, job: 'zone', path: [[-5.4, 14]], zone: { u0: -10.4, u1: -0.3, d0: 11, d1: 23, kind: 'deep', label: 'Quarter' } },
      FS: { u: 6, d: 11.4, job: 'zone', path: [[5.4, 14]], zone: { u0: 0.3, u1: 10.4, d0: 11, d1: 23, kind: 'deep', label: 'Quarter' } },
      CB2: { u: 16.4, d: 7, job: 'zone', path: [[16, 14]], zone: { u0: 10.8, u1: 21.5, d0: 11, d1: 23, kind: 'deep', label: 'Quarter' } },
    },
  },
  {
    id: 'cover3', name: 'Cover 3 sky', front: 'Nickel 4-2-5', shell: 'One high', group: 'One high', note: 'Eighth man in the box',
    why: 'They have run on seven of nine first downs. This drops a safety into the box without leaving the deep middle open.',
    players: {
      ...four(),
      SS: { u: 7, d: 7, job: 'zone', path: [[11.6, 5]], zone: { u0: 8.6, u1: 20.5, d0: 2.4, d1: 9, kind: 'flat', label: 'Curl to flat' } },
      WLB: { u: 2.4, d: 5, job: 'zone', path: [[4.2, 7]], zone: { u0: 0.4, u1: 8, d0: 2.4, d1: 9, kind: 'under', label: 'Hook' } },
      MLB: { u: -2.4, d: 5, job: 'zone', path: [[-4.2, 7]], zone: { u0: -8, u1: -0.4, d0: 2.4, d1: 9, kind: 'under', label: 'Hook' } },
      NB: { u: -9, d: 5, job: 'zone', path: [[-13, 5.4]], zone: { u0: -20.5, u1: -8.6, d0: 2.4, d1: 9, kind: 'flat', label: 'Curl to flat' } },
      CB1: { u: -16.4, d: 7, job: 'zone', path: [[-16, 14]], zone: { u0: -21.5, u1: -8, d0: 11, d1: 23, kind: 'deep', label: 'Third' } },
      FS: { u: 0, d: 13, job: 'zone', path: [[0, 16]], zone: { u0: -7.4, u1: 7.4, d0: 11, d1: 23, kind: 'deep', label: 'Third' } },
      CB2: { u: 16.4, d: 7, job: 'zone', path: [[16, 14]], zone: { u0: 8, u1: 21.5, d0: 11, d1: 23, kind: 'deep', label: 'Third' } },
    },
  },
  {
    id: 'robber', name: 'Cover 1 robber', front: 'Nickel 4-2-5', shell: 'One high', group: 'One high', note: 'Man, with a thief inside',
    why: 'Portland lives on crossing routes. The robber sits where every one of them ends up.',
    players: {
      ...four(),
      CB1: { u: -16.2, d: 1.8, job: 'man', man: 'X' }, CB2: { u: 15.6, d: 1.8, job: 'man', man: 'Z' }, NB: { u: 8.8, d: 3, job: 'man', man: 'H' },
      WLB: { u: 4.6, d: 5, job: 'man', man: 'Y' }, MLB: { u: -2, d: 5, job: 'man', man: 'RB' },
      SS: { u: -4, d: 11, job: 'zone', path: [[0, 7.6]], zone: { u0: -5.6, u1: 5.6, d0: 4.4, d1: 10, kind: 'under', label: 'Robber' } },
      FS: { u: 0, d: 14, job: 'zone', path: [[0, 17]], zone: { u0: -12, u1: 12, d0: 13, d1: 23, kind: 'deep', label: 'Middle' } },
    },
  },
  {
    id: 'tampa2', name: 'Tampa 2', front: 'Even 4-3', shell: 'Two high', group: 'Two high', note: 'Bend, do not break',
    why: 'Two minutes left and they need a touchdown. Give them the flat and tackle it.',
    players: {
      ...four(),
      MLB: { u: 0, d: 5, job: 'zone', path: [[0, 15]], zone: { u0: -4.4, u1: 4.4, d0: 10.6, d1: 18, kind: 'deep', label: 'Pole' } },
      WLB: { u: -4.6, d: 5, job: 'zone', path: [[-7, 7]], zone: { u0: -11, u1: -2, d0: 2.4, d1: 9, kind: 'under', label: 'Hook' } },
      SLB: { u: 4.6, d: 5, job: 'zone', path: [[7, 7]], zone: { u0: 2, u1: 11, d0: 2.4, d1: 9, kind: 'under', label: 'Hook' } },
      CB1: { u: -16.4, d: 5, job: 'zone', path: [[-16.4, 6]], zone: { u0: -21.5, u1: -11.6, d0: 2.4, d1: 9, kind: 'flat', label: 'Flat' } },
      CB2: { u: 16.4, d: 5, job: 'zone', path: [[16.4, 6]], zone: { u0: 11.6, u1: 21.5, d0: 2.4, d1: 9, kind: 'flat', label: 'Flat' } },
      SS: { u: -8.6, d: 13, job: 'zone', path: [[-12, 16.4]], zone: { u0: -21.5, u1: -5, d0: 12, d1: 23, kind: 'deep', label: 'Half' } },
      FS: { u: 8.6, d: 13, job: 'zone', path: [[12, 16.4]], zone: { u0: 5, u1: 21.5, d0: 12, d1: 23, kind: 'deep', label: 'Half' } },
    },
  },
  {
    id: 'agap', name: 'Double A gap', front: 'Nickel 4-2-5', shell: 'No deep help', group: 'Pressure', note: 'Six rush, five cover',
    why: 'Their center has given up three pressures. Put two linebackers on him and make the ball come out now.',
    players: {
      ...four({ DT1: { u: -2.4, path: [[-2.6, -3.2]] }, DT2: { u: 2.4, path: [[2.6, -3.2]] } }),
      MLB: { u: -0.8, d: 1.6, job: 'rush', path: [[-0.5, -4]] }, WLB: { u: 0.8, d: 1.6, job: 'rush', path: [[0.5, -4]] },
      CB1: { u: -16.2, d: 1.8, job: 'man', man: 'X' }, CB2: { u: 15.6, d: 1.8, job: 'man', man: 'Z' }, NB: { u: 9, d: 3, job: 'man', man: 'H' },
      SS: { u: 5.6, d: 7, job: 'man', man: 'Y' }, FS: { u: -4, d: 9, job: 'man', man: 'RB' },
    },
  },
  {
    id: 'firezone', name: 'Fire zone 3', front: 'Odd 3-4', shell: 'One high, late', group: 'Pressure', note: 'Five rush, zone behind',
    why: 'He has thrown hot twice in a row. Bring the edge, drop the end under the throw he wants.',
    players: {
      DE1: { u: -3.2, d: 0.9, job: 'zone', path: [[-5.4, 5]], zone: { u0: -10, u1: -1, d0: 2.4, d1: 9, kind: 'under', label: 'Hot' } },
      DT1: { u: 0, d: 0.9, job: 'rush', path: [[-1, -3]] }, DE2: { u: 3.2, d: 0.9, job: 'rush', path: [[1.2, -3]] },
      SLB: { u: 5.4, d: 1.4, job: 'rush', path: [[4.6, -2.4], [1.6, -4.8]] }, NB: { u: 7.6, d: 3, job: 'rush', path: [[6.2, -2.6], [2.6, -5.4]] },
      WLB: { u: -5.6, d: 1.6, job: 'rush', path: [[-4, -2.6], [-1.6, -4.8]] },
      MLB: { u: 1.4, d: 5, job: 'zone', path: [[4.6, 6]], zone: { u0: 0, u1: 10, d0: 2.4, d1: 9, kind: 'under', label: 'Seam' } },
      CB1: { u: -16.4, d: 7, job: 'zone', path: [[-16, 14]], zone: { u0: -21.5, u1: -8, d0: 11, d1: 23, kind: 'deep', label: 'Third' } },
      FS: { u: 0, d: 13, job: 'zone', path: [[0, 16]], zone: { u0: -7.4, u1: 7.4, d0: 11, d1: 23, kind: 'deep', label: 'Third' } },
      CB2: { u: 16.4, d: 7, job: 'zone', path: [[16, 14]], zone: { u0: 8, u1: 21.5, d0: 11, d1: 23, kind: 'deep', label: 'Third' } },
      SS: { u: -9.4, d: 9, job: 'zone', path: [[-14, 5.4]], zone: { u0: -21, u1: -10.8, d0: 2.4, d1: 9, kind: 'flat', label: 'Flat' } },
    },
  },
];

/** The formation a defensive diagram is drawn against when no play is given. */
export const LOOK_TRIPS = Object.fromEntries(Object.entries(PLAYS[0].players).map(([s, p]) => [s, { u: p.u, d: p.d }]));

export const groupsOf = (list) => {
  const m = new Map();
  for (const p of list) { if (!m.has(p.group)) m.set(p.group, []); m.get(p.group).push(p); }
  return [...m].map(([name, plays]) => ({ name, plays }));
};
