// The film room: the last play again, from any angle at any speed, with what everybody was thinking painted on the field.
import { makeWorldPose } from '../anim/skeleton.js';
import { makeBallView } from './session.js';

const CAMS = [{ id: 'all22', label: 'All 22' }, { id: 'pass', label: 'Quarterback' }, { id: 'sideline', label: 'Sideline' }, { id: 'low', label: 'Field level' }, { id: 'endzone', label: 'End zone' }];

export class Film {
  /** tape = a Tape (or the Recorder) with a play on it. */
  constructor(tape, { title = '', notes = [], cam = 'all22', layers = {} } = {}) {
    this.tape = tape; this.t = Math.max(0, tape.snapAt - 0.4); this.speed = 0.5; this.playing = true; this.cam = cam; this.focusId = -1; this.title = title;
    this.layers = { zones: true, eyes: true, routes: false, force: false, ...layers };
    this.W = Array.from({ length: 22 }, makeWorldPose); this.ball = makeBallView();
    const thrown = tape.events.find((e) => e.type === 'throw'); this.throwAt = thrown ? thrown.at : null;
    // notes arrive with times counted from the snap
    this.notes = notes.map((n) => ({ t: tape.snapAt + (n.t || 0), text: n.text, focus: n.focus ?? n.id ?? -1 })).filter((n) => n.t <= tape.length).sort((a, b) => a.t - b.t);
  }
  get dur() { return this.tape.length; }
  update(dt) {
    if (this.playing) { this.t += dt * this.speed; if (this.t >= this.dur) { this.t = this.dur; this.playing = false; } }
    for (let i = 0; i < 22; i++) this.tape.pose(this.t, i, this.W[i]);
    this.tape.ballAt(this.t, this.ball);
    return this.W;
  }
  play(on, speed) { if (on && this.t >= this.dur - 0.02) this.t = Math.max(0, this.tape.snapAt - 0.4); this.playing = on; if (speed) this.speed = speed; }
  seek(t) { this.t = Math.max(0, Math.min(this.dur, t)); }
  /** What was going on at this moment, from the ten-a-second track the session keeps. */
  moment() { return this.tape.moment(this.t); }
  /** What the camera operator needs, taken from the tape instead of the running game. */
  context(aspect) {
    const m = this.moment() || {}, W = this.W, at = (i) => (i >= 0 ? { x: W[i].p[0], y: W[i].p[1], z: W[i].p[2] } : null), b = this.ball.p, meta = this.tape.meta || {};
    const dir = m.dir ?? meta.dir ?? 1, carrier = m.holder >= 0 && m.running ? at(m.holder) : null; let v = null;
    if (carrier) { const q = this.tape.where(Math.max(0, this.t - 0.15), m.holder, {}); v = { x: (carrier.x - q.x) / 0.15, y: 0, z: (carrier.z - q.z) / 0.15 }; }
    const hero = this.focusId >= 0 ? at(this.focusId) : carrier || (m.holder >= 0 ? at(m.holder) : { x: b.x, y: b.y, z: b.z });
    return { dir, losZ: m.losZ ?? 0, ballX: meta.ballX ?? 0, aspect, t: Math.max(0, this.t - this.tape.snapAt), ball: b, qb: at(m.qb ?? -1), focus: at(this.focusId >= 0 ? this.focusId : m.focus ?? -1), carrier, carrierV: v, runDir: m.runDir ?? dir, receivers: (m.R || []).map((r) => at(r.id)), landing: null, user: null, heroes: [hero] };
  }
  get model() { return this._m = Object.assign(this._m || {}, { t: this.t, dur: this.dur, speed: this.speed, playing: this.playing, cam: this.cam, notes: this.notes, cams: CAMS, title: this.title, snapAt: this.tape.snapAt, throwAt: this.throwAt, layers: this.layers }); }
}

/** A replay: a few planned pieces of film, one after the other, then it is over. plan from planReplay() in highlights.js. */
export class Replay extends Film {
  constructor(tape, plan) { super(tape, { cam: 'replay', layers: { zones: false, eyes: false } }); this.clips = plan.clips; this.facts = plan.facts; this.kind = plan.kind; this.hit = plan.hit; this.i = -1; this.done = false; this.next(); }
  next() { const c = this.clips[this.i + 1]; if (!c) { this.done = true; this.playing = false; return; } this.i++; this.t = c.from; this.speed = c.speed; this.cam = c.shot; this.side = c.side; this.look = c.look; this.focusId = c.hero; this.playing = true; this.cut = true; this.mph = undefined; }
  update(dt) {
    const c = this.clips[this.i]; if (c.slow) { const u = Math.min(1, Math.max(0, c.slow.at - this.t, this.t - (c.slow.till ?? c.slow.at)) / c.slow.w); this.speed = c.slow.v + (c.speed - c.slow.v) * u * u * (3 - 2 * u); }
    if (!this.done && (this.t >= c.to || !this.playing)) this.next(); return super.update(dt);
  }
  context(aspect) { const x = super.context(aspect), c = this.clips[this.i], m = c.mate, u = Math.max(0, this.t - 0.1), a = this.tape.where(u, c.hero, {}), h = x.heroes[0], k = this.playing && this.t > u ? this.speed / (this.t - u) : 0; x.heroV = { x: (h.x - a.x) * k, y: 0, z: (h.z - a.z) * k }; if (m >= 0) { const p = this.W[m].p; if (Math.hypot(p[0] - h.x, p[2] - h.z) < 3) x.heroes.push({ x: p[0], y: p[1], z: p[2] }); } return x; }
}
