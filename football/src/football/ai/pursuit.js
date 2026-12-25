// Run recognition, pursuit angles, and what the defense does once it has the ball.
import { hypot2, lerp } from '../../core/math.js';
import { YD } from '../../core/units.js';
import { ZONES } from '../playbook/index.js';
import { seek, hold, eyes, seen, cutOff } from './common.js';

const _o = {}, _q = {}, _w = {};

/** Seeing run takes time; sharper men see it sooner. Play action works because of this. */
export function runRecognised(sim, e) {
  const play = sim.play;
  if (play.off.kind !== 'run') return false;
  if (e.ai.seeRun === undefined) e.ai.seeRun = Math.max(0.24, lerp(0.86, 0.40, (e.rt.playRec ?? 70) / 100) + sim.rng.ai.normal(0, 0.15)) + (play.off.scheme === 'draw' ? 0.5 : 0); // some snaps he smells it, some he is late
  return play.t > e.ai.seeRun;
}

export function escort(sim, e, c) { seek(e, c.p.x + 1.5, c.p.z - sim.play.dir * 4, 7); }

export function pursueBrain(sim, e, c) {
  if (!c) return hold(e);
  const play = sim.play, lag = lerp(0.30, 0.15, (e.rt.pursuit ?? e.rt.awareness ?? 70) / 100), up = c.team === play.offTeam ? play.dir : -play.dir, i = cutOff(e, seen(sim, c, lag), up, _o);
  const p = sim.toPlay(c.p.x, c.p.z, _q);
  // before the back declares, front defenders squeeze their gap instead of chasing
  if (p.d < -0.5 && e.assign && e.assign.do === 'rush') { const g = sim.toWorld(e.assign.gap * 0.7 * YD, -0.5, _w); seek(e, lerp(g.x, i.x, 0.45), lerp(g.z, i.z, 0.45)); }
  else {
    const deep = e.assign && e.assign.do === 'zone' && ZONES[e.assign.zone]?.deep && (c.p.z - e.p.z) * play.dir < -6;
    // coming at him head-on you cannot tackle at full speed: gather yourself over the last few yards
    const dx = e.p.x - c.p.x, dz = e.p.z - c.p.z, D = hypot2(dx, dz) || 1, s = hypot2(c.v.x, c.v.z), ahead = s > 2 ? (dx * c.v.x + dz * c.v.z) / (D * s) : 0, calm = ahead > 0.6 && D < 6 ? 3.4 + D * 0.95 : 99;
    seek(e, i.x, i.z, deep ? Math.min(calm, e.ph.vmax * 0.8) : calm);
  }
  eyes(e, c.p.x, 1.1, c.p.z);
  if (hypot2(c.p.x - e.p.x, c.p.z - e.p.z) < 1.6) e.tackle = { on: c.id, style: 'wrap' };
}

