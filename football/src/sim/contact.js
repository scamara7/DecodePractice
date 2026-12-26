// Who touches whom this tick, in order: blocks, bodies that overlap, tackles.
import { stepBlocks } from './blocks.js';
import { stepTackles } from './tackle.js';

export function stepContact(sim, dt) {
  for (const e of sim.players) e.crouch = 0;                    // how low he gets for what is coming, 0..1: only the animator reads it
  if (sim.play.snapped) stepBlocks(sim, dt);
  separate(sim, dt);
  stepTackles(sim, dt);
}

/** A man who runs into a block pushes the whole block. */
function lean(e, jx, jz) { const g = e.engaged.lead || e.engaged, M = g.o.mass + g.d.mass; g.vx += jx / M; g.vz += jz / M; }

function separate(sim) {
  const ps = sim.players;
  for (let i = 0; i < ps.length; i++) {
    const a = ps[i]; if (!a.onField || a.body || a.state === 'down' || a.p.y > 0.6) continue;
    for (let j = i + 1; j < ps.length; j++) {
      const b = ps[j]; if (!b.onField || b.body || b.state === 'down' || b.p.y > 0.6 || (a.hold && a.hold.c === b) || (b.hold && b.hold.c === a)) continue;
      let dx = b.p.x - a.p.x, dz = b.p.z - a.p.z;
      const min = a.ph.radius + b.ph.radius, d2 = dx * dx + dz * dz;
      if (d2 >= min * min || d2 < 1e-9) continue;
      const d = Math.sqrt(d2); dx /= d; dz /= d;
      const im = 1 / a.mass, jm = 1 / b.mass, push = (min - d) / (im + jm) * 0.6;
      a.p.x -= dx * push * im; a.p.z -= dz * push * im; b.p.x += dx * push * jm; b.p.z += dz * push * jm;
      const vn = (b.v.x - a.v.x) * dx + (b.v.z - a.v.z) * dz;
      if (vn < 0) {
        const J = -vn / (im + jm);
        a.v.x -= dx * J * im; a.v.z -= dz * J * im; b.v.x += dx * J * jm; b.v.z += dz * J * jm;
        if (a.engaged) lean(a, -dx * J, -dz * J); if (b.engaged) lean(b, dx * J, dz * J);
      }
    }
  }
}

