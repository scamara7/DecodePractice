// From 28 skeleton bones to the 45 the athlete mesh is bound to. The extra ones are worked out every frame from the
// skeleton: half-way bones keep elbows, knees and hips full when they bend, twist bones spread the roll of a forearm
// and an upper arm along their length, and the shoulder pads ride between the chest and the shoulder blades.
// tools/model/weights.py has the same list in the same order; the file format carries the names so a mismatch is caught.
import { N, B, fk, makePose, makeWorldPose } from '../anim/skeleton.js';
import { qMul, qConj, qNlerp, qNorm } from '../core/math.js';

export const HELPERS = ['elbowL', 'elbowR', 'kneeL', 'kneeR', 'hipL', 'hipR', 'fore1L', 'fore1R', 'fore2L', 'fore2R',
  'arm0L', 'arm0R', 'arm1L', 'arm1R', 'padL', 'padR', 'towel'];
export const BONES = N + HELPERS.length;
/** Texels of the bone texture used by one person: three rows of a 3x4 matrix per bone. */
export const TEXELS = BONES * 3;

const H = Object.fromEntries(HELPERS.map((n, i) => [n, N + i]));
const SIDES = ['L', 'R'].map((s) => ({
  clav: B['clavicle' + s], arm: B['upperArm' + s], fore: B['forearm' + s], hand: B['hand' + s], thigh: B['thigh' + s], shin: B['shin' + s],
  elbow: H['elbow' + s], knee: H['knee' + s], hip: H['hip' + s], fore1: H['fore1' + s], fore2: H['fore2' + s], arm0: H['arm0' + s], arm1: H['arm1' + s], pad: H['pad' + s],
}));

const ID = new Float32Array([0, 0, 0, 1]);
const t = new Float32Array(16);

/** Splits q (at 0 in t) into twist about x, written at tw. swing = q * conj(twist). */
function twistX(q, o, out, oo) {
  const l = Math.hypot(q[o], q[o + 3]);
  if (l < 1e-6) { out.set(ID, oo); return; }
  const s = q[o + 3] < 0 ? -1 / l : 1 / l;
  out[oo] = q[o] * s; out[oo + 1] = 0; out[oo + 2] = 0; out[oo + 3] = q[o + 3] * s;
}

/** Fills rot (BONES*4) and pos (BONES*3) from a world pose. Lengths in pos are world metres. */
function solve(W, rot, pos) {
  const q = W.q, p = W.p;
  rot.set(q.length === N * 4 ? q : q.subarray(0, N * 4)); pos.set(p.length === N * 3 ? p : p.subarray(0, N * 3));
  const at = (h, joint) => { pos[h * 3] = p[joint * 3]; pos[h * 3 + 1] = p[joint * 3 + 1]; pos[h * 3 + 2] = p[joint * 3 + 2]; };
  for (const s of SIDES) {
    qNlerp(rot, s.elbow * 4, q, s.arm * 4, q, s.fore * 4, 0.5); at(s.elbow, s.fore);
    qNlerp(rot, s.knee * 4, q, s.thigh * 4, q, s.shin * 4, 0.5); at(s.knee, s.shin);
    qNlerp(rot, s.hip * 4, q, B.hips * 4, q, s.thigh * 4, 0.5); at(s.hip, s.thigh);
    // forearm: the hand's roll about the arm, half of it near the middle, all of it at the wrist
    qConj(t, 0, q, s.fore * 4); qMul(t, 4, t, 0, q, s.hand * 4); twistX(t, 4, t, 8);
    qMul(rot, s.fore2 * 4, q, s.fore * 4, t, 8); at(s.fore2, s.fore);
    qNlerp(t, 12, ID, 0, t, 8, 0.5); qMul(rot, s.fore1 * 4, q, s.fore * 4, t, 12); at(s.fore1, s.fore);
    // upper arm: swing without the roll at the shoulder, half the roll further down
    qConj(t, 0, q, s.clav * 4); qMul(t, 4, t, 0, q, s.arm * 4); twistX(t, 4, t, 8);
    qConj(t, 12, t, 8); qMul(t, 0, t, 4, t, 12);                       // t0 = swing
    qMul(rot, s.arm0 * 4, q, s.clav * 4, t, 0); at(s.arm0, s.arm);
    qNlerp(t, 12, ID, 0, t, 8, 0.5); qMul(rot, s.arm1 * 4, rot, s.arm0 * 4, t, 12); at(s.arm1, s.arm);
    // pad: moves with the shoulder blade and rises a quarter of the way with the arm. An arm that reaches forward comes out from under it: a plate that turned with it would tear the name on his back in two
    t[1] = 0; qNlerp(t, 12, ID, 0, t, 0, 0.25); qMul(t, 4, q, s.clav * 4, t, 12);
    qNlerp(rot, s.pad * 4, q, B.chest * 4, t, 4, 0.85); at(s.pad, s.clav);
  }
  // the towel lies on his left thigh and starts as its copy: src/render/athlete.js swing() lets it hang and fly
  rot.set(q.subarray(B.thighL * 4, B.thighL * 4 + 4), H.towel * 4); at(H.towel, B.thighL);
}

export class Rig {
  /** bind: 28 local rotations of the pose the mesh was modelled in; names: bone names stored with the mesh. */
  constructor(bind, names) {
    if (names.length !== BONES || HELPERS.some((n, i) => names[N + i] !== n)) throw new Error('the athlete file was made for another skeleton');
    const pose = makePose(), W = makeWorldPose();
    bind.forEach((q, i) => pose.q.set(q, i * 4));
    fk(pose, 1, W);
    this.rot = new Float32Array(BONES * 4); this.pos = new Float32Array(BONES * 3);
    solve(W, this.rot, this.pos);
    this.invRot = new Float32Array(BONES * 4); this.bindPos = this.pos.slice();
    for (let i = 0; i < BONES; i++) { qConj(this.invRot, i * 4, this.rot, i * 4); qNorm(this.invRot, i * 4); }
    this.bindWorld = W;
  }

  /** World pose in, 3x4 skin matrices (row major) out, starting at out[o]. */
  write(W, out, o) {
    const { rot, pos, invRot, bindPos } = this, s = W.scale ?? 1;
    solve(W, rot, pos);
    for (let i = 0; i < BONES; i++, o += 12) {
      qMul(t, 0, rot, i * 4, invRot, i * 4);
      const x = t[0], y = t[1], z = t[2], w = t[3], b = i * 3;
      const m00 = (1 - 2 * (y * y + z * z)) * s, m01 = 2 * (x * y - z * w) * s, m02 = 2 * (x * z + y * w) * s;
      const m10 = 2 * (x * y + z * w) * s, m11 = (1 - 2 * (x * x + z * z)) * s, m12 = 2 * (y * z - x * w) * s;
      const m20 = 2 * (x * z - y * w) * s, m21 = 2 * (y * z + x * w) * s, m22 = (1 - 2 * (x * x + y * y)) * s;
      const bx = bindPos[b], by = bindPos[b + 1], bz = bindPos[b + 2];
      out[o] = m00; out[o + 1] = m01; out[o + 2] = m02; out[o + 3] = pos[b] - (m00 * bx + m01 * by + m02 * bz);
      out[o + 4] = m10; out[o + 5] = m11; out[o + 6] = m12; out[o + 7] = pos[b + 1] - (m10 * bx + m11 * by + m12 * bz);
      out[o + 8] = m20; out[o + 9] = m21; out[o + 10] = m22; out[o + 11] = pos[b + 2] - (m20 * bx + m21 * by + m22 * bz);
    }
  }
}

/** Applies one bone's matrix to a bind-pose point: for tests and for sticking things to the body. */
export function skinPoint(M, o, bone, x, y, z, out) {
  const k = o + bone * 12;
  for (let r = 0; r < 3; r++) out[r] = M[k + r * 4] * x + M[k + r * 4 + 1] * y + M[k + r * 4 + 2] * z + M[k + r * 4 + 3];
  return out;
}
