// Steering helpers shared by every brain.
import { headingOf, hypot2, clamp } from '../../core/math.js';
import { timeToCover } from '../../sim/move.js';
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
export function eyes(e, x, y, z, w = 1) { e.look.x = x; e.look.y = y; e.look.z = z; e.look.w = w; }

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
