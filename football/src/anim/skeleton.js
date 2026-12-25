// Skeleton tables and forward kinematics. Pure JS: used headless by the simulation as well as on screen.
import { BONES, TIPS, REF_HEIGHT } from './skeleton-data.js';
import { qMul, qRot, qIdent, qCopy, qConj, qNorm, qSet } from '../core/math.js';

export { REF_HEIGHT };
export const N = BONES.length;
export const NAMES = BONES.map((b) => b[0]);
/** Bone index by name: B.head, B.handL ... */
export const B = Object.freeze(Object.fromEntries(NAMES.map((n, i) => [n, i])));
export const PARENT = Int8Array.from(BONES.map((b) => (b[1] === null ? -1 : B[b[1]])));
/** Rest world position of every joint, N*3. */
export const REST = Float32Array.from(BONES.flatMap((b) => b[2]));
/** Rest offset from the parent joint, N*3. */
export const OFFSET = new Float32Array(N * 3);
for (let i = 0; i < N; i++) {
  const p = PARENT[i];
  for (let k = 0; k < 3; k++) OFFSET[i * 3 + k] = REST[i * 3 + k] - (p < 0 ? 0 : REST[p * 3 + k]);
}
for (let i = 0; i < N; i++) if (PARENT[i] >= i) throw new Error('parents must come before children');

export const TIP = Object.fromEntries(Object.entries(TIPS).map(([k, [b, o]]) => [k, { bone: B[b], off: o }]));

/** Mirror map: bone index of the opposite side (self for the centre line). */
export const MIRROR = Int8Array.from(NAMES.map((n) => {
  if (n.endsWith('L')) return B[n.slice(0, -1) + 'R'];
  if (n.endsWith('R')) return B[n.slice(0, -1) + 'L'];
  return B[n];
}));

/**
 * A pose: hips world position plus one quaternion per bone. q[0] (hips) is a WORLD rotation and so
 * already contains the player's heading; all others are local to the parent.
 */
export function makePose() {
  const p = { root: new Float32Array([0, REST[1], 0]), q: new Float32Array(N * 4) };
  for (let i = 0; i < N; i++) qIdent(p.q, i * 4);
  return p;
}
export function copyPose(out, a) { out.root.set(a.root); out.q.set(a.q); return out; }

/** World transforms of every joint. */
export function makeWorldPose() { return { p: new Float32Array(N * 3), q: new Float32Array(N * 4), scale: 1 }; }

/** Forward kinematics. scale = player height / REF_HEIGHT. */
export function fk(pose, scale, W) {
  W.scale = scale;
  W.p[0] = pose.root[0]; W.p[1] = pose.root[1]; W.p[2] = pose.root[2];
  qCopy(W.q, 0, pose.q, 0);
  for (let i = 1; i < N; i++) {
    const p = PARENT[i], p3 = p * 3, p4 = p * 4, i3 = i * 3, i4 = i * 4;
    qMul(W.q, i4, W.q, p4, pose.q, i4);
    qRot(W.p, i3, W.q, p4, OFFSET[i3] * scale, OFFSET[i3 + 1] * scale, OFFSET[i3 + 2] * scale);
    W.p[i3] += W.p[p3]; W.p[i3 + 1] += W.p[p3 + 1]; W.p[i3 + 2] += W.p[p3 + 2];
  }
  return W;
}

/** World position of a named tip (see skeleton-data TIPS). out is a 3-array. */
export function tipWorld(W, tip, out, oo = 0) {
  const b = tip.bone, s = W.scale;
  qRot(out, oo, W.q, b * 4, tip.off[0] * s, tip.off[1] * s, tip.off[2] * s);
  out[oo] += W.p[b * 3]; out[oo + 1] += W.p[b * 3 + 1]; out[oo + 2] += W.p[b * 3 + 2];
  return out;
}

const _t = new Float32Array(8);
/** Turn world bone rotations back into a pose (inverse of the rotation half of fk). */
export function poseFromWorld(W, pose) {
  pose.root[0] = W.p[0]; pose.root[1] = W.p[1]; pose.root[2] = W.p[2];
  qCopy(pose.q, 0, W.q, 0);
  for (let i = 1; i < N; i++) {
    qConj(_t, 0, W.q, PARENT[i] * 4);
    qMul(pose.q, i * 4, _t, 0, W.q, i * 4);
    qNorm(pose.q, i * 4);
  }
  return pose;
}

/** Mirror a pose left to right (across the character's own midline; root position is left alone). */
export function mirrorPose(out, a) {
  for (let i = 0; i < N; i++) {
    const m = MIRROR[i] * 4, o = i * 4;
    qSet(out.q, o, a.q[m], -a.q[m + 1], -a.q[m + 2], a.q[m + 3]);
  }
  out.root.set(a.root);
  return out;
}
