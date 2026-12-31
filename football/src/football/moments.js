// One situation instead of a whole game: where it stands, what has to be done, and what makes it three stars. Thirty of them are
// written down here, in five groups, and one a day is made from the date, the same for everybody.
//
// M = { id, title, story, me, them, away, time, sky, level, score: [his, theirs], q, clock, own (yards from the goal line of whoever has
//       the ball), down, togo, tos: [his, theirs], theirs (they have the ball), goal, more, only: [plays on the sheet], they: { group of calls: how much more often their defense plays it }, stars: [[rule, number]] }
//   goal  lead tie td stop shut kill first gain: GOAL says it in words. more: the ball may change hands, it goes on until the clock is out
//
// Trial puts a game into such a situation, tells the game before every new one whether it is over (Game.begin asks), and says what became of it.
// Nothing here knows of a screen, a clock on the wall or a store.
import { Rng } from '../core/rng.js';
import { rosterOf, overall } from './roster.js';
import { TEAM, TEAMS } from './teams.js';
import { newBox } from './stats.js';
import { quickGame } from './quick-game.js';

export const clockOf = (s) => { s = Math.max(0, Math.ceil(s - 1e-6)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }; // rounded as on the scoreboard
const COUNT = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'], word = (n) => COUNT[n] ?? String(n), Word = (s) => s[0].toUpperCase() + s.slice(1);
const NTH = ['', '1st', '2nd', '3rd', '4th'];

// ---------------------------------------------------------------- what has to be done
export const GOAL = {
  lead: 'Take the lead', tie: 'Tie it or win it', td: 'Score a touchdown', stop: 'Keep them out of the end zone', shut: 'No points for them', kill: 'Keep the ball until 0:00', first: 'Get the first down', gain: (n) => `Gain ${n} yards on one play`, two: 'Get the two points',
};
export const goalText = (M) => { const t = GOAL[M.goal]; return typeof t === 'function' ? t(M.far) : t; };

// what a second or third star asks for: the words, and the question. T is the Trial when it is over.
const mine = (T) => T.box.plays.filter((p) => p.team === T.me && p.kind !== 'special'), theirs = (T) => T.box.plays.filter((p) => p.team !== T.me && p.kind !== 'special'), last = (T) => mine(T).at(-1), row = (T, f) => { let n = 0; for (const r of T.box.players.values()) if (r.team === T.me) n += f(r); return n; };
const STAR = {
  td: ['With a touchdown', (T) => T.scored() === 'TD'], lead: ['Win it, do not just tie it', (T) => T.lead > 0], late: [(n) => `Leave them less than ${clockOf(n)}`, (T, n) => T.left < n], left: [(n) => `With ${clockOf(n)} to spare`, (T, n) => T.left >= n],
  nosack: ['Without a sack', (T) => !T.box.team[T.me].sacks], timeout: ['Without a timeout', (T) => T.game.timeouts[T.me] >= T.M.tos[0]], hands: [(n) => `Throw to ${word(n)} different men`, (T, n) => row(T, (r) => (r.rec ? 1 : 0)) >= n],
  long: [(n) => `With a play of ${n} yards`, (T, n) => Math.max(0, ...mine(T).map((p) => (p.why === 'incomplete' ? 0 : p.yards))) >= n], plays: [(n) => (n === 1 ? 'On the first try' : `In ${word(n)} plays at most`), (T, n) => mine(T).length <= n], broken: [(n) => `Break ${n === 1 ? 'a tackle' : `${word(n)} tackles`}`, (T, n) => row(T, (r) => r.broken) >= n],
  run: ['On the ground', (T) => T.how() === 'run'], pass: ['Through the air', (T) => T.how() === 'pass'], keeper: ['The quarterback runs it in', (T) => row(T, (r) => (r.pos === 'QB' ? r.rushTD : 0)) > 0], legs: [(n) => `${n} yards on the ground by the quarterback`, (T, n) => row(T, (r) => (r.pos === 'QB' ? r.rushYds : 0)) >= n], air: [(n) => `Throw it ${n} yards through the air`, (T, n) => mine(T).some((p) => p.res === 'comp' && p.air >= n)],
  sack: ['Sack him', (T) => T.box.team[1 - T.me].sacks > 0], take: ['Take the ball away', (T) => T.box.team[1 - T.me].ints + T.box.team[1 - T.me].fumblesLost > 0], loss: ['Throw them for a loss', (T) => theirs(T).some((p) => p.yards < -0.5 && p.why !== 'penalty')], three: ['Without a first down', (T) => !T.box.team[1 - T.me].first], short: [(n) => `No play longer than ${n} yards`, (T, n) => Math.max(0, ...theirs(T).map((p) => p.yards)) <= n],
  ground: ['Never throw', (T) => !T.box.team[T.me].throws], score: ['Score anyway', (T) => T.lead > T.M.score[0] - T.M.score[1]], firsts: [(n) => `${Word(word(n))} first downs`, (T, n) => T.box.team[T.me].first >= n],
};
export const starText = ([rule, n]) => { const t = STAR[rule][0]; return typeof t === 'function' ? t(n) : t; };
/** The three lines under a situation: what has to be done, and the two that make it more. */
export const starsOf = (M) => [goalText(M), ...M.stars.map(starText)];

// ---------------------------------------------------------------- thirty of them
const SHOTS = ['verts', 'postwheel', 'sluggo', 'mills', 'dagger', 'tverts'], SCREENS = ['tunnel', 'rbscreen', 'bubble', 'rpobubble'], OPTIONS = ['zread', 'rpoglance', 'rpobubble', 'sneak'], TRAPS = ['draw', 'rbscreen', 'tunnel', 'stretch'];
export const GROUPS = [
  { id: 'two', name: 'Two minutes', line: 'One drive. The clock plays for them.' }, { id: 'goal', name: 'Goal line', line: 'The last yards are the long ones.' }, { id: 'back', name: 'Comeback', line: 'Half the stands have gone home.' },
  { id: 'hold', name: 'Hold the lead', line: 'You have the points. Now keep them.' }, { id: 'deep', name: 'Trick and deep', line: 'Four cards. None of them is safe.' },
];
// {QB}: the last name of his quarterback, {-QB}: of theirs
export const MOMENTS = [
  // ---- two minutes
  { id: 'two1', title: 'Get him closer', story: '{K} has missed twice tonight. Thirty yards make it a kick anybody can hit. Seventy make it a night nobody forgets.', me: 'POR', them: 'STL', time: 'night', sky: 'clear', level: 'rookie', score: [17, 17], clock: 65, own: 42, tos: [2, 1], goal: 'lead', stars: [['td'], ['late', 15]] },
  { id: 'two2', title: 'Down two, and one timeout', story: '{QB} wants the ball. {-MLB} wants {QB}.', me: 'SAC', them: 'COL', time: 'day', sky: 'clear', level: 'rookie', score: [20, 22], clock: 66, own: 40, tos: [1, 2], goal: 'lead', stars: [['nosack'], ['hands', 3]] },
  { id: 'two3', title: 'Down four in the rain', story: 'A field goal is worth nothing now. The ball is wet, and {-CB} has waited for it all night.', me: 'MEM', them: 'ORL', time: 'night', sky: 'rain', level: 'pro', score: [20, 24], clock: 84, own: 38, tos: [2, 1], goal: 'lead', stars: [['late', 10], ['nosack']] },
  { id: 'two4', title: 'Nobody here wants overtime', story: 'Three points down in San Antonio, and the stands have been on their feet since the third quarter.', me: 'STL', them: 'SAT', away: true, time: 'dusk', sky: 'clear', level: 'pro', score: [24, 27], clock: 46, own: 36, tos: [1, 2], goal: 'tie', stars: [['lead'], ['timeout']] },
  { id: 'two5', title: 'Eighty-eight yards of snow', story: 'The lines have been swept twice. {HB} cannot feel his hands. You need all of it.', me: 'SLC', them: 'POR', time: 'dusk', sky: 'snow', level: 'pro', score: [13, 17], clock: 128, own: 12, tos: [3, 1], goal: 'lead', stars: [['long', 25], ['late', 15]] },
  { id: 'two6', title: 'Twenty-four seconds', story: 'One point down, one timeout, one throw to the sideline, one kick. That is the whole plan.', me: 'ORL', them: 'SAC', away: true, time: 'night', sky: 'clear', level: 'allpro', score: [30, 31], clock: 24, own: 42, tos: [1, 0], goal: 'lead', stars: [['late', 3], ['nosack']] },
  // ---- goal line
  { id: 'goal1', title: 'Three feet', story: 'One yard, one try, and a minute on the clock. {HB} says he only needs half of it.', me: 'SAT', them: 'MEM', time: 'day', sky: 'clear', level: 'rookie', score: [10, 14], clock: 58, own: 99, down: 4, togo: 1, tos: [2, 2], goal: 'td', stars: [['run'], ['broken', 1]] },
  { id: 'goal2', title: 'They all know you will run', story: 'Fourth down, and eleven men stand within three yards of the ball. Somebody has to be alone.', me: 'COL', them: 'STL', away: true, time: 'dusk', sky: 'cloudy', level: 'rookie', score: [16, 20], clock: 54, own: 98, down: 4, togo: 2, tos: [1, 2], goal: 'td', stars: [['pass'], ['broken', 1]] },
  { id: 'goal3', title: 'Not one yard', story: 'One try is left to them, from the four. {-HB} has not been stopped there all year.', me: 'STL', them: 'SAT', time: 'night', sky: 'clear', level: 'rookie', score: [20, 16], clock: 45, own: 96, down: 4, togo: 4, tos: [1, 1], theirs: true, goal: 'stop', stars: [['loss'], ['take']] },
  { id: 'goal4', title: 'One play for two points', story: 'You have just scored. Kick, and you go to overtime. The whole sideline shouts no.', me: 'MEM', them: 'SLC', time: 'night', sky: 'cloudy', level: 'pro', score: [27, 28], clock: 9, own: 98, tos: [1, 1], goal: 'two', stars: [['run'], ['pass']] },
  { id: 'goal5', title: 'Let the quarterback decide', story: 'Leave their end alone and read him. If he runs at the ball, {QB} keeps it.', me: 'SLC', them: 'COL', away: true, time: 'day', sky: 'clear', level: 'pro', score: [21, 24], clock: 62, own: 93, tos: [1, 1], goal: 'td', only: OPTIONS, stars: [['keeper'], ['plays', 2]] },
  { id: 'goal6', title: 'Fourth and goal', story: 'Four yards, four seconds, five points down. Whatever you call, call it for {WR}.', me: 'POR', them: 'ORL', away: true, time: 'night', sky: 'rain', level: 'pro', score: [21, 26], clock: 4, own: 96, down: 4, togo: 4, tos: [0, 0], goal: 'td', stars: [['run'], ['pass']] },
  // ---- comeback
  { id: 'back1', title: 'First get it back', story: 'They only have to keep the ball. You have three timeouts and {DE}.', me: 'STL', them: 'COL', time: 'dusk', sky: 'clear', level: 'rookie', score: [17, 19], clock: 126, own: 35, tos: [3, 1], theirs: true, more: true, goal: 'lead', stars: [['take'], ['td']] },
  { id: 'back2', title: 'They scored first in overtime', story: 'Seven points for them, and now you, from the 25. A kick keeps it going. Two points end it.', me: 'SAC', them: 'SLC', away: true, time: 'night', sky: 'snow', level: 'rookie', score: [31, 38], q: 5, clock: 0, own: 75, tos: [2, 2], goal: 'tie', stars: [['lead'], ['plays', 5]] },
  { id: 'back3', title: 'Eight points, one drive', story: 'A touchdown is not enough. Then you need the two yards after it as well.', me: 'MEM', them: 'POR', away: true, time: 'day', sky: 'cloudy', level: 'rookie', score: [20, 28], clock: 100, own: 30, tos: [2, 1], goal: 'tie', stars: [['nosack'], ['left', 10]] },
  { id: 'back4', title: 'Fourth and twelve', story: 'The kicker has his helmet on. Send him away.', me: 'ORL', them: 'SAT', time: 'night', sky: 'clear', level: 'rookie', score: [24, 27], clock: 66, own: 40, down: 4, togo: 12, tos: [2, 1], goal: 'tie', stars: [['lead'], ['long', 30]] },
  { id: 'back5', title: 'Fourteen down, half the stands empty', story: 'Four minutes. The people on the stairs can still turn round.', me: 'SAC', them: 'COL', time: 'night', sky: 'rain', level: 'rookie', score: [14, 28], clock: 240, own: 40, tos: [3, 3], more: true, goal: 'tie', stars: [['lead'], ['hands', 4]] },
  { id: 'back6', title: 'Ten points, three minutes', story: 'Score, get the ball back, score again. Do not look at the clock twice.', me: 'POR', them: 'SAC', time: 'dusk', sky: 'clear', level: 'pro', score: [17, 27], clock: 200, own: 60, tos: [3, 2], more: true, goal: 'tie', stars: [['lead'], ['left', 10]] },
  // ---- hold the lead
  { id: 'hold1', title: 'One stop', story: 'Four points ahead, and they have fifty seconds. {-QB} has done it before.', me: 'STL', them: 'POR', time: 'night', sky: 'clear', level: 'rookie', score: [20, 16], clock: 50, own: 45, tos: [1, 1], theirs: true, goal: 'stop', stars: [['sack'], ['take']] },
  { id: 'hold2', title: 'Three first downs and go home', story: 'Hand it to {HB}, stay in bounds, listen to the clock. Nobody here wants to punt.', me: 'SAT', them: 'SAC', time: 'day', sky: 'clear', level: 'pro', score: [24, 21], clock: 195, own: 22, tos: [2, 2], goal: 'kill', stars: [['ground'], ['score']] },
  { id: 'hold3', title: 'A field goal ties it', story: 'They need thirty-five yards and a good foot. Give them thirty.', me: 'COL', them: 'MEM', away: true, time: 'night', sky: 'rain', level: 'rookie', score: [17, 14], clock: 52, own: 30, tos: [1, 1], theirs: true, goal: 'shut', stars: [['sack'], ['three']] },
  { id: 'hold4', title: 'With your back to the wall', story: 'Your own four. Ninety-six yards of grass in front of you and {-DE} behind you.', me: 'POR', them: 'STL', away: true, time: 'dusk', sky: 'cloudy', level: 'pro', score: [21, 19], clock: 170, own: 4, tos: [2, 3], goal: 'kill', stars: [['firsts', 2], ['ground']] },
  { id: 'hold5', title: 'Here comes {-QB}', story: 'The best arm in the league, a hundred seconds, seventy-five yards. Four points are all you have.', me: 'MEM', them: 'ORL', time: 'night', sky: 'clear', level: 'pro', score: [28, 24], clock: 100, own: 25, tos: [1, 2], theirs: true, goal: 'stop', stars: [['take'], ['short', 20]] },
  { id: 'hold6', title: 'One more snap', story: 'Six seconds, twelve yards. Everybody in the building knows who gets the ball.', me: 'SLC', them: 'SAC', time: 'night', sky: 'snow', level: 'pro', score: [35, 31], clock: 6, own: 88, tos: [0, 0], theirs: true, goal: 'stop', stars: [['take'], ['sack']] },
  // ---- trick and deep
  { id: 'deep1', title: 'Everybody goes', story: 'Four men deep and nobody stays home. {WR} has been asking for this since Tuesday.', me: 'ORL', them: 'STL', time: 'day', sky: 'clear', level: 'rookie', score: [14, 14], q: 3, clock: 240, own: 35, tos: [3, 3], goal: 'gain', far: 25, only: SHOTS, stars: [['plays', 2], ['air', 25]] },
  { id: 'deep2', title: 'Let them come', story: 'They have sent six men at {QB} all day. Drop the ball over their heads.', me: 'MEM', them: 'COL', time: 'dusk', sky: 'clear', level: 'rookie', score: [10, 17], q: 3, clock: 200, own: 40, tos: [3, 3], goal: 'gain', far: 12, only: SCREENS, they: { Pressure: 9 }, stars: [['broken', 1], ['long', 25]] },
  { id: 'deep3', title: 'Third and nine. Run it.', story: 'Everybody in the house expects a throw. That is the idea.', me: 'SAT', them: 'SLC', away: true, time: 'night', sky: 'snow', level: 'rookie', score: [21, 20], clock: 150, own: 44, down: 3, togo: 9, tos: [2, 2], goal: 'first', only: TRAPS, they: { Situations: 4 }, stars: [['plays', 1], ['broken', 1]] },
  { id: 'deep4', title: 'Read him, then go', story: 'Four plays in the book, and in every one {QB} decides after the snap.', me: 'SLC', them: 'SAT', time: 'day', sky: 'cloudy', level: 'pro', score: [17, 20], clock: 170, own: 72, tos: [3, 2], goal: 'td', only: OPTIONS, stars: [['legs', 20], ['plays', 4]] },
  { id: 'deep5', title: 'Ninety yards, all at once', story: 'Your own ten. {WR} against {-CB}, and nobody behind them.', me: 'SAC', them: 'ORL', away: true, time: 'night', sky: 'clear', level: 'rookie', score: [24, 28], clock: 112, own: 10, tos: [2, 1], goal: 'lead', only: SHOTS, they: { Man: 4 }, stars: [['long', 40], ['plays', 6]] },
  { id: 'deep6', title: 'Five seconds, eighteen yards', story: 'Throw it as high as you can and hope {WR} jumps last.', me: 'POR', them: 'ORL', time: 'night', sky: 'rain', level: 'rookie', score: [23, 27], clock: 5, own: 82, tos: [0, 0], goal: 'td', only: SHOTS, they: { Man: 4 }, stars: [['air', 18], ['broken', 1]] },
];
export const momentOf = (id) => MOMENTS.find((m) => m.id === id) || null;
export const groupOf = (id) => MOMENTS.filter((m) => m.id.replace(/\d+$/, '') === id);

/** Names go in where the braces are. */
export function told(M, text) {
  const best = (team, pos) => (rosterOf(TEAM[team]).by[pos] || []).slice().sort((a, b) => overall(b) - overall(a))[0]?.last || '';
  return text.replace(/\{(-?)([A-Z]+)\}/g, (_, other, pos) => best(other ? M.them : M.me, pos));
}
/** "Down four, 0:52 left, your own 32, no timeouts, rain in Memphis" */
export function lineOf(M) {
  const d = M.score[0] - M.score[1], yard = Math.round(M.own), at = yard === 50 ? 'midfield' : yard < 50 ? `${M.theirs ? 'their' : 'your'} own ${yard}` : `${M.theirs ? 'your' : 'their'} ${100 - yard}`, city = TEAM[M.away ? M.them : M.me].city, t = M.tos[0], sky = { rain: 'rain', snow: 'snow' }[M.sky];
  return [
    d === 0 ? 'All square' : `${d < 0 ? 'Down' : 'Up'} ${word(Math.abs(d))}`, M.goal === 'two' ? 'one play from the 2' : (M.q || 4) > 4 ? 'overtime' : (M.q || 4) === 4 ? `${clockOf(M.clock)} left` : `${NTH[M.q]} quarter`,
    M.goal === 'two' ? '' : `${M.theirs ? `their ball at ${at}` : `${(M.down || 1) > 1 ? `${NTH[M.down]} and ${M.togo ?? 10} at ` : ''}${at}`}`, t === 0 && (M.q || 4) === 4 ? 'no timeouts' : t === 1 && !M.theirs && M.goal !== 'two' ? 'one timeout' : '', sky ? `${sky} in ${city}` : '',
  ].filter(Boolean).join(', ');
}

// ---------------------------------------------------------------- one a day
// The week has a shape: Monday lets you in, Sunday does not. The date is the seed: nobody has to be asked what today's is.
const WEEK = [ // from Sunday; six: only a touchdown counts
  { group: 'back', level: 'pro' }, { group: 'two', level: 'rookie' }, { group: 'goal', level: 'rookie' }, { group: 'hold', level: 'rookie' }, { group: 'two', level: 'rookie', six: true }, { group: 'deep', level: 'rookie' }, { group: 'two', level: 'pro', six: true },
];
const HEAD = {
  two: ['One drive', 'The whole field', 'Hurry', 'No huddle', 'Get out of bounds', 'Everybody up', 'The long way home'], goal: ['A yard at a time', 'Push', 'So close', 'The short field', 'Four tries'], hold: ['One stop', 'Do not break', 'The last stand', 'Hold on', 'Make them earn it'],
  deep: ['Over the top', 'Let it fly', 'Behind everybody', 'The big one'], back: ['Not over yet', 'Turn round', 'Still in it', 'From behind', 'The long comeback'],
};
/** The days since the first one, for a key like 2026-12-30. */
export const dayNo = (key) => { const [y, m, d] = key.split('-').map(Number), a = Math.floor((14 - m) / 12), Y = y + 4800 - a, Mo = m + 12 * a - 3; return d + Math.floor((153 * Mo + 2) / 5) + 365 * Y + Math.floor(Y / 4) - Math.floor(Y / 100) + Math.floor(Y / 400) - 32045; };
/** The situation of a day. */
export function daily(key) {
  const no = dayNo(key), rng = new Rng(no * 7919 + 17), w = WEEK[(no + 1) % 7], pick = (a) => a[rng.int(0, a.length - 1)], ids = TEAMS.map((t) => t.id), me = ids[(no * 3) % ids.length], rest = ids.filter((t) => t !== me), them = rest[Math.floor(no / 2) % rest.length];
  const base = { id: `day-${key}`, day: key, me, them, away: rng.chance(0.4), time: pick(['day', 'dusk', 'night', 'night']), sky: pick(['clear', 'clear', 'cloudy', 'rain', 'snow']), level: w.level, group: w.group, title: pick(HEAD[w.group]), tos: [rng.int(0, 2), rng.int(0, 2)] };
  const low = rng.int(13, 27), o = {
    two: () => { const hard = !!w.six, d = pick(hard ? [-4, -4, -5, -6] : [0, -1, -2, -2, -3]), own = rng.int(27, 40); return { score: [low + d + 4, low + 4], clock: Math.round((hard ? 56 : 44) + (40 - own) * 0.9 + rng.int(0, 9)), own, goal: d === -3 ? 'tie' : 'lead', stars: hard ? [['late', 10], pick([['nosack'], ['long', 25], ['hands', 3]])] : [['td'], pick([['late', 10], ['nosack'], ['timeout']])],
      story: pick(hard ? ['Only a touchdown counts. {WR} has one step on {-CB}. Use it.', '{QB} does not look at the clock. You should.', 'The sideline stops the clock. So does the end zone.'] : ['Get {K} close enough, and he does the rest. Or do not need him.', 'Every yard makes the kick shorter and {K} calmer.', 'They sit deep and wait. Take what is in front of them, and take it fast.']) }; },
    goal: () => (rng.chance(0.3) ? { title: pick(['Push them back', 'Not here', 'Two more tries', 'This is your grass']), score: [low + 4, low], clock: rng.int(35, 70), own: 100 - rng.int(5, 7), down: 3, togo: 7, theirs: true, goal: 'stop', stars: [['loss'], ['take']], story: pick(['{-HB} leans forward before he gets it. Watch him.', 'They need a yard at a time. Give them none.']) } : { score: [low, low + pick([4, 5])], clock: rng.int(45, 80), own: 100 - rng.int(2, 9), goal: 'td', stars: [pick([['run'], ['pass']]), ['plays', 2]], story: pick(['{HB} wants the ball. They want him to have it.', 'The field is short, and so is the list of plays that work here.', 'Somebody in that pile has to move. Make it them.']) }),
    hold: () => (rng.chance(0.35) ? { score: [low + 3, low], clock: rng.int(80, 100), own: rng.int(20, 35), goal: 'kill', stars: [['ground'], ['score']], story: pick(['Hand it to {HB}, stay in bounds, listen to the clock.', 'Two first downs, and {-QB} never sees the ball again.']) } : { score: [low + pick([4, 5]), low], clock: rng.int(50, 75), own: rng.int(34, 50), theirs: true, goal: 'stop', stars: [pick([['sack'], ['loss']]), pick([['take'], ['short', 20]])], story: pick(['{-QB} has done this before. So has {DE}.', 'Nothing over your head, everything in front of you.', 'They need a touchdown. Let them have the yards that do not matter.']) }),
    deep: () => pick([{ score: [low, low + 4], clock: rng.int(70, 88), own: rng.int(35, 45), goal: 'lead', only: SHOTS, stars: [['long', 30], ['plays', 6]], story: 'Four deep throws on the sheet and nothing else. {WR} likes it.' }, { score: [low, low], q: 3, clock: 240, own: rng.int(35, 45), goal: 'gain', far: 20, only: SHOTS, they: { Man: 3, Pressure: 2 }, stars: [['plays', 2], ['long', 30]], story: 'Their safeties have crept up all day. Punish them once.' }]),
    back: () => pick([{ score: [low, low + 8], clock: rng.int(95, 115), own: rng.int(28, 40), goal: 'tie', stars: [['left', 10], ['nosack']], story: 'A touchdown, and then two more yards. Nobody leaves before that.' }, { score: [low, low + 3], clock: rng.int(48, 60), own: rng.int(32, 42), down: 4, togo: rng.int(4, 9), goal: 'tie', stars: [['lead'], ['long', 30]], story: 'One play decides whether there is another one.' }, { score: [low, low + 2], clock: rng.int(105, 120), own: rng.int(28, 40), tos: [3, 1], theirs: true, more: true, goal: 'lead', stars: [['take'], ['td']], story: 'They have the ball and the lead. Take away one of them first.' }]),
  }[w.group]();
  return { ...base, ...o };
}

// ---------------------------------------------------------------- how often it works
/** Of a hundred such situations between these two teams in the real league, how many go well: played on paper, in a few milliseconds. */
export function odds(M, n = 120) {
  const side = (id) => ({ id, roster: rosterOf(TEAM[id]) }), pair = M.away ? [M.them, M.me] : [M.me, M.them], me = M.away ? 1 : 0, sc = (a) => (M.away ? [a[1], a[0]] : [a[0], a[1]]), t = M.theirs ? 1 - me : me; if ((M.q || 4) !== 4 || !['lead', 'tie', 'td', 'stop', 'shut', 'kill'].includes(M.goal)) return null;
  let good = 0; const need = M.goal === 'lead' || M.goal === 'td' ? 1 : 0;
  for (let i = 0; i < n; i++) { const r = quickGame({ home: side(pair[0]), away: side(pair[1]), seed: 100 + i * 17, minutes: 5, weather: M.sky, from: { score: sc(M.score), quarter: 4, clock: M.clock, possession: t, timeouts: sc(M.tos), ytg: 100 - M.own, down: M.down || 1, togo: Math.min(M.togo ?? 10, 100 - M.own), second: 0 } }), d = r.score[me] - r.score[1 - me]; if (d >= need) good++; }
  return Math.round(good / n * 100);
}

// ---------------------------------------------------------------- one try
export class Trial {
  constructor(sim, M) {
    const g = this.game = sim.game, me = this.me = M.away ? 1 : 0, two = (a) => (me ? [a[1], a[0]] : [a[0], a[1]]); this.sim = sim; this.M = M; this.won = null;
    sim.settings.only = M.only || null; sim.settings.they = M.they || null; g.trial = null; g.box = this.box = newBox(); g.quarter = M.q || 4; g.clock = M.clock; g.score = two(M.score); g.timeouts = two(M.tos); g.receiving2 = me; g.had = [false, false]; if (g.quarter > 4) g.had[1 - me] = true; g.warned = { 2: true, 4: true }; g.up = null; g.playNo = 0;
    const t = M.theirs ? 1 - me : me; g.trying = null; g.paper = null; g.told = null; g.clockRunning = false; g.playClock = 40;
    if (M.goal === 'two') { g.openDrive(75); g.possession = t; g.begin({ t, next: 'try', retry: true, kick: false, spot: 98 }); } else g.begin({ t, next: 'scrimmage', spot: M.own, line: Math.min(100, M.own + (M.togo ?? 10)), x: 0, down: M.down || 1, fresh: true });
    g.trial = this;
  }
  get lead() { return this.game.score[this.me] - this.game.score[1 - this.me]; }
  get left() { return this.game.clock; }
  /** Do three points help? (Nobody punts here: that would be the end of it.) */
  get kicks() { return this.M.goal === 'lead' || this.M.goal === 'tie'; }
  /** What his drive has brought: TD, FG, or nothing. */
  scored() { return this.box.drives.filter((d) => d.team === this.me).at(-1)?.result; }
  /** The play that did it: a run or a throw. (A try for two points is in no box score.) */
  how() { const p = last(this); return this.M.goal === 'two' ? (this.sim.play.thrown ? 'pass' : 'run') : p?.kind === 'run' || p?.res === 'scramble' ? 'run' : p?.res === 'comp' ? 'pass' : ''; }
  /** Before anything new begins, with the ruling about it: is it over? Whether he has done it is asked afterwards. */
  ends(n) {
    const { M, me, lead } = this, his = n.t === me, fresh = n.fresh || n.next !== 'scrimmage', far = () => Math.max(0, ...mine(this).map((p) => (p.why === 'incomplete' ? 0 : p.yards)));
    if (M.goal === 'first') return !!n.first || fresh; if (M.goal === 'gain') return fresh || far() >= M.far; if (M.goal === 'two') return true;
    if (M.goal === 'stop' || M.goal === 'shut') return fresh; if (M.goal === 'kill') { this.gone = fresh && !his; return fresh; } if (M.goal === 'td') return fresh;
    if (n.next === 'try') return his ? lead > 0 || lead < -2 && !M.more : !M.more && lead < 0; // (when the points after it can still turn it, they are played)
    if (!fresh) return false; if (lead > 0 || lead === 0 && M.goal === 'tie') return true; return !M.more;
  }
  /** Has he done it? */
  done() {
    const { M, lead } = this, T = this.box.team[this.me], P = mine(this).at(-1);
    switch (M.goal) {
      case 'lead': return lead > 0; case 'tie': return lead >= 0; case 'td': return this.scored() === 'TD'; case 'two': return T.twoMade > 0; case 'kill': return lead > 0 && !this.gone;
      case 'stop': return !this.box.scores.some((s) => s.team !== this.me && s.points >= 6); case 'shut': return !this.box.scores.some((s) => s.team !== this.me); case 'gain': return mine(this).some((p) => p.why !== 'incomplete' && p.yards >= M.far); case 'first': return !!P && P.why !== 'incomplete' && (P.yards >= P.toGo - 0.05 || P.why === 'touchdown') && this.box.team[this.me].ints + this.box.team[this.me].fumblesLost === 0;
    }
    return false;
  }
  /** What became of it: { won, stars: [did it, second, third], title, line, figures }. */
  verdict() {
    const { M, box, me } = this, won = this.done(), stars = [won, ...M.stars.map(([rule, n]) => won && !!STAR[rule][1](this, n))], P = mine(this), Q = theirs(this), yards = Math.round(P.reduce((s, p) => s + (p.why === 'incomplete' ? 0 : p.yards), 0)), given = Math.round(Q.reduce((s, p) => s + (p.why === 'incomplete' ? 0 : p.yards), 0));
    const D = !P.length, n = D ? Q.length : P.length, long = Math.round(Math.max(0, ...(D ? Q : P).map((p) => (p.why === 'incomplete' ? 0 : p.yards)))), clocked = (M.q || 4) === 4 && M.goal !== 'two';
    return { won, stars, title: this.head(won), line: lineOf(M), figures: [[n, n === 1 ? 'play' : 'plays'], [D ? given : yards, D ? 'yards given' : 'yards'], clocked ? [clockOf(this.left), 'left'] : [long, 'the longest']] };
  }
  /** One line about how it ended. */
  head(won) {
    const { M, box, me, sim } = this, name = (t) => sim.teams[t].city, P = mine(this).at(-1), all = box.plays.at(-1), y = Math.max(1, Math.round(this.game.yardsToGoal())), at = y > 50 ? `your own ${100 - y}` : `the ${y}`, t = clockOf(this.left), clocked = (M.q || 4) === 4;
    const lost = box.drives.filter((d) => d.team === (M.theirs && !M.more ? 1 - me : me)).at(-1)?.result;
    if (won) switch (M.goal) {
      case 'stop': case 'shut': { const T = box.team[1 - me]; return T.ints ? `${name(me)} takes it away` : T.fumblesLost ? 'The ball is out, and it is yours' : lost === 'DOWNS' ? 'Four tries, and nothing' : this.left <= 0 ? 'Time runs out on them' : 'They have to give it back'; }
      case 'kill': return this.lead > M.score[0] - M.score[1] ? 'You did not even need the clock' : 'Zero on the clock, ball in your hands'; case 'two': return 'Two points. Game over.'; case 'first': return P.why === 'touchdown' ? 'All the way' : `${Math.round(P.yards)} yards on ${NTH[P.down]} and ${Math.round(P.toGo)}`; case 'gain': return P.why === 'touchdown' ? 'Gone. Nobody touches him.' : `${Math.round(P.yards)} yards in one bite`;
      default: return this.lead === 0 ? 'Level again' : this.scored() === 'FG' ? (clocked ? `Through the middle with ${t} left` : 'Through the middle') : P?.kind === 'run' ? `In, with ${clocked ? `${t} left` : 'room to spare'}` : clocked ? `Touchdown with ${t} left` : 'Touchdown, and that is it';
    }
    if (M.goal === 'stop' || M.goal === 'shut') return box.scores.length ? (all?.kind === 'special' ? 'Their kick is good' : `They score with ${t} left`) : 'They get what they need';
    if (M.goal === 'two') return 'Two yards short of it'; if (lost === 'INT') return 'Intercepted'; if (lost === 'FUMBLE') return 'The ball is loose, and it is theirs'; if (lost === 'MISS' || all?.kind === 'special' && all.good === false) return `No good from ${Math.round(all.dist || 0)}`; if (lost === 'PUNT') return 'You gave it back';
    if (lost === 'DOWNS') return `Stopped at ${at}`; if (this.left <= 0) return `Out of time at ${at}`; return this.lead < 0 ? `${Word(word(-this.lead))} short` : 'Not today';
  }
}
