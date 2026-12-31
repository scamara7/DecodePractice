// Getting up from the grass, out of recordings of people who do just that (CMU, subjects 113, 114, 139 and 140).
//
// A man gets up toward his feet: from his belly he pushes himself back over his knees, from his back he rocks forward onto his
// soles, and he ends half a metre to a metre from where he lay. Before one of ours can use a recording it needs
//   pads       he lies and kneels higher on the grass than the man in the capture suit did
//   contacts   a hand or a foot that is put down stays exactly where it is, with the palm flat on the grass
//   our pace   players take about two seconds, the people in the recordings three to five
//   his way    how he travels and turns is taken out of the frames and handed to the simulation (path), which moves him along it,
//              so his feet stand still on the field while his body comes over them
import { N, B, REST, PARENT, makePose, makeWorldPose, fk } from '../../src/anim/skeleton.js';
import { LEG, ARM, solveLimb, bulge, frameQuat } from '../../src/anim/ik.js';
import { FRAME } from '../../src/anim/library.js';
import { qAxis, qMul, qRot, qConj, qNorm, qCopy, qNlerp, smooth, smoothstep, lerp } from '../../src/core/math.js';
import { poseToFrame, alignSigns } from './frames.mjs';
import { BALL_Y, halfTwist } from './rig.mjs';

/** time: [seconds in the game, seconds in the recording] pairs. turn: he really turns on his way up (otherwise what he turns is taken as noise and kept in the pose). off: contacts the finder sees that are none. */
export const RISES = {
  // from the belly
  getupFront: { id: 'cmu:139_16', belly: true, time: [[0, 1.16], [0.42, 1.68], [0.80, 2.14], [1.30, 2.76], [1.66, 3.24], [2.05, 3.72]] },                     // both hands, all fours, both feet under him at once
  getupFrontKnee: { id: 'cmu:139_17', belly: true, time: [[0, 1.10], [0.42, 1.78], [0.88, 2.50], [1.44, 3.50], [1.84, 4.22], [2.15, 4.75], [2.40, 5.22]] }, // over one knee
  getupFrontCrawl: { id: 'cmu:140_01', belly: true, time: [[0, 1.30], [0.40, 1.92], [0.82, 2.56], [1.25, 3.28], [1.65, 3.86], [2.00, 4.30], [2.25, 4.66]] }, // one knee is already under him
  getupFrontTired: { id: 'cmu:114_02', belly: true, turn: true, time: [[0, 4.70], [0.35, 5.60], [0.75, 6.70], [1.10, 7.60], [1.50, 8.60], [1.95, 9.40], [2.35, 10.05], [2.65, 10.50]] }, // from his side; a hand on his own knee at last
  // from the back
  getupBack: { id: 'cmu:140_09', belly: false, time: [[0, 0.62], [0.55, 1.60], [0.95, 2.40], [1.35, 3.18], [1.70, 3.70], [2.05, 4.24], [2.30, 4.70]] },     // sits up, one hand behind him, rocks onto his feet
  getupBackKnee: { id: 'cmu:140_03', belly: false, time: [[0, 1.30], [0.55, 2.30], [0.95, 3.05], [1.40, 4.10], [1.80, 4.95], [2.15, 5.55], [2.45, 6.08]] }, // from his side; over one knee
  getupBackRoll: { id: 'cmu:113_08', belly: false, turn: true, time: [[0, 9.70], [0.50, 10.70], [0.95, 11.45], [1.40, 12.20], [1.75, 12.80], [2.10, 13.25], [2.35, 13.65]] }, // turns over his hip and squats up
};
export const RISE_CLIPS = [...new Set(Object.values(RISES).map((r) => r.id))];

const HZ = 60, STEPS = 24; // samples a second here, and parts of the path
const PALM_Y = 0.068, KNEE_Y = 0.072; // the wrist over a hand that carries weight, the knee joint over a knee that does
const SOLID = [[B.hips, -0.075, 0, 0, 0.13], [B.hips, 0.075, 0, 0, 0.13], [B.chest, -0.15, 1.42 - REST[B.chest * 3 + 1], -0.01, 0.14], [B.chest, 0.15, 1.42 - REST[B.chest * 3 + 1], -0.01, 0.14], [B.head, 0, 1.76 - REST[B.head * 3 + 1], 0.02 - REST[B.head * 3 + 2], 0.145]]; // as in motion.js: what lies on the grass first
const restHand = [0, 1].map((s) => { const q = new Float64Array(4), r = new Float64Array(4); frameQuat(q, 0, s ? -1 : 1, 0, 0, 0, -1, 0); qConj(r, 0, q, 0); return r; });
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const gauss = (v, s) => { const r = Math.ceil(s * 3), k = []; for (let i = -r; i <= r; i++) k.push(Math.exp(-i * i / (2 * s * s))); return v.map((_, i) => { let a = 0, w = 0; for (let j = -r; j <= r; j++) { const m = Math.max(0, Math.min(v.length - 1, i + j)); a += v[m] * k[j + r]; w += k[j + r]; } return a / w; }); };
const along = (T, t) => { let i = 0; while (i < T.length - 2 && t > T[i + 1][0]) i++; const [a, b] = [T[i], T[i + 1]], u = (t - a[0]) / (b[0] - a[0]); // monotone cubic: his pace changes smoothly
  const m = (j) => { if (j <= 0 || j >= T.length - 1) { const [p, q] = j <= 0 ? [T[0], T[1]] : [T[j - 1], T[j]]; return (q[1] - p[1]) / (q[0] - p[0]); } const l = (T[j][1] - T[j - 1][1]) / (T[j][0] - T[j - 1][0]), r = (T[j + 1][1] - T[j][1]) / (T[j + 1][0] - T[j][0]); return 2 * l * r / (l + r); }, h = b[0] - a[0], u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * a[1] + (u3 - 2 * u2 + u) * h * m(i) + (3 * u2 - 2 * u3) * b[1] + (u3 - u2) * h * m(i + 1); };

function sample(clip, t, pose) {
  const x = Math.max(0, Math.min(clip.frames - 1.001, t * clip.fps)), f = Math.floor(x), u = x - f;
  for (let k = 0; k < 3; k++) pose.root[k] = lerp(clip.root[f * 3 + k], clip.root[f * 3 + 3 + k], u);
  for (let b = 0; b < N; b++) { qNlerp(pose.q, b * 4, clip.q, (f * N + b) * 4, clip.q, ((f + 1) * N + b) * 4, u); qNorm(pose.q, b * 4); }
  return pose;
}
const toLocal = (W, pose, b) => { const q = new Float64Array(8); qConj(q, 0, W.q, PARENT[b] * 4); qMul(q, 4, q, 0, W.q, b * 4); qNorm(q, 4); qCopy(pose.q, b * 4, q, 4); };
/** Turns a whole pose about the vertical and moves it over the field. */
function moveBy(pose, yaw, x, z) { const c = Math.cos(yaw), s = Math.sin(yaw), px = pose.root[0], pz = pose.root[2], q = new Float64Array(8); pose.root[0] = px * c + pz * s + x; pose.root[2] = pz * c - px * s + z; qAxis(q, 0, 0, 1, 0, yaw); qMul(q, 4, q, 0, pose.q, 0); qCopy(pose.q, 0, q, 4); }

/** Where a hand or a foot rests: runs of samples in which it is low and hardly moves. */
function rests(P, low, slow, off = []) {
  const n = P.length, v = P.map((p, i) => { const a = P[Math.max(0, i - 2)], b = P[Math.min(n - 1, i + 2)]; return Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) * HZ / (Math.min(n - 1, i + 2) - Math.max(0, i - 2)); }), on = P.map((p, i) => p[1] < low && v[i] < slow), out = [];
  for (let i = 0; i < n; i++) if (on[i]) { let j = i; while (j + 1 < n && (on[j + 1] || on[j + 2] || on[j + 3])) j++; if (j - i >= 7 && !off.some(([a, b]) => i / HZ < b && j / HZ > a)) out.push([i, j]); i = j; }
  return out;
}
/** The path of a hand or a foot with every rest nailed to one point y above the grass, and what is between them carried along. */
function nailed(P, runs, y) {
  const n = P.length, off = P.map(() => [0, 0, 0]), pins = runs.map(([a, b]) => { const m = [0, y, 0]; for (let i = a; i <= b; i++) { m[0] += P[i][0] / (b - a + 1); m[2] += P[i][2] / (b - a + 1); } return m; }), w = new Array(n).fill(0);
  runs.forEach(([a, b], k) => { for (let i = a; i <= b; i++) { for (let j = 0; j < 3; j++) off[i][j] = pins[k][j] - P[i][j]; w[i] = 1; } });
  const fade = 14, edge = (k, i) => pins[k].map((v, j) => v - P[i][j]);
  for (let k = 0; k <= runs.length; k++) { const a = k ? runs[k - 1][1] : -1, b = k < runs.length ? runs[k][0] : n, A = k ? edge(k - 1, a) : [0, 0, 0], C = k < runs.length ? edge(k, b) : [0, 0, 0];
    for (let i = a + 1; i < b; i++) { const u = k === 0 ? smooth(1 - (b - i) / fade) : k === runs.length ? smooth((i - a) / fade) : smooth((i - a) / (b - a)); for (let j = 0; j < 3; j++) off[i][j] = A[j] * (1 - u) + C[j] * u; w[i] = Math.max(k ? 1 - smooth((i - a) / 9) : 0, k < runs.length ? 1 - smooth((b - i) / 9) : 0); } }
  return { at: P.map((p, i) => [p[0] + off[i][0], Math.max(y * 0.8, p[1] + off[i][1]), p[2] + off[i][2]]), w };
}

/** clips: id to retargeted recording. Returns { name: { data, n, dur, up, low, path, shown } }; path = STEPS + 1 rows of x, z, yaw, height of the hips and of the chest. */
export function buildRises(clips, { say = null, only = null } = {}) {
  const out = {}, W = makeWorldPose(), v = new Float64Array(12), q = new Float64Array(16);
  for (const [name, R] of Object.entries(RISES)) {
    if (only && !only.includes(name)) continue;
    const clip = clips.get(R.id), dur = R.time.at(-1)[0], n = Math.round(dur * HZ) + 1, poses = [];
    for (let i = 0; i < n; i++) poses.push(sample(clip, along(R.time, i / HZ), makePose()));
    // His own frame: he lies along z and will stand up facing +z; the origin is under his hips.
    fk(poses[0], 1, W); const P = W.p, side = R.belly ? 1 : -1, h0 = Math.atan2((P[B.chest * 3] - P[0]) * side, (P[B.chest * 3 + 2] - P[2]) * side), x0 = P[0], z0 = P[2];
    for (const p of poses) { p.root[0] -= x0; p.root[2] -= z0; moveBy(p, -h0, 0, 0); }
    // Pads: the trunk lies on the grass and not in it, and so does a knee he kneels on.
    const need = poses.map((p) => { fk(p, 1, W); let up = 0; for (const [b, x, y, z, r] of SOLID) { qRot(v, 0, W.q, b * 4, x, y, z); up = Math.max(up, r - P[b * 3 + 1] - v[1]); } for (const L of LEG) { const k = L.lower * 3, h = L.upper * 3, steep = (P[h + 1] - P[k + 1]) / L.l1; up = Math.max(up, (KNEE_Y - P[k + 1]) * smoothstep(0.5, 0.85, steep)); } return up; });
    const lifted = gauss(need.map((_, i) => Math.max(...need.slice(Math.max(0, i - 3), i + 4))), 4);
    // What is put down stays down.
    const hands = [[], []], feet = [[], []], pole = [[], []], point = [[], []];
    poses.forEach((p) => { fk(p, 1, W); for (let s = 0; s < 2; s++) { const h = ARM[s].end * 3, t = (LEG[s].end + 1) * 3; hands[s].push([P[h], P[h + 1], P[h + 2]]); feet[s].push([P[t], P[t + 1], P[t + 2]]); bulge(W, ARM[s], v); const l = Math.hypot(v[0], v[1], v[2]); pole[s].push([v[0], v[1], v[2]].map((k) => k / Math.max(l, 0.02))); qRot(v, 0, W.q, ARM[s].end * 4, s ? -1 : 1, 0, 0); point[s].push([v[0], v[2]]); } });
    const hold = [], stand = [];
    for (let s = 0; s < 2; s++) {
      const hr = rests(hands[s], 0.24, 0.42, R.off?.[s ? 'handR' : 'handL']), fr = rests(feet[s], 0.10, 0.45, R.off?.[s ? 'footR' : 'footL']);
      hold.push(nailed(hands[s], hr, PALM_Y)); stand.push({ ...nailed(feet[s], fr, BALL_Y), on: feet[s].map((_, i) => +fr.some(([a, b]) => i >= a && i <= b)) });
      say?.(`${name} ${s ? 'right' : 'left '} hand rests ${hr.map(([a, b]) => `${(a / HZ).toFixed(2)}-${(b / HZ).toFixed(2)}`).join(' ') || '-'}   foot ${fr.map(([a, b]) => `${(a / HZ).toFixed(2)}-${(b / HZ).toFixed(2)}`).join(' ') || '-'}`);
    }
    poses.forEach((p, i) => {
      p.root[1] += lifted[i]; fk(p, 1, W);
      for (let s = 0; s < 2; s++) {
        const L = ARM[s], k = L.end * 4, w = hold[s].w[i], at = hold[s].at[i]; let [fx, fz] = point[s][i]; const l = Math.hypot(fx, fz) || 1; fx /= l; fz /= l;
        qCopy(q, 0, W.q, k); frameQuat(q, 4, fx, -0.06, fz, 0, -1, 0); qMul(q, 8, q, 4, restHand[s], 0); qNlerp(q, 12, q, 0, q, 8, w);
        const pl = pole[s][i]; solveLimb(W, L, at[0], at[1], at[2], pl[0], pl[1] + 0.02, pl[2]); qCopy(W.q, k, q, 12); halfTwist(W.q, L.lower * 4, k); toLocal(W, p, L.upper); toLocal(W, p, L.lower); toLocal(W, p, L.end);
      }
    });
    // His way over the field: under his hips, in STEPS straight pieces, so that the simulation walks exactly the same line.
    const hx = gauss(poses.map((p) => p.root[0]), 6), hz = gauss(poses.map((p) => p.root[2]), 6); fk(poses[n - 1], 1, W); qRot(v, 0, W.q, 0, 0, 0, 1);
    const faces = R.turn ? wrap(Math.atan2(v[0], v[2])) : 0, off = poses.findIndex((p) => p.root[1] > 0.3) / HZ, path = [], round = (x) => +x.toFixed(3) || 0;
    for (let i = 0; i <= STEPS; i++) { const x = i / STEPS * (n - 1), a = Math.floor(x), b = Math.min(n - 1, a + 1), u = x - a, on = smoothstep(0, 0.15, i / STEPS); path.push([round(lerp(hx[a], hx[b], u) * on), round(lerp(hz[a], hz[b], u) * on), round(faces * smoothstep(off * 0.7, dur * 0.95, i / STEPS * dur))]); }
    const low = (() => { fk(poses[0], 1, W); const d = P[B.upperArmR * 3 + 1] - P[B.upperArmL * 3 + 1]; return Math.abs(d) > 0.14 ? Math.sign(d) : 0; })();
    for (let i = 0; i <= STEPS; i++) { fk(poses[Math.round(i / STEPS * (n - 1))], 1, W); path[i].push(+P[1].toFixed(2), +P[B.chest * 3 + 1].toFixed(2)); }
    const way = (i) => { const x = i / (n - 1) * STEPS, a = Math.min(STEPS - 1, Math.floor(x)), u = x - a; return [0, 1, 2].map((k) => lerp(path[a][k], path[a + 1][k], u)); };
    const F30 = Math.round(dur * 30) + 1, data = new Float32Array(F30 * FRAME), shown = [];
    let up = dur; for (let f = 0; f < F30; f++) {
      const i = Math.min(n - 1, Math.round(f / (F30 - 1) * (n - 1))), p = makePose(), [mx, mz, yaw] = way(i); p.root.set(poses[i].root); p.q.set(poses[i].q); p.root[0] -= mx; p.root[2] -= mz; moveBy(p, -yaw, 0, 0);
      poseToFrame(p, [stand[0].on[i], stand[1].on[i]], [0, 1].map((s) => lerp(0.35, 0.04, hold[s].w[i])), data, f * FRAME);
      for (let s = 0; s < 2; s++) { const c = Math.cos(-yaw), S = Math.sin(-yaw), x = stand[s].at[i][0] - mx, z = stand[s].at[i][2] - mz, l = f * FRAME + 49 + s * 11; data[l] = x * c + z * S; data[l + 1] = stand[s].at[i][1]; data[l + 2] = z * c - x * S; }
      shown.push({ pose: p, way: [mx, mz, yaw] }); fk(p, 1, W); const c = B.chest * 3, tall = Math.hypot(P[c] - P[0], P[c + 1] - P[1], P[c + 2] - P[2]); if (up === dur && P[1] > 0.80 && (P[c + 1] - P[1]) / tall > 0.80) up = f / 30;
    }
    alignSigns(data, F30); out[name] = { data, n: F30, dur, up: +Math.min(up, dur - 0.1).toFixed(2), low, path, shown };
    say?.(`${name}: ${dur} s, stands at ${out[name].up}, ends ${path.at(-1).slice(0, 3).map((x) => x.toFixed(2)).join(' / ')} (left / ahead / turn), lies on ${low > 0 ? 'the left' : low < 0 ? 'the right' : 'no'} shoulder, lifted at most ${(Math.max(...lifted) * 100).toFixed(0)} cm`);
  }
  return out;
}
