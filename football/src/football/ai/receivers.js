// Receivers: running the route, and going to get the ball once it is thrown.
import { hypot2 } from '../../core/math.js';
import { seek, hold, yawTo, eyes } from './common.js';
import { runRoute } from './routes.js';
import { LINEMEN, blockFor } from './line.js';
import { timeToCover } from '../../sim/move.js';
import { speedOf } from '../../sim/player.js';
import { predictBall } from '../../sim/ball.js';

const _b = { x: 0, y: 0, z: 0 };

export function routeBrain(sim, e) {
  const qb = sim.players[sim.play.qb];
  if (!e.ai.legs) return hold(e, yawTo(e, qb.p.x, qb.p.z));
  if (!e.ai.route) e.ai.route = { leg: 0 };
  const s = runRoute(e, e.ai.legs, e.ai.route, qb.p.x, qb.p.z);
  if (s !== 'run' || e.ai.route.leg > 0) eyes(e, qb.p.x, 1.7, qb.p.z, 0.8);
  else eyes(e, e.p.x + e.v.x * 3, 1.6, e.p.z + e.v.z * 3, 0.6);
}

export function ballInAirOffense(sim, e) {
  const b = sim.ball, me = b.to === e.id;
  if (!me) { // everyone else turns into a blocker near the catch
    const r = b.to >= 0 ? sim.players[b.to] : null;
    if (r && !LINEMEN.has(e.slot)) return blockFor(sim, e, r);
    return hold(e, yawTo(e, b.p.x, b.p.z));
  }
  playBall(sim, e);
}

/** Go to where the ball can be caught. Used by both sides. Returns the time he gets there minus the ball's. */
export function playBall(sim, e) {
  const b = sim.ball, reach = e.ph.reach - 0.15;
  // first point on the path low enough to touch that he can get to in time; else the best chance
  let best = null, bestSlack = -1e9;
  for (let t = 0.05; t < 4; t += 0.1) {
    predictBall(b, t, _b);
    if (_b.y < 0.3) break;
    if (_b.y > reach) continue;
    const d = Math.max(0, hypot2(_b.x - e.p.x, _b.z - e.p.z) - 0.35), slack = t - timeToCover(e, d, speedOf(e) * 0.8);
    if (slack > bestSlack) { bestSlack = slack; best = { x: _b.x, y: _b.y, z: _b.z, t }; }
    if (slack > 0.05) break;
  }
  if (!best) { hold(e, yawTo(e, b.p.x, b.p.z)); return -9; }
  const d = hypot2(best.x - e.p.x, best.z - e.p.z);
  const v = bestSlack < 0.3 ? 99 : Math.min(e.ph.vmax, d / Math.max(0.1, best.t - 0.12)); // no time to spare: run
  seek(e, best.x, best.z, Math.max(v, Math.min(d * 6, 3)), { yaw: d < 2.5 && speedOf(e) < 4 ? yawTo(e, b.p.x, b.p.z) : null });
  eyes(e, b.p.x, b.p.y, b.p.z);
  return bestSlack;
}

