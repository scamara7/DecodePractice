// Tackles. First version: upright discs and a chance roll. The physical bodies replace this.
import { clamp, clamp01, hypot2, headingOf, angleDiff } from '../core/math.js';
import { setState, startAct } from './player.js';

export function stepTackles(sim) {
  const c = sim.carrier(); if (!c || c.state !== 'up') return;
  const rng = sim.rng.phys;
  for (const d of sim.players) {
    if (d.team === c.team || d.state !== 'up' || !d.onField || (d.ai.missUntil ?? 0) > sim.t) continue;
    const dx = c.p.x - d.p.x, dz = c.p.z - d.p.z, dist = hypot2(dx, dz);
    if (dist > 0.95) continue;
    const closing = -((c.v.x - d.v.x) * dx + (c.v.z - d.v.z) * dz) / (dist || 1);
    const off = Math.abs(angleDiff(headingOf(dx, dz), d.yaw));
    let p = 0.83 + ((d.rt.tackle ?? 70) - ((c.rt.elusive ?? 60) + (c.rt.trucking ?? 60)) / 2) * 0.004;
    p += (d.mass - c.mass) * 0.0015 - clamp(off - 0.6, 0, 1.5) * 0.2 - (d.engaged ? 0.45 : 0);
    if (rng.chance(clamp01(p))) {
      const big = closing > 6.5, J = (c.mass * d.mass) / (c.mass + d.mass) * Math.max(0, closing);
      sim.emit('hit', { a: d.id, b: c.id, impulse: J, x: c.p.x, y: 1.1, z: c.p.z, big });
      const M = c.mass + d.mass, vx = (c.v.x * c.mass + d.v.x * d.mass) / M, vz = (c.v.z * c.mass + d.v.z * d.mass) / M;
      c.v.x = d.v.x = vx * 0.7; c.v.z = d.v.z = vz * 0.7;
      setState(c, 'down'); setState(d, 'down');
      sim.emit('tackle', { by: d.id, on: c.id, big });
      return;
    }
    d.ai.missUntil = sim.t + 0.9; startAct(d, 'stumble', 0.8); d.v.x *= 0.35; d.v.z *= 0.35;
    c.v.x *= 0.72; c.v.z *= 0.72;
    sim.emit('breakTackle', { by: c.id, from: d.id });
  }
}
