// Where to stand so that what matters just fills the picture. The heading, the tilt and the lens are given; every point that
// matters gets a window of the glass it has to lie in (under the score, clear of the thumbs). Asked for: the closest place.
//
// It has an exact answer. An edge of a window is a plane through the lens: a point at depth c and a metres to the right is
// inside the right edge r when (a - Ca) <= r t (c - Cc), where Ca, Cc is where the camera stands and t the half width of its
// picture at one metre. That is a straight line in Ca and Cc, so every pair of edges allows one largest Cc, and the smallest
// of them all is as close as it gets. The same up and down. No search, no trembling: the answer moves as smoothly as the men.
//
// The first man is the one the picture is about, and he never leaves his window. When they will not all fit from `far`, the camera
// stops there and what sticks out sticks out equally on both sides. For the first `keep` points it goes back further, as far as
// `most`, and the lens slides for them before it slides for the rest.
import { lerp, clamp01 } from '../core/math.js';

const MAX = 40, W = 7;

/** The numbers of a shot go with the shape of the window: those of an upright phone, those of a television, or between them; short: a phone held sideways. */
export const by = (c, tall, big, short = big) => (c.thumbs ? short : lerp(tall, big, clamp01((c.aspect - 0.47) / 0.9)));

export class Framing {
  constructor() { this.n = 0; this.a = new Float64Array(MAX * W); this.q = new Float64Array(MAX * 3); this.r = [0, 0, 0, 0]; this.out = { x: 0, y: 0, z: 0, d: 0, fits: true }; }
  clear() { this.n = 0; return this; }
  /** A point of the world and its window [left, right, bottom, top], -1..1. */
  add(x, y, z, w) { if (this.n >= MAX) return this; const a = this.a, i = this.n++ * W; a[i] = x; a[i + 1] = y; a[i + 2] = z; a[i + 3] = w[0]; a[i + 4] = w[1]; a[i + 5] = w[2]; a[i + 6] = w[3]; return this; }
  /** A man from his soles to over his helmet. */
  man(p, w, tall = 2) { return this.add(p.x, 0, p.z, w).add(p.x, tall, p.z, w); }
  /** The same for a man who is only coming into the picture (k 0..1): he is asked for on his way from o to where he stands. */
  soft(o, p, k, w) { return k > 0.02 ? this.add(o.x + (p.x - o.x) * k, 0, o.z + (p.z - o.z) * k, w).add(o.x + (p.x - o.x) * k, 2, o.z + (p.z - o.z) * k, w) : this; }

  /**
   * yaw, pitch (down is negative), t = tangent of half the lens (up and down), aspect; near and far: how close and how far from
   * the first point, along the axis; hx, hy: where the lens goes in the room that is left over (0 left/low, 1 right/high).
   */
  solve(yaw, pitch, t, aspect, near, far, { hx = 0.5, hy = 0.5, keep = 2, most = far, low = 1.1 } = {}) {
    const { a, q, out } = this, n = this.n, sy = Math.sin(yaw), cy = Math.cos(yaw), sp = Math.sin(pitch), cp = Math.cos(pitch), th = t * aspect;
    for (let i = 0; i < n; i++) { const x = a[i * W], y = a[i * W + 1], z = a[i * W + 2]; q[i * 3] = z * sy - x * cy; q[i * 3 + 1] = y * cp - (x * sy + z * cy) * sp; q[i * 3 + 2] = y * sp + (x * sy + z * cy) * cp; } // right, up, depth
    let C = q[2] - near, H = C;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const c = Math.min(limit(q, a, i, j, 0, th, 4, 3), limit(q, a, i, j, 1, t, 6, 5)); if (c < C) C = c; if (c < H && i < keep && j < keep) H = c; }
    out.fits = H >= q[2] - most; C = Math.min(Math.max(C, q[2] - far), Math.max(H, q[2] - most)); const A = this.place(0, th, 4, 3, C, keep, hx); let B = this.place(1, t, 6, 5, C, keep, hy); if (B * cp + C * sp < low) B = (low - C * sp) / cp; // a camera needs ground to stand on
    out.x = -A * cy - B * sy * sp + C * sy * cp; out.y = B * cp + C * sp; out.z = A * sy - B * cy * sp + C * cy * cp; out.d = q[2] - C; return out;
  }
  /** Sideways (k 0) or up (k 1) at depth C: what the first man needs, then the others of the `keep` most important, then everybody: each may only choose in the room those before him have left. */
  place(k, t, hi, lo, C, keep, h) {
    const { a, q, n } = this; let from = -1e9, to = 1e9, i = 0;
    for (let g = 0; g < 3; g++) {
      const end = Math.min(n, g === 0 ? 2 : g === 1 ? keep : n); if (i >= end) continue; let l = -1e9, u = 1e9;
      for (; i < end; i++) { const c = q[i * 3 + 2] - C, o = i * W, p = q[i * 3 + k]; if (c < 1.5 && i > 1) continue; // (beside the lens or behind it: nothing can be done for him, and he pushes nobody to the edge)
        l = Math.max(l, p - a[o + hi] * t * c); u = Math.min(u, p - a[o + lo] * t * c); }
      if (l > u) l = u = (l + u) / 2; if (l > to) from = to; else if (u < from) to = from; else { from = Math.max(from, l); to = Math.min(to, u); }
    }
    return from + (to - from) * h;
  }
}
/** The largest depth at which point i still lies inside its far edge (hi) and point j inside its near one (lo). */
function limit(q, a, i, j, k, t, hi, lo) { const r = a[i * W + hi] * t, l = a[j * W + lo] * t; return r - l > 1e-6 ? (q[j * 3 + k] - l * q[j * 3 + 2] - q[i * 3 + k] + r * q[i * 3 + 2]) / (r - l) : 1e9; }
