// Locomotion: a man can only do what his legs and the turf allow.
//
// Brains and the user ask for a velocity (player.cmd). This turns the request into acceleration limited by
//   - drive: strong from a standstill, fading to zero at top speed (the sprinter's force-velocity curve)
//   - braking and lateral grip, which set how sharply he can cut at a given speed
//   - total traction of cleats on this turf in this weather
// so separation on a route, over-pursuit and cutback lanes come out of the motion itself.
import { clamp, clamp01, headingOf, wrap, turnToward, lerp } from '../core/math.js';
import { G } from '../core/units.js';

/** Fraction of top speed available when moving at angle rel to where the body faces. */
export function gaitFactor(rel) {
  const a = Math.abs(rel);
  if (a < 0.6) return 1;                                   // running forward, small crab
  if (a < 1.6) return lerp(1, 0.6, (a - 0.6) / 1.0);       // opening the hips toward a shuffle
  if (a < 2.4) return lerp(0.6, 0.66, (a - 1.6) / 0.8);    // shuffle to diagonal back
  return lerp(0.66, 0.7, (a - 2.4) / 0.75);                // straight backpedal
}

export function topSpeed(e) {
  const tired = 0.86 + 0.14 * clamp01(e.stamina * 1.6);
  return e.ph.vmax * tired * (e.hasBall ? 0.975 : 1);
}

export function stepMove(e, dt, env) {
  const ph = e.ph, v = e.v, cmd = e.cmd;

  if (e.p.y > 0 || v.y > 0) { // airborne: ballistic, no steering
    v.y -= G * dt;
    e.p.x += v.x * dt; e.p.y += v.y * dt; e.p.z += v.z * dt;
    if (e.p.y <= 0) { e.p.y = 0; v.y = 0; if (e.state === 'air') { e.state = 'up'; e.stateT = 0; } }
    e.a.x = e.a.z = 0;
    return;
  }

  const speed = Math.sqrt(v.x * v.x + v.z * v.z);
  const want = Math.sqrt(cmd.x * cmd.x + cmd.z * cmd.z);

  // How fast may he go in the direction he asked for, given where he faces?
  const wantDir = want > 0.05 ? headingOf(cmd.x, cmd.z) : e.yaw;
  const rel = wrap(wantDir - e.yaw);
  const effort = 0.88 + 0.12 * clamp01(cmd.sprint);
  const cap = topSpeed(e) * effort * gaitFactor(rel);
  const k = want > cap ? cap / want : 1;
  const tx = cmd.x * k, tz = cmd.z * k;

  let ax = (tx - v.x) / dt, az = (tz - v.z) / dt;
  const mu = env ? env.traction : 1;
  const drive = Math.min((ph.vmax / ph.tau) * Math.max(0, 1 - speed / ph.vmax), 8.6) * (0.75 + 0.25 * clamp01(e.stamina * 1.5));

  if (speed > 0.8) {
    // split the request along and across the current motion
    const ux = v.x / speed, uz = v.z / speed;
    let al = ax * ux + az * uz, an = -ax * uz + az * ux;
    const lat = ph.alat * (1 - 0.22 * (speed / ph.vmax)) * mu;
    al = clamp(al, -ph.brake * mu, drive * mu);
    an = clamp(an, -lat, lat);
    // friction ellipse: you cannot brake as hard as you can and cut as hard as you can at once
    const b = al < 0 ? ph.brake * mu : Math.max(drive * mu, 2.5);
    const load = Math.sqrt((al / b) * (al / b) * 0.55 + (an / lat) * (an / lat));
    if (load > 1) { al /= load; an /= load; }
    ax = al * ux - an * uz; az = al * uz + an * ux;
  } else {
    const m = Math.sqrt(ax * ax + az * az), lim = Math.max(drive, 4.5) * mu;
    if (m > lim) { ax *= lim / m; az *= lim / m; }
  }

  v.x += ax * dt; v.z += az * dt;
  e.p.x += v.x * dt; e.p.z += v.z * dt;
  // what the animator leans into: smoothed so a one-tick spike does not twitch the body
  e.a.x += (ax - e.a.x) * Math.min(1, dt * 14);
  e.a.z += (az - e.a.z) * Math.min(1, dt * 14);

  // facing
  const s2 = Math.sqrt(v.x * v.x + v.z * v.z);
  const target = cmd.yaw !== null ? cmd.yaw : s2 > 0.7 ? headingOf(v.x, v.z) : want > 0.3 ? wantDir : e.yaw;
  const rate = ph.turn * (1 - 0.45 * clamp01(s2 / ph.vmax));
  const y0 = e.yaw;
  e.yaw = turnToward(e.yaw, target, rate * dt);
  e.yawRate = wrap(e.yaw - y0) / dt;

  // stamina: sprinting burns, jogging holds, standing recovers
  const effortNow = s2 / ph.vmax;
  const burn = effortNow > 0.82 ? 0.030 : effortNow > 0.55 ? 0.008 : -0.012;
  e.stamina = clamp01(e.stamina - burn * dt * (1.5 - (e.rt.stamina || 80) / 100));
}

/** Closed-form time to cover a distance from the current speed, used by pursuit and routes. */
export function timeToCover(e, dist, startSpeed = 0) {
  const vm = topSpeed(e), tau = e.ph.tau;
  // v(t) = vm - (vm - v0) e^(-t/tau); x(t) = vm t - (vm - v0) tau (1 - e^(-t/tau)); two Newton steps are plenty
  let t = dist / Math.max(2, (vm + startSpeed) * 0.5);
  for (let i = 0; i < 4; i++) {
    const ex = Math.exp(-t / tau), x = vm * t - (vm - startSpeed) * tau * (1 - ex), vNow = vm - (vm - startSpeed) * ex;
    t -= (x - dist) / Math.max(1, vNow);
    if (t < 0) t = 0;
  }
  return t;
}
