// The moment of a hit. The simulation says what it was called (src/sim/impact.js), and here the picture answers. On the biggest ones
// time stands for a few hundredths of a second and then runs on at a third of its speed while the man is in the air; the lens is
// thrown along with the force and comes closer; the name stands at the place in big type. Nothing here changes the game, and as long
// as the runner can still get away time never slows down: whoever steers must not feel it.
import { clamp01, smoothstep } from '../core/math.js';

/** Seconds on the wall: how long time stands (small and largest hit), how long it is slow, how long it takes to come back. */
const STILL = [0.035, 0.09], SLOW = [0.3, 0.55], BACK = 0.25, THIRD = 0.33;
/** From this size on (0..1, see impact.js of the simulation) a hit gets slow motion, and from this one it is shown again. */
const MOMENT = 0.45; export const AGAIN = 0.55;
/** How long a name stands, small and largest. */
const LIFE = [0.8, 1.75];

export class Impact {
  constructor(app) { this.app = app; this.list = []; this.tags = []; this.open(); }
  /** A new game, or a new play: nothing hangs in the air. */
  open() { this.best = null; this.play = -1; this.t = this.lensT = 9; this.k = 0; this.still = this.slow = 0; this.clock = 0; this.rate = 1; this.list.length = 0; this.nx = this.nz = this.near = 0; }

  event(e, sim) {
    if (e.type === 'named') {
      const h = this.list.find((x) => x.on === e.on), b = this.best; if (h && h.name !== e.name) { h.name = e.name; h.n++; h.life = Math.max(h.life, this.clock - h.at + 0.9); } if (!b || b.on !== e.on) return; b.name = e.name; b.big = Math.min(1, b.big + e.more);
      if (h && !this.slow && b.big >= MOMENT && this.t < 1.5 && (sim.players[e.on].hasBall || sim.game.phase !== 'live')) { this.slow = Math.max(0, this.t - this.still) + SLOW[0] + (SLOW[1] - SLOW[0]) * b.big; this.wide = 1; } return; // he turns over in the air: now it is worth looking at
    }
    if (e.type !== 'impact') return;
    if (this.play !== sim.game.playNo) { this.play = sim.game.playNo; this.best = null; } if (!this.best || e.big >= this.best.big) this.best = { ...e };
    const { app } = this, on = sim.players[e.on], ball = sim.ball, near = Math.hypot(e.x - ball.p.x, e.z - ball.p.z) < 4; if (app.screen !== 'game' || !near) return;
    const small = e.big < 0.3 && !on.hasBall && e.by !== ball.holder;                                             // something beside the run: said, and that is all
    this.list.length = Math.min(this.list.length, 1); for (const h of this.list) h.life = Math.min(h.life, this.clock - h.at + 0.16); this.list.unshift({ on: e.on, name: e.name, n: 1, value: Math.round(e.show === 'mph' ? e.mph : e.force), unit: e.show, x: e.x, y: e.y, z: e.z, at: this.clock, life: LIFE[0] + (LIFE[1] - LIFE[0]) * e.big, small }); if (small) return;
    const over = on.body && (on.hasBall || sim.game.phase !== 'live'); this.still = STILL[0] + (STILL[1] - STILL[0]) * e.big; this.slow = over && e.big >= MOMENT ? SLOW[0] + (SLOW[1] - SLOW[0]) * e.big : 0;
    this.t = this.lensT = 0; this.k = 0.35 + 0.65 * e.big; this.nx = e.nx; this.nz = e.nz; this.wide = this.slow > 0 ? 1 : 0.4; app.acc = 0;       // not one step more before the picture of the contact is seen
  }

  /** dt: seconds on the wall. How fast the game runs now, 0 .. 1. */
  step(dt) {
    this.clock += dt; for (let i = this.list.length - 1; i >= 0; i--) if (this.clock - this.list[i].at > this.list[i].life) this.list.splice(i, 1);
    if (this.t > 3) return this.rate = 1; this.t += dt; const t = this.t - this.still; if (t < 0) return this.rate = 0;
    return this.rate = this.slow ? THIRD + (1 - THIRD) * smoothstep(this.slow, this.slow + BACK, t) : 1;
  }

  /** The lens after the director has placed it: thrown along with the force; as long as it is slow it comes closer and turns to the man who was hit. */
  lens(cam, dt) {
    if (this.lensT > this.still + this.slow + 1) return; const t = this.lensT += dt, shake = this.app.settings.shake ?? 1, kick = this.k * shake * 0.42 * clamp01(t / 0.035) * Math.exp(-7 * t) * Math.cos(9 * t), hold = this.still + this.slow, near = this.near += (this.k * this.wide * (1 - smoothstep(hold, hold + 0.6, t)) - this.near) * Math.min(1, 18 * dt);
    cam.position.x += this.nx * kick; cam.position.z += this.nz * kick; cam.position.y -= 0.35 * kick;
    const h = this.best, p = h && this.app.spots[h.on], turn = this.slow && p ? 0.6 * near : 0; if (turn > 0.01) { const q = this.q ||= cam.quaternion.clone(); q.copy(cam.quaternion); cam.lookAt(p.x, Math.max(0.9, p.y), p.z); q.slerp(cam.quaternion, turn); cam.quaternion.copy(q); }
    cam.fov *= 1 - 0.2 * near; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  }

  /** The biggest hit of this play, or null. */
  of(playNo) { return this.play === playNo ? this.best : null; }

  /** The names that stand in the picture now, for src/ui/hits.js. In a replay it is one, over the two men, from the contact to the end of the piece of film. */
  model(hud) {
    const out = this.tags, { replay: R, film, screen } = this.app; out.length = 0; if (film || screen !== 'game') return out;
    if (R) {
      const h = R.hit, c = R.clips[R.i]; if (!h || !c?.hit || R.t < h.at) return out; let T = this.again; // a new one for every piece: the camera stands somewhere else
      if (!T || T.clip !== c) { const q = hud.project(h.x, h.y + 1.25, h.z, {}); T = this.again = { clip: c, name: h.name, n: 1, value: Math.round(h.force), unit: `lb at ${Math.round(h.mph)} mph`, sx: q.x, sy: q.y, or: 'nowhere' }; hud.m.keep = [h.on, h.by].map((i) => hud.boxOf(R.W[i])); }
      T.left = (c.to - R.t) / (R.speed || 1); out.push(T); return out;
    }
    for (const h of this.list) { const q = hud.project(h.x, h.y + 1.25, h.z, h.q ||= {}); if (q.front) { h.sx = q.x; h.sy = q.y; h.left = h.life - (this.clock - h.at); out.push(h); } }
    if (out.length) hud.m.keep = hud.kept(this.app.session); return out;
  }
}
