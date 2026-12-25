// How cloth hangs: the folds of a jersey pulled down over shoulder pads and of tight pants, as slopes in a small texture
// that is worked out when the game loads. The shader adds the slopes to the normal and darkens the hollows, so folds show
// in any light, day or night.
//
// Four pictures in one, two by two. Top: jersey, unrolled around the trunk (u = angle, v = height), once pulled from the
// left shoulder to the right hip and once the other way; the shader mixes them by how far the chest is turned against
// the hips, so the cloth works while a man runs. Bottom: one leg of the pants (u = around, v = down), leg straight and
// leg bent. Red and green: slope across and slope down. Blue: hollow (dark) to crest (light).
import * as THREE from 'three';

export const FOLD = { size: 256, slope: 0.9, torso: [0.98, 0.62], leg: [-0.32, 0.64, 0.70] }; // torso: lowest point, height; leg: left edge, width, length (metres)
const R = 0.17;                                                                                 // mean radius of the trunk

function noise(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** One fold: a soft ridge from a to b, bent sideways by bow, w wide, h high, pinched out at both ends. */
function fold(H, W, x0, y0, x1, y1, w, h, bow, sx, sy, wrap) {
  const n = W, dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy), ux = dx / l, uy = dy / l, pad = w * 2.6 + Math.abs(bow);
  const i0 = Math.floor((Math.min(x0, x1) - pad) / sx), i1 = Math.ceil((Math.max(x0, x1) + pad) / sx), j0 = Math.max(0, Math.floor((Math.min(y0, y1) - pad) / sy)), j1 = Math.min(n - 1, Math.ceil((Math.max(y0, y1) + pad) / sy));
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const px = i * sx - x0, py = j * sy - y0, t = (px * ux + py * uy) / l; if (t <= 0 || t >= 1) continue;
    const q = (-px * uy + py * ux - bow * 4 * t * (1 - t)) / (w * (0.55 + 0.75 * t)); if (q > 2.6 || q < -2.6) continue;
    const taper = Math.min(1, 3.2 * t) * Math.min(1, 3.2 * (1 - t));
    const ridge = Math.exp(-q * q * (q > 0 ? 1.0 : 2.2)) - 0.36 * Math.exp(-(q + 1.5) * (q + 1.5) * 1.6);      // steep on one side, a hollow beside it
    const k = wrap ? ((i % n) + n) % n : i; if (k < 0 || k >= n) continue;
    H[j * n + k] += h * ridge * taper * taper * (3 - 2 * taper);
  }
}

function torso(turn, seed) {
  const n = FOLD.size, H = new Float32Array(n * n), C = Math.PI * 2 * R, sx = C / n, sy = FOLD.torso[1] / n, r = noise(seed), y = (v) => v - FOLD.torso[0], a = (deg) => (deg / 360 + 0.5) * C;
  const put = (d0, y0, d1, y1, w, h, bow = 0) => fold(H, n, a(d0), y(y0), a(d1), y(y1), w, h, bow, sx, sy, true);
  // pulled from one shoulder to the other hip, front and back
  for (const back of [0, 180]) for (let k = 0; k < 7; k++) {
    const f = k / 6, s = turn * (back ? -1 : 1);
    put(back + s * (-52 + 60 * f + 10 * r()), 1.40 - 0.05 * r(), back + s * (6 + 62 * f + 10 * r()), 1.10 + 0.05 * r(), 0.012 + 0.010 * r(), 0.0065 + 0.0045 * r(), (r() - 0.5) * 0.05);
  }
  // hanging from the armpits into the belt
  for (const side of [-90, 90]) for (let k = 0; k < 7; k++) put(side + (k - 3) * 9 + r() * 5, 1.36 - Math.abs(k - 3) * 0.012, side + (k - 3) * 17 + r() * 8, 1.09 + r() * 0.03, 0.010 + 0.007 * r(), 0.007 + 0.005 * r(), (r() - 0.5) * 0.04);
  // gathered above the belt: short, flat, restless
  for (let k = 0; k < 26; k++) { const d = (k / 26) * 360 - 180 + r() * 8, u = 1.085 + r() * 0.075, l = 11 + r() * 16, up = (r() - 0.5) * 0.045; put(d - l, u - up, d + l, u + up, 0.0065 + 0.005 * r(), 0.0055 + 0.0035 * r(), (r() - 0.5) * 0.03); }
  for (let k = 0; k < 18; k++) { const d = (k / 18) * 360 - 180 + r() * 12; put(d, 1.17 + r() * 0.05, d + (r() - 0.5) * 12, 1.055, 0.007 + 0.004 * r(), 0.005 + 0.002 * r(), (r() - 0.5) * 0.015); }
  // over the plates only a few shallow pulls from the collar to the sleeves
  for (const m of [-1, 1]) for (const back of [0, 180]) for (let k = 0; k < 4; k++) put(back + m * (14 + 6 * k), 1.50 - 0.03 * k, back + m * (58 + 6 * r()), 1.455 - 0.035 * k, 0.010 + 0.004 * r(), 0.0028, m * 0.012);
  return finish(H, n, sx, sy, true);
}

function leg(bent, seed) {
  const n = FOLD.size, H = new Float32Array(n * n), [left, wide, long] = FOLD.leg, sx = wide / n, sy = long / n, r = noise(seed), k1 = bent ? 1 : 0.55;
  const put = (x0, y0, x1, y1, w, h, bow = 0) => fold(H, n, x0 - left, y0, x1 - left, y1, w, h, bow, sx, sy, false);
  // around: 0 on the outer seam, front of the thigh at about +0.13, back at about -0.13
  for (let k = 0; k < 8; k++) { const v = 0.385 + k * 0.018 + r() * 0.008; put(-0.24 + r() * 0.05, v + (r() - 0.5) * 0.03, -0.02 + r() * 0.04, v + (r() - 0.5) * 0.05, 0.0055 + 0.003 * r(), 0.0068 * k1 * (1 - Math.abs(k - 3.5) * 0.09), (r() - 0.5) * 0.02); }   // behind the knee
  for (let k = 0; k < 6; k++) { const v = 0.02 + k * 0.026; put(0.24, v + 0.055 + r() * 0.03, 0.03 + r() * 0.03, v - 0.012, 0.007 + 0.004 * r(), 0.0062 * (bent ? 1.15 : 0.85) * (1 - k * 0.09), 0.012 * (r() - 0.5)); }                                   // from the crotch out over the hip
  for (let k = 0; k < 5; k++) { const v = 0.05 + k * 0.03; put(-0.24, v + 0.04, -0.04 + r() * 0.03, v + (r() - 0.5) * 0.03, 0.008 + 0.004 * r(), 0.0048 * (bent ? 0.6 : 1.1), 0.01); }                                                                    // under the seat
  for (let k = 0; k < 4; k++) put(0.05 + r() * 0.03, 0.335 + k * 0.012, 0.20 + r() * 0.03, 0.338 + k * 0.014, 0.005, 0.0030 * (bent ? 0.4 : 1.2), (r() - 0.5) * 0.02);                                                                                         // above the kneecap
  // pads under the cloth: thigh and knee, thin plates with rounded edges
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = i * sx + left, v = j * sy, plate = (cx, cy, hx, hy, e, h) => { const dx = Math.max(0, Math.abs(x - cx) - hx), dy = Math.max(0, Math.abs(v - cy) - hy), q = 1 - Math.hypot(dx, dy) / e; if (q > 0) H[j * n + i] += h * q * q * (3 - 2 * q); };
    plate(0.115, 0.215, 0.045, 0.060, 0.022, 0.0065); plate(0.112, 0.440, 0.030, 0.034, 0.020, 0.0060);
  }
  return finish(H, n, sx, sy, false);
}

/** Heights to slopes and hollows, 0..1. */
function finish(H, n, sx, sy, wrap) {
  const at = (i, j) => H[Math.max(0, Math.min(n - 1, j)) * n + (wrap ? (i + n) % n : Math.max(0, Math.min(n - 1, i)))], out = new Float32Array(n * n * 3), B = new Float32Array(n * n), rad = 9;
  const T = new Float32Array(n * n);                                                  // box blur both ways: what the neighbourhood looks like
  for (let j = 0; j < n; j++) { let s = 0; for (let i = -rad; i <= rad; i++) s += at(i, j); for (let i = 0; i < n; i++) { T[j * n + i] = s / (2 * rad + 1); s += at(i + rad + 1, j) - at(i - rad, j); } }
  for (let i = 0; i < n; i++) { const g = (j) => T[Math.max(0, Math.min(n - 1, j)) * n + i]; let s = 0; for (let j = -rad; j <= rad; j++) s += g(j); for (let j = 0; j < n; j++) { B[j * n + i] = s / (2 * rad + 1); s += g(j + rad + 1) - g(j - rad); } }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const o = (j * n + i) * 3;
    out[o] = (at(i + 1, j) - at(i - 1, j)) / (2 * sx); out[o + 1] = (at(i, j + 1) - at(i, j - 1)) / (2 * sy); out[o + 2] = (H[j * n + i] - B[j * n + i]) / 0.007;
  }
  return out;
}

/** The finished texture. About 40 ms on a phone, once. */
export function foldTexture() {
  const n = FOLD.size, data = new Uint8Array(n * n * 4 * 4), four = [torso(1, 11), torso(-1, 23), leg(false, 5), leg(true, 5)];
  four.forEach((src, k) => { const ox = (k % 2) * n, oy = (k >> 1) * n; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const s = (j * n + i) * 3, o = ((oy + j) * n * 2 + ox + i) * 4; for (let c = 0; c < 3; c++) { const lim = c < 2 ? FOLD.slope : 1; data[o + c] = Math.round(127.5 + 127.5 * Math.max(-1, Math.min(1, src[s + c] / lim))); } data[o + 3] = 255; } });
  const t = new THREE.DataTexture(data, n * 2, n * 2, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}
