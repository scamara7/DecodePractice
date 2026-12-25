// The film room: the last play again, from any angle at any speed, with what everybody was thinking painted on the field.
import { makeWorldPose } from '../anim/skeleton.js';
import { makeBallView } from './session.js';

const CAMS = [{ id: 'all22', label: 'All 22' }, { id: 'pass', label: 'Quarterback' }, { id: 'sideline', label: 'Sideline' }, { id: 'low', label: 'Field level' }, { id: 'endzone', label: 'End zone' }];

export class Film {
  /** tape = a Recorder that has a play on it. */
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
  moment() { const T = this.tape.track; if (!T.length) return null; let lo = 0, hi = T.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (T[m].at <= this.t + 0.02) lo = m; else hi = m - 1; } return T[lo]; }
  get model() { return this._m = Object.assign(this._m || {}, { t: this.t, dur: this.dur, speed: this.speed, playing: this.playing, cam: this.cam, notes: this.notes, cams: CAMS, title: this.title, snapAt: this.tape.snapAt, throwAt: this.throwAt, layers: this.layers }); }
}
