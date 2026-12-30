// What the 22 men do when the ball is not live: line up, get set, walk back after the whistle.
import { hold, seek, eyes } from './common.js';
import { hypot2, headingOf, clamp } from '../../core/math.js';
import { FIELD } from '../../core/units.js';
import { afterBrain, huddleBrain, sidelineBrain, own } from './after.js';

export function betweenBrain(sim, e, dt) {
  if (!sim.settings.fast) { const ph = sim.game.phase; if (ph === 'dead' || ph === 'final') return afterBrain(sim, e, dt); if (ph === 'playcall') return sim.game.lined ? easeBrain(sim, e) : huddleBrain(sim, e, dt); if (ph === 'coin' || ph === 'halftime') return sidelineBrain(sim, e); }
  if (e.state !== 'up' || e.body) return;
  const h = e.ai.home; if (!h || sim.game.phase !== 'presnap') return hold(e);
  const d = hypot2(h.x - e.p.x, h.z - e.p.z);
  if (d > 0.12) { e.stance = null; seek(e, h.x, h.z, h.v ?? (d > 6 ? 7 : 4.2), { stop: !h.run, yaw: d < 2 && !h.run ? h.yaw : null }); eyes(e, h.x, 1.6, h.z, 0.3); return; }
  hold(e, h.yaw); if (Math.abs(e.v.x) + Math.abs(e.v.z) < 0.35) e.stance = h.stance;
}

/** The picture cuts to the line while the last ones are still coming up to it: a few steps short of his place, on his way. */
export function comeUp(e, g, yaw, stance, face) {
  const r = own(e, g, 11), wide = Math.abs(e.p.x - g.ballX) > 7, line = stance === 'three' || stance === 'two' || stance === 'center' || stance === 'four' || stance === 'te', back = line ? 0.35 + 0.75 * r : wide ? 0.9 + 1.5 * r : 0.5 + 1.1 * r, side = clamp((g.ballX - e.p.x) * 0.06, -0.9, 0.9) * (0.4 + r);
  e.ai.home = { x: e.p.x, z: e.p.z, yaw, stance, v: 1.5 + 1.5 * r + (wide ? 0.8 : 0) }; e.ai.calm = 1; e.p.x += side; e.p.z -= face * back;
  const h = headingOf(-side, face * back); e.v.x = Math.sin(h) * e.ai.home.v; e.v.z = Math.cos(h) * e.ai.home.v; e.yaw = h;
}
/** How a man waits at the line who has not heard the play yet: the line on two legs with its hands on its thighs, the others at ease. */
const EASE = { three: ['two', 'two', 'knees', 'two'], two: ['two', 'two', 'knees'], four: ['two', 'knees', 'handsOnHips'], te: ['two', 'knees'], wr: ['stand', 'handsOnHips', 'stand', 'wr'], slot: ['stand', 'handsOnHips', 'slot'], back: ['knees', 'back', 'stand'], qbGun: ['stand'], qbUnder: ['stand'], safety: ['safety', 'stand', 'handsOnHips'], db: ['db', 'stand', 'db'] };
function easeBrain(sim, e) {
  if (e.state !== 'up' || e.body) return; const g = sim.game, h = e.ai.home; if (!h) return hold(e); const d = hypot2(h.x - e.p.x, h.z - e.p.z);
  if (d > 0.12) { e.stance = null; seek(e, h.x, h.z, Math.min(h.v, 0.7 + 2.2 * d), { stop: true, yaw: d < 0.5 ? h.yaw : null, sprint: 0 }); eyes(e, h.x, 1.3, h.z + Math.cos(h.yaw) * 3, 0.4); return; }
  hold(e, h.yaw); if (Math.abs(e.v.x) + Math.abs(e.v.z) > 0.35) return; const L = EASE[h.stance]; e.stance = L ? L[Math.floor(own(e, g, 12) * L.length)] : h.stance;
  if (e.slot === 'QB') eyes(e, (e.team ? 1 : -1) * FIELD.HALF_W, 1.7, 0, sim.game.phaseT % 5 < 2.2 ? 0.8 : 0); // to his coach for the call, then over the defense
}
