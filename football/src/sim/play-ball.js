// The ball's life during a play: held, thrown, caught, tipped, loose.
import { flyBall, solveThrow, predictBall } from './ball.js';
import { TICK, FIELD } from '../core/units.js';
import { TIMES } from '../anim/action-times.js';
import { clamp, clamp01, headingOf, hypot2 } from '../core/math.js';
import { setState, startAct } from './player.js';
import { carryOf } from './moves.js';
import { take } from '../football/ai/carrier.js';
import { scramble } from './loose.js';

const _p = { x: 0, y: 0, z: 0 }, NOT_ELIGIBLE = new Set(['LT', 'LG', 'C', 'RG', 'RT']);

/** Release a pass from e toward a world point. speed m/s, loft 0..1. The error is already in the target. */
export function throwBall(sim, e, target, speed, { loft = 0, to = -1, kind = 'pass', wobble = 0 } = {}) {
  const b = sim.ball, from = { x: b.p.x, y: kind === 'pass' ? e.p.y + e.height * 1.12 : b.p.y, z: b.p.z }; b.p.y = from.y; // over the top, not from the chest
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
  const arm = e.carry && e.carry.side === 'L' ? 0.2 : -0.2, fwd = passing ? 0.18 : 0.14, side = passing ? -0.16 : arm, up = passing ? h * 0.82 : h * 0.62;
  // character's left is (cos, -sin) in (x, z)
  out.x = e.p.x + s * fwd + c * side; out.z = e.p.z + c * fwd - s * side; out.y = e.p.y + up;
  return out;
}

import { stepKickBall } from '../football/special.js';
export function stepBall(sim, dt) {
  if (sim.play.special && stepKickBall(sim, dt)) return;
  const b = sim.ball;
  if (b.state === 'held') {
    dropArms(sim);
    holdPoint(sim.players[b.holder], b.p);
    return;
  }
  if (b.state === 'dead') return;
  if (b.state !== 'air' || b.touched) dropArms(sim);
  const hit = flyBall(b, dt, sim.env);
  if (b.state === 'air') {
    if (hit === 'ground') {
      if (b.kind === 'pass') { sim.emit('incomplete', { x: b.p.x, z: b.p.z }); b.state = 'loose'; return; }
      sim.emit('bounce', { x: b.p.x, z: b.p.z, speed: hypot2(b.v.x, b.v.z) });
      if (b.kind !== 'snap') { b.state = 'loose'; if (b.kind === 'pitch') { b.kind = 'fumble'; b.live = true; sim.emit('fumble', { by: b.from, forced: -1 }); } }
    } else { readyHands(sim); goUp(sim); tryCatch(sim); }
  } else if (b.state === 'loose') scramble(sim);
}

const LEAD = 0.12, LEAP = 0.30, STRETCH = 0.32;        // seconds before the ball: hands up, off the ground, flat out
const TIMELY = 0.5;                                    // a defender the player steers has been told to go for it so shortly before it was there: well timed
function dropArms(sim) { for (const d of sim.players) if (d.ai.arm) { d.ai.arm = false; d.hands.L.w = d.hands.R.w = 0; } }
/** The man it is thrown to gets his hands to where the ball will be, just before it is there. Shows; decides nothing. */
function readyHands(sim) {
  const b = sim.ball, e = b.to >= 0 && (b.kind === 'pass' || b.kind === 'pitch') && !b.touched ? sim.players[b.to] : null; if (!e || !e.onField || e.state !== 'up' && !(e.act && e.act.early) || e.body || e.engaged) return;
  const rx = b.p.x - e.p.x, rz = b.p.z - e.p.z, ux = b.v.x - e.v.x, uz = b.v.z - e.v.z, uu = ux * ux + uz * uz, t = uu > 0.5 ? -(rx * ux + rz * uz) / uu : -1; if (t < 0 || t > 0.34) return;
  const high = e.ai.catchMode === 'high' || e.p.y + e.height * 1.12 < b.p.y + b.v.y * t - 4.905 * t * t;
  predictBall(b, t, _p); const ox = _p.x - e.p.x - e.v.x * t, oz = _p.z - e.p.z - e.v.z * t, y = _p.y - e.p.y, h = e.height;
  // out of reach of a man who stays on his feet, but not of one who throws himself after it
  const off = Math.sqrt(ox * ox + oz * oz);
  if (!e.act && b.kind === 'pass' && t <= STRETCH && t > 0.14 && off > 0.84 && off < 1.9 && y > 0.1 && y < h * 0.98 && hypot2(e.v.x, e.v.z) > 2.4 && ox * e.v.x + oz * e.v.z > -0.25 * off * hypot2(e.v.x, e.v.z)) {
    const dv = Math.min(3.4, (off - 0.62) / t); e.v.x += ox / off * dv; e.v.z += oz / off * dv; e.v.y = 1.25; e.p.y = 0.001; setState(e, 'air'); e.flat = true; e.cmd.yaw = null;
    startAct(e, 'diveCatch', TIMES.diveCatch.dur, { early: true }); e.act.t = Math.max(0, TIMES.diveCatch.contact - t); e.yaw = headingOf(e.v.x, e.v.z);
  }
  through(sim, b, t);
  if (!e.act && t <= (high ? LEAP : LEAD) + 0.009 && ox * ox + oz * oz < 0.72 && y > h * 0.12 && y < e.ph.reach + 0.55) {
    const s = Math.sin(e.yaw), c = Math.cos(e.yaw), left = ox * c - oz * s, from = (b.v.x * s + b.v.z * c) / (hypot2(b.v.x, b.v.z) || 1), ve = hypot2(e.v.x, e.v.z), out = Math.abs(e.p.x + e.v.x * 0.3), side = left > 0 ? 'L' : 'R';
    const clip = high ? 'jumpCatch' : out > FIELD.HALF_W - 1.5 && e.v.x * e.p.x > 0 && ve > 2 ? 'catchToe' : y < h * 0.42 ? 'catchLow' : from > 0.55 && ve > 3 ? 'catchOver' : Math.abs(left) > 0.42 && y > h * 0.5 ? 'catchOne' : 'catch';
    startAct(e, high ? 'jumpCatch' : 'catch', high ? 0.75 : TIMES[clip].dur, { clip, side: clip === 'catchToe' ? (e.v.x * c > 0 ? 'L' : 'R') : side, early: true });
  }
  const a = e.act; if (a && !a.early) return; const dive = a && a.name === 'diveCatch';
  // each palm on its side of the ball, and never behind his own shoulders
  const s = Math.sin(e.yaw), c = Math.cos(e.yaw), reach = dive ? 1.4 : 0.75, left = clamp(ox * c - oz * s, -reach, reach), ahead = Math.max(0.24, ox * s + oz * c), one = !!a && a.clip === 'catchOne', g = one ? 0 : 0.085, w = clamp01((0.27 - t) / 0.12) * (off < 1.3 || dive ? 1 : 0), px = e.p.x + left * c + ahead * s, pz = e.p.z + ahead * c - left * s;
  for (let k = 1; k > -2; k -= 2) { const H = k > 0 ? e.hands.L : e.hands.R; H.x = px + c * g * k; H.z = pz - s * g * k; H.y = _p.y; H.w = one && (a.side === 'L') !== (k > 0) ? 0 : w; }
}

/** The defender the player has sent after the ball goes up for it in time to be there with it. */
function goUp(sim) {
  const b = sim.ball; if (b.kind !== 'pass' || b.touched) return; for (const d of sim.players) {
    const how = d.ai.ballMode; if (!how || d.team === sim.play.offTeam || d.act || !d.onField || d.state !== 'up' || d.body || d.engaged || d.lunge) continue; const lead = how === 'swat' ? TIMES.swat.contact : LEAP;
    predictBall(b, lead, _p); const x = _p.x - d.p.x - d.v.x * lead, z = _p.z - d.p.z - d.v.z * lead; if (x * x + z * z > 0.72 || _p.y > d.ph.reach + 0.6 || _p.y < d.height * 0.4) continue;
    const high = _p.y > d.height * 0.95; d.cmd.yaw = null; startAct(d, how === 'swat' ? 'swat' : high ? 'jumpCatch' : 'catch', how === 'swat' ? 0.55 : high ? 0.75 : 0.45, { early: true }); if (!high && how !== 'swat') d.act.t = 0;
  }
}

/** Whoever covers him gets an arm in between: over the shoulder, through the hands, at whatever he can reach. Shows; decides nothing. */
function through(sim, b, t) {
  if (t > 0.24) return; for (const d of sim.players) {
    if (d.team === sim.play.offTeam || !d.onField || d.state !== 'up' || d.body || d.engaged || d.lunge || (d.ai.seeBall !== undefined && sim.t < d.ai.seeBall)) continue;
    const x = _p.x - d.p.x - d.v.x * t, z = _p.z - d.p.z - d.v.z * t; if (x * x + z * z > 1.35 || _p.y > d.ph.reach + 0.2) continue;
    const s = Math.sin(d.yaw), c = Math.cos(d.yaw); if (x * s + z * c < -0.1) continue; const H = x * c - z * s > 0 ? d.hands.L : d.hands.R; H.x = d.p.x + x; H.y = _p.y; H.z = d.p.z + z; H.w = clamp01((0.24 - t) / 0.1); d.ai.arm = true;
  }
}

/** Anyone whose hands can reach the ball gets one honest chance as it passes. */
function tryCatch(sim) {
  const b = sim.ball, rng = sim.rng.phys;
  if (b.kind === 'pitch') { const r = b.to >= 0 ? sim.players[b.to] : null; if (r && r.state === 'up' && b.t > 0.15 && hypot2(b.p.x - r.p.x, b.p.z - r.p.z) < 0.7 && b.p.y > 0.4 && b.p.y < 2.2) { sim.giveBall(r); take(r, sim.play.holeU); startAct(r, 'catch', 0.4); sim.emit('handoff', { by: b.from, to: r.id, pitch: true }); } return; }
  if (b.t < 0.12) return;
  const near = [];
  for (const e of sim.players) {
    if (!e.onField || e.state === 'down' || e.id === b.from || (e.ai.triedAt !== undefined && sim.t - e.ai.triedAt < 0.5)) continue;
    if ((b.t < 0.45 || (b.p.z - sim.play.losZ) * sim.play.dir < 0) && e.team !== sim.play.offTeam && e.assign && e.assign.do === 'rush') { if (e.ai.batted) continue; e.ai.batted = !rng.chance(0.045); if (e.ai.batted) continue; } // hands up in the lane: rare
    if (e.team === sim.play.offTeam && NOT_ELIGIBLE.has(e.slot) && (b.p.y > e.p.y + e.height - 0.05 || hypot2(b.p.x - e.p.x, b.p.z - e.p.z) > 0.3)) continue; // his own linemen have their hands full and the ball goes over them
    const chest = e.p.y + e.height * 0.75;
    const dx = b.p.x - e.p.x, dz = b.p.z - e.p.z, dy = b.p.y - chest;
    const d = Math.sqrt(dx * dx + dz * dz);
    const flat = e.act && e.act.name === 'diveCatch' ? 0.34 : e.act && e.act.early ? 0.06 : 0, up = e.ai.catchMode === 'high' || e.ai.ballMode ? 0.4 : 0; if (d < 0.75 + flat + (e.ai.ballMode === 'swat' ? 0.18 : 0) && dy < e.ph.reach - e.height * 0.75 + 0.15 + up && dy > -e.height * 0.6) near.push({ e, d });
  }
  if (!near.length) return;
  near.sort((p, q) => p.d - q.d);
  const n = near[0], e = n.e, offense = e.team === sim.play.offTeam;
  // wait for the closest approach before resolving
  predictBall(b, TICK, _p);
  if (Math.hypot(_p.x - e.p.x, _p.z - e.p.z) < n.d && n.d > 0.25) return;
  e.ai.triedAt = sim.t;
  let rival = null, crowd = 0; for (const o of sim.players) { if (o.team === e.team || !o.onField || o.state === 'down') continue; const q = clamp01((1.5 - Math.hypot(o.p.x - b.p.x, o.p.z - b.p.z)) / 0.6) * (o.ai.seeBall === undefined || sim.t > o.ai.seeBall ? 1 : 0.55); if (q <= 0) continue; if (!rival || q > crowd) rival = o; crowd = Math.max(crowd, q) + 0.4 * Math.min(crowd, q); }
  const contested = crowd > 0.3; crowd = Math.min(1.35, crowd);
  const hands = (e.rt.hands ?? (offense ? 55 : 45)) / 100, dive = !!e.act && e.act.name === 'diveCatch', wide = dive ? clamp((n.d - 0.55) / 0.5, 0, 1) : clamp((n.d - 0.38) / 0.4, 0, 1), fast = clamp01((hypot2(b.v.x, b.v.z) - 19) / 9), aware = e.ai.seeBall === undefined || sim.t - e.ai.seeBall > 0.32; let p;
  // a receiver has been waiting for it all play; a defender mostly gets there late, in a bad position, with worse hands. In the end zone there is no run after the catch to fear: whoever is with him goes for his hands
  if (offense) p = 0.90 + 0.07 * hands - 0.30 * wide - 0.05 * fast - crowd * (0.78 - 0.30 * ((e.rt.contested ?? 60) / 100)) * (Math.abs(b.p.z) > FIELD.GOAL_Z - 1 ? 1.5 : 1) - (b.to !== e.id ? 0.08 : 0);
  else p = (0.09 + 0.37 * hands * hands) * (aware ? 1 : 0.12) * (contested ? 0.7 : 1.15) * (1 - 0.6 * wide) * (1 - 0.3 * fast);
  // what the user asked for: hands and body around it, over everybody's head, or in stride
  const how = e.ai.catchMode, want = e.ai.ballMode; if (offense && how) p += how === 'secure' ? (contested ? 0.09 : 0.04) : how === 'high' ? (contested ? 0.15 : -0.05) : -0.05 - 0.1 * wide;
  const timed = want && sim.t - (e.ai.ballAt ?? -9) < TIMELY; if (!offense && want) p = want === 'pick' ? Math.min(0.8, p * (timed ? 1.9 : 1.35) + (timed ? 0.08 : 0.03)) : 0.015;
  if (dive) p *= 0.60; if (b.touched) p *= 0.6; if (offense && NOT_ELIGIBLE.has(e.slot)) p = 0;
  if (rng.chance(clamp01(p))) {
    // reaching back or down for it costs him stride, running under it hardly any
    const vb = hypot2(b.v.x, b.v.z) || 1, ve = hypot2(e.v.x, e.v.z) || 1, along = (b.v.x * e.v.x + b.v.z * e.v.z) / (vb * ve), keep = how === 'secure' ? 0.62 : how === 'high' ? 0.55 : clamp(0.80 + 0.17 * along - 0.12 * wide + (how === 'run' ? 0.08 : 0), 0.6, 0.985); if (how === 'secure') carryOf(e).cover = 1; e.v.x *= keep; e.v.z *= keep;
      e.tuck = how === 'secure' ? 0.6 : how === 'run' ? 0.28 : 0.45;
    if (!(e.act && e.act.early)) { startAct(e, how === 'high' ? 'jumpCatch' : 'catch', how === 'high' ? 0.75 : 0.45); e.act.t = how === 'high' ? 0.28 : 0.1; }
    e.hands.L.w = e.hands.R.w = 0; e.act.got = e.act.t; sim.giveBall(e); e.ai.steered = false;
    if (Math.abs(e.p.z) > FIELD.END_Z || Math.abs(e.p.x) > FIELD.HALF_W + (e.act.clip === 'catchToe' ? 0.25 : 0)) return sim.emit('incomplete', { x: e.p.x, z: e.p.z, by: e.id, out: true }); // a fine catch, and nobody's: he was over the line
    e.ai.runner = true;
    sim.emit(offense ? 'catch' : 'intercept', { by: e.id, contested });
  } else {
    if (!offense && want === 'pick' && rng.chance(timed ? 0.25 : 0.5)) return; // he went for the ball and got nothing: it goes through to the receiver
    const drop = offense && !contested; sim.emit(drop ? 'drop' : 'breakup', { by: offense && contested ? rival.id : e.id }); if (!offense) { if (!(e.act && e.act.early && e.act.name === 'swat')) startAct(e, 'swat', 0.55); } else { if (!e.flat) startAct(e, 'drop', 1.8); e.hands.L.w = e.hands.R.w = 0; } // (whoever has thrown himself after it still has to come down)
    b.touched = true;
    b.v.x = b.v.x * 0.25 + rng.normal(0, 1.5); b.v.z = b.v.z * 0.25 + rng.normal(0, 1.5); b.v.y = rng.chance(offense && contested ? 0.42 : 0.3) ? rng.range(1, 4.2) : rng.range(-4, -1); // most of them go down, some go up, and then it is anybody's ball
    b.cd = 0.45; b.tumble = 12;
  }
}
