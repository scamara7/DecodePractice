// The man with the ball, and the back who is about to get it.
//
// He looks down a fan of headings and asks of each: how far do I get before somebody has me? Free defenders run to cut
// him off, blocked ones are obstacles with arms, his own men are obstacles without. He takes the heading that is worth
// the most yards, pays for every turn with speed, and once he has nothing better he puts his pads down and goes forward.
import { clamp, clamp01, hypot2, headingOf, wrap } from '../../core/math.js';
import { YD, FIELD } from '../../core/units.js';
import { seek, hold, eyes } from './common.js';
import { startAct, speedOf } from '../../sim/player.js';
import { timeToCover } from '../../sim/move.js';
import { runnerMove, canMove, carryOf } from '../../sim/moves.js';
import { ride } from './options.js';

const _q = {}, _l = { r: 0, by: null, blocked: false };
const FAN = [0, 0.18, -0.18, 0.38, -0.38, 0.6, -0.6, 0.85, -0.85, 1.1, -1.1, 1.38, -1.38];

/** The last fifteen yards with nobody near him: he shows off, knees high and the ball held out (only the picture changes, not his speed). Whoever comes close ends it. */
export function prance(sim, c) {
  const up = c.team === sim.play.offTeam ? sim.play.dir : -sim.play.dir, left = FIELD.GOAL_Z - c.p.z * up, on = !!c.ai.strut;
  let free = c.state === 'up' && !c.act && (c.slot !== 'QB' || c.ai.runner) && left < 14 && speedOf(c) > (on ? 1.5 : 4.5);
  if (free) for (const e of sim.players) if (e.team !== c.team && e.onField && e.state !== 'down') { const dx = c.p.x - e.p.x, dz = c.p.z - e.p.z, d = hypot2(dx, dz); if (d < (on ? 2.4 : 3.6) + Math.max(0, ((e.v.x - c.v.x) * dx + (e.v.z - c.v.z) * dz) / (d || 1)) * 1.1) { free = false; break; } }
  c.ai.strut = free;
}

const WAIT = { draw: 0.85, power: 0.16, counter: 0.25, split: 0.14, sneak: 9 };
/** The way to the ball. look = what he shows: a real run, or a fake of one. Returns how far he is from the quarterback's hands. */
function mesh(sim, e, qb, look, hole) {
  const play = sim.play, scheme = look.scheme, wait = WAIT[scheme] ?? 0.1, s = -play.dir * Math.sign(hole || 1);
  if (scheme === 'sneak') { seek(e, qb.p.x, qb.p.z - play.dir * 1.1, 4); return 9; }            // he gets behind the pile and pushes
  if (play.t < wait) { if (scheme === 'counter' && play.t > 0.08) seek(e, e.p.x - s, e.p.z + play.dir * 0.25, 2.6); else hold(e, play.dir > 0 ? 0 : Math.PI); return 9; }
  // from the gun he crosses in front of the quarterback, from under centre he comes past him on the side of the run
  const gun = Math.abs(e.p.z - qb.p.z) < 1.4 && !e.ai.deep, across = !gun && scheme === 'counter', x = gun ? Math.sign(e.p.x - qb.p.x || -s) * 0.38 : across ? -0.2 * s : 0.42 * s, z = gun ? 0.42 : across ? 0.8 : 0.1; if (!gun) e.ai.deep = true; // after the false step he comes back across in front of him
  const d = seek(e, qb.p.x + x, qb.p.z + play.dir * z, scheme === 'outsideZone' ? 5.8 : across ? 5.8 : look.option ? 5.2 : 5.4);
  eyes(e, qb.p.x + s * 3, 1.3, qb.p.z + play.dir * 6); return d;
}
export function handoffBrain(sim, e) {
  const qb = sim.players[sim.play.qb], play = sim.play;
  if (play.off.scheme === 'toss') { const w = sim.toWorld((Math.sign(play.holeU) * 6.6) * YD, (sim.toPlay(0, play.losZ - play.dir * 5.4 * YD, _q).d), _q); seek(e, w.x, w.z, 99); eyes(e, qb.p.x, 1.5, qb.p.z); return; }
  const d = play.ride === undefined ? mesh(sim, e, qb, play.off, play.holeU) : 0;
  if (d < 0.85 && qb.hasBall) {
    if (play.off.option && ride(sim, e, qb)) return;
    sim.giveBall(e); take(e, play.holeU);
    startAct(e, 'takeHandoff', 0.4); startAct(qb, 'handoff', 0.5);
    sim.emit('handoff', { by: qb.id, to: e.id });
  }
}
/** He has it: which hole, which arm. */
export function take(e, hole) { e.ai.runner = true; e.ai.aim = hole; carryOf(e).side = carryOf(e).want = hole > 0 ? 'R' : 'L'; }
/** Play action: everything about the run except the ball. Afterwards he looks for somebody to block, or goes out for a pass. */
export function fakeBrain(sim, e) {
  const play = sim.play, qb = sim.players[play.qb], hole = play.off.pa.hole * (play.flip ? -1 : 1);
  if (play.faked === undefined) { const d = mesh(sim, e, qb, play.off.pa, hole); if (d < 0.95) { play.faked = play.t; startAct(e, 'takeHandoff', 0.4); startAct(qb, 'handoff', 0.5); sim.emit('fake', { by: qb.id, to: e.id }); } return true; }
  if (play.t > play.faked + 0.55) return false;
  const w = sim.toWorld(hole * YD, -0.4 * YD, _q); seek(e, w.x, w.z, 5.6); e.cmd.low = 0.6; return true;
}

/**
 * The field as he sees it: a moment old, and carried on in his head. A lineman who has just torn himself loose is still
 * blocked as far as he knows, which is how backs get caught behind the line.
 */
const row = () => Array.from({ length: 22 }, () => ({ id: 0, team: 0, p: { x: 0, z: 0 }, v: { x: 0, z: 0 }, engaged: false, state: 'up', ph: null, mass: 0, on: false }));
function asSeen(sim, e, dir) {
  const a = e.ai, S = a.film || (a.film = { n: 0, rec: [row(), row(), row()], view: row(), near: [] }), now = S.rec[S.n % 3];
  for (let i = 0; i < 22; i++) { const d = sim.players[i], r = now[i]; r.p.x = d.p.x; r.p.z = d.p.z; r.v.x = d.v.x; r.v.z = d.v.z; r.engaged = !!d.engaged; r.state = d.state; r.on = d !== e && d.onField && d.state !== 'down' && !(d.body && d.state === 'falling' && d.team === e.team); }
  const back = Math.min(S.n, (e.rt.awareness ?? 70) > 84 ? 1 : 2), old = S.rec[(S.n + 3 - back) % 3], t = back * 0.1, near = S.near; S.n++; near.length = 0;
  for (let i = 0; i < 22; i++) {
    const o = old[i], d = sim.players[i], r = S.view[i]; if (!o.on || !now[i].on) continue;
    r.id = d.id; r.team = d.team; r.ph = d.ph; r.mass = d.mass; r.engaged = o.engaged; r.state = o.state; r.v.x = o.v.x; r.v.z = o.v.z; r.p.x = o.p.x + o.v.x * t; r.p.z = o.p.z + o.v.z * t;
    const dx = r.p.x - e.p.x, dz = r.p.z - e.p.z; if (dx * dx + dz * dz < 260 && dz * dir > -7) near.push(r);
  }
  return near;
}

/** How far he gets on heading h. Fills _l and returns metres to the first man who has him. */
function look(sim, e, h, near, most) {
  const hx = Math.sin(h), hz = Math.cos(h), v0 = Math.max(1.2, e.v.x * hx + e.v.z * hz); let r = 0.6; _l.by = null; _l.blocked = false;
  for (; r <= most; r += r < 4 ? 0.7 : 1.3) {
    const x = e.p.x + hx * r, z = e.p.z + hz * r, t = timeToCover(e, r, v0); if (Math.abs(x) > FIELD.HALF_W - 0.4) { _l.by = null; _l.blocked = false; return r - 0.4; }
    for (const d of near) {
      if (d.team === e.team) { // a friend in the way: only if he is still going to be there
        const k = Math.min(t, 0.6), ox = d.p.x + d.v.x * k - x, oz = d.p.z + d.v.z * k - z; if (r < 3 && ox * ox + oz * oz < 0.30) { _l.by = null; _l.blocked = true; return r; }
        continue;
      }
      if (d.engaged || d.state !== 'up') { const k = Math.min(t, 0.45), ox = d.p.x + d.v.x * k - x, oz = d.p.z + d.v.z * k - z, reach = d.engaged ? 0.92 + 0.35 * clamp01(t - 0.5) : 0.6; if (ox * ox + oz * oz < reach * reach) { _l.by = d; _l.blocked = true; return r; } continue; }
      const ox = x - d.p.x - d.v.x * 0.18, oz = z - d.p.z - d.v.z * 0.18, D = Math.sqrt(ox * ox + oz * oz) - 0.95;
      if (D < 0 || D / (d.ph.vmax * 0.84) + 0.20 < t) { _l.by = d; return r; }
    }
  }
  return most;
}

/** The man with the ball. */
export function carrierBrain(sim, e, dt) {
  const play = sim.play, dir = e.team === play.offTeam ? play.dir : -play.dir, a = e.ai, face = headingOf(0, dir), s0 = speedOf(e);
  if (!a.next || sim.t > a.next) {
    a.next = sim.t + 0.1; const near = asSeen(sim, e, dir);
    const cur = s0 > 1 ? headingOf(e.v.x, e.v.z) : face, behind = (e.p.z - play.losZ) * dir < 0.3 && a.aim !== undefined && e.team === play.offTeam, togo = Math.abs(dir * FIELD.GOAL_Z - e.p.z);
    let best = -1e9, bh = a.h ?? face, br = 0, by = null, blocked = false;
    for (const f of FAN) {
      const h = face + f, r = look(sim, e, h, near, 15), gain = Math.min(r * Math.cos(f), togo + 2), who = _l.by;
      let v = gain + (r >= 15 ? 1.5 : 0) + 1.1 * Math.cos(f) - 0.62 * Math.abs(wrap(h - cur)) * (0.4 + s0 * 0.22) + (a.h !== undefined && Math.abs(wrap(h - a.h)) < 0.1 ? 0.35 : 0);
      if (_l.blocked) v += 0.5 * Math.cos(f);                                          // an arm from a blocked man is not a tackle yet
      if (behind) { const p = sim.toWorld(a.aim * YD, 1.2 * YD, _q); v -= 1.25 * Math.abs(wrap(h - headingOf(p.x - e.p.x, p.z - e.p.z))) * clamp01(2.4 - play.t); }
      if (v > best) { best = v; bh = h; br = r; by = who; blocked = _l.blocked; }
    }
    a.h = bh; a.free = br; a.wall = by;
    if (sim.settings.user !== e.team || sim.settings.auto) moves(sim, e, dir, near, br, by, blocked, togo);
  }
  const v = e.ph.vmax; e.cmd.x = Math.sin(a.h) * v; e.cmd.z = Math.cos(a.h) * v; e.cmd.yaw = null; e.cmd.sprint = 1;
  // patience behind the line: let the blocks form, then go
  if ((e.p.z - play.losZ) * dir < -1.2 && e.team === play.offTeam && a.aim !== undefined && a.free < 1.8 && play.t < 1.5) { e.cmd.x *= 0.78; e.cmd.z *= 0.78; }
  if (a.free < 1.6 && a.wall) e.cmd.low = 0.9;
  eyes(e, e.p.x + e.cmd.x * 2, 1.5, e.p.z + e.cmd.z * 2);
}

/** What he does about the man in front of him. One answer per man, and it costs him if it is the wrong one. */
function moves(sim, e, dir, near, free, by, blocked, togo) {
  const a = e.ai, rt = e.rt; if ((a.moved ?? -9) > sim.t - 0.9 || e.holds && e.holds.length) return;
  let d = null, best = 0.55; const s = speedOf(e);
  for (const q of near) { if (q.team === e.team || q.engaged || q.state !== 'up') continue; const dx = q.p.x - e.p.x, dz = q.p.z - e.p.z, D = hypot2(dx, dz), close = -((q.v.x - e.v.x) * dx + (q.v.z - e.v.z) * dz) / (D || 1), t = (D - 0.8) / Math.max(1, close); if (close > 1 && t < best) { best = t; d = q; } }
  const c = carryOf(e); c.cover = near.some((q) => q.team !== e.team && hypot2(q.p.x - e.p.x, q.p.z - e.p.z) < 1.8) ? 0.7 : 0;
  if (!d) return; const r = sim.rng.ai, fx = e.v.x / (s || 1), fz = e.v.z / (s || 1), dx = d.p.x - e.p.x, dz = d.p.z - e.p.z, D = hypot2(dx, dz) || 1, ahead = (dx * fx + dz * fz) / D, side = Math.sign(dx * fz - dz * fx) || 1; // side: +1 he is on my left
  a.moved = sim.t;
  if (e.slot === 'QB' && !a.sneak && (e.p.z - sim.play.losZ) * dir > 0 && togo > 3) { runnerMove(sim, e, 'slide'); return; }
  if (togo < 2.2 && r.chance(0.75)) { runnerMove(sim, e, 'dive'); return; }
  const agile = ((rt.elusive ?? rt.agility ?? 65) - 40) / 60, power = ((rt.trucking ?? 60) - 40) / 60, w = { juke: ahead > 0.75 && s > 3 ? 0.25 + 1.2 * agile : 0, spin: ahead > 0.4 && s > 3 ? 0.08 + 0.35 * agile : 0, stiffarm: ahead < 0.88 && s > 3.5 ? 0.8 * ((rt.stiffArm ?? 65) - 35) / 60 : 0, truck: ahead > 0.72 ? 0.2 + 1.1 * power * clamp(e.mass / d.mass, 0.7, 1.3) : 0, none: 0.9 };
  const keys = Object.keys(w), pick = r.weighted(keys, keys.map((k) => w[k])); if (pick === 'none' || !canMove(e, pick)) return;
  runnerMove(sim, e, pick, { side: -side, on: d.id });
}
