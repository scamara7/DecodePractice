// Two-bone inverse kinematics on world poses, shared by the runtime and the motion pipeline.
//
// A limb is a hinge: the upper and the lower bone always bend in one plane, and both bones take
// their twist from that plane. That is what keeps knees and elbows from wringing or popping.
import { OFFSET, B } from './skeleton.js';
import { qConj, qFromAxes, qMul } from '../core/math.js';

const len = (b) => Math.hypot(OFFSET[b * 3], OFFSET[b * 3 + 1], OFFSET[b * 3 + 2]);

/** Quaternion of the frame whose x axis is d and whose y axis is h made square to d. */
function frame(out, o, dx, dy, dz, hx, hy, hz) {
  const k = dx * hx + dy * hy + dz * hz;
  hx -= k * dx; hy -= k * dy; hz -= k * dz;
  const l = Math.sqrt(hx * hx + hy * hy + hz * hz) || 1; hx /= l; hy /= l; hz /= l;
  qFromAxes(out, o, dx, dy, dz, hx, hy, hz, dy * hz - dz * hy, dz * hx - dx * hz, dx * hy - dy * hx);
}

function limb(upper, lower, end, hx, hy, hz) {
  const rest = new Float64Array(8), t = new Float64Array(8);
  for (const [k, bone] of [[0, lower], [4, end]]) {
    const o = bone * 3, l = len(bone);
    frame(t, k, OFFSET[o] / l, OFFSET[o + 1] / l, OFFSET[o + 2] / l, hx, hy, hz);
    qConj(rest, k, t, k);
  }
  return { upper, lower, end, l1: len(lower), l2: len(end), rest };
}
/** Limbs by index: LEG[0] left, LEG[1] right; the hinge axis is the rest-pose axis the joint flexes about. */
export const LEG = [limb(B.thighL, B.shinL, B.footL, 1, 0, 0), limb(B.thighR, B.shinR, B.footR, 1, 0, 0)];
export const ARM = [limb(B.upperArmL, B.forearmL, B.handL, 0, -1, 0), limb(B.upperArmR, B.forearmR, B.handR, 0, 1, 0)];

const q = new Float64Array(8);

/**
 * Bends limb L so that its end joint reaches (tx,ty,tz), with the middle joint pushed toward (px,py,pz).
 * Writes world rotations of both bones and world positions of the middle and end joint into W.
 * soft: fraction of the full length at which the limb starts to resist straightening (1 = no limit).
 * Returns how far the target lies as a fraction of the limb's length.
 */
export function solveLimb(W, L, tx, ty, tz, px, py, pz, soft = 0.992) {
  const a = L.upper * 3, s = W.scale, l1 = L.l1 * s, l2 = L.l2 * s, P = W.p, Q = W.q;
  const ax = P[a], ay = P[a + 1], az = P[a + 2];
  let ux = tx - ax, uy = ty - ay, uz = tz - az;
  let d = Math.sqrt(ux * ux + uy * uy + uz * uz) || 1e-6;
  ux /= d; uy /= d; uz /= d;
  const full = l1 + l2, reach = d / full;
  // Ease into full extension instead of snapping straight: beyond `soft` the last bit is approached slowly.
  const lim = full * soft;
  if (d > lim) { const room = full * 0.9995 - lim; d = lim + room * (1 - Math.exp(-(d - lim) / (room * 3))); }
  const min = Math.abs(l1 - l2) + full * 0.12; if (d < min) d = min;
  let c = (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d); if (c > 1) c = 1; else if (c < -1) c = -1;
  const sn = Math.sqrt(1 - c * c);
  let k = px * ux + py * uy + pz * uz;
  let vx = px - k * ux, vy = py - k * uy, vz = pz - k * uz;
  let l = Math.sqrt(vx * vx + vy * vy + vz * vz);
  if (l < 1e-4) { vx = -uy; vy = ux; vz = 0; l = Math.sqrt(vx * vx + vy * vy) || 1; }
  vx /= l; vy /= l; vz /= l;
  const mx = ux * c + vx * sn, my = uy * c + vy * sn, mz = uz * c + vz * sn; // upper bone direction
  const m = L.lower * 3, e = L.end * 3;
  P[m] = ax + mx * l1; P[m + 1] = ay + my * l1; P[m + 2] = az + mz * l1;
  P[e] = ax + ux * d; P[e + 1] = ay + uy * d; P[e + 2] = az + uz * d;
  const sx = (P[e] - P[m]) / l2, sy = (P[e + 1] - P[m + 1]) / l2, sz = (P[e + 2] - P[m + 2]) / l2;
  const hx = vy * uz - vz * uy, hy = vz * ux - vx * uz, hz = vx * uy - vy * ux;
  frame(q, 0, mx, my, mz, hx, hy, hz);
  qMul(Q, L.upper * 4, q, 0, L.rest, 0);
  frame(q, 0, sx, sy, sz, hx, hy, hz);
  qMul(Q, L.lower * 4, q, 0, L.rest, 4);
  return reach;
}

/** The direction the middle joint currently bulges toward, not normalised: short when the limb is straight. */
export function bulge(W, L, out) {
  const P = W.p, a = L.upper * 3, m = L.lower * 3, e = L.end * 3;
  let ux = P[e] - P[a], uy = P[e + 1] - P[a + 1], uz = P[e + 2] - P[a + 2];
  const d = Math.sqrt(ux * ux + uy * uy + uz * uz) || 1; ux /= d; uy /= d; uz /= d;
  const x = P[m] - P[a], y = P[m + 1] - P[a + 1], z = P[m + 2] - P[a + 2], k = x * ux + y * uy + z * uz;
  out[0] = x - k * ux; out[1] = y - k * uy; out[2] = z - k * uz;
  return out;
}

export const legLength = (scale) => (LEG[0].l1 + LEG[0].l2) * scale;
export const armLength = (scale) => (ARM[0].l1 + ARM[0].l2) * scale;
export { frame as frameQuat };
