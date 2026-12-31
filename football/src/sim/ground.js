// The men on the grass and those around them. As long as somebody is a physical body, physics keeps the bodies apart (body.js). This does
// it for everybody else: whoever gets up finds his way out beside the men who still lie there, and nobody on his feet stands in one of them.
import { Body, NP, PART, capsules, overlap } from './body.js';
import { hypot2 } from '../core/math.js';
import { makeWorldPose } from '../anim/skeleton.js';

const W = makeWorldPose(), shape = new Body(), E = Array.from({ length: 22 }, () => new Float64Array(NP * 6)), men = [], _o = { d: 0, x: 0, z: 0 };
const lies = (e) => !!e.body || e.state === 'down' || e.state === 'getup';
/** How readily he makes way, and how fast (metres a second): he who lies there hardly, he who is busy getting up does it as he goes. */
const GIVES = { down: 0.25, getup: 1, up: 1.4 }, FAST = { down: 0.4, getup: 1.25, up: 1.5 }, TRUNK = [PART.pelvis, PART.chest, PART.head, PART.thighL, PART.thighR];
const helps = (a, b) => a.ai.near && a.ai.helps === b.id;

/** draw(sim, e, W): how he stands or lies there now. */
export function makeRoom(sim, dt, draw) {
  men.length = 0; const dead = sim.play.dead; let some = dead; for (const e of sim.players) if (e.onField && lies(e)) { men.push(e); if (!e.body) some = true; } const n = men.length; if (!n || !some) return;
  if (dead) for (const e of sim.players) if (e.onField && !lies(e) && e.p.y < 0.3 && !e.hold && !(e.holds && e.holds.length)) for (let i = 0; i < n; i++) if (hypot2(men[i].p.x - e.p.x, men[i].p.z - e.p.z) < 1.5) { men.push(e); break; }
  for (const e of men) { if (e.body) capsules(e.body, E[e.id]); else { draw(sim, e, W); shape.s = e.ph.scale; shape.pose(W); capsules(shape, E[e.id]); } }
  for (let i = 0; i < n; i++) for (let j = i + 1; j < men.length; j++) {
    const a = men[i], b = men[j]; if (a.body && b.body || hypot2(a.p.x - b.p.x, a.p.z - b.p.z) > 2 || helps(a, b) || helps(b, a)) continue; if (overlap(E[a.id], a.ph.scale, E[b.id], b.ph.scale, _o).d < 0.015) continue;
    const p = a.body ? 0 : GIVES[a.state] ?? 0, q = b.body ? 0 : GIVES[b.state] ?? 0, s = p + q; if (!s) continue; const { d, x, z } = _o; give(a, x * p / s, z * p / s, dt); give(b, -x * q / s, -z * q / s, dt); if (a.body) nudge(a.body, x, z, d, dt); if (b.body) nudge(b.body, -x, -z, d, dt);
  }
}
/** He goes there, no faster than a man in his place can; on his feet he takes a step. */
function give(e, x, z, dt) {
  const l = hypot2(x, z); if (l < 1e-4 || e.body) return; const k = Math.min(0.45, FAST[e.state] * dt / l); e.p.x += x * k; e.p.z += z * k; if (e.state !== 'up') return;
  const v = (e.v.x * x + e.v.z * z) / l, want = Math.min(1.3, l * 8); if (v < want) { const u = (want - v) * 0.25 / l; e.v.x += x * u; e.v.z += z * u; }
}
/** A physical body feels somebody getting up against it. */
function nudge(b, x, z, d, dt) { const l = hypot2(x, z) || 1, v = Math.min(0.7, d * 6), k = Math.min(1, dt * 9); b.still = 0; for (const i of TRUNK) { const n = (b.V[i * 3] * x + b.V[i * 3 + 2] * z) / l; if (n < v) { b.V[i * 3] += x / l * (v - n) * k; b.V[i * 3 + 2] += z / l * (v - n) * k; } } }

/** How much of others is in his way when he gets up along these places: [x, z] pairs. */
export function inTheWay(sim, e, at) {
  let s = 0; for (const o of sim.players) {
    if (o === e || !o.onField || hypot2(o.p.x - e.p.x, o.p.z - e.p.z) > 2.6) continue; const b = o.body, flat = lies(o); if (!flat) { for (let k = 0; k < at.length; k += 2) s += 0.4 * Math.max(0, 0.55 - hypot2(at[k] - o.p.x, at[k + 1] - o.p.z)); continue; }
    const c = Math.sin(o.yaw), f = Math.cos(o.yaw), m = o.ai.prone === false ? -1 : 1; for (const r of [-0.8, -0.4, 0, 0.35, 0.65]) { let x, z; if (b) { const i = (r < -0.6 ? PART.shinL : r < -0.2 ? PART.thighR : r < 0.2 ? PART.pelvis : r < 0.5 ? PART.chest : PART.head) * 3; x = b.X[i]; z = b.X[i + 2]; } else { x = o.p.x + c * r * m; z = o.p.z + f * r * m; } for (let k = 0; k < at.length; k += 2) s += Math.max(0, 0.42 - hypot2(at[k] - x, at[k + 1] - z)); }
  }
  return s;
}
