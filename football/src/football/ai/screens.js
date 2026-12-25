// Screens: the rush is let through on purpose, and the men it ran past are in front of the ball.
import { clamp01, hypot2 } from '../../core/math.js';
import { YD } from '../../core/units.js';
import { seek, eyes, yawTo } from './common.js';

const _w = {}, _p = {};

/** What the passer does on a screen. The user throws it himself; this is the computer's version. */
export function screenBrain(sim, e, press, { beginThrow, throwAway }) {
  const play = sim.play, off = play.off, r = sim.players[play.reads[0]]; if (!r) return throwAway(sim, e);
  if (off.screen !== 'back') { play.focus = r.id; if (play.t > (off.screen === 'bubble' ? 0.16 : 0.72)) beginThrow(sim, e, r, 0.6); return; }
  // he looks deep first, so that everybody underneath runs away from the back
  const far = sim.slot('Z'); if (play.t < 1.15 && far) { play.focus = far.id; eyes(e, far.p.x, 1.5, far.p.z); play.focusT = 0; return; }
  play.focus = r.id; const w = r.ai.route, there = w && (w.leg >= 1), ready = there && play.t > 1.4; if (!ready && play.t < 2.7) return;
  // a man in the way with his hands up: wait a moment, or put it in the ground
  let shut = false; for (const d of sim.defense()) { if (d.state !== 'up') continue; const dx = r.p.x - e.p.x, dz = r.p.z - e.p.z, l = hypot2(dx, dz) || 1, ox = d.p.x - e.p.x, oz = d.p.z - e.p.z, al = (ox * dx + oz * dz) / l, q = Math.abs(ox * dz - oz * dx) / l; if (al > l - 2.4 && al < l + 1.6 && q < 1.5) shut = true; }
  if (shut && press.p < 0.8 && play.t < 2.8) return;
  if (shut) return throwAway(sim, e);
  beginThrow(sim, e, r, 0.4);
}

/** Who leaves the line, when, and where he goes. Called when the play is lined up. by = slot -> man, at(e) -> yards across. */
export function convoy(off, by, at, flip) {
  const s = Math.sign(off.hole) * (flip ? -1 : 1), near = s > 0 ? ['RT', 'RG', 'C', 'LG', 'LT'] : ['LT', 'LG', 'C', 'RG', 'RT'];
  if (off.screen === 'back') { by[near[1]].ai.convoy = { at: 1.05, u: s * 10, d: 1.0 }; by.C.ai.convoy = { at: 1.12, u: s * 7, d: 2.6 }; by[near[3]].ai.convoy = { at: 1.2, u: s * 4.5, d: 3.4 }; }
  if (off.screen === 'tunnel') { by[near[0]].ai.convoy = { at: 0.28, u: s * 12.5, d: 1.6 }; by[near[1]].ai.convoy = { at: 0.4, u: s * 9, d: 3.2 }; by.C.ai.convoy = { at: 0.52, u: s * 6, d: 4 }; }
  void at;
}

/** A lineman on his way out. Returns false while he still has his first job. */
export function convoyBrain(sim, e) {
  const play = sim.play, C = e.ai.convoy; if (!C || play.t < C.at) return false;
  const w = sim.toWorld(C.u * YD, C.d * YD, _w), me = sim.toPlay(e.p.x, e.p.z, _p); let best = null, bd = 3.6;
  for (const q of sim.defense()) { if (q.state !== 'up' || q.engaged && q.engaged.o !== e || (q.p.z - e.p.z) * play.dir < -0.4) continue; const a = hypot2(q.p.x - w.x, q.p.z - w.z), b = hypot2(q.p.x - e.p.x, q.p.z - e.p.z), s = Math.min(b, 0.5 * b + 0.5 * a) + (claimed(sim, e, q) ? 2.5 : 0); if (s < bd) { bd = s; best = q; } }
  if (best) { const c = sim.players[play.reads[0]] || e, dx = best.p.x - c.p.x, dz = best.p.z - c.p.z, l = hypot2(dx, dz) || 1; e.block = { on: best.id, kind: 'drive', x: dx / l, z: dz / l }; seek(e, best.p.x + best.v.x * 0.2, best.p.z + best.v.z * 0.2, 99, { yaw: yawTo(e, best.p.x, best.p.z) }); eyes(e, best.p.x, 1.3, best.p.z); return true; }
  seek(e, w.x, w.z, me.d > (C.d - 0.4) * YD ? 3 : 99); eyes(e, w.x, 1.4, w.z + play.dir * 6); return true;
}
/** Somebody closer is already on his way to that man. */
export function claimed(sim, e, q) { const D = hypot2(q.p.x - e.p.x, q.p.z - e.p.z); for (const o of sim.players) if (o !== e && o.team === e.team && o.block && o.block.on === q.id && hypot2(q.p.x - o.p.x, q.p.z - o.p.z) < D) return true; return false; }
void clamp01;
