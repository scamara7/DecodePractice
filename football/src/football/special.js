// Kicks as plays: setting them up, the meter, the moment of contact, and what the ball does until somebody has it or the
// referee blows. The bodies are run by ai/special.js, the ball's flight is in sim/kick.js, what it all means is in rules.js.
//
// play.special = sp:
//   kind     'fieldgoal' 'pat' 'punt' 'kickoff' 'safetykick' 'onside'
//   stage    'set' 'snap' 'spot' (on the ground, held) 'hands' (the punter has it) 'drop' 'air' 'ground' 'ret' 'dead'
//   meter    the user is working the kicking meter; step 'aim' 'power' ('set': taken, the snap is on its way) 'accuracy' 'done'
//   aim, power, strike    what went into the kick; need = the power that just gets there, reach = yards at full power
//   contactAt    seconds after the snap when foot meets ball, null until that is certain
//   away     the ball has been kicked      free    the coverage and the wall of a kickoff may move
//   fake     the snap of a punt goes to the man in front of the punter, and he runs for the first down (his id, or nothing)
//   landed 'zone' 'end' 'short'    touched by the receivers, a blocked one only beyond the line    first = first touched by the kickers, a on their ruler
import { YD, FIELD, BALL, toMph } from '../core/units.js';
import { clamp, clamp01, hypot2, lerp, headingOf } from '../core/math.js';
import { swing, launch, fly, point, land, atPlane, carry, powerFor, goalpost, judge, bounce, roll } from '../sim/kick.js';
import { startAct } from '../sim/player.js';
import { KICKS, RETURNS, alignSpecial } from './playbook/special.js';
import { BOOK } from './rules.js';
import { tendencyOf } from './tendencies.js';
import { ices } from './decide.js';

const PLACE = new Set(['fieldgoal', 'pat']), FREE = new Set(['kickoff', 'safetykick', 'onside']);
export const isPlace = (k) => PLACE.has(k);
export const isFreeKick = (k) => FREE.has(k);
/** Seconds: how long the ball is on its way back, how long the power climbs, the sweep of the needle, and when the foot meets the ball. He sets
 *  the power before the snap, his second press is the snap: so a long try takes no longer than a short one, and the rush gets what it gets on
 *  Sundays. Only a kickoff climbs during the run-up: nobody is coming (swing: from the power to the foot). */
const TEMPO = {
  place: { snap: 0.42, climb: 0.95, sweep: 0.92, foot: 1.30 },
  punt: { snap: 0.74, climb: 0.95, sweep: 0.92, foot: 2.04 },
  free: { snap: 0, from: 0, climb: 1.05, sweep: 0.95, swing: 0.86 },
}, TOP = 0.12, THUMP = 0.22; // it stands at the top for a blink; from the line in the middle to the foot
const tempo = (kind) => (isPlace(kind) ? TEMPO.place : kind === 'punt' ? TEMPO.punt : TEMPO.free);
const TURN = { fieldgoal: 0.17, pat: 0.17, punt: 0.40, kickoff: 0.36, safetykick: 0.36, onside: 0.62 };
const SWEEP = { rookie: 1.25, pro: 1, allpro: 0.86, real: 0.74 };
const _q = {}, _l = {}, _a = {};

export const aOf = (g, z) => 50 + z * g.sim.play.dir / YD;       // yards from the kicking team's own goal line

/** Put both teams out for a kick from where the ball is. */
export function setKick(g, kind) {
  const sim = g.sim, team = g.possession, dir = g.dir, s = sim.settings, room = (side) => Math.abs(-dir * side * FIELD.HALF_W - g.ballX) / YD, L = alignSpecial(kind, { roomL: room(-1), roomR: room(1), toGoal: g.yardsToGoal() });
  Object.assign(sim.play, { off: KICKS[kind], def: RETURNS[kind], flip: false, t: 0, snapped: false, dead: false, dir, losZ: g.los, ballX: g.ballX, offTeam: team, focus: -1, focusT: 0, throwing: null, thrown: null, caught: null, pressure: 0, charge: null, holeU: 0, reads: [], pump: null });
  g.place(team, L.A, dir); g.place(1 - team, L.D, -dir);
  const p = sim.play, by = {}; for (const e of sim.players) { by[e.slot] = e; e.assign = { ...(e.side === 'O' ? L.A : L.D)[e.slot] }; e.assign.do = e.assign.role; }
  const k = by.K || by.P, spot = sim.toWorld(L.spot[0] * YD, L.spot[1] * YD, {}), leg = k.rt.kickPower ?? 80, place = isPlace(kind), dist = place ? Math.abs(dir * FIELD.END_Z - spot.z) / YD : 0;
  for (const e of sim.players) if (e.assign.on) { const o = by[e.assign.on]; e.ai.manId = o ? o.id : undefined; }
  p.qb = k.id; p.userDef = (by.RET || by.E2 || by.R6).id; p.userCover = (by.GR || by.C6 || by.RW).id;
  const sp = p.special = {
    kind, stage: 'set', step: 'aim', aim: 0, power: 0, strike: 0, setAt: -1, contactAt: null, away: false, free: false, landed: null, touched: false, first: null, changed: false, blocked: false, post: false, good: null, fair: false, muff: false, dist,
    by: k.id, holder: by.H ? by.H.id : -1, center: by.C ? by.C.id : -1, spot: { x: spot.x, z: spot.z }, yaw: place ? headingOf(-spot.x, dir * FIELD.END_Z - spot.z) : dir > 0 ? 0 : Math.PI, turnMax: TURN[kind], leg, reach: place ? carry(kind, 1, leg, 3.4) : kind === 'onside' ? 22 : carry(kind, 1, leg), need: 0,
    meter: s.user === team && !s.auto, sweep: SWEEP[s.difficulty] ?? 1, ret: -1, retFrom: 0, plan: null, startZ: 0,
  };
  const toGoal = g.yardsToGoal();
  sp.need = place ? powerFor(kind, dist, leg, 3.4) : kind === 'onside' ? 0.5 : powerFor(kind, kind === 'punt' ? Math.min(60, toGoal + 14 - 7) : kind === 'kickoff' ? 60 : 62, leg);
  const c = g.sim.ball; c.state = 'tee'; c.holder = -1; c.kind = 'kick'; c.p.x = g.ballX; c.p.z = g.los; c.p.y = FREE.has(kind) ? BALL.A + 0.02 : 0.1; c.v.x = c.v.y = c.v.z = 0; c.axis.x = c.axis.z = 0; c.axis.y = 1; if (!FREE.has(kind)) { c.axis.y = 0; c.axis.z = dir; } c.tumble = 0; c.spin = 0; c.end = 0; c.live = true;
  if (!sp.meter) plan(g, sp, k);
  g.result = null; g.setPhase('presnap'); sim.emit('playCalled', { off: p.off.id, def: p.def.id });
}

/** What a kicker who is not on the user's thumb means to do, and how close he comes to it. */
function plan(g, sp, k) {
  const sim = g.sim, r = sim.rng.game, acc = (k.rt.kickAcc ?? 80) / 100, toGoal = g.yardsToGoal(), P = sp.plan = { power: 0.8, aim: 0, strike: r.normal(0, lerp(0.19, 0.12, clamp01((acc - 0.6) / 0.35))), at: 1.3 };
  if (isPlace(sp.kind)) { P.power = clamp(powerFor(sp.kind, sp.dist + 5, sp.leg, 3.4), 0.42, 1); P.at = r.normal(1.29, 0.045) + (r.chance(sp.kind === 'pat' ? 0.03 : 0.07) ? 0.17 : 0); P.flat = clamp01((sp.need - 0.7) / 0.3); }
  else if (sp.kind === 'punt') {
    const room = toGoal + 14, want = Math.min(sp.reach * 0.945, Math.max(30, room - 10.5)); P.power = clamp(powerFor('punt', want + r.normal(0, 3), sp.leg), 0.12, 1); P.at = r.normal(2.02, 0.06);
    if (!g.trial && g.toGoYards() < 4.5 && toGoal > 32 && toGoal < 66 && r.chance(0.09 + tendencyOf(sim.teams[g.possession].id).go * 0.5)) sp.fake = sim.players.find((e) => e.slot === 'PP').id; // once or twice a season, and only where a punt is what everybody expects
    const side = Math.sign(-sim.ball.p.x * sim.play.dir || r.sign()); P.aim = -Math.sign(side) * (r.chance(0.55) ? r.range(0.55, 1.05) : r.range(-0.1, 0.5));
  } else if (sp.kind === 'onside') { P.power = r.range(0.42, 0.66); P.aim = r.sign() * r.range(0.45, 0.9); P.at = 1.7; }
  else { const long = sp.kind === 'safetykick' ? 0.9 : powerFor('kickoff', r.chance(0.18) ? 74 : r.normal(60.5, 3.2), sp.leg); P.power = clamp(long, 0.2, 1); P.aim = r.normal(0, 0.45); P.at = 1.9; P.flat = r.range(0, 1.6); }
}

/** The snap, or the first step of the run-up. */
export function startKick(g) {
  const sim = g.sim, p = sim.play, sp = p.special, T = tempo(sp.kind); p.snapped = true; p.t = 0; sp.stage = T.snap ? 'snap' : 'set';
  if (T.snap) { const C = sim.players[sp.center]; startAct(C, 'snap', 0.36); const b = sim.ball; sp.p0 = { x: b.p.x, y: 0.25, z: b.p.z }; b.state = 'air'; b.kind = 'snap'; b.t = 0; b.spin = 40; b.axis.x = 0; b.axis.z = -p.dir; b.axis.y = 0; }
  if (!sp.meter) { sp.step = 'done'; sp.contactAt = sp.fake ? null : sp.plan.at; sp.power = sp.plan.power; sp.strike = sp.plan.strike; sp.aim = sp.plan.aim; }
  else if (!T.snap) sp.step = 'power';
  else { if (sp.step !== 'set') sp.power = clamp(sp.need + 0.08, 0.1, 1); sp.step = 'accuracy'; sp.contactAt = T.foot; sp.setAt = T.foot - THUMP - T.sweep * sp.sweep / 2; }
}
/** Before the snap: up, a blink at the top, down again and up again, until he takes it. */
export function climb(g, dt) {
  const sp = g.sim.play.special; if (!sp || !sp.meter || sp.step !== 'power') return; const T = tempo(sp.kind).climb; sp.clock += dt; const t = sp.clock % (2 * T + TOP);
  sp.power = clamp01(t < T ? t / T : t < T + TOP ? 1 : 1 - (t - T - TOP) / T);
}

/** The user's thumb. Returns true when the action belonged to the kick. */
export function kickInput(g, a) {
  const p = g.sim.play, sp = p.special; if (!sp || !sp.meter) return false; const name = typeof a === 'string' ? a : Object.keys(a)[0];
  if (name === 'kickAim') { if (sp.step !== 'done') sp.aim = clamp(a.kickAim, -1, 1); return true; }
  if (name !== 'kickPower' && name !== 'kickSwing' && name !== 'kick') return false;
  if (g.phase === 'presnap') {
    if (isFreeKick(sp.kind)) g.snap(); else if (sp.step === 'aim') { if (ices(g)) sp.iced = g.halt(1 - g.possession, true); else { sp.step = 'power'; sp.clock = 0; } } else if (sp.step === 'power' && sp.power > 0.05) { sp.step = 'set'; g.sim.emit('meter', { step: 'power', power: sp.power }); g.snap(); }
    return true;
  }
  if (sp.step === 'power') { if (sp.power > 0.05) setPower(g, sp); } else if (sp.step === 'accuracy' && g.sim.play.t > sp.setAt + 0.1) { sp.strike = sweepAt(g, sp); sp.step = 'done'; g.sim.emit('meter', { step: 'strike', strike: sp.strike }); }
  return true;
}
function setPower(g, sp) { sp.setAt = g.sim.play.t; sp.contactAt = Math.max(sp.setAt + tempo(sp.kind).swing, 1.45); sp.step = 'accuracy'; g.sim.emit('meter', { step: 'power', power: sp.power }); }
/** Where the needle is: -1 at the start of the sweep, 0 on the line. */
export function sweepAt(g, sp) { return clamp(-1 + 2 * (g.sim.play.t - sp.setAt) / (tempo(sp.kind).sweep * sp.sweep), -1, 1); }

/** Before the men think: meter, timing, contact. */
export function stepSpecial(g) {
  const sim = g.sim, p = sim.play, sp = p.special, T = tempo(sp.kind), t = p.t;
  if (sp.away) return;
  if (sp.meter && sp.step === 'power') { sp.power = clamp01((t - T.from) / T.climb); if (t > T.from + T.climb + 0.18) setPower(g, sp); }
  if (sp.meter && sp.step === 'accuracy' && t >= sp.contactAt - 1 / 60) { sp.strike = sweepAt(g, sp); sp.step = 'done'; }
  const k = sim.players[sp.by], swingT = sp.kind === 'punt' ? 0.54 : 0.42;
  if (sp.contactAt !== null && !sp.swung && t >= sp.contactAt - swingT && k.state === 'up' && !k.body) { sp.swung = true; startAct(k, sp.kind === 'punt' ? 'punt' : 'kick', sp.kind === 'punt' ? 1.1 : 0.95); }
  if (sp.kind === 'punt' && sp.stage === 'hands' && sp.swung && t >= sp.contactAt - 0.12 && k.hasBall) { const b = sim.ball; sp.stage = 'drop'; sp.p0 = { x: b.p.x, y: 0.95, z: b.p.z }; k.hasBall = false; b.holder = -1; b.state = 'tee'; }
  if (sp.contactAt !== null && t >= sp.contactAt && k.state === 'up' && !k.body && (sp.stage === 'spot' || sp.stage === 'drop' || (sp.stage === 'set' && isFreeKick(sp.kind)))) contact(g, sp, k);
}

function contact(g, sp, k) {
  const sim = g.sim, r = sim.rng.phys, P = sp.plan, acc = (k.rt.kickAcc ?? 80) / 100; if (sp.meter) sp.strike = clamp(sp.strike + r.normal(0, 0.10 * (1.2 - acc)), -1, 1);
  const strike = sp.strike, o = { power: sp.power, strike, turn: sp.aim * sp.turnMax, leg: sp.leg, flat: P ? P.flat || 0 : clamp01((sp.need - 0.7) / 0.3) };
  const s = swing(sp.kind, o);
  if (P && isPlace(sp.kind)) for (let i = 0; i < 3; i++) { // he knows the wind and aims off
    launch(sim, k, sp.kind, sp.yaw, { ...swing(sp.kind, { ...o, strike: 0 }), turn: s.fix || 0 }); const w = atPlane(sim.ball, sim.env, sim.play.dir * FIELD.END_Z, _a); if (!w) break; s.fix = (s.fix || 0) + w.x * sim.play.dir / (sp.dist * YD);
  }
  s.turn += s.fix || 0; launch(sim, k, sp.kind, sp.yaw, s);
  sp.away = true; sp.meter = false; sp.stage = 'air'; sp.speed = s.speed; sp.angle = s.angle; sp.hang = sim.ball.flight; sp.top = sim.ball.apex; sp.at = sim.play.t; sp.zOff = sp.spot.z; k.hasBall = false;
  sp.carry = Math.abs(sim.ball.target.z - sim.play.losZ) / YD; pickReturner(sim, sp);
  sim.emit(sp.kind === 'punt' ? 'punt' : isPlace(sp.kind) ? 'kick' : 'kickoff', { by: k.id, speed: s.speed, hang: sp.hang, strike });
}
/** The man nearest to where it comes down has to deal with it. */
export function pickReturner(sim, sp) {
  let best = -1, bd = 1e9; const T = sim.ball.target;
  for (const e of sim.players) if (e.side === 'D' && (e.assign.role === 'return' || sp.kind === 'onside' && e.assign.role === 'hands') && e.state === 'up') { const d = hypot2(e.p.x - T.x, e.p.z - T.z); if (d < bd) { bd = d; best = e.id; } }
  sp.ret = best; if (best >= 0) sim.play.userDef = best;
}

/** One tick of a ball that nobody is carrying. Returns true when it has been dealt with. */
export function stepKickBall(sim, dt) {
  const g = sim.game, p = sim.play, sp = p.special, b = sim.ball; if (!sp || b.state === 'held' || b.state === 'dead' || b.kind === 'fumble') return false;
  if (g.phase !== 'live') { if (sp.away && b.state !== 'tee' && p.t < 99) idle(sim, sp, dt); return true; }
  const T = tempo(sp.kind), k = sim.players[sp.by];
  if (sp.stage === 'snap') { // a spiral back to the hands that wait for it
    const m = sp.fake ? sim.players[sp.fake] : k; b.t += dt; const f = clamp01((p.t - 0.06) / (T.snap * (sp.fake ? 0.45 : 1) - 0.06)), punt = sp.kind === 'punt', to = punt ? m.p : sp.spot, y1 = punt ? 1.05 : 0.55, tx = to.x, tz = punt ? m.p.z + p.dir * 0.35 : to.z;
    b.p.x = lerp(sp.p0.x, tx, f); b.p.z = lerp(sp.p0.z, tz, f); b.p.y = lerp(sp.p0.y, y1, f) + (punt ? 1.1 : 0.32) * f * (1 - f) * 2; b.roll = 0;
    if (f >= 1) { if (punt) { sp.stage = 'hands'; sim.giveBall(m); sim.emit('snapCaught', { by: m.id }); if (sp.fake) { m.ai.runner = true; m.ai.h = undefined; sim.emit('fakePunt', { by: m.id }); } } else { sp.stage = 'spot'; b.state = 'tee'; sp.downAt = p.t; } }
    return true;
  }
  if (sp.stage === 'spot') { // the holder puts it down, laces out
    const f = clamp01((p.t - sp.downAt) / 0.26), q = f * f * (3 - 2 * f); b.p.x = sp.spot.x; b.p.z = sp.spot.z; b.p.y = lerp(0.55, BALL.A, q); b.axis.y = q; b.axis.x = 0; b.axis.z = -p.dir * (1 - q); b.spin = 0; return true;
  }
  if (sp.stage === 'drop') { const f = clamp01((p.t - sp.contactAt + 0.12) / 0.12); b.p.x = k.p.x; b.p.z = k.p.z + p.dir * lerp(0.45, 0.62, f); b.p.y = lerp(sp.p0.y, 0.72, f); b.axis.x = 0; b.axis.y = 0.15; b.axis.z = p.dir; return true; }
  if (!sp.away) return true;
  if (b.state === 'air') air(sim, g, sp, b, dt); else if (b.state === 'loose') ground(sim, g, sp, b, dt);
  return true;
}
/** After the whistle a kick still finishes its flight. */
function idle(sim, sp, dt) { const b = sim.ball; if (b.state === 'loose' || b.p.y <= BALL.B + 0.01 && b.v.y === 0) { roll(b, dt); point(b, dt); return; } fly(b, dt, sim.env); goalpost(b); if (Math.abs(b.p.z) > 62) { b.v.x *= 0.9; b.v.z *= 0.9; } if (b.p.y <= BALL.B && b.v.y < 0) { bounce(b, sim.rng.phys); if (b.v.y === 0) b.state = 'loose'; } point(b, dt); }

function air(sim, g, sp, b, dt) {
  fly(b, dt, sim.env); point(b, dt); const p = sim.play, dir = p.dir, a = 50 + b.p.z * dir / YD;
  if (isPlace(sp.kind) && !sp.blocked) {
    if (b.t < 0.55 && blocked(sim, sp, b)) return;
    if (goalpost(b)) { sp.post = true; sim.emit('post', { x: b.p.x, y: b.p.y, z: b.p.z }); }
    const j = judge(b, dir); if (j && sp.good === null) { sp.good = j === 'good'; sp.missBy = Math.max(0, Math.abs(b.p.x) - FIELD.POST_HALF_W); sp.missSide = b.p.x * -dir > 0 ? 'right' : 'left'; sp.doneAt = p.t; sim.emit('fieldgoal', { good: sp.good, dist: sp.dist, by: sp.by, pat: sp.kind === 'pat' }); return; }
    if (b.p.y <= BALL.B && b.v.y < 0) { bounce(b, sim.rng.phys, 0.7); if (sp.good === null) { sp.good = false; sp.short = !sp.post; sp.doneAt = p.t; sim.emit('fieldgoal', { good: false, dist: sp.dist, by: sp.by, pat: sp.kind === 'pat' }); } }
    return;
  }
  if (sp.kind === 'punt' && b.t < 0.5 && !sp.blocked && blocked(sim, sp, b)) return;
  if (Math.abs(b.p.x) > FIELD.HALF_W) return out(sim, g, sp, a);
  if (b.t > 0.35 && b.v.y < 1 && field(sim, g, sp, b)) return;
  if (b.p.y <= BALL.B && b.v.y < 0) {
    bounce(b, sim.rng.phys); sim.emit('bounce', { x: b.p.x, z: b.p.z, speed: hypot2(b.v.x, b.v.z) });
    if (sp.landed === null && !sp.blocked) sp.landed = a >= 100 ? 'end' : a >= BOOK.landingFront ? 'zone' : 'short';
    if (!sp.free) { sp.free = true; if (sp.kind === 'kickoff' && sp.landed === 'short' && !sp.touched) return g.specialDead('short', b.p.z); }
    if (a >= 100) return g.specialDead('touchback', b.p.z);
    if (b.v.y === 0) b.state = 'loose'; else { land(b, sim.env, _l); b.target.x = _l.x; b.target.z = _l.z; b.flight = b.t + _l.t; }
  }
}
function ground(sim, g, sp, b, dt) {
  roll(b, dt); point(b, dt); const a = 50 + b.p.z * sim.play.dir / YD; if (Math.abs(b.p.x) > FIELD.HALF_W) return out(sim, g, sp, a);
  if (a >= 100) return g.specialDead('touchback', b.p.z);
  if (a <= 0 && sp.blocked) return g.specialDead('rest', b.p.z);
  if (field(sim, g, sp, b)) return;
  if (hypot2(b.v.x, b.v.z) < 0.05 && !sp.blocked && !sp.touched && (sp.kind === 'punt' || (sp.rest = (sp.rest || 0) + dt) > 2.5)) g.specialDead('rest', b.p.z);
}
const out = (sim, g, sp, a) => { sim.emit('outOfBounds', { by: -1 }); g.specialDead('out', sim.ball.p.z); };

/** Hands in the way of a ball that has only just left the foot. */
function blocked(sim, sp, b) {
  for (const e of sim.players) {
    if (e.side !== 'D' || e.state !== 'up' || e.body) continue; const d = hypot2(b.p.x - e.p.x, b.p.z - e.p.z); if (d > (e.engaged ? 0.62 : 1.1)) continue; // an arm at full stretch reaches farther out and less high
    if (e.ai.leap === undefined) e.ai.leap = e.engaged ? sim.rng.phys.range(-0.35, 0.25) : sim.rng.phys.range(-0.05, 0.6);
    if (b.p.y > e.height * 1.28 + e.ai.leap + (e.act?.name === 'swat' && e.act.t < 0.35 ? 0.22 : 0) - Math.max(0, d - 0.5) * 0.8 || b.p.y < 0.3) continue;
    const r = sim.rng.phys, back = -sim.play.dir; sp.blocked = true; sp.free = true; sp.blockBy = e.id; startAct(e, 'swat', 0.55); b.kind = 'blocked'; b.v.z = back * r.range(-3, 7); b.v.x = r.normal(0, 3.5); b.v.y = r.range(1, 5); b.tumble = 16; b.curve = 0; b.cd = 0.45; b.t = 0; land(b, sim.env, _l); b.target.x = _l.x; b.target.z = _l.z; b.flight = _l.t; b.state = 'air';
    sim.emit('blocked', { by: e.id, on: sp.by, kick: sp.kind }); return true;
  }
  return false;
}

/** Whoever can get his hands on it. Returns true when the ball changed hands or died. */
function field(sim, g, sp, b) {
  const p = sim.play, r = sim.rng.phys, a = 50 + b.p.z * p.dir / YD, low = b.state === 'loose' || b.p.y < 0.6; let best = null, bd = 0.72;
  for (const e of sim.players) {
    if (e.state !== 'up' || e.body || !e.onField || (e.ai.triedAt ?? -9) > sim.t - 0.45) continue; const d = hypot2(b.p.x - e.p.x, b.p.z - e.p.z); if (d > 0.72 || b.p.y > e.height * 1.05) continue;
    if (e.side === 'O') { // the kickers: they may stop a punt, and recover a free kick once it has gone ten yards or been touched
      if (sp.kind === 'punt' && !sp.touched && !sp.blocked && (b.bounces === 0 || !low)) continue; if (isFreeKick(sp.kind) && !sp.touched && (a < sp0(p) + BOOK.onsideNear || b.bounces === 0)) continue; if (e.id === sp.by && b.t < 0.6) continue;
    } else if (e.ai.leaveIt && !e.ai.steered) continue;
    if (d < bd) { bd = d; best = e; }
  }
  if (!best) return false; const e = best;
  if (e.side === 'O') {
    if (sp.kind === 'punt' && !sp.touched && !sp.blocked) { if (sp.first === null) sp.first = a; b.v.x *= 0.1; b.v.z *= 0.1; g.specialDead('rest', b.p.z); sim.emit('downed', { by: e.id }); return true; }
    if (!r.chance(low ? 0.5 : 0.65)) { e.ai.triedAt = sim.t; b.v.x += r.normal(0, 2); b.v.z += r.normal(0, 2); return false; }
    sim.giveBall(e); e.ai.runner = true; sp.recovered = true; sp.stage = 'ret'; sim.emit('recover', { by: e.id });
    if (!sp.blocked) { g.specialDead('down', e.p.z, e); return true; } // a kick they recover is theirs, but they cannot run with it
    return true;
  }
  const rival = sim.players.some((o) => o.team !== e.team && o.state === 'up' && hypot2(o.p.x - e.p.x, o.p.z - e.p.z) < 1.3), hands = (e.rt.hands ?? 60) / 100, fast = hypot2(e.v.x, e.v.z) / 9;
  const miss = low ? 0.05 + 0.15 * (1 - hands) + (rival ? 0.2 : 0) + (sp.kind === 'onside' ? 0.13 : 0) : (0.006 + 0.035 * (1 - hands) + 0.02 * fast * fast) * (rival && !sp.fair ? 2.4 : 1) * (sim.env.ballGrip < 0.95 ? 2.2 : 1);
  if (!sp.blocked || a > sp0(p)) sp.touched = true; sp.free = true; // behind the line a blocked ball is anybody's, and touching it changes nothing (9-3-1)
  if (r.chance(miss)) { e.ai.triedAt = sim.t; sp.muff = true; sp.muffBy = e.id; b.state = 'air'; b.v.x = b.v.x * 0.1 + r.normal(0, 1.6); b.v.z = b.v.z * 0.1 + r.normal(0, 1.6); b.v.y = r.range(0.4, 2.4); b.curve = 0; b.cd = 0.45; b.tumble = 10; land(b, sim.env, _l); b.target.x = _l.x; b.target.z = _l.z; b.flight = b.t + _l.t; sim.emit('muff', { by: e.id }); return true; }
  sp.changed = true; if (sp.landed === null) sp.landed = a >= 100 ? 'end' : 'zone'; if (!low) startAct(e, 'catch', 0.45); sim.giveBall(e); e.ai.runner = true; e.ai.h = undefined; sp.stage = 'ret'; sp.retBy = e.id; sp.retFrom = a; sp.retAt = p.t; e.v.x *= 0.75; e.v.z *= 0.75;
  sim.emit('fielded', { by: e.id, fair: sp.fair }); if (sp.fair && !low) { g.specialDead('fair', e.p.z, e); return true; }
  if (isFreeKick(sp.kind)) g.clockRunning = true;
  return true;
}
const sp0 = (p) => 50 + p.losZ * p.dir / YD;

/** Once a tick after everything has moved: is it over? */
export function afterSpecial(g) {
  const sim = g.sim, p = sim.play, sp = p.special, c = sim.carrier();
  if (sp.good !== null && p.t > sp.doneAt + (sp.good ? 0.45 : 0.6)) return g.specialDead(sp.good ? 'good' : 'miss', sim.ball.p.z);
  if (p.t > 26) return g.specialDead(c ? 'down' : 'rest', c ? c.p.z : sim.ball.p.z, c);
  if (!c) return;
  if (Math.abs(c.p.x) > FIELD.HALF_W - 0.1) { sim.emit('outOfBounds', { by: c.id }); return g.specialDead('out', c.p.z, c); }
  const up = c.team === p.offTeam ? p.dir : -p.dir;
  if (c.p.z * up >= FIELD.GOAL_Z - 0.2 && (sp.away || sp.fake || c.team !== p.offTeam)) { return g.specialDead('touchdown', up * (FIELD.GOAL_Z + 0.01), c); }
  if (c.state === 'down') return g.specialDead('down', c.p.z, c);
  // nobody runs it out of the end zone with the touchback worth fifteen yards more than the average return
  if (sp.stage === 'ret' && c.id === sp.retBy && sp.retFrom >= 100 && !c.ai.steered && p.t - sp.retAt > 0.5 && 50 + c.p.z * p.dir / YD > 100) { startAct(c, 'hold', 1.4); return g.specialDead('touchback', c.p.z, c); }
}

/** What the interface needs for the kicking meter. */
export function meterModel(sim, out) {
  const sp = sim.play.special, g = sim.game, w = sim.env.wind || { x: 0, z: 0 }, dir = sim.play.dir, along = w.z * dir, across = -w.x * dir;
  out.stage = sp.step === 'done' ? 'accuracy' : sp.step === 'set' ? 'power' : sp.step; out.aim = sp.aim; out.power = sp.power; out.accuracy = sp.step === 'accuracy' ? sweepAt(g, sp) : sp.strike; out.type = sp.kind === 'onside' ? 'onside' : sp.kind; out.reach = sp.reach; out.need = sp.need;
  out.yards = isPlace(sp.kind) ? carry(sp.kind, sp.power, sp.leg, 3.4) : sp.kind === 'onside' ? 6 + 14 * sp.power : carry(sp.kind, sp.power, sp.leg);
  out.distance = sp.dist || Math.round(sp.need * sp.reach); out.wind = { mph: toMph(hypot2(w.x, w.z)), dir: Math.atan2(across, along) }; return out;
}
