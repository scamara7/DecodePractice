// Locomotion: a man can only do what his legs and the turf allow.
//
// Brains and the user ask for a velocity (player.cmd). This turns the request into acceleration, and acceleration has to
// be earned from the ground:
//   - drive is strong from a standstill and fades to nothing at top speed (the sprinter's force-velocity line)
//   - braking and side force share one friction ellipse, so nobody stops and cuts at full strength at once
//   - side force comes from the foot that is down: the outside foot pushes hard, the inside foot only half as well,
//     so a real cut waits for a plant, and one plant at a jog is worth much more than one at a sprint, where the
//     body flies over the foot in a tenth of a second
//   - acceleration is body lean, and lean takes time to change: a man leaning one way cannot instantly go the other
// so separation on a route, over-pursuit, cutback lanes, jukes and arm tackles come out of the motion itself.
//
// What it leaves on the man for others to read:
//   e.a        { x, z } m/s2, the acceleration he is really making (already smooth: it is his lean)
//   e.lean     { x, z } how far his head is ahead of his feet per metre of height, world axes
//   e.plant    null, or { side: 'L'|'R', t, dur, strength } while a foot is dug in to cut or stop; side = the foot down
//   e.gait     { foot: 1 left | -1 right is down, phase 0..1 of this step, rate steps/s, steps }  for foot sync and sound
//   e.balance  0..1, how well his feet are under him. Shoves and hits take it away, steps bring it back
//   e.padLevel 0..1, 0 = standing tall, 1 = as low as he can run
import { clamp, clamp01, headingOf, wrap } from '../core/math.js';
import { G } from '../core/units.js';
import { shapeMove, landed } from './moves.js';

/** The numbers that turn a man's ratings (player.ph) into motion. Checked by tools/runner/combine.mjs. */
export const LEGS = {
  pads: 0.98,          // helmet and pads cost a little of the top speed he showed at the combine
  ball: 0.97,          // so does an arm that cannot swing
  tuck: 0.2,           // and looking the ball in and putting it away costs a lot of it for a moment (e.tuck, seconds)
  start: 9.4,          // m/s2, the most anyone gets out of his first steps
  jog: 0.86,           // share of top speed he uses when he is not asked to sprint
  side: 1.10,          // hardest sustained turn at a jog, as a share of ph.alat
  sideFade: 0.30,      // share of it lost at top speed
  outside: 1.30,       // outside foot down ...
  inside: 0.70,        // ... inside foot down
  curve: 0.30,         // top speed lost by a man leaning as hard as he can through a bend
  brake: 1.12,         // hardest stop, as a share of ph.brake
  lean: 10,            // 1/s: side force he can add per second is lean * ph.alat, less for heavy men
  through: 1.15,       // metres the body can pass over a planted foot
};
/**
 * The man a person steers may be a little better than his numbers ("Handling: Quick", src/sim/user.js): what he is told takes a
 * tenth of a second to reach the thumb and back, and a thumb cannot feel the turf. His top speed stays his own.
 * [always, on top of it in the first moment after a new order]: the one is for bends, the other is the dig of a real cut.
 */
const QUICK = {
  start: [0.06, 0.45],  // first steps
  side: [0.3, 2.9],   // grip in a cut
  brake: [0.4, 2.4],  // grip in a stop
  lean: [1.3, 6.0],     // how fast he throws his weight over
  foot: [0.4, 0.6],     // the inside foot carries him nearly as well as the other: he need not wait for his plant
  turn: [0.5, 0.7],     // his hips
};
const TOLL = 0.55;               // of the extra grip in a cut: the body goes where the thumb says at once, and pays for it with speed
const PLAIN = { start: 1, side: 1, brake: 1, lean: 1, foot: 0, turn: 1 }, HIS = { ...PLAIN };
function gifts(e) { const n = e.mv && e.mv.quick && e.mv.stage === 1 ? 1 : e.nimble; if (!(n > 0)) return PLAIN; for (const k in QUICK) HIS[k] = PLAIN[k] + QUICK[k][0] + (n - 1) * QUICK[k][1]; return HIS; }

// Fraction of top speed available when moving at an angle to where the hips face, from its cosine. Forward 1, shuffle a half, backpedal under two thirds.
function gaitCos(c) {
  if (c > 0.82) return 1;                                     // up to 35 degrees off: running with a twist
  if (c > 0) return 0.50 + 0.50 * (c / 0.82);                 // the hips are opening
  if (c > -0.7) return 0.50 + 0.10 * (-c / 0.7);              // shuffle, then the weave of a backpedal
  return 0.60 + 0.04 * ((-c - 0.7) / 0.3);                    // straight back
}

export function topSpeed(e) {
  const tired = 0.86 + 0.14 * clamp01(e.stamina * 1.6);
  return e.ph.vmax * LEGS.pads * tired * (e.hasBall ? LEGS.ball : 1);
}

function makeGait() {
  return {
    foot: 1, phase: 0, rate: 0, steps: 0, side: 0, bend: 0,
    x: NaN, z: 0, vx: 0, vz: 0, ai: undefined,             // where the last step left him, to notice that something else moved him
    plant: { side: 'L', t: 0, dur: 0.2, strength: 0 },
  };
}

/** Forget every step taken so far: a new play, a man getting up, a shadow used for a prediction. */
export function resetMotion(e) {
  const g = e.gait || (e.gait = makeGait());
  g.foot = (e.id | 0) % 2 ? 1 : -1; g.phase = 0; g.rate = 0; g.side = g.bend = 0;
  g.vx = e.v.x; g.vz = e.v.z; g.ai = e.ai;
  e.a.x = e.a.z = 0; e.yawRate = 0;
  if (!e.lean) e.lean = { x: 0, z: 0 };
  e.lean.x = e.lean.z = 0;
  e.plant = null; e.balance = 1; e.padLevel = 0.3; e.cmd.low = 0;
  e.mv = null; e.guard = null; e.spinT = null; e.tuck = 0;
  return g;
}

/** Give a shadow the exact stride and lean of a real man, so that a prediction starts where he is. */
export function copyMotion(to, from) {
  const g = to.gait || resetMotion(to), f = from.gait || resetMotion(from);
  to.p.x = from.p.x; to.p.y = from.p.y; to.p.z = from.p.z; to.v.x = from.v.x; to.v.y = from.v.y; to.v.z = from.v.z;
  to.a.x = from.a.x; to.a.z = from.a.z; to.yaw = from.yaw; to.yawRate = from.yawRate;
  to.ph = from.ph; to.rt = from.rt; to.stamina = from.stamina; to.hasBall = from.hasBall; to.balance = from.balance; to.padLevel = from.padLevel;
  g.foot = f.foot; g.phase = f.phase; g.rate = f.rate; g.side = f.side; g.bend = f.bend; g.x = from.p.x; g.z = from.p.z; g.vx = from.v.x; g.vz = from.v.z; g.ai = to.ai;
  to.plant = null; to.mv = null;
  return to;
}

/** What an active move (moves.js) may bend for a moment. One scratch object: this runs 22 times a tick. */
const M = { x: 0, z: 0, yaw: null, turn: 0, top: 1, side: 1, brake: 1, drive: 1, lean: 1, foot: 0, low: 0 };

export function stepMove(e, dt, env) {
  const ph = e.ph, v = e.v, p = e.p, cmd = e.cmd, a = e.a;
  let g = e.gait;
  if (!g || g.ai !== e.ai) g = resetMotion(e);
  else {
    const jx = p.x - g.x, jz = p.z - g.z;
    if (!(jx * jx + jz * jz < 0.2)) g = resetMotion(e);        // someone else carried him here (also the first use: NaN)
    else {
      // shoved since his last step: his feet are no longer under him
      const hx = v.x - g.vx, hz = v.z - g.vz, hit = hx * hx + hz * hz;
      if (hit > 0.16) e.balance = Math.max(0.1, e.balance - 0.13 * Math.sqrt(hit));
    }
  }

  if (e.state === 'down' || e.state === 'falling' || e.state === 'getup') { slide(e, g, dt, env); return; }
  if (p.y > 0 || v.y > 0) { fly(e, g, dt); return; }

  const mu = env ? env.traction : 1, bal = e.balance;
  M.x = cmd.x; M.z = cmd.z; M.yaw = cmd.yaw; M.turn = 0; M.top = 1; M.side = 1; M.brake = 1; M.drive = 1; M.lean = 1; M.foot = 0; M.low = cmd.low || 0;
  // arms around him: he cannot sprint any more, only drive (the drive itself is in tackle.js)
  if (e.gripped > 0.1) { const k = clamp01(1 - 0.85 * e.gripped); M.drive *= k; M.side *= 0.35 + 0.65 * k; }
  if (e.mv) {
    shapeMove(e, dt, M);
    if (p.y > 0 || v.y > 0) { fly(e, g, dt); return; }         // the move left the ground
  }

  if (e.tuck > 0) { e.tuck -= dt; const k = LEGS.tuck * Math.min(1, e.tuck * 5); M.top *= 1 - k; M.drive *= 1 - 2.5 * k; M.side *= 1 - k; }

  const speed = Math.sqrt(v.x * v.x + v.z * v.z), want = Math.sqrt(M.x * M.x + M.z * M.z);
  const fx = Math.sin(e.yaw), fz = Math.cos(e.yaw);

  // How fast may he go in the direction he asked for, given where his hips face and how low he is?
  const top = topSpeed(e) * M.top * (1 - 0.10 * e.padLevel * e.padLevel);
  const cap = top * (LEGS.jog + (1 - LEGS.jog) * clamp01(cmd.sprint)) * (want > 0.05 ? gaitCos((M.x * fx + M.z * fz) / want) : 1);
  const k = want > cap ? cap / want : 1;
  const dx = M.x * k - v.x, dz = M.z * k - v.z, need = Math.sqrt(dx * dx + dz * dz);

  // Never lean harder than can be taken off again by the time the change is made.
  const Q = gifts(e), lean = LEGS.lean * Q.lean * M.lean * ph.alat * (ph.mass > 95 ? Math.pow(95 / ph.mass, 0.35) : 1) * (0.55 + 0.45 * bal);
  const w = need > 1e-5 ? Math.min(need / dt, Math.sqrt(1.6 * lean * need)) / need : 0;
  let ax = dx * w, az = dz * w;

  const fast = Math.min(1, speed / ph.vmax), firm = mu * (0.45 + 0.55 * bal);
  const side = LEGS.side * Q.side * ph.alat * (1 - LEGS.sideFade * fast) * M.side * firm;
  const brake = LEGS.brake * Q.brake * ph.brake * M.brake * firm, start = LEGS.start * Q.start, inside = LEGS.inside + (LEGS.outside - LEGS.inside) * Q.foot;
  let load = 0, cut = 0;                                        // how hard he works the ground, and to which side (+1 right)
  if (speed > 0.6) {
    const ux = v.x / speed, uz = v.z / speed;
    let al = ax * ux + az * uz, an = az * ux - ax * uz;         // along his path, and to its right
    cut = an > 0 ? 1 : -1;
    const slow = speed < 1.6 ? (1.6 - speed) : 0;               // at a walk both feet are there to push with
    const lat = side * (slow + (1 - slow) * (g.foot === cut ? LEGS.outside : inside));
    const bend = Math.min(1, Math.abs(an) / side);
    const fwd = Math.max(0, Math.min(start, (cap * (1 - LEGS.curve * bend * bend) - speed) * Q.start / ph.tau)) * M.drive * firm * (0.75 + 0.25 * clamp01(e.stamina * 1.5));
    if (al > fwd) al = fwd;
    const lim = al < 0 ? brake : Math.max(fwd, 0.35 * side), q = (al * al) / (lim * lim) + (an * an) / (lat * lat);
    load = Math.sqrt((al * al) / (lim * lim) + (an * an) / (side * side * 1.2));
    if (q > 1) { const s = 1 / Math.sqrt(q); al *= s; an *= s; }
    if (Q !== PLAIN && !e.mv) { const more = Math.abs(an) - lat / Q.side; if (more > 0 && al > -brake) al = Math.max(-brake, al - TOLL * more); } // what his legs would not have given him costs speed
    if (Math.abs(an) < 0.55 * side) cut = 0;
    ax = al * ux - an * uz; az = al * uz + an * ux;
  } else {
    const lim = Math.min(start, cap * Q.start / ph.tau) * M.drive * firm, m = Math.sqrt(ax * ax + az * az);
    if (m > lim) { ax *= lim / m; az *= lim / m; }
  }

  // The lean follows the wish at the rate his body allows.
  {
    const jx = ax - a.x, jz = az - a.z, jm = Math.sqrt(jx * jx + jz * jz), most = lean * dt;
    if (jm > most) { a.x += jx * most / jm; a.z += jz * most / jm; } else { a.x = ax; a.z = az; }
  }
  v.x += a.x * dt; v.z += a.z * dt;
  if (want < 0.01 && v.x * v.x + v.z * v.z < 0.01) { v.x = v.z = 0; a.x = a.z = 0; }
  p.x += v.x * dt; p.z += v.z * dt;

  stride(e, g, dt, speed, load, M.foot || cut, a.x * v.x + a.z * v.z < -0.3 * brake * speed);
  turn(e, dt, ph, speed, want, Q.turn);

  e.lean.x = a.x / G; e.lean.z = a.z / G;
  // pads: a man gets low to start, stop and fight, and stands up when he runs free
  const low = Math.max(M.low, 0.18 + 0.32 * Math.min(1, load) * (1 - 0.5 * fast));
  e.padLevel += clamp(low - e.padLevel, -3.2 * dt, 5.5 * dt);
  if (bal < 1) e.balance = Math.min(1, bal + (0.9 + 0.09 * ph.alat) * dt);

  // stamina: sprinting burns, jogging holds, standing recovers
  const burn = fast > 0.82 ? 0.030 : fast > 0.55 ? 0.008 : -0.012;
  e.stamina = clamp01(e.stamina - burn * dt * (1.5 - ((e.rt && e.rt.stamina) || 80) / 100));
  g.x = p.x; g.z = p.z; g.vx = v.x; g.vz = v.z;
}

/**
 * Which foot is down. A man who needs the other one to make his cut chops his step to get to it; in a long bend he finds his rhythm
 * again and only stays on the outside foot a little longer. Straight ahead nobody plants, however hard he runs. brakes: he slows down.
 */
function stride(e, g, dt, speed, load, cut, brakes) {
  const pl = e.plant, busy = load > 0.6; g.bend = cut && cut === g.side ? g.bend + dt : 0; g.side = cut; const long = clamp01((g.bend - 0.2) * 4);
  let rate = speed < 0.3 && !busy ? 0 : 2.2 + 0.24 * speed;
  if (busy) rate = Math.max(rate, 3.4 + 0.06 * e.ph.alat);
  if (cut && g.foot !== cut) rate *= 1.25 + 0.07 * e.ph.alat * (1 - long);
  if (pl) { rate = 1 / pl.dur; pl.t += dt; pl.strength = Math.max(pl.strength, Math.min(1, load)); }
  g.rate = rate; g.phase += rate * dt;
  if (g.phase < 1) return;
  g.phase = 0; g.foot = -g.foot; g.steps++;
  e.plant = null;
  // this step is a plant if he is loading it: the outside foot in a cut, either foot when he slams on the brakes
  if (load > 0.72 && (cut ? g.foot === cut : brakes)) {
    const q = g.plant;
    q.side = g.foot > 0 ? 'L' : 'R'; q.t = 0; q.strength = Math.min(1, load);
    q.dur = clamp(LEGS.through / Math.max(1, speed) * (1 + 0.5 * long), 0.11, 0.26);
    e.plant = q;
  }
}

/** Hips. Left alone they turn to where he is about to be going, which is ahead of where he is going now. */
function turn(e, dt, ph, speed, want, quick) {
  const v = e.v, a = e.a;
  let rate;
  if (M.turn) rate = M.turn;                                    // a spin turns him whatever his path does
  else {
    let target = e.yaw;
    if (M.yaw !== null && M.yaw !== undefined) target = M.yaw;
    else {
      const x = v.x + a.x * 0.2, z = v.z + a.z * 0.2;
      if (want < 0.3 && x * v.x + z * v.z < 0) target = e.yaw;    // a man who stops does not turn round for the last half step
      else if (x * x + z * z > 0.5) target = headingOf(x, z);
      else if (want > 0.3) target = headingOf(M.x, M.z);
    }
    const most = ph.turn * quick * (1 - 0.45 * Math.min(1, speed / ph.vmax));
    rate = clamp(wrap(target - e.yaw) * 11 * quick, -most, most);
  }
  const most = 95 * quick * dt;                                 // a body has rotational inertia too
  e.yawRate += clamp(rate - e.yawRate, -most, most);
  e.yaw = wrap(e.yaw + e.yawRate * dt);
}

/** Airborne: ballistic, no steering. */
function fly(e, g, dt) {
  const p = e.p, v = e.v;
  v.y -= G * dt;
  p.x += v.x * dt; p.y += v.y * dt; p.z += v.z * dt;
  e.a.x = e.a.z = 0; e.plant = null;
  e.lean.x *= 0.9; e.lean.z *= 0.9;
  e.yaw = wrap(e.yaw + e.yawRate * dt);
  if (p.y <= 0) {
    p.y = 0; v.y = 0; g.phase = 0; g.foot = -g.foot; g.steps++;
    e.balance = Math.max(0.2, e.balance - 0.22);                // the first step after a landing is not his best
    if (e.state === 'air') { e.state = 'up'; e.stateT = 0; }
    if (e.mv) landed(e); if (e.flat) { e.flat = false; e.belly = true; }
  }
  g.x = p.x; g.z = p.z; g.vx = v.x; g.vz = v.z;
}

/** On the ground, not on his feet: jersey on turf. */
function slide(e, g, dt, env) {
  const v = e.v, s = Math.sqrt(v.x * v.x + v.z * v.z), drop = 6.2 * (env ? env.traction : 1) * dt, k = s > drop ? (s - drop) / s : 0;
  if (e.p.y > 0 || v.y > 0) { v.y -= G * dt; e.p.y = Math.max(0, e.p.y + v.y * dt); if (e.p.y === 0) v.y = 0; }
  v.x *= k; v.z *= k; e.p.x += v.x * dt; e.p.z += v.z * dt;
  e.a.x = e.a.z = 0; e.plant = null; e.mv = null; e.guard = null; e.spinT = null; e.yawRate = 0;
  e.lean.x *= 0.9; e.lean.z *= 0.9;
  g.x = e.p.x; g.z = e.p.z; g.vx = v.x; g.vz = v.z;
}

/** Closed-form time to cover a distance from the current speed, used by pursuit and routes. */
export function timeToCover(e, dist, startSpeed = 0) {
  const vm = topSpeed(e), tau = e.ph.tau;
  // v(t) = vm - (vm - v0) e^(-t/tau); x(t) = vm t - (vm - v0) tau (1 - e^(-t/tau)); a few Newton steps are plenty
  let t = dist / Math.max(2, (vm + startSpeed) * 0.5);
  for (let i = 0; i < 4; i++) {
    const ex = Math.exp(-t / tau), x = vm * t - (vm - startSpeed) * tau * (1 - ex), vNow = vm - (vm - startSpeed) * ex;
    t -= (x - dist) / Math.max(1, vNow);
    if (t < 0) t = 0;
  }
  return t + 0.07 * Math.max(0, 1 - startSpeed / vm);           // the first lean out of a stance
}

/**
 * Time for a man to get to a point from the way he is moving now: he has to kill what carries him the wrong way first.
 * Good to about a tenth of a second against stepMove, and cheap enough to call for every defender.
 */
export function timeToReach(e, x, z, slack = 0) {
  const dx = x - e.p.x, dz = z - e.p.z, D = Math.sqrt(dx * dx + dz * dz), d = Math.max(0, D - slack);
  if (d < 0.05) return 0;
  const al = (e.v.x * dx + e.v.z * dz) / D, an = Math.abs(e.v.x * dz - e.v.z * dx) / D;
  const side = an / (LEGS.side * e.ph.alat);                   // seconds spent turning his momentum
  if (al >= 0) return timeToCover(e, d + 0.35 * an * side, al * Math.max(0.35, 1 - 0.5 * side)) + 0.35 * side;
  const stop = -al / (LEGS.brake * e.ph.brake);
  return stop + 0.06 + timeToCover(e, d - al * stop * 0.5 + 0.35 * an * side, 0);
}
