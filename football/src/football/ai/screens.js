// Screens: the rush is let through on purpose, and the men it ran past are in front of the ball.
import { clamp, hypot2 } from '../../core/math.js';
import { YD } from '../../core/units.js';
import { seek, eyes, yawTo } from './common.js';
import { part, handOver } from '../../sim/blocks.js';

const _w = {}, _p = {};

/** Who blocks whom out wide: both sides counted from the sideline in, the first blocker takes the first defender. */
export function marks(sim) {
  const play = sim.play; if (play.marks) return play.marks; const M = play.marks = { on: new Map(), left: 0 }, s = Math.sign(play.holeU) || 1, at = (e) => { const q = sim.toPlay(e.p.x, e.p.z, _p); return { e, u: q.u * s / YD, d: q.d / YD }; }, wide = (a, b) => b.u - a.u;
  const ours = sim.offense().filter((e) => e.ai.stalk).map(at).filter((o) => o.u > 3).sort(wide), theirs = sim.defense().map(at).filter((d) => d.u > 5.5 && d.d < 9.5).sort(wide);
  ours.forEach((o, i) => { if (theirs[i]) M.on.set(o.e.id, theirs[i].e.id); }); M.left = theirs.length - ours.length; return M;
}

/** What the passer does on a screen. The user throws it himself; this is the computer's version. */
export function screenBrain(sim, e, press, { beginThrow, throwAway }) {
  const play = sim.play, off = play.off, r = sim.players[play.reads[0]]; if (!r) return throwAway(sim, e);
  if (off.screen !== 'back') { play.focus = r.id; if (play.t > (off.screen === 'bubble' ? 0.7 : 1.15)) beginThrow(sim, e, r, 0.6); return; }
  // he looks deep first, so that everybody underneath runs away from the back
  const far = sim.slot('Z'); if (play.t < 1.2 && far) { play.focus = far.id; eyes(e, far.p.x, 1.5, far.p.z); play.focusT = 0; return; }
  play.focus = r.id; const w = r.ai.route, late = play.t > 2.9 || press.p > 0.85; if (!(w && w.leg >= 1 && play.t > 1.95) && !late) return;
  // somebody stands where the ball would come down: give the blocker a moment to get to him, then put it in the ground
  const T = 0.9, x = r.p.x + r.v.x * T, z = r.p.z + r.v.z * T; let shut = false; for (const d of sim.defense()) if (d.state === 'up' && !d.engaged && hypot2(d.p.x + d.v.x * 0.5 - x, d.p.z + d.v.z * 0.5 - z) < 1.7) shut = true;
  if (shut && !late) return; if (shut || !w) return throwAway(sim, e);
  beginThrow(sim, e, r, 0.4);
}
/** The back shows that he stays in: a step up, square, hands ready, and he lets everybody run past him. */
export function lure(sim, e) { const h = e.ai.home || e.p; seek(e, h.x, h.z + sim.play.dir * 0.9, 2.4, { stop: true, yaw: sim.play.dir > 0 ? 0 : Math.PI }); }

/** Who leaves the line, when, and where he goes. Called when the play is lined up. by = slot -> man, at(e) -> yards across. */
export function convoy(off, by, at, flip) {
  const s = Math.sign(off.hole) * (flip ? -1 : 1), near = s > 0 ? ['RT', 'RG', 'C', 'LG', 'LT'] : ['LT', 'LG', 'C', 'RG', 'RT'];
  if (off.screen === 'back') { by[near[0]].ai.convoy = { at: 1.0, u: s * 12.5, d: 1.0 }; by[near[1]].ai.convoy = { at: 0.95, u: s * 9.5, d: 1.4 }; by.C.ai.convoy = { at: 1.05, u: s * 6.5, d: 2.8 }; } // the end is let go: he runs up the field and out of the play
  if (off.screen === 'tunnel') { by[near[0]].ai.convoy = { at: 0.28, u: s * 12.5, d: 1.6 }; by[near[1]].ai.convoy = { at: 0.4, u: s * 9, d: 3.2 }; by.C.ai.convoy = { at: 0.52, u: s * 6, d: 4 }; }
  void at;
}

/** A lineman on his way out. Returns false while he still has his first job. */
export function convoyBrain(sim, e) {
  const play = sim.play, C = e.ai.convoy; if (!C || play.t < C.at) return false;
  if (!C.out) { C.out = true; const g = e.engaged; if (g && !g.lead && !handOver(g)) part(g); e.block = null; }      // hands off: let him run
  const w = sim.toWorld(C.u * YD, C.d * YD, _w), me = sim.toPlay(e.p.x, e.p.z, _p), c = sim.players[play.reads[0]] || e; let best = null, bd = 5.2;
  // the man who will be at the ball first and whose way there leads past him
  for (const q of sim.defense()) {
    if (q.state !== 'up' || q.engaged && q.engaged.o !== e || q.assign && q.assign.do === 'rush' && (q.p.z - play.losZ) * play.dir < 0) continue;
    const lx = c.p.x + c.v.x * 0.4 - q.p.x, lz = c.p.z + c.v.z * 0.4 - q.p.z, L = hypot2(lx, lz) || 1, al = ((e.p.x - q.p.x) * lx + (e.p.z - q.p.z) * lz) / L; if (al < -0.5) continue; // he is past me
    const k = clamp(al, 0, L), off = hypot2(e.p.x - q.p.x - lx / L * k, e.p.z - q.p.z - lz / L * k), s = off + 0.28 * L + (claimed(sim, e, q) ? 2.5 : 0); if (s < bd) { bd = s; best = q; }
  }
  if (best) { const dx = best.p.x - c.p.x, dz = best.p.z - c.p.z, l = hypot2(dx, dz) || 1, k = Math.min(0.3, 1.2 / l), D = hypot2(best.p.x - e.p.x, best.p.z - e.p.z); e.block = { on: best.id, kind: 'drive', x: dx / l, z: dz / l }; seek(e, best.p.x + best.v.x * Math.min(0.5, D * 0.09) - dx * k, best.p.z + best.v.z * Math.min(0.5, D * 0.09) - dz * k, 99, { yaw: D < 3 ? yawTo(e, best.p.x, best.p.z) : null }); eyes(e, best.p.x, 1.3, best.p.z); return true; }
  e.block = null; seek(e, w.x, w.z, me.d > (C.d - 0.4) * YD ? 3 : 99); eyes(e, w.x, 1.4, w.z + play.dir * 6); return true;
}
/** Somebody closer is already on his way to that man. */
export function claimed(sim, e, q) { const D = hypot2(q.p.x - e.p.x, q.p.z - e.p.z); for (const o of sim.players) if (o !== e && o.team === e.team && o.block && o.block.on === q.id && hypot2(q.p.x - o.p.x, q.p.z - o.p.z) < D) return true; return false; }
