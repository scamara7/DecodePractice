// Run recognition, pursuit angles, and what the defense does once it has the ball.
import { hypot2, lerp, clamp } from '../../core/math.js';
import { YD } from '../../core/units.js';
import { ZONES } from '../playbook/index.js';
import { seek, hold, eyes, seen, cutOff, yawTo } from './common.js';

const TU = globalThis.PUR = { a: 2.5, b: 0.75, top: 6, last: 1, o: 0, lo: 1, k: 1.3, r: 7, ah: 0.2, s: 0.55, m0: 0.3, m1: 0.2 };
const _o = {}, _q = {}, _w = {};

/** Seeing run takes time; sharper men see it sooner. Play action works because of this. */
export function runRecognised(sim, e) {
  const play = sim.play;
  if (play.off.kind !== 'run') return false;
  if (e.ai.seeRun === undefined) e.ai.seeRun = Math.max(0.24, lerp(0.86, 0.40, (e.rt.playRec ?? 70) / 100) + sim.rng.ai.normal(0, 0.15)) + (play.off.scheme === 'draw' ? 0.9 * (1 - 0.6 * (play.known || 0)) : 0) + outside(sim, e); // some snaps he smells it, some he is late. A draw is a pass to everybody until the back has the ball
  return play.t > e.ai.seeRun;
}

/** The ball flies sideways: everybody who is not chasing a receiver knows what that is. */
export function pitched(sim, e) { e.ai.seeRun = Math.min(e.ai.seeRun ?? 9, sim.play.t + 0.1 + outside(sim, e)); }

/** A corner has his eyes on a receiver, not on the line. In man coverage he finds out from the man he covers, when that man comes to block him. */
function outside(sim, e) { const A = e.assign; if (!A || !/^(CB|NB|DB)/.test(e.slot) || Math.abs(e.p.x - sim.play.ballX) < 6.5) return 0; return A.do === 'man' ? 0.42 : A.do === 'zone' && ZONES[A.zone]?.deep ? 0.25 : 0.08; }

/** Nobody of his own side is between him and the goal line: he may not be passed, so he takes the longer, safer way. */
function lastMan(sim, e, c, up) {
  if ((e.p.z - c.p.z) * up < 0) return false; for (const q of sim.players) if (q !== e && q.team === e.team && q.onField && q.state === 'up' && (q.p.z - e.p.z) * up > 0.5) return false; return true;
}

/**
 * Some do not want to hold him, they want to go through him (hitPower). He makes up his mind three steps away, when the runner comes at
 * him or has only just caught the ball, and a team mate is near for what may be left over. Then he does not slow down, and his arms come second.
 */
function thumps(sim, e, c, l, toward) {
  const A = e.ai, C = sim.play.caught; if (A.thump && sim.t < A.thump.till) return A.thump.yes;
  if (l > 4.6 || l < 1.8 || toward < 2.5 && !(C && C.by === c.id && sim.play.t - C.t < 0.8)) return false;
  let help = false; for (const q of sim.players) if (q !== e && q.team === e.team && q.onField && q.state === 'up' && !q.engaged && hypot2(q.p.x - c.p.x, q.p.z - c.p.z) < 7) { help = true; break; }
  A.thump = { till: sim.t + 2, yes: sim.rng.ai.chance(clamp(0.08 + 1.3 * ((e.rt.hitPower ?? 65) / 100 - 0.62), 0.03, 0.5) * (help ? 1 : 0.3)) }; return A.thump.yes;
}

export function escort(sim, e, c) { seek(e, c.p.x + 1.5, c.p.z - sim.play.dir * 4, 7); }

export function pursueBrain(sim, e, c) {
  if (!c) return hold(e);
  const play = sim.play, lag = lerp(0.30, 0.15, (e.rt.pursuit ?? e.rt.awareness ?? 70) / 100), up = c.team === play.offTeam ? play.dir : -play.dir, S = seen(sim, c, lag), sx = S.p.x, sz = S.p.z, vx = S.v.x, vz = S.v.z;
  // in the open he has to guess how fast the man really is. Now and then he takes him for slower than he is, and looks after him
  if (e.ai.guess === undefined) e.ai.guess = clamp(sim.rng.ai.normal(0.95, lerp(0.17, 0.04, (e.rt.pursuit ?? 70) / 100)), 0.7, 1.03);
  const free = (c.p.z - play.losZ) * play.dir > 4 && !(c.holds && c.holds.length), last = free && lastMan(sim, e, c, up), i = cutOff(e, S, up, _o, free ? c.ph.vmax * e.ai.guess : 0, last ? 0.22 : free ? 0.08 : 0, free && hypot2(vx, vz) < 2 ? 0.25 : 0, null, TU.m0 + TU.m1 * hypot2(sx - e.p.x, sz - e.p.z)); // beside him or behind him there is no angle that gets him there first: close the distance, not the field
  const p = sim.toPlay(c.p.x, c.p.z, _q); eyes(e, c.p.x, 1.1, c.p.z);
  const dx = c.p.x - e.p.x, dz = c.p.z - e.p.z, D = hypot2(dx, dz) || 1, s = hypot2(c.v.x, c.v.z); let hard = false;
  // before the back declares, front defenders squeeze their gap instead of chasing
  if (p.d < -0.5 && e.assign && e.assign.do === 'rush') { const g = sim.toWorld(e.assign.gap * 0.7 * YD, -0.5, _w); seek(e, lerp(g.x, i.x, 0.45), lerp(g.z, i.z, 0.45)); }
  else {
    const deep = e.assign && e.assign.do === 'zone' && ZONES[e.assign.zone]?.deep && (c.p.z - e.p.z) * play.dir < -6, ex = sx - e.p.x, ez = sz - e.p.z, l = hypot2(ex, ez) || 1, vs = hypot2(vx, vz), ahead = vs > 2 ? -(ex * vx + ez * vz) / (l * vs) : -ez * up / l; // a man who is not going anywhere yet will go toward the goal
    if (ahead > TU.ah && l < TU.r) {
      // he is in front of him: move sideways exactly as the runner does and close what is left under control. A man he
      // keeps on the same bearing cannot get past him. The last man gives ground sooner than he gives an angle
      const nx = ex / l, nz = ez / l, vn = vx * nx + vz * nz, px = vx - vn * nx, pz = vz - vn * nz, en = e.v.x * nx + e.v.z * nz, off = hypot2(px - (e.v.x - en * nx), pz - (e.v.z - en * nz)); hard = !last && thumps(sim, e, c, D, -vn); const w = hard ? 9 : clamp(TU.a + TU.b * (l - 1.4), 2.2, TU.top) * (last ? TU.last : 1) * clamp(1.3 - off * TU.o, TU.lo, 1), k = clamp(TU.k - l * 0.09, 0.95, 1.4); let mx = px * k + nx * (w + TU.s * Math.max(0, 4 + Math.min(0, vn))), mz = pz * k + nz * (w + TU.s * Math.max(0, 4 + Math.min(0, vn))); // not on his line yet: get there first, then come forward
      const m = hypot2(mx, mz) || 1, top = e.ph.vmax; if (m > top) { mx *= top / m; mz *= top / m; }
      e.cmd.x = mx; e.cmd.z = mz; e.cmd.sprint = 1; e.cmd.yaw = m < 4.4 ? yawTo(e, c.p.x, c.p.z) : null;
    } else seek(e, i.x, i.z, Math.min(deep ? e.ph.vmax * 0.85 : 99, 2 + 1.35 * hypot2(i.x - e.p.x, i.z - e.p.z) / Math.max(0.12, i.t)));
  }
  if (D > 1.9) { e.ai.trail = 0; return; }
  // running after him a step behind and not getting closer: before it is too late he throws himself at the legs
  const rx = c.v.x - e.v.x, rz = c.v.z - e.v.z, behind = s > 4 && dx * c.v.x + dz * c.v.z > 0.2 * D * s, closing = -(rx * dx + rz * dz) / D; e.ai.trail = behind && closing < 0.9 && D > 0.9 ? (e.ai.trail || 0) + 1 / 60 : 0;
  if (e.ai.trail > 0.22) { if (D < 1.55) e.tackle = { on: c.id, style: 'dive' }; return; }
  if (D < 1.6) e.tackle = { on: c.id, style: hard ? 'hit' : 'wrap', now: closing < 1.6 && (s > 2.5 && D < 1.4 || s <= 2.5 && D < 1.3) }; // he is going by, or standing within an arm's length: now or never
}
