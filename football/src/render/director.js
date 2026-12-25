// The camera operator. Every shot is a small function that says where the camera wants to be; the rig gets it there
// smoothly, or cuts. Gameplay shots serve the player first: on a phone held upright the camera turns with the
// quarterback's eyes, because that is all a quarterback can see anyway.
import { clamp, clamp01, lerp, damp, smooth } from '../core/math.js';
import { YD, FIELD } from '../core/units.js';

const v3 = (x = 0, y = 0, z = 0) => ({ x, y, z });
const mix = (a, b, t) => v3(lerp(a.x, b.x, t), lerp(a.y, b.y, t), lerp(a.z, b.z, t));

/**
 * What a shot can look at (ctx):
 *   dir, losZ, ballX, aspect, t       the play
 *   ball {x,y,z}, qb, carrier, focus  positions or null    men(i) -> position
 *   receivers [positions], landing {x,z,t}|null, user position or null, heroes [positions], side +1|-1
 */
const SHOTS = {
  // behind the quarterback, everything a passer needs on screen
  pass(c, s) {
    const tall = c.aspect < 0.85, qb = c.qb || c.ball, fov = tall ? 56 : lerp(47, 38, clamp01((c.aspect - 1.3) / 1.0));
    const half = Math.tan(fov * Math.PI / 360) * c.aspect;
    let wide = 9; for (const r of c.receivers) wide = Math.max(wide, Math.abs(r.x - c.ballX) + 1.6);
    const need = clamp(wide / half, 15.5, tall ? 20 : 25) * s.zoom, depth = Math.max(0, (c.losZ - qb.z) * c.dir);
    const back = tall ? 17.5 * s.zoom : need, f = c.focus;
    const x0 = lerp(c.ballX, qb.x, 0.55), zc = c.losZ - c.dir * Math.max(back, depth + 7.5);
    const p = v3(x0, tall ? 9.6 * s.zoom : 4.6 + need * 0.17, zc);
    const ahead = tall ? 11 : 12.5, t = v3(lerp(c.ballX, 0, 0.12), 0.6, c.losZ + c.dir * ahead);
    if (f) { const k = tall ? 0.78 : 0.16; t.x = lerp(t.x, f.x, k); t.z = lerp(t.z, Math.max(f.z * c.dir, (c.losZ + c.dir * 6) * c.dir) * c.dir, tall ? 0.3 : 0.1); p.x = lerp(p.x, f.x, tall ? -0.1 : 0); }
    return { p, t, fov, tau: s.fresh ? 0 : 0.34 };
  },
  // the ball is in the air: ride along, keep the catch in the picture
  air(c, s) {
    const tall = c.aspect < 0.85, L = c.landing || c.ball, k = clamp01(1 - (c.landing ? c.landing.left / Math.max(0.5, c.landing.flight) : 0));
    const back = lerp(tall ? 17 : 15, tall ? 12 : 10.5, k), fx = lerp(c.ball.x, L.x, 0.55 + 0.3 * k), fz = lerp(c.ball.z, L.z, 0.6 + 0.3 * k);
    return { p: v3(lerp(fx, c.ballX, 0.25), lerp(tall ? 8.5 : 6.2, 4.6, k) + c.ball.y * 0.12, fz - c.dir * back), t: v3(lerp(c.ball.x, L.x, 0.72), lerp(1.6, 1.2, k) + c.ball.y * 0.25 * (1 - k), lerp(c.ball.z, L.z, 0.8)), fov: tall ? 56 : 42, tau: 0.3 };
  },
  // behind the man with the ball
  run(c, s) {
    const tall = c.aspect < 0.85, r = c.carrier || c.ball, d = c.runDir || c.dir, v = c.carrierV || v3();
    const sp = Math.hypot(v.x, v.z), back = (tall ? 10.5 : 8.8) * s.zoom - sp * 0.12;
    return { p: v3(r.x - v.x * 0.12, (tall ? 5.4 : 3.9) * s.zoom, r.z - d * back), t: v3(r.x + v.x * 0.45, 0.9, r.z + d * (tall ? 7.5 : 6.5) + v.z * 0.15), fov: (tall ? 58 : 44) + sp * 0.5, tau: 0.22 };
  },
  // defense seen from behind the defender the user controls
  defense(c, s) {
    const tall = c.aspect < 0.85, u = c.user || v3(c.ballX, 0, c.losZ + c.dir * 6), b = c.ball;
    const far = clamp(Math.abs(b.z - u.z), 4, 24);
    return { p: v3(lerp(u.x, b.x, -0.12), (tall ? 7.2 : 5.2) * s.zoom, u.z + c.dir * (tall ? 11 : 9.5) * s.zoom), t: v3(lerp(u.x, b.x, 0.55), 0.8, lerp(u.z, b.z, 0.6) - c.dir * far * 0.15), fov: tall ? 58 : 46, tau: 0.3 };
  },
  kick(c, s) { // behind the kicker, uprights or the return team in frame
    const tall = c.aspect < 0.85, b = c.ball;
    return { p: v3(b.x * 0.9, tall ? 4.6 : 3.2, b.z - c.dir * (tall ? 12.5 : 10)), t: v3(lerp(b.x, 0, 0.6), 3.4, b.z + c.dir * 24), fov: tall ? 56 : 40, tau: 0.35 };
  },
  kickAir(c) {
    const L = c.landing || c.ball, tall = c.aspect < 0.85;
    return { p: v3(lerp(c.ball.x, L.x, 0.4), 9 + c.ball.y * 0.35, lerp(c.ball.z, L.z, 0.45) - c.dir * 18), t: v3(lerp(c.ball.x, L.x, 0.6), c.ball.y * 0.4, lerp(c.ball.z, L.z, 0.75)), fov: tall ? 56 : 44, tau: 0.45 };
  },
  // broadcast: high on the sideline at the ball
  sideline(c, s) {
    const tall = c.aspect < 0.85, z = lerp(c.ball.z, (c.carrier || c.ball).z, 0.5) + c.dir * 3;
    return { p: v3(-46 * s.side, 17, clamp(z, -40, 40)), t: v3(tall ? c.ball.x * 0.8 : 0, 0.5, z), fov: tall ? 34 : 24, tau: 0.5 };
  },
  // the cable camera: above and behind, swings with the ball
  cable(c, s) {
    const tall = c.aspect < 0.85, r = c.carrier || c.ball, d = c.runDir || c.dir, back = (tall ? 19 : 17) * s.zoom, x = lerp(c.ballX, r.x, 0.8), z = c.carrier ? r.z : c.losZ - c.dir * 3;
    return { p: v3(x * 0.92, (tall ? 14 : 11.5) * s.zoom, z - d * back), t: v3(x, 0.4, z + d * (tall ? 8 : 9)), fov: tall ? 58 : 44, tau: 0.35 };
  },
  // the title screen and the play call: slow, high, beautiful
  aerial(c, s) {
    const a = s.t * 0.045 + (s.seed || 0), r = 46;
    return { p: v3(Math.sin(a) * r * 0.8, 21 + Math.sin(s.t * 0.11) * 3, c.losZ * 0.3 + Math.cos(a) * r), t: v3(0, 3, c.losZ * 0.4), fov: c.aspect < 0.85 ? 58 : 40, tau: s.fresh ? 0 : 0.6 };
  },
  huddle(c, s) { // between plays, drifting toward the line from behind the offense
    const tall = c.aspect < 0.85;
    return { p: v3(c.ballX + 9 * s.side * (1 - s.t * 0.03), 3.2 + s.t * 0.12, c.losZ - c.dir * (17 - s.t * 0.4)), t: v3(c.ballX, 1.3, c.losZ - c.dir * 3), fov: tall ? 50 : 33, tau: s.fresh ? 0 : 0.6, dof: 0.35 };
  },
  // low and long on one man
  hero(c, s) {
    const h = c.heroes[0] || c.ball, a = (s.seed || 0) + s.t * 0.1, r = c.aspect < 0.85 ? 6.4 : 5.6;
    return { p: v3(h.x + Math.sin(a) * r, 1.05 + 0.25 * Math.sin(s.t), h.z + Math.cos(a) * r), t: v3(h.x, (h.y || 0) > 0.55 || h.y === undefined ? 1.35 : 0.7, h.z), fov: c.aspect < 0.85 ? 38 : 26, tau: s.fresh ? 0 : 0.35, dof: 0.9 };
  },
  // replay angles
  low(c, s) {
    const f = c.heroes[0] || c.ball, x = f.x + 7.5 * s.side;
    return { p: v3(clamp(x, -30, 30), 0.75, f.z + c.dir * 5.5), t: v3(f.x, 1.05, f.z), fov: 34, tau: s.fresh ? 0 : 0.28, dof: 0.75 };
  },
  high(c, s) {
    const f = c.heroes[0] || c.ball;
    return { p: v3(f.x * 0.7, 11, f.z - c.dir * 15), t: v3(f.x, 0.6, f.z + c.dir * 2), fov: 36, tau: s.fresh ? 0 : 0.4 };
  },
  endzone(c, s) {
    const f = c.heroes[0] || c.ball, z = c.dir * (FIELD.END_Z + 9);
    return { p: v3(f.x * 0.45, 5.4, z), t: v3(f.x, 1, f.z), fov: clamp(560 / Math.max(14, Math.abs(z - f.z)), 9, 40) * (c.aspect < 0.85 ? 1.7 : 1), tau: s.fresh ? 0 : 0.3, dof: 0.6 };
  },
  // the film room: the coaches' tape, all 22 men
  all22(c, s) {
    const tall = c.aspect < 0.85;
    return { p: v3(c.ballX * 0.3, 30, c.losZ - c.dir * 27), t: v3(tall ? (c.focus ? c.focus.x * 0.6 : 0) : 0, 0, c.losZ + c.dir * 8), fov: tall ? 62 : 44, tau: s.fresh ? 0 : 0.5 };
  },
};
export const SHOT_NAMES = Object.keys(SHOTS);

export class Director {
  constructor(camera) {
    this.cam = camera; this.shot = 'aerial'; this.s = { t: 0, fresh: true, side: 1, seed: 0, zoom: 1 };
    this.p = v3(0, 20, -50); this.t = v3(); this.fov = 45; this.dof = 0; this.trauma = 0; this.shakeScale = 1; this.free = null;
    this.n = 0; this.clock = 0;
  }
  /** Change shot. cut = jump there this frame, else glide. */
  go(shot, { cut = false, side = this.s.side, seed = 0, force = false } = {}) {
    if (this.shot === shot && !force) return;
    this.shot = shot; this.s.t = 0; this.s.fresh = cut; this.s.side = side; this.s.seed = seed;
  }
  /** Impulse in newton seconds: a big tackle is around 400 to 900. */
  hit(impulse, dist) { this.trauma = Math.min(1, this.trauma + clamp01((impulse - 180) / 900) * clamp01(1.4 - dist / 40)); }

  update(dt, ctx) {
    const s = this.s; s.t += dt; this.clock += dt;
    const want = this.free ? this.free : SHOTS[this.shot](ctx, s);
    if (s.fresh || want.tau === 0) { Object.assign(this.p, want.p); Object.assign(this.t, want.t); this.fov = want.fov; s.fresh = false; }
    else {
      const r = 1 / Math.max(0.02, want.tau);
      for (const k of ['x', 'y', 'z']) { this.p[k] = damp(this.p[k], want.p[k], r, dt); this.t[k] = damp(this.t[k], want.t[k], r * 1.25, dt); }
      this.fov = damp(this.fov, want.fov, r * 0.7, dt);
    }
    this.dof = damp(this.dof, want.dof || 0, 5, dt);
    this.p.y = Math.max(0.35, this.p.y);
    this.trauma = Math.max(0, this.trauma - dt * 1.7);
    const k = this.trauma * this.trauma * this.shakeScale, c = this.cam, n = this.clock * 26;
    c.position.set(this.p.x + k * 0.16 * Math.sin(n * 1.1), this.p.y + k * 0.14 * Math.sin(n * 1.37 + 2), this.p.z + k * 0.1 * Math.sin(n * 0.9 + 4));
    c.lookAt(this.t.x, this.t.y, this.t.z);
    if (k > 0) c.rotateZ(k * 0.02 * Math.sin(n * 1.21 + 1));
    if (Math.abs(c.fov - this.fov) > 1e-3 || c.aspect !== ctx.aspect) { c.fov = this.fov; c.aspect = ctx.aspect; c.updateProjectionMatrix(); }
    c.updateMatrixWorld();
  }
  /** Heading the camera looks along, for camera-relative sticks. */
  get yaw() { return Math.atan2(this.t.x - this.p.x, this.t.z - this.p.z); }
  get focusDist() { return Math.hypot(this.t.x - this.p.x, this.t.y - this.p.y, this.t.z - this.p.z); }
}

/** Pick the replay: which shots, from when to when, how slow. ev = the event worth seeing again. */
export function planReplay(kind, tEvent, tEnd, rng) {
  const side = rng() < 0.5 ? 1 : -1, start = Math.max(0, tEvent - (kind === 'touchdown' ? 3.2 : 2.4)), end = Math.min(tEnd, tEvent + 1.5);
  const slow = kind === 'hit' || kind === 'sack' ? 0.22 : 0.35;
  const first = kind === 'catch' || kind === 'intercept' ? 'high' : kind === 'touchdown' ? 'endzone' : 'low';
  return [{ shot: first, from: start, to: tEvent - 0.35, speed: 0.75, side }, { shot: 'low', from: Math.max(start, tEvent - 0.35), to: end, speed: slow, side: -side }];
}
