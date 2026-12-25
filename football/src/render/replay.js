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

/** A finished recording: read it at any time, at any speed. */
export class Tape {
  constructor(ticks) {
    this.cap = ticks;
    this.hips = new Float32Array(ticks * MEN * 3);
    this.rot = new Int16Array(ticks * MEN * Q);
    this.ball = new Float32Array(ticks * 7);       // position, axis, roll about the axis
    this.focus = new Int8Array(ticks);
    this.scale = new Float32Array(MEN).fill(1);
    this.A = makeWorldPose(); this.B = makeWorldPose();
    this.clear();
  }
  clear() { this.n = 0; this.events = []; this.track = []; this.meta = null; this.snapAt = 0; }
  get length() { return this.n / HZ; }

  read(k, i, W) {
    const h = (k * MEN + i) * 3, r = (k * MEN + i) * Q;
    W.p[0] = this.hips[h]; W.p[1] = this.hips[h + 1]; W.p[2] = this.hips[h + 2];
    for (let j = 0; j < Q; j++) W.q[j] = this.rot[r + j] / I16;
  }
  frame(t) { return Math.max(0, Math.min(this.n - 1.001, t * HZ)); }
  /** World pose of man i at time t seconds. */
  pose(t, i, out) {
    const f = this.frame(t), k = Math.floor(f);
    this.read(k, i, this.A); this.read(Math.min(this.n - 1, k + 1), i, this.B);
    return blendWorld(this.A, this.B, f - k, out, this.scale[i]);
  }
  ballAt(t, out) {
    const f = this.frame(t), k = Math.floor(f), u = f - k, a = k * 7, b = Math.min(this.n - 1, k + 1) * 7, B = this.ball;
    const L = (j) => B[a + j] + (B[b + j] - B[a + j]) * u;
    out.p.x = L(0); out.p.y = L(1); out.p.z = L(2); out.axis.x = L(3); out.axis.y = L(4); out.axis.z = L(5);
    out.roll = Math.abs(B[b + 6] - B[a + 6]) > 3 ? B[a + 6] : L(6);
    out.focus = this.focus[k];
    return out;
  }
  /** Where man i's hips were, cheap, for cameras. */
  where(t, i, out) {
    const f = this.frame(t), k = Math.floor(f), u = f - k, a = (k * MEN + i) * 3, b = (Math.min(this.n - 1, k + 1) * MEN + i) * 3, H = this.hips;
    out.x = H[a] + (H[b] - H[a]) * u; out.y = H[a + 1] + (H[b + 1] - H[a + 1]) * u; out.z = H[a + 2] + (H[b + 2] - H[a + 2]) * u;
    return out;
  }
  /** What was going on at time t: the last entry of the ten-a-second track. */
  moment(t) {
    const T = this.track; if (!T.length) return null;
    let lo = 0, hi = T.length - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (T[m].at <= t + 0.02) lo = m; else hi = m - 1; }
    return T[lo];
  }
}

/** The tape in the machine: written every tick, wiped before every play. */
export class Recorder extends Tape {
  constructor(seconds = 24) { super(seconds * HZ); }
  /** worlds: array of 22 world poses for this tick. */
  push(worlds, ball, focus) {
    if (this.n >= this.cap) return false;
    const k = this.n++;
    for (let i = 0; i < MEN; i++) {
      const W = worlds[i], h = (k * MEN + i) * 3, r = (k * MEN + i) * Q;
      this.hips[h] = W.p[0]; this.hips[h + 1] = W.p[1]; this.hips[h + 2] = W.p[2];
      for (let j = 0; j < Q; j++) this.rot[r + j] = W.q[j] * I16;
    }
    this.ball.set([ball.p.x, ball.p.y, ball.p.z, ball.axis.x, ball.axis.y, ball.axis.z, ball.roll || 0], k * 7);
    this.focus[k] = focus;
    return true;
  }
  /** Forget everything but the last few ticks: a long wait at the line should not fill the tape. */
  keepLast(ticks) {
    const from = this.n - ticks; if (from <= 0) return;
    this.hips.copyWithin(0, from * MEN * 3, this.n * MEN * 3); this.rot.copyWithin(0, from * MEN * Q, this.n * MEN * Q);
    this.ball.copyWithin(0, from * 7, this.n * 7); this.focus.copyWithin(0, from, this.n);
    this.n = ticks;
    const shift = (list) => { for (const e of list) e.at -= from / HZ; return list.filter((e) => e.at >= 0); };
    this.events = shift(this.events); this.track = shift(this.track);
  }
  /** A copy cut to length, to keep after this one has been wiped. */
  copy() {
    const t = new Tape(this.n);
    t.hips.set(this.hips.subarray(0, this.n * MEN * 3)); t.rot.set(this.rot.subarray(0, this.n * MEN * Q)); t.ball.set(this.ball.subarray(0, this.n * 7)); t.focus.set(this.focus.subarray(0, this.n));
    t.scale.set(this.scale); t.n = this.n; t.events = this.events.slice(); t.track = this.track.slice(); t.meta = this.meta; t.snapAt = this.snapAt;
    return t;
  }
}
