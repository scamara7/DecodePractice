// Every way of getting across the field, as clean loops of K phases.
// Forward gaits come from capture; the top-speed sprint is captured movement re-timed and re-shaped to published
// sprint kinematics, because no capture room is long enough for it. The backpedal, the shuffle and the short
// choppy steps of a blocker are written by hand from coaching technique on top of the authored stances.
import { N, B, makePose, makeWorldPose, fk, OFFSET } from '../../src/anim/skeleton.js';
import { LEG, solveLimb } from '../../src/anim/ik.js';
import { qAxis, qMul, qConj, qNorm, qCopy, qRot, DEG } from '../../src/core/math.js';
import { F, FRAME } from '../../src/anim/library.js';
import { K, findCycles, averageCycles, symmetric, smoothCycle, mirrorOf } from './cycles.mjs';
import { poseToFrame, alignSigns } from './frames.mjs';
import { extend, keyed, solve, BALL_Y } from './rig.mjs';
import { STANCES } from './author/stances.mjs';
import { POSES } from './author/actions.mjs';

const mod = (x) => x - Math.floor(x);
const smooth = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };

function mirrorClip(c) {
  const o = { frames: c.frames, fps: c.fps, root: new Float32Array(c.root.length), q: new Float32Array(c.q.length) };
  for (let f = 0; f < c.frames; f++) {
    const m = mirrorOf({ root: c.root.subarray(f * 3, f * 3 + 3), q: c.q.subarray(f * N * 4, (f + 1) * N * 4) });
    o.root.set(m.root, f * 3); o.q.set(m.q, f * N * 4);
  }
  return o;
}

/** Average of every steady straight cycle between two speeds, mirrored copies included. */
function capturedCycle(clips, names, lo, hi, harmonics = 7) {
  const list = [];
  for (const n of names) for (const c of [clips.get(n), mirrorClip(clips.get(n))]) for (const y of findCycles(c).cycles) if (y.speed > lo && y.speed < hi && Math.abs(y.rel) < 0.35) list.push(y);
  if (!list.length) throw new Error(`no cycles in ${names}`);
  const duty = list.flatMap((c) => c.duty).filter((d) => d < 0.9);
  return { ...smoothCycle(symmetric(averageCycles(list)), harmonics), duty: duty.reduce((a, b) => a + b, 0) / duty.length, used: list.length };
}

/** Rotates pelvis and trunk so that their average forward bend is what we want; the limbs' own motion is untouched. */
function setLean(c, pelvisDeg, chestDeg) {
  const W = makeWorldPose(), v = [0, 0, 0]; let hp = 0, cp = 0;
  for (const p of c.poses) { fk(p, 1, W); qRot(v, 0, W.q, 0, 0, 1, 0); hp += Math.atan2(v[2], v[1]); qRot(v, 0, W.q, B.chest * 4, 0, 1, 0); cp += Math.atan2(v[2], v[1]); }
  const dp = pelvisDeg * DEG - hp / K, dc = chestDeg * DEG - cp / K, t = new Float64Array(8);
  for (const p of c.poses) {
    qAxis(t, 0, 1, 0, 0, dp); qMul(t, 4, t, 0, p.q, 0); qCopy(p.q, 0, t, 4);
    // The spine takes the rest, a third in each joint; the head keeps looking ahead.
    for (const [b, k] of [[B.spine1, 0.3], [B.spine2, 0.35], [B.chest, 0.35]]) { qAxis(t, 0, 1, 0, 0, (dc - dp) * k); qMul(t, 4, t, 0, p.q, b * 4); qCopy(p.q, b * 4, t, 4); }
    for (const b of [B.neck, B.head]) { qAxis(t, 0, 1, 0, 0, -dc * 0.5); qMul(t, 4, t, 0, p.q, b * 4); qCopy(p.q, b * 4, t, 4); }
  }
  return c;
}

/** Exaggerates (k > 1) how far the arms and the trunk swing around their average over the cycle. */
function amplify(c, bones, k) {
  const t = new Float64Array(12);
  for (const b of bones) {
    const o = b * 4, m = new Float64Array(4);
    for (const p of c.poses) { const d = p.q[o] * m[0] + p.q[o + 1] * m[1] + p.q[o + 2] * m[2] + p.q[o + 3] * m[3]; for (let j = 0; j < 4; j++) m[j] += d < 0 ? -p.q[o + j] : p.q[o + j]; }
    qNorm(m, 0);
    for (const p of c.poses) {
      qConj(t, 0, m, 0); qMul(t, 4, t, 0, p.q, o); if (t[7] < 0) for (let j = 4; j < 8; j++) t[j] = -t[j];
      const a = 2 * Math.acos(Math.min(1, t[7])), s = Math.sin(a / 2) || 1;
      qAxis(t, 0, t[4] / s, t[5] / s, t[6] / s, a * k); qMul(t, 8, m, 0, t, 0); qNorm(t, 8); qCopy(p.q, o, t, 8);
    }
  }
  return c;
}

/** Periodic monotone-free cubic (Catmull-Rom on uneven knots) through [phase, value] pairs. */
function loopCurve(keys) {
  const n = keys.length, P = (i) => [keys[(i % n + n) % n][0] + Math.floor(i / n), keys[(i % n + n) % n][1]];
  return (x) => {
    x = mod(x); if (x < keys[0][0]) x += 1;
    let i = 0; while (i < n - 1 && x >= keys[i + 1][0]) i++;
    const [a, b, c, d] = [P(i - 1), P(i), P(i + 1), P(i + 2)], h = c[0] - b[0], u = (x - b[0]) / h;
    const m1 = (c[1] - a[1]) / (c[0] - a[0]) * h, m2 = (d[1] - b[1]) / (d[0] - b[0]) * h;
    return (2 * u ** 3 - 3 * u * u + 1) * b[1] + (u ** 3 - 2 * u * u + u) * m1 + (3 * u * u - 2 * u ** 3) * c[1] + (u ** 3 - u * u) * m2;
  };
}

/**
 * A run written as joint angles in degrees over one cycle; phase 0 is that foot's landing. Capture rooms are too short for the speeds of
 * this game, and what they hold looks like jogging. Shapes from published kinematics of acceleration and top speed: short contact, the
 * hip driving the thigh far behind him, the heel folded up under the seat, the knee punched up in front, elbows near a right angle
 * swinging from the pocket to the chin, shoulders against hips, and a trunk that leans ten to twenty degrees all the time.
 */
const RUNS = {
  creep: { // picking his way in the middle of a play: low, short, flat steps, ready to go anywhere
    speed: 1.3, stride: 1.05, duty: 0.56, hips: 0.865, bounce: 0.008, back: -0.03, pelvis: 17, chest: 30, twist: 9, hip: 5, sway: 0.030, tilt: 5, width: 0.135, arm: [16, 13], elbow: [84, 6],
    thigh: [[0, 34], [0.28, 20], [0.56, 2], [0.66, 14], [0.78, 34], [0.90, 41]],
    knee: [[0, 38], [0.28, 46], [0.56, 44], [0.66, 66], [0.78, 72], [0.90, 52]],
    foot: [[0, 0], [0.28, 2], [0.56, 34], [0.66, 40], [0.78, 18], [0.90, 2]],
  },
  trot: { // three to four metres a second with the play still on: nobody jogs here, he digs
    speed: 3.6, stride: 2.15, duty: 0.37, hips: 0.888, bounce: 0.018, back: 0.03, pelvis: 21, chest: 34, twist: 17, hip: 8, sway: 0.028, tilt: 7, width: 0.095, arm: [8, 36], elbow: [92, 14],
    thigh: [[0, 40], [0.18, 17], [0.37, -16], [0.44, -17], [0.56, 10], [0.68, 43], [0.80, 58], [0.90, 52]],
    knee: [[0, 36], [0.18, 46], [0.37, 24], [0.44, 44], [0.56, 92], [0.68, 102], [0.80, 78], [0.90, 48]],
    foot: [[0, 2], [0.18, 9], [0.37, 60], [0.44, 78], [0.56, 88], [0.68, 58], [0.80, 18], [0.90, -2]],
  },
  stride: { // six metres a second, still building speed
    speed: 6.2, stride: 3.20, duty: 0.275, hips: 0.918, bounce: 0.026, back: 0.05, pelvis: 24, chest: 37, twist: 20, hip: 10, sway: 0.022, tilt: 7, width: 0.07, arm: [6, 48], elbow: [94, 20],
    thigh: [[0, 37], [0.13, 9], [0.275, -25], [0.34, -27], [0.44, -8], [0.53, 19], [0.62, 47], [0.73, 70], [0.82, 69], [0.90, 57], [0.96, 45]],
    knee: [[0, 26], [0.13, 38], [0.275, 16], [0.34, 44], [0.44, 96], [0.53, 121], [0.62, 118], [0.73, 92], [0.82, 64], [0.90, 38], [0.96, 26]],
    foot: [[0, 2], [0.13, 10], [0.275, 72], [0.34, 95], [0.44, 107], [0.53, 98], [0.62, 68], [0.73, 26], [0.82, 3], [0.90, -7], [0.96, -3]],
  },
  sprint: { // flat out: a man in pads never comes up as straight as a sprinter on a track
    speed: 9.4, stride: 4.2, duty: 0.225, hips: 0.938, bounce: 0.026, back: 0.04, pelvis: 19, chest: 30, twist: 20, hip: 11, sway: 0.016, tilt: 5, width: 0.055, arm: [8, 53], elbow: [92, 24],
    thigh: [[0, 34], [0.11, 7], [0.225, -23], [0.285, -25], [0.38, -7], [0.48, 23], [0.58, 54], [0.70, 81], [0.79, 78], [0.88, 60], [0.95, 43]],
    knee: [[0, 22], [0.11, 34], [0.225, 17], [0.285, 50], [0.38, 108], [0.48, 138], [0.58, 134], [0.70, 103], [0.79, 69], [0.88, 35], [0.95, 20]],
    foot: [[0, 3], [0.11, 8], [0.225, 72], [0.285, 96], [0.38, 110], [0.48, 98], [0.58, 66], [0.70, 23], [0.79, 0], [0.88, -9], [0.95, -4]],
  },
  burst: { // the first steps out of a stance: chest over the knee, one leg long behind him, the other knee driving through low and hard
    speed: 3.2, stride: 1.8, duty: 0.47, hips: 0.815, bounce: 0.010, back: 0.16, pelvis: 34, chest: 46, twist: 19, hip: 11, sway: 0.035, tilt: 7, width: 0.12, arm: [6, 58], elbow: [92, 16],
    thigh: [[0, 55], [0.20, 28], [0.38, -10], [0.47, -29], [0.55, -14], [0.66, 38], [0.78, 80], [0.89, 76]],
    knee: [[0, 78], [0.20, 62], [0.38, 26], [0.47, 13], [0.55, 52], [0.66, 104], [0.78, 114], [0.89, 100]],
    foot: [[0, 16], [0.20, 22], [0.38, 50], [0.47, 74], [0.55, 88], [0.66, 66], [0.78, 30], [0.89, 14]],
  },
  strut: { // the last yards with nobody near: chest out, knees up to the belt, as slowly as he dares
    speed: 5.4, stride: 2.55, duty: 0.29, hips: 0.965, bounce: 0.040, back: -0.02, pelvis: 1, chest: -7, twist: 14, hip: 8, sway: 0.03, tilt: 7, width: 0.09, arm: [22, 40], elbow: [84, 18],
    thigh: [[0, 27], [0.14, 8], [0.29, -11], [0.37, -4], [0.47, 26], [0.58, 72], [0.69, 101], [0.80, 96], [0.91, 58]],
    knee: [[0, 9], [0.14, 13], [0.29, 8], [0.37, 42], [0.47, 88], [0.58, 116], [0.69, 112], [0.80, 84], [0.91, 34]],
    foot: [[0, -4], [0.14, 5], [0.29, 52], [0.37, 66], [0.47, 62], [0.58, 40], [0.69, 14], [0.80, -2], [0.91, -10]],
  },
  brake: { // stopping: the hips sink behind the feet, the chest stays over the knees, short hard steps on the heels, hands out for balance
    speed: 4.6, stride: 1.72, duty: 0.46, hips: 0.815, bounce: 0.012, back: -0.10, pelvis: 20, chest: 36, twist: 9, hip: 6, sway: 0.028, tilt: 5, width: 0.18, arm: [20, 22], elbow: [78, 10],
    thigh: [[0, 60], [0.22, 47], [0.46, 20], [0.56, 24], [0.67, 46], [0.78, 64], [0.90, 67]],
    knee: [[0, 46], [0.22, 78], [0.46, 74], [0.56, 94], [0.67, 104], [0.78, 90], [0.90, 60]],
    foot: [[0, -12], [0.22, 0], [0.46, 32], [0.56, 44], [0.67, 28], [0.78, 4], [0.90, -12]],
  },
};
/** An arm in the frame of the chest: swung forward by f at the shoulder, bent by e at the elbow. */
function swung(side, f, e) {
  const F0 = f * DEG, E = e * DEG, out = 0.40 - 0.0016 * f, l = Math.hypot(1, out), U = [side * out / l, -Math.cos(F0) / l, Math.sin(F0) / l], inward = 0.20 + 0.0034 * f; // out to the side of the pads, the hand comes toward the middle in front
  const D = [-side * inward * Math.sin(E), -Math.cos(F0) * Math.cos(E) + Math.sin(F0) * Math.sin(E), Math.sin(F0) * Math.cos(E) + Math.cos(F0) * Math.sin(E)], n = Math.hypot(...D), S = [side * 0.215, 1.515, 0], el = U.map((u, i) => S[i] + u * 0.305), hand = el.map((x, i) => x + D[i] / n * 0.27);
  return { hand, in: 'chest', elbow: el.map((x, i) => (x - (S[i] + hand[i]) / 2) * 10), fingers: D, palm: [-side, -0.25, 0.1], shrug: [2, 0.13 * f] };
}
function runner(r) {
  const T = 2 * Math.PI, poses = [], W = makeWorldPose(), [thigh, knee, foot] = [r.thigh, r.knee, r.foot].map(loopCurve);
  for (let k = 0; k < K; k++) {
    const p = k / K, f = Math.cos(T * (p - 0.25)), on = Math.cos(T * (p - r.duty / 2)), arm = (side, c) => swung(side, r.arm[0] + r.arm[1] * c, r.elbow[0] + r.elbow[1] * c - 10 * (1 - c * c)); // f = 1: left hand and right knee furthest ahead
    const spec = extend(null, { hips: [r.sway * on, r.hips - r.bounce * Math.cos(2 * T * (p - r.duty / 2)), 0], turn: [r.pelvis, r.hip * f, 3.5 * on], spine: [r.chest - r.pelvis, -(r.twist + r.hip) * f, -(3.5 + r.tilt) * on], look: [0, 1.60, 12], L: arm(1, f), R: arm(-1, -f) });
    solve(spec, makePose(), W); // where the hips are, for legs given as angles
    for (const [key, s] of [['FL', 0], ['FR', 1]]) {
      const q = mod(p + s * 0.5), L = LEG[s], h = L.upper * 3, th = thigh(q) * DEG, sh = th - knee(q) * DEG, side = s ? -1 : 1, pitch = foot(q), v = [0, 0, 0], t = new Float64Array(8), toe = (L.end + 1) * 3;
      qAxis(t, 0, 1, 0, 0, pitch * DEG); qRot(v, 0, t, 0, OFFSET[toe], OFFSET[toe + 1], OFFSET[toe + 2]);
      spec[key] = { at: [side * r.width + v[0], W.p[h + 1] - L.l1 * Math.cos(th) - L.l2 * Math.cos(sh) + v[1], W.p[h + 2] + L.l1 * Math.sin(th) + L.l2 * Math.sin(sh) + v[2] - r.back], heel: pitch, yaw: side * 4, roll: 0, knee: [0, 0.2, 1] };
    }
    poses.push(solve(spec, makePose()));
  }
  return { poses, speed: r.speed, stride: r.stride, duty: r.duty, time: r.stride / r.speed, edge: [0.055, 0.07], clear: 0.10 };
}

/**
 * Frames of a cycle. Feet become (across, height, along) relative to the line of travel around a neutral point,
 * and while a foot is down it moves back at exactly the speed of the ground, flat on the turf.
 * dir: 1 travels forward, -1 backward, 0 to his left.
 */
function cycleFrames(c, dir, curl = 0.45) {
  const data = new Float32Array(K * FRAME), neutral = [[0, 0], [0, 0]], D = c.duty, S = c.stride;
  for (let k = 0; k < K; k++) poseToFrame(c.poses[k], [+(k / K < D), +(mod(k / K + 0.5) < D)], [curl, curl], data, k * FRAME);
  alignSigns(data, K);
  for (let s = 0; s < 2; s++) {
    const at = (k, j) => data[((k % K + K) % K) * FRAME + F.leg + s * F.legSize + j];
    const off = s * K / 2, along = [], cross = [], high = [];
    for (let k = 0; k < K; k++) {
      const x = at(k + off, 0), z = at(k + off, 2);
      along.push(dir === 0 ? x : z * dir); cross.push(dir === 0 ? -z : x * dir); high.push(at(k + off, 1));
    }
    // Mean of the planted path tells where the middle of the stance is; ignore the outer quarter of the contact.
    let a = 0, x = 0, n = 0; const low = [];
    for (let k = 0; k < K; k++) { const p = k / K; if (p > D * 0.15 && p < D * 0.85) { a += along[k] + S * (p - D / 2); x += cross[k]; low.push(high[k]); n++; } }
    a /= n; x /= n; const floor = Math.min(...low);
    const [OFF, ON] = c.edge || [0.10, 0.10]; // how long, in the cycle, the foot still goes with the ground after it has left it and before it comes down
    for (let k = 0; k < K; k++) {
      const p = k / K, w = p < D ? 1 : Math.max(1 - smooth((p - D) / OFF), 1 - smooth((1 - p) / ON));
      const ideal = p < D ? a - S * (p - D / 2) : p - D < 1 - p ? a - S * (p - D / 2) : a - S * (p - 1 - D / 2);
      along[k] += (ideal - along[k]) * w; cross[k] += (x - cross[k]) * w;
      high[k] = p < D ? BALL_Y : Math.max(BALL_Y + 0.004 + (c.clear || 0) * Math.sin(Math.PI * Math.pow((p - D) / (1 - D), 0.7)), high[k] - (floor - BALL_Y) * w);
      const o = ((k + off) % K) * FRAME + F.leg + s * F.legSize;
      data[o] = cross[k] - x; data[o + 1] = high[k]; data[o + 2] = along[k] - a;
    }
    // Neutral point in his own frame.
    neutral[s] = dir === 0 ? [a, -x] : [x * dir, a * dir];
  }
  return { data, neutral };
}

// ---- hand-written gaits ----

/** Foot path for authored gaits: exact ground speed while down, a smooth quick recovery while up. */
function stride(D, S, lift, { pull = 0.55, peak = 0.45 } = {}) {
  const h = S * D / 2;
  return (p) => {
    p = mod(p);
    if (p < D) return [h - S * p, BALL_Y];
    const T = 1 - D, u = (p - D) / T, m0 = -S * T, m1 = -S * T * pull;
    const z = (2 * u ** 3 - 3 * u * u + 1) * -h + (u ** 3 - 2 * u * u + u) * m0 + (3 * u * u - 2 * u ** 3) * h + (u ** 3 - u * u) * m1;
    const w = u < peak ? u / peak : (1 - u) / (1 - peak);
    return [z, BALL_Y + lift * w * (2 - w)]; // up before it travels, down where it lands: a foot that drifts low over the grass looks like skating
  };
}

function authoredCycle({ speed, cadence, duty, body, foot }) {
  const poses = [], S = 2 * speed / cadence;
  for (let k = 0; k < K; k++) { const spec = body(k / K); for (const [key, s] of [['FL', 0], ['FR', 1]]) Object.assign(spec[key], foot(mod(k / K + s * 0.5), s, S, duty)); poses.push(solve(spec, makePose())); }
  return { poses, speed, stride: S, duty, time: 2 / cadence };
}

/** Backpedal: chest over the toes, hips low, short steps that reach back and push off the toes, arms driving. */
function backpedal({ speed, cadence, duty, hips, pitch, spine, lift, swing, width }) {
  const base = extend(STANCES.db, { hips: [0, hips, 0], turn: [pitch, 0, 0], spine: [spine, 0, 0] });
  const arm = (side, fwd) => ({ in: 'chest', hand: [side * (0.225 - 0.075 * Math.max(0, fwd)), 1.215 + 0.13 * fwd * swing, 0.215 + 0.17 * fwd * swing], elbow: [side * 0.55, -0.45, -1], fingers: [-side * 0.2, 0.25 + 0.35 * fwd, 1], palm: [-side, 0, 0.1] });
  const upper = keyed([
    [0, { L: arm(1, 0), R: arm(-1, 0), turn: [pitch, 5, 1.5], spine: [spine, -8, -1.5] }],
    [0.25, { L: arm(1, -1), R: arm(-1, 1), turn: [pitch, 0, 0], spine: [spine, -13, 0] }],
    [0.5, { L: arm(1, 0), R: arm(-1, 0), turn: [pitch, -5, -1.5], spine: [spine, 8, 1.5] }],
    [0.75, { L: arm(1, 1), R: arm(-1, -1), turn: [pitch, 0, 0], spine: [spine, 13, 0] }],
    [1, { L: arm(1, 0), R: arm(-1, 0), turn: [pitch, 5, 1.5], spine: [spine, -8, -1.5] }],
  ], { base, loop: true });
  const heel = loopCurve([[0, 26], [duty * 0.45, 12], [duty * 0.8, 6], [duty + 0.05, 3], [duty + 0.25, 24], [0.85, 42]]);
  return authoredCycle({
    speed, cadence, duty,
    body: (p) => { const s = upper.at(p); s.hips = [0.018 * Math.cos(2 * Math.PI * (p - duty / 2)), hips - 0.012 * Math.cos(4 * Math.PI * (p - duty / 2)), 0]; s.look = [0, 1.35, 9]; return s; },
    foot: (p, s, S, D) => { const [a, y] = stride(D, S, lift, { peak: 0.4, pull: 0.8 })(p); return { at: [(s ? -1 : 1) * width, y, 0.10 - a], heel: heel(p), yaw: (s ? -1 : 1) * 4, roll: 0, knee: [(s ? -1 : 1) * 0.12, 0, 1] }; },
  });
}

/**
 * Shuffle to his left: hips stay level, the left foot reaches, the right foot pushes and closes, never crossing.
 * In phase terms the closing foot lands just after the reach is loaded.
 */
function shuffle({ speed, cadence, duty, hips, lift, width, pitch = 31, spine = 15 }) {
  const base = extend(STANCES.lb, { hips: [0, hips, 0], turn: [pitch, 0, 0], spine: [spine, 0, 0] });
  const hand = (side, out, up) => ({ in: 'chest', hand: [side * (0.235 + out), 1.21 + up, 0.355], elbow: [side * 1, -0.6, -0.6], fingers: [-side * 0.1, 0.55, 1], palm: [-side * 0.8, -0.35, 0.5] });
  const upper = keyed([
    [0, { L: hand(1, 0.05, 0.02), R: hand(-1, 0.0, -0.01), turn: [pitch, 3, -3], spine: [spine, 0, 1] }],
    [0.25, { L: hand(1, 0.02, -0.01), R: hand(-1, 0.03, 0.01), turn: [pitch, 0, 0], spine: [spine, 0, -1] }],
    [0.5, { L: hand(1, 0, 0), R: hand(-1, 0.05, 0.03), turn: [pitch, -4, 2], spine: [spine, 3, -3] }],
    [0.75, { L: hand(1, 0.05, 0.03), R: hand(-1, 0.02, 0), turn: [pitch, 0, 0], spine: [spine, 0, 0] }],
    [1, { L: hand(1, 0.05, 0.02), R: hand(-1, 0.0, -0.01), turn: [pitch, 3, -3], spine: [spine, 0, 1] }],
  ], { base, loop: true });
  return authoredCycle({
    speed, cadence, duty,
    body: (p) => { const s = upper.at(p); s.hips = [0.02 * Math.sin(2 * Math.PI * (p - 0.05)), hips - 0.012 * Math.cos(4 * Math.PI * (p - duty / 2)), 0]; s.look = [0, 1.3, 9]; return s; },
    foot: (p, s, S, D) => {
      const [a, y] = stride(D, S, lift, { peak: 0.4, pull: 0.7 })(p), side = s ? -1 : 1;
      // Travelling to +x: he lands on the inside edge of the pushing foot and rolls onto its toes as he leaves.
      const heel = p < D ? 4 + 16 * smooth((p / D - 0.55) / 0.45) * (s ? 1 : 0.5) : 20 * (1 - (p - D) / (1 - D)) + 4;
      return { at: [side * width + a, y, 0.13 + side * 0.03], heel, yaw: side * 9, roll: s ? -5 * smooth(1 - Math.abs(p / D - 0.7) / 0.5) : 4 * smooth(1 - Math.abs(p / D - 0.3) / 0.5), knee: [side * 0.24, 0, 1] };
    },
  });
}

/**
 * Short choppy steps on a wide base: how a blocker moves his feet while his hands are busy. behind: how far the outside (right) foot
 * stays back. ahead: where the middle of his steps is, seen from the hips; a man who pushes has it behind him and digs off his toes.
 */
function chop({ stance, hips, width, lift, speed, cadence, duty, sway, behind = 0, ahead = 0.14, dig = 0, bob = 0.012, yaw = 10, knee = 0.3 }) {
  const hand = (side) => ({ hand: [side * 0.155, 1.235, 0.335], in: 'chest', elbow: [side * 0.8, -1, -0.5], fingers: [-side * 0.1, 0.9, 0.75], palm: [-side * 0.35, -0.6, 1] });
  const base = extend(stance, { hips: [0, hips, 0], L: hand(1), R: hand(-1) }), turn = base.turn;
  return authoredCycle({
    speed, cadence, duty,
    body: (p) => {
      const s = extend(base, {}), c = Math.cos(2 * Math.PI * (p - duty / 2));
      s.hips = [sway * c, hips - bob * Math.cos(4 * Math.PI * (p - duty / 2)), 0];
      s.turn = [turn[0], 2 * Math.sin(2 * Math.PI * p), -2.5 * c]; s.spine = [base.spine[0], -2 * Math.sin(2 * Math.PI * p), 2.5 * c];
      return s;
    },
    foot: (p, s, S, D) => { const [a, y] = stride(D, S, lift, { pull: 0.95 })(p), side = s ? -1 : 1; return { at: [side * width, y, ahead + a + side * behind / 2], heel: 5 + dig * (p < D ? smooth(p / D) : 1 - smooth((p - D) / (1 - D) * 1.4)) + 14 * smooth(1 - Math.abs(p - D - 0.1) / 0.3), yaw: side * yaw, roll: 0, knee: [side * knee, 0, 1] }; },
  });
}

/**
 * The passer, a right-hander. In the pocket (hitch) his left shoulder and left foot point up the field and his weight goes from foot to
 * foot, never flat, never still. On the way back (drop) he runs sideways: the left leg crosses in front of the right one, the hips turn
 * away with it and open again, while the shoulders stay level and half turned, the ball at his chest and his eyes on the defense.
 */
function passer({ speed, cadence, duty, hips, lift, dir, pelvis, swing, chest, L, R, shift, heel, bounce, bow }) {
  const base = extend(POSES.hold, { hips: [0, hips, 0], look: [0, 1.5, 9] }), T = 2 * Math.PI;
  return authoredCycle({
    speed, cadence, duty,
    body: (p) => {
      const s = extend(base, {}), on = Math.cos(T * (p - duty / 2)), turn = pelvis - swing * Math.cos(T * (p - 0.02)), bob = Math.cos(2 * T * (p - duty / 2));
      s.hips = [0, hips - bounce * bob, shift * on]; s.turn = [bow[0], turn, 0]; s.spine = [bow[1] + 1.5 * bob, chest - turn - 0.25 * swing * Math.cos(T * p), 0];
      for (const k of ['L', 'R']) s[k].hand[1] += 0.9 * bounce * bob; // the ball lags behind the bounce
      return s;
    },
    foot: (p, s, S, D) => { const [a, y] = stride(D, S, lift, { peak: 0.42, pull: 0.8 })(p), f = s ? R : L, off = smooth((p - D * 0.55) / 0.2) * (1 - smooth((p - D - 0.12) / 0.3)); return { at: [f[0], y, f[1] + a * dir], heel: 3 + heel * off, yaw: f[2], roll: 0, knee: [s ? -0.12 : 0.12, 0, 1] }; },
  });
}

/** Clips the gaits are cut from. */
export const GAIT_CLIPS = ['style:Neutral_FW', 'cmu:16_35', 'cmu:16_36', 'cmu:02_03', 'cmu:09_01', 'cmu:09_02', 'cmu:09_04', 'cmu:09_05', 'cmu:09_06', 'cmu:09_07', 'cmu:09_09', 'cmu:09_10', 'cmu:09_11', 'cmu:16_45', 'cmu:16_46', 'cmu:104_48', 'cmu:102_10', 'cmu:102_05', 'cmu:127_08', 'cmu:127_07'];

/** All gaits: [{ name, family, speed, stride, duty, neutral, data }]. */
export function buildGaits(clips) {
  const out = [], add = (name, family, c, dir, curl) => { const { data, neutral } = cycleFrames(c, dir, curl); out.push({ name, family, speed: c.speed, stride: c.stride, duty: c.duty, neutral, data, poses: c.poses }); };
  // Captured: how they get about when nothing is on. Written: how they move while the ball is alive.
  const walk = setLean(capturedCycle(clips, ['style:Neutral_FW'], 0.85, 1.1, 6), 3, 5);
  const jog = setLean(capturedCycle(clips, ['cmu:16_35', 'cmu:16_36', 'cmu:02_03'], 2.5, 3.3), 9, 14);
  const run = setLean(capturedCycle(clips, ['cmu:16_45', 'cmu:16_46', 'cmu:09_01', 'cmu:09_02', 'cmu:09_04', 'cmu:09_05', 'cmu:09_06', 'cmu:09_07', 'cmu:09_09', 'cmu:09_10', 'cmu:09_11'], 3.4, 4.8), 13, 21);
  jog.stride *= 0.93; for (const c of [jog, run]) c.edge = [0.05, 0.08]; // in the capture room they lope; men in pads at this speed take shorter steps
  add('walk', 'easy', walk, 1, 0.45); add('jog', 'easy', jog, 1, 0.55); add('run', 'easy', run, 1, 0.6);
  add('creep', 'fwd', runner(RUNS.creep), 1, 0.35); add('trot', 'fwd', runner(RUNS.trot), 1, 0.6); add('stride', 'fwd', runner(RUNS.stride), 1, 0.62); add('sprint', 'fwd', runner(RUNS.sprint), 1, 0.55); add('strut', 'strut', runner(RUNS.strut), 1, 0.4); add('burst', 'burst', runner(RUNS.burst), 1, 0.6); add('brake', 'brake', runner(RUNS.brake), 1, 0.35);
  add('backwalk', 'back', backpedal({ speed: 1.0, cadence: 2.3, duty: 0.60, hips: 0.855, pitch: 25, spine: 14, lift: 0.05, swing: 0.4, width: 0.12 }), -1, 0.4);
  add('backpedal', 'back', backpedal({ speed: 3.8, cadence: 4.1, duty: 0.42, hips: 0.815, pitch: 33, spine: 17, lift: 0.085, swing: 1, width: 0.115 }), -1, 0.45);
  add('sidestep', 'side', shuffle({ speed: 1.0, cadence: 3.2, duty: 0.55, hips: 0.825, lift: 0.05, width: 0.24, pitch: 28, spine: 14 }), 0, 0.3);
  add('shuffle', 'side', shuffle({ speed: 3.0, cadence: 4.8, duty: 0.36, hips: 0.79, lift: 0.06, width: 0.27, pitch: 33 }), 0, 0.3);
  add('chop', 'chop', chop({ stance: STANCES.two, hips: 0.77, width: 0.27, lift: 0.12, speed: 1.1, cadence: 4.0, duty: 0.55, sway: 0.045, bob: 0.018 }), 1, 0.3);
  // Moving a man against his will: the feet behind the hips, the knees coming up under him, every step off the toes.
  add('drive', 'drive', chop({ stance: STANCES.two, hips: 0.76, width: 0.19, lift: 0.17, speed: 1.6, cadence: 4.2, duty: 0.54, sway: 0.035, ahead: -0.02, dig: 40, bob: 0.02, yaw: 7, knee: 0.16 }), 1, 0.3);
  // The pass set: sunk between feet that never come together, flat quick steps back, the outside foot behind the inside one.
  add('set', 'set', chop({ stance: STANCES.two, hips: 0.70, width: 0.375, lift: 0.085, speed: 2.2, cadence: 4.4, duty: 0.56, sway: 0.05, behind: 0.24, bob: 0.018 }), 1, 0.3);
  add('hitch', 'pocket', passer({ speed: 1.4, cadence: 4.0, duty: 0.56, hips: 0.800, lift: 0.105, dir: 1, pelvis: -66, swing: 6, chest: -62, L: [0.15, 0.36, -34], R: [-0.19, -0.33, -86], shift: 0.085, heel: 34, bounce: 0.024, bow: [9, 9] }), 1, 0.3);
  add('drop', 'drop', passer({ speed: 4.2, cadence: 4.5, duty: 0.36, hips: 0.855, lift: 0.085, dir: -1, pelvis: -94, swing: 24, chest: -72, L: [-0.10, 0.02, -100], R: [0.04, 0.02, -122], shift: 0, heel: 40, bounce: 0.016, bow: [9, 7] }), -1, 0.3);
  return out;
}
export { OFFSET };
