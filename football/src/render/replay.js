// Records what every man and the ball really did, tick by tick, and plays it back at any speed from any camera.
// Only the hips position and the world rotations are kept: bones have fixed lengths, so the rest is rebuilt exactly.
import { N, PARENT, OFFSET, makeWorldPose } from '../anim/skeleton.js';

const MEN = 22, Q = N * 4, HZ = 60, I16 = 32767;

/** Joint positions from the hips and the world rotations. */
export function rebuild(W, scale) {
  const p = W.p, q = W.q;
  W.scale = scale;
  for (let i = 1; i < N; i++) {
    const j = PARENT[i], a = j * 4, x = q[a], y = q[a + 1], z = q[a + 2], w = q[a + 3];
    const vx = OFFSET[i * 3] * scale, vy = OFFSET[i * 3 + 1] * scale, vz = OFFSET[i * 3 + 2] * scale;
    const tx = 2 * (y * vz - z * vy), ty = 2 * (z * vx - x * vz), tz = 2 * (x * vy - y * vx);
    p[i * 3] = p[j * 3] + vx + w * tx + y * tz - z * ty;
    p[i * 3 + 1] = p[j * 3 + 1] + vy + w * ty + z * tx - x * tz;
    p[i * 3 + 2] = p[j * 3 + 2] + vz + w * tz + x * ty - y * tx;
  }
  return W;
}

/** out = a blended toward b by t. Positions blend, rotations take the short way round. */
export function blendWorld(a, b, t, out, scale) {
  for (let i = 0; i < 3; i++) out.p[i] = a.p[i] + (b.p[i] - a.p[i]) * t;
  for (let i = 0; i < Q; i += 4) {
    const s = a.q[i] * b.q[i] + a.q[i + 1] * b.q[i + 1] + a.q[i + 2] * b.q[i + 2] + a.q[i + 3] * b.q[i + 3] < 0 ? -t : t, r = 1 - t;
    const x = a.q[i] * r + b.q[i] * s, y = a.q[i + 1] * r + b.q[i + 1] * s, z = a.q[i + 2] * r + b.q[i + 2] * s, w = a.q[i + 3] * r + b.q[i + 3] * s;
    const l = 1 / (Math.sqrt(x * x + y * y + z * z + w * w) || 1);
    out.q[i] = x * l; out.q[i + 1] = y * l; out.q[i + 2] = z * l; out.q[i + 3] = w * l;
  }
  return rebuild(out, scale);
}

export class Recorder {
  constructor(seconds = 24) {
    this.cap = seconds * HZ;
    this.hips = new Float32Array(this.cap * MEN * 3);
    this.rot = new Int16Array(this.cap * MEN * Q);
    this.ball = new Float32Array(this.cap * 8);      // position, axis, roll about the axis, height hint unused
    this.focus = new Int8Array(this.cap);
    this.scale = new Float32Array(MEN).fill(1);
    this.clear();
    this.A = makeWorldPose(); this.B = makeWorldPose();
  }
  clear() { this.n = 0; this.events = []; this.track = []; this.meta = null; this.snapAt = 0; }
  get length() { return this.n / HZ; }

  /** worlds: array of 22 world poses for this tick. */
  push(worlds, ball, focus) {
    if (this.n >= this.cap) return false;
    const k = this.n++;
    for (let i = 0; i < MEN; i++) {
      const W = worlds[i], h = (k * MEN + i) * 3, r = (k * MEN + i) * Q;
      this.hips[h] = W.p[0]; this.hips[h + 1] = W.p[1]; this.hips[h + 2] = W.p[2];
      for (let j = 0; j < Q; j++) this.rot[r + j] = W.q[j] * I16;
    }
    const b = k * 8; this.ball[b] = ball.p.x; this.ball[b + 1] = ball.p.y; this.ball[b + 2] = ball.p.z;
    this.ball[b + 3] = ball.axis.x; this.ball[b + 4] = ball.axis.y; this.ball[b + 5] = ball.axis.z; this.ball[b + 6] = ball.roll || 0;
    this.focus[k] = focus;
    return true;
  }
  /** Forget everything but the last few ticks: a long wait at the line should not fill the tape. */
  keepLast(ticks) {
    const from = this.n - ticks; if (from <= 0) return;
    this.hips.copyWithin(0, from * MEN * 3, this.n * MEN * 3); this.rot.copyWithin(0, from * MEN * Q, this.n * MEN * Q); this.ball.copyWithin(0, from * 8, this.n * 8); this.focus.copyWithin(0, from, this.n);
    this.n = ticks; for (const e of this.events) e.at -= from / HZ; this.events = this.events.filter((e) => e.at >= 0);
    for (const e of this.track) e.at -= from / HZ; this.track = this.track.filter((e) => e.at >= 0);
  }
  read(k, i, W) {
    const h = (k * MEN + i) * 3, r = (k * MEN + i) * Q;
    W.p[0] = this.hips[h]; W.p[1] = this.hips[h + 1]; W.p[2] = this.hips[h + 2];
    for (let j = 0; j < Q; j++) W.q[j] = this.rot[r + j] / I16;
  }
  /** World pose of man i at time t seconds. */
  pose(t, i, out) {
    const f = Math.max(0, Math.min(this.n - 1.001, t * HZ)), k = Math.floor(f);
    this.read(k, i, this.A); this.read(Math.min(this.n - 1, k + 1), i, this.B);
    return blendWorld(this.A, this.B, f - k, out, this.scale[i]);
  }
  ballAt(t, out) {
    const f = Math.max(0, Math.min(this.n - 1.001, t * HZ)), k = Math.floor(f), u = f - k, a = k * 8, b = Math.min(this.n - 1, k + 1) * 8, B = this.ball;
    const L = (j) => B[a + j] + (B[b + j] - B[a + j]) * u;
    out.p.x = L(0); out.p.y = L(1); out.p.z = L(2); out.axis.x = L(3); out.axis.y = L(4); out.axis.z = L(5);
    out.roll = Math.abs(B[b + 6] - B[a + 6]) > 3 ? B[a + 6] : L(6);
    out.focus = this.focus[k];
    return out;
  }
  /** Where man i's hips were, cheap, for cameras. */
  where(t, i, out) {
    const f = Math.max(0, Math.min(this.n - 1.001, t * HZ)), k = Math.floor(f), u = f - k, a = (k * MEN + i) * 3, b = (Math.min(this.n - 1, k + 1) * MEN + i) * 3, H = this.hips;
    out.x = H[a] + (H[b] - H[a]) * u; out.y = H[a + 1] + (H[b + 1] - H[a + 1]) * u; out.z = H[a + 2] + (H[b + 2] - H[a + 2]) * u;
    return out;
  }
}
