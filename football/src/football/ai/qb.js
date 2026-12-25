// The quarterback: drop, eyes, progression, pocket feel, and the throw.
import { clamp, clamp01, hypot2, lerp, sigmoid } from '../../core/math.js';
import { YD, FIELD } from '../../core/units.js';
import { seek, hold, yawTo, eyes } from './common.js';
import { predictMan } from './routes.js';
import { timeToCover } from '../../sim/move.js';
import { startAct, speedOf } from '../../sim/player.js';
import { throwBall } from '../../sim/play-ball.js';
import { screenBrain, marks } from './screens.js';
import { flightTime } from '../../sim/ball.js';

const _q = {};

const DROP = { three: 1.6, five: 3.0, seven: 4.6 };          // extra depth from the gun, metres
const UNDER = { three: 4.2, five: 6.6, seven: 8.6 };

export function qbBrain(sim, e, dt) {
  const play = sim.play, a = e.ai, off = play.off;
  if (!e.hasBall) return hold(e);
  if (play.throwing) return releasing(sim, e);
  if (off.kind === 'run' && !a.runner) return giveIt(sim, e, off);
  const user = sim.settings.user === e.team;
  const depth = (a.gun ? 5 * YD + DROP[off.drop] : UNDER[off.drop]);
  if (!a.set) { a.set = { x: play.ballX, z: play.losZ - play.dir * depth }; if (off.boot) { const w = sim.toWorld(off.boot[0] * (play.flip ? -1 : 1) * YD, off.boot[1] * YD, _q); a.set.x = clamp(w.x, -FIELD.HALF_W + 2.5, FIELD.HALF_W - 2.5); a.set.z = w.z; } }
  if (!a.look) a.look = schedule(sim, e);
  if (off.pa && play.faked === undefined && !(user && (a.steered || a.throwTo !== undefined))) return showRun(sim, e, off);
  const start = play.faked ?? 0; // the clock in his head starts when he has turned round again
  const f = sim.players[play.focus];
  const face = f ? yawTo(e, f.p.x, f.p.z) : null;

  const press = pressure(sim, e);
  play.pressure = press.p;
  const roll = off.boot && hypot2(a.set.x - e.p.x, a.set.z - e.p.z) > 2.2, d = seek(e, a.set.x, a.set.z, roll ? 6.6 : 4.6, { stop: !roll, yaw: roll ? null : face }); // on a boot he runs to his spot and only then squares up
  if (press.p > 0.35 && press.from) { // slide away from the nearest free rusher, inside the pocket
    const dx = e.p.x - press.from.p.x, dz = e.p.z - press.from.p.z, m = hypot2(dx, dz) || 1;
    const side = Math.abs(dx) / m; // a man coming round the edge: climb and let him run past; one straight up the middle: get off his line
    e.cmd.x += (dx / m * 3.0 + (1 - side) * 1.6 * (dx < 0 ? -1 : 1)) * press.p; e.cmd.z += (dz / m * 1.0 + play.dir * (0.5 + 2.6 * side)) * press.p;
  }
  if (f) eyes(e, f.p.x, 1.5, f.p.z);

  if (user) { // the user reads and throws; the man only handles the footwork
    if (a.throwAway) { a.throwAway = false; return throwAway(sim, e); }
    if (a.throwTo !== undefined) { const to = a.throwTo; a.throwTo = undefined; return beginThrow(sim, e, sim.players[to], a.power); }
    return;
  }
  if (off.screen === 'bubble' && play.t < 0.1 && marks(sim).left > 1) play.other = true; // one man too many out there: he works the other side
  if (off.screen && !play.other) return screenBrain(sim, e, press, { beginThrow, throwAway });
  const T = play.t - start * 0.75, planted = d < 0.5 || T > (off.drop === 'three' ? 1.2 : off.drop === 'five' ? 1.75 : 2.3) - (a.gun ? 0.45 : 0), aware = (e.rt.awareness ?? 70) / 100;
  if (a.nextLook === undefined) a.nextLook = play.t + (start ? 0.25 : 0.45);
  if (planted && play.t > a.nextLook) {
    const L = a.look, cur = L.find((x) => x.id === play.focus), r = sim.players[play.focus], open = r && cur ? openness(sim, e, r) : null;
    // what he settles for goes down with the clock and with the noise around him
    const clock = clamp01((T - 1.7) / 1.9), ask = lerp(6.6, 1.6, Math.max(clock, clamp01((press.p - 0.15) / 0.45))) * (off.drop === 'three' ? 0.8 : 1);
    // a route he is meant to look at first and that has not come open yet: he does not throw the ball away under it
    let later = 0; if (cur && press.p < 0.45) for (const x of L) if (x.o < cur.o && x.t > play.t + 0.1 && x.t < play.t + QT.far) later = Math.max(later, QT.hope * (0.8 + 0.3 * aware) * worth(x.air));
    if (open && open.ready && open.value > Math.max(ask, later * (1 - clamp01((T - 2.6) / 1.2)))) return beginThrow(sim, e, r, open.power);
    // he stays with a route that is about to break; one that has broken and is covered is done, and so is one that is dead already
    const wait = open && !open.ready && cur.t - play.t < (press.p > 0.4 ? 0.15 : 0.7) && !(open.margin < -0.55 && play.focusT > 0.3);
    if (!wait) {
      if (cur) cur.seen = play.t; let next = null, best = 1e9;
      for (const x of L) { if (x === cur && L.length > 1) continue; const early = Math.max(0, x.t - 0.3 - play.t), c = early * 2.2 + (x.seen === undefined ? 0 : 1.2 - Math.min(1.1, (play.t - x.seen) * 0.9)) + x.o * 0.16; if (c < best) { best = c; next = x; } }
      if (next) { play.focus = next.id; play.focusT = 0; } a.nextLook = play.t + lerp(0.34, 0.22, aware) * (press.p > 0.35 ? 0.6 : 1);
    } else a.nextLook = play.t + 0.08;
  }
  // nothing there after a while and grass in front of him: he goes. Quick men sooner than slow ones
  const legsOf = clamp01(((e.rt.speed ?? 60) - 50) / 45);
  if (planted && T > 2.5 && play.t > (a.nextRun ?? 0)) { a.nextRun = play.t + 0.3; const L = lane(sim, e); if (L > 0 && sim.rng.ai.chance((0.03 + 0.20 * legsOf) * clamp01(L / 6) * (press.p > 0.3 ? 1.6 : 1))) { a.runner = true; return; } }
  // somebody is on him. He has no time to look at all of them: the man he is on, the next one, and the back he knows is there.
  // Get it to one of those, or get it away, or run. Sometimes he is too late for all three
  if (press.p > 0.52 && T > 1.0 || T > 4.4) {
    if (a.hurry === undefined) a.hurry = play.t + Math.max(0, lerp(0.30, 0.10, aware) + sim.rng.ai.normal(0, 0.07));
    if (play.t > a.hurry) {
      a.hurry = play.t + 0.26; let to = null, v = 1.0, power = 0.75; const next = a.look.filter((x) => x.id !== play.focus && x.t < play.t + 0.2).sort((x, y) => (x.seen ?? 0) - (y.seen ?? 0))[0], back = sim.slot('RB');
      for (const id of [play.focus, next?.id, back?.ai.legs && sim.rng.ai.chance(0.35 + 0.5 * aware) ? back.id : undefined]) { const r = id === undefined ? null : sim.players[id]; if (!r || !r.ai.legs) continue; const o = openness(sim, e, r); if ((o.ready || o.margin > 0.2) && o.value > v) { v = o.value; to = r; power = o.power; } }
      if (to) return beginThrow(sim, e, to, power);
      if (sim.rng.ai.chance(0.08 + 0.34 * legsOf)) { a.runner = true; return; } if (sim.rng.ai.chance(0.12 + 0.22 * aware)) return throwAway(sim, e);
    }
  } else if (press.p < 0.35) a.hurry = undefined;
}

/** A run: open to the back and put the ball in his belly, toss it to him, or go himself. */
function giveIt(sim, e, off) {
  const play = sim.play, a = e.ai, rb = sim.slot('RB'), dir = play.dir;
  if (off.scheme === 'sneak') { e.cmd.x = 0; e.cmd.z = dir * 5; e.cmd.yaw = null; e.cmd.sprint = 1; e.cmd.low = 0.95; if (play.t > 0.12) { a.runner = true; a.sneak = true; a.aim = play.holeU; } return; }
  if (off.scheme === 'toss' && rb) {
    hold(e, yawTo(e, rb.p.x, rb.p.z)); eyes(e, rb.p.x, 1.3, rb.p.z); if (a.tossed || play.t < 0.42) { if (a.tossed && !e.hasBall) return; return; }
    a.tossed = true; startAct(e, 'pitch', 0.48); const T = 0.62; predictMan(sim, rb, T, _at); const D = hypot2(_at.x - e.p.x, _at.z - e.p.z); throwBall(sim, e, { x: _at.x, y: 1.15, z: _at.z }, clamp(D / T, 6, 13), { to: rb.id, kind: 'pitch' }); return;
  }
  const z = play.losZ - dir * (off.scheme === 'draw' ? 5 : 4.2); seek(e, e.p.x, z, 3, { stop: true, yaw: rb ? yawTo(e, rb.p.x, rb.p.z) : null });
  if (play.t > 2.4) a.runner = true;
}
/** Play action, first part: his back to the defense, eyes on the back, exactly as on a run. */
function showRun(sim, e, off) {
  const play = sim.play, rb = sim.slot('RB'); play.focusT = 0; play.pressure = 0;
  const z = e.ai.gun ? play.losZ - play.dir * 5 * YD : play.losZ - play.dir * 4.2; seek(e, e.p.x, z, 3.2, { stop: true, yaw: rb ? yawTo(e, rb.p.x, rb.p.z) : null }); if (rb) eyes(e, rb.p.x, 1.2, rb.p.z);
  if (play.t > 1.5) play.faked = play.t; void off;
}

/** Open grass in front of him: how many metres past the line he could get before anybody is there. Below zero there is no way out. */
function lane(sim, e) {
  const dir = sim.play.dir, back = (sim.play.losZ - e.p.z) * dir; let best = -9;
  for (let k = -3; k <= 3; k++) {
    const g = k * 0.3, x = Math.sin(g), z = Math.cos(g) * dir; let far = back + 11;
    for (const d of sim.defense()) { if (d.state !== 'up') continue; const ox = d.p.x - e.p.x, oz = d.p.z - e.p.z, al = ox * x + oz * z; if (al < 0.3 || al > far + 4) continue; const off = Math.abs(ox * z - oz * x), wide = d.engaged ? 1.0 : 1.2 + al * 0.34; if (off < wide) far = Math.min(far, al - 1); }
    best = Math.max(best, far - back / Math.cos(g));
  }
  return best;
}

/** What a completion there is worth to him, before he thinks about whether it can be completed. */
const QT = globalThis.QT = { hope: 0.5, far: 1.3, deep: 0.26, early: 2.1 };
const worth = (air) => 3.2 + 1.05 * clamp(air, -3, 11) + QT.deep * Math.max(0, air - 11);

/** When every route is meant to come open, in the order he will want to see them: short ones first, late ones when they break. */
function schedule(sim, qb) {
  return sim.play.reads.map((id, o) => {
    const r = sim.players[id], legs = r.ai.legs; if (!legs) return { id, o, t: 9 }; const k = Math.min(r.ai.open ?? 0, legs.length - 1); let d = 0, x = r.p.x, z = r.p.z;
    for (let i = r.ai.route ? r.ai.route.leg : 0; i <= k; i++) { d += hypot2(legs[i].x - x, legs[i].z - z); x = legs[i].x; z = legs[i].z; } const t = sim.play.t + 0.35 + (r.ai.wait || 0) + d / (r.ph.vmax * 0.74); return { id, o, t: r.ai.kind === 'deep' ? Math.max(1.7, t) : t, air: (z - sim.play.losZ) * sim.play.dir / YD + (r.ai.kind === 'deep' ? 9 : 1) };
  });
}

/** Free rushers and how soon they arrive. */
export function pressure(sim, e) {
  let p = 0, from = null;
  for (const d of sim.defense()) {
    if (d.state !== 'up') continue;
    const dist = hypot2(d.p.x - e.p.x, d.p.z - e.p.z);
    if (dist > 7 || (d.p.z - sim.play.losZ) * sim.play.dir > -0.4) continue; // not through the line yet
    if (d.assign && d.assign.do !== 'rush' && (d.v.x * (e.p.x - d.p.x) + d.v.z * (e.p.z - d.p.z)) / (dist || 1) < 3) continue; // he only stepped up for the run
    const t = dist / Math.max(2.5, d.ph.vmax * 0.75) * (d.engaged ? 2.4 : 1);
    const q = clamp01(1.15 - t / 0.9);
    if (q > p) { p = q; from = d; }
  }
  return { p, from };
}

/**
 * Can this throw be made now? Plays the pass in his head: where the receiver will be, the ball's path to him, and for
 * every defender whether he can get a hand on any part of that path in time. margin = seconds he is late by.
 */
export function openness(sim, qb, r) {
  const dist = hypot2(r.p.x - qb.p.x, r.p.z - qb.p.z), route = r.ai.route, legs = r.ai.legs, kind = r.ai.kind || 'mid';
  const P = _plan; aimFor(sim, qb, r, null, 0.26, P); const T = P.T + 0.26, at = { x: P.x, z: P.z };
  // he has to be coming out of his break: the best throw it just before, the rest wait to see it
  const legNow = route ? route.leg : 0, brk = legs ? Math.min(r.ai.open ?? 0, legs.length - 1) : 0; let ready = legNow > brk;
  if (!ready && legs) { const g = predictMan(sim, r, lerp(0.08, 0.34, clamp01(((qb.rt.awareness ?? 70) - 55) / 45)) + 0.24, {}), L = legs[brk]; ready = hypot2(g.x - L.x, g.z - L.z) < 1.2 || kind === 'deep' && sim.play.t > QT.early; }
  const up = 0.5 * 9.81 * P.T * P.T, dx = at.x - qb.p.x, dz = at.z - qb.p.z; let worst = 1.2, by = -1, atK = 0;
  for (const d of sim.defense()) {
    if (d.state !== 'up' || d.engaged) continue; const see = 0.20 + (d.assign && d.assign.do === 'man' ? 0.15 : 0);
    for (let k = 2; k <= 6; k++) {
      const q = k / 6, y = 1.95 - 0.4 * q + up * q * (1 - q); if (y > 2.75) continue;
      const x = qb.p.x + dx * q, z = qb.p.z + dz * q, ex = x - d.p.x, ez = z - d.p.z, D = hypot2(ex, ez); if (D > 3 + d.ph.vmax * (P.T * q + 0.3)) continue;
      const need = see + timeToCover(d, Math.max(0, D - (k === 6 ? 0.8 : 0.65)), Math.max(0, (d.v.x * ex + d.v.z * ez) / (D || 1))), late = need - 0.26 - P.T * q + (k < 6 ? 0.06 : 0); if (late < worst) { worst = late; by = d.id; atK = k; }
    }
  }
  const air = (at.z - sim.play.losZ) * sim.play.dir / YD, D = hypot2(dx, dz); if (D > reachOf(qb) * 0.96) return { p: 0, ready, T, at, power: 1, margin: -1, air, value: -9 };
  const hit = lerp(0.95, 0.30, clamp01((D - 9) / 36)), pc = hit * sigmoid((worst - 0.02) * 7), pick = 0.17 * sigmoid((-worst - 0.05) * 9);
  return { p: sigmoid((worst + 0.02) * 7), ready, T, at, power: kind === 'deep' ? 0.55 : 0.75, margin: worst, by, where: atK / 6, air, pc, value: pc * worth(air) - 42 * pick };
}

const _plan = { x: 0, z: 0, T: 0, speed: 0, loft: 0 };
/** Speed and arc for the distance: short ones firm, medium ones driven, deep ones with just enough air to drop in. */
function throwSpeed(qb, dist, kind, route) {
  if (route === 'slip') return 14.5;                                             // over the rush, soft
  const max = 22.5 + 4.8 * (qb.rt.throwPower ?? 80) / 100;                       // 50 to 61 mph
  return dist > 30 || kind === 'deep' ? clamp(17 + dist * 0.24, 19, max) : clamp(15.5 + dist * 0.42, 15, max * 0.98);
}
/** Where to throw so that ball and man get there together, `wait` seconds from now. power null = the passer's own choice. */
function aimFor(sim, qb, r, power, wait, out) {
  let D = hypot2(r.p.x - qb.p.x, r.p.z - qb.p.z); const kind = r.ai.kind || 'mid'; let T = 0;
  for (let i = 0; i < 3; i++) {
    out.speed = power === null ? throwSpeed(qb, D, kind, r.ai.routeName) : lerp(14.5, 22.5 + 4.8 * (qb.rt.throwPower ?? 80) / 100, power); out.loft = r.ai.routeName === 'slip' ? 0.1 : power === null && D > 26 ? 0.12 : 0;
    T = flightTime(D, out.speed, out.loft); predictMan(sim, r, T + wait, _at); out.x = _at.x; out.z = _at.z; D = hypot2(_at.x - qb.p.x, _at.z - qb.p.z);
  }
  out.x = clamp(out.x, -FIELD.HALF_W + 0.7, FIELD.HALF_W - 0.7); out.z = clamp(out.z, -FIELD.END_Z + 1.1, FIELD.END_Z - 1.1); out.T = T; return out;
}
const _at = {};
/** How far he can throw it in the air, metres: 52 to 66 yards. */
const reachOf = (qb) => (38 + 26 * (qb.rt.throwPower ?? 80) / 100) * YD;

export function beginThrow(sim, e, r, power = 0.75) {
  if (!r) return;
  startAct(e, 'throw', 0.85, { target: r.id });
  sim.play.throwing = { to: r.id, power, at: sim.play.t + 0.24 };
}

function releasing(sim, e) {
  const th = sim.play.throwing, r = sim.players[th.to];
  hold(e, yawTo(e, r.p.x, r.p.z)); eyes(e, r.p.x, 1.5, r.p.z);
  if (sim.play.t < th.at) return;
  const kind = r.ai.kind || 'mid', user = sim.settings.user === e.team, P = aimFor(sim, e, r, user ? th.power : null, 0, _plan), at = { x: P.x, z: P.z }, speed = P.speed, loft = P.loft;
  const D = hypot2(at.x - e.p.x, at.z - e.p.z);
  // accuracy: angle and distance error grow with depth, pressure and moving feet
  const acc = D < 11 ? e.rt.accShort : D < 21 ? e.rt.accMid : e.rt.accDeep;
  const sd = lerp(0.046, 0.015, clamp01(((acc ?? 75) - 40) / 60)) * (1 + 0.8 * (sim.play.pressure || 0)) * (1 + 0.09 * speedOf(e));
  const rng = sim.rng.phys, far0 = 1 + (D / 30) * (D / 30), side = rng.normal(0, sd) * D * lerp(1, far0, 0.35), long = rng.normal(0, sd * 1.15) * D * far0, ux = (at.x - e.p.x) / (D || 1), uz = (at.z - e.p.z) / (D || 1);
  const target = { x: at.x + uz * side + ux * long, z: at.z - ux * side + uz * long, y: (kind === 'deep' ? 1.9 : 1.55) + rng.normal(0, 0.10 + 0.012 * D) };
  target.y = clamp(target.y, 0.35, 3.0); const arm = reachOf(e), far = hypot2(target.x - e.p.x, target.z - e.p.z); if (far > arm) { target.x = e.p.x + (target.x - e.p.x) * arm / far; target.z = e.p.z + (target.z - e.p.z) * arm / far; } // nobody throws it further than he can
  const s = throwBall(sim, e, target, speed, { loft, to: r.id });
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
