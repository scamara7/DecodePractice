// Coverage: man, zone with eyes on the quarterback, and what everyone does when the ball is thrown.
import { clamp, clamp01, hypot2, lerp } from '../../core/math.js';
import { YD } from '../../core/units.js';
import { ZONES } from '../playbook/index.js';
import { seek, hold, yawTo, eyes } from './common.js';
import { playBall } from './receivers.js';
import { timeToCover } from '../../sim/move.js';

const _q = {}, _w = {};

export function coverBrain(sim, e, dt) {
  const as = e.assign;
  if (as.do === 'man') return manCover(sim, e, sim.slot(as.on));
  zone(sim, e, as);
}

function manCover(sim, e, r) {
  if (!r) return hold(e);
  const a = e.ai, skill = (e.rt.manCover ?? 70) / 100, qb = sim.players[sim.play.qb];
  // he reacts to what the receiver did a moment ago
  const lag = lerp(0.30, 0.13, skill), h = a.hist || (a.hist = []);
  h.push({ x: r.p.x, z: r.p.z, vx: r.v.x, vz: r.v.z });
  const k = Math.max(0, h.length - 1 - Math.round(lag * 60)), s = h[k];
  if (h.length > 40) h.shift();
  const x = s.x + s.vx * (lag + 0.12), z = s.z + s.vz * (lag + 0.12);
  const dir = sim.play.dir, dist = hypot2(r.p.x - e.p.x, r.p.z - e.p.z), over = (e.p.z - r.p.z) * dir;
  const inside = Math.sign(sim.play.ballX - r.p.x || 1);
  if (r.slot === 'RB' && (r.p.z - sim.play.losZ) * dir < 0) { // stay square until the back declares
    const p = sim.toWorld(sim.toPlay(r.p.x, r.p.z, _q).u, 4 * YD, _w); return seek(e, p.x, p.z, 5, { stop: true, yaw: dir > 0 ? Math.PI : 0 });
  }
  const run = Math.abs(s.vz) * Math.sign(s.vz * dir);
  if (over > 1.6 && run > 1 && dist > 2.2) { // cushion: backpedal and mirror from inside leverage
    seek(e, x + inside * 0.7, e.p.z + dir * Math.min(run, 5.2), e.ph.vmax * 0.7, { yaw: dir > 0 ? Math.PI : 0 });
    e.cmd.z = dir * Math.min(run, e.ph.vmax * 0.66) * clamp01(1.5 - (over - 1.6) * 0.18);
  } else seek(e, x + inside * 0.35, z + dir * 0.15);
  eyes(e, dist < 1.5 && sim.play.t > 1.5 ? qb.p.x : r.p.x, 1.4, dist < 1.5 && sim.play.t > 1.5 ? qb.p.z : r.p.z);
}

function zone(sim, e, as) {
  const Z = ZONES[as.zone], play = sim.play, qb = sim.players[play.qb], dir = play.dir;
  const u0 = Z.u * (as.side || 1), iq = (e.rt.zoneCover ?? 70) / 100;
  let u = u0, d = Z.d;
  // threats in or entering my area, weighted by how deep and how close they are
  let best = null, bs = -1e9;
  for (const r of sim.offense()) {
    if (!r.ai.legs || r.state !== 'up') continue;
    const p = sim.toPlay(r.p.x + r.v.x * 0.5, r.p.z + r.v.z * 0.5, _q), pu = p.u / YD, pd = p.d / YD;
    const off = Math.max(0, Math.abs(pu - u0) - Z.w);
    let s = -off * 0.7;
    if (Z.deep) s += pd * 0.12; else s += pd > Z.d + 7 ? -4 : 1 - Math.abs(pd - Z.d) * 0.12;
    if (off < 6 && s > bs) { bs = s; best = { u: pu, d: pd, r }; }
  }
  if (Z.deep) {
    if (best) { u = lerp(u0, best.u, 0.6); d = Math.max(Z.d - 5, best.d + (play.t < 2.5 ? 3.5 : 2)); }
    d = Math.max(d, (sim.toPlay(e.p.x, e.p.z, _q).d / YD) - 1);
  } else if (best) { u = lerp(u0, clamp(best.u, u0 - Z.w, u0 + Z.w), 0.55); d = clamp(lerp(Z.d, best.d - 0.5, 0.35), 3, Z.d + 4); }
  // the quarterback's eyes pull underneath defenders toward the man he stares at
  const f = sim.players[play.focus];
  if (f && play.t > 0.6 && !Z.match) {
    const p = sim.toPlay(f.p.x, f.p.z, _q), pull = clamp01(play.focusT / 1.1) * (Z.deep ? 0.22 : 0.42) * (0.6 + 0.4 * iq);
    u += clamp(p.u / YD - u, -Z.w, Z.w) * pull;
  }
  const w = sim.toWorld(u * YD, d * YD, _w), dist = hypot2(w.x - e.p.x, w.z - e.p.z);
  seek(e, w.x, w.z, dist > 6 ? 99 : 1.2 + dist * 1.5, { yaw: dist > 7 ? null : yawTo(e, qb.p.x, qb.p.z) });
  eyes(e, qb.p.x, 1.7, qb.p.z);
}

export function ballInAirDefense(sim, e) {
  const b = sim.ball, a = e.ai;
  if (a.seeBall === undefined) a.seeBall = sim.t + lerp(0.34, 0.14, (e.rt.awareness ?? 70) / 100) + (e.assign && e.assign.do === 'man' ? 0.08 : 0);
  if (sim.t < a.seeBall) return;
  const D = hypot2(b.target.x - e.p.x, b.target.z - e.p.z), left = Math.max(0.05, b.flight - b.t);
  if (timeToCover(e, Math.max(0, D - 1), 2) < left + 0.35) { playBall(sim, e); return; }
  // cannot make the ball: arrive for the tackle
  const r = b.to >= 0 ? sim.players[b.to] : null, x = r ? b.target.x : b.p.x, z = r ? b.target.z + sim.play.dir * 1.5 : b.p.z;
  seek(e, x, z);
}
