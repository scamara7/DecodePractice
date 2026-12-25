// Blocking brains: pass protection, run blocks, and anyone who becomes a blocker for a man with the ball.
import { clamp, hypot2 } from '../../core/math.js';
import { YD } from '../../core/units.js';
import { seek, hold, yawTo, eyes, intercept } from './common.js';

const _o = {}, _q = {};
export const LINEMEN = new Set(['LT', 'LG', 'C', 'RG', 'RT']);

export function lineBrain(sim, e, dt) { return sim.play.off.kind === 'run' ? runBlock(sim, e) : passBlock(sim, e); }

export function passBlock(sim, e) {
  const qb = sim.players[sim.play.qb], r = e.ai.manId !== undefined ? sim.players[e.ai.manId] : nearestRusher(sim, e);
  if (!r || r.state !== 'up') { e.ai.manId = undefined; const h = nearestRusher(sim, e); if (!h) { hold(e, sim.play.dir > 0 ? 0 : Math.PI); return; } return protect(sim, e, h, qb); }
  protect(sim, e, r, qb);
}
function protect(sim, e, r, qb) {
  e.block = { on: r.id, kind: 'pass', x: 0, z: 0 };
  // stand on the rusher's line to the quarterback, giving ground slowly
  const dx = qb.p.x - r.p.x, dz = qb.p.z - r.p.z, d = hypot2(dx, dz) || 1, gap = Math.min(0.9, d * 0.4);
  const x = r.p.x + dx / d * gap, z = r.p.z + dz / d * gap;
  // never set more than four yards behind the line, never ahead of it
  const depth = clamp((z - sim.play.losZ) * sim.play.dir, -4.2 * YD, -0.4);
  seek(e, x, sim.play.losZ + sim.play.dir * depth, 4.5, { stop: true, yaw: yawTo(e, r.p.x, r.p.z) });
  eyes(e, r.p.x, 1.4, r.p.z);
}
function nearestRusher(sim, e) {
  let best = null, bd = 6;
  for (const d of sim.defense()) {
    if (d.state !== 'up' || !d.assign || d.assign.do !== 'rush') continue;
    const q = hypot2(d.p.x - e.p.x, d.p.z - e.p.z) + (d.engaged ? 1.2 : 0);
    if (q < bd) { bd = q; best = d; }
  }
  return best;
}

export function runBlock(sim, e) {
  let d = e.ai.manId !== undefined ? sim.players[e.ai.manId] : null;
  if (!d || d.state !== 'up') d = null;
  if (!d) { // climb to whoever threatens the hole
    let bd = 9;
    const hole = sim.toWorld(sim.play.holeU * YD, 4 * YD, _q);
    for (const q of sim.defense()) {
      if (q.state !== 'up' || q.engaged) continue;
      const s = hypot2(q.p.x - e.p.x, q.p.z - e.p.z) + 0.4 * hypot2(q.p.x - hole.x, q.p.z - hole.z);
      if (s < bd) { bd = s; d = q; }
    }
  }
  if (!d) return seek(e, e.p.x, e.p.z + sim.play.dir * 3, 4);
  const p = sim.toPlay(d.p.x, d.p.z, _q), side = Math.sign(p.u - sim.play.holeU * YD) || 1;
  // drive him away from the hole and downfield
  const w = Math.sign(-sim.play.dir * side);
  e.block = { on: d.id, kind: 'drive', x: w * 0.75, z: sim.play.dir * 0.66 };
  const i = intercept(e, d, _o);
  seek(e, i.x - w * 0.25, i.z, 99, { yaw: yawTo(e, d.p.x, d.p.z) });
  eyes(e, d.p.x, 1.3, d.p.z);
}

export function blockFor(sim, e, c) {
  let best = null, bd = 12;
  for (const q of sim.defense()) {
    if (q.state !== 'up' || q.engaged) continue;
    const a = hypot2(q.p.x - e.p.x, q.p.z - e.p.z), b = hypot2(q.p.x - c.p.x, q.p.z - c.p.z), s = a + 0.35 * b;
    if (s < bd) { bd = s; best = q; }
  }
  if (!best) return seek(e, c.p.x, c.p.z + sim.play.dir * 6, 6);
  const dx = best.p.x - c.p.x, dz = best.p.z - c.p.z, m = hypot2(dx, dz) || 1;
  e.block = { on: best.id, kind: 'drive', x: dx / m, z: dz / m };
  const i = intercept(e, best, _o);
  seek(e, i.x - dx / m * 0.5, i.z - dz / m * 0.5);
}

