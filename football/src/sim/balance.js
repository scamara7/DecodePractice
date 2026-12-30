// Staying on your feet. A standing man is an upside-down pendulum: his mass sits a metre above his feet, and when
// something pushes the mass away from the feet, the feet have to run after it. If they cannot get there in time he falls.
//
//   e.tip   { x, z } metres his centre of mass is off his feet, beyond the lean he chose himself
//   e.tipV  { x, z } how fast that is growing
//   e.free  0..1 how free his legs are to step (a man held by the ankles has none)
//
//   e.jar   { n, x, z, turn } the last blow he took on his feet: how fast it throws his shoulders which way (m/s) and turns them about him; n counts. Only for the eye
//   e.save  { t, x, z, deep } he was all but down and has put a hand on the turf in this direction: for a moment that carries him. deep: how far he went down, 0..1
//
// The number that decides is the capture point, tip + tipV / w with w = sqrt(g / height): where he would have to put a
// foot right now to come to rest. Everything here is two-dimensional and cheap; the fall itself is body.js.
import { G } from '../core/units.js';
import { clamp, clamp01 } from '../core/math.js';

export const COM_Y = 0.56;                        // standing centre of mass as a share of body height, pads included
export function balanceOf(e) { if (!e.tip) { e.tip = { x: 0, z: 0 }; e.tipV = { x: 0, z: 0 }; e.free = 1; } return e.tip; }
export function clearBalance(e) { balanceOf(e); e.tip.x = e.tip.z = e.tipV.x = e.tipV.z = 0; e.free = 1; e.save = null; }
/** How long the hand is down, how far out he has to be before he needs it, how much further it lets him go. */
export const SAVE = { dur: 0.52, from: 0.5, more: 1.5 };

/** How far away the capture point may get before no step can save him. Low, strong, agile men reach further. */
export function footing(e) {
  const r = e.rt || {}, legs = ((r.balance ?? ((r.trucking ?? 65) + (r.agility ?? 65)) / 2) - 40) / 59;
  return (0.50 + 0.30 * clamp01(legs)) * (0.92 + 0.22 * clamp01(e.padLevel ?? 0.3)) * (0.32 + 0.68 * (e.free ?? 1)) * (0.85 + 0.15 * clamp01((e.stamina ?? 1) * 1.5)) * e.ph.scale;
}
/** Distance of the capture point, 0 = standing square over his feet. */
export function offFeet(e) { const w = Math.sqrt(G / (COM_Y * e.height)), x = e.tip.x + e.tipV.x / w, z = e.tip.z + e.tipV.z / w; return Math.sqrt(x * x + z * z); }

/** An impulse (N s) at a height above the ground. High hits turn him over, low hits take the feet from under him. */
export function shove(e, jx, jz, height) {
  balanceOf(e); const im = 1 / e.mass, share = clamp(0.5 + (height / (COM_Y * e.height) - 1) * 0.95, -0.35, 1.0) * (1 - 0.35 * clamp01((e.padLevel ?? 0.3) - 0.3));
  e.v.x += jx * im * (1 - share); e.v.z += jz * im * (1 - share); e.tipV.x += jx * im * share; e.tipV.z += jz * im * share;
}

/** Pads have met and he stands: his shoulders are thrown back and round, and his head goes after them (motion.js). turn: how far beside his middle he was hit, metres. */
export function jar(e, x, z, turn = 0) { const j = e.jar || (e.jar = { n: 0, x: 0, z: 0, turn: 0 }), v = Math.sqrt(x * x + z * z), k = v > 4.5 ? 4.5 / v : 1; j.n++; j.x = x * k; j.z = z * k; j.turn = turn * v * k; }

/** Once a tick for every man on his feet: the feet chase the mass. Returns true if he is past saving. */
export function stepBalance(e, dt, env) {
  const t = e.tip; if (!t) return false; const tv = e.tipV, s = e.save; if (s && (s.t += dt) > 1.6) e.save = null;     // (not every other step)
  if (t.x === 0 && t.z === 0 && tv.x === 0 && tv.z === 0) return false;
  const w2 = G / (COM_Y * e.height), w = Math.sqrt(w2), cx = t.x + tv.x / w, cz = t.z + tv.z / w, c = Math.sqrt(cx * cx + cz * cz), sure = footing(e), reach = s && s.t < SAVE.dur ? sure * SAVE.more : sure;
  if (e.hasBall && !s && c > SAVE.from * sure && c < SAVE.more * sure && !(e.holds && e.holds.length) && e.v.x * e.v.x + e.v.z * e.v.z > 3) { e.save = { t: 0, x: cx / c, z: cz / c, deep: clamp(0.45 + 1.1 * (c / sure - SAVE.from), 0.45, 1) }; return false; }
  if (c > reach) return true;
  // steps: as hard as his legs allow, harder the further out he is
  const most = 0.92 * e.ph.alat * (env ? env.traction : 1) * (0.25 + 0.75 * (e.free ?? 1)), a = c > 1e-5 ? Math.min(most, w2 * c * 2.1) / c : 0, ax = cx * a, az = cz * a;
  tv.x += (w2 * t.x - ax) * dt; tv.z += (w2 * t.z - az) * dt; e.v.x += ax * dt; e.v.z += az * dt;
  const drag = 1 - (reach > sure ? 7 : 2.2) * dt; tv.x *= drag; tv.z *= drag; t.x += tv.x * dt; t.z += tv.z * dt;
  if (Math.abs(t.x) + Math.abs(t.z) + Math.abs(tv.x) + Math.abs(tv.z) < 0.012) t.x = t.z = tv.x = tv.z = 0;
  e.balance = Math.min(e.balance ?? 1, clamp(1 - 0.85 * c / reach, 0.08, 1));
  return false;
}
