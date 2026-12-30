// The rule book: what a dead ball means. Pure functions with no simulation in them, so every ruling can be checked
// from a table (tests/rules.test.mjs). Numbers in brackets are rule-section-article in the 2026 NFL rule book.
//
// One ruler for the whole down: `a` is yards from the goal line of team A, the team that snapped or kicked the ball.
// 0 is A's goal line, 100 is B's; below 0 and above 100 are the end zones. A spot is always the nose of the ball,
// the point nearest the goal its owner was heading for (7-3-3).
//
//   before  s = { kind, down, spot, line, from? }
//             kind  'scrimmage' 'punt' 'fieldgoal' 'kickoff' 'safetykick' 'onside' 'try'
//             spot  where the ball was put in play, line = the line to gain, from = where a field goal was held
//   facts   f = { why, a, poss, last?, changed?, push?, held?, fumbled?, landed?, touched?, blocked?, first?, tries? }
//             why     'down' 'out' 'incomplete' 'rest' 'good' 'miss' 'fair' 'touchback' 'short'
//             poss    'A' 'B' or null: who has the ball when it dies     last: who had it last if nobody has
//             changed possession went over to B at some point             push: whose force sent it into the end zone
//             held    where B secured the ball when his own momentum then took him into his end zone (11-5-1)
//             fumbled where the ball was lost, if it went forward from there
//             landed  free kick: 'zone' (landing zone first) or 'end' (end zone on the fly)
//             touched the receiving team touched a kick beyond the line   blocked: it never got there   first: spot of first touching by the kickers
//   ruling  n = { next, team, spot, down, line, points: [A, B], score, turnover, first, clock }
//             next 'scrimmage' 'try' 'kickoff' 'safetykick'; team 'A' or 'B' puts the ball in play next, spot and line
//             are yards from THAT team's own goal line; clock 'run' 'ready' 'snap' = when the clock starts again

export const BOOK = {
  kickoffFrom: 35, safetyKickFrom: 20,
  coverLine: 60,              // the other ten kickers stand on the receivers' 40 (6-1-2)
  setupFront: 65, setupBack: 70, landingFront: 80,
  touchbackAir: 35,           // reaches the end zone on the fly (6-1-5)
  touchbackRoll: 20,          // hits the landing zone first, then dies in the end zone
  touchback: 20,              // every other touchback
  kickOut: 25, safetyKickOut: 30, // yards from the kick when it goes out of bounds or lands short (6-2-4)
  onsideNear: 10, onsideFar: 25,  // legal between these distances; untouched past the second it is dead (6-1-6)
  tryKick: 85, tryTwo: 98,
  holdDepth: 7.5, puntDepth: 14.5,
  playClock: 40, adminClock: 25, runoffClock: 30,
  timeouts: 3, overtimeTimeouts: 2,
};
/** Eleven inches of leather. A ball is out of the end zone only when all of it is (3-11-4). */
export const BALL_YD = 11 / 36;

const own = (a) => 100 - a;                       // A's ruler to B's
const series = (spot) => Math.min(100, spot + 10); // line to gain of a new set of downs

const ball = (team, spot, extra) => ({ next: 'scrimmage', team, spot, down: 1, line: series(spot), points: [0, 0], score: null, turnover: null, first: false, clock: 'snap', ...extra });
const kick = (team, next, points, score, extra) => ({ next, team, spot: next === 'safetykick' ? BOOK.safetyKickFrom : BOOK.kickoffFrom, down: 0, line: 0, points, score, turnover: null, first: false, clock: 'snap', ...extra });
const touchdown = (team, extra) => ({ next: 'try', team, spot: BOOK.tryKick, down: 0, line: 100, points: team === 'A' ? [6, 0] : [0, 6], score: 'TD', turnover: null, first: false, clock: 'snap', ...extra });
const safety = (on) => kick(on, 'safetykick', on === 'A' ? [0, 2] : [2, 0], 'SAFETY');

export const isFree = (kind) => kind === 'kickoff' || kind === 'safetykick' || kind === 'onside';
export const isKick = (kind) => isFree(kind) || kind === 'punt' || kind === 'fieldgoal';

/** What happens next, given where and how the ball died. */
export function settle(s, f) {
  if (s.kind === 'try') return settleTry(s, f);
  const free = isFree(s.kind);
  if (f.why === 'good') return kick('A', 'kickoff', [3, 0], 'FG');
  if (f.poss === 'A' && f.a >= 100) return touchdown('A', { turnover: free || f.touched ? 'MUFF' : null });
  if (f.poss === 'B' && f.a <= 0) return touchdown('B', { turnover: turnoverOf(s, f) });
  if (free) return settleFreeKick(s, f);
  if (f.why === 'incomplete') return nextDown(s, s.spot, 'snap');

  const owner = f.poss || f.last || 'A';
  // dead behind A's goal line
  if (f.poss === 'A' ? f.a < BALL_YD : !f.poss && f.a < 0) {
    if ((f.push || 'A') === 'A') return safety('A');
    return ball('A', BOOK.touchback, { turnover: null });
  }
  // dead behind B's goal line
  if (f.poss === 'B' ? f.a > 100 - BALL_YD : !f.poss && f.a > 100) {
    if (f.held !== undefined && f.held !== null) return ball('B', Math.max(1, own(f.held)), { turnover: turnoverOf(s, f) });
    if ((f.push || 'A') === 'B') return safety('B');
    return ball('B', deadKickSpot(s, f), { turnover: turnoverOf(s, f), touchback: true });
  }
  if (s.kind === 'fieldgoal' && f.why === 'miss') return ball('B', Math.max(BOOK.touchback, own(s.from)), { turnover: 'MISS' });

  // dead in the field of play
  if (owner === 'B') return ball('B', firstTouch(s, f, own(f.a)), { turnover: turnoverOf(s, f) });
  if (!f.poss && (s.kind === 'punt' || s.kind === 'fieldgoal') && !f.held) return ball('B', firstTouch(s, f, own(f.a)), { turnover: turnoverOf(s, f) });
  if (f.touched) return ball('A', f.a, { first: true, turnover: 'MUFF' });               // a muffed kick, new series (7-3-1-d)
  if (f.changed) return ball('A', f.a, { first: true });                                  // lost it and got it back
  let a = f.a;
  if (!f.poss && f.fumbled !== undefined && f.fumbled !== null && f.a > f.fumbled && s.down !== 4) a = f.fumbled; // forward and out: back to where he lost it (8-7-3)
  const n = nextDown(s, a, f.why === 'out' || !f.poss ? 'ready' : 'run'); if (f.blocked && n.turnover) n.turnover = 'BLOCK'; // the kickers have their blocked kick back: they still need the line to gain
  return n;
}

function nextDown(s, a, clock) {
  if (a >= s.line - 1e-6) return ball('A', a, { first: true, clock });
  if (s.down >= 4) return ball('B', own(a), { turnover: 'DOWNS' });
  return ball('A', a, { down: s.down + 1, line: s.line, clock });
}
const turnoverOf = (s, f) => (s.kind === 'punt' ? 'PUNT' : s.kind === 'fieldgoal' ? (f.changed || f.touched || f.blocked ? 'BLOCK' : 'MISS') : isFree(s.kind) ? null : f.changed ? f.how || 'FUMBLE' : null);
/** Where B starts when a kick or a pass died behind its goal line. A long miss comes back to the spot of the hold. */
const deadKickSpot = (s, f) => (s.kind === 'fieldgoal' && !f.touched && !f.blocked ? Math.max(BOOK.touchback, own(s.from)) : BOOK.touchback);
/** Receivers may take the ball where the kickers first touched it, if that is better for them (9-2-2). */
const firstTouch = (s, f, spot) => (f.first !== undefined && f.first !== null && f.poss !== 'A' ? Math.max(spot, own(f.first)) : spot);

function settleFreeKick(s, f) {
  const penaltySpot = s.spot + (s.kind === 'safetykick' ? BOOK.safetyKickOut : BOOK.kickOut);
  if (f.why === 'short' || (f.why === 'out' && !f.poss && f.a <= 100 && !(f.touched && f.last === 'B'))) return ball('B', own(Math.min(penaltySpot, f.a)), { foul: f.why === 'short' ? 'kickShort' : 'kickOut' });
  if (s.kind === 'onside') {
    if (f.why === 'long') return ball('B', own(s.spot - 15), { foul: 'onsideLong' });
    if (f.why === 'illegalTouch') return ball('B', own(f.a), { foul: 'illegalTouch' });
  }
  if (f.poss === 'A') return ball('A', f.a, { first: true, turnover: 'ONSIDE' });
  if (f.why === 'touchback' || (f.poss === 'B' ? f.a > 100 - BALL_YD : f.a > 100)) {
    if (f.push === 'B') return safety('B');
    const spot = s.spot >= 50 ? BOOK.touchbackRoll : f.landed === 'zone' ? BOOK.touchbackRoll : BOOK.touchbackAir;
    return ball('B', spot, { touchback: true });
  }
  return ball('B', own(f.a));
}

function settleTry(s, f) {
  const next = (points, score) => kick('A', 'kickoff', points, score);
  if (f.why === 'good') return next([1, 0], 'PAT');
  if (f.poss === 'A' && f.a >= 100) return next([2, 0], 'TWO');
  if (f.poss === 'B' && f.a <= 0) return next([0, 2], 'DEFTWO');
  if (f.poss === 'B' && f.a > 100 - BALL_YD && f.push === 'B') return next([1, 0], 'ONE');
  return next([0, 0], 'NOGOOD');
}

/** Late in a half the clock waits for the snap where it would otherwise start on the referee's signal (4-3-2). */
export function lateGame(quarter, clock, quarterLen, warnAt = twoMinuteMark(quarterLen)) {
  if (quarter === 2) return clock <= warnAt;
  if (quarter >= 4) return clock <= Math.max(warnAt, quarterLen / 3);
  return false;
}
/** The two-minute warning, kept in proportion when the quarters are very short. */
export const twoMinuteMark = (quarterLen) => (quarterLen >= 300 ? 120 : Math.round(quarterLen * 0.4));

/** Overtime ends when one team leads and the team that trails has had its possession (16-1-3). */
export function overtimeDecided(score, done) {
  if (score[0] === score[1]) return false;
  return !!done[score[0] < score[1] ? 0 : 1];
}
