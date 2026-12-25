// Pose authoring. A pose is written the way a coach would describe it: where the hips are, how the
// back is set, where each hand and foot goes and which way the elbow or knee points. Everything is in
// the player's own frame: +x his left, +y up, +z ahead, metres for a 1.88 m man, angles in degrees.
//
//   hips:  [x, y, z]            pelvis joint (1.00 high when standing straight)
//   turn:  [pitch, yaw, roll]   pelvis: bow forward +, turn left +, lean right +
//   spine: [pitch, yaw, roll]   added over spine1, spine2 and chest
//   head:  [pitch, yaw, roll]   relative to the chest, or look: [x, y, z] a point to face
//   L, R:  arms { hand: [x,y,z] wrist joint, in: 'chest'|'body'|'hips', elbow: [x,y,z] direction,
//                 fingers: [x,y,z] direction, palm: [x,y,z] direction the palm faces, shrug: [up, forward] }
//   FL, FR: feet { at: [x, z] or [x, y, z] ball of the foot, yaw (toes left +), heel (degrees lifted), roll, knee: [x,y,z] }
//   curl:  [left, right]        0 flat hand .. 1 fist
import { N, B, REST, OFFSET, PARENT, TIP, makePose, makeWorldPose, fk } from '../../src/anim/skeleton.js';
import { LEG, ARM, solveLimb, frameQuat } from '../../src/anim/ik.js';
import { qAxis, qMul, qRot, qConj, qNorm, qCopy, qIdent, DEG } from '../../src/core/math.js';

export const BALL_Y = REST[B.toeL * 3 + 1];

const t = new Float64Array(32);
/** Ry(yaw) * Rx(pitch) * Rz(roll), degrees. */
export function euler(out, o, pitch, yaw, roll) {
  qAxis(t, 0, 0, 1, 0, yaw * DEG); qAxis(t, 4, 1, 0, 0, pitch * DEG); qAxis(t, 8, 0, 0, 1, roll * DEG);
  qMul(t, 12, t, 0, t, 4); qMul(t, 16, t, 12, t, 8);
  qCopy(out, o, t, 16);
}
const restHand = [new Float64Array(4), new Float64Array(4)];
for (let s = 0; s < 2; s++) { const q = new Float64Array(4); frameQuat(q, 0, s ? -1 : 1, 0, 0, 0, -1, 0); qConj(restHand[s], 0, q, 0); }

const SPREAD = [[B.spine1, 0.3], [B.spine2, 0.35], [B.chest, 0.35]];
const W = makeWorldPose(), v = new Float64Array(12), q = new Float64Array(16);

const DEFAULTS = {
  hips: [0, 0.985, 0], turn: [0, 0, 0], spine: [0, 0, 0], head: [0, 0, 0], look: null, curl: [0.35, 0.35],
  L: { hand: [0.30, 0.86, 0.05], in: 'chest', elbow: [0.6, -0.4, -0.8], fingers: [0.05, -1, 0.15], palm: [-1, 0, 0], shrug: [0, 0] },
  R: { hand: [-0.30, 0.86, 0.05], in: 'chest', elbow: [-0.6, -0.4, -0.8], fingers: [-0.05, -1, 0.15], palm: [1, 0, 0], shrug: [0, 0] },
  FL: { at: [0.11, BALL_Y, 0.12], yaw: 6, heel: 0, roll: 0, knee: [0.12, 0, 1] },
  FR: { at: [-0.11, BALL_Y, 0.12], yaw: -6, heel: 0, roll: 0, knee: [-0.12, 0, 1] },
};
const clone = (o) => JSON.parse(JSON.stringify(o));

/** Lays a partial description over a full one. */
export function extend(base, part) {
  const out = clone(base || DEFAULTS);
  for (const [k, val] of Object.entries(part)) {
    if (k === 'L' || k === 'R' || k === 'FL' || k === 'FR') Object.assign(out[k], clone(val));
    else out[k] = clone(val);
  }
  if (part.head && !part.look) out.look = null;
  for (const f of ['FL', 'FR']) if (out[f].at.length === 2) out[f].at = [out[f].at[0], BALL_Y, out[f].at[1]];
  return out;
}
/** The same pose seen in a mirror. */
export function mirror(s) {
  const m = clone(s), flip = (a) => { a[0] = -a[0]; return a; };
  flip(m.hips); for (const k of ['turn', 'spine', 'head']) { m[k][1] *= -1; m[k][2] *= -1; }
  if (m.look) flip(m.look);
  const hand = (h) => { flip(h.hand); flip(h.elbow); flip(h.fingers); flip(h.palm); return h; };
  const foot = (f) => { flip(f.at); f.yaw *= -1; f.roll *= -1; flip(f.knee); return f; };
  [m.L, m.R] = [hand(m.R), hand(m.L)]; [m.FL, m.FR] = [foot(m.FR), foot(m.FL)]; m.curl.reverse();
  return m;
}

const setLocal = (pose, bone, pitch, yaw, roll) => euler(pose.q, bone * 4, pitch, yaw, roll);

/** Solves a full description into pose. extraW, when given, receives the world pose. */
export function solve(spec, pose = makePose(), outW = W) {
  const s = spec;
  for (let i = 0; i < N; i++) qIdent(pose.q, i * 4);
  pose.root.set(s.hips);
  setLocal(pose, B.hips, ...s.turn);
  for (const [bone, k] of SPREAD) setLocal(pose, bone, s.spine[0] * k, s.spine[1] * k, s.spine[2] * k);
  setLocal(pose, B.neck, s.head[0] * 0.45, s.head[1] * 0.45, s.head[2] * 0.45);
  setLocal(pose, B.head, s.head[0] * 0.55, s.head[1] * 0.55, s.head[2] * 0.55);
  for (const [k, i] of [['L', 0], ['R', 1]]) {
    const [up, fwd] = s[k].shrug, sign = i ? -1 : 1;
    setLocal(pose, i ? B.clavicleR : B.clavicleL, 0, -sign * fwd, sign * up);
  }
  fk(pose, 1, outW);
  if (s.look) aimHead(outW, pose, s.look);

  for (const [k, i] of [['FL', 0], ['FR', 1]]) {
    const f = s[k], L = LEG[i], foot = L.end, toe = foot + 1;
    // heel > 0 tips the foot forward about the ball.
    euler(q, 0, f.heel, f.yaw, f.roll);
    qCopy(outW.q, foot * 4, q, 0);
    qRot(v, 0, q, 0, OFFSET[toe * 3], OFFSET[toe * 3 + 1], OFFSET[toe * 3 + 2]);
    const ax = f.at[0] - v[0], ay = f.at[1] - v[1], az = f.at[2] - v[2];
    // The knee hint is given relative to the pelvis heading.
    qAxis(q, 4, 0, 1, 0, s.turn[1] * DEG); qRot(v, 3, q, 4, ...f.knee);
    solveLimb(outW, L, ax, ay, az, v[3], v[4], v[5]);
    toLocal(outW, pose, L.upper); toLocal(outW, pose, L.lower); toLocal(outW, pose, foot);
    // Toes stay on the turf while the heel is up and the ball is down.
    const down = Math.max(0, 1 - Math.max(0, f.at[1] - BALL_Y) / 0.05);
    setLocal(pose, toe, -Math.min(60, Math.max(0, f.heel)) * down, 0, 0);
  }
  for (const [k, i] of [['L', 0], ['R', 1]]) solveArm(outW, pose, i, s[k]);
  for (const [i, side] of [[0, 'L'], [1, 'R']]) curlFingers(pose, side, s.curl[i]);
  fk(pose, 1, outW);
  return pose;
}

function toLocal(w, pose, bone) {
  qConj(q, 12, w.q, PARENT[bone] * 4); qMul(pose.q, bone * 4, q, 12, w.q, bone * 4); qNorm(pose.q, bone * 4);
}
/** A point or direction from the frame of a bone (written in rest-pose coordinates) to the body frame. */
function fromFrame(w, name, p, out, isDir) {
  if (name === 'body') { out[0] = p[0]; out[1] = p[1]; out[2] = p[2]; return out; }
  const b = B[name];
  if (isDir) { qRot(out, 0, w.q, b * 4, p[0], p[1], p[2]); return out; }
  qRot(out, 0, w.q, b * 4, p[0] - REST[b * 3], p[1] - REST[b * 3 + 1], p[2] - REST[b * 3 + 2]);
  for (let k = 0; k < 3; k++) out[k] += w.p[b * 3 + k];
  return out;
}

function solveArm(w, pose, i, a) {
  const L = ARM[i], f = a.in || 'chest', p = [0, 0, 0], e = [0, 0, 0], n = [0, 0, 0], d = [0, 0, 0];
  fromFrame(w, f, a.hand, p, false); fromFrame(w, a.poleIn || f, a.elbow, e, true);
  fromFrame(w, a.palmIn || f, a.fingers, d, true); fromFrame(w, a.palmIn || f, a.palm, n, true);
  // fk has the shoulder where the clavicle left it; the arm itself is still in the rest pose.
  solveLimb(w, L, p[0], p[1], p[2], e[0], e[1], e[2]);
  const l = Math.hypot(...d) || 1;
  frameQuat(q, 0, d[0] / l, d[1] / l, d[2] / l, n[0], n[1], n[2]);
  qMul(w.q, L.end * 4, q, 0, restHand[i], 0);
  halfTwist(w.q, L.lower * 4, L.end * 4);
  toLocal(w, pose, L.upper); toLocal(w, pose, L.lower); toLocal(w, pose, L.end);
}
/** Gives the forearm half of the hand's roll about its long axis. */
export function halfTwist(Q, fo, h) {
  qConj(q, 0, Q, fo); qMul(q, 4, q, 0, Q, h);
  let a = Math.atan2(q[4], q[7]); if (a > Math.PI / 2) a -= Math.PI; else if (a < -Math.PI / 2) a += Math.PI;
  qAxis(q, 8, 1, 0, 0, a * 0.5); qMul(q, 0, Q, fo, q, 8); qCopy(Q, fo, q, 0);
}
export function curlFingers(pose, side, c) {
  const k = side === 'L' ? -1 : 1;
  qAxis(pose.q, B[`fingers${side}`] * 4, 0, 0, 1, k * c * 1.25);
  qAxis(pose.q, B[`fingers2${side}`] * 4, 0, 0, 1, k * c * 1.65);
  // The thumb folds across the palm as the fist closes.
  qAxis(q, 0, 0, 1, 0, -k * (0.15 + c * 0.35)); qAxis(q, 4, 1, 0, 0, 0.35 + c * 0.75);
  qMul(pose.q, B[`thumb${side}`] * 4, q, 4, q, 0);
}

function aimHead(w, pose, look) {
  const c = B.chest * 4, eye = [w.p[B.head * 3], w.p[B.head * 3 + 1] + 0.08, w.p[B.head * 3 + 2]];
  let x = look[0] - eye[0], y = look[1] - eye[1], z = look[2] - eye[2]; const l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l;
  // World-upright head facing the point, then expressed relative to the chest and shared with the neck.
  euler(q, 0, -Math.asin(y) / DEG, Math.atan2(x, z) / DEG, 0);
  qConj(q, 4, w.q, c); qMul(q, 8, q, 4, q, 0);
  if (q[11] < 0) for (let k = 8; k < 12; k++) q[k] = -q[k];
  const a = 2 * Math.acos(Math.min(1, q[11])), n = Math.sin(a / 2) || 1;
  const lim = Math.min(a, 80 * DEG);
  qAxis(pose.q, B.neck * 4, q[8] / n, q[9] / n, q[10] / n, lim * 0.45);
  qAxis(pose.q, B.head * 4, q[8] / n, q[9] / n, q[10] / n, lim * 0.55);
}

// ---- keyed motion ----
/** Flattens a description to numbers so that keys can be interpolated channel by channel. */
function flat(s) {
  const a = [...s.hips, ...s.turn, ...s.spine, ...s.head, ...s.curl];
  for (const k of ['L', 'R']) a.push(...s[k].hand, ...unit(s[k].elbow), ...unit(s[k].fingers), ...unit(s[k].palm), ...s[k].shrug);
  for (const k of ['FL', 'FR']) a.push(...s[k].at, s[k].yaw, s[k].heel, s[k].roll, ...unit(s[k].knee));
  if (s.look) a.push(...s.look);
  return a;
}
/** An arm rewritten from whatever it was attached to into the player's own frame. */
function inBody(s, k) {
  const w = makeWorldPose(), a = s[k], f = a.in || 'chest', out = { ...a, in: 'body' };
  solve(s, makePose(), w);
  out.hand = fromFrame(w, f, a.hand, [0, 0, 0], false);
  for (const d of ['elbow', 'fingers', 'palm']) out[d] = fromFrame(w, f, a[d], [0, 0, 0], true);
  return out;
}
const unit = (d) => { const l = Math.hypot(...d) || 1; return d.map((x) => x / l); };
function unflat(a, like) {
  let i = 0; const take = (n) => a.slice(i, i += n);
  const s = { hips: take(3), turn: take(3), spine: take(3), head: take(3), curl: take(2) };
  for (const k of ['L', 'R']) s[k] = { ...like[k], hand: take(3), elbow: take(3), fingers: take(3), palm: take(3), shrug: take(2) };
  for (const k of ['FL', 'FR']) s[k] = { ...like[k], at: take(3), yaw: a[i++], heel: a[i++], roll: a[i++], knee: take(3) };
  s.look = like.look ? take(3) : null;
  return s;
}

/**
 * keys: [[time, partial description], ...]; each key extends the one before it. loop: the last key equals the first.
 * Monotone cubic interpolation: no overshoot, so a planted foot with equal keys stays exactly where it is.
 * Returns { dur, at(t) -> description }.
 */
export function keyed(keys, { base = null, loop = false } = {}) {
  let cur = base; const T = [], specs = [];
  for (const [time, part] of keys) { cur = extend(cur, part); T.push(time); specs.push(cur); }
  // Hands are blended as numbers, so all keys of an arm must speak of the same frame.
  for (const k of ['L', 'R']) if (new Set(specs.map((s) => s[k].in || 'chest')).size > 1) specs.forEach((s, i) => { specs[i] = { ...s, [k]: inBody(s, k) }; });
  // A look point must exist in all keys or in none.
  const useLook = specs.some((s) => s.look);
  if (useLook) { let last = specs.find((s) => s.look).look; for (const s of specs) { if (!s.look) s.look = last; last = s.look; } }
  const V = specs.map(flat), n = T.length, m = V[0].length;
  const D = V.map(() => new Float64Array(m));
  for (let c = 0; c < m; c++) {
    const d = []; for (let i = 0; i < n - 1; i++) d.push((V[i + 1][c] - V[i][c]) / (T[i + 1] - T[i] || 1e-9));
    for (let i = 0; i < n; i++) {
      let l = d[i - 1], r = d[i];
      if (loop && i === 0) l = d[n - 2]; if (loop && i === n - 1) r = d[0];
      if (l === undefined || r === undefined) { D[i][c] = 0; continue; }
      if (l * r <= 0) { D[i][c] = 0; continue; }
      const hl = T[i] - T[i - 1] || T[n - 1] - T[n - 2], hr = T[i + 1] - T[i] || T[1] - T[0];
      const w1 = 2 * hr + hl, w2 = hr + 2 * hl; D[i][c] = (w1 + w2) / (w1 / l + w2 / r);
    }
  }
  const at = (time) => {
    time = Math.max(T[0], Math.min(T[n - 1], time));
    let i = 0; while (i < n - 2 && time > T[i + 1]) i++;
    const h = T[i + 1] - T[i] || 1e-9, u = (time - T[i]) / h, u2 = u * u, u3 = u2 * u, out = new Array(m);
    for (let c = 0; c < m; c++) out[c] = (2 * u3 - 3 * u2 + 1) * V[i][c] + (u3 - 2 * u2 + u) * h * D[i][c] + (3 * u2 - 2 * u3) * V[i + 1][c] + (u3 - u2) * h * D[i + 1][c];
    return unflat(out, specs[i]);
  };
  return { dur: T[n - 1], at };
}

/** Samples a description over time into a clip { frames, fps, root, q }. */
export function bake(motion, fps = 60, dur = motion.dur) {
  const frames = Math.round(dur * fps) + 1, root = new Float32Array(frames * 3), Q = new Float32Array(frames * N * 4), pose = makePose();
  for (let f = 0; f < frames; f++) { solve(motion.at(f / fps), pose); root.set(pose.root, f * 3); Q.set(pose.q, f * N * 4); }
  return { frames, fps, root, q: Q };
}
export { DEFAULTS, TIP };
