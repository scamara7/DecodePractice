// The quarterback: drop, eyes, progression, pocket feel, and the throw.
import { clamp, clamp01, headingOf, hypot2, lerp, sigmoid, wrap } from '../../core/math.js';
import { YD, FIELD } from '../../core/units.js';
import { seek, hold, yawTo, eyes } from './common.js';
import { predictMan, untilBreak } from './routes.js';
import { topSpeed } from '../../sim/move.js';
import { startAct, speedOf } from '../../sim/player.js';
import { throwBall } from '../../sim/play-ball.js';
import { screenBrain, marks } from './screens.js';
import { flightTime } from '../../sim/ball.js';
import { optionPasser } from './options.js';

const _q = {};

const DROP = { three: 1.6, five: 3.0, seven: 4.6 };          // extra depth from the gun, metres
const UNDER = { three: 4.2, five: 6.6, seven: 8.6 };

export function qbBrain(sim, e, dt) {
  const play = sim.play, a = e.ai, off = play.off;
  if (!e.hasBall) return carryOut(sim, e);
  if (play.throwing) return releasing(sim, e);
  if (off.kind === 'run' && !a.runner) return off.option ? optionPasser(sim, e) : giveIt(sim, e, off);
  const user = sim.settings.user === e.team;
  const depth = (a.gun ? 5 * YD + DROP[off.drop] : UNDER[off.drop]);
  if (!a.set) { a.set = { x: play.ballX, z: play.losZ - play.dir * depth }; if (off.boot) { const w = sim.toWorld(off.boot[0] * (play.flip ? -1 : 1) * YD, off.boot[1] * YD, _q); a.set.x = clamp(w.x, -FIELD.HALF_W + 2.5, FIELD.HALF_W - 2.5); a.set.z = w.z; } }
  if (!a.look) a.look = schedule(sim, e);
  if (off.pa && play.faked === undefined && !(user && (a.steered || play.charge || a.throwTo !== undefined))) return showRun(sim, e, off);
  const start = play.faked ?? 0; // the clock in his head starts when he has turned round again
  const f = sim.players[play.focus];
  const face = f ? yawTo(e, f.p.x, f.p.z) : null;

  const press = pressure(sim, e);
  play.pressure = press.p; if (!user) press.p = a.felt = feel(e, press, dt);
  const roll = off.boot && hypot2(a.set.x - e.p.x, a.set.z - e.p.z) > 2.2, d = seek(e, a.set.x, a.set.z, roll ? 6.6 : 4.6, { stop: !roll, yaw: roll ? null : face }); // on a boot he runs to his spot and only then squares up
  if (press.p > 0.35 && press.from) { // slide away from the nearest free rusher, inside the pocket
    const dx = e.p.x - press.from.p.x, dz = e.p.z - press.from.p.z, m = hypot2(dx, dz) || 1;
    const side = Math.abs(dx) / m; // a man coming round the edge: climb and let him run past; one straight up the middle: get off his line
    e.cmd.x += (dx / m * 3.0 + (1 - side) * 1.6 * (dx < 0 ? -1 : 1)) * press.p; e.cmd.z += (dz / m * 1.0 + play.dir * (0.5 + 2.6 * side)) * press.p;
  }
  if (f) eyes(e, f.p.x, 1.5, f.p.z);

  if (user) { // the user reads and throws; the man only handles the footwork
    if (a.throwAway) { a.throwAway = false; return throwAway(sim, e); }
    if (a.throwTo !== undefined) { const to = a.throwTo; a.throwTo = undefined; return beginThrow(sim, e, sim.players[to], a.power, a.lead); }
    return;
  }
  if (off.screen === 'bubble' && play.t < 0.1 && marks(sim).left > 1) play.other = true; // one man too many out there: he works the other side
  if (off.screen && !play.other) return screenBrain(sim, e, press, { beginThrow, throwAway });
  const T = play.t - start * 0.75 - (a.gun ? QT.snap : 0), planted = d < 0.5 && T > 0.75 || T > (off.drop === 'three' ? 1.2 : off.drop === 'five' ? 1.75 : 2.3) - (a.gun ? 0.45 : 0), aware = (e.rt.awareness ?? 70) / 100, near = clamp01((press.p - 0.15) / 0.45);
  if (a.nextLook === undefined) a.nextLook = play.t + (start ? 0.25 : QT.first);
  if (planted && play.t > a.nextLook) {
    const L = a.look = a.look.filter((x) => sim.players[x.id].ai.legs), down = sim.game?.down ?? 1, cur = L.find((x) => x.id === play.focus); let r = cur && sim.players[play.focus], open = r ? openness(sim, e, r, a.off) : null;
    // two men who run deep are one read: he looks at the safety between them and throws to the one he leaves
    if (r && r.ai.kind === 'deep') for (const x of L) { const q = sim.players[x.id]; if (q === r || q.ai.kind !== 'deep' || x.t > play.t + 0.2) continue; const o = openness(sim, e, q, a.off); if (o.ready && (!open.ready || o.value > open.value + 0.8)) { open = o; r = q; } }
    // and the short one under the route he waits for: he sees it out of the corner of his eye, and when nobody has gone with it the ball is out
    if (r) { const g0 = headingOf(r.p.x - e.p.x, r.p.z - e.p.z); for (const x of L) { const q = sim.players[x.id]; if (q === r || q.ai.kind !== 'quick' || x.t > play.t + 0.1 || q.slot === 'RB' || Math.abs(wrap(headingOf(q.p.x - e.p.x, q.p.z - e.p.z) - g0)) > 0.75) continue; const o = openness(sim, e, q, a.off); if (o.ready && o.gap > QT.free && (!open.ready || o.value > open.value + 0.8)) { open = o; r = q; } } }
    if (open && !open.ready) cur.t = play.t + Math.max(0.05, untilBreak(sim, r, 0, _u).t - lead(e));   // he sees how far along he is
    // what else is still to come: when every route has shown what it is, waiting only makes the throw longer
    let rest = QT.rest; for (const x of L) if (x !== cur && x.t > play.t + 0.12 && x.t < play.t + QT.far) rest = Math.max(rest, 0.92 * worth(x.air, down, play.toGo));
    const want = lerp(Math.min(ask(T, off.drop === 'three'), rest), QT.a3, near);
    // a route he is meant to look at first and that has not come open yet: he does not throw the ball away under it
    let later = 0; if (cur) for (const x of L) if (x.o < cur.o && x.t > play.t + 0.1 && x.t < play.t + QT.far) later = Math.max(later, QT.hope * (0.8 + 0.3 * aware) * (0.85 - 0.018 * x.air) * worth(x.air, down, play.toGo));
    if (open && open.ready && open.value > Math.max(want, later * (1 - clamp01((T - 2.6) / 1.2)) * (1 - near))) return beginThrow(sim, e, r, open.power);
    // he stays with a route that is about to break; one that has broken and is covered is done, and so is one that is dead already
    const wait = open && !open.ready && cur.t - play.t < (near > 0.55 ? 0.15 : 0.7) && !(open.gap < -2.5 && play.focusT > 0.3);
    if (!wait) {
      if (cur) cur.seen = play.t; let next = null, best = 1e9;
      for (const x of L) { if (x === cur && L.length > 1) continue; const early = Math.max(0, x.t - 0.3 - play.t), c = early * 2.2 + (x.seen === undefined ? 0 : 1.2 - Math.min(1.1, (play.t - x.seen) * 0.9)) + x.o * 0.16; if (c < best) { best = c; next = x; } }
      if (next) { play.focus = next.id; play.focusT = 0; a.off = sim.rng.ai.normal(0, lerp(QT.miss0, QT.miss1, aware)); } a.nextLook = play.t + lerp(QT.look0, QT.look1, aware) * (press.p > 0.35 ? 0.6 : 1);
    } else a.nextLook = play.t + 0.08;
  }
  // nothing there after a while and grass in front of him: he goes. Quick men sooner than slow ones
  const legsOf = clamp01(((e.rt.speed ?? 60) - 50) / 45);
  if (planted && T > 2.5 && play.t > (a.nextRun ?? 0)) { a.nextRun = play.t + 0.3; const L = lane(sim, e); if (L > 0 && sim.rng.ai.chance((0.03 + 0.20 * legsOf) * QT.run * clamp01(L / 6) * (press.p > 0.3 ? 1.6 : 1))) { a.runner = true; return; } }
  // somebody is on him. He has no time to look at all of them: the man he is on, the next one, and the back he knows is there.
  // Get it to one of those, or get it away, or run. Sometimes he is too late for all three
  if (press.p > 0.52 && T > 1.0 || T > QT.late) {
    if (a.hurry === undefined) a.hurry = play.t + Math.max(0, lerp(QT.hu0, QT.hu1, aware) + sim.rng.ai.normal(0, 0.07));
    if (play.t > a.hurry) {
      a.hurry = play.t + 0.26; let to = null, v = QT.dump, power = 0.75; const next = a.look.filter((x) => x.id !== play.focus && x.t < play.t + 0.2).sort((x, y) => (x.seen ?? 0) - (y.seen ?? 0))[0], back = sim.slot('RB');
      for (const id of [play.focus, next?.id, back?.ai.legs && sim.rng.ai.chance(0.35 + 0.5 * aware) ? back.id : undefined]) { const r = id === undefined ? null : sim.players[id]; if (!r || !r.ai.legs) continue; const o = openness(sim, e, r); if ((o.ready || o.gap > 2.5) && o.value > v) { v = o.value; to = r; power = o.power; } }
      if (to) return beginThrow(sim, e, to, power);
      if (sim.rng.ai.chance(0.08 + 0.34 * legsOf)) { a.runner = true; return; } if (sim.rng.ai.chance(QT.away * (0.5 + 0.7 * aware))) return throwAway(sim, e);
    }
  } else if (press.p < 0.35) a.hurry = undefined;
}

/** The ball is gone. After a hand-off he plays on as if he still had it: away from the run and a little deeper, then he trots after the play. After a throw he watches it. */
function carryOut(sim, e) {
  const play = sim.play, a = e.ai, c = sim.carrier(), dir = play.dir; if (!c || c.team !== e.team || !c.ai.runner || play.off.kind !== 'run') return hold(e);
  if (a.away === undefined) { a.away = Math.sign(e.p.x - c.p.x) || 1; if (Math.abs(play.holeU) > 2) a.away = -Math.sign(play.holeU) * (sim.toWorld(1, 0, _q).x > play.ballX ? 1 : -1); a.gone = play.t; }
  const t = play.t - a.gone; if (t < 1.05) return void seek(e, e.p.x + a.away * 4, e.p.z - dir * (t < 0.6 ? 1.1 : -0.4), 5.4);
  eyes(e, c.p.x, 1.2, c.p.z); seek(e, e.p.x + (c.p.x - e.p.x) * 0.3, c.p.z - dir * 7, 2.6, { stop: true, yaw: yawTo(e, c.p.x, c.p.z) });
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

const QT = { rest: 7.2, hope: 0.8, far: 1.3, deep: 0.75, short: 0.6, pick: 40, early: 1.7, a0: 8.6, a1: 8, a2: 4.6, a3: 1.6, sh: 0.1, first: 0.6, snap: 0.15, hu0: 0.3, hu1: 0.1, q0: 5.8, q1: 5.2, q2: 4.4, late: 3.7, miss0: 2.2, miss1: 0.4, sd0: 0.046, sd1: 0.015, ld0: 0.14, ld1: 0.035, dump: 3, away: 0.7, run: 0.5, look0: 0.66, look1: 0.46, hurt: 2.2, fe0: 6, fe1: 13, blind: 0.65, grass: 0.6, free: 4 };
/**
 * What a completion that deep is worth to him, before he thinks about whether it can be completed: the yards he can expect
 * from it, those after the catch included. The ones past the tenth count less. On third down he knows where the sticks are.
 */
function worth(air, down, toGo) {
  const y = air < 2 ? 6.2 + 0.2 * air : air < 7 ? 6.6 + 0.6 * (air - 2) : 9.6 + 1.02 * (air - 7), w = y < 10 ? y : 10 + QT.deep * (y - 10);
  return down < 3 ? w : w * lerp(QT.short, 1.15, sigmoid((air + 2.5 - toGo) / 1.3));
}
/** What he settles for as the clock in his head runs: first the play that was called, then a completion, in the end anything that is not a sack. */
const ask = (T, quick) => (quick ? T < 1.9 ? lerp(QT.q0, QT.q1, clamp01((T - 1.1) / 0.8)) : lerp(QT.q1, QT.q2, clamp01((T - 1.9) / 0.8)) : T < 2.6 + QT.sh ? lerp(QT.a0, QT.a1, clamp01((T - 1.8 - QT.sh) / 0.8)) : lerp(QT.a1, QT.a2, clamp01((T - 2.6 - QT.sh) / 0.8)));
/** How long before the break his arm can start: the better he reads, the earlier he trusts it. */
const lead = (qb) => 0.24 + lerp(0.08, 0.34, clamp01(((qb.rt.awareness ?? 70) - 55) / 45));

/** When every route comes open, in the order he will want to see them. He has run them all a thousand times with these receivers. */
function schedule(sim, qb) {
  return sim.play.reads.map((id, o) => {
    const r = sim.players[id]; if (!r.ai.legs) return { id, o, t: 9, air: 0 }; const u = untilBreak(sim, r, 1.0, _u), t = sim.play.t + (r.ai.wait || 0) + (sim.play.off.pa ? 1 : 0) * (r.ai.wait ? 1 : 0) + Math.max(0, u.t - lead(qb));
    return { id, o, t: r.ai.kind === 'deep' ? Math.max(QT.early, t) : t, air: (u.z - sim.play.losZ) * sim.play.dir / YD };
  });
}
const _u = {};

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

/** What of it he knows. He sees the man who comes at him from the side he is looking to; the one at his back he hears a good deal later, and too late now and then. */
function feel(e, { p, from }, dt) {
  const was = e.ai.felt || 0; if (!from) return Math.max(0, was - dt * 4); const dx = from.p.x - e.p.x, dz = from.p.z - e.p.z, back = 0.5 - 0.5 * (Math.sin(e.yaw) * dx + Math.cos(e.yaw) * dz) / (hypot2(dx, dz) || 1);
  return lerp(was, p, 1 - Math.exp(-dt * lerp(QT.fe0, QT.fe1, (e.rt.awareness ?? 70) / 100) * (1 - QT.blind * back)));
}

/** How far he gets in t seconds from a start of v0 toward it. */
function ground(e, t, v0) { if (t <= 0) return 0; const vm = topSpeed(e), tau = e.ph.tau; return vm * t - (vm - v0) * tau * (1 - Math.exp(-t / tau)); }

/**
 * Can this throw be made now? Plays the pass in his head: where the receiver will be, the ball's way there, and how far
 * from it every defender still is when it comes. gap = yards the nearest one is short of the catch (below zero: he is there
 * first), way = the same for anybody who could step into the ball's path. wrong = yards he misjudges it by, wait = seconds
 * until the ball leaves his hand.
 */
export function openness(sim, qb, r, wrong = 0, wait = 0.26) {
  const route = r.ai.route, legs = r.ai.legs, kind = r.ai.kind || 'mid';
  const P = _plan; aimFor(sim, qb, r, null, wait, P); const T = P.T + wait, at = { x: P.x, z: P.z };
  // he has to be coming out of his break: the best throw it just before, the rest wait to see it
  const legNow = route ? route.leg : 0, brk = legs ? Math.min(r.ai.open ?? 0, legs.length - 1) : 0; let ready = !!r.ai.loose || legNow > brk;
  if (!ready && legs) { const g = predictMan(sim, r, lead(qb), {}), L = legs[brk]; ready = hypot2(g.x - L.x, g.z - L.z) < 1.2 || kind === 'deep' && sim.play.t > QT.early; }
  const up = 0.5 * 9.81 * P.T * P.T, dx = at.x - qb.p.x, dz = at.z - qb.p.z; let gap = 6, way = 3, by = -1;
  for (const d of sim.defense()) {
    if (d.state !== 'up' || d.engaged) continue; const see = 0.22 + (d.assign && d.assign.do === 'man' ? 0.15 : 0), x0 = d.p.x + d.v.x * see, z0 = d.p.z + d.v.z * see;
    for (let k = 2; k <= 6; k++) {
      const q = k / 6; if (k < 6 && 1.95 - 0.4 * q + up * q * (1 - q) > 2.75) continue; // over his head there
      const ex = qb.p.x + dx * q - x0, ez = qb.p.z + dz * q - z0, D = hypot2(ex, ez), g = (D - ground(d, wait + P.T * q - see, (d.v.x * ex + d.v.z * ez) / (D || 1))) / YD;
      if (k === 6) { if (g < gap) { gap = g; by = d.id; } } else if (g < way) way = g;
    }
  }
  const air = (at.z - sim.play.losZ) * sim.play.dir / YD, D = hypot2(dx, dz) / YD; if (D * YD > reachOf(qb) * 0.96) return { p: 0, ready, T, at, power: 1, gap: -9, air, pc: 0, value: -9 };
  gap = clamp(gap + wrong, -3, 6); way = clamp(way + wrong * 0.5, -2, 3); const pc = sigmoid(1.55 + 0.16 * gap + 0.19 * way - 0.071 * D - 0.8 * (qb.ai.felt ?? sim.play.pressure ?? 0)), pick = sigmoid(-3.6 - 0.25 * gap + 0.022 * D);
  return { p: sigmoid(gap), ready, T, at, power: kind === 'deep' ? 0.55 : 0.75, gap, way, by, air, pc, D, value: pc * (worth(air, sim.game?.down ?? 1, sim.play.toGo ?? 10) + QT.grass * Math.max(0, gap - 3) * clamp01((13 - air) / 6)) - QT.pick * pick }; // a short one with nobody near him is more than a short one: he will run with it
}

const _plan = { x: 0, z: 0, vx: 0, vz: 0, T: 0, speed: 0, loft: 0 };
/** Speed and arc for the distance: short ones firm, medium ones driven, deep ones with just enough air to drop in. */
function throwSpeed(qb, dist, kind, route) {
  if (route === 'slip') return 14.5;                                             // over the rush, soft
  const max = 22.5 + 4.8 * (qb.rt.throwPower ?? 80) / 100;                       // 50 to 61 mph
  return dist > 30 || kind === 'deep' ? clamp(17 + dist * 0.24, 19, max) : clamp(15.5 + dist * 0.42, 15, max * 0.98);
}
/** Where to throw so that ball and man get there together, `wait` seconds from now. power null = the passer's own choice, 0..1 = from his softest to his hardest, 1..2 = from his own choice to his hardest. */
function aimFor(sim, qb, r, power, wait, out) {
  let D = hypot2(r.p.x - qb.p.x, r.p.z - qb.p.z); const kind = r.ai.kind || 'mid', max = 22.5 + 4.8 * (qb.rt.throwPower ?? 80) / 100; let T = 0;
  for (let i = 0; i < 3; i++) {
    out.speed = power !== null && power <= 1 ? lerp(14.5, max, power) : lerp(throwSpeed(qb, D, kind, r.ai.routeName), max, power === null ? 0 : power - 1); out.loft = r.ai.routeName === 'slip' ? 0.1 : power === null && D > 26 ? 0.12 : 0;
    T = flightTime(D, out.speed, out.loft); predictMan(sim, r, T + wait, _at); out.x = _at.x; out.z = _at.z; out.vx = _at.vx; out.vz = _at.vz; D = hypot2(_at.x - qb.p.x, _at.z - qb.p.z);
  }
  out.x = clamp(out.x, -FIELD.HALF_W + 0.7, FIELD.HALF_W - 0.7); out.z = clamp(out.z, -FIELD.END_Z + 1.1, FIELD.END_Z - 1.1); out.T = T; return out;
}
const _at = {};
/** How far he can throw it in the air, metres: 52 to 66 yards. */
const reachOf = (qb) => (38 + 26 * (qb.rt.throwPower ?? 80) / 100) * YD;

export function beginThrow(sim, e, r, power = 0.75, lead = null) {
  if (!r) return; const up = e.act?.name === 'throw' && e.act.wait ? e.act.t : 0; // his arm is back already (src/sim/user.js): the ball is that much sooner on its way
  if (up) { e.act.wait = false; e.act.target = r.id; } else startAct(e, 'throw', 0.85, { target: r.id });
  sim.play.throwing = { to: r.id, power, lead, at: sim.play.t + Math.max(0.07, 0.24 - up) };
}
/** Where the user's throw will come down: where his man will be, and from there as far as he leads him: one yard on a short one, up to three on a long one. */
export function placeOf(sim, e, r, power, lead, out = {}) {
  aimFor(sim, e, r, power, 0, _plan); out.x = _plan.x; out.z = _plan.z; out.up = 0; if (!lead) return out;
  const dx = _plan.x - e.p.x, dz = _plan.z - e.p.z, D = hypot2(dx, dz) || 1, k = lerp(2.2, 1.2, Math.min(1, power || 0)) * clamp(D / 22, 0.4, 1.15); out.up = (lead.x * dx + lead.z * dz) / D;
  out.x = clamp(out.x + lead.x * k, -FIELD.HALF_W + 0.7, FIELD.HALF_W - 0.7); out.z = clamp(out.z + lead.z * k, -FIELD.END_Z + 1.1, FIELD.END_Z - 1.1); return out;
}

/** What a man in his face does to the throw. A beginner's passer keeps his nerve a little better. */
const NERVES = { rookie: 0.8, pro: 1.5 };
function releasing(sim, e) {
  const th = sim.play.throwing, r = sim.players[th.to];
  hold(e, yawTo(e, r.p.x, r.p.z)); eyes(e, r.p.x, 1.5, r.p.z);
  if (sim.play.t < th.at) return;
  const kind = r.ai.kind || 'mid', user = sim.settings.user === e.team, own = user ? placeOf(sim, e, r, th.power, th.lead) : null, P = user ? _plan : aimFor(sim, e, r, null, 0, _plan), at = own || { x: P.x, z: P.z }, speed = P.speed, loft = P.loft;
  const D = hypot2(at.x - e.p.x, at.z - e.p.z);
  // accuracy: angle and distance error grow with depth, pressure and moving feet, and a man on the run has to be led: the
  // faster he goes and the longer the ball is in the air, the more a small misjudgement of his speed costs
  const acc = clamp01(((D < 11 ? e.rt.accShort : D < 21 ? e.rt.accMid : e.rt.accDeep) ?? 75) / 60 - 40 / 60), hurried = (1 + (user ? NERVES[sim.settings.difficulty] ?? QT.hurt : QT.hurt) * (sim.play.pressure || 0)) * (1 + 0.09 * speedOf(e)), sd = lerp(QT.sd0, QT.sd1, acc) * hurried;
  const rng = sim.rng.phys, far0 = 1 + (D / 36) * (D / 36), side = rng.normal(0, sd) * D * lerp(1, far0, 0.35), long = rng.normal(0, sd * 1.15) * D * far0, ux = (at.x - e.p.x) / (D || 1), uz = (at.z - e.p.z) / (D || 1), led = rng.normal(0, lerp(QT.ld0, QT.ld1, acc) * hurried) * P.T;
  const target = { x: at.x + uz * side + ux * long + P.vx * led, z: at.z - ux * side + uz * long + P.vz * led, y: (kind === 'deep' ? 1.9 : 1.55) + (own ? 0.35 * own.up : 0) + rng.normal(0, 0.10 + 0.012 * D) };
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
