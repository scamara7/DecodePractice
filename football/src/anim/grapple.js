// What a fight between two men makes of their bodies: which of the poses of a block a man is in and how much of each, how far
// his hips stay behind his pads, how his feet are split under him, and where his hands find the other man.
//
// Nothing here decides anything. It reads the engagement of src/sim/blocks.js (who gives ground, how good the grip is, the clash
// of hands that has just happened) and turns it into weights that motion.js mixes. Both men read the same fight, so when one of them
// wins ground the other one loses it in the same tick.
import { clamp, clamp01, damp, lerp, smoothstep } from '../core/math.js';

/** Per man. w: weight of each pose of a block; the names are poses of the motion library. */
export const HOLDS = ['engage', 'half', 'push', 'anchor', 'beaten'];
export const makeGrapple = () => ({ w: Float64Array.of(1, 0, 0, 0, 0), win: 0, side: 1, outer: 0, split: 0, feet: 0, yaw: 0, pitch: 0, roll: 0, wide: 0, off: Float64Array.of(0, 0), said: 0, stun: 0, ahead: 0.29 });

// how far his breastplate is ahead of his own hips in each of them, metres
const AHEAD = [0.29, 0.34, 0.36, 0.20, 0.10], FEET = [-0.02, -0.20, -0.30, 0.06, 0.13], SPLIT = [0.05, 0.20, 0.17, 0.10, 0.12];
const t5 = new Float64Array(5);

const opponent = (e) => { const g = e.engaged, o = g.o === e ? g.d : g.o; return o && o.p ? o : null; };

/**
 * One tick of a man in a block. slips: his own hands are busy with a move (swim, rip). Returns how far he has to sit back
 * for the pads to be where the fight has them: apart when somebody is locked out, together when somebody is run over.
 */
export function stepBlockPose(e, a, dt, slips, rips) {
  const b = a.grapple, g0 = e.engaged, h = g0.lead || g0, o = opponent(e); if (!o || !h.d || !h.o) return 0;
  const fresh = a.engage < 0.05, rusher = g0.d === e, dx = h.d.p.x - h.o.p.x, dz = h.d.p.z - h.o.p.z, l = Math.hypot(dx, dz) || 1, vn = ((h.vx || 0) * dx + (h.vz || 0) * dz) / l, grip = h.grip ?? 0.5;
  // who has the better of it, from the blocker's side; both see the same number
  let win = h.pass ? 0.9 * clamp(vn + 0.25, -1, 1) + 1.1 * (grip - 0.5) : 0.75 * vn + 1.1 * (grip - 0.42);
  if (h.burst > 0 && h.won) win -= 1.2;
  // no fight stands still: one gets an inch, then the other
  const beat = (h.t ?? a.time) * 2.9 + h.o.id * 1.7; win += 0.20 * Math.sin(beat) + 0.13 * Math.sin(beat * 2.37 + 1);
  win = clamp(win, -1, 1) * (rusher ? -1 : 1);
  const back = clamp01((rusher ? vn : -vn) / 1.3);                                        // he is being walked backwards
  const lead = rusher ? -(h.side || 1) : a.wait.near < 0 ? -1 : 1; // the shoulder next to the blocker goes in first; a pass blocker keeps his inside foot up
  if (fresh || lead !== b.side && b.w[1] < 0.25) b.side = lead;
  const T = t5; T.fill(0);
  if (rusher) { const lose = h.pass ? 0.8 * clamp01(-1.5 * win - 0.75) : 0.95 * clamp01(-1.7 * win - 1.0); T[4] = lose; T[2] = clamp01(0.30 + 0.9 * win) * (1 - lose); T[1] = (h.pass ? 0.95 : 0.8) * (1 - T[2]) * (1 - lose); T[0] = 1 - T[1] - T[2] - T[4]; }
  else if (h.pass) { T[3] = clamp01(1.1 * back + 0.5 * clamp01(-win)); T[4] = clamp01(-1.7 * win - 0.85) * (1 - 0.3 * T[3]); T[3] *= 1 - T[4]; T[2] = clamp01(0.55 * win - 0.1) * (1 - T[3] - T[4]); T[0] = 1 - T[2] - T[3] - T[4]; }
  else { T[4] = clamp01(-1.2 * win - 0.4); T[2] = clamp01(0.82 + 0.4 * win) * (1 - T[4]); T[0] = 1 - T[2] - T[4]; }
  if (slips) { T[2] *= rips ? 0.4 : 0; T[1] *= 0.3; T[0] = 1 - T[1] - T[2] - T[3] - T[4]; }
  const k = fresh ? 60 : slips ? 14 : 6.5; let ahead = 0, feet = 0, split = 0;
  for (let i = 0; i < 5; i++) { b.w[i] = damp(b.w[i], T[i], k, dt); ahead += b.w[i] * AHEAD[i]; feet += b.w[i] * FEET[i]; split += b.w[i] * SPLIT[i]; }
  const run = clamp01(1.7 - Math.hypot(e.v.x, e.v.z) / 4); feet *= run; split *= run; // carried along at a run his feet stay under him
  b.win = damp(b.win, win, fresh ? 60 : 5, dt); b.ahead = ahead; b.feet = damp(b.feet, feet, 7, dt); b.split = damp(b.split, split, 6, dt); b.wide = damp(b.wide, h.pass ? 0 : 0.055, 6, dt);
  b.outer = damp(b.outer, rusher ? smoothstep(-0.2, 0.35, -b.win) : smoothstep(0.1, -0.5, b.win), k, dt);
  // the shoulders work: turned against each other, dipping with every push
  const s = a.time * (rusher ? 4.3 : 3.7) + e.id * 2.1; b.yaw = 0.10 * Math.sin(s) + 0.05 * Math.sin(s * 1.9 + 2); b.pitch = 0.045 * Math.sin(s * 1.33 + 1); b.roll = 0.05 * Math.sin(s * 0.83 + 4);
  // a clash of hands: they come off for a moment and are thrown in again
  if (h.clash !== undefined && h.clash !== b.said) { b.said = h.clash; b.stun = 0.30; } b.stun = Math.max(0, b.stun - dt);
  // between the breastplates: arm's length when the blocker has him locked out, nothing when he is run over
  const his = o.anim && o.engaged ? o.anim.grapple.ahead : 0.25, w = rusher ? -b.win : b.win, room = h.pass ? lerp(0.32, 0.56, smoothstep(-0.7, 0.4, w)) : lerp(0.30, 0.42, smoothstep(-0.2, 0.9, Math.abs(w)));
  return clamp((room + ahead + his - Math.hypot(o.p.x - e.p.x, o.p.z - e.p.z)) * 0.5, -0.04, 0.36);
}
/** What of it is left once he is out of the block fades by itself. */
export function restBlockPose(a, dt) { const b = a.grapple; b.feet = damp(b.feet, 0, 7, dt); b.split = damp(b.split, 0, 7, dt); b.wide = damp(b.wide, 0, 6, dt); b.stun = 0; b.said = 0; }

/** How firmly hand s (0 left) holds right now, 0..1: a hand that is thrown in again is off him for a moment. */
export function handHolds(a, s) { const b = a.grapple; if (b.stun <= 0) return 1; const t = 0.30 - b.stun - (s === 0) * (b.side > 0 ? 0 : 0.05) - (s === 1) * (b.side > 0 ? 0.05 : 0); return t < 0 ? 1 : t < 0.12 ? 0.15 : 1; }
