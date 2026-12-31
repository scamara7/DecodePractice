// Steering helpers shared by every brain.
import { headingOf, hypot2, clamp } from '../../core/math.js';
import { timeToCover, timeToReach } from '../../sim/move.js';
import { FIELD } from '../../core/units.js';
import { speedOf } from '../../sim/player.js';

/** Run to a point at a given speed, easing in over the last metre when stop is set. */
export function seek(e, x, z, speed = 99, { stop = false, yaw = null, sprint = 1 } = {}) {
  const dx = x - e.p.x, dz = z - e.p.z, d = hypot2(dx, dz);
  let v = Math.min(speed, e.ph.vmax);
  if (stop) v = Math.min(v, Math.sqrt(2 * e.ph.brake * 0.7 * d));
  if (d < 0.08) v = 0;
  e.cmd.x = d > 1e-4 ? (dx / d) * v : 0; e.cmd.z = d > 1e-4 ? (dz / d) * v : 0;
  e.cmd.yaw = yaw; e.cmd.sprint = sprint;
  return d;
}
export function hold(e, yaw = null) { e.cmd.x = 0; e.cmd.z = 0; e.cmd.yaw = yaw; e.cmd.sprint = 0; }
export const yawTo = (e, x, z) => headingOf(x - e.p.x, z - e.p.z);
/** Where he looks, how much his head goes there, and how much more than usual his shoulders go with it. */
export function eyes(e, x, y, z, w = 1, turn = 0) { const L = e.look; L.x = x; L.y = y; L.z = z; L.w = w; L.turn = turn; }

/** Where e can meet a moving target soonest. Returns the point and the time. */
export function intercept(e, target, out = {}) {
  let t = 0.2;
  for (let i = 0; i < 5; i++) {
    const x = target.p.x + target.v.x * t, z = target.p.z + target.v.z * t;
    out.x = x; out.z = z;
    t = timeToCover(e, Math.hypot(x - e.p.x, z - e.p.z), clamp(speedOf(e) * 0.7, 0, e.ph.vmax * 0.95));
    if (t > 6) break;
  }
  out.t = t;
  return out;
}

/**
 * Go round the men in the way instead of into their backs. Bends out {x, z} to the nearest line past them that is wide
 * enough to run through. skip = the man he is going to.
 */
export function skirt(sim, e, out, skip = -1, clear = 0.8, far = 2.8) {
  let dx = out.x - e.p.x, dz = out.z - e.p.z; const D = hypot2(dx, dz); if (D < 1.1) return out; dx /= D; dz /= D; const n = Math.min(far, D - 0.3);
  let m = 0, near = far; for (const q of sim.players) {
    if (q === e || q.id === skip || !q.onField || q.p.y > 0.6) continue; const ox = q.p.x + q.v.x * 0.2 - e.p.x, oz = q.p.z + q.v.z * 0.2 - e.p.z, al = ox * dx + oz * dz; if (al < 0.1 || al > n) continue;
    const lat = ox * dz - oz * dx; if (Math.abs(lat) > 3.4) continue; _lat[m] = lat; _al[m++] = al; if (Math.abs(lat) < clear && al < near) near = al;
  }
  if (near >= far) return out;                  // nobody in the way
  let best = 0, cost = 1e9; for (let k = -10; k <= 10; k++) {
    const o = k * 0.3; let c = Math.abs(o) + (o * (e.v.x * dz - e.v.z * dx) < 0 ? 0.35 : 0); for (let i = 0; i < m; i++) { const g = Math.abs(_lat[i] - o * Math.min(1, 0.45 + 0.55 * _al[i] / near)); if (g < clear) c += (clear - g) * 6; }
    if (c < cost) { cost = c; best = o; }
  }
  const f = Math.max(0.9, near), l = hypot2(f, best); out.x = e.p.x + (dx * f + dz * best) / l * D; out.z = e.p.z + (dz * f - dx * best) / l * D; return out;
}
const _lat = new Float64Array(24), _al = new Float64Array(24);

// What people saw a moment ago. Nobody reacts at once: a defender runs to where the ball carrier was going, not to where
// he has just decided to go. This is what makes a cut work.
const KEEP = 40;
export function remember(sim) {
  const m = sim.trail || (sim.trail = { a: new Float64Array(KEEP * 4), i: 0, n: 0, id: -1 }), c = sim.carrier(); if (!c) { m.id = -1; m.n = 0; return; }
  if (m.id !== c.id) { m.id = c.id; m.n = 0; }
  m.i = (m.i + 1) % KEEP; m.n = Math.min(KEEP, m.n + 1); const o = m.i * 4; m.a[o] = c.p.x; m.a[o + 1] = c.p.z; m.a[o + 2] = c.v.x; m.a[o + 3] = c.v.z;
}
/** The same for all eleven on offense, for defenders who have more than one man to look after. */
export function rememberRoutes(sim) {
  const T = sim.routes || (sim.routes = { a: new Float64Array(KEEP * 4 * 22), i: 0, n: 0, t: -1 }); if (sim.play.t < T.t) T.n = 0; T.t = sim.play.t;
  T.i = (T.i + 1) % KEEP; T.n = Math.min(KEEP, T.n + 1); const o = T.i * 88; for (const e of sim.players) { const k = o + e.id * 4; T.a[k] = e.p.x; T.a[k + 1] = e.p.z; T.a[k + 2] = e.v.x; T.a[k + 3] = e.v.z; }
}
/** Where r was `lag` seconds ago and where that would have taken him by now. */
export function glimpse(sim, r, lag, out) {
  const T = sim.routes; if (!T || T.n < 2) { out.x = r.p.x; out.z = r.p.z; out.vx = r.v.x; out.vz = r.v.z; return out; } const k = Math.min(T.n - 1, KEEP - 1, Math.round(lag * 60)), o = ((T.i - k + KEEP) % KEEP) * 88 + r.id * 4, t = k / 60;
  out.vx = T.a[o + 2]; out.vz = T.a[o + 3]; out.x = T.a[o] + out.vx * t; out.z = T.a[o + 1] + out.vz * t; return out;
}
const _seen = { p: { x: 0, y: 0, z: 0 }, v: { x: 0, y: 0, z: 0 } };
/** The ball carrier as e believes him to be: position now, as far as he can tell from `lag` seconds ago. */
export function seen(sim, c, lag) {
  const m = sim.trail; if (!m || m.id !== c.id || m.n < 2) return c; const k = Math.min(m.n - 1, Math.round(lag * 60)), o = ((m.i - k + KEEP) % KEEP) * 4, t = k / 60;
  _seen.p.x = m.a[o] + m.a[o + 2] * t; _seen.p.z = m.a[o + 1] + m.a[o + 3] * t; _seen.v.x = m.a[o + 2]; _seen.v.z = m.a[o + 3]; return _seen;
}

/**
 * The angle: the first place on the runner's way where e can be as early as he is. The runner is expected to bend toward
 * the goal line he is after (up = +1 or -1 along z) and cannot leave the field. wait = seconds until he gets going: a man
 * who has to stop for the ball and turn round gives everybody that much time. most = he looks no further ahead than this.
 */
const CUT = { to: 0.14, away: 0.045 };
export function cutOff(e, c, up, out = {}, top = 0, early = 0, wait = 0, bend = null, most = 99) {
  const toward = (e.p.x - c.p.x) * c.v.x > 0, b0 = bend ?? (toward ? CUT.to : CUT.away); // running at him he turns up soon, running away from him he keeps going until the sideline stops him
  const s0 = hypot2(c.v.x, c.v.z); let s = Math.max(wait ? 1.6 : 3.5, s0), dx = c.v.x / s, dz = c.v.z / s, x = c.p.x, z = c.p.z, t = wait; const h = 0.12;
  for (let i = 0; i < 40; i++) {
    if (top > s) s += (top - s) * 0.10; // a man in the open will not stay as slow as he is now
    const k = i * h < 1.2 ? b0 : 0.03; dx *= 1 - k; dz = dz * (1 - k) + up * k; const l = hypot2(dx, dz) || 1; x += dx / l * s * h; z += dz / l * s * h; t += h;
    if (Math.abs(x) > FIELD.HALF_W - 0.6) { x = Math.sign(x) * (FIELD.HALF_W - 0.6); dx = 0; }
    if (timeToReach(e, x, z, 0.5) <= t - early || t >= most) break;
  }
  out.x = x; out.z = z; out.t = t; return out;
}
