// The quarterback: drop, eyes, progression, pocket feel, and the throw.
import { clamp, clamp01, hypot2, lerp, sigmoid } from '../../core/math.js';
import { YD } from '../../core/units.js';
import { seek, hold, yawTo, eyes } from './common.js';
import { predictMan } from './routes.js';
import { timeToCover } from '../../sim/move.js';
import { startAct, speedOf } from '../../sim/player.js';
import { throwBall } from '../../sim/play-ball.js';
import { estimateFlight } from '../../sim/ball.js';

const _q = {};

const DROP = { three: 1.6, five: 3.0, seven: 4.6 };          // extra depth from the gun, metres
const UNDER = { three: 4.2, five: 6.6, seven: 8.6 };

export function qbBrain(sim, e, dt) {
  const play = sim.play, a = e.ai, off = play.off;
  if (!e.hasBall) return hold(e);
  if (play.throwing) return releasing(sim, e);
  if (off.kind === 'run' && !a.runner) {
    // open to the back and put the ball in his belly
    const rb = sim.slot('RB');
    const z = play.losZ - play.dir * (off.scheme === 'draw' ? 5 : 4.2);
    seek(e, e.p.x, z, 3, { stop: true, yaw: rb ? yawTo(e, rb.p.x, rb.p.z) : null });
    if (play.t > 2.4) a.runner = true;
    return;
  }
  const user = sim.settings.user === e.team;
  const depth = (a.gun ? 5 * YD + DROP[off.drop] : UNDER[off.drop]);
  a.set = a.set || { x: play.ballX, z: play.losZ - play.dir * depth };
  const f = sim.players[play.focus];
  const face = f ? yawTo(e, f.p.x, f.p.z) : null;

  const press = pressure(sim, e);
  play.pressure = press.p;
  const d = seek(e, a.set.x, a.set.z, 4.6, { stop: true, yaw: face });
  if (press.p > 0.35 && press.from) { // slide away from the nearest free rusher, inside the pocket
    const dx = e.p.x - press.from.p.x, dz = e.p.z - press.from.p.z, m = hypot2(dx, dz) || 1;
    e.cmd.x += dx / m * 3.4 * press.p; e.cmd.z += (dz / m * 1.0 + play.dir * 1.3) * press.p;
  }
  if (f) eyes(e, f.p.x, 1.5, f.p.z);

  if (user) { // the user reads and throws; the man only handles the footwork
    if (a.throwAway) { a.throwAway = false; return throwAway(sim, e); }
    if (a.throwTo !== undefined) { const to = a.throwTo; a.throwTo = undefined; return beginThrow(sim, e, sim.players[to], a.power); }
    return;
  }
  const planted = d < 0.5 || play.t > (off.drop === 'three' ? 1.2 : off.drop === 'five' ? 1.75 : 2.3) - (a.gun ? 0.45 : 0);
  if (!a.nextLook) { a.nextLook = play.t + 0.3; }
  if (planted && play.t > a.nextLook) {
    const r = sim.players[play.focus], open = r ? openness(sim, e, r) : null;
    const clock = clamp01((play.t - 2.1) / 1.6), brave = lerp(0.60, 0.40, Math.max(clock, press.p * 0.8));
    if (open && open.ready && open.p > brave) return beginThrow(sim, e, r, open.power);
    if (!open || open.ready || open.p < 0.3) { // on to the next read
      a.i = (a.i ?? 0) + 1;
      if (a.i >= play.reads.length) { a.i = 0; a.loops = (a.loops || 0) + 1; }
      play.focus = play.reads[a.i]; play.focusT = 0;
      a.nextLook = play.t + lerp(0.34, 0.24, (e.rt.awareness ?? 70) / 100);
    } else a.nextLook = play.t + 0.08;
  }
  if ((press.p > 0.85 && play.t > 1.6) || play.t > 4.6) {
    if (sim.rng.ai.chance((0.02 + 0.045 * ((e.rt.speed ?? 60) - 55) / 40) * 1.0)) { a.runner = true; return; }
    if (press.p > 0.9 && sim.rng.ai.chance(0.03)) return throwAway(sim, e);
  }
}

/** Free rushers and how soon they arrive. */
export function pressure(sim, e) {
  let p = 0, from = null;
  for (const d of sim.defense()) {
    if (d.state !== 'up') continue;
    const dist = hypot2(d.p.x - e.p.x, d.p.z - e.p.z);
    if (dist > 7) continue;
    const t = dist / Math.max(2.5, d.ph.vmax * 0.75) * (d.engaged ? 2.4 : 1);
    const q = clamp01(1.15 - t / 0.9);
    if (q > p) { p = q; from = d; }
  }
  return { p, from };
}

/** Can this throw be made now? Chance that the receiver gets there clean, with the speed to use. */
export function openness(sim, qb, r) {
  const dist = hypot2(r.p.x - qb.p.x, r.p.z - qb.p.z);
  const route = r.ai.route, legs = r.ai.legs, kind = r.ai.kind || 'mid';
  const speed = throwSpeed(qb, dist, kind);
  let T = estimateFlight(dist, speed) + 0.28, at = predictMan(sim, r, T, {});
  T = estimateFlight(hypot2(at.x - qb.p.x, at.z - qb.p.z), speed) + 0.28; at = predictMan(sim, r, T, at);
  // he has to be coming out of his break when the ball gets there
  const legNow = route ? route.leg : 0, brk = legs ? Math.min(r.ai.open ?? 0, legs.length - 1) : 0;
  let ready = legNow > brk;
  if (!ready && legs) { const g = predictMan(sim, r, Math.max(0, T - 0.35), {}); const L = legs[brk]; ready = hypot2(g.x - L.x, g.z - L.z) < 2.2 || kind === 'deep' && sim.play.t > 1.9; }
  let worst = 9;
  for (const d of sim.defense()) {
    if (d.state !== 'up') continue;
    const dx = at.x - d.p.x, dz = at.z - d.p.z, D = hypot2(dx, dz), closing = (d.v.x * dx + d.v.z * dz) / (D || 1);
    const t = 0.24 + timeToCover(d, Math.max(0, D - 0.75), Math.max(0, closing));
    if (t - T < worst) worst = t - T;
    // defenders sitting in the throwing lane
    const lx = at.x - qb.p.x, lz = at.z - qb.p.z, L2 = lx * lx + lz * lz, s = ((d.p.x - qb.p.x) * lx + (d.p.z - qb.p.z) * lz) / (L2 || 1);
    if (s > 0.12 && s < 0.9) {
      const off = Math.abs((d.p.x - qb.p.x) * lz - (d.p.z - qb.p.z) * lx) / Math.sqrt(L2 || 1);
      const high = kind === 'deep' || L2 > 30 * 30 ? s > 0.25 && s < 0.8 : false;
      if (!high) worst = Math.min(worst, (off - 0.8) / 4.2 - 0.1);
    }
  }
  return { p: sigmoid((worst + 0.02) * 7), ready, T, at, power: kind === 'deep' ? 0.55 : 0.75, margin: worst };
}

function throwSpeed(qb, dist, kind) {
  const arm = (qb.rt.throwPower ?? 80) / 100, max = 22.5 + 4.8 * arm;           // 50 to 61 mph
  if (kind === 'deep') return max * 0.98;
  return clamp(15.5 + dist * 0.42, 15, max);
}

export function beginThrow(sim, e, r, power = 0.75) {
  if (!r) return;
  startAct(e, 'throw', 0.85, { target: r.id });
  sim.play.throwing = { to: r.id, power, at: sim.play.t + 0.24 };
}

function releasing(sim, e) {
  const th = sim.play.throwing, r = sim.players[th.to];
  hold(e, yawTo(e, r.p.x, r.p.z)); eyes(e, r.p.x, 1.5, r.p.z);
  if (sim.play.t < th.at) return;
  const kind = r.ai.kind || 'mid', D0 = hypot2(r.p.x - e.p.x, r.p.z - e.p.z);
  const user = sim.settings.user === e.team;
  const speed = user ? lerp(14.5, 22.5 + 4.8 * (e.rt.throwPower ?? 80) / 100, th.power) : throwSpeed(e, D0, kind);
  let T = estimateFlight(D0, speed), at = predictMan(sim, r, T, {});
  for (let i = 0; i < 2; i++) { T = estimateFlight(hypot2(at.x - e.p.x, at.z - e.p.z), speed); at = predictMan(sim, r, T, at); }
  const D = hypot2(at.x - e.p.x, at.z - e.p.z);
  // accuracy: angle and distance error grow with depth, pressure and moving feet
  const acc = D < 11 ? e.rt.accShort : D < 21 ? e.rt.accMid : e.rt.accDeep;
  const sd = lerp(0.052, 0.018, clamp01(((acc ?? 75) - 40) / 60)) * (1 + 0.9 * (sim.play.pressure || 0)) * (1 + 0.09 * speedOf(e));
  const rng = sim.rng.phys, side = rng.normal(0, sd) * D, long = rng.normal(0, sd * 1.25) * D, ux = (at.x - e.p.x) / (D || 1), uz = (at.z - e.p.z) / (D || 1);
  const target = { x: at.x + uz * side + ux * long, z: at.z - ux * side + uz * long, y: (kind === 'deep' ? 1.9 : 1.55) + rng.normal(0, 0.10 + 0.012 * D) };
  target.y = clamp(target.y, 0.35, 3.0);
  const s = throwBall(sim, e, target, speed, { loft: kind === 'deep' && !user ? 0.5 : user && D > 25 ? 0.35 : 0, to: r.id });
  sim.play.throwing = null; sim.play.thrown = { t: sim.play.t, air: sim.toPlay(at.x, at.z, _q).d, to: r.id };
  sim.emit('throw', { by: e.id, to: r.id, speed: s.speed, dist: D });
}

function throwAway(sim, e) {
  const p = sim.play, x = Math.sign(e.p.x || 1) * 27, z = p.losZ + p.dir * 8;
  startAct(e, 'throw', 0.8);
  throwBall(sim, e, { x, y: 1, z }, 19, { to: -1 });
  p.thrown = { t: p.t, air: 0, to: -1, away: true };
  sim.emit('throw', { by: e.id, to: -1, speed: 19, away: true });
}
