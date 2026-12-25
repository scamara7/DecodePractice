// The compact frame the game stores: enough to rebuild a whole man, and nothing that would break when two
// motions are mixed. Trunk orientations are kept in the player's own frame (not chained bone to bone), arms
// relative to the chest, and each leg as a planted-foot description that inverse kinematics turns into bones.
import { N, B, PARENT, makePose, makeWorldPose, fk } from '../../src/anim/skeleton.js';
import { LEG, bulge } from '../../src/anim/ik.js';
import { qConj, qMul, qNorm, qCopy, qAxis, qRot } from '../../src/core/math.js';
import { F, FRAME } from '../../src/anim/library.js';

const W = makeWorldPose(), t = new Float64Array(12), v = new Float64Array(6);

/**
 * One pose (root on the player's ground point, facing +z) to a frame.
 * ground: [left, right] contact flags; curl: [left, right].
 */
export function poseToFrame(pose, ground, curl, out = new Float32Array(FRAME), o = 0) {
  fk(pose, 1, W);
  out[o + F.root] = pose.root[0]; out[o + F.root + 1] = pose.root[1]; out[o + F.root + 2] = pose.root[2];
  copyQ(out, o + F.pelvis, W.q, 0); copyQ(out, o + F.chest, W.q, B.chest * 4); copyQ(out, o + F.head, W.q, B.head * 4);
  for (let s = 0; s < 2; s++) {
    const a = o + F.arm + s * F.armSize, first = s ? B.clavicleR : B.clavicleL;
    for (let i = 0; i < 4; i++) copyQ(out, a + i * 4, pose.q, (first + i) * 4);
    out[o + F.curl + s] = curl[s];
    const l = o + F.leg + s * F.legSize, foot = LEG[s].end, toe = foot + 1;
    for (let k = 0; k < 3; k++) out[l + k] = W.p[toe * 3 + k];
    copyQ(out, l + 3, W.q, foot * 4);
    bulge(W, LEG[s], v);
    let n = Math.hypot(v[0], v[1], v[2]);
    // A straight leg has no bulge: the knee cap's own direction (the thigh's front) says where it would go.
    qRot(v, 3, W.q, LEG[s].upper * 4, 0, 0, 1);
    const w = Math.max(0, 1 - n / 0.06) * 0.06;
    for (let k = 0; k < 3; k++) v[k] += v[3 + k] * w;
    n = Math.hypot(v[0], v[1], v[2]) || 1;
    for (let k = 0; k < 3; k++) out[l + 7 + k] = v[k] / n;
    out[l + 10] = ground[s];
  }
  return out;
}
function copyQ(out, o, q, a) { const s = q[a + 3] < 0 ? -1 : 1; for (let k = 0; k < 4; k++) out[o + k] = s * q[a + k]; }

/** All quaternion offsets inside a frame. */
export const QUATS = [F.pelvis, F.chest, F.head, ...[0, 1].flatMap((s) => [0, 1, 2, 3].map((i) => F.arm + s * F.armSize + i * 4)), F.leg + 3, F.leg + F.legSize + 3];

/** Makes neighbouring frames agree in quaternion sign, so sampling is a plain linear mix. */
export function alignSigns(data, frames) {
  for (let f = 1; f < frames; f++) for (const q of QUATS) {
    const a = (f - 1) * FRAME + q, b = f * FRAME + q;
    if (data[a] * data[b] + data[a + 1] * data[b + 1] + data[a + 2] * data[b + 2] + data[a + 3] * data[b + 3] < 0) for (let k = 0; k < 4; k++) data[b + k] = -data[b + k];
  }
  return data;
}

/** Turns a whole pose about the vertical through the ground point, then shifts it. */
export function movePose(pose, yaw, x = 0, y = 0, z = 0, out = pose) {
  const c = Math.cos(yaw), s = Math.sin(yaw), px = pose.root[0], pz = pose.root[2];
  out.root[0] = px * c + pz * s + x; out.root[1] = pose.root[1] + y; out.root[2] = pz * c - px * s + z;
  qAxis(t, 0, 0, 1, 0, yaw); qMul(t, 4, t, 0, pose.q, 0);
  if (out !== pose) out.q.set(pose.q);
  qCopy(out.q, 0, t, 4);
  return out;
}
export { N, B, PARENT, makePose, makeWorldPose, fk, qConj, qNorm };
