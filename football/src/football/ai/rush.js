// The pass rush: lanes, moves and stunts.
import { YD } from '../../core/units.js';
import { seek, eyes } from './common.js';

const _w = {};

export function rushBrain(sim, e, dt) {
  const as = e.assign || { gap: 0 };
  const qb = sim.players[sim.play.qb];
  const wide = Math.abs(as.gap) > 3.5;
  if (wide && sim.play.t < 0.7) { const g = sim.toWorld(as.gap * 1.12 * YD, -2.2 * YD, _w); seek(e, g.x, g.z); }
  else seek(e, qb.p.x + qb.v.x * 0.15, qb.p.z + qb.v.z * 0.15);
  eyes(e, qb.p.x, 1.5, qb.p.z);
}

