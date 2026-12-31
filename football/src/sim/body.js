// The physical body: thirteen rigid parts with real segment masses, joints with limits, and muscles that try to hold a
// pose. While a man has one, nobody animates him. He falls the way the forces on him say.
//
// Method: extended position-based dynamics with small steps (Mueller et al. 2020). Every tick is cut into SUB pieces; in
// each piece the parts fly freely, then joints, muscles, grips and contacts are solved once as position corrections, and
// velocities are read back from what really moved. Stable at any stiffness, and the same input gives the same fall.
//
// Every bone's rest rotation is identity (see skeleton-data.js), so a part's rotation IS its bone's world rotation.
import { REST, B, N, makeWorldPose, OFFSET, PARENT } from '../anim/skeleton.js';
import { G } from '../core/units.js';
import { clamp } from '../core/math.js';

export const SUB = 7;
// name, bone, centre of mass at rest, share of body mass (de Leva 1996, helmet and pads added), half size for inertia
const T = [
  ['pelvis', B.hips, [0, 1.02, -0.01], 0.190, [0.17, 0.13, 0.12]],
  ['chest', B.chest, [0, 1.37, -0.01], 0.262, [0.20, 0.19, 0.13]],
  ['head', B.head, [0, 1.74, 0.015], 0.085, [0.14, 0.15, 0.15]],
  ['armL', B.upperArmL, [0.365, 1.515, -0.02], 0.031, [0.17, 0.075, 0.075]],
  ['foreL', B.forearmL, [0.68, 1.515, -0.017], 0.025, [0.19, 0.07, 0.07]],
  ['armR', B.upperArmR, [-0.365, 1.515, -0.02], 0.031, [0.17, 0.075, 0.075]],
  ['foreR', B.forearmR, [-0.68, 1.515, -0.017], 0.025, [0.19, 0.07, 0.07]],
  ['thighL', B.thighL, [0.096, 0.781, 0.005], 0.134, [0.09, 0.23, 0.09]],
  ['shinL', B.shinL, [0.097, 0.322, -0.005], 0.046, [0.075, 0.22, 0.075]],
  ['footL', B.footL, [0.098, 0.045, 0.04], 0.017, [0.07, 0.07, 0.14]],
  ['thighR', B.thighR, [-0.096, 0.781, 0.005], 0.134, [0.09, 0.23, 0.09]],
  ['shinR', B.shinR, [-0.097, 0.322, -0.005], 0.046, [0.075, 0.22, 0.075]],
  ['footR', B.footR, [-0.098, 0.045, 0.04], 0.017, [0.07, 0.07, 0.14]],
];
export const NP = T.length;
export const PART = Object.fromEntries(T.map((t, i) => [t[0], i]));
const BONE = T.map((t) => t[1]), SHARE = T.map((t) => t[3]), SUM = SHARE.reduce((a, b) => a + b, 0);
const COM = Float64Array.from(T.flatMap((t) => t[2]));
// what touches: one capsule per part, end points at rest and radius
const CAP = [
  [[-0.075, 1.0, 0], [0.075, 1.0, 0], 0.135], [[-0.15, 1.42, -0.01], [0.15, 1.42, -0.01], 0.145], [[0, 1.745, 0.02], [0, 1.775, 0.02], 0.15],
  [[0.23, 1.515, -0.02], [0.49, 1.515, -0.02], 0.062], [[0.52, 1.515, -0.02], [0.84, 1.51, -0.012], 0.05], [[-0.23, 1.515, -0.02], [-0.49, 1.515, -0.02], 0.062], [[-0.52, 1.515, -0.02], [-0.84, 1.51, -0.012], 0.05],
  [[0.095, 0.92, 0], [0.097, 0.53, 0.01], 0.085], [[0.097, 0.5, 0.012], [0.097, 0.11, -0.02], 0.062], [[0.098, 0.047, -0.055], [0.1, 0.032, 0.185], 0.036],
  [[-0.095, 0.92, 0], [-0.097, 0.53, 0.01], 0.085], [[-0.097, 0.5, 0.012], [-0.097, 0.11, -0.02], 0.062], [[-0.098, 0.047, -0.055], [-0.1, 0.032, 0.185], 0.036],
];
const CA = Float64Array.from(CAP.flatMap((c, i) => c[0].map((v, k) => v - COM[i * 3 + k]))), CB = Float64Array.from(CAP.flatMap((c, i) => c[1].map((v, k) => v - COM[i * 3 + k]))), CR = Float64Array.from(CAP.map((c) => c[2]));
/** How far from a part's centre its capsule reaches, without the radius: what lies further apart than that cannot touch. */
const CF = Float64Array.from(CAP.map((c, i) => Math.max(Math.hypot(CA[i * 3], CA[i * 3 + 1], CA[i * 3 + 2]), Math.hypot(CB[i * 3], CB[i * 3 + 1], CB[i * 3 + 2]))));
/** Touching the ground with one of these ends the run. Hands and feet do not count, the forearm from the elbow does. */
const DOWN = [1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 1, 1, 0];
/** What comes back of the speed with which a part hits the turf: a helmet jumps, pads and hips give, arms and legs just drop. */
const BOUNCE = [0.16, 0.2, 0.36, 0, 0, 0, 0, 0.08, 0, 0, 0.08, 0, 0];
const n3 = (x, y, z) => { const l = Math.hypot(x, y, z); return [x / l, y / l, z / l]; };
// joints: child, parent, anchor at rest, then how it may move. k = muscle stiffness of a 100 kg man in Nm per radian.
//   ball:  dir = the bone's own direction, cone = where it may point in the parent's frame, swing and twist in radians
//   hinge: axis at rest and the sign that bends it, limits in radians
const at = (b) => [REST[b * 3], REST[b * 3 + 1], REST[b * 3 + 2]];
const J = [
  { c: 1, p: 0, a: [0, 1.16, -0.016], dir: [0, 1, 0], cone: n3(0, 1, 0.25), swing: 0.85, twist: 0.65, k: 620, d: 14 },
  { c: 2, p: 1, a: [0, 1.6, -0.01], dir: [0, 1, 0], cone: n3(0, 1, 0.1), swing: 0.75, twist: 1.0, k: 90, d: 14 },
  { c: 3, p: 1, a: at(B.upperArmL), dir: [1, 0, 0], cone: n3(0.8, -0.35, 0.55), swing: 1.75, twist: 1.3, k: 130, d: 9 },
  { c: 4, p: 3, a: at(B.forearmL), axis: [0, -1, 0], ref: [1, 0, 0], lo: 0.03, hi: 2.4, k: 90, d: 9 },
  { c: 5, p: 1, a: at(B.upperArmR), dir: [-1, 0, 0], cone: n3(-0.8, -0.35, 0.55), swing: 1.75, twist: 1.3, k: 130, d: 9 },
  { c: 6, p: 5, a: at(B.forearmR), axis: [0, 1, 0], ref: [-1, 0, 0], lo: 0.03, hi: 2.4, k: 90, d: 9 },
  { c: 7, p: 0, a: at(B.thighL), dir: [0, -1, 0], cone: n3(0.22, -0.82, 0.52), swing: 1.2, twist: 0.7, k: 420, d: 10 },
  { c: 8, p: 7, a: at(B.shinL), axis: [1, 0, 0], ref: [0, -1, 0], lo: 0.03, hi: 2.45, k: 260, d: 10 },
  { c: 9, p: 8, a: at(B.footL), dir: [0, 1, 0], cone: n3(0, 1, -0.12), swing: 0.65, twist: 0.4, k: 70, d: 12 },
  { c: 10, p: 0, a: at(B.thighR), dir: [0, -1, 0], cone: n3(-0.22, -0.82, 0.52), swing: 1.2, twist: 0.7, k: 420, d: 10 },
  { c: 11, p: 10, a: at(B.shinR), axis: [1, 0, 0], ref: [0, -1, 0], lo: 0.03, hi: 2.45, k: 260, d: 10 },
  { c: 12, p: 11, a: at(B.footR), dir: [0, 1, 0], cone: n3(0, 1, -0.12), swing: 0.65, twist: 0.4, k: 70, d: 12 },
];
export const JOINT = Object.freeze({ waist: 0, neck: 1, shoulderL: 2, elbowL: 3, shoulderR: 4, elbowR: 5, hipL: 6, kneeL: 7, ankleL: 8, hipR: 9, kneeR: 10, ankleR: 11 });
const NJ = J.length;
for (const j of J) { j.ac = j.a.map((v, k) => v - COM[j.c * 3 + k]); j.ap = j.a.map((v, k) => v - COM[j.p * 3 + k]); j.cosSwing = Math.cos(j.swing || 0); }
const LEFT = [7, 8, 9], RIGHT = [10, 11, 12], STRIDE = [0.4, 0.8, 1], WHIP = new Float64Array(NP); // a leg from the hip down, and how much of its swing each part of it has
// parts of the same man that must not pass through each other
const SELF = [[4, 1], [6, 1], [4, 0], [6, 0], [7, 10], [8, 11], [8, 10], [11, 7], [4, 6], [2, 4], [2, 6], [9, 12]];

// ---- scratch results of the little helpers below (this is the hot loop: no objects) ----
const _r = new Float64Array(3); // not three plain variables: those would each cost a heap number on every write
function rot(q, o, x, y, z) {
  const a = q[o], b = q[o + 1], c = q[o + 2], w = q[o + 3], tx = 2 * (b * z - c * y), ty = 2 * (c * x - a * z), tz = 2 * (a * y - b * x);
  _r[0] = x + w * tx + b * tz - c * ty; _r[1] = y + w * ty + c * tx - a * tz; _r[2] = z + w * tz + a * ty - b * tx;
}
function unrot(q, o, x, y, z) {
  const a = -q[o], b = -q[o + 1], c = -q[o + 2], w = q[o + 3], tx = 2 * (b * z - c * y), ty = 2 * (c * x - a * z), tz = 2 * (a * y - b * x);
  _r[0] = x + w * tx + b * tz - c * ty; _r[1] = y + w * ty + c * tx - a * tz; _r[2] = z + w * tz + a * ty - b * tx;
}

export class Body {
  constructor() {
    this.X = new Float64Array(NP * 3); this.Q = new Float64Array(NP * 4); this.V = new Float64Array(NP * 3); this.O = new Float64Array(NP * 3);
    this.X0 = new Float64Array(NP * 3); this.Q0 = new Float64Array(NP * 4);
    this.im = new Float64Array(NP); this.ii = new Float64Array(NP * 3); this.m = new Float64Array(NP);
    this.tq = new Float64Array(NJ * 4); this.goal = new Float64Array(NJ * 4); this.k = new Float64Array(NJ).fill(1); this.want = new Float64Array(NJ).fill(1);
    this.hop = new Float64Array(NP);
    this.keep = new Float32Array(N * 4);           // hands, fingers, toes and collarbones keep the pose they had
    this.W = makeWorldPose(); this.reset();
  }
  reset() { this.rub = 1; this.flat = false; this.t = 0; this.down = null; this.touch = 0; this.still = 0; this.asleep = false; this.tone = 1; this.grips = []; this.com = { x: 0, y: 0, z: 0 }; this.vel = { x: 0, y: 0, z: 0 }; this.morph = 0; this.off = null; this.on = null; this.under = false; this.away = null; this.sorted = false; this.said = 0; this.work = null; this.feet = 0; this.daze = 0; this.over = false; this.vy = this.borne = 0; this.goes = null; }
  /** Where he is on the field: his centre of mass, reached without a jump from the point under his feet where he stood. */
  where(p) {
    if (!this.off) this.off = { x: p.x + this.vel.x / 60 - this.com.x, z: p.z + this.vel.z / 60 - this.com.z };
    const k = Math.max(0, 1 - this.t / 0.3); p.x = this.com.x + this.off.x * k * k; p.z = this.com.z + this.off.z * k * k; p.y = 0;
  }

  /** Every part to where the bones of the pose W are. */
  pose(W) {
    const s = this.s; for (let i = 0; i < NP; i++) {
      const b = BONE[i], i3 = i * 3, i4 = i * 4; for (let k = 0; k < 4; k++) this.Q[i4 + k] = W.q[b * 4 + k]; norm(this.Q, i4);
      rot(this.Q, i4, (COM[i3] - REST[b * 3]) * s, (COM[i3 + 1] - REST[b * 3 + 1]) * s, (COM[i3 + 2] - REST[b * 3 + 2]) * s);
      this.X[i3] = W.p[b * 3] + _r[0]; this.X[i3 + 1] = W.p[b * 3 + 1] + _r[1]; this.X[i3 + 2] = W.p[b * 3 + 2] + _r[2];
    }
  }

  /** Take over from animation. W = the pose now, v = how fast he moves. A runner's legs keep their stride: the foot on the turf stands still, the other one swings through. */
  start(e, W, v) {
    this.reset(); this.e = e; const s = this.s = e.ph.scale, M = e.mass, go = Math.sqrt(v.x * v.x + v.z * v.z) > 1.5 && e.p.y < 0.05;
    this.pose(W);
    for (let i = 0; i < NP; i++) {
      const i3 = i * 3, h = T[i][4], m = this.m[i] = M * SHARE[i] / SUM;
      this.im[i] = 1 / m;
      for (let k = 0; k < 3; k++) { const a = h[(k + 1) % 3] * s, c = h[(k + 2) % 3] * s; this.ii[i3 + k] = 1 / Math.max(0.022 * M / 100, m / 3 * (a * a + c * c)); }
      this.V[i3] = v.x; this.V[i3 + 1] = v.y || 0; this.V[i3 + 2] = v.z; this.O[i3] = this.O[i3 + 1] = this.O[i3 + 2] = 0;
    }
    if (go) for (const leg of [LEFT, RIGHT]) {
      const y = this.X[leg[2] * 3 + 1], other = this.X[(leg === LEFT ? RIGHT : LEFT)[2] * 3 + 1], swing = y > other + 0.04 * s ? 0.75 : y < 0.1 * s ? -1 : 0, turn = -swing / (0.95 * s);
      for (let k = 0; k < 3; k++) { const i3 = leg[k] * 3, f = 1 + swing * STRIDE[k]; this.V[i3] = v.x * f; this.V[i3 + 2] = v.z * f; if (k < 2) { this.O[i3] = v.z * turn; this.O[i3 + 2] = -v.x * turn; } }
    }
    for (let j = 0; j < NJ; j++) { rel(this.tq, j * 4, this.Q, J[j].p * 4, this.Q, J[j].c * 4); this.goal.set(this.tq.subarray(j * 4, j * 4 + 4), j * 4); this.k[j] = this.want[j] = 1; }
    for (let i = 1; i < N; i++) rel(this.keep, i * 4, W.q, PARENT[i] * 4, W.q, i * 4);
    this.out(); return this;
  }

  /** Muscles: aim joint j at a rotation relative to the parent, with a share of full strength. rate = how fast the aim moves. */
  aim(j, x, y, z, w, strength = 1) { const o = j * 4; this.goal[o] = x; this.goal[o + 1] = y; this.goal[o + 2] = z; this.goal[o + 3] = w; norm(this.goal, o); this.want[j] = strength; }
  bend(j, angle, strength = 1) { const a = J[j].axis, s = Math.sin(angle / 2); this.aim(j, a[0] * s, a[1] * s, a[2] * s, Math.cos(angle / 2), strength); }
  relax(s) { for (let j = 0; j < NJ; j++) this.want[j] = Math.min(this.want[j], s); }

  /**
   * A blow: an impulse (N s) at a point of the world. The parts near it take it first and drag the others along a moment later, which
   * is the whip in the neck and the arms. As a whole he gets exactly the push and the turn that the impulse gives a man of his mass;
   * most = the fastest he may be sent spinning (rad/s). Returns how fast he turns about a level axis.
   */
  blow(jx, jy, jz, px, py, pz, whip = 0.6, most = 12) {
    const { X, V, O, m } = this, s = this.s; let M = 0, S = 0, cx = 0, cy = 0, cz = 0;
    for (let i = 0; i < NP; i++) { const a = i * 3, d = Math.hypot(X[a] - px, X[a + 1] - py, X[a + 2] - pz) / s; M += m[i]; S += m[i] * (WHIP[i] = 1 - whip * clamp((d - 0.25) / 0.7, 0, 1)); cx += m[i] * X[a]; cy += m[i] * X[a + 1]; cz += m[i] * X[a + 2]; } cx /= M; cy /= M; cz /= M;
    let tx = (py - cy) * jz - (pz - cz) * jy, ty = (pz - cz) * jx - (px - cx) * jz, tz = (px - cx) * jy - (py - cy) * jx, flat = 0, up = 0;
    for (let i = 0; i < NP; i++) { // the turn that the uneven push already gives him is not given twice
      const a = i * 3, x = X[a] - cx, y = X[a + 1] - cy, z = X[a + 2] - cz, f = m[i] * WHIP[i] / S; tx -= (y * jz - z * jy) * f; ty -= (z * jx - x * jz) * f; tz -= (x * jy - y * jx) * f; flat += m[i] * (y * y + 0.5 * (x * x + z * z) + 0.012); up += m[i] * (x * x + z * z + 0.012);
    }
    let wx = tx / flat, wy = ty / up, wz = tz / flat; const w = Math.sqrt(wx * wx + wy * wy + wz * wz); if (w > most) { wx *= most / w; wy *= most / w; wz *= most / w; }
    for (let i = 0; i < NP; i++) {
      const a = i * 3, x = X[a] - cx, y = X[a + 1] - cy, z = X[a + 2] - cz, f = WHIP[i] / S;
      V[a] += jx * f + wy * z - wz * y; V[a + 1] += jy * f + wz * x - wx * z; V[a + 2] += jz * f + wx * y - wy * x; O[a] += wx; O[a + 1] += wy; O[a + 2] += wz;
    }
    return Math.sqrt(wx * wx + wz * wz);
  }

  /** Hold on: a point of my part to a point of another body's part. force = newtons before the hand opens. */
  grip(part, lx, ly, lz, other, opart, ox, oy, oz, force, slack = 0.03) { const g = { part, l: [lx, ly, lz], other, opart, o: [ox, oy, oz], force, slack, load: 0, slip: 0, gone: false }; this.grips.push(g); return g; }
  /** Point of a part given at rest coordinates, in world space. out {x,y,z}. */
  point(i, x, y, z, out) { rot(this.Q, i * 4, (x - COM[i * 3]) * this.s, (y - COM[i * 3 + 1]) * this.s, (z - COM[i * 3 + 2]) * this.s); out.x = this.X[i * 3] + _r[0]; out.y = this.X[i * 3 + 1] + _r[1]; out.z = this.X[i * 3 + 2] + _r[2]; return out; }
  localOf(i, x, y, z) { unrot(this.Q, i * 4, x - this.X[i * 3], y - this.X[i * 3 + 1], z - this.X[i * 3 + 2]); return [_r[0], _r[1], _r[2]]; }

  // ---- the solver ----
  begin(h) {
    const { X, Q, V, O, X0, Q0 } = this; X0.set(X); Q0.set(Q);
    for (let i = 0; i < NP; i++) {
      const i3 = i * 3; V[i3 + 1] -= G * h;
      X[i3] += V[i3] * h; X[i3 + 1] += V[i3 + 1] * h; X[i3 + 2] += V[i3 + 2] * h;
      spin(Q, i * 4, O[i3] * h, O[i3 + 1] * h, O[i3 + 2] * h);
    }
  }
  end(h) {
    const { X, Q, V, O, X0, Q0 } = this, f = 1 / h;
    for (let i = 0; i < NP; i++) {
      const i3 = i * 3; V[i3] = (X[i3] - X0[i3]) * f; V[i3 + 1] = (X[i3 + 1] - X0[i3 + 1]) * f; V[i3 + 2] = (X[i3 + 2] - X0[i3 + 2]) * f;
      norm(Q, i * 4); angular(Q, i * 4, Q0, i * 4, h); O[i3] = _r[0]; O[i3 + 1] = _r[1]; O[i3 + 2] = _r[2];
      if (this.hop[i] > 0) { if (V[i3 + 1] < this.hop[i]) V[i3 + 1] = this.hop[i]; this.hop[i] = 0; }
    }
    // joints are not frictionless: damp the motion between neighbours, without changing the pair's total spin
    for (let j = 0; j < NJ; j++) {
      const q = J[j], c = q.c * 3, p = q.p * 3, r = Math.min(0.5, q.d * h * (0.15 + 0.85 * this.k[j])), Ic = 3 / (this.ii[c] + this.ii[c + 1] + this.ii[c + 2]), Ip = 3 / (this.ii[p] + this.ii[p + 1] + this.ii[p + 2]), a = Ip / (Ic + Ip), b = 1 - a;
      for (let k = 0; k < 3; k++) { const d = (O[c + k] - O[p + k]) * r; O[c + k] -= d * a; O[p + k] += d * b; }
    }
    for (let i = 0; i < NP * 3; i++) { V[i] = clamp(V[i], -16, 16); O[i] = clamp(O[i], -28, 28); }
  }
  /** Turn part i by the world rotation vector v = Iinv * (r x p). */
  turnBy(i, tx, ty, tz) { const o = i * 4, i3 = i * 3; unrot(this.Q, o, tx, ty, tz); rot(this.Q, o, _r[0] * this.ii[i3], _r[1] * this.ii[i3 + 1], _r[2] * this.ii[i3 + 2]); spin(this.Q, o, _r[0], _r[1], _r[2]); }
  /** Inverse mass felt at offset r along the unit vector n. */
  soft(i, ax, ay, az, nx, ny, nz) { const i3 = i * 3; unrot(this.Q, i * 4, ay * nz - az * ny, az * nx - ax * nz, ax * ny - ay * nx); return this.im[i] + _r[0] * _r[0] * this.ii[i3] + _r[1] * _r[1] * this.ii[i3 + 1] + _r[2] * _r[2] * this.ii[i3 + 2]; }
  push(i, ax, ay, az, px, py, pz) { const i3 = i * 3, m = this.im[i]; this.X[i3] += px * m; this.X[i3 + 1] += py * m; this.X[i3 + 2] += pz * m; this.turnBy(i, ay * pz - az * py, az * px - ax * pz, ax * py - ay * px); }
  /** Rotate child against parent by the vector (x, y, z), sharing it by inertia. soft = extra compliance over h^2. */
  twistPair(c, p, x, y, z, comp) {
    const l = Math.sqrt(x * x + y * y + z * z); if (l < 1e-7) return; const nx = x / l, ny = y / l, nz = z / l, c3 = c * 3, p3 = p * 3;
    unrot(this.Q, c * 4, nx, ny, nz); const wc = _r[0] * _r[0] * this.ii[c3] + _r[1] * _r[1] * this.ii[c3 + 1] + _r[2] * _r[2] * this.ii[c3 + 2];
    unrot(this.Q, p * 4, nx, ny, nz); const wp = _r[0] * _r[0] * this.ii[p3] + _r[1] * _r[1] * this.ii[p3 + 1] + _r[2] * _r[2] * this.ii[p3 + 2];
    const L = l / (wc + wp + comp); this.turnBy(c, nx * L, ny * L, nz * L); this.turnBy(p, -nx * L, -ny * L, -nz * L);
  }

  joints(h) {
    const { X, Q } = this, s = this.s, mass = this.e.mass / 100, hh = 1 / (h * h);
    for (let j = 0; j < NJ; j++) {
      const q = J[j], c = q.c, p = q.p, c3 = c * 3, p3 = p * 3, c4 = c * 4, p4 = p * 4;
      // muscle
      const k = q.k * mass * this.k[j] * this.tone; if (k > 0.5) { mulErr(Q, c4, Q, p4, this.tq, j * 4); this.twistPair(c, p, -_r[0], -_r[1], -_r[2], hh / k); }
      // limits
      if (q.axis) {
        rot(Q, c4, q.axis[0], q.axis[1], q.axis[2]); const ax = _r[0], ay = _r[1], az = _r[2]; rot(Q, p4, q.axis[0], q.axis[1], q.axis[2]); const bx = _r[0], by = _r[1], bz = _r[2];
        this.twistPair(c, p, ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx, 2);
        rot(Q, p4, q.axis[0], q.axis[1], q.axis[2]); const ux = _r[0], uy = _r[1], uz = _r[2]; rot(Q, p4, q.ref[0], q.ref[1], q.ref[2]); const fx = _r[0], fy = _r[1], fz = _r[2]; rot(Q, c4, q.ref[0], q.ref[1], q.ref[2]);
        const ang = Math.atan2((fy * _r[2] - fz * _r[1]) * ux + (fz * _r[0] - fx * _r[2]) * uy + (fx * _r[1] - fy * _r[0]) * uz, fx * _r[0] + fy * _r[1] + fz * _r[2]), d = ang < q.lo ? q.lo - ang : ang > q.hi ? q.hi - ang : 0;
        // past straight and bent the wrong way by more than half a turn never happens in one step: the short way is the right way
        if (d !== 0) this.twistPair(c, p, ux * d, uy * d, uz * d, 1);
      } else {
        rot(Q, p4, q.cone[0], q.cone[1], q.cone[2]); const ux = _r[0], uy = _r[1], uz = _r[2]; rot(Q, c4, q.dir[0], q.dir[1], q.dir[2]); const fx = _r[0], fy = _r[1], fz = _r[2], dot = ux * fx + uy * fy + uz * fz;
        if (dot < q.cosSwing) {
          const a = Math.acos(clamp(dot, -1, 1)) - q.swing; let nx = fy * uz - fz * uy, ny = fz * ux - fx * uz, nz = fx * uy - fy * ux; const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
          this.twistPair(c, p, nx / l * a, ny / l * a, nz / l * a, 1);
        }
        // twist about the bone, measured from the parent
        const a = -Q[p4], b = -Q[p4 + 1], d = -Q[p4 + 2], w = Q[p4 + 3], e = Q[c4], f = Q[c4 + 1], g = Q[c4 + 2], v = Q[c4 + 3];
        const vx = w * e + a * v + b * g - d * f, vy = w * f - a * g + b * v + d * e, vz = w * g + a * f - b * e + d * v, vw = w * v - a * e - b * f - d * g;
        let tw = 2 * Math.atan2(vx * q.dir[0] + vy * q.dir[1] + vz * q.dir[2], vw); if (tw > Math.PI) tw -= 2 * Math.PI; else if (tw < -Math.PI) tw += 2 * Math.PI;
        const over = tw > q.twist ? q.twist - tw : tw < -q.twist ? -q.twist - tw : 0; if (over !== 0) { rot(Q, c4, q.dir[0], q.dir[1], q.dir[2]); this.twistPair(c, p, _r[0] * over, _r[1] * over, _r[2] * over, 1); }
      }
      // the bones stay together
      rot(Q, c4, q.ac[0] * s, q.ac[1] * s, q.ac[2] * s); const cx = _r[0], cy = _r[1], cz = _r[2]; rot(Q, p4, q.ap[0] * s, q.ap[1] * s, q.ap[2] * s); const px = _r[0], py = _r[1], pz = _r[2];
      const dx = X[p3] + px - X[c3] - cx, dy = X[p3 + 1] + py - X[c3 + 1] - cy, dz = X[p3 + 2] + pz - X[c3 + 2] - cz, l = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (l > 1e-6) { const nx = dx / l, ny = dy / l, nz = dz / l, L = l / (this.soft(c, cx, cy, cz, nx, ny, nz) + this.soft(p, px, py, pz, nx, ny, nz)); this.push(c, cx, cy, cz, nx * L, ny * L, nz * L); this.push(p, px, py, pz, -nx * L, -ny * L, -nz * L); }
    }
  }

  ground(h, mu) {
    const { X, Q, V, O, X0, Q0 } = this, s = this.s; let feet = 0;
    for (let i = 0; i < NP; i++) {
      const i3 = i * 3, i4 = i * 4, r = CR[i] * s; if (X[i3 + 1] > r + 0.34 * s) continue;
      for (let k = 0; k < 2; k++) {
        const C = k ? CB : CA; rot(Q, i4, C[i3] * s, C[i3 + 1] * s, C[i3 + 2] * s); const ax = _r[0], ay = _r[1] - r, az = _r[2], deep = -(X[i3 + 1] + ay);
        if (deep <= 0) continue;
        if (DOWN[i]) { if (!this.down) this.down = { part: i, t: this.t, x: X[i3] + ax, z: X[i3 + 2] + az }; this.touch = 0.1; } else feet++;
        const vy = V[i3 + 1] + O[i3 + 2] * ax - O[i3] * az; if (vy < -1.6 && BOUNCE[i] > 0) this.hop[i] = Math.max(this.hop[i], -vy * BOUNCE[i]);
        const L = Math.min(deep, 0.02) / this.soft(i, ax, ay, az, 0, 1, 0);
        this.push(i, ax, ay, az, 0, L, 0);
        // friction: undo this step's slide of the contact point as far as the load allows
        rot(Q, i4, C[i3] * s, C[i3 + 1] * s, C[i3 + 2] * s); const bx = _r[0], by = _r[1] - r, bz = _r[2], wx = X[i3] + bx, wz = X[i3 + 2] + bz; rot(Q0, i4, C[i3] * s, C[i3 + 1] * s, C[i3 + 2] * s);
        const dx = X0[i3] + _r[0] - wx, dz = X0[i3 + 2] + _r[2] - wz, d = Math.sqrt(dx * dx + dz * dz); if (d < 1e-7) continue;
        const nx = dx / d, nz = dz / d, F = Math.min(d / this.soft(i, bx, by, bz, nx, 0, nz), mu * L * (DOWN[i] ? 0.62 * this.rub : 1)); this.push(i, bx, by, bz, nx * F, 0, nz * F);
      }
    }
    this.feet = feet;
  }

  self(h) { for (const [a, b] of SELF) touch(this, a, this, b, h, 0.8, 0.1); }

  solveGrips(h) {
    for (const g of this.grips) {
      if (g.gone) continue; const o = g.other, i = g.part, j = g.opart;
      rot(this.Q, i * 4, g.l[0], g.l[1], g.l[2]); const ax = _r[0], ay = _r[1], az = _r[2]; rot(o.Q, j * 4, g.o[0], g.o[1], g.o[2]); const bx = _r[0], by = _r[1], bz = _r[2];
      const dx = o.X[j * 3] + bx - this.X[i * 3] - ax, dy = o.X[j * 3 + 1] + by - this.X[i * 3 + 1] - ay, dz = o.X[j * 3 + 2] + bz - this.X[i * 3 + 2] - az, l = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (l > 0.75) { g.gone = true; continue; }
      if (l <= g.slack) { g.load *= 0.9; continue; }
      const nx = dx / l, ny = dy / l, nz = dz / l, w = this.soft(i, ax, ay, az, nx, ny, nz) + o.soft(j, bx, by, bz, nx, ny, nz), cap = g.force * h * h;
      const L = Math.min((l - g.slack) / (w + 6), cap); g.load += (L / (h * h) - g.load) * 0.05; g.slip = L >= cap ? g.slip + h : Math.max(0, g.slip - h); if (g.slip > 0.22) { g.gone = true; continue; }
      this.push(i, ax, ay, az, nx * L, ny * L, nz * L); o.push(j, bx, by, bz, -nx * L, -ny * L, -nz * L);
    }
  }

  /** Aims drift toward their goals, strength toward what is wanted. Once a tick. */
  flex(dt) {
    this.t += dt; const r = 1 - Math.exp(-dt * 9);
    for (let j = 0; j < NJ; j++) { nlerp(this.tq, j * 4, this.goal, j * 4, r); this.k[j] += (this.want[j] - this.k[j]) * r; }
    this.touch = Math.max(0, this.touch - dt);
  }

  /** Write the pose for whoever draws him, and where he is for whoever has to know. */
  out() {
    const { W, Q, X, V } = this, s = this.s, q = W.q; W.scale = s;
    for (let i = 0; i < NP; i++) { const b = BONE[i] * 4, o = i * 4; q[b] = Q[o]; q[b + 1] = Q[o + 1]; q[b + 2] = Q[o + 2]; q[b + 3] = Q[o + 3]; }
    mix(q, B.spine1, Q, 0, 4, 0.33); mix(q, B.spine2, Q, 0, 4, 0.67); mix(q, B.neck, Q, 4, 8, 0.5);
    for (const b of KEPT) { const p = PARENT[b] * 4, o = b * 4, k = this.keep; quatMul(q, o, q, p, k, o); }
    rot(Q, 0, (REST[0] - COM[0]) * s, (REST[1] - COM[1]) * s, (REST[2] - COM[2]) * s); W.p[0] = X[0] + _r[0]; W.p[1] = X[1] + _r[1]; W.p[2] = X[2] + _r[2];
    for (let i = 1; i < N; i++) { const p = PARENT[i]; rot(q, p * 4, OFFSET[i * 3] * s, OFFSET[i * 3 + 1] * s, OFFSET[i * 3 + 2] * s); W.p[i * 3] = W.p[p * 3] + _r[0]; W.p[i * 3 + 1] = W.p[p * 3 + 1] + _r[1]; W.p[i * 3 + 2] = W.p[p * 3 + 2] + _r[2]; }
    let M = 0, cx = 0, cy = 0, cz = 0, vx = 0, vy = 0, vz = 0, e = 0;
    for (let i = 0; i < NP; i++) { const m = this.m[i], a = i * 3; M += m; cx += m * X[a]; cy += m * X[a + 1]; cz += m * X[a + 2]; vx += m * V[a]; vy += m * V[a + 1]; vz += m * V[a + 2]; e += m * (V[a] * V[a] + V[a + 1] * V[a + 1] + V[a + 2] * V[a + 2]); }
    const c = this.com, v = this.vel; c.x = cx / M; c.y = cy / M; c.z = cz / M; v.x = vx / M; v.y = vy / M; v.z = vz / M; this.energy = e / M;
  }
}

/**
 * The stand-in for a man who is still on his feet: the same parts, but the animation moves them and nothing else can. Others hold on
 * to him and are kicked along by his legs, and he notes what they do to him: J = the push of this tick (N s), at = how high it was.
 */
export class Ghost extends Body {
  constructor() { super(); this.J = { x: 0, y: 0, z: 0 }; this.at = 0; this.sum = new Float64Array(5); }
  /** Before every tick: W = how he is drawn now. fresh: he was not there a tick ago. */
  follow(e, W, dt, fresh) {
    const { X, Q, V, O, X0, Q0 } = this; this.e = e; this.s = e.ph.scale; this.sum.fill(0);
    if (fresh) { this.pose(W); for (let i = 0; i < NP; i++) { const a = i * 3; V[a] = e.v.x; V[a + 1] = 0; V[a + 2] = e.v.z; O[a] = O[a + 1] = O[a + 2] = 0; } }
    else {
      X0.set(X); Q0.set(Q); this.pose(W);
      for (let i = 0; i < NP; i++) { const a = i * 3; angular(Q, i * 4, Q0, i * 4, dt); for (let k = 0; k < 3; k++) { V[a + k] = clamp((X[a + k] - X0[a + k]) / dt, -9, 9); O[a + k] = clamp(_r[k], -14, 14); X[a + k] -= V[a + k] * dt; } spin(Q, i * 4, -O[a] * dt, -O[a + 1] * dt, -O[a + 2] * dt); }
    }
    this.com.x = X[0]; this.com.y = X[1]; this.com.z = X[2];
  }
  begin(h) { const { X, Q, V, O } = this; this.X0.set(X); this.Q0.set(Q); for (let i = 0; i < NP; i++) { const a = i * 3; X[a] += V[a] * h; X[a + 1] += V[a + 1] * h; X[a + 2] += V[a + 2] * h; spin(Q, i * 4, O[a] * h, O[a + 1] * h, O[a + 2] * h); } }
  push(i, ax, ay, az, px, py, pz) { const S = this.sum, f = Math.sqrt(px * px + pz * pz); S[0] += px; S[1] += py; S[2] += pz; S[3] += f * (this.X[i * 3 + 1] + ay); S[4] += f; }
  /** After the tick: what all of it comes to. h = one small step. */
  felt(h) { const S = this.sum, J = this.J; J.x = S[0] / h; J.y = S[1] / h; J.z = S[2] / h; this.at = S[4] > 1e-9 ? S[3] / S[4] : 1; }
}
const KEPT = [B.clavicleL, B.clavicleR, B.handL, B.handR, B.toeL, B.toeR, B.fingersL, B.fingers2L, B.thumbL, B.fingersR, B.fingers2R, B.thumbR];

// ---- small quaternion work on flat arrays -------------------------------------------------------------------------
function norm(q, o) { const l = 1 / (Math.sqrt(q[o] * q[o] + q[o + 1] * q[o + 1] + q[o + 2] * q[o + 2] + q[o + 3] * q[o + 3]) || 1); q[o] *= l; q[o + 1] *= l; q[o + 2] *= l; q[o + 3] *= l; }
/** Rotate q by the small world rotation vector v. */
function spin(q, o, x, y, z) {
  const a = q[o], b = q[o + 1], c = q[o + 2], w = q[o + 3], l2 = x * x + y * y + z * z, h = l2 > 0.36 ? 0.3 / Math.sqrt(l2) : 0.5; x *= h; y *= h; z *= h;
  q[o] = a + x * w + y * c - z * b; q[o + 1] = b + y * w + z * a - x * c; q[o + 2] = c + z * w + x * b - y * a; q[o + 3] = w - x * a - y * b - z * c; norm(q, o);
}
/** Angular velocity that takes q0 to q in time h, into _r[0] _r[1] _r[2]. */
function angular(q, o, q0, p, h) {
  const a = q[o], b = q[o + 1], c = q[o + 2], w = q[o + 3], e = -q0[p], f = -q0[p + 1], g = -q0[p + 2], v = q0[p + 3], s = (w * v - a * e - b * f - c * g) < 0 ? -2 / h : 2 / h;
  _r[0] = (w * e + a * v + b * g - c * f) * s; _r[1] = (w * f - a * g + b * v + c * e) * s; _r[2] = (w * g + a * f - b * e + c * v) * s;
}
/** out = conj(p) * c: the child's rotation seen from the parent. */
function rel(out, o, P, p, C, c) {
  const a = -P[p], b = -P[p + 1], d = -P[p + 2], w = P[p + 3], e = C[c], f = C[c + 1], g = C[c + 2], v = C[c + 3];
  out[o] = w * e + a * v + b * g - d * f; out[o + 1] = w * f - a * g + b * v + d * e; out[o + 2] = w * g + a * f - b * e + d * v; out[o + 3] = w * v - a * e - b * f - d * g;
}
function quatMul(out, o, A, i, C, j) {
  const a = A[i], b = A[i + 1], d = A[i + 2], w = A[i + 3], e = C[j], f = C[j + 1], g = C[j + 2], v = C[j + 3];
  out[o] = w * e + a * v + b * g - d * f; out[o + 1] = w * f - a * g + b * v + d * e; out[o + 2] = w * g + a * f - b * e + d * v; out[o + 3] = w * v - a * e - b * f - d * g;
}
/** World rotation vector from (parent * target) to child, into _r[0] _r[1] _r[2]. */
const _e = new Float64Array(4);
function mulErr(C, c, P, p, Tq, t) {
  quatMul(_e, 0, P, p, Tq, t); const a = C[c], b = C[c + 1], d = C[c + 2], w = C[c + 3], e = -_e[0], f = -_e[1], g = -_e[2], v = _e[3], s = (w * v - a * e - b * f - d * g) < 0 ? -2 : 2;
  _r[0] = (w * e + a * v + b * g - d * f) * s; _r[1] = (w * f - a * g + b * v + d * e) * s; _r[2] = (w * g + a * f - b * e + d * v) * s;
}
function nlerp(a, o, b, p, t) { const s = a[o] * b[p] + a[o + 1] * b[p + 1] + a[o + 2] * b[p + 2] + a[o + 3] * b[p + 3] < 0 ? -t : t; for (let k = 0; k < 4; k++) a[o + k] = a[o + k] * (1 - t) + b[p + k] * s; norm(a, o); }
function mix(q, bone, Q, i, j, t) { const o = bone * 4, s = Q[i] * Q[j] + Q[i + 1] * Q[j + 1] + Q[i + 2] * Q[j + 2] + Q[i + 3] * Q[j + 3] < 0 ? -t : t; for (let k = 0; k < 4; k++) q[o + k] = Q[i + k] * (1 - t) + Q[j + k] * s; norm(q, o); }

/** Keep two capsules apart: part i of A and part j of B. depth = how much overlap to let be, mu = friction between them. */
function touch(A, i, C, j, h, share = 1, mu = 0.35) {
  const sa = A.s, sb = C.s, i3 = i * 3, j3 = j * 3, R = (CR[i] * sa + CR[j] * sb) * share;
  const dx0 = A.X[i3] - C.X[j3], dy0 = A.X[i3 + 1] - C.X[j3 + 1], dz0 = A.X[i3 + 2] - C.X[j3 + 2], reach = R + CF[i] * sa + CF[j] * sb; if (dx0 * dx0 + dy0 * dy0 + dz0 * dz0 > reach * reach) return 0;
  rot(A.Q, i * 4, CA[i3] * sa, CA[i3 + 1] * sa, CA[i3 + 2] * sa); const p1x = A.X[i3] + _r[0], p1y = A.X[i3 + 1] + _r[1], p1z = A.X[i3 + 2] + _r[2]; rot(A.Q, i * 4, CB[i3] * sa, CB[i3 + 1] * sa, CB[i3 + 2] * sa);
  const d1x = A.X[i3] + _r[0] - p1x, d1y = A.X[i3 + 1] + _r[1] - p1y, d1z = A.X[i3 + 2] + _r[2] - p1z;
  rot(C.Q, j * 4, CA[j3] * sb, CA[j3 + 1] * sb, CA[j3 + 2] * sb); const p2x = C.X[j3] + _r[0], p2y = C.X[j3 + 1] + _r[1], p2z = C.X[j3 + 2] + _r[2]; rot(C.Q, j * 4, CB[j3] * sb, CB[j3 + 1] * sb, CB[j3 + 2] * sb);
  const d2x = C.X[j3] + _r[0] - p2x, d2y = C.X[j3 + 1] + _r[1] - p2y, d2z = C.X[j3 + 2] + _r[2] - p2z;
  // closest points of two segments
  const qx = p1x - p2x, qy = p1y - p2y, qz = p1z - p2z, a = d1x * d1x + d1y * d1y + d1z * d1z + 1e-9, e = d2x * d2x + d2y * d2y + d2z * d2z + 1e-9, f = d2x * qx + d2y * qy + d2z * qz, c = d1x * qx + d1y * qy + d1z * qz, b = d1x * d2x + d1y * d2y + d1z * d2z, den = a * e - b * b;
  let u = den > 1e-9 ? clamp((b * f - c * e) / den, 0, 1) : 0.5, v = (b * u + f) / e; if (v < 0) { v = 0; u = clamp(-c / a, 0, 1); } else if (v > 1) { v = 1; u = clamp((b - c) / a, 0, 1); }
  const ax = p1x + d1x * u, ay = p1y + d1y * u, az = p1z + d1z * u, bx = p2x + d2x * v, by = p2y + d2y * v, bz = p2z + d2z * v;
  let nx = ax - bx, ny = ay - by, nz = az - bz, l = Math.sqrt(nx * nx + ny * ny + nz * nz); if (l >= R) return 0; if (l < 1e-5) { nx = 0; ny = 1; nz = 0; l = 1; } else { nx /= l; ny /= l; nz /= l; } const deep = R - (l === 1 && ny === 1 ? 0 : l);
  const rax = ax - A.X[i3], ray = ay - A.X[i3 + 1], raz = az - A.X[i3 + 2], rbx = bx - C.X[j3], rby = by - C.X[j3 + 1], rbz = bz - C.X[j3 + 2];
  // where these two points were at the start of the step: what they moved is this step's business, old overlap only bleeds off
  unrot(A.Q, i * 4, rax, ray, raz); rot(A.Q0, i * 4, _r[0], _r[1], _r[2]); const oax = A.X0[i3] + _r[0] - ax, oay = A.X0[i3 + 1] + _r[1] - ay, oaz = A.X0[i3 + 2] + _r[2] - az;
  unrot(C.Q, j * 4, rbx, rby, rbz); rot(C.Q0, j * 4, _r[0], _r[1], _r[2]); const mx = oax - (C.X0[j3] + _r[0] - bx), my = oay - (C.X0[j3 + 1] + _r[1] - by), mz = oaz - (C.X0[j3 + 2] + _r[2] - bz), closing = mx * nx + my * ny + mz * nz;
  const fix = Math.min(deep, Math.max(0, closing) + 0.9 * h); if (fix <= 0) return 0;
  const L = fix / (A.soft(i, rax, ray, raz, nx, ny, nz) + C.soft(j, rbx, rby, rbz, nx, ny, nz)); A.push(i, rax, ray, raz, nx * L, ny * L, nz * L); C.push(j, rbx, rby, rbz, -nx * L, -ny * L, -nz * L);
  const tx = mx - closing * nx, ty = my - closing * ny, tz = mz - closing * nz, tl = Math.sqrt(tx * tx + ty * ty + tz * tz);
  if (mu && tl > 1e-6) { const gx = tx / tl, gy = ty / tl, gz = tz / tl, F = Math.min(tl / (A.soft(i, rax, ray, raz, gx, gy, gz) + C.soft(j, rbx, rby, rbz, gx, gy, gz)), mu * L); A.push(i, rax, ray, raz, gx * F, gy * F, gz * F); C.push(j, rbx, rby, rbz, -gx * F, -gy * F, -gz * F); }
  return L / h;
}
/** The end points of a man's thirteen capsules, six numbers each. */
export function capsules(b, out) {
  const { X, Q, s } = b; for (let i = 0; i < NP; i++) { const a = i * 3, o = i * 6; rot(Q, i * 4, CA[a] * s, CA[a + 1] * s, CA[a + 2] * s); out[o] = X[a] + _r[0]; out[o + 1] = X[a + 1] + _r[1]; out[o + 2] = X[a + 2] + _r[2]; rot(Q, i * 4, CB[a] * s, CB[a + 1] * s, CB[a + 2] * s); out[o + 3] = X[a] + _r[0]; out[o + 4] = X[a + 1] + _r[1]; out[o + 5] = X[a + 2] + _r[2]; }
  return out;
}
/** The place where two men are deepest in one another. d = how deep; x, z = how far the first one has to go, on the level, to be out of it. sa, sb = their sizes. */
export function overlap(E, sa, F, sb, out) {
  out.d = out.x = out.z = 0; for (let k = 0; k < PI.length; k++) {
    const i = PI[k], j = PJ[k], a = i * 6, b = j * 6, R = CR[i] * sa + CR[j] * sb, far = R + CF[i] * sa + CF[j] * sb, mx = (E[a] + E[a + 3] - F[b] - F[b + 3]) / 2, my = (E[a + 1] + E[a + 4] - F[b + 1] - F[b + 4]) / 2, mz = (E[a + 2] + E[a + 5] - F[b + 2] - F[b + 5]) / 2; if (mx * mx + my * my + mz * mz > far * far) continue;
    const d1x = E[a + 3] - E[a], d1y = E[a + 4] - E[a + 1], d1z = E[a + 5] - E[a + 2], d2x = F[b + 3] - F[b], d2y = F[b + 4] - F[b + 1], d2z = F[b + 5] - F[b + 2], qx = E[a] - F[b], qy = E[a + 1] - F[b + 1], qz = E[a + 2] - F[b + 2];
    const A = d1x * d1x + d1y * d1y + d1z * d1z + 1e-9, e = d2x * d2x + d2y * d2y + d2z * d2z + 1e-9, f = d2x * qx + d2y * qy + d2z * qz, c = d1x * qx + d1y * qy + d1z * qz, B = d1x * d2x + d1y * d2y + d1z * d2z, den = A * e - B * B;
    let u = den > 1e-9 ? clamp((B * f - c * e) / den, 0, 1) : 0.5, v = (B * u + f) / e; if (v < 0) { v = 0; u = clamp(-c / A, 0, 1); } else if (v > 1) { v = 1; u = clamp((B - c) / A, 0, 1); }
    const x = qx + d1x * u - d2x * v, y = qy + d1y * u - d2y * v, z = qz + d1z * u - d2z * v, h = Math.sqrt(x * x + z * z), d = R - Math.sqrt(h * h + y * y); if (d <= out.d) continue;
    out.d = d; const need = Math.min(d * 1.6, Math.sqrt(Math.max(0, R * R - y * y)) - h), l = h > 0.02 ? h : 0; if (l) { out.x = x / l * need; out.z = z / l * need; } else { const cx = E[0] + E[3] - F[0] - F[3], cz = E[2] + E[5] - F[2] - F[5], m = Math.sqrt(cx * cx + cz * cz) || 1; out.x = cx / m * need; out.z = cz / m * need; }
  }
  return out;
}
/** Which parts of two men are worth testing against each other. Feet against feet are not. */
const PI = [], PJ = [], PR = []; for (let i = 0; i < NP; i++) for (let j = 0; j < NP; j++) if (!((i === 9 || i === 12) && (j === 9 || j === 12))) { PI.push(i); PJ.push(j); PR.push(CR[i] + CR[j] + CF[i] + CF[j] + 0.2); }

/** What of a man on his feet is worth running into: his trunk and his thighs. */
const SOLID = [0, 1, 7, 10];

const _pairs = [];
/** One tick for every body on the field at once, so that they push each other. onHit(a, b, impulse) reports hard contact; ghosts: men on their feet whom somebody holds. */
export function stepBodies(bodies, dt, env, onHit = null, ghosts = []) {
  const h = dt / SUB, mu = 0.95 * (env ? env.traction : 1); let np = 0;
  for (const b of bodies) if (!b.asleep) b.flex(dt);
  for (let x = 0; x < bodies.length; x++) for (let y = x + 1; y < bodies.length; y++) {
    const A = bodies[x], C = bodies[y]; if (A.asleep && C.asleep) continue; const dx = A.com.x - C.com.x, dz = A.com.z - C.com.z; if (dx * dx + dz * dz > 5.3) continue;
    for (let k = 0; k < PI.length; k++) { const a = PI[k] * 3, c = PJ[k] * 3, ex = A.X[a] - C.X[c], ey = A.X[a + 1] - C.X[c + 1], ez = A.X[a + 2] - C.X[c + 2], r = PR[k]; if (ex * ex + ey * ey + ez * ez < r * r) { const p = _pairs[np] || (_pairs[np] = { A, C, i: 0, j: 0, J: 0 }); p.A = A; p.C = C; p.i = PI[k]; p.j = PJ[k]; p.J = 0; np++; } }
    if (A.asleep) A.asleep = false; if (C.asleep) C.asleep = false;
  }
  for (const C of ghosts) for (const A of bodies) {
    const dx = A.com.x - C.com.x, dz = A.com.z - C.com.z; if (dx * dx + dz * dz > 5.3) continue; A.asleep = false;
    for (let i = 0; i < NP; i++) for (const j of SOLID) { if (j > 1 && i > 2 && i < 7) continue; const a = i * 3, c = j * 3, ex = A.X[a] - C.X[c], ey = A.X[a + 1] - C.X[c + 1], ez = A.X[a + 2] - C.X[c + 2], r = CR[i] + CR[j] + CF[i] + CF[j] + 0.3; if (ex * ex + ey * ey + ez * ez < r * r) { const p = _pairs[np] || (_pairs[np] = { A, C, i: 0, j: 0, J: 0 }); p.A = A; p.C = C; p.i = i; p.j = j; p.J = 0; np++; } }
  }
  for (let k = 0; k < SUB; k++) {
    for (const g of ghosts) g.begin(h);
    for (const b of bodies) if (!b.asleep) b.begin(h);
    for (const b of bodies) if (!b.asleep) { b.joints(h); if (b.grips.length) b.solveGrips(h); if (k & 1) b.self(h); }
    for (let i = 0; i < np; i++) { const p = _pairs[i]; p.J += touch(p.A, p.i, p.C, p.j, h); }
    for (const b of bodies) if (!b.asleep) { b.ground(h, mu); b.end(h); }
  }
  for (const g of ghosts) g.felt(h);
  if (onHit) for (let i = 0; i < np; i++) if (_pairs[i].J > 40) onHit(_pairs[i].A, _pairs[i].C, _pairs[i].J, _pairs[i].i, _pairs[i].j);
  for (const b of bodies) if (!b.asleep) { b.out(); b.still = b.energy < 0.035 ? b.still + dt : 0; if (b.still > 0.5 && b.down) b.asleep = true; }
}
