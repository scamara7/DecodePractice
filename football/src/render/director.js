// The camera operator. Every shot is a small function that says where the camera wants to be; the rig gets it there
// like a real camera on a real crane: it has weight, it never jerks, and it does not trail behind a man who runs at a
// steady pace. Or it cuts, but never while the ball is live.
//
// Gameplay shots serve the player first. On a phone held upright the picture is narrow, so the passing camera swings
// round behind the quarterback until his eyes, his receiver and himself fit; the running camera stays close, looks into
// the cut before it happens, and gets lower and wider as he gets faster.
import { clamp, clamp01, lerp, damp, smooth, wrap, DEG } from '../core/math.js';
import { YD, FIELD } from '../core/units.js';
import { KICK_SHOTS } from './kick-shots.js';
import { insideWall } from './stadium-shape.js';

const v3 = (x = 0, y = 0, z = 0) => ({ x, y, z });

// What the running shot answers. One object, filled again every frame: position, look-at point, lens, how firmly the rig
// follows (rad/s), how fast the thing we follow is moving, blur, and where on the picture the look-at point should sit.
const O = { p: v3(), t: v3(), fov: 45, w: 6, vx: 0, vz: 0, dof: 0, sx: 0, sy: 0 };
function out(px, py, pz, tx, ty, tz, fov, w = 6, vx = 0, vz = 0, dof = 0, sx = 0, sy = 0) {
  O.p.x = px; O.p.y = py; O.p.z = pz; O.t.x = tx; O.t.y = ty; O.t.z = tz; O.fov = fov; O.w = w; O.vx = vx; O.vz = vz; O.dof = dof; O.sx = sx; O.sy = sy; return O;
}
/** Behind a point along a heading: back metres behind it, high metres up, looking at a point ahead metres in front. */
function chase(x, z, yaw, back, high, ahead, ty, fov, w, vx, vz) {
  const s = Math.sin(yaw), c = Math.cos(yaw);
  return out(x - s * back, high, z - c * back, x + s * ahead, ty, z + c * ahead, fov, w, vx, vz);
}
const TALL = (c) => c.aspect < 0.85;
const SHORT = (c) => c.aspect > 1.95;
const face = (dir) => (dir > 0 ? 0 : Math.PI);

/** How far the runner is through the traffic: 0 in the backfield, 1 in the open field. Slow, so the camera breathes. */
function openField(c, s, r, d) { const want = smooth(((r.z - c.losZ) * d + 1) / 9); s.open = s.open === undefined ? want : damp(s.open, want, 1.8, s.dt); return s.open; }

/**
 * What a shot can look at (ctx):
 *   dir, losZ, ballX, aspect, t, live, runPlay       the play
 *   ball {x,y,z}, qb, carrier, focus  positions or null      carrierV, userV {x,z}
 *   receivers [positions], landing {x,z,left,flight}|null, user position or null, target the receiver a ball is thrown to
 *   duty the man or place the user has to cover, heroes [positions], side +1|-1
 */
const SHOTS = {
  // Behind the quarterback. The camera swings away from the man he looks at, so that both stay in a narrow picture.
  pass(c, s) {
    const tall = TALL(c), qb = c.qb || c.ball, d = c.dir, pre = !c.live;
    if (!tall) {
      const fov = lerp(48, 40, clamp01((c.aspect - 1.3) / 0.9)), half = Math.tan(fov * DEG / 2) * c.aspect; let wide = 9;
      for (const r of c.receivers) wide = Math.max(wide, Math.abs(r.x - c.ballX) + 1.4);
      const need = clamp(wide / half, pre ? 13 : 11, pre ? 17 : 13) * s.zoom, depth = Math.max(0, (c.losZ - qb.z) * d), f = c.focus, back = Math.max(need, depth + 10.6), k = f ? clamp((f.x - qb.x) * (pre ? 0.14 : 0.26), -4.5, 4.5) : 0;
      const deep = f && !pre ? clamp((f.z - c.losZ) * d * 0.18, 0, 4) : 0;
      return out(lerp(c.ballX, qb.x, 0.6) - k * 0.8, 3.4 + need * 0.17, c.losZ - d * (back - deep * 0.7), c.ballX * 0.88 + k, 0.7, c.losZ + d * (6.5 + deep), fov, 4);
    }
    // upright phone: find the swing and the distance that fit quarterback and receiver, with the others as company
    const fov = 65, hh = Math.atan(Math.tan(fov * DEG / 2) * c.aspect) * 0.80, b0 = (pre ? 9.8 : 8.2) * s.zoom, was = s.swing ?? 0, f = c.focus || (c.receivers[0] ?? c.ball);
    let best = 1e9, bp = 0, bb = b0, by = 0;
    for (let i = -8; i <= 8; i++) for (let j = 0; j < 4; j++) {
      const phi = i * 4.5 * DEG, b = b0 + j * 1.5, px = qb.x - Math.sin(phi) * b, pz = -b * Math.cos(phi); // z from here on is measured downfield from him
      const aim = (r) => Math.atan2((r.x - px) * 1, (r.z - qb.z) * d - pz);
      const aq = aim(qb), af = aim(f); let lo = Math.min(aq, af), hi = Math.max(aq, af), cost = 0;
      const over = Math.max(0, (hi - lo) / 2 - hh); cost += over * over * 90; let mid = (lo + hi) / 2; const slack = Math.max(0, hh - (hi - lo) / 2);
      let m = 0, n = 0; for (const r of c.receivers) { const w = pre ? 1 : (r.z - f.z) * (r.z - f.z) + (r.x - f.x) * (r.x - f.x) < 150 ? 1 : 0.35; m += aim(r) * w; n += w; } if (n) mid += clamp(m / n - mid, -slack, slack);
      for (const r of c.receivers) { const o = Math.max(0, Math.abs(aim(r) - mid) - hh * 1.1); cost += Math.min(0.12, o * o) * (pre ? 1.6 : 0.7); }
      cost += phi * phi * 0.28 + (b - b0) * (b - b0) * 0.0045 + (phi - was) * (phi - was) * 0.35;
      if (cost < best) { best = cost; bp = phi; bb = b; by = mid; }
    }
    s.swing = damp(was, bp, 5, s.dt || 0); const px = qb.x - Math.sin(bp) * bb, pz = qb.z - d * Math.cos(bp) * bb, h = (1 + bb * 0.60) * lerp(1, s.zoom, 0.4), L = 17;
    return out(px, h, pz, px + Math.sin(by) * L, h - L * 0.35, pz + d * Math.cos(by) * L, fov, c.live ? 4.2 : 3.4);
  },
  // A called run before the runner has the ball: his eyes, the line and the gap he is heading for.
  hand(c, s) {
    const tall = TALL(c), r = c.user || c.qb || c.ball, d = c.dir, hole = c.ballX + (c.holeX ?? 0), x = lerp(r.x, hole, 0.35), yaw = Math.atan2((hole - x) * 0.5, 9 * d), back = (tall ? 5.8 : 7.4) * s.zoom;
    return chase(x, r.z, yaw, back + (c.live ? 0 : 0.8), (tall ? 4.9 : 4.3) * s.zoom, tall ? 5 : 8, 0.7, tall ? 70 : SHORT(c) ? 46 : 50, 4.5, 0, 0);
  },
  // The ball is in the air: get down behind the man who is running under it and hold ball, man and defender.
  air(c, s) {
    const tall = TALL(c), L = c.landing || c.ball, d = c.dir, k = smooth(1 - (c.landing ? c.landing.left / Math.max(0.5, c.landing.flight) : 0)), who = c.target || c.user || L, q = c.qb || c.ball;
    const x = lerp(lerp(c.ball.x, L.x, 0.6 + 0.3 * k), who.x, 0.45 + 0.4 * k), z = lerp(lerp(c.ball.z, L.z, 0.62 + 0.3 * k), who.z, 0.45 + 0.4 * k), yaw = clamp(Math.atan2(L.x - q.x, Math.max(4, (L.z - q.z) * d)) * 0.55, -0.5, 0.5);
    const back = lerp(tall ? 11 : 11.5, tall ? 7 : 7.4, k) * s.zoom, high = lerp(tall ? 7.2 : 5.6, tall ? 4.4 : 3.6, k) + c.ball.y * 0.10, v = c.targetV;
    return chase(x, z, d > 0 ? yaw : Math.PI - yaw, back, high, lerp(4, 4.5, k), lerp(1.4, 0.9, k) + c.ball.y * 0.22 * (1 - k), tall ? 66 : SHORT(c) ? 45 : 48, 4.6, v ? v.x * 0.5 : 0, v ? v.z * 0.5 : 0);
  },
  // Behind the man with the ball. Close enough to see his feet; the hole in the middle of the picture.
  run(c, s) {
    const tall = TALL(c), r = c.carrier || c.ball, d = c.runDir || c.dir, v = c.carrierV || ZERO, sp = Math.hypot(v.x, v.z), open = openField(c, s, r, d), fast = clamp01((sp - 2) / 7);
    const goal = (FIELD.GOAL_Z * d - r.z) * d; // metres to the goal line: near it the camera looks for the pylon, not for the stands
    const turn = clamp(Math.atan2(v.x, Math.max(2.5, v.z * d + 2)) * (0.25 + 0.25 * open), -0.42, 0.42) * fast, yaw = d > 0 ? turn : Math.PI - turn;
    const lead = clamp(v.x * 0.34, -2.2, 2.2), edge = Math.max(0, Math.abs(r.x) - (FIELD.HALF_W - 5)) * Math.sign(r.x), x = r.x + lead * 0.55 - edge * 0.12;
    const back = (tall ? 5.9 : SHORT(c) ? 6.8 : 7.4) * s.zoom - fast * 0.4, high = lerp(tall ? 4.7 : 4.0, tall ? 3.3 : 2.8, open * (0.4 + 0.6 * fast)) * lerp(1, s.zoom, 0.6), ahead = lerp(tall ? 3.2 : 6, tall ? 4.6 : 8, open) - (goal < 9 && goal > 0 ? (9 - goal) * 0.18 : 0);
    const sn = Math.sin(yaw), cs = Math.cos(yaw);
    return out(x - lead * 0.35 - sn * back, high, r.z - cs * back, x + lead * 0.6 + sn * ahead, 0.75, r.z + cs * ahead, (tall ? 68 : SHORT(c) ? 45 : 48) + fast * (tall ? 7 : 8), 7, v.x, v.z);
  },
  // They took it from us and run at the camera: back away from them, never spin round.
  back(c, s) {
    const tall = TALL(c), r = c.carrier || c.ball, d = c.dir, v = c.carrierV || ZERO, u = c.user, x = u ? lerp(r.x, u.x, 0.25) : r.x;
    return out(x * 0.9, tall ? 7.2 : 5.8, r.z - d * (tall ? 15 : 14), x, 0.8, r.z + d * 1, tall ? 64 : SHORT(c) ? 44 : 48, 4.5, v.x * 0.7, v.z);
  },
  // Behind the defender: he is close, the ball is ahead of him, and whoever he has to cover pulls the picture his way.
  defense(c, s) {
    const tall = TALL(c), d = c.dir, u = c.user || (s.u0 ||= v3(c.ballX, 0, c.losZ + d * 6)), b = c.landing || c.carrier || c.qb || c.ball, v = c.userV || ZERO, base = face(-d);
    const bx = b.x - u.x, bz = b.z - u.z, D = Math.hypot(bx, bz), duty = c.duty; let to = D > 0.5 ? Math.atan2(bx, bz) : base;
    if (duty) { const a = Math.atan2(duty.x - u.x, duty.z - u.z), e = wrap(a - to); if (Math.abs(e) < 1.6 && Math.hypot(duty.x - u.x, duty.z - u.z) > 1.5) to += clamp(e * 0.45, -0.4, 0.4); }
    let off = wrap(to - base); if (!c.live) off = clamp(off * 0.6, -0.5, 0.5); else if (Math.abs(off) < 0.9) off *= 0.8;
    const was = s.dyaw ?? off, k = s.fresh ? 1 : 1 - Math.exp(-(c.live ? 3.2 : 4) * clamp01((D - 1.6) / 4) * s.dt); s.dyaw = was + wrap(off - was) * k; const yaw = base + s.dyaw;
    const far = clamp((D - 4) / 16, 0, 1), back = (tall ? lerp(6.6, 7.8, far) : lerp(6.6, 8.2, far)) * s.zoom, high = (tall ? lerp(4.4, 5.6, far) : lerp(3.6, 4.9, far)) * lerp(1, s.zoom, 0.6);
    return chase(u.x, u.z, yaw, back, high, tall ? lerp(4.5, 7, far) : lerp(5.5, 9, far), 0.8, tall ? 68 : SHORT(c) ? 46 : 51, 6, v.x, v.z);
  },
  ...KICK_SHOTS,
  // broadcast: high on the sideline, travelling with the ball and leading it
  sideline(c, s) {
    const tall = TALL(c), r = c.carrier || c.ball, v = c.carrierV || ZERO, L = c.landing, z = clamp((L ? lerp(r.z, L.z, 0.55) : r.z) + c.dir * (c.carrier ? 2.5 : 4), -46, 46), x = L ? lerp(r.x, L.x, 0.5) : r.x;
    return out(-41 * s.side, 14.5, clamp(z, -44, 44), tall ? x * 0.9 : x * 0.55, 0.8, z, tall ? 38 : SHORT(c) ? 22 : 25, 3.2, 0, v.z * 0.6);
  },
  // the cable camera: above and behind, swings with the ball
  cable(c, s) {
    const tall = TALL(c), r = c.carrier || c.ball, d = c.runDir || c.dir, v = c.carrierV || ZERO, back = (tall ? 14 : 13) * s.zoom, x = lerp(c.ballX, r.x, 0.85), L = c.landing, z = L ? lerp(r.z, L.z, 0.6) : c.carrier ? r.z : c.losZ - c.dir * 2, X = L ? lerp(x, L.x, 0.6) : x;
    return out(X * 0.94, (tall ? 10.5 : 8.5) * s.zoom, z - d * back, X, 0.6, z + d * (tall ? 7 : 8), tall ? 64 : SHORT(c) ? 46 : 49, 4.5, v.x * 0.8, v.z);
  },
  // the title screen and the play call: slow, high, beautiful
  aerial(c, s) {
    const a = s.t * 0.045 + (s.seed || 0), r = 46;
    return out(Math.sin(a) * r * 0.8, 21 + Math.sin(s.t * 0.11) * 3, c.losZ * 0.3 + Math.cos(a) * r, 0, 3, c.losZ * 0.4, TALL(c) ? 58 : 40, 2);
  },
  huddle(c, s) { // between plays, drifting toward the line from behind the offense
    const z = c.nextZ ?? c.losZ, x = c.nextX ?? c.ballX, k = Math.min(20, s.t), d = c.nextDir ?? c.dir, a = 0.5 * s.side + k * 0.012, r = (SHORT(c) ? 14 : 10.5) - k * 0.06;
    return out(x + Math.sin(a) * r, 2.5 + k * 0.03, z - d * (7.5 + Math.cos(a) * r), x, 1.05, z - d * 6.6, TALL(c) ? 46 : 32, 2, 0, 0, 0.35);
  },
  // The whistle: same direction, higher, over the heads of everybody who walks back. Shows who is under there and who gets up.
  pile(c, s) {
    const tall = TALL(c), h = c.heroes[0] || c.ball, yaw = s.yaw0 ??= s.from ?? face(c.dir), k = Math.min(2.5, s.t) * 0.25;
    return chase(h.x, h.z, yaw, (tall ? 7.6 : 9) - k, (tall ? 6.6 : 5.6) - k * 0.4, 0.4, 0.5, tall ? 56 : SHORT(c) ? 38 : 40, 3, 0, 0);
  },
  // One man, waist high, from the angle that was found free (s.look, see angles.js). Drifts a little, like a steady hand.
  hero(c, s) {
    const h = c.heroes[0] || c.ball, L = s.look || HERO, a = L.az + s.t * 0.05 * (L.drift || 1), r = L.r - Math.min(1, s.t * 0.16), y = (h.y === undefined ? 1 : h.y) > 0.55 ? 1.42 : 0.55, v = c.heroV || ZERO;
    const A = s.stand ||= v3(h.x, 0, h.z); // the operator stands still and turns with the man
    return out(A.x + Math.sin(a) * r, L.h, A.z + Math.cos(a) * r, h.x, y, h.z, L.fov, 5, v.x, v.z, 0.75, L.sx || 0, L.sy || 0);
  },
  // Replay: the same, but the angle is chosen for the whole clip and the camera pans with the action.
  replay(c, s) {
    const h = c.heroes[0] || c.ball, L = s.look || HERO, V = c.heroV || ZERO, g = c.heroes[1], x = g ? lerp(h.x, g.x, 0.4) : h.x, z = g ? lerp(h.z, g.z, 0.4) : h.z, a = L.az + (s.t - 1) * 0.06 * (L.drift || 1);
    if (L.fixed) return out(L.x, L.h, L.z, x, 1.0, z, L.lens ? clamp(L.lens / Math.max(6, Math.hypot(L.x - x, L.z - z)), 8, 60) : L.fov, 7, 0, 0, 0.5, L.sx || 0, L.sy || 0);
    return out(x + Math.sin(a) * L.r, L.h, z + Math.cos(a) * L.r, x, clamp((h.y || 1) * 0.6 + 0.45, 0.5, 1.6), z, L.fov, 7, V.x, V.z, L.r > 9 ? 0.15 : 0.5, L.sx || 0, L.sy || 0);
  },
  // replay angles that need no search, kept for the film room
  low(c, s) {
    const f = c.heroes[0] || c.ball; return out(clamp(f.x + 7.5 * s.side, -30, 30), 0.95, f.z + c.dir * 5.5, f.x, 1.05, f.z, TALL(c) ? 46 : 34, 4, 0, 0, 0.75);
  },
  high(c, s) {
    const f = c.heroes[0] || c.ball; return out(f.x * 0.7, 11, f.z - c.dir * 15, f.x, 0.6, f.z + c.dir * 2, TALL(c) ? 46 : 36, 3);
  },
  endzone(c, s) {
    const f = c.heroes[0] || c.ball, z = c.dir * (FIELD.END_Z + 9);
    return out(f.x * 0.45, 5.4, z, f.x, 1, f.z, clamp(560 / Math.max(14, Math.abs(z - f.z)), 9, 40) * (TALL(c) ? 1.7 : 1), 3.5, 0, 0, 0.6);
  },
  // the film room: the coaches' tape, all 22 men
  all22(c, s) {
    const tall = TALL(c);
    return out(c.ballX * 0.3, 30, c.losZ - c.dir * 27, tall ? (c.focus ? c.focus.x * 0.6 : 0) : 0, 0, c.losZ + c.dir * 8, tall ? 62 : 44, 2.4);
  },
  // Anywhere a scene wants it: s.path(t, ctx, out) does the work (src/app/show.js).
  scene(c, s) { return s.path ? s.path(s.t, c, out) : SHOTS.aerial(c, s); },
};
const ZERO = { x: 0, z: 0 }, HERO = { az: 0.6, r: 5.8, h: 1.25, fov: 34 };
export const SHOT_NAMES = Object.keys(SHOTS);

// One number that follows another with weight: critically damped. exact 1: it knows how fast its target moves and stays on it.
// exact 0: it trails a fast man by 2 v / w, about two metres at a sprint. The playing cameras are set up with that trail: it is what makes speed felt.
class Follow {
  constructor(x = 0) { this.x = x; this.v = 0; }
  set(x, v = 0) { this.x = x; this.v = v; }
  to(target, w, dt, vt = 0, exact = 0) { const e = this.x + vt * dt * exact - target, u = this.v - vt, k = (u + w * e) * dt, f = Math.exp(-w * dt); this.x = target + (e + k) * f; this.v = vt + (u - w * k) * f; return this.x; }
}

export class Director {
  constructor(camera) {
    this.cam = camera; this.shot = 'aerial'; this.s = { t: 0, dt: 0, fresh: true, side: 1, seed: 0, zoom: 1, look: null, path: null, slideX: 0, slideY: 0 };
    this.p = v3(0, 20, -50); this.t = v3(); this.fov = 45; this.dof = 0; this.trauma = 0; this.shakeScale = 1; this.free = null; this.clock = 0; this.cuts = 0;
    this.f = { x: new Follow(), y: new Follow(), z: new Follow(), yaw: new Follow(), pitch: new Follow(-0.2), dist: new Follow(20), fov: new Follow(45), sx: new Follow(), sy: new Follow() };
  }
  /** Change shot. cut = jump there this frame, else glide. look = an angle from angles.js, path = a move for 'scene'. */
  go(shot, { cut = false, side = this.s.side, seed = 0, force = false, look = null, path = null } = {}) {
    if (this.shot === shot && !force) return;
    const s = this.s; this.shot = shot; s.t = 0; s.fresh = cut; s.side = side; s.seed = seed; s.look = look; s.path = path; s.open = undefined; s.dyaw = undefined; s.yaw0 = undefined; s.stand = null; s.from = this.yaw; if (shot !== 'pass') s.swing = undefined;
    if (cut) this.cuts++;
  }
  /** Impulse in newton seconds: a big tackle is around 400 to 900. */
  hit(impulse, dist) { this.trauma = Math.min(1, this.trauma + clamp01((impulse - 180) / 900) * clamp01(1.4 - dist / 40)); }

  update(dt, ctx) {
    const s = this.s, f = this.f; s.t += dt; s.dt = dt; this.clock += dt;
    let W; if (this.free) { const q = this.free; W = out(q.p.x, q.p.y, q.p.z, q.t.x, q.t.y, q.t.z, q.fov, q.tau ? 1 / q.tau : 60); } else W = SHOTS[this.shot](ctx, s);
    keepIn(W.p); const wx = (W.sx || 0) + s.slideX, wy = (W.sy || 0) + s.slideY; // never written back: a shot may hand out the same object every time
    const dx = W.t.x - W.p.x, dy = W.t.y - W.p.y, dz = W.t.z - W.p.z, flat = Math.hypot(dx, dz), dist = Math.hypot(flat, dy), yaw = Math.atan2(dx, dz), pitch = Math.atan2(dy, flat);
    if (s.fresh) this.dof = W.dof || 0; // a new picture is sharp at once
    if (s.fresh) { f.x.set(W.t.x, W.vx); f.y.set(W.t.y); f.z.set(W.t.z, W.vz); f.yaw.set(yaw); f.pitch.set(pitch); f.dist.set(dist); f.fov.set(W.fov); f.sx.set(wx); f.sy.set(wy); s.fresh = false; } else if (dt > 0) {
      // a new shot takes hold gently: the crane has to get moving first
      const w = W.w * lerp(0.6, 1, clamp01(s.t / 0.7)), now = f.yaw.x, on = this.shot === 'replay' || this.shot === 'hero' ? 1 : 0; f.x.to(W.t.x, w, dt, W.vx, on); f.y.to(W.t.y, w * 0.8, dt); f.z.to(W.t.z, w, dt, W.vz, on);
      f.yaw.to(now + wrap(yaw - now), w * 0.72, dt); f.pitch.to(pitch, w * 0.72, dt); f.dist.to(dist, w * 0.72, dt); f.fov.to(W.fov, 3, dt); f.sx.to(wx, 5, dt); f.sy.to(wy, 5, dt);
    }
    const c0 = Math.cos(f.pitch.x), D = f.dist.x, t = this.t, p = this.p; t.x = f.x.x; t.y = f.y.x; t.z = f.z.x; this.fov = f.fov.x;
    p.x = t.x - Math.sin(f.yaw.x) * c0 * D; p.z = t.z - Math.cos(f.yaw.x) * c0 * D; p.y = Math.max(0.35, t.y - Math.sin(f.pitch.x) * D); keepIn(p);
    this.dof = damp(this.dof, W.dof || 0, 5, dt);
    this.trauma = Math.max(0, this.trauma - dt * 1.7);
    const k = this.trauma * this.trauma * this.shakeScale, c = this.cam, n = this.clock * 26;
    c.position.set(p.x + k * 0.16 * Math.sin(n * 1.1), p.y + k * 0.14 * Math.sin(n * 1.37 + 2), p.z + k * 0.1 * Math.sin(n * 0.9 + 4));
    c.lookAt(t.x, t.y, t.z);
    if (k > 0) c.rotateZ(k * 0.02 * Math.sin(n * 1.21 + 1));
    const sx = f.sx.x, sy = f.sy.x;
    if (Math.abs(c.fov - this.fov) > 1e-3 || c.aspect !== ctx.aspect || this.lx !== sx || this.ly !== sy) { // the lens slides so that the man stands where the picture is free
      this.lx = sx; this.ly = sy; c.fov = this.fov; c.aspect = ctx.aspect;
      if (Math.abs(sx) + Math.abs(sy) > 1e-3) c.setViewOffset(1000 * ctx.aspect, 1000, -sx * 500 * ctx.aspect, sy * 500, 1000 * ctx.aspect, 1000); else if (c.view) c.clearViewOffset(); else c.updateProjectionMatrix(); // (three sets the aspect from the offset, so it has to be a true one)
    }
    c.updateMatrixWorld();
  }
  /** Heading the camera looks along, for camera-relative sticks. */
  get yaw() { return Math.atan2(this.t.x - this.p.x, this.t.z - this.p.z); }
  get focusDist() { return Math.hypot(this.t.x - this.p.x, this.t.y - this.p.y, this.t.z - this.p.z); }
}

/** The stands start behind the wall: below the first rows a camera has to stay inside it. */
function keepIn(p) {
  if (insideWall(p.x, p.z, 0.8) || p.y > 9) return; let a = 0, b = 1; const x = p.x, z = p.z;
  for (let i = 0; i < 12; i++) { const m = (a + b) / 2; if (insideWall(x * m, z * m, 0.8)) a = m; else b = m; } p.x = x * a; p.z = z * a;
}
