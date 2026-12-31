// What a fight between two men makes of their bodies: which of the poses of a block a man is in and how much of each, how far
// his hips stay behind his pads, how his feet are split under him, and where his hands find the other man.
//
// Nothing here decides anything. It reads the engagement of src/sim/blocks.js (who gives ground, how good the grip is, the clash
// of hands that has just happened) and turns it into weights that motion.js mixes. Both men read the same fight, so when one of them
// wins ground the other one loses it in the same tick.
import { clamp, clamp01, damp, lerp, smoothstep } from '../core/math.js';

/** Per man. w: weight of each pose of a block; the names are poses of the motion library. */
export const HOLDS = ['engage', 'half', 'push', 'anchor', 'beaten'];
export const makeGrapple = () => ({ w: Float64Array.of(1, 0, 0, 0, 0), win: 0, side: 1, outer: 0, split: 0, feet: 0, yaw: 0, pitch: 0, roll: 0, wide: 0, off: Float64Array.of(0, 0), on: false, said: 0, stun: 0, ahead: 0.29, bout: 0, kind: -1, t: 9, way: 1, push: 0, x: 0, turn: 0, tilt: 0, nod: 0, arm: Float64Array.of(0, 0), at: new Float64Array(6) });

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
  const met = !b.on, fresh = met && a.engage < 0.05, rusher = g0.d === e, dx = h.d.p.x - h.o.p.x, dz = h.d.p.z - h.o.p.z, l = Math.hypot(dx, dz) || 1, vn = ((h.vx || 0) * dx + (h.vz || 0) * dz) / l, grip = h.grip ?? 0.5;
  // who has the better of it, from the blocker's side; both see the same number
  let win = h.pass ? 0.9 * clamp(vn + 0.25, -1, 1) + 1.1 * (grip - 0.5) : 0.75 * vn + 1.1 * (grip - 0.42);
  if (h.burst > 0 && h.won) win -= 1.2;
  // no fight stands still: one gets an inch, then the other
  const beat = (h.t ?? a.time) * 2.9 + h.o.id * 1.7; win += 0.20 * Math.sin(beat) + 0.13 * Math.sin(beat * 2.37 + 1);
  win = clamp(win, -1, 1) * (rusher ? -1 : 1);
  const back = clamp01((rusher ? vn : -vn) / 1.3);                                        // he is being walked backwards
  const lead = rusher ? -(h.side || 1) : a.wait.near < 0 ? -1 : 1; // the shoulder next to the blocker goes in first; a pass blocker keeps his inside foot up
  if (fresh || lead !== b.side && b.w[1] < 0.25) b.side = lead; b.on = true;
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
  trade(b, h, rusher, dt);
  // a clash of hands: they come off for a moment and are thrown in again
  if (h.clash !== undefined && h.clash !== b.said) { b.said = h.clash; b.stun = 0.30; } b.stun = Math.max(0, b.stun - dt);
  // between the breastplates: arm's length when the blocker has him locked out, nothing when he is run over
  const his = o.anim && o.engaged ? o.anim.grapple.ahead : 0.25, w = rusher ? -b.win : b.win, room = h.pass ? lerp(0.32, 0.56, smoothstep(-0.7, 0.4, w)) : lerp(0.30, 0.42, smoothstep(-0.2, 0.9, Math.abs(w)));
  return clamp((room + ahead + his - Math.hypot(o.p.x - e.p.x, o.p.z - e.p.z)) * 0.5, -0.04, 0.36);
}
const pulse = (t, a, b, c, d) => smoothstep(a, b, t) * (1 - smoothstep(c, d, t)), put = (b, s, k, x, y, z) => { const i = s * 3; b.arm[s] = k; b.at[i] = x; b.at[i + 1] = y; b.at[i + 2] = z; };
/**
 * The exchanges inside a block. Every two thirds of a second or so the simulation lets the hands clash; mostly nothing comes of it, but one sees
 * it: the blocker pulls his hands back and punches (0), the rusher chops at the outside hand and leans that way (1), somebody drops his pads and
 * drives (2), the rusher steps one way and goes the other (3). Both men read the same bout, so what one does the other one feels. Hands: metres from his shoulders.
 */
function trade(b, h, rusher, dt) {
  const T = h.t ?? 0, since = T - (h.clash ?? -9), key = since >= 0 && since < 1 ? h.clash : Math.floor(T * 1.2 + h.o.id * 0.37);
  if (key !== b.bout) { b.bout = key; b.t = 0; const r = Math.sin(key * 127.1 + h.o.id * 311.7 + h.d.id * 74.7) * 43758.5453, k = r - Math.floor(r); b.kind = h.pass ? k < 0.3 ? 0 : k < 0.62 ? 1 : k < 0.8 ? 2 : 3 : k < 0.3 ? 0 : k < 0.5 ? 1 : 2; b.way = h.side || 1; }
  b.t += dt; const t = b.t, on = h.d.act && h.d.act.t < 0.7 ? 0 : 1, S = b.way, left = S > 0 ? 0 : 1; let push = 0, x = 0, turn = 0, tilt = 0, nod = 0; b.arm[0] = b.arm[1] = 0;
  if (!on) b.t = 9; // a real move is under way: that one shows itself
  else if (b.kind === 0) {
    if (rusher) { push = -1.5 * pulse(t, 0.14, 0.22, 0.30, 0.62); nod = -0.36 * pulse(t, 0.14, 0.21, 0.24, 0.45); turn = 0.14 * S * push; }
    else { const k = 1 - smoothstep(0.10, 0.16, t); push = 1.5 * pulse(t, 0.09, 0.18, 0.28, 0.6) - 0.9 * pulse(t, 0, 0.06, 0.08, 0.14); for (let s = 0; s < 2; s++) put(b, s, k * smoothstep(0, 0.04, t), s ? -0.17 : 0.17, -0.20, 0.17); }
  } else if (b.kind === 1) {
    if (rusher) {
      const up = smoothstep(0, 0.10, t), cut = smoothstep(0.11, 0.22, t); put(b, left, 1 - smoothstep(0.32, 0.42, t), S * lerp(lerp(0.12, 0.30, up), -0.06, cut), lerp(lerp(-0.05, 0.36, up), -0.34, cut), lerp(lerp(0.36, 0.22, up), 0.46, cut));
      turn = S * (0.28 * pulse(t, 0, 0.10, 0.11, 0.2) - 0.52 * pulse(t, 0.11, 0.25, 0.36, 0.72)); tilt = S * 0.27 * pulse(t, 0.12, 0.26, 0.38, 0.76); x = S * 0.16 * pulse(t, 0.14, 0.34, 0.48, 0.9); push = 0.5 * pulse(t, 0.12, 0.24, 0.3, 0.6);
    } else { put(b, left ? 0 : 1, pulse(t, 0.17, 0.22, 0.36, 0.44), S * -0.10, -0.36, 0.34); turn = S * 0.36 * pulse(t, 0.18, 0.28, 0.38, 0.72); tilt = -S * 0.15 * pulse(t, 0.18, 0.28, 0.38, 0.72); x = -S * 0.15 * pulse(t, 0.22, 0.42, 0.54, 0.95); push = -0.4 * pulse(t, 0.18, 0.28, 0.32, 0.6); }
  } else if (b.kind === 2) push = (rusher === !!h.pass ? 1 : -1) * 1.6 * pulse(t, rusher === !!h.pass ? 0.04 : 0.12, 0.22, 0.42, 0.75);
  else { const l = rusher ? 0 : 0.07, w = rusher ? S : -S, a1 = pulse(t, l, 0.13 + l, 0.15 + l, 0.3 + l), a2 = pulse(t, 0.17 + l, 0.36 + l, 0.48 + l, 0.85); x = w * (0.17 * a2 - 0.13 * a1); turn = w * (0.40 * a2 - 0.26 * a1); tilt = w * (0.16 * a1 - 0.21 * a2); push = 0.35 * (rusher ? a2 : -a2); }
  const q = 1 - Math.exp(-24 * dt); b.push = push; b.x += (x - b.x) * q; b.turn += (turn - b.turn) * q; b.tilt += (tilt - b.tilt) * q; b.nod += (nod - b.nod) * q; // a new bout may begin in the middle of the last one
}

/**
 * The last steps before the clash. The hands wait beside his chest and are thrown at the other man's breastplate a tenth of a second before the
 * pads would meet; he comes in with his hips under him instead of diving at him head first, one shoulder ahead if he is the one who wants to get past. T: seconds left.
 */
export function stepApproach(e, a, o, T, dt) {
  const b = a.grapple, x = o.p.x - e.p.x, z = o.p.z - e.p.z, D = Math.hypot(x, z) || 1, across = (x * Math.cos(e.yaw) - z * Math.sin(e.yaw)) / D, blocks = !!e.block && e.block.on === o.id, pass = blocks && e.block.kind === 'pass', out = 1 - smoothstep(0.06, 0.20, T); b.on = false;
  if (a.clash < 0.1 || Math.abs(across) > 0.25) b.side = blocks ? a.wait.near < 0 ? -1 : 1 : across > 0 ? -1 : 1; // (he goes in with the shoulder that is next to the man)
  const w = t5; w.fill(0); if (blocks) { w[2] = pass ? 0 : 0.7; w[0] = 1 - w[2]; } else { w[1] = 0.55; w[0] = 0.45; } let ahead = 0; const k = a.engage < 0.05 ? 60 : 14; for (let i = 0; i < 5; i++) { b.w[i] = damp(b.w[i], w[i], k, dt); ahead += b.w[i] * AHEAD[i]; }
  b.ahead = ahead; b.win = damp(b.win, 0, 9, dt); b.outer = damp(b.outer, blocks ? 0 : 0.5, 9, dt); b.feet = damp(b.feet, 0, 7, dt); b.split = damp(b.split, 0, 7, dt); b.wide = damp(b.wide, 0, 6, dt); b.push = b.nod = 0; b.t = 9; b.stun = 0; b.said = 0;
  for (let s = 0; s < 2; s++) put(b, s, 1 - out, s ? -0.19 : 0.19, -0.27, 0.13);
  const his = o.anim && o.anim.clash > 0.3 || o.engaged ? o.anim.grapple.ahead : 0.25; return clamp((0.34 + ahead + his - D) * 0.5, -0.04, 0.30);
}

/** What of it is left once he is out of the block fades by itself. */
export function restBlockPose(a, dt) { const b = a.grapple; b.on = false; b.arm[0] = b.arm[1] = 0; b.push = b.nod = 0; b.t = 9; b.feet = damp(b.feet, 0, 7, dt); b.split = damp(b.split, 0, 7, dt); b.wide = damp(b.wide, 0, 6, dt); b.stun = 0; b.said = 0; }

/** How firmly hand s (0 left) holds right now, 0..1: a hand that is thrown in again is off him for a moment. */
export function handHolds(a, s) { const b = a.grapple; if (b.stun <= 0) return 1; const t = 0.30 - b.stun - (s === 0) * (b.side > 0 ? 0 : 0.05) - (s === 1) * (b.side > 0 ? 0.05 : 0); return t < 0 ? 1 : t < 0.12 ? 0.15 : 1; }
