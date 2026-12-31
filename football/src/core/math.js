// Small maths kit shared by simulation, animation and rendering. No dependencies, no allocation in
// the hot paths: quaternions and vectors live in flat Float32Array / Float64Array buffers at an offset.

export const PI = Math.PI;
export const TAU = Math.PI * 2;
export const DEG = Math.PI / 180;

// clamp, lerp, hypot2 and toward are called thousands of times a picture. An engine builds in what is this short (V8: 27 bytes of its code and no call
// inside); anything longer it calls, and packs every number that goes in or comes out into memory of its own. So keep them short.
const { sqrt } = Math;
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const invLerp = (a, b, v) => (b === a ? 0 : clamp01((v - a) / (b - a)));
export const remap = (v, a, b, c, d) => lerp(c, d, invLerp(a, b, v));
export const smooth = (t) => { t = clamp01(t); return t * t * (3 - 2 * t); };
export const smoothstep = (a, b, v) => smooth((v - a) / (b - a));
/** Frame-rate independent exponential approach. rate is 1/s. */
export const damp = (cur, target, rate, dt) => target + (cur - target) * Math.exp(-rate * dt);
/** The same for hundreds of values with one dt: tempo(dt) once, then toward(), rate in whole numbers under 64. */
const LEFT = new Float64Array(64); let tempoOf = -1;
export function tempo(dt) { if (dt !== tempoOf) { tempoOf = dt; for (let i = 0; i < 64; i++) LEFT[i] = Math.exp(-i * dt); } }
export const toward = (cur, target, rate) => target + (cur - target) * LEFT[rate | 0];
export const sigmoid = (x) => 1 / (1 + Math.exp(-x));
export const sign = (v) => (v < 0 ? -1 : 1);
export const hypot2 = (x, z) => sqrt(x * x + z * z);
export const hypot3 = (x, y, z) => sqrt(x * x + y * y + z * z);
export const dist2 = (a, b) => { const dx = a.x - b.x, dz = a.z - b.z; return Math.sqrt(dx * dx + dz * dz); };

/** Wrap an angle to (-PI, PI]. */
export const wrap = (a) => { a = (a + PI) % TAU; return a < 0 ? a + PI : a - PI; };
export const angleDiff = (to, from) => wrap(to - from);
/** Heading h has forward vector (sin h, 0, cos h): h = 0 faces +z, h = PI/2 faces +x. */
export const headingOf = (x, z) => Math.atan2(x, z);
export const turnToward = (cur, target, maxStep) => {
  const d = angleDiff(target, cur);
  return wrap(cur + clamp(d, -maxStep, maxStep));
};

// ---- quaternions as [x,y,z,w] at offset o in a flat array ----
export function qSet(q, o, x, y, z, w) { q[o] = x; q[o + 1] = y; q[o + 2] = z; q[o + 3] = w; }
export function qIdent(q, o) { q[o] = 0; q[o + 1] = 0; q[o + 2] = 0; q[o + 3] = 1; }
export function qCopy(out, o, a, ao) { out[o] = a[ao]; out[o + 1] = a[ao + 1]; out[o + 2] = a[ao + 2]; out[o + 3] = a[ao + 3]; }
export function qMul(out, o, a, ao, b, bo) {
  const ax = a[ao], ay = a[ao + 1], az = a[ao + 2], aw = a[ao + 3];
  const bx = b[bo], by = b[bo + 1], bz = b[bo + 2], bw = b[bo + 3];
  out[o] = aw * bx + ax * bw + ay * bz - az * by;
  out[o + 1] = aw * by - ax * bz + ay * bw + az * bx;
  out[o + 2] = aw * bz + ax * by - ay * bx + az * bw;
  out[o + 3] = aw * bw - ax * bx - ay * by - az * bz;
}
export function qConj(out, o, a, ao) { out[o] = -a[ao]; out[o + 1] = -a[ao + 1]; out[o + 2] = -a[ao + 2]; out[o + 3] = a[ao + 3]; }
export function qNorm(q, o) {
  const x = q[o], y = q[o + 1], z = q[o + 2], w = q[o + 3];
  const l = Math.sqrt(x * x + y * y + z * z + w * w) || 1;
  q[o] = x / l; q[o + 1] = y / l; q[o + 2] = z / l; q[o + 3] = w / l;
}
export function qAxis(out, o, x, y, z, angle) {
  const s = Math.sin(angle * 0.5);
  out[o] = x * s; out[o + 1] = y * s; out[o + 2] = z * s; out[o + 3] = Math.cos(angle * 0.5);
}
/** Normalised lerp on the short arc. Good enough for blending poses, and cheap. */
export function qNlerp(out, o, a, ao, b, bo, t) {
  const d = a[ao] * b[bo] + a[ao + 1] * b[bo + 1] + a[ao + 2] * b[bo + 2] + a[ao + 3] * b[bo + 3];
  const s = d < 0 ? -t : t, r = 1 - t;
  out[o] = a[ao] * r + b[bo] * s;
  out[o + 1] = a[ao + 1] * r + b[bo + 1] * s;
  out[o + 2] = a[ao + 2] * r + b[bo + 2] * s;
  out[o + 3] = a[ao + 3] * r + b[bo + 3] * s;
  qNorm(out, o);
}
/** Rotate vector (x,y,z) by quaternion q[o..]; writes out[oo..oo+2]. */
export function qRot(out, oo, q, o, x, y, z) {
  const qx = q[o], qy = q[o + 1], qz = q[o + 2], qw = q[o + 3];
  const tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x);
  out[oo] = x + qw * tx + qy * tz - qz * ty;
  out[oo + 1] = y + qw * ty + qz * tx - qx * tz;
  out[oo + 2] = z + qw * tz + qx * ty - qy * tx;
}
/** Shortest rotation taking unit vector a to unit vector b. */
export function qFromTo(out, o, ax, ay, az, bx, by, bz) {
  const d = ax * bx + ay * by + az * bz;
  if (d < -0.99999) {
    // Opposite: rotate half a turn about any perpendicular axis.
    let px = 0, py = -az, pz = ay;
    if (py * py + pz * pz < 1e-6) { px = -az; py = 0; pz = ax; }
    const l = Math.sqrt(px * px + py * py + pz * pz) || 1;
    out[o] = px / l; out[o + 1] = py / l; out[o + 2] = pz / l; out[o + 3] = 0;
    return;
  }
  out[o] = ay * bz - az * by; out[o + 1] = az * bx - ax * bz; out[o + 2] = ax * by - ay * bx; out[o + 3] = 1 + d;
  qNorm(out, o);
}
/** Rotation whose columns are the orthonormal axes X, Y, Z. */
export function qFromAxes(out, o, xx, xy, xz, yx, yy, yz, zx, zy, zz) {
  const t = xx + yy + zz;
  let x, y, z, w;
  if (t > 0) { const s = Math.sqrt(t + 1) * 2; w = 0.25 * s; x = (yz - zy) / s; y = (zx - xz) / s; z = (xy - yx) / s; }
  else if (xx > yy && xx > zz) { const s = Math.sqrt(1 + xx - yy - zz) * 2; w = (yz - zy) / s; x = 0.25 * s; y = (yx + xy) / s; z = (zx + xz) / s; }
  else if (yy > zz) { const s = Math.sqrt(1 + yy - xx - zz) * 2; w = (zx - xz) / s; x = (yx + xy) / s; y = 0.25 * s; z = (zy + yz) / s; }
  else { const s = Math.sqrt(1 + zz - xx - yy) * 2; w = (xy - yx) / s; x = (zx + xz) / s; y = (zy + yz) / s; z = 0.25 * s; }
  out[o] = x; out[o + 1] = y; out[o + 2] = z; out[o + 3] = w;
  qNorm(out, o);
}
