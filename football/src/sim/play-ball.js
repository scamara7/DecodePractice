// The ball's life during a play: held, thrown, caught, tipped, loose.
import { flyBall, solveThrow, predictBall } from './ball.js';
import { TICK } from '../core/units.js';
import { clamp, clamp01, hypot2 } from '../core/math.js';
import { startAct } from './player.js';

const _p = { x: 0, y: 0, z: 0 };

/** Release a pass from e toward a world point. speed m/s, loft 0..1. The error is already in the target. */
export function throwBall(sim, e, target, speed, { loft = 0, to = -1, kind = 'pass', wobble = 0 } = {}) {
  const b = sim.ball, from = { x: b.p.x, y: b.p.y, z: b.p.z };
  const s = solveThrow(from, target, speed, { loft, cd: 0.14 + 0.2 * wobble });
  b.state = 'air'; b.kind = kind; b.holder = -1; b.from = e.id; b.to = to;
  b.v.x = s.x; b.v.y = s.y; b.v.z = s.z; b.cd = 0.14 + 0.2 * wobble; b.wobble = wobble;
  b.spin = kind === 'pass' ? 62 : 12; b.t = 0; b.flight = s.t; b.touched = false; b.bounces = 0;
  b.target.x = target.x; b.target.y = target.y; b.target.z = target.z;
  e.hasBall = false;
  return s;
}

/** Where the held ball sits: tucked on the carrier, or in the passer's hands. */
function holdPoint(e, out) {
  const s = Math.sin(e.yaw), c = Math.cos(e.yaw), h = e.height;
  const passing = e.slot === 'QB' && !e.ai.runner;
  const fwd = passing ? 0.18 : 0.14, side = passing ? -0.16 : -0.2, up = passing ? h * 0.82 : h * 0.62;
  // character's left is (cos, -sin) in (x, z)
  out.x = e.p.x + s * fwd + c * side; out.z = e.p.z + c * fwd - s * side; out.y = e.p.y + up;
  return out;
}

export function stepBall(sim, dt) {
  const b = sim.ball;
  if (b.state === 'held') {
    holdPoint(sim.players[b.holder], b.p);
    return;
  }
  if (b.state === 'dead') return;
  const hit = flyBall(b, dt, sim.env);
  if (b.state === 'air') {
    if (hit === 'ground') {
      if (b.kind === 'pass') { sim.emit('incomplete', { x: b.p.x, z: b.p.z }); b.state = 'loose'; return; }
      sim.emit('bounce', { x: b.p.x, z: b.p.z, speed: hypot2(b.v.x, b.v.z) });
      if (b.kind !== 'snap') b.state = 'loose';
    } else tryCatch(sim);
  } else if (b.state === 'loose') tryRecover(sim);
}

/** Anyone whose hands can reach the ball gets one honest chance as it passes. */
function tryCatch(sim) {
  const b = sim.ball, rng = sim.rng.phys;
  if (b.t < 0.12) return;
  const near = [];
  for (const e of sim.players) {
    if (!e.onField || e.state === 'down' || e.id === b.from || (e.ai.triedAt !== undefined && sim.t - e.ai.triedAt < 0.5)) continue;
    const chest = e.p.y + e.height * 0.75;
    const dx = b.p.x - e.p.x, dz = b.p.z - e.p.z, dy = b.p.y - chest;
    const d = Math.sqrt(dx * dx + dz * dz);
    if (d < 0.75 && dy < e.ph.reach - e.height * 0.75 + 0.15 && dy > -e.height * 0.6) near.push({ e, d });
  }
  if (!near.length) return;
  near.sort((p, q) => p.d - q.d);
  const n = near[0], e = n.e, offense = e.team === sim.play.offTeam;
  // wait for the closest approach before resolving
  predictBall(b, TICK, _p);
  if (Math.hypot(_p.x - e.p.x, _p.z - e.p.z) < n.d && n.d > 0.25) return;
  e.ai.triedAt = sim.t;
  const contested = sim.players.some((o) => o.team !== e.team && o.state === 'up' && Math.hypot(o.p.x - e.p.x, o.p.z - e.p.z) < 1.0);
  const hands = (e.rt.hands ?? 60) / 100;
  let p = offense ? 0.72 + 0.27 * hands : 0.18 + 0.3 * hands;
  if (contested) p -= offense ? 0.28 - 0.14 * ((e.rt.contested ?? 60) / 100) : 0.06;
  p -= clamp(n.d - 0.35, 0, 0.5) * 0.55 + (b.touched ? 0.2 : 0);
  if (rng.chance(clamp01(p))) {
    startAct(e, 'catch', 0.45);
    sim.giveBall(e);
    e.ai.runner = true;
    sim.emit(offense ? 'catch' : 'intercept', { by: e.id, contested });
  } else {
    sim.emit(offense && !contested ? 'drop' : 'breakup', { by: contested && offense ? near.find((q) => q.e.team !== e.team)?.e.id ?? e.id : e.id });
    b.touched = true;
    b.v.x = b.v.x * 0.25 + rng.normal(0, 1.5); b.v.z = b.v.z * 0.25 + rng.normal(0, 1.5); b.v.y = Math.abs(b.v.y) * 0.3 + rng.range(0, 2);
    b.cd = 0.45; b.tumble = 12;
  }
}

function tryRecover(sim) {
  const b = sim.ball;
  if (b.kind === 'pass') return; // an incompletion is dead
  for (const e of sim.players) {
    if (!e.onField || e.state !== 'up') continue;
    if (Math.hypot(b.p.x - e.p.x, b.p.z - e.p.z) < 0.6 && b.p.y < 1.2) {
      sim.giveBall(e); e.ai.runner = true;
      sim.emit('recover', { by: e.id });
      return;
    }
  }
}
