// How a man gets up from the grass. The movements come from recordings (tools/motion/rises.mjs): each has its length, the moment he
// stands, and the way he travels on it, for nobody gets up on the spot: from his belly he pushes himself back over his knees, from
// his back he rocks forward onto his feet. Here one is picked that fits how he lies, it is decided how much of a hurry he is in, and
// he is moved along it. The animation only shows where on it he is (e.rise).
import { TIMES } from '../anim/action-times.js';
import { inTheWay } from './ground.js';
import { clamp, clamp01, lerp, smoothstep, wrap } from '../core/math.js';

const FLAT = { belly: ['getupFrontKnee', 'getupFront', 'getupFrontCrawl'], back: ['getupBack', 'getupBackRoll'] }, SIDE = { belly: 'getupFrontTired', back: 'getupBackKnee' };
/** He is on his feet that fast (seconds) when the ball is still in play; after the whistle he takes the time the recording has, more or less. */
const LIVE = 1.12;
const _a = [0, 0, 0, 0, 0], _b = [0, 0, 0, 0, 0], _at = new Float64Array(8), PLACES = [0.45, 0.65, 0.82, 1];

/** Where he is on his way up t seconds into the movement: [to his left, ahead, turned, height of his hips, of his chest]. */
function way(T, t, out) { const P = T.path, x = clamp01(t / T.dur) * (P.length - 1), i = Math.min(P.length - 2, Math.floor(x)), u = x - i; for (let k = 0; k < 5; k++) out[k] = lerp(P[i][k], P[i + 1][k], u); return out; }
/** A number from 0 to 1, his own on this play. */
const mine = (sim, e, k) => { const v = (e.id + 1) * (0.618 + 0.1371 * k) + (sim.game?.playNo || 0) * (0.3819 + 0.0713 * k); return v - Math.floor(v); };

/** What physics leaves behind when it lets go of him: how he lies, as rise.js wants to know it. Q: rotation of his chest; hips, chest: their heights for a man of the size of the recordings. */
export function lying(Q, o, hips, chest) { return { front: 2 * (Q[o + 1] * Q[o + 2] - Q[o + 3] * Q[o]), low: 2 * (Q[o] * Q[o + 1] + Q[o + 3] * Q[o + 2]) > 0 ? -1 : 1, hips, chest }; }

/** He begins to get up. pulled: a team mate has him by the hand and does half of the work, on the spot. */
export function startRise(sim, e, pulled = false) {
  const L = e.lies || { front: e.ai.prone === false ? 1 : -1, low: 1, hips: 0.15, chest: 0.17 }, belly = L.front < 0, dead = sim.play.dead, key = belly ? 'belly' : 'back', heavy = clamp01((e.mass - 92) / 48), weary = 1 - clamp01((e.stamina ?? 1) * 1.3), H = sim.play.honour;
  let clip, mirrored = false, at = 0;
  if (pulled) clip = belly ? 'pulledFront' : 'pulledBack';
  else {
    // The movement that suits how he lies, how heavy and how tired he is, and that takes him where nobody lies in his way.
    const aside = Math.abs(L.front) < 0.62, own = mine(sim, e, 3), F = FLAT[key], first = aside || dead && belly && own < 0.25 * weary + 0.2 * heavy ? SIDE[key] : F[Math.floor(mine(sim, e, 4) * F.length * (1 - 0.3 * heavy))], flip = mine(sim, e, 5) < 0.5; let least = 1e9; // (big men go over a knee)
    for (const c of [first, ...F, SIDE[key]]) { if (c === first && clip || aside && c !== first && least < 0.5) continue; const T = TIMES[c], m = T.low ? L.low !== T.low : flip, s = e.ph.scale || 1, C = Math.cos(e.yaw), Q = Math.sin(e.yaw); for (let k = 0; k < 4; k++) { way(T, T.up * PLACES[k], _a); const x = _a[0] * (m ? -1 : 1) * s, z = _a[1] * s; _at[k * 2] = e.p.x + x * C + z * Q; _at[k * 2 + 1] = e.p.z + z * C - x * Q; } const v = inTheWay(sim, e, _at) + (c === first ? 0 : 0.12); if (v < least) { least = v; clip = c; mirrored = m; } }
    // On his knees already, or half sitting: he goes on from there.
    if (L.hips > 0.3 || L.chest > 0.38) { let best = 9; const T = TIMES[clip]; for (let t = 0; t < T.up * 0.55; t += T.dur / 48) { way(T, t, _a); const d = Math.abs(_a[3] - L.hips) + Math.abs(_a[4] - L.chest) + t * 0.05; if (d < best) { best = d; at = t; } } }
  }
  const T = TIMES[clip], glad = H?.by === e.id && H.kind !== 'first' && H.kind !== 'big', rate = pulled ? 0.8 : !dead ? T.up / (LIVE * (1 + 0.18 * heavy + 0.2 * weary)) : glad ? (H.kind === 'td' || H.kind === 'turnover' ? 2 : 1.5) - 0.2 * heavy : clamp(1.13 - 0.26 * heavy - 0.3 * weary + 0.18 * (mine(sim, e, 6) - 0.5) + (H?.by === e.id || sim.game?.result?.by === e.id ? 0.08 : 0), 0.72, 1.2);
  way1(T, at, _a); e.rise = { clip, mirrored, belly, pulled, t: at, rate, up: T.up, yaw: e.yaw, turn: 0, x: _a[0], z: _a[1] };
}
const way1 = (T, t, out) => (T.path ? way(T, t, out) : out.fill(0));

/** One tick of it. True once he stands. */
export function stepRise(sim, e, dt) {
  const r = e.rise, T = TIMES[r.clip]; r.t = Math.min(T.dur, r.t + dt * r.rate);
  if (T.path) {
    way(T, r.t, _b); const s = e.ph.scale || 1, m = r.mirrored ? -1 : 1, x = (_b[0] - r.x) * m * s, z = (_b[1] - r.z) * s, c = Math.cos(r.yaw), q = Math.sin(r.yaw); r.x = _b[0]; r.z = _b[1];
    e.p.x += x * c + z * q; e.p.z += z * c - x * q; e.yaw = wrap(r.yaw + _b[2] * m + r.turn * smoothstep(0.45, 1, r.t / T.up));
  }
  return r.t >= T.up;
}
/** How far up he is, 0 lying to 1 standing. */
export const risen = (e) => (e.state === 'getup' && e.rise ? clamp01(e.rise.t / e.rise.up) : e.state === 'up' ? 1 : 0);
