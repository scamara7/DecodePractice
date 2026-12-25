// The football. In flight it is a spinning ellipsoid with drag; everywhere else it is held or loose.
import { G, BALL } from '../core/units.js';
import { clamp } from '../core/math.js';

const AIR = 1.2, AREA = Math.PI * BALL.B * BALL.B;
/** Drag constant k in a = -k |v| v for a given drag coefficient (tight spiral about 0.15, end over end 0.45). */
export const dragK = (cd) => 0.5 * AIR * cd * AREA / BALL.MASS;

export function makeBall() {
  return {
    state: 'dead',            // 'held' | 'air' | 'loose' | 'dead'
    holder: -1,
    p: { x: 0, y: BALL.B, z: 0 }, v: { x: 0, y: 0, z: 0 },
    axis: { x: 0, y: 0, z: 1 },   // long axis direction
    spin: 0,                      // rad/s about the long axis
    tumble: 0,                    // rad/s end over end
    wobble: 0,                    // 0 tight spiral .. 1 duck
    cd: 0.15,
    kind: 'pass',                 // 'pass' | 'pitch' | 'snap' | 'punt' | 'kick' | 'kickoff' | 'fumble'
    from: -1, to: -1,
    t: 0, flight: 0,              // time since release and expected flight time
    target: { x: 0, y: 0, z: 0 },
    touched: false,               // tipped or hit something on the way
    bounces: 0,
  };
}

/** Advance a free ball. Returns 'ground' on the tick it hits the turf. */
export function flyBall(b, dt, env) {
  const wx = env ? env.wind.x : 0, wz = env ? env.wind.z : 0;
  const rx = b.v.x - wx, ry = b.v.y, rz = b.v.z - wz;
  const s = Math.sqrt(rx * rx + ry * ry + rz * rz);
  const k = dragK(b.cd) * s;
  b.v.x -= k * rx * dt; b.v.y -= (k * ry + G) * dt; b.v.z -= k * rz * dt;
  b.p.x += b.v.x * dt; b.p.y += b.v.y * dt; b.p.z += b.v.z * dt;
  b.t += dt;
  if (b.kind === 'pass' || b.kind === 'punt') { // nose follows the path
    const v = Math.sqrt(b.v.x * b.v.x + b.v.y * b.v.y + b.v.z * b.v.z) || 1;
    b.axis.x = b.v.x / v; b.axis.y = b.v.y / v; b.axis.z = b.v.z / v;
  }
  if (b.p.y <= BALL.B && b.v.y < 0) {
    b.p.y = BALL.B;
    b.bounces++;
    const h = Math.sqrt(b.v.x * b.v.x + b.v.z * b.v.z);
    b.v.y = -b.v.y * 0.45; if (b.v.y < 0.6) b.v.y = 0;
    const keep = 0.62; b.v.x *= keep; b.v.z *= keep;
    if (h < 0.4 && b.v.y === 0) b.v.x = b.v.z = 0;
    return 'ground';
  }
  return null;
}

/** Height of the ball when it has covered horizontal distance D, for launch speed s and angle th. */
function shoot(D, s, th, k) {
  let x = 0, y = 0, vx = s * Math.cos(th), vy = s * Math.sin(th), t = 0;
  const h = 1 / 90;
  while (x < D && t < 6) {
    const v = Math.sqrt(vx * vx + vy * vy), kv = k * v;
    vx -= kv * vx * h; vy -= (kv * vy + G) * h;
    x += vx * h; y += vy * h; t += h;
    if (vx < 0.5) break;
  }
  const over = (x - D) / Math.max(0.5, vx);
  return { y: y - vy * over, t: t - over, vy };
}

/**
 * Launch velocity that carries the ball from `from` to `to` at launch speed `speed`.
 * loft 0 = flattest solution, 1 = the high arc. If the speed cannot reach, it is raised to what can.
 */
export function solveThrow(from, to, speed, { loft = 0, cd = 0.15 } = {}) {
  const dx = to.x - from.x, dz = to.z - from.z, dy = to.y - from.y;
  const D = Math.max(0.3, Math.sqrt(dx * dx + dz * dz)), k = dragK(cd);
  let s = speed;
  for (let tries = 0; tries < 12; tries++) {
    // best reachable height sits near 45 degrees plus half the slope to the target
    const peak = Math.PI / 4 + 0.5 * Math.atan2(dy, D);
    if (shoot(D, s, peak, k).y >= dy) {
      // below the peak height grows with the angle, above it height falls: one search each side
      const solve = (lo, hi, rising) => {
        for (let i = 0; i < 22; i++) { const m = (lo + hi) / 2; if ((shoot(D, s, m, k).y < dy) === rising) lo = m; else hi = m; }
        return (lo + hi) / 2;
      };
      const low = solve(-1.2, peak, true), high = loft > 0 ? solve(peak, 1.45, false) : low;
      const th = low + (high - low) * clamp(loft, 0, 1);
      // a blended angle needs its own speed to still pass through the target
      let v = s;
      if (loft > 0 && loft < 1) { let lo = 4, hi = s * 1.02; for (let i = 0; i < 22; i++) { const m = (lo + hi) / 2; if (shoot(D, m, th, k).y < dy) lo = m; else hi = m; } v = (lo + hi) / 2; }
      const r = shoot(D, v, th, k), c = Math.cos(th);
      return { x: (dx / D) * v * c, y: v * Math.sin(th), z: (dz / D) * v * c, t: r.t, speed: v, angle: th };
    }
    s *= 1.08;
  }
  const th = Math.PI / 4; const r = shoot(D, s, th, k);
  return { x: (dx / D) * s * Math.cos(th), y: s * Math.sin(th), z: (dz / D) * s * Math.cos(th), t: r.t, speed: s, angle: th };
}

const known = new Map(), zero = { x: 0, y: 1.9, z: 0 }, there = { x: 0, y: 1.55, z: 0 };
/** Flight time of a throw over D metres, exactly as solveThrow would fly it. Answers are remembered. */
export function flightTime(D, speed, loft = 0) {
  const d = Math.max(1, Math.round(D * 2) / 2), v = Math.round(speed * 2) / 2, key = d * 1e6 + v * 1e3 + loft * 100; let t = known.get(key);
  if (t === undefined) { there.z = d; t = solveThrow(zero, there, v, { loft, cd: 0.14 }).t; if (known.size > 20000) known.clear(); known.set(key, t); }
  return t * (D > 1 ? D / d : 1);
}

/** Where the ball will be after time t (from now), ignoring the ground. out {x,y,z}. */
export function predictBall(b, t, out) {
  let x = b.p.x, y = b.p.y, z = b.p.z, vx = b.v.x, vy = b.v.y, vz = b.v.z;
  const k = dragK(b.cd), n = Math.max(1, Math.ceil(t / 0.04)), h = t / n;
  for (let i = 0; i < n; i++) {
    const kv = k * Math.sqrt(vx * vx + vy * vy + vz * vz);
    vx -= kv * vx * h; vy -= (kv * vy + G) * h; vz -= kv * vz * h;
    x += vx * h; y += vy * h; z += vz * h;
  }
  out.x = x; out.y = y; out.z = z;
  return out;
}
