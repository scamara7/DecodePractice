// Turns captured walking, running and shuffling into clean looping cycles.
//
// Phase 0 is the left foot landing, phase 0.5 the right foot landing, in every cycle, so that any two
// gaits can be blended at the same phase. A cycle lives in a frame that travels at constant speed along
// the path (+z of a "gait frame" is where the body travels, or the body's facing for sideways gaits).
import { N, B, MIRROR, OFFSET, makePose, makeWorldPose, fk } from '../../src/anim/skeleton.js';
import { qAxis, qMul, qRot, qConj, qNorm, qCopy, qNlerp, wrap } from '../../src/core/math.js';
import { clipFk } from './retarget.mjs';

export const K = 32;
const W = makeWorldPose();

/** World path of both balls of the feet, both heels and the pelvis heading, per frame. */
export function trackFeet(clip) {
  const n = clip.frames, out = { ball: [new Float64Array(n * 3), new Float64Array(n * 3)], heel: [new Float64Array(n * 3), new Float64Array(n * 3)], yaw: new Float64Array(n), chestYaw: new Float64Array(n) };
  const v = [0, 0, 0];
  for (let f = 0; f < n; f++) {
    clipFk(clip, f, W);
    for (let s = 0; s < 2; s++) {
      const toe = (s ? B.toeR : B.toeL) * 3, foot = (s ? B.footR : B.footL);
      for (let k = 0; k < 3; k++) out.ball[s][f * 3 + k] = W.p[toe + k];
      qRot(v, 0, W.q, foot * 4, 0, -0.075, -0.05);
      for (let k = 0; k < 3; k++) out.heel[s][f * 3 + k] = W.p[foot * 3 + k] + v[k];
    }
    qRot(v, 0, W.q, 0, 0, 0, 1); out.yaw[f] = Math.atan2(v[0], v[2]);
    qRot(v, 0, W.q, B.chest * 4, 0, 0, 1); out.chestYaw[f] = Math.atan2(v[0], v[2]);
  }
  return out;
}

/** Contact flags per foot: the ball or the heel is near the ground and not travelling. */
export function contacts(clip, feet, { height = 0.045, speed = 0.9 } = {}) {
  const n = clip.frames, fps = clip.fps, res = [new Uint8Array(n), new Uint8Array(n)];
  for (let s = 0; s < 2; s++) {
    const b = feet.ball[s], h = feet.heel[s];
    const lowB = quantile(column(b, n, 1), 0.06), lowH = quantile(column(h, n, 1), 0.06);
    for (let f = 0; f < n; f++) {
      const a = Math.max(0, f - 1), c = Math.min(n - 1, f + 1), dt = (c - a) / fps;
      const vb = Math.hypot(b[c * 3] - b[a * 3], b[c * 3 + 2] - b[a * 3 + 2]) / dt, vh = Math.hypot(h[c * 3] - h[a * 3], h[c * 3 + 2] - h[a * 3 + 2]) / dt;
      if ((b[f * 3 + 1] < lowB + height && vb < speed) || (h[f * 3 + 1] < lowH + height * 0.7 && vh < speed * 0.8)) res[s][f] = 1;
    }
    close(res[s], 3); open(res[s], 3);
  }
  return res;
}
const column = (a, n, k) => Array.from({ length: n }, (_, i) => a[i * 3 + k]);
export function quantile(list, q) { const a = [...list].sort((x, y) => x - y); return a[Math.min(a.length - 1, Math.floor(a.length * q))]; }
/** Fill gaps shorter than n frames, then drop islands shorter than n frames. */
function close(a, n) { let last = -99; for (let i = 0; i < a.length; i++) if (a[i]) { if (i - last > 1 && i - last <= n) a.fill(1, last + 1, i); last = i; } }
function open(a, n) { let i = 0; while (i < a.length) { if (!a[i]) { i++; continue; } let j = i; while (j < a.length && a[j]) j++; if (j - i < n && i > 0 && j < a.length) a.fill(0, i, j); i = j; } }

/** Landings and lift-offs of a foot as frame numbers. */
export function events(flags) {
  const down = [], up = [];
  for (let i = 1; i < flags.length; i++) { if (flags[i] && !flags[i - 1]) down.push(i); if (!flags[i] && flags[i - 1]) up.push(i); }
  return { down, up };
}

/** Reads a pose at a fractional frame, turned by -yaw and moved by -origin. */
function sample(clip, f, yaw, ox, oz, out) {
  const i = Math.max(0, Math.min(clip.frames - 2, Math.floor(f))), u = f - i, a = i * N * 4, b = a + N * 4;
  for (let k = 0; k < N; k++) qNlerp(out.q, k * 4, clip.q, a + k * 4, clip.q, b + k * 4, u);
  const x = clip.root[i * 3] * (1 - u) + clip.root[i * 3 + 3] * u - ox, z = clip.root[i * 3 + 2] * (1 - u) + clip.root[i * 3 + 5] * u - oz;
  const c = Math.cos(yaw), s = Math.sin(yaw);
  out.root[0] = x * c - z * s; out.root[2] = x * s + z * c; out.root[1] = clip.root[i * 3 + 1] * (1 - u) + clip.root[i * 3 + 4] * u;
  const t = new Float64Array(8); qAxis(t, 0, 0, 1, 0, -yaw); qMul(t, 4, t, 0, out.q, 0); qCopy(out.q, 0, t, 4);
  return out;
}

/**
 * Cuts one cycle out of a clip: frames a..b between two left landings, m the right landing between them.
 * facing: 'travel' turns the direction of travel to +z, 'body' the average chest heading.
 */
export function cutCycle(clip, a, m, b, { facing = 'travel', feet = trackFeet(clip) } = {}) {
  const dx = clip.root[b * 3] - clip.root[a * 3], dz = clip.root[b * 3 + 2] - clip.root[a * 3 + 2];
  const travel = Math.atan2(dx, dz), dist = Math.hypot(dx, dz), time = (b - a) / clip.fps;
  let sx = 0, sz = 0; for (let f = a; f < b; f++) { sx += Math.sin(feet.chestYaw[f]) + Math.sin(feet.yaw[f]); sz += Math.cos(feet.chestYaw[f]) + Math.cos(feet.yaw[f]); }
  const body = Math.atan2(sx, sz), yaw = facing === 'travel' ? travel : body;
  const poses = [];
  for (let k = 0; k <= K; k++) {
    const p = k / K, f = p < 0.5 ? a + (m - a) * p * 2 : m + (b - m) * (p - 0.5) * 2, u = (f - a) / (b - a);
    poses.push(sample(clip, f, yaw, clip.root[a * 3] + dx * u, clip.root[a * 3 + 2] + dz * u, makePose()));
  }
  // Share the mismatch between the end and the start of the loop along the whole cycle.
  const t = new Float64Array(12), first = poses[0], last = poses[K];
  for (let i = 0; i < N; i++) {
    qConj(t, 0, last.q, i * 4); qMul(t, 4, t, 0, first.q, i * 4); // last * t = first
    if (t[7] < 0) for (let k = 4; k < 8; k++) t[k] = -t[k];
    for (let k = 0; k <= K; k++) {
      const w = k / K - 0.5, q = poses[k].q;
      t[8] = t[4] * w; t[9] = t[5] * w; t[10] = t[6] * w; t[11] = 1 + (t[7] - 1) * Math.abs(w);
      qNorm(t, 8); qMul(t, 0, q, i * 4, t, 8); qCopy(q, i * 4, t, 0);
    }
  }
  for (let c = 0; c < 3; c++) { const e = first.root[c] - last.root[c]; for (let k = 0; k <= K; k++) poses[k].root[c] += e * (k / K - 0.5); }
  poses.pop();
  // Lateral and fore-aft sway is kept, its average is not: the ground point is under the pelvis.
  for (const c of [0, 2]) { let s = 0; for (const p of poses) s += p.root[c]; for (const p of poses) p.root[c] -= s / K; }
  return { poses, speed: dist / time, stride: dist, time, rel: wrap(travel - body) };
}

/** Average of several cycles (same phase layout). */
export function averageCycles(list) {
  const poses = [];
  for (let k = 0; k < K; k++) {
    const p = makePose(); p.q.fill(0); p.root.fill(0);
    for (const c of list) {
      const s = c.poses[k];
      for (let i = 0; i < N; i++) { const o = i * 4, r = list[0].poses[k].q; const d = s.q[o] * r[o] + s.q[o + 1] * r[o + 1] + s.q[o + 2] * r[o + 2] + s.q[o + 3] * r[o + 3]; for (let j = 0; j < 4; j++) p.q[o + j] += d < 0 ? -s.q[o + j] : s.q[o + j]; }
      for (let j = 0; j < 3; j++) p.root[j] += s.root[j] / list.length;
    }
    for (let i = 0; i < N; i++) qNorm(p.q, i * 4);
    poses.push(p);
  }
  const mean = (k) => list.reduce((a, c) => a + c[k], 0) / list.length;
  return { poses, speed: mean('speed'), stride: mean('stride'), time: mean('time') };
}

export function mirrorOf(p) {
  const m = makePose();
  for (let i = 0; i < N; i++) { const s = MIRROR[i] * 4, o = i * 4; m.q[o] = p.q[s]; m.q[o + 1] = -p.q[s + 1]; m.q[o + 2] = -p.q[s + 2]; m.q[o + 3] = p.q[s + 3]; }
  m.root[0] = -p.root[0]; m.root[1] = p.root[1]; m.root[2] = p.root[2];
  return m;
}
/** A cycle and its mirror image half a cycle later, averaged: no limp, no favourite arm. */
export function symmetric(c) {
  const flipped = { ...c, poses: c.poses.map((_, k) => mirrorOf(c.poses[(k + K / 2) % K])) };
  return averageCycles([c, flipped]);
}
export function mirrorCycle(c) { return { ...c, poses: c.poses.map((_, k) => mirrorOf(c.poses[(k + K / 2) % K])) }; }

/** Low-pass over phase: keeps the first h harmonics of every channel, so marker jitter goes and the loop is seamless. */
export function smoothCycle(c, h = 6) {
  const n = K, chans = N * 4 + 3, src = new Float64Array(n * chans);
  for (let k = 0; k < n; k++) {
    const p = c.poses[k], prev = k ? c.poses[k - 1] : null;
    for (let i = 0; i < N; i++) {
      const o = i * 4; let s = 1;
      if (prev) { const d = p.q[o] * prev.q[o] + p.q[o + 1] * prev.q[o + 1] + p.q[o + 2] * prev.q[o + 2] + p.q[o + 3] * prev.q[o + 3]; if (d < 0) for (let j = 0; j < 4; j++) p.q[o + j] = -p.q[o + j]; }
      for (let j = 0; j < 4; j++) src[k * chans + o + j] = s * p.q[o + j];
    }
    for (let j = 0; j < 3; j++) src[k * chans + N * 4 + j] = p.root[j];
  }
  const out = c.poses.map(() => makePose());
  for (let ch = 0; ch < chans; ch++) {
    const a = new Float64Array(h + 1), b = new Float64Array(h + 1);
    for (let m = 0; m <= h; m++) for (let k = 0; k < n; k++) { const w = 2 * Math.PI * m * k / n, x = src[k * chans + ch]; a[m] += x * Math.cos(w); b[m] += x * Math.sin(w); }
    for (let k = 0; k < n; k++) {
      let x = a[0] / n;
      for (let m = 1; m <= h; m++) { const w = 2 * Math.PI * m * k / n; x += 2 / n * (a[m] * Math.cos(w) + b[m] * Math.sin(w)); }
      if (ch < N * 4) out[k].q[ch] = x; else out[k].root[ch - N * 4] = x;
    }
  }
  for (const p of out) for (let i = 0; i < N; i++) qNorm(p.q, i * 4);
  return { ...c, poses: out };
}

/** All full cycles of a clip whose speed is steady and whose path is reasonably straight. */
export function findCycles(clip, options = {}) {
  const feet = trackFeet(clip), flags = contacts(clip, feet, options), L = events(flags[0]), Rr = events(flags[1]);
  const out = [];
  for (let i = 0; i + 1 < L.down.length; i++) {
    const a = L.down[i], b = L.down[i + 1], m = Rr.down.find((x) => x > a && x < b);
    if (!m) continue;
    const mid = (m - a) / (b - a); if (mid < 0.36 || mid > 0.64) continue;
    const c = cutCycle(clip, a, m, b, { ...options, feet });
    const upL = L.up.find((x) => x > a), upR = Rr.up.find((x) => x > m);
    out.push({ ...c, a, m, b, duty: [upL ? (upL - a) / (b - a) : NaN, upR ? (upR - m) / (b - a) : NaN] });
  }
  return { cycles: out, flags, feet, L, R: Rr };
}
export { fk, OFFSET };
