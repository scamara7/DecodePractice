// Kicked balls: what a swing of the leg gives the ball, how it flies, what it bounces off.
//
// A swing has a power (how fast the foot is) and a strike (how far from the middle of the ball it lands, -1 early and
// across the ball .. +1 late and behind it). Everything that goes wrong with a kick comes out of those two numbers, so a
// small mistake is a small miss and a big one is a shank.
import { G, BALL, FIELD, YD } from '../core/units.js';
import { clamp, clamp01, lerp, hypot2 } from '../core/math.js';
import { dragK } from './ball.js';

const R = (v) => (v ?? 80) / 100;
/** Per kind: speed at full power (m/s) for a leg of 89, share of it that half a swing keeps, launch angle, drag, end over end. */
export const SWING = {
  fieldgoal: { v: 32.0, low: 0.56, angle: 0.70, cd: 0.285, wide: 0.205, curve: 2.4, tumble: 31 },
  pat:       { v: 32.0, low: 0.56, angle: 0.70, cd: 0.285, wide: 0.205, curve: 2.4, tumble: 31 },
  kickoff:   { v: 33.4, low: 0.55, angle: 0.77, cd: 0.285, wide: 0.20, curve: 2.6, tumble: 33 },
  safetykick:{ v: 33.4, low: 0.55, angle: 0.77, cd: 0.285, wide: 0.20, curve: 2.6, tumble: 33 },
  onside:    { v: 15.5, low: 0.55, angle: 0.20, cd: 0.40, wide: 0.16, curve: 0.5, tumble: 40 },
  punt:      { v: 30.2, low: 0.62, angle: 0.965, cd: 0.20, wide: 0.17, curve: 1.6, tumble: 0 },
};
/** Past this the leg is no longer under control: more speed, but every mistake counts for more. */
export const OVER = 0.93;

/**
 * What the ball gets. o = { power 0..1, strike -1..1, turn radians to the kicker's right, leg 0..99, flat 0..1 }.
 * Returns { speed, angle, turn, curve, cd, tumble, wobble, mis }.
 */
export function swing(kind, { power, strike = 0, turn = 0, leg = 89, flat = 0 }) {
  const S = SWING[kind], over = clamp01((power - OVER) / (1 - OVER)), e = strike * (1 + 0.55 * over), a = Math.abs(e), mis = clamp01((a - 0.55) / 0.6);
  const v = S.v * (0.80 + 0.225 * R(leg)) * lerp(S.low, 1, power) * (1 - 0.05 * a * a - 0.16 * mis);
  return { speed: v, angle: (S.angle - 0.10 * flat) * (1 - 0.42 * mis), turn: turn + S.wide * e * (1 + 0.4 * mis), curve: S.curve * e, cd: S.cd + 0.16 * mis + (kind === 'punt' ? 0.10 * a : 0), tumble: S.tumble, wobble: clamp01(0.12 + a), mis };
}

/** Send it. yaw = the way the ball should start, before the swing turns it. */
export function launch(sim, by, kind, yaw, s) {
  const b = sim.ball, h = yaw - s.turn, c = Math.cos(s.angle); // turning right is a smaller heading: his left is +x when he faces +z
  b.state = 'air'; b.kind = kind === 'punt' ? 'punt' : kind === 'fieldgoal' || kind === 'pat' ? 'kick' : 'kickoff'; b.holder = -1; b.from = by.id; b.to = -1; b.live = true;
  b.v.x = Math.sin(h) * c * s.speed; b.v.z = Math.cos(h) * c * s.speed; b.v.y = Math.sin(s.angle) * s.speed;
  b.cd = s.cd; b.curve = s.curve; b.tumble = s.tumble; b.wobble = s.wobble; b.spin = kind === 'punt' ? 52 * (1 - 0.6 * s.wobble) : 0; b.end = 0; b.t = 0; b.bounces = 0; b.touched = false;
  for (const p of sim.players) p.hasBall = false;
  const L = land(b, sim.env, {}); b.flight = L.t; b.target.x = L.x; b.target.y = 0; b.target.z = L.z; b.apex = L.top;
}

/** One tick of a kicked ball through the air, wind and side spin included. */
export function fly(b, dt, env) {
  const w = env ? env.wind : zero, rx = b.v.x - w.x, ry = b.v.y, rz = b.v.z - w.z, s = Math.sqrt(rx * rx + ry * ry + rz * rz), k = dragK(b.cd) * s, h = hypot2(b.v.x, b.v.z) || 1, side = (b.curve || 0) * clamp(s / 22, 0, 1.4);
  // side spin pushes to the kicker's right when curve is positive: right of heading (x, z) is (-z, x)
  b.v.x += (-k * rx - b.v.z / h * side) * dt; b.v.y -= (k * ry + G) * dt; b.v.z += (-k * rz + b.v.x / h * side) * dt;
  b.p.x += b.v.x * dt; b.p.y += b.v.y * dt; b.p.z += b.v.z * dt; b.t += dt;
}
const zero = { x: 0, z: 0 };

/** How it lies in the air: a spiral follows its path, a place kick turns end over end. */
export function point(b, dt) {
  const v = Math.sqrt(b.v.x * b.v.x + b.v.y * b.v.y + b.v.z * b.v.z) || 1;
  if (!b.tumble) { const k = Math.min(1, dt * 7); b.axis.x += (b.v.x / v - b.axis.x) * k; b.axis.y += (b.v.y / v - b.axis.y) * k; b.axis.z += (b.v.z / v - b.axis.z) * k; const l = Math.hypot(b.axis.x, b.axis.y, b.axis.z) || 1; b.axis.x /= l; b.axis.y /= l; b.axis.z /= l; return; }
  b.end = ((b.end || 0) + b.tumble * dt) % (Math.PI * 2); const h = hypot2(b.v.x, b.v.z) || 1, c = Math.cos(b.end), s = -Math.sin(b.end); // the top comes back toward the kicker
  b.axis.y = c; b.axis.x = b.v.x / h * s; b.axis.z = b.v.z / h * s;
}

const T = { p: { x: 0, y: 0, z: 0 }, v: { x: 0, y: 0, z: 0 }, cd: 0, curve: 0, t: 0 };
/** Where and when it comes down to height y, and how high it goes. */
export function land(b, env, out = {}, y = BALL.B) {
  T.p.x = b.p.x; T.p.y = b.p.y; T.p.z = b.p.z; T.v.x = b.v.x; T.v.y = b.v.y; T.v.z = b.v.z; T.cd = b.cd; T.curve = b.curve; T.t = 0; let top = b.p.y;
  for (let i = 0; i < 300; i++) { fly(T, 1 / 30, env); if (T.p.y > top) top = T.p.y; if (T.p.y <= y && T.v.y < 0) break; }
  out.x = T.p.x; out.z = T.p.z; out.t = T.t; out.top = top; return out;
}
/** Height and sideways miss when a kick from `from` reaches the plane z = plane. null if it never gets there. */
export function atPlane(b, env, plane, out = {}) {
  T.p.x = b.p.x; T.p.y = b.p.y; T.p.z = b.p.z; T.v.x = b.v.x; T.v.y = b.v.y; T.v.z = b.v.z; T.cd = b.cd; T.curve = b.curve; T.t = 0; const s = Math.sign(plane - b.p.z);
  for (let i = 0; i < 300; i++) { fly(T, 1 / 30, env); if ((T.p.z - plane) * s >= 0) { out.x = T.p.x; out.y = T.p.y; out.t = T.t; return out; } if (T.p.y < 0) return null; }
  return null;
}

const probe = { p: { x: 0, y: 0.2, z: 0 }, v: { x: 0, y: 0, z: 0 }, cd: 0, curve: 0 }, _l = {};
/** Yards a clean kick of this power carries, no wind. For place kicks: the longest kick that still clears the bar. */
export function carry(kind, power, leg, over = 0) {
  const s = swing(kind, { power, leg }); probe.p.x = probe.p.z = 0; probe.p.y = kind === 'punt' ? 0.6 : 0.2; probe.v.x = 0; probe.v.z = Math.cos(s.angle) * s.speed; probe.v.y = Math.sin(s.angle) * s.speed; probe.cd = s.cd; probe.curve = 0;
  land(probe, null, _l, over || BALL.B); return _l.z / YD;
}
/** The power that carries `yards`. */
export function powerFor(kind, yards, leg, over = 0) {
  let lo = 0, hi = 1; if (carry(kind, 1, leg, over) <= yards) return 1;
  for (let i = 0; i < 12; i++) { const m = (lo + hi) / 2; if (carry(kind, m, leg, over) < yards) lo = m; else hi = m; } return hi;
}

// ---- the goal ------------------------------------------------------------------------------------------------------
export const POST = { r: 0.083, x: FIELD.POST_HALF_W + 0.083, y: FIELD.CROSSBAR_Y, top: FIELD.UPRIGHT_TOP };
const FAT = 0.105;                                 // how far the skin of a tumbling ball is from its middle, on average
/** Bounce off an upright or the bar if it is touching one. Returns true when it did. */
export function goalpost(b) {
  const e = Math.sign(b.p.z), z = b.p.z - e * FIELD.END_Z; if (Math.abs(z) > 0.6 || b.p.y < POST.y - 0.4) return false;
  let nx = 0, ny = 0, nz = z, r = POST.r + FAT;
  const side = Math.sign(b.p.x) || 1;
  if (b.p.y > POST.y && b.p.y < POST.top && Math.abs(Math.abs(b.p.x) - POST.x) < r) { nx = b.p.x - side * POST.x; r -= 0.02; } else if (Math.abs(b.p.x) < POST.x + POST.r) ny = b.p.y - POST.y; else return false;
  const d = Math.sqrt(nx * nx + ny * ny + nz * nz); if (d >= r || d < 1e-6) return false;
  nx /= d; ny /= d; nz /= d; const vn = b.v.x * nx + b.v.y * ny + b.v.z * nz; b.p.x += nx * (r - d); b.p.y += ny * (r - d); b.p.z += nz * (r - d);
  if (vn >= 0) return false;
  const j = -1.52 * vn; b.v.x += nx * j; b.v.y += ny * j; b.v.z += nz * j; b.v.x *= 0.9; b.v.z *= 0.9; b.curve = 0; b.tumble *= -0.6; return true;
}
/** Has it gone through? 'good' 'miss' or '' while it is still on its way. dir = the way it was kicked. */
export function judge(b, dir) {
  if ((b.p.z * dir) < FIELD.END_Z + POST.r + FAT) return '';
  return Math.abs(b.p.x) < FIELD.POST_HALF_W && b.p.y > POST.y ? 'good' : 'miss';
}

/** A football on the turf goes where its ends send it. */
export function bounce(b, rng, soft = 1) {
  const h = hypot2(b.v.x, b.v.z), down = -b.v.y; b.p.y = BALL.B; b.bounces++;
  const up = down * rng.range(0.30, 0.58) * soft, turn = rng.normal(0, b.kind === 'punt' ? 0.5 : 0.42), keep = clamp(rng.normal(b.kind === 'punt' ? 0.42 : 0.56, 0.17), 0.05, 0.92), c = Math.cos(turn), s = Math.sin(turn), x = b.v.x, z = b.v.z, back = b.kind === 'punt' && b.bounces === 1 && rng.chance(0.2) ? -0.5 : 1;
  b.v.x = (x * c - z * s) * keep * back; b.v.z = (z * c + x * s) * keep * back; b.v.y = up < 0.7 ? 0 : up; b.curve = 0; b.cd = 0.45; b.spin = 0; b.tumble = clamp(h * 2.2, 4, 26) * (back || 1);
  if (h * keep < 0.5 && b.v.y === 0) b.v.x = b.v.z = 0;
}
/** On the ground: it wobbles along and stops. */
export function roll(b, dt) {
  const s = hypot2(b.v.x, b.v.z), k = s > 0 ? Math.max(0, s - (2.6 + 0.12 * s) * dt) / s : 0; b.v.x *= k; b.v.z *= k; b.p.x += b.v.x * dt; b.p.z += b.v.z * dt; b.p.y = BALL.B + Math.abs(Math.sin((b.end || 0))) * 0.05 * Math.min(1, s / 2); b.tumble = s * 5; b.t += dt;
}
