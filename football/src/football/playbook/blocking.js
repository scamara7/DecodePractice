// Who blocks whom. Written the way a line coach teaches it: count the front, cover the down linemen first, double-team
// where two of ours touch one of theirs, then climb to the linebackers.
//
// Every blocker gets e.ai.job:
//   { man, help, until, pull, lead, wall }
//   man   id of the defender he ends up on          help  id of the down lineman he doubles before he climbs
//   until seconds after the snap when he climbs      pull  way-points (yards, play space) he runs before he blocks
//   lead  true: first defender in the hole           push  { u, d } the way he wants to move his man (play space, unit)
import { YD } from '../../core/units.js';

const DOWN_LINE = new Set(['DE1', 'DE2', 'DT1', 'DT2', 'NT']);
const unit = (u, d) => { const l = Math.hypot(u, d) || 1; return { u: u / l, d: d / l }; };

/** Cheapest pairing of two lists sorted left to right that never crosses. cost(a, b), at most min(n, m) pairs. */
export function pairUp(A, B, cost) {
  const n = A.length, m = B.length, M = Array.from({ length: n + 1 }, () => new Float64Array(m + 1)), W = Array.from({ length: n + 1 }, () => new Uint8Array(m + 1)), SKIP = 6;
  for (let i = 1; i <= n; i++) M[i][0] = i * SKIP; for (let j = 1; j <= m; j++) M[0][j] = j * SKIP;
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) {
    const a = M[i - 1][j - 1] + cost(A[i - 1], B[j - 1]), b = M[i - 1][j] + SKIP, c = M[i][j - 1] + SKIP;
    if (a <= b && a <= c) { M[i][j] = a; W[i][j] = 0; } else if (b <= c) { M[i][j] = b; W[i][j] = 1; } else { M[i][j] = c; W[i][j] = 2; }
  }
  const out = []; let i = n, j = m; while (i > 0 && j > 0) { const w = W[i][j]; if (w === 0) { out.push([A[i - 1], B[j - 1]]); i--; j--; } else if (w === 1) i--; else j--; }
  return out.reverse();
}

/**
 * at(e) -> { u, d } in yards. by = slot -> entity. side = 1 when the play goes to the offense's right.
 * Returns the man who is left alone on purpose when the quarterback has an option (ai/options.js), else null.
 */
export function blockRun(off, by, at, side) {
  const spot = new Map(), u = (e) => spot.get(e).u, d = (e) => spot.get(e).d; for (const s in by) { const q = at(by[s]); spot.set(by[s], { u: q.u, d: q.d }); }
  const L2R = (a, b) => u(a) - u(b), line = ['LT', 'LG', 'C', 'RG', 'RT'].map((s) => by[s]), front = Object.values(by).filter((e) => e.side === 'D');
  let down = front.filter((e) => DOWN_LINE.has(e.slot) && d(e) < 2 || d(e) < 1.6 && Math.abs(u(e)) < 8 && e.assign && e.assign.do === 'rush').sort(L2R);
  // tight ends next to the tackles block with the line; te is the one the play goes to
  const tight = ['X', 'Y', 'Z', 'H'].map((s) => by[s]).filter((e) => e && e.side === 'O' && e.pos !== 'WR' && d(e) > -2.6 && Math.abs(u(e)) < 7.4), scheme = off.scheme, hole = (off.hole ?? 1) * side;
  const te = tight.filter((e) => Math.sign(u(e)) === side).sort((a, b) => Math.abs(u(a)) - Math.abs(u(b)))[0] || null, back = tight.find((e) => Math.sign(u(e)) !== side) || null, fb = by.H && d(by.H) < -2.6 && Math.abs(u(by.H)) < 4 ? by.H : null;
  const key = keyMan(off.option), box = front.filter((e) => e !== key && !down.includes(e) && d(e) < 9 && Math.abs(u(e)) < 9.5).sort((a, b) => (Math.abs(u(a) - hole) + d(a) * 0.6) - (Math.abs(u(b) - hole) + d(b) * 0.6));
  if (key) down = down.filter((e) => e !== key);
  for (const e of [...line, ...tight, fb].filter(Boolean)) e.ai.job = { man: undefined, help: undefined, until: 0, pull: null, lead: false, push: unit(side * 0.3, 1) };
  const shift = scheme === 'toss' ? 1.3 : scheme === 'outsideZone' ? 0.95 : scheme === 'insideZone' || scheme === 'split' ? 0.45 : scheme === 'duo' ? 0.1 : 0;
  let men = [...line, ...tight].sort(L2R);

  if (scheme === 'power' || scheme === 'counter') {
    // down blocks to the near side, the end man on the line is left for somebody who comes from the other side: the fullback
    // on power, with the guard leading through; the guard on counter, with the tight end leading through
    const guard = by[side > 0 ? 'LG' : 'RG'], end = side > 0 ? down[down.length - 1] : down[0], outer = te, kick = scheme === 'power' ? fb : guard, lead = scheme === 'power' ? guard : back || fb;
    if (kick && end) kick.ai.job = { man: end.id, pull: kick === fb ? [{ u: u(end) - side * 1.3, d: -1.6 }] : [{ u: u(kick) + side * 1.2, d: -2.2 }, { u: u(end) - side * 1.7, d: -1.4 }], push: unit(side, 0.35), until: 0 };
    if (lead) lead.ai.job = { man: undefined, lead: true, until: 0, pull: lead === guard ? [{ u: u(guard) + side * 1.2, d: -2.0 }, { u: hole - side * 0.1, d: -1.5 }, { u: hole, d: 1.0 }] : [{ u: u(lead) + side * 1.5, d: -2.7 }, { u: hole - side * 1.6, d: -2.4 }, { u: hole, d: 0.8 }], push: unit(side * -0.2, 1) };
    men = men.filter((e) => e !== kick && e !== lead); const rest = down.filter((e) => !kick || e !== end), far = tight.filter((e) => Math.sign(u(e)) === side && e !== outer);
    // down blocks: aim one man inside
    assign(men.filter((e) => e !== outer && !far.includes(e)), rest, (o, x) => Math.abs(u(o) - side * 1.0 - u(x)), unit(-side * 0.75, 0.65));
    if (outer) outer.ai.job = { man: linebacker(1), help: rest.length ? closest(outer, rest).id : undefined, until: 0.9, push: unit(-side * 0.7, 0.7), lead: false, pull: null };
    for (const e of far) e.ai.job = { man: linebacker(2), help: undefined, until: 0, push: unit(side * 0.4, 0.9), lead: false, pull: null };
    climb(men.filter((e) => e !== outer && !far.includes(e))); return;
  }
  if (scheme === 'split' && te) { // the tight end comes back across behind the line and kicks out the man on the back side
    const end = side > 0 ? down[0] : down[down.length - 1]; men = men.filter((e) => e !== te);
    te.ai.job = { man: end.id, pull: [{ u: u(te) - side * 1.6, d: -2.3 }, { u: u(end) + side * 2.0, d: -1.9 }], push: unit(-side, 0.4), until: 0 }; const rest = down.filter((e) => e !== end);
    assign(men, rest, (o, x) => Math.abs(u(o) + side * shift - u(x)), unit(side * 0.35, 1)); climb(men); return;
  }
  const push = scheme === 'toss' ? unit(side * 0.9, 0.45) : scheme === 'outsideZone' ? unit(side * 0.75, 0.6) : scheme === 'insideZone' ? unit(side * 0.35, 1) : unit(0, 1);
  assign(men, down, (o, x) => Math.abs(u(o) + side * shift - u(x)) + (DOWN_LINE.has(x.slot) ? 0 : 0.6), push);
  climb(men);
  if (fb) fb.ai.job = { man: undefined, lead: true, until: 0, pull: [{ u: hole, d: scheme === 'sneak' ? -2.4 : -1.4 }], push: unit(side * 0.2, 1) };
  return key;

  /** The end on the back side, the linebacker on the back side, or the man between the box and the slot. */
  function keyMan(o) {
    if (!o) return null; if (o.key === 'end') return down.filter((e) => u(e) * side < -2.2).sort((a, b) => u(a) * side - u(b) * side)[0] || null;
    const at0 = o.key === 'slot' ? { u: (by.H ? u(by.H) * side : 8) - 2.5, d: 5 } : { u: -2.6, d: 4.6 };
    return front.filter((e) => !down.includes(e) && d(e) < 9.5 && !(e.assign && e.assign.do === 'rush') && !/^CB[12]$/.test(e.slot)).sort((a, b) => Math.hypot(u(a) * side - at0.u, d(a) - at0.d) - Math.hypot(u(b) * side - at0.u, d(b) - at0.d))[0] || null;
  }

  function assign(ours, theirs, cost, dir) { for (const [o, x] of pairUp(ours, theirs, cost)) { o.ai.job.man = x.id; const over = scheme === 'draw' ? (u(x) - hole || 1) * 9 : u(x) - (u(o) + side * 0.35); // on a draw out of the way, to whichever side he is on
    o.ai.job.push = Math.abs(over) > 0.5 && scheme !== 'outsideZone' && scheme !== 'toss' && scheme !== 'power' && scheme !== 'counter' ? unit(Math.sign(over) * 0.8, 0.7) : dir; } }
  function closest(o, list) { return [...list].sort((a, b) => Math.abs(u(a) - u(o)) - Math.abs(u(b) - u(o)))[0]; }
  function linebacker(i) { return box[i] ? box[i].id : box[0] ? box[0].id : undefined; }
  /** The free ones: hip to hip on the nearest down lineman first, then up to a linebacker. */
  function climb(ours) {
    const free = ours.filter((o) => o.ai.job.man === undefined).sort(L2R), lbs = box.slice(0, Math.max(free.length, 1)).sort(L2R);
    for (const [o, x] of pairUp(free, lbs, (a, b) => 0.4 * Math.abs(u(a) + side * shift - u(b)))) o.ai.job.man = x.id;
    for (const o of free) {
      const near = closest(o, down); if (near && Math.abs(u(near) - u(o)) < 2.3 && d(near) < 2) { o.ai.job.help = near.id; o.ai.job.until = scheme === 'duo' ? 0.95 : scheme === 'draw' ? 1.1 : scheme === 'sneak' ? 2 : 0.62; }
      if (o.ai.job.man === undefined) o.ai.job.lead = true;
    }
  }
}
export const inYards = (p) => ({ u: p.u / YD, d: p.d / YD });
