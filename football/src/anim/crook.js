// Where the ball lies when a man carries it: in the bend of his arm, along the forearm, against his ribs, its nose in the palm and
// the fingers spread over it. The arm is drawn first, the ball follows it; and because an arm that is pushed or swings comes closer to
// the shirt than a ball is thick, the ball never sinks into him: the oval below is his shirt, and the ball stays outside of it.
import { B, REST } from './skeleton.js';

const HOLD = { along: 0.175, in: 0.108, up: 0.056, tilt: -0.10, turn: -0.31 };      // metres from the elbow, toward the body and up; the nose goes down and outward, into the hand
const SHIRT = { x: 0.262, z: 0.216, low: 0.98, high: 1.44 };                        // as far from the middle of his chest is the middle of the ball at the least: the cloth gives two or three centimetres
const _d = [0, 0, 0], _n = [0, 0, 0], _u = [0, 0, 0], _c = [0, 0, 0];
const unit = (o, x, y, z) => { const l = Math.sqrt(x * x + y * y + z * z) || 1; o[0] = x / l; o[1] = y / l; o[2] = z / l; return o; };
function turn(Q, i, x, y, z, o, back) { // a direction by quaternion i, or back out of it
  const s = back ? -1 : 1, a = Q[i] * s, b = Q[i + 1] * s, c = Q[i + 2] * s, w = Q[i + 3], tx = 2 * (b * z - c * y), ty = 2 * (c * x - a * z), tz = 2 * (a * y - b * x);
  o[0] = x + w * tx + b * tz - c * ty; o[1] = y + w * ty + c * tx - a * tz; o[2] = z + w * tz + a * ty - b * tx; return o;
}

/** W: his bones in the world; left: the arm; v: the ball {p, axis}, which is moved there. */
export function crook(W, left, v) {
  const p = W.p, e = (left ? B.forearmL : B.forearmR) * 3, h = (left ? B.handL : B.handR) * 3, c = B.chest, c3 = c * 3, k = W.scale || 1, d = unit(_d, p[h] - p[e], p[h + 1] - p[e + 1], p[h + 2] - p[e + 2]);
  // toward the body: from the forearm to the middle line of his chest, square to the forearm
  const mx = (p[e] + p[h]) / 2, my = (p[e + 1] + p[h + 1]) / 2, mz = (p[e + 2] + p[h + 2]) / 2; turn(W.q, c * 4, mx - p[c3], my - p[c3 + 1], mz - p[c3 + 2], _c, true); turn(W.q, c * 4, -_c[0], 0, -0.6 * _c[2], _n, false);
  let q = _n[0] * d[0] + _n[1] * d[1] + _n[2] * d[2]; const n = unit(_n, _n[0] - d[0] * q, _n[1] - d[1] * q, _n[2] - d[2] * q), u = _u; u[0] = d[1] * n[2] - d[2] * n[1]; u[1] = d[2] * n[0] - d[0] * n[2]; u[2] = d[0] * n[1] - d[1] * n[0];
  turn(W.q, c * 4, 0, 1, 0, _c, false); q = u[0] * _c[0] + u[1] * _c[1] + u[2] * _c[2] < 0 ? -1 : 1; // up is where his head is, also when he lies
  const at = (i) => p[e + i] + (d[i] * HOLD.along + n[i] * HOLD.in + u[i] * q * HOLD.up) * k; v.p.x = at(0); v.p.y = at(1); v.p.z = at(2);
  v.axis.x = d[0] + u[0] * q * HOLD.tilt + n[0] * HOLD.turn; v.axis.y = d[1] + u[1] * q * HOLD.tilt + n[1] * HOLD.turn; v.axis.z = d[2] + u[2] * q * HOLD.tilt + n[2] * HOLD.turn;
  const l = Math.sqrt(v.axis.x ** 2 + v.axis.y ** 2 + v.axis.z ** 2) || 1; v.axis.x /= l; v.axis.y /= l; v.axis.z /= l;
  // out of the shirt
  turn(W.q, c * 4, (v.p.x - p[c3]) / k, (v.p.y - p[c3 + 1]) / k, (v.p.z - p[c3 + 2]) / k, _c, true); const y = _c[1] + REST[c3 + 1], x = _c[0] + REST[c3], z = _c[2] + REST[c3 + 2], r = Math.sqrt((x / SHIRT.x) ** 2 + (z / SHIRT.z) ** 2);
  if (r < 1 && r > 0.05 && y > SHIRT.low && y < SHIRT.high) { const f = 1 / r - 1; turn(W.q, c * 4, x * f * k, 0, z * f * k, _c, false); v.p.x += _c[0]; v.p.y += _c[1]; v.p.z += _c[2]; }
}
