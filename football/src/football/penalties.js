// Penalties: what the fouls are, how each is marked off, and how officials come to see one.
//
// The first half is the rule book again (Rule 14) and is pure: enforce() takes the same `before` and `facts` as
// rules.js plus the foul, and returns the choices the captain of the offended team has. The second half (Watch) looks
// at the bodies on the field and throws the flags.
import { settle, BOOK, isFree } from './rules.js';
import { expectedPoints, AFTER_KICKOFF } from './odds.js';

// by: which side can commit it (A = offense or kickers, B = defense or receivers)   dead: blown dead before the snap
// first: automatic first down   lod: loss of down   personal: may be added to the end of the play
const T = (name, yards, by, extra) => ({ name, yards, by, ...extra });
export const FOULS = {
  falseStart: T('False start', 5, 'A', { dead: true }),
  delay: T('Delay of game', 5, 'A', { dead: true }),
  encroachment: T('Encroachment', 5, 'B', { dead: true }),
  neutralZone: T('Neutral zone infraction', 5, 'B', { dead: true }),
  delayDefense: T('Delay of game, defense', 5, 'B', { dead: true }),
  offside: T('Offside', 5, 'B'),
  tooManyD: T('Too many men on the field', 5, 'B'),
  tooManyO: T('Too many men in the huddle', 5, 'A', { dead: true }),
  illegalFormation: T('Illegal formation', 5, 'A'),
  illegalShift: T('Illegal shift', 5, 'A'),
  illegalMotion: T('Illegal motion', 5, 'A'),
  ineligible: T('Ineligible man downfield', 5, 'A'),
  holding: T('Holding, offense', 10, 'A'),
  handsFaceO: T('Hands to the face, offense', 10, 'A'),
  opi: T('Pass interference, offense', 10, 'A'),
  grounding: T('Intentional grounding', 10, 'A', { lod: true }),
  illegalPass: T('Illegal forward pass', 5, 'A', { lod: true }),
  defHolding: T('Holding, defense', 5, 'B', { first: true }),
  illegalContact: T('Illegal contact', 5, 'B', { first: true }),
  handsFaceD: T('Hands to the face, defense', 5, 'B', { first: true }),
  dpi: T('Pass interference, defense', 0, 'B', { first: true, spot: true }),
  roughPasser: T('Roughing the passer', 15, 'B', { first: true, personal: true }),
  roughKicker: T('Roughing the kicker', 15, 'B', { first: true, personal: true }),
  runKicker: T('Running into the kicker', 5, 'B'),
  faceMask: T('Face mask', 15, 'AB', { first: true, personal: true }),
  horseCollar: T('Horse collar tackle', 15, 'B', { first: true, personal: true }),
  unnecessary: T('Unnecessary roughness', 15, 'AB', { first: true, personal: true }),
  blockBack: T('Illegal block in the back', 10, 'AB', { first: true }),
  kickCatch: T('Interference with the catch', 15, 'A'),
};

const half = (room, yards) => Math.min(yards, room / 2);           // never more than half the distance (14-2-1)
const back = (a, y) => a - half(a, y);
const up = (a, y) => a + half(100 - a, y);
const own = (a) => 100 - a;
const line = (spot) => Math.min(100, spot + 10);
const ball = (team, spot, extra) => ({ next: 'scrimmage', team, spot, down: 1, line: line(spot), points: [0, 0], score: null, turnover: null, first: false, clock: 'snap', ...extra });

/**
 * The choices after a foul p = { foul, by: 'A'|'B', a, when } where a is the spot of the foul on A's ruler and
 * when = 'dead' (before the snap) 'snap' 'pass' (until the pass is caught or falls) 'run' 'kick' 'return' 'after'.
 * Returns [{ id, label, n }]; the first is always to decline, and n is a ruling as in rules.js.
 */
export function enforce(s, f, p) {
  const F = FOULS[p.foul], Y = F.yards, byA = p.by === 'A', d = f ? settle(s, f) : null, out = [];
  const add = (id, label, n) => { if (n) out.push({ id, label, n: { ...n, penalty: p.foul } }); };
  if (d) out.push({ id: 'decline', label: 'Decline', n: d });

  // the same down again from spot a, or a first down if the ball is past the line
  const again = (a, { first = false, lod = false } = {}) => {
    if (s.kind === 'try') return { next: 'try', team: 'A', spot: a, down: 0, line: 100, points: [0, 0], score: null, turnover: null, first: false, clock: 'snap', retry: true };
    if (isFree(s.kind)) return { next: s.kind === 'safetykick' ? 'safetykick' : 'kickoff', team: 'A', spot: a, down: 0, line: 0, points: [0, 0], score: null, turnover: null, first: false, clock: 'snap', rekick: true };
    if (first || a >= s.line - 1e-6) return ball('A', a, { first: true });
    const down = s.down + (lod ? 1 : 0);
    return down > 4 ? ball('B', own(a), { turnover: 'DOWNS' }) : ball('A', a, { down, line: s.line });
  };

  if (F.dead || p.when === 'dead') { add('accept', `${Y} yards`, again(byA ? back(s.spot, Y) : up(s.spot, Y), { first: !byA && F.first })); return out.filter((o) => o.id !== 'decline' || !F.dead); }
  if (p.when === 'after') { // continuing action: the down counts, the yards are added where the ball is next played
    if (d.next !== 'scrimmage') { out.length = 0; add('accept', `${Y} yards on the kickoff`, { ...d, carry: { by: p.by, yards: Y } }); return out; }
    const a = d.team === 'A' ? d.spot : own(d.spot), at = byA ? back(a, Y) : up(a, Y), firstA = d.team === 'A' && !byA;
    out.length = 0;
    add('accept', `${Y} yards`, d.team === 'A' ? { ...d, spot: at, ...(firstA || d.first ? { down: 1, line: line(at), first: true } : at >= d.line ? { down: 1, line: line(at), first: true } : {}) } : { ...d, spot: own(at), line: line(own(at)) });
    return out;
  }

  const scored = d.points[0] || d.points[1];
  if (s.kind === 'try') {
    if (byA) add('accept', 'Try again', d.points[0] ? again(back(s.spot, Y)) : null);
    else add('accept', 'Try again', d.points[0] ? null : again(up(s.spot, F.spot ? 1 : Y)));
    if (!byA && d.points[0] && F.personal) add('carry', `${Y} yards on the kickoff`, { ...d, carry: { by: 'B', yards: Y } });
    return out;
  }

  if (p.when === 'return') { // the receiving or intercepting team has the ball: b is its own ruler
    if (d.team === 'B' && d.next === 'scrimmage' || d.score) {
      const end = own(clampA(f.a)), spot = own(clampA(p.a));
      if (!byA) { // three and one: from the foul if it was behind the end of the run (14-3-6)
        const basis = f.a > 100 - 0.3 ? Math.min(d.spot ?? BOOK.touchback, spot) : Math.min(end, spot);
        if (d.score && d.points[1] === 0) return out;
        const b = basis - half(basis, Y); add('accept', `${Y} yards from the spot`, ball('B', Math.max(0.5, b), { turnover: d.turnover ?? 'INT' }));
      } else if (d.points[1]) { if (F.personal) add('carry', `${Y} yards on the kickoff`, { ...d, carry: { by: 'A', yards: Y } }); }
      else { const b = d.spot + half(100 - d.spot, Y); add('accept', `${Y} yards added on`, { ...d, spot: b, line: line(b) }); }
    }
    return out;
  }

  if (isFree(s.kind)) {
    if (byA) { add('rekick', 'Kick again', again(s.spot - Y)); if (d.team === 'B' && d.next === 'scrimmage') { const b = d.spot + half(100 - d.spot, Y); add('accept', `${Y} yards added on`, { ...d, spot: b, line: line(b) }); } }
    else if (d.team === 'B') { const basis = Math.min(d.spot, own(clampA(p.a))), b = Math.max(0.5, basis - half(basis, Y)); add('accept', `${Y} yards`, { ...d, spot: b, line: line(b) }); }
    return out;
  }

  if (p.when === 'kick' && s.kind === 'punt') {
    if (byA) { // kick it again from farther back, or tack it on where the ball ended up (14-4-8)
      if (p.foul === 'kickCatch') { const b = own(p.a), c = b + half(100 - b, Y); add('accept', 'Fair catch and 15 yards', ball('B', c, { turnover: 'PUNT' })); return out; }
      if (d.team === 'B' && d.next === 'scrimmage') { const b = d.spot + half(100 - d.spot, Y); add('accept', `${Y} yards added on`, { ...d, spot: b, line: line(b) }); }
      add('rekick', 'Punt again', again(back(s.spot, Y)));
      return out;
    }
    if (p.foul !== 'roughKicker' && p.foul !== 'runKicker') { // receivers' foul once the ball is away: they keep it (3-26)
      if (d.team !== 'B' || d.next !== 'scrimmage') return out;
      const basis = Math.min(d.spot, own(clampA(p.a))), b = Math.max(0.5, basis - half(basis, Y));
      add('accept', `${Y} yards`, { ...d, spot: b, line: line(b) });
      return out;
    }
  }

  // ---- fouls on a play from scrimmage --------------------------------------------------------------------------
  if (byA) {
    if (F.lod) { // grounding: the spot of the pass, or ten yards back if that is worse; from the end zone it is a safety
      if (p.a <= 0) { add('accept', 'Safety', { next: 'safetykick', team: 'A', spot: BOOK.safetyKickFrom, down: 0, line: 0, points: [0, 2], score: 'SAFETY', turnover: null, first: false, clock: 'snap' }); return out; }
      add('accept', 'Loss of down', again(p.foul === 'grounding' ? Math.min(p.a, back(s.spot, Y)) : p.a - half(p.a, Y), { lod: true }));
      return out;
    }
    if (p.a < 0) add('safety', 'Safety', { next: 'safetykick', team: 'A', spot: BOOK.safetyKickFrom, down: 0, line: 0, points: [0, 2], score: 'SAFETY', turnover: null, first: false, clock: 'snap' });
    const from = p.when === 'run' && p.a > s.spot && f.a > s.spot ? Math.min(p.a, f.a) : s.spot; // behind the line it is always the previous spot
    add('accept', `${Y} yards`, again(back(from, Y)));
    return out;
  }
  if (F.spot) { // interference: first down where it happened, at the one if that is in the end zone (8-5)
    const a = p.a >= 100 ? (s.spot <= 98 ? 99 : s.spot + (100 - s.spot) / 2) : Math.max(p.a, s.spot);
    add('accept', 'First down at the spot', ball('A', a, { first: true }));
    return out;
  }
  if (scored && d.points[0]) { if (F.personal) { out.length = 0; add('carry', `${Y} yards on the kickoff`, { ...d, carry: { by: 'B', yards: Y } }); } return out; }
  let from = s.spot;
  const kept = !f.changed && f.poss === 'A' && f.why !== 'incomplete';
  if (p.when === 'run' && kept && f.a > s.spot) from = f.a;                          // basic spot: where the run ended
  else if (F.personal && kept) from = Math.max(s.spot, f.a);                         // roughing after a completion is added on
  add('accept', `${Y} yards`, again(up(from, Y), { first: F.first }));
  return out;
}
const clampA = (a) => Math.max(0, Math.min(100, a));

/** Two live fouls, one on each side, cancel out and the down is played again (14-5-1), unless one is minor. */
export function offset(s, f, p, q) {
  const major = (x) => FOULS[x.foul].yards >= 15, minor = (x) => { const F = FOULS[x.foul]; return F.yards === 5 && !F.first && !F.lod; };
  if (major(p) && minor(q)) return { foul: p };
  if (major(q) && minor(p)) return { foul: q };
  return { n: { next: s.kind === 'try' ? 'try' : isFree(s.kind) ? s.kind : 'scrimmage', team: 'A', spot: s.spot, down: s.down, line: s.line, points: [0, 0], score: null, turnover: null, first: false, clock: 'snap', offset: true } };
}

/** What a ruling is worth to team A, in expected points. */
export function worth(n) {
  const pts = n.points[0] - n.points[1];
  if (n.next === 'try') return pts + (n.team === 'A' ? 0.95 : -0.95) - (n.team === 'A' ? AFTER_KICKOFF : -AFTER_KICKOFF);
  if (n.next === 'kickoff') return pts + (n.team === 'A' ? -AFTER_KICKOFF : AFTER_KICKOFF);
  if (n.next === 'safetykick') return pts + (n.team === 'A' ? -1.9 : 1.9);
  const v = expectedPoints(n.down, Math.max(0.3, n.line - n.spot), 100 - n.spot);
  return pts + (n.team === 'A' ? v : -v);
}
/** The choice the offended captain makes. by = side that fouled. */
export function bestChoice(options, by) {
  let best = options[0], bv = -1e9;
  for (const o of options) { const v = worth(o.n) * (by === 'A' ? -1 : 1); if (v > bv + 1e-6) { bv = v; best = o; } }
  return best;
}
