// What a ball carrier can do with his body: jukes, spins, stiff arms, trucks, hurdles, dives, slides.
// Everything is a bounded change of momentum taken from the ground, never a teleport or an invincibility window.
import { canAct, speedOf, startAct } from './player.js';
import { G } from '../core/units.js';

export function runnerMove(sim, e, name) {
  if (!canAct(e) || e.act) return false;
  const s = speedOf(e), fx = Math.sin(e.yaw), fz = Math.cos(e.yaw), lx = fz, lz = -fx; // left of travel
  const ag = (e.rt.agility ?? 70) / 100;
  if (name === 'jukeL' || name === 'jukeR') {
    const k = (name === 'jukeL' ? 1 : -1) * (2.6 + 2.4 * ag);
    e.v.x = e.v.x * 0.62 + lx * k; e.v.z = e.v.z * 0.62 + lz * k; startAct(e, name, 0.5); sim.emit('juke', { by: e.id });
  } else if (name === 'spin') { e.v.x *= 0.8; e.v.z *= 0.8; startAct(e, 'spinL', 0.6); sim.emit('spin', { by: e.id }); }
  else if (name === 'truck') startAct(e, 'truck', 0.6);
  else if (name === 'stiffarm') startAct(e, 'stiffarmR', 0.7);
  else if (name === 'hurdle' && s > 3) { e.v.y = 3.4; e.p.y = 0.01; e.state = 'air'; startAct(e, 'hurdle', 2 * 3.4 / G); sim.emit('hurdle', { by: e.id }); }
  else if (name === 'dive' || name === 'slide') { startAct(e, name, 0.7); e.ai.goDown = sim.t + 0.35; }
  return true;
}
