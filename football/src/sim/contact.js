// Who touches whom this tick, in order: blocks, bodies that overlap, tackles.
import { stepBlocks } from './blocks.js';
import { drawn, stepTackles } from './tackle.js';
import { makeRoom } from './ground.js';
import { slipped } from './timing.js';
import { clamp01 } from '../core/math.js';

export function stepContact(sim, dt) {
  for (const e of sim.players) { e.crouch = e.meet = 0; e.foe = null; } // how low he gets for what is coming, how near a man is whom he meets face to face, 0..1 (minus: past him on the right), and the man he is about to clash with, in foeT seconds: only the animator reads it
  if (sim.play.snapped) stepBlocks(sim, dt);
  separate(sim, dt);
  stepTackles(sim, dt);
  makeRoom(sim, dt, drawn);
  if (sim.animate && sim.play.snapped) { mesh(sim); palm(sim); }
}

/** A stiff arm lands where it belongs: the open palm on the front of his pads, further down when he comes in low. */
function palm(sim) {
  const c = sim.carrier(); if (!c) return; const g = c.guard;
  if (g && g.on >= 0 && g.push > 0.1 && !c.body) {
    const d = sim.players[g.on], dx = d.p.x - c.p.x, dz = d.p.z - c.p.z, D = Math.sqrt(dx * dx + dz * dz) || 1;
    if (D < 1.5 && d.p.y < 0.4 && dx * Math.sin(c.yaw) + dz * Math.cos(c.yaw) > -0.4 * D) { const H = g.side === 'L' ? c.hands.L : c.hands.R, s = d.ph.scale; H.x = d.p.x - dx / D * 0.22; H.z = d.p.z - dz / D * 0.22; H.y = (1.40 - 0.38 * Math.max(d.crouch, d.lunge ? 0.8 : 0)) * s; H.w = g.push; c.ai.palm = true; return; }
  }
  if (c.ai.palm) { c.ai.palm = false; c.hands.L.w = c.hands.R.w = 0; }
}

/**
 * A hand-off takes two, and both of them show it before the ball changes hands: the quarterback reaches out with it, the back
 * opens a pocket. When it is given is the brains' business. This only tells the animator how near it is (e.ai.mesh, 0..1), on
 * which side of the back the quarterback stands, and puts the passer's hands on the back's belly while he goes by.
 */
function mesh(sim) {
  const p = sim.play, off = p.off, q = sim.players[p.qb], b = q && off ? sim.slot('RB') : null; if (!b || b === q) return; const G = q.act && q.act.name === 'handoff' ? q.act : null; let k = 0;
  if (G && !q.hasBall && G.t > 0.55) q.ai.calm = 1;                                       // his work is done: he straightens up and watches
  if (G && G.t < 0.14) k = 1;
  else if (q.hasBall && !p.dead && !q.ai.runner && !q.act && !q.body && b.state === 'up' && !b.body && !b.engaged && (off.kind === 'run' ? off.scheme !== 'toss' && off.scheme !== 'sneak' : off.pa && p.faked === undefined)) {
    const dx = b.p.x - q.p.x, dz = b.p.z - q.p.z, d = Math.sqrt(dx * dx + dz * dz) || 1, v = ((q.v.x - b.v.x) * dx + (q.v.z - b.v.z) * dz) / d; k = clamp01((0.44 - (d - 0.95) / Math.max(v, 1.2)) / 0.28);
  }
  if (k <= 0) { if (q.ai.mesh > 0) q.ai.mesh = b.ai.mesh = q.hands.L.w = q.hands.R.w = 0; return; }
  const s = Math.sin(b.yaw), c = Math.cos(b.yaw), near = (q.p.x - b.p.x) * c - (q.p.z - b.p.z) * s > 0 ? 'L' : 'R'; q.ai.mesh = b.ai.mesh = k; b.ai.near = near;
  if (b.act && b.act.name === 'takeHandoff' && !b.act.side) b.act.side = near;
  if (G && !G.side) { G.side = b.v.x * Math.cos(q.yaw) - b.v.z * Math.sin(q.yaw) > 0 ? 'L' : 'R'; if (!q.hasBall) G.dur = 0.9; } // his arms ride along with the back, then he turns the other way
  // his belly, or as far toward it as the arms go
  let x = b.p.x + s * 0.27 - q.p.x, z = b.p.z + c * 0.27 - q.p.z; const l = Math.sqrt(x * x + z * z) || 1, r = Math.min(1, 0.66 * q.ph.scale / l), lx = Math.cos(q.yaw), lz = -Math.sin(q.yaw), y = 1.09 * b.ph.scale; x = q.p.x + x * r; z = q.p.z + z * r;
  for (let i = -1; i < 2; i += 2) { const H = i > 0 ? q.hands.L : q.hands.R; H.x = x + lx * 0.085 * i; H.y = y; H.z = z + lz * 0.085 * i; H.w = k; }
}

/** A man who runs into a block pushes the whole block. */
function lean(e, jx, jz) { const g = e.engaged.lead || e.engaged, M = g.o.mass + g.d.mass; g.vx += jx / M; g.vz += jz / M; }

/** The runner c has fooled this man, who has thrown his weight elsewhere: they brush shoulders, and nobody is stopped by it. */
function brush(c, d, min) {
  const s = Math.sqrt(c.v.x * c.v.x + c.v.z * c.v.z) || 1, x = c.v.z / s, z = -c.v.x / s, off = (c.p.x - d.p.x) * x + (c.p.z - d.p.z) * z, along = (c.p.x - d.p.x) * z - (c.p.z - d.p.z) * x;
  const way = Math.abs(off) > 0.06 || !c.mv ? Math.sign(off) || 1 : c.mv.side, need = Math.sqrt(Math.max(0, min * min - along * along)) - way * off; if (need <= 0) return;
  const p = Math.min(need * 0.3, 0.05) * way; c.p.x += x * p * 0.6; c.p.z += z * p * 0.6; d.p.x -= x * p; d.p.z -= z * p; d.v.x -= x * way * 0.12; d.v.z -= z * way * 0.12;
}
function separate(sim) {
  const ps = sim.players;
  for (let i = 0; i < ps.length; i++) {
    const a = ps[i]; if (!a.onField || a.body || a.state === 'down' || a.p.y > 0.6) continue;
    for (let j = i + 1; j < ps.length; j++) {
      const b = ps[j]; if (!b.onField || b.body || b.state === 'down' || b.p.y > 0.6 || (a.hold && a.hold.c === b) || (b.hold && b.hold.c === a)) continue;
      let dx = b.p.x - a.p.x, dz = b.p.z - a.p.z;
      const min = a.ph.radius + b.ph.radius, d2 = dx * dx + dz * dz;
      if (d2 >= min * min || d2 < 1e-9) continue;
      if (slipped(sim, a, b)) { brush(b, a, min); continue; } if (slipped(sim, b, a)) { brush(a, b, min); continue; }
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

