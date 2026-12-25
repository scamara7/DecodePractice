// Coverage: man, zone with eyes on the quarterback, and what everyone does when the ball is thrown.
//
// One idea runs through all of it: a defender does not run to a spot, he keeps a relation to a man or an area that is
// itself moving. So he matches speed first and closes the gap second. What he matches is what he saw a moment ago.
import { clamp, clamp01, hypot2, lerp, headingOf } from '../../core/math.js';
import { YD, FIELD } from '../../core/units.js';
import { ZONES } from '../playbook/index.js';
import { hold, yawTo, eyes, seek } from './common.js';
import { playBall } from './receivers.js';
import { timeToCover } from '../../sim/move.js';
import { speedOf } from '../../sim/player.js';

const _q = {}, _w = {};

export function coverBrain(sim, e, dt) {
  const as = e.assign;
  if (as.do === 'man') return manCover(sim, e, sim.slot(as.on));
  zone(sim, e, as);
}

/** Move with a moving point: its velocity plus a pull toward it. Faces the ball while he can, turns and runs when he must. */
function match(e, x, z, vx, vz, pull, top, faceX, faceZ) {
  let cx = vx + (x - e.p.x) * pull, cz = vz + (z - e.p.z) * pull; const s = hypot2(cx, cz), m = Math.min(top, e.ph.vmax); if (s > m) { cx *= m / s; cz *= m / s; }
  e.cmd.x = cx; e.cmd.z = cz; e.cmd.sprint = 1; e.cmd.yaw = Math.min(s, m) < 5.4 ? headingOf(faceX - e.p.x, faceZ - e.p.z) : null;
}

const play_t = (sim) => sim.play.t;
function manCover(sim, e, r) {
  if (!r) return hold(e);
  const a = e.ai, skill = (e.rt.manCover ?? 70) / 100, qb = sim.players[sim.play.qb], dir = sim.play.dir;
  // he reacts to what the receiver did a moment ago, and guesses that he keeps doing it
  const lag = lerp(0.27, 0.11, skill), H = a.hist || (a.hist = new Float64Array(4 * 24)), n = a.hn = (a.hn ?? -1) + 1, o = (n % 24) * 4; H[o] = r.p.x; H[o + 1] = r.p.z; H[o + 2] = r.v.x; H[o + 3] = r.v.z;
  const k = Math.max(0, n - Math.round(lag * 60)), q = (k % 24) * 4, t = (n - k) / 60, vx = H[q + 2], vz = H[q + 3], x = H[q] + vx * t, z = H[q + 1] + vz * t;
  if (r.slot === 'RB' && (r.p.z - sim.play.losZ) * dir < -0.5) { // stay square until the back declares
    const run = clamp01((Math.abs(vx) - 2) / 3), p = sim.toWorld(sim.toPlay(r.p.x, r.p.z, _q).u, lerp(4, 2.2, run) * YD, _w); eyes(e, r.p.x, 1.4, r.p.z); return match(e, p.x + vx * 0.4 * run, p.z, vx * (0.7 + 0.3 * run), 0, 1.8, run > 0.4 ? 99 : 5.5, r.p.x, r.p.z);
  }
  const cov = sim.play.cov, over = (e.p.z - z) * dir - (cov === 'over' ? 1.2 : 0), down = vz * dir, inside = Math.sign(sim.play.ballX - r.p.x || 1), dist = hypot2(x - e.p.x, z - e.p.z);
  if (over > 1.3 && (down > 2.4 || sim.play.t < 0.45)) { // cushion: give ground so that both arrive at the same speed when it is gone
    // up close he opens his hips and runs at once, from depth he can afford to backpedal and look
    const near = over < 4.6, give = near ? Math.max(down + 1.5 * clamp01(1 - (over - 1.3) / 2.4), play_t(sim) > 0.18 ? 3.0 : 0.6) * clamp(1.5 - over * 0.12, 0.6, 1.2) : down * clamp(1.28 - (over - 1.3) * 0.17, 0.12, 1.1), side = x + inside * 0.55 - e.p.x;
    e.cmd.x = clamp(vx * 0.75 + side * 1.5, -5, 5); e.cmd.z = dir * Math.max(0, give); e.cmd.sprint = 1; e.cmd.yaw = !near && give < 5.2 ? headingOf(r.p.x - e.p.x, r.p.z - e.p.z) : null;
  } else match(e, x + inside * 0.35, z + dir * (cov === 'over' ? 1.4 : cov === 'under' ? -0.7 : 0.25), vx, vz, dist < 1.6 ? 2.6 : 3.4, 99, r.p.x, r.p.z);
  // hands on him in the first five yards: a push that costs him his start, if it lands
  if (!a.jam && over > -0.2 && dist < 1.25 && sim.play.t < 1.4 && (r.p.z - sim.play.losZ) * dir < 5 * YD) {
    a.jam = true; const edge = (e.rt.press ?? e.rt.manCover ?? 70) / 100 - (r.rt.release ?? 70) / 100, J = Math.max(0, sim.rng.phys.normal(62 + 130 * edge, 28)), s = hypot2(r.v.x, r.v.z) || 1; r.v.x -= r.v.x / s * J / r.mass; r.v.z -= r.v.z / s * J / r.mass; r.v.x += -inside * J * 0.35 / r.mass; if (J > 40) sim.emit('jam', { by: e.id, on: r.id });
  }
  const look = dist < 1.4 && sim.play.t > 1.7; eyes(e, look ? qb.p.x : r.p.x, 1.4, look ? qb.p.z : r.p.z);
}

function zone(sim, e, as) {
  const Z = ZONES[as.zone], play = sim.play, qb = sim.players[play.qb], dir = play.dir, u0 = Z.u * (as.side || 1), iq = (e.rt.zoneCover ?? 70) / 100, me = sim.toPlay(e.p.x, e.p.z, _w), md = me.d / YD, mu = me.u / YD;
  let u = u0, d = Z.d, fu = 0, fd = 0;
  if (Z.deep) {
    // nobody gets behind him: count everyone who is, or soon will be, in his part of the field and going up it
    let top = -9, su = 0, sw = 0, tv = 0, man = null;
    for (const r of sim.offense()) {
      if (!r.ai.legs || r.state !== 'up') continue; const p = sim.toPlay(r.p.x, r.p.z, _q), pu = p.u / YD, pd = p.d / YD, vd = r.v.z * dir / YD, vu = -r.v.x * dir / YD, au = pu + vu * 0.7, ad = pd + Math.max(0, vd) * 0.8;
      const off = Math.max(0, Math.abs(au - u0) - Z.w); if (off > 6 || ad < 6) continue;
      // the one who can get deepest counts most: twice as much for every three yards
      const w = clamp01(1 - off / 6) * clamp01((ad - 6) / 7) * (vd > 3 ? 1 : 0.4) * Math.pow(2, (ad - 18) / 3); if (w < 0.02) continue;
      su += au * w; sw += w; if (w > top) { top = w; tv = vd; man = { u: pu, d: pd, vu, vd }; }
    }
    if (man) { u = lerp(u0, su / sw, 0.85); d = Math.max(Z.match ? 9 : Z.d - 4, man.d + (Z.match ? 1.6 : 3.4) - 0.25 * Math.max(0, play.t - 2.6)); fd = Math.max(0, tv) * (man.d > md - 7 ? 1 : clamp01(1.5 - (md - man.d) * 0.1)); fu = man.vu * 0.7; }
    else d = clamp(md + (play.t < 1.2 ? 2 : 0), Z.match ? 9.5 : 11.5, Z.d - 4);   // nothing going up his part of the field: sit where he can see it all
  } else {
    let best = null, bs = -1e9;
    for (const r of sim.offense()) {
      if (!r.ai.legs || r.state !== 'up') continue; const vu = -r.v.x * dir / YD, vd = r.v.z * dir / YD, p = sim.toPlay(r.p.x, r.p.z, _q), pu = p.u / YD + vu * 0.45, pd = p.d / YD + vd * 0.45, off = Math.max(0, Math.abs(pu - u0) - Z.w);
      const s = (pd > Z.d + 9 ? -4 : 1.5 - Math.abs(pd - Z.d) * 0.10) - off * 0.75; if (off < 5 && s > bs) { bs = s; best = { u: pu, d: pd, vu, vd }; }
    }
    if (best) {
      const go = best.vd > 5 && best.d < 17, tight = go ? 0.8 : lerp(0.45, 0.72, iq); u = lerp(u0, clamp(best.u, u0 - Z.w - 1, u0 + Z.w + 1), tight); fu = best.vu * tight * 0.8;
      // carry a man who runs straight through his zone, otherwise sit on top of the shortest throw
      if (go) { d = Math.max(Z.d, best.d + 0.8); fd = best.vd * clamp01((best.d - md + 5) / 5); } else d = clamp(lerp(Z.d, best.d - 0.3, 0.5), 2.5, Z.d + 4);
    }
    if (play.t < 0.9 && md < Z.d - 1) fd = Math.max(fd, 2.4);
  }
  // the quarterback's eyes pull underneath defenders toward the man he stares at, and move the deep ones a little
  const f = sim.players[play.focus];
  if (f && play.t > 0.6 && !Z.match) { const p = sim.toPlay(f.p.x, f.p.z, _q), pull = clamp01(play.focusT / 1.1) * (Z.deep ? 0.20 : 0.42) * (0.6 + 0.4 * iq); u += clamp(p.u / YD - u, -Z.w, Z.w) * pull; }
  // a pump fake at somebody in his area: he takes the step he should not
  const fake = play.pump, F = fake && play.t - fake.t < 0.55 ? sim.players[fake.to] : null; if (F) { const p = sim.toPlay(F.p.x, F.p.z, _q), near = Math.abs(p.u / YD - u) < 13; if (near) { const bite = 0.75 - 0.5 * iq; d -= Z.deep ? 5 * bite : 0; u += clamp(p.u / YD - u, -4, 4) * bite; fd *= 1 - bite; } }
  if (play.cov === 'over' && Z.deep) d += 2; else if (play.cov === 'under' && !Z.deep) d -= 2;
  const w = sim.toWorld(u * YD, d * YD, _w); w.x = clamp(w.x, -FIELD.HALF_W + 1, FIELD.HALF_W - 1); if (w.z * dir > FIELD.END_Z - 2) { w.z = dir * (FIELD.END_Z - 2); fd = 0; }
  match(e, w.x, w.z, -fu * dir * YD, fd * dir * YD, Z.deep ? 1.0 : 1.7, 99, qb.p.x, qb.p.z);
  eyes(e, qb.p.x, 1.7, qb.p.z);
}

export function ballInAirDefense(sim, e) {
  const b = sim.ball, a = e.ai, man = e.assign && e.assign.do === 'man';
  if (a.seeBall === undefined) a.seeBall = sim.t + lerp(0.34, 0.14, (e.rt.awareness ?? 70) / 100) + (man ? 0.12 : 0);
  if (sim.t < a.seeBall) { if (e.assign && e.assign.do !== 'rush') coverBrain(sim, e); return; }
  const D = hypot2(b.target.x - e.p.x, b.target.z - e.p.z), left = Math.max(0.05, b.flight - b.t);
  if (timeToCover(e, Math.max(0, D - 1), speedOf(e) * 0.5) < left + 0.12 || D < 2.5) { playBall(sim, e); return; }
  // he cannot make the ball: be there when the man comes down with it, on the side of the goal, under control
  const r = b.to >= 0 ? sim.players[b.to] : null, x = r ? b.target.x : b.p.x, z = r ? b.target.z + sim.play.dir * ((e.p.z - r.p.z) * sim.play.dir < 0.8 ? 0.2 : D > 8 ? 3.5 : 1.4) : b.p.z, d = hypot2(x - e.p.x, z - e.p.z);
  const above = r && (e.p.z - r.p.z) * sim.play.dir > 0.8; seek(e, x, z, above && D < 12 ? Math.max(3.4, 2.2 + d * 0.95) : 99); eyes(e, b.p.x, b.p.y, b.p.z);
}
