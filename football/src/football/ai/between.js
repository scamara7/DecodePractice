// What the 22 men do when the ball is not live: line up, get set, walk back after the whistle.
import { hold, seek, eyes } from './common.js';
import { hypot2 } from '../../core/math.js';
import { afterBrain, huddleBrain, sidelineBrain } from './after.js';

export function betweenBrain(sim, e, dt) {
  if (!sim.settings.fast) { const ph = sim.game.phase; if ((ph === 'dead' && !sim.play.special) || ph === 'final') return afterBrain(sim, e); if (ph === 'playcall') return huddleBrain(sim, e); if (ph === 'coin' || ph === 'halftime') return sidelineBrain(sim, e); }
  if (e.state !== 'up' || e.body) return;
  const h = e.ai.home; if (!h || sim.game.phase !== 'presnap') return hold(e);
  const d = hypot2(h.x - e.p.x, h.z - e.p.z);
  if (d > 0.12) { e.stance = null; seek(e, h.x, h.z, d > 6 ? 7 : 4.2, { stop: true, yaw: d < 2 ? h.yaw : null }); eyes(e, h.x, 1.6, h.z, 0.3); return; }
  hold(e, h.yaw); if (Math.abs(e.v.x) + Math.abs(e.v.z) < 0.35) e.stance = h.stance;
}
