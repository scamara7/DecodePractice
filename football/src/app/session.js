// One game being played: the simulation, the body poses it implies, and the recording of the current play.
// Poses are worked out once per tick, so the picture can run at any frame rate or in slow motion.
import { Sim } from '../sim/sim.js';
import { makeWorldPose, B, TIP, tipWorld } from '../anim/skeleton.js';
import { Recorder, blendWorld } from '../render/replay.js';
import { describe } from './paint.js';
import { separation } from './hud.js';
import { Facts, resultCard, toldCard, filmNotes } from './coach.js';

const MEN = 22;
export const makeBallView = () => ({ p: { x: 0, y: 0, z: 0 }, axis: { x: 0, y: 0, z: 1 }, roll: 0, focus: -1 });
const copyBall = (o, b) => { o.p.x = b.p.x; o.p.y = b.p.y; o.p.z = b.p.z; o.axis.x = b.axis.x; o.axis.y = b.axis.y; o.axis.z = b.axis.z; o.roll = b.roll; };

export class Session {
  constructor({ motion, ...options }) {
    this.motion = motion;
    this.sim = new Sim({ ...options, animate: motion });
    this.prev = Array.from({ length: MEN }, makeWorldPose); this.cur = Array.from({ length: MEN }, makeWorldPose); this.out = Array.from({ length: MEN }, makeWorldPose);
    this.ballPrev = makeBallView(); this.ballCur = makeBallView(); this.ballOut = makeBallView(); this.slip = { x: 0, y: 0, z: 0 }; this.let = { x: 0, y: 0, z: 0 };
    this.rec = new Recorder(26); this.facts = new Facts(); this.card = null; this.films = []; this.keep = 10; this.playNo = -1; this.lastPhase = ''; this.cut = true; this.dressed = 0; this.placed = 0;
    this.pose(); this.settle();
  }
  /** One 60th of a second. Returns the events it produced. */
  tick() {
    const s = this.sim, g = s.game;
    [this.prev, this.cur] = [this.cur, this.prev]; copyBall(this.ballPrev, this.ballCur);
    const wasHeld = s.ball.state === 'held', by = s.ball.holder;
    s.step();
    const ev = s.takeEvents();
    this.pose(wasHeld && s.ball.state !== 'held', s.ball.state === 'held' && (!wasHeld || by !== s.ball.holder));
    if (g.phase === 'final' && s.play.finalOf === g.box && !this.over) { this.over = true; this.dressed++; } // the man of the match may have come on
    if (g.placed !== this.placed) { this.placed = g.placed; this.cut = true; this.dressed++; this.settle(); } // men were put somewhere: others may have come on, and nobody is drawn on the way there
    if (g.phase !== this.lastPhase) {
      if (this.lastPhase === 'dead') this.file(); if (g.phase === 'paper') this.card = null; else if (this.lastPhase === 'paper') this.card = toldCard(g);
      if (g.phase === 'presnap') { this.rec.clear(); this.facts.reset(); this.card = null; if (s.play.special) { this.cut = true; this.dressed++; this.settle(); } }
      if (g.phase === 'live') { this.rec.snapAt = this.rec.n / 60; this.rec.meta = { off: s.play.off, def: s.play.def, losZ: s.play.losZ, dir: s.play.dir, ballX: s.play.ballX, offTeam: s.play.offTeam, qb: s.play.qb, first: g.first }; }
      this.lastPhase = g.phase;
    }
    this.facts.tick(s);
    for (const e of ev) this.facts.event(e, s, separation);
    if (g.phase === 'dead' && !this.card && g.result) this.card = resultCard(s, this.facts);
    for (const e of ev) this.rec.events.push({ ...e, at: this.rec.n / 60 });
    if (g.phase === 'presnap' || g.phase === 'live' || (g.phase === 'dead' && g.phaseT < 3)) {
      if (g.phase === 'presnap' && this.rec.n >= 150) this.rec.keepLast(75);
      for (let i = 0; i < MEN; i++) this.rec.scale[i] = s.players[i].ph.scale;
      if (this.rec.push(this.cur, this.ballCur, s.play.focus) && this.rec.n % 6 === 1) { // ten times a second: who was where in his head
        const d = describe(s); d.at = (this.rec.n - 1) / 60; d.open = g.phase === 'live' ? s.play.reads.map((id) => ({ id, ...separation(s, s.players[id]) })) : null;
        d.R = d.R.map((r) => ({ ...r })); this.rec.track.push(d);
      }
    }
    return ev;
  }
  /** Put the play that just ended on the shelf for the film room. Only the best few stay. */
  file() {
    const g = this.sim.game, c = this.card, r = g.box.plays[g.box.plays.length - 1]; if (!c || this.rec.n < 90 || !r || !this.rec.meta || this.rec.meta.off?.id !== r.off) return;
    const film = { id: 'p' + g.playNo, title: `${this.rec.meta.off.name} against ${this.rec.meta.def.name}`, detail: `${c.title}. ${c.detail}`, yards: c.yards === undefined ? '' : Math.round(c.yards), tone: c.tone, when: `Q${r.q}, ${r.down}${['', 'st', 'nd', 'rd', 'th'][r.down]} and ${Math.max(1, Math.round(r.toGo))}`, worth: (c.tone === 'big' ? 40 : 0) + Math.abs(c.yards ?? 6) + (r.down >= 3 ? 6 : 0), at: g.playNo, tape: this.rec.copy(), notes: this.notes() };
    this.films.push(film);
    if (this.films.length > this.keep) { const last = this.films[this.films.length - 1]; let worst = this.films[0]; for (const f of this.films) if (f !== last && f.worth < worst.worth) worst = f; this.films.splice(this.films.indexOf(worst), 1); }
  }
  notes() { return filmNotes(this.sim, this.facts); }
  pose(released = false, caught = false) {
    const s = this.sim, b = s.ball, v = this.ballCur;
    for (let i = 0; i < MEN; i++) this.motion.poseWorld(s.players[i], this.cur[i]);
    if (b.state === 'held') {
      const x = this.ballPrev.p.x, y = this.ballPrev.p.y, z = this.ballPrev.p.z, S = this.slip; this.inHands(s.players[b.holder], v);
      // a caught ball flies the last bit into the hands instead of being there at once
      if (caught) { S.x = x - v.p.x; S.y = y - v.p.y; S.z = z - v.p.z; if (Math.hypot(S.x, S.y, S.z) > 1.6) S.x = S.y = S.z = 0; }
      S.x *= 0.62; S.y *= 0.62; S.z *= 0.62; v.p.x += S.x; v.p.y += S.y; v.p.z += S.z; this.hike(v);
    } else {
      if (released) { this.slip.x = v.p.x - b.p.x; this.slip.y = v.p.y - b.p.y; this.slip.z = v.p.z - b.p.z; }
      // the drawn ball leaves the drawn hand, then joins the simulated flight within a few frames
      const k = 0.72; this.slip.x *= k; this.slip.y *= k; this.slip.z *= k;
      v.p.x = b.p.x + this.slip.x; v.p.y = b.p.y + this.slip.y; v.p.z = b.p.z + this.slip.z;
      v.axis.x = b.axis.x; v.axis.y = b.axis.y; v.axis.z = b.axis.z; v.roll = (v.roll + (b.spin || 0) / 60) % (Math.PI * 2);
    }
  }
  /** The snap. The rules give the passer the ball at once; the eye wants to see it leave the grass in the centre's hand and, in the gun, fly back nose over tail. */
  hike(v) {
    const s = this.sim, p = s.play, gun = s.players[p.qb].ai.gun, off = gun ? 0.10 : 0.13, end = gun ? 0.35 : 0.13, o = this.let; if (!p.snapped || p.special || p.t >= end || s.ball.holder !== p.qb) return;
    let k = p.t / off; if (k <= 1) { // still in his hand
      const c = s.players.find((e) => e.slot === 'C' && e.side === 'O'); tipWorld(this.cur[c.id], TIP.palmR, _a); const u = Math.min(1, k * 2.2), x = gun ? _a[0] : v.p.x, y = gun ? _a[1] : v.p.y, z = gun ? _a[2] : v.p.z, w = gun ? u : k;
      o.x = p.ballX + (x - p.ballX) * w; o.y = 0.1 + (y - 0.1) * w; o.z = p.losZ + (z - p.losZ) * w; v.p.x = o.x; v.p.y = o.y; v.p.z = o.z;
    } else { k = (p.t - off) / (end - off); v.p.x = o.x + (v.p.x - o.x) * k; v.p.y = o.y + (v.p.y - o.y) * k + 0.42 * k * (1 - k); v.p.z = o.z + (v.p.z - o.z) * k; }
    const a = gun ? p.t / end * 2.1 : 0; v.axis.x = 0.12; v.axis.y = Math.sin(a); v.axis.z = Math.cos(a) * -p.dir;
  }
  /** Ball held: in the crook of the carrying arm, or between the passer's hands. Just caught: in the hands that caught it. */
  inHands(e, v) {
    this.tucked(e, v); const c = e.act; if (!c || c.got === undefined) return;
    const u = (c.t - c.got) / 0.26; if (u >= 1) return; const W = this.cur[e.id], one = c.clip === 'catchOne', a = _a, h = _h, k = u <= 0.25 ? 1 : 1 - ((u - 0.25) / 0.75) ** 2 * (3 - 2 * (u - 0.25) / 0.75);
    tipWorld(W, c.side === 'R' && one ? TIP.palmR : TIP.palmL, a); if (one) h.set(a); else tipWorld(W, TIP.palmR, h);
    v.p.x += ((a[0] + h[0]) / 2 - v.p.x) * k; v.p.y += ((a[1] + h[1]) / 2 - v.p.y) * k; v.p.z += ((a[2] + h[2]) / 2 - v.p.z) * k;
  }
  tucked(e, v) {
    const W = this.cur[e.id], a = _a, h = _h, two = e.slot === 'QB' && !e.ai.runner && !(e.act && e.act.name === 'throw' && e.act.t > 0.12);
    const left = e.ai.ballArm === 'L' && !(e.slot === 'QB' && !e.ai.runner);
    tipWorld(W, left ? TIP.palmL : TIP.palmR, h);
    if (e.slot === 'QB' && !e.ai.runner) {
      if (two) { tipWorld(W, TIP.palmL, a); v.p.x = (a[0] + h[0]) / 2; v.p.y = (a[1] + h[1]) / 2; v.p.z = (a[2] + h[2]) / 2; axis(v, h[0] - a[0], h[1] - a[1], h[2] - a[2], W, true); }
      else { v.p.x = h[0]; v.p.y = h[1] + 0.02; v.p.z = h[2]; const f = B.forearmR * 3, q = B.handR * 3; axis(v, W.p[q] - W.p[f], W.p[q + 1] - W.p[f + 1], W.p[q + 2] - W.p[f + 2], W, false); }
      return;
    }
    const f = (left ? B.forearmL : B.forearmR) * 3, fx = W.p[f], fy = W.p[f + 1], fz = W.p[f + 2], c = B.chest * 3;
    // along the forearm, pressed toward the ribs, point of the ball in the hand
    let x = h[0] * 0.62 + fx * 0.38, y = h[1] * 0.62 + fy * 0.38, z = h[2] * 0.62 + fz * 0.38, ix = W.p[c] - x, iz = W.p[c + 2] - z; const l = Math.hypot(ix, iz) || 1;
    v.p.x = x + ix / l * 0.075; v.p.y = y + 0.015; v.p.z = z + iz / l * 0.075;
    axis(v, h[0] - fx, h[1] - fy, h[2] - fz, W, false);
    const A = e.act, k = A && A.clip && A.clip.startsWith('td') ? Math.min(1, A.t / 0.2) : e.anim ? e.anim.strut : 0; if (k > 0) { v.p.x += (h[0] - v.p.x) * k; v.p.y += (h[1] - v.p.y) * k; v.p.z += (h[2] - v.p.z) * k; } // he shows it: out of the elbow, into the palm
  }
  settle() { for (let i = 0; i < MEN; i++) { this.prev[i].p.set(this.cur[i].p); this.prev[i].q.set(this.cur[i].q); this.prev[i].scale = this.cur[i].scale; } copyBall(this.ballPrev, this.ballCur); this.slip.x = this.slip.y = this.slip.z = 0; }

  /** Everybody between the last two ticks. */
  view(alpha) {
    for (let i = 0; i < MEN; i++) blendWorld(this.prev[i], this.cur[i], alpha, this.out[i], this.cur[i].scale);
    const a = this.ballPrev, b = this.ballCur, o = this.ballOut;
    for (const k of ['x', 'y', 'z']) { o.p[k] = a.p[k] + (b.p[k] - a.p[k]) * alpha; o.axis[k] = a.axis[k] + (b.axis[k] - a.axis[k]) * alpha; }
    o.roll = b.roll;
    return this.out;
  }
}
const _a = new Float32Array(3), _h = new Float32Array(3);
function axis(v, x, y, z, W, side) {
  const l = Math.hypot(x, y, z); if (l < 1e-4) return;
  if (side) { // held across the chest: the long axis lies near the line between the hands
    v.axis.x = x / l; v.axis.y = y / l * 0.5 + 0.35; v.axis.z = z / l;
  } else { v.axis.x = x / l; v.axis.y = y / l; v.axis.z = z / l; }
}
