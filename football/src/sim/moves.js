// What a ball carrier can do with his body. Every move is a short plan for his feet, pads and arms that the legs in
// move.js then have to carry out with the grip they have: a juke is one hard prepared plant, a spin is a turn that
// costs speed and sight, a truck is low pads and a straight line. Nothing here makes anybody miss. A man misses because
// he had committed his own weight and has to obey the same legs.
//
// What others read while a move runs:
//   e.mv       null, or { name, t, dur, side: +1 left | -1 right, ... }
//   e.act      the same thing under the animator's names (jukeL, spinR, stiffarmL, truck, hurdle, dive, slide)
//   e.guard    null, or the stiff arm: { side: 'L'|'R', reach m from the shoulder, x, z unit vector it points along,
//              push 0..1 how firmly the arm is set, on: id of the man it is meant for or -1 }
//   e.spinT    null, or 0..1 of the way round a spin; e.spinDir +1 left, -1 right
//   e.knees    0..1 how high he lifts his feet (high-knee step, hurdle)
//   e.carry    { side: 'L'|'R' the arm with the ball, cover 0..1 both arms round it, reach 0..1 ball held out in front,
//              loose 0..1 how badly it is protected right now }
import { canAct, setState, speedOf, startAct } from './player.js';
import { clamp, clamp01, lerp } from '../core/math.js';
import { G } from '../core/units.js';

const TWO_PI = Math.PI * 2;

/**
 * dur: length of the move. free: when the next move may start (his weight is under him again).
 * need: slowest speed at which it makes sense. cost: stamina.
 */
export const MOVES = {
  juke:     { dur: 0.46, free: 0.34, need: 1.5, cost: 0.020, shape: juke },
  jumpcut:  { dur: 0.62, free: 0.50, need: 1.0, cost: 0.028, shape: jumpCut },
  deadleg:  { dur: 0.48, free: 0.36, need: 3.0, cost: 0.018, shape: deadLeg },
  spin:     { dur: 0.75, free: 0.56, need: 1.5, cost: 0.030, shape: spin },
  stiffarm: { dur: 0.80, free: 0.30, need: 0.0, cost: 0.012, shape: stiffArm },
  truck:    { dur: 0.62, free: 0.45, need: 1.5, cost: 0.024, shape: truck },
  hurdle:   { dur: 1.10, free: 0.90, need: 3.6, cost: 0.035, shape: hurdle },
  highknee: { dur: 0.70, free: 0.20, need: 1.0, cost: 0.014, shape: highKnee },
  dive:     { dur: 0.90, free: 9.00, need: 0.5, cost: 0.010, shape: dive },
  slide:    { dur: 0.90, free: 9.00, need: 1.5, cost: 0.004, shape: slideDown },
  reach:    { dur: 0.45, free: 0.35, need: 0.0, cost: 0.004, shape: reachOut },
};
/** Button names carry the side; the table does not. */
const ALIAS = {
  jukeL: ['juke', 1], jukeR: ['juke', -1], jumpcutL: ['jumpcut', 1], jumpcutR: ['jumpcut', -1], spinL: ['spin', 1], spinR: ['spin', -1],
  stiffarmL: ['stiffarm', 1], stiffarmR: ['stiffarm', -1],
};
const ACT = { juke: 'juke', jumpcut: 'juke', deadleg: 'juke', spin: 'spin', stiffarm: 'stiffarm', truck: 'truck', hurdle: 'hurdle', dive: 'dive', slide: 'slide' };
const CLIP = { jumpcut: 'jumpcutL', deadleg: 'deadleg' };       // moves that go by another one's name and look like themselves
const EVENT = { juke: 'juke', jumpcut: 'juke', deadleg: 'juke', spin: 'spin', hurdle: 'hurdle' };

export const carryOf = (e) => e.carry || (e.carry = { side: 'R', cover: 0, reach: 0, loose: 0, want: 'R', switchT: 0 });

/** May he start this move now? His weight has to be back under him after the last one. */
export function canMove(e, name) {
  if (!canAct(e) || e.engaged || e.p.y > 0) return false;
  const m = MOVES[(ALIAS[name] || [name])[0]];
  if (!m || speedOf(e) < m.need) return false;
  return !e.mv || e.mv.t >= MOVES[e.mv.name].free;
}

/**
 * Ask for a move. name: a key of MOVES, or with a side ('jukeL', 'spinR').
 * opt: { side: +1 left | -1 right, on: id of the man it is meant for }. Returns true if it started.
 * From a person also { own: true, quick: "Handling: Quick", way: { fx, fz, lx, lz } the way he means to go on, and which way aside }.
 */
export function runnerMove(sim, e, name, opt = null) {
  if (name === 'switchball') { const c = carryOf(e); c.want = c.side === 'L' ? 'R' : 'L'; return true; }
  const [key, sideOf] = ALIAS[name] || [name, 0];
  const def = MOVES[key];
  if (!def || !canMove(e, key)) return false;
  const c = carryOf(e);
  let side = sideOf || (opt && opt.side) || 0;
  const on = opt && opt.on !== undefined ? opt.on : -1;
  if (key === 'stiffarm') side = c.side === 'L' ? -1 : 1;        // the arm without the ball does the work
  if (!side) side = 1;
  const s = speedOf(e), go = s > 0.8;
  const mv = e.mvStore || (e.mvStore = {});
  mv.name = key; mv.t = 0; mv.dur = def.dur; mv.side = side; mv.on = on; mv.sim = sim;
  mv.fx = go ? e.v.x / s : Math.sin(e.yaw); mv.fz = go ? e.v.z / s : Math.cos(e.yaw);
  mv.v0 = s; mv.x0 = e.p.x; mv.z0 = e.p.z; mv.own = !!(opt && opt.own); mv.quick = !!(opt && opt.quick); mv.stage = 0; mv.mark = 0; mv.turned = 0; mv.gain = 1;
  mv.yaw = e.yaw; if (opt && opt.way) { mv.fx = opt.way.fx; mv.fz = opt.way.fz; mv.lx = opt.way.lx; mv.lz = opt.way.lz; } else { mv.lx = mv.fz * side; mv.lz = -mv.fx * side; }
  e.mv = mv; e.guard = null; e.spinT = null;
  e.stamina = clamp01(e.stamina - def.cost);
  const act = ACT[key];
  if (act) startAct(e, act + (act === 'juke' || act === 'spin' || act === 'stiffarm' ? (side > 0 ? 'L' : 'R') : ''), def.dur, { kind: key, clip: CLIP[key], side: side > 0 ? 'L' : 'R' });
  if (EVENT[key]) sim.emit(EVENT[key], { by: e.id, kind: key });
  return true;
}

/** Called by stepMove for a man with a move running: bends what his legs are asked for, M, for this tick. */
export function shapeMove(e, dt, M) {
  const mv = e.mv;
  mv.t += dt;
  if (mv.t >= mv.dur) { endMove(e); return; }
  MOVES[mv.name].shape(e, mv, M, dt);
}
function endMove(e) { e.mv = null; e.guard = null; e.spinT = null; e.knees = 0; if (e.carry) e.carry.reach = 0; }

/** The ball arm: called every tick for the man with the ball. */
export function stepCarry(e, dt) {
  const c = carryOf(e);
  if (c.want !== c.side) {                                      // ball crosses his chest: a third of a second with nobody home
    c.switchT += dt;
    if (c.switchT > 0.34) { c.side = c.want; c.switchT = 0; }
  } else c.switchT = 0;
  const spin = e.spinT !== null && e.spinT !== undefined ? 0.25 : 0;
  const bare = (c.switchT > 0 ? 0.6 : 0) + 0.7 * c.reach + spin + (e.p.y > 0 ? 0.15 : 0) + 0.4 * (1 - (e.balance ?? 1));
  c.loose = clamp01(bare) * (1 - 0.7 * c.cover);
}

// ---- the moves ----------------------------------------------------------------------------------------------------

/** One prepared plant. He sits on it for a tenth of a second (that is the fake), then shoves himself sideways. */
function juke(e, mv, M) {
  const g = e.gait, need = -mv.side, lx = mv.fz * mv.side, lz = -mv.fx * mv.side, ag = quick(e);
  if (mv.own) { sidestep(e, mv, M, ag); return; }
  if (mv.stage === 0) {
    M.x = mv.fx * mv.v0 * 0.86 - lx * 1.1; M.z = mv.fz * mv.v0 * 0.86 - lz * 1.1;
    M.foot = need; M.low = 0.55;
    if ((mv.t > 0.075 && g.foot === need) || mv.t > 0.15) { mv.stage = 1; mv.mark = mv.t; g.foot = need; g.phase = 0; dig(e, 0.23, 1); }
  } else if (mv.t - mv.mark < 0.23) {
    const out = 3.6 + 1.5 * ag, keep = (0.70 + 0.10 * ag) * mv.gain;
    M.x = mv.fx * mv.v0 * keep + lx * out; M.z = mv.fz * mv.v0 * keep + lz * out;
    M.foot = need; M.side = 1.10 + 0.14 * ag; M.low = 0.6;
    M.yaw = mv.yaw;                                             // shoulders stay square: he sees, and can go again
  } else if (M.yaw === undefined) M.yaw = null;
}
/**
 * The same for the man under a thumb. He goes to the side he was told to, at once and all the way: the fake is in his head and shoulders
 * (the picture), his feet lose no time over it. Until he is a good step aside the stick has nothing to say, whichever way it points.
 */
function sidestep(e, mv, M, ag) {
  const g = e.gait, q = mv.quick, aside = (e.p.x - mv.x0) * mv.lx + (e.p.z - mv.z0) * mv.lz; M.low = 0.6;
  if (mv.stage === 0) { mv.stage = 1; g.foot = -mv.side; g.phase = 0; dig(e, 0.2, 1); }
  if (mv.stage === 1) {
    const out = q ? 4.2 + 0.6 * ag : 3.6 + 1.5 * ag, keep = (0.44 + 0.08 * ag) * mv.gain; M.foot = -mv.side; M.side = M.brake = q ? 2.6 : 1.25; M.lean = q ? 4 : 1.6; M.yaw = mv.yaw;
    M.x = mv.fx * mv.v0 * keep + mv.lx * out; M.z = mv.fz * mv.v0 * keep + mv.lz * out; if (aside > 0.75 || mv.t > 0.34) { mv.stage = 2; mv.mark = mv.t; g.foot = mv.side; g.phase = 0; dig(e, 0.16, 0.8); }
  } else if (mv.t - mv.mark < 0.12 && M.x * mv.lx + M.z * mv.lz < 2) { M.foot = mv.side; M.side = q ? 1.9 : 1.2; M.lean = q ? 3 : 1.4; } // down on the other foot: it stops him there, unless he is told to go on that way
}

/** Two feet, one hop sideways. Trades nearly all his speed downfield for a new hole. */
function jumpCut(e, mv, M) {
  const lx = mv.fz * mv.side, lz = -mv.fx * mv.side, ag = quick(e);
  M.yaw = mv.yaw; M.low = 0.6;
  if (mv.stage === 0) {
    M.x = mv.fx * mv.v0 * 0.55; M.z = mv.fz * mv.v0 * 0.55; M.foot = -mv.side; M.brake = 1.15;
    if (mv.t > 0.09) { mv.stage = 1; mv.mark = mv.t; e.gait.foot = -mv.side; e.gait.phase = 0; dig(e, 0.17, 1); }
  } else if (mv.stage === 1) {
    const out = 4.0 + 1.4 * ag;
    M.x = mv.fx * mv.v0 * 0.45 * mv.gain + lx * out; M.z = mv.fz * mv.v0 * 0.45 * mv.gain + lz * out;
    M.foot = -mv.side; M.side = 1.30 + 0.15 * ag;               // both legs in it
    if (mv.t - mv.mark > 0.17) { mv.stage = 2; e.v.y = 0.95 + 0.25 * ag; e.p.y = 0.001; }
  } else {                                                      // landed: outside foot kills the drift, eyes already upfield
    M.foot = mv.side; M.side = 1.1; M.yaw = null;
  }
}

/** Hesitation: he slams one foot down as if to stop, then goes again. Beats a man who runs to where he was going to be. */
function deadLeg(e, mv, M) {
  if (mv.t < 0.20) {
    M.x = mv.fx * mv.v0 * 0.52; M.z = mv.fz * mv.v0 * 0.52; M.brake = 1.2; M.low = 0.45;
    if (mv.stage === 0) { mv.stage = 1; dig(e, 0.2, 1); }
  } else M.drive = 1.12;
}

/** Back to the defender, all the way round. Slides him half a yard to a yard over; he is blind for the middle of it. */
function spin(e, mv, M) {
  const lx = mv.fz * mv.side, lz = -mv.fx * mv.side, ag = quick(e);
  if (mv.turned < TWO_PI - 0.75) {
    mv.turned += Math.max(0, e.yawRate * mv.side) / 60;
    M.turn = mv.side * (12.2 + 2.6 * ag);
    const p = mv.turned / TWO_PI, out = p < 0.6 ? 2.9 + 0.8 * ag : 1.2, keep = (0.78 + 0.08 * ag) * mv.gain;
    M.x = mv.fx * mv.v0 * keep + lx * out; M.z = mv.fz * mv.v0 * keep + lz * out;
    M.side = 0.95; M.low = 0.5;
    e.spinT = p; e.spinDir = mv.side;
  } else { e.spinT = null; if (mv.stage === 0) { mv.stage = 1; mv.dur = mv.t + 0.12; } }
}

/** The free arm goes out toward the nearest man on that side and stays there while the man is worth it. */
function stiffArm(e, mv, M) {
  M.top = 0.95; M.low = Math.max(M.low, 0.35);
  const sim = mv.sim, side = mv.side, fx = Math.sin(e.yaw), fz = Math.cos(e.yaw), lx = fz * side, lz = -fx * side;
  let t = mv.on >= 0 ? sim.players[mv.on] : null;
  if (!t || t.state === 'down') t = null;
  if (!t) {
    let bd = 2.4;
    for (const d of sim.players) {
      if (d.team === e.team || !d.onField || d.state === 'down') continue;
      const dx = d.p.x - e.p.x, dz = d.p.z - e.p.z, D = Math.sqrt(dx * dx + dz * dz);
      if (D < bd && (dx * lx + dz * lz) > -0.35 * D && (dx * fx + dz * fz) > -0.5 * D) { bd = D; t = d; mv.on = d.id; }
    }
  }
  let gx = fx * 0.6 + lx * 0.8, gz = fz * 0.6 + lz * 0.8;
  if (t) { const dx = t.p.x - e.p.x, dz = t.p.z - e.p.z, D = Math.sqrt(dx * dx + dz * dz) || 1; gx = dx / D; gz = dz / D; }
  const gd = e.guardStore || (e.guardStore = { side: 'L', reach: 0, x: 0, z: 0, push: 0, on: -1 });
  const up = clamp01(mv.t / 0.13) * clamp01((mv.dur - mv.t) / 0.12);
  gd.side = side > 0 ? 'L' : 'R'; gd.x = gx; gd.z = gz; gd.on = t ? t.id : -1;
  gd.reach = (0.22 + 0.20 * up) * e.height; gd.push = up;
  e.guard = gd;
}

/** Pads down, legs driving, straight ahead. Worth it only if somebody is there: until he comes up he cannot cut or see. */
function truck(e, mv, M) {
  const on = mv.t < 0.44;
  if (on) {
    M.low = 1; M.side = 0.55; M.top = 0.96; M.drive = 1.15;
    const s = Math.sqrt(M.x * M.x + M.z * M.z);
    if (s > 0.5) {                                              // he picks his line when his head goes down, and steers little after
      const mix = 0.25, x = lerp(mv.fx, M.x / s, mix), z = lerp(mv.fz, M.z / s, mix), k = s / (Math.sqrt(x * x + z * z) || 1);
      M.x = x * k; M.z = z * k;
    }
  } else { M.low = 0.5; M.top = 0.90; }
}

/** One foot up and over. In the air he can change nothing. */
function hurdle(e, mv, M) {
  if (mv.stage === 0) {
    M.x = mv.fx * mv.v0; M.z = mv.fz * mv.v0; M.low = 0.4; M.side = 0.6;
    if (mv.t > 0.07) {
      mv.stage = 1;
      const rise = 0.60 * (e.ph.jump || 0.8);                   // a running one-foot take-off gets most of his standing leap
      e.v.y = Math.sqrt(2 * G * rise); e.p.y = 0.001; e.v.x *= 0.96; e.v.z *= 0.96;
      setState(e, 'air'); e.knees = 1;
      mv.dur = mv.t + 2 * e.v.y / G + 0.25; if (e.act) e.act.dur = mv.dur;
    }
  } else { e.knees = 0; M.top = 0.9; }
}

/** Short choppy steps with the feet lifted, through bodies on the ground. */
function highKnee(e, mv, M) { e.knees = clamp01(mv.t / 0.1) * clamp01((mv.dur - mv.t) / 0.12); M.top = 0.90; M.low = 0.4; }

/** Laid out flat with the ball in front of him. Ends on the ground. */
function dive(e, mv, M) {
  if (mv.stage === 0) {
    M.low = 0.9; M.drive = 1.1;
    if (mv.t > 0.08) {
      mv.stage = 1;
      const s = speedOf(e), add = clamp(9 - s, 0, 0.6);
      e.v.x += mv.fx * add; e.v.z += mv.fz * add; e.v.y = 1.7; e.p.y = 0.001; setState(e, 'air');
    }
  }
  carryOf(e).reach = clamp01((mv.t - 0.05) / 0.15);
}

/** Feet first. He is giving himself up: the play ends where he first touches the grass. */
function slideDown(e, mv, M) {
  M.x = mv.fx * mv.v0 * 0.7; M.z = mv.fz * mv.v0 * 0.7; M.low = 1; M.side = 0.4;
  if (mv.t > 0.24) setState(e, 'down');
}

/** Stretches the ball toward the line while still on his feet, or while a tackler has him. */
function reachOut(e, mv, M) { M.low = 0.5; M.top = 0.93; carryOf(e).reach = clamp01(mv.t / 0.12) * clamp01((mv.dur - mv.t) / 0.1); }

/** Feet touch the ground again with a move still running. */
export function landed(e) {
  const mv = e.mv;
  if (mv.name === 'dive') { e.mv = null; e.belly = true; return; }                    // chest and elbows first: from here on the ground does with him what it does with a body (src/sim/tackle.js)
  if (mv.name === 'jumpcut') { e.balance = Math.max(0.5, e.balance + 0.12); e.gait.foot = mv.side; e.gait.phase = 0; dig(e, 0.2, 0.9); }
}

/** Put the foot that is down to work now, for the legs and for the animator. */
function dig(e, dur, strength) {
  const p = e.gait.plant;
  p.side = e.gait.foot > 0 ? 'L' : 'R'; p.t = 0; p.dur = dur; p.strength = strength;
  e.plant = p;
}
/** 0..1: how sharp his feet are for this kind of thing. */
const quick = (e) => clamp01((((e.rt && (e.rt.elusive ?? e.rt.agility)) || 60) * 0.5 + ((e.rt && e.rt.agility) || 60) * 0.5 - 45) / 54);
