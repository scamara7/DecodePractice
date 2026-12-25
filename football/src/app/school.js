// The football school on the real field: sets up a repetition, stops the play for the question, gives it back to the
// player, then freezes the film at the moment that decided it and paints what was open and why. What is taught, and what
// the right answers are, is worked out in src/football/school.js; what it looks like is src/ui/school.js.
import { LESSONS, LESSON, CHAPTERS, situation, question, tell, cueOf, lookOf, review, marks, jobOf, settleLanes } from '../football/school.js';
import { branch, playOut, runTo, throwTo } from '../football/whatif.js';
import { YD } from '../core/units.js';
import { clamp, lerp, DEG } from '../core/math.js';
import { INK } from './paint.js';
import { Film } from './film.js';

const KEY = 'padlevel.school', TONE = { open: '#46e08a', tight: INK.gain, shut: INK.man };
const load = () => { try { return { lessons: {}, challenges: {}, drive: false, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return { lessons: {}, challenges: {}, drive: false }; } };

export class School {
  constructor(app) { this.app = app; this.book = load(); this.state = null; this.m = { tags: [] }; this.pool = []; this.shot = { pts: [], n: 0 }; this.ver = 0; }
  /** A repetition owns the field. */
  get on() { return this.state !== null; }
  save() { try { localStorage.setItem(KEY, JSON.stringify(this.book)); } catch { /* private browsing: it lasts for this visit */ } this.ver++; }
  get sim() { return this.app.session.sim; }

  // ---------------------------------------------------------------- lessons
  start(id) {
    const L = LESSON[id]; if (!L) return; this.lesson = L; this.i = 0; this.score = L.reps.map(() => ({ read: [0, 0], play: [0, 0], done: false }));
    this.state = 'loading'; const a = this.app, rep = L.reps[0];
    a.lesson(situation(rep), rep.side === 'D' ? 1 : 0); this.setup(true);
  }
  /** Put the men on the field for repetition i. The same session goes on, so there is nothing to load. */
  setup(fresh = false) {
    const { app, sim } = this, rep = this.rep = this.lesson.reps[this.i], o = situation(rep), g = sim.game;
    app.film = null; this.view = null; app.speed = 1; this.right = null; this.answer = null; this.q = null; this.lane = null; this.look = { key: -1, men: [] }; this.cue = ''; this.said = ''; this.wait = 0; this.jobs = null; this.before = null; this.other = null;
    if (!fresh) { sim.settings.user = rep.side === 'D' ? 1 : 0; sim.settings.practice = o; g.drill(); }
    if (o.cov) g.adjust('coverage', o.cov);
    app.director.s.fresh = true; this.state = 'line';
  }
  /** Called once per frame before the simulation. Returns true while the simulation has to stand still. */
  update(dt) {
    if (!this.on) return false; const { app, sim, rep } = this, g = sim.game; this.wait += dt; if (this.jobs) this.think(8);
    if (this.state === 'line') { // walking up: hold the snap until the question is answered
      if (g.phase === 'presnap') g.phaseT = Math.min(g.phaseT, 0.5);
      if (this.wait > 0.7) { this.look = lookOf(rep, sim); if (this.i === 0 && !this.told) { this.state = 'intro'; } else if (rep.ask.at === undefined) this.ask(); else { this.state = 'play'; this.cue = 'Snap it when you are ready.'; } }
      return false;
    }
    if (this.state === 'intro' || this.state === 'answered' && !this.frozen) { g.phaseT = Math.min(g.phaseT, 0.5); return false; }
    if (this.state === 'ask') { if (!this.frozen) g.phaseT = Math.min(g.phaseT, 0.5); return this.frozen; }
    if (this.state === 'answered') return true;
    if (this.state === 'play') {
      if (g.phase === 'live') {
        const c = sim.carrier();
        if (!this.q && rep.ask.at !== undefined && (rep.ask.at === 'hand' ? c && c.slot === 'RB' && (sim.play.losZ - c.p.z) * sim.play.dir / YD < 3.4 : sim.play.t >= rep.ask.at)) { this.ask(true); return true; }
        if (sim.play.charge && !this.before) this.before = branch(sim); // the instant he decided to throw
        if (app.speed < 1) app.speed = Math.min(1, app.speed + dt * 0.55);
      } else if (g.phase === 'dead') { if (!this.other) this.others(); }
      if (g.phase === 'dead' && g.phaseT > 1.15) { this.judge(); return true; }
      return false;
    }
    return true; // the film is up
  }
  /** Other choices are played out on copies of the game while the player looks at the question, a few milliseconds a frame. */
  imagine(starts, done) { this.jobs = { list: starts, out: [], i: 0, it: null, done }; }
  think(ms) {
    const J = this.jobs, until = performance.now() + ms;
    while (J && performance.now() < until) { if (!J.it) { if (J.i >= J.list.length) { this.jobs = null; J.done(J.out); return; } J.it = J.list[J.i](); } const r = J.it.next(); if (r.done) { J.out.push(r.value); J.i++; J.it = null; } }
  }
  settle() { while (this.jobs) this.think(50); }
  others() { const S = this.before; this.other = []; if (!S || this.rep.judge === 'run') return; const list = this.look.men.filter((id) => id !== this.sim.game.result?.thrown?.to).slice(0, 2); this.imagine(list.map((id) => () => playOut(branch(S), throwTo(id), 6)), (out) => { this.other = out.map((r, i) => ({ id: list[i], yards: r && !r.turnover && r.why !== 'incomplete' ? r.yards : 0 })); }); }
  ask(frozen = false) { this.q = question(this.rep, this.sim); if (this.q.kind === 'lane') { const s = this.sim; this.imagine(this.q.lanes.map((l) => () => playOut(branch(s), runTo(l.u), 6)), (out) => settleLanes(this.q, out.map((r) => r?.yards ?? 0))); } this.frozen = frozen; this.state = 'ask'; this.cue = ''; this.aim(); this.app.audio?.ui?.('move'); }
  /** An answer: the number of a button, the name of a lane, or a man who was tapped. */
  reply(a) {
    if (this.state !== 'ask') return; this.settle(); const { q } = this; this.right = q.right.includes(a); this.answer = a; this.state = 'answered';
    const S = this.score[this.i]; S.read[1]++; if (this.right) S.read[0]++;
    this.said = tell(this.rep, this.sim, q); if (q.kind === 'lane') { this.lane = q; }
    if (!this.right && q.kind === 'man') this.said = `That is the ${jobOf(this.sim.players[a])}. ${this.said}`;
    if (this.rep.look && this.frozen) this.look = lookOf(this.rep, this.sim);
    this.app.audio?.ui?.(this.right ? 'select' : 'back');
  }
  /** On with it, from whatever card is up. */
  next() {
    const { app } = this;
    if (this.state === 'intro') { this.told = true; if (this.rep.ask.at === undefined) this.ask(); else { this.state = 'play'; this.cue = 'Snap it when you are ready.'; } } else if (this.state === 'answered') { this.state = 'play'; this.cue = cueOf(this.rep, this.sim, this.q); if (this.frozen) { app.speed = 0.3; this.frozen = false; } this.view = null; } else if (this.state === 'review') {
      if (this.i < this.lesson.reps.length - 1) { this.i++; this.setup(); } else this.finish();
    }
  }
  /** Once more, the same repetition, with a clean sheet. */
  again() { if (this.state === 'review') { this.score[this.i] = { read: [0, 0], play: [0, 0], done: false }; this.setup(); } else if (this.state === 'end') { this.told = true; this.start(this.lesson.id); } }
  judge() {
    this.settle();
    const { app, sim, rep } = this, tape = app.session.rec, w = {}, where = (t, id) => { tape.where(tape.snapAt + t, id, w); const q = sim.toPlay(w.x, w.z, {}); return { u: q.u / YD, d: q.d / YD }; };
    const v = this.v = review(rep, sim, { facts: app.session.facts, track: tape.track, snapAt: tape.snapAt, where, look: this.look, lane: this.lane, other: this.other }), S = this.score[this.i];
    S.read[0] += v.read[0]; S.read[1] += v.read[1]; S.play[0] += v.play[0]; S.play[1] += v.play[1]; S.done = true;
    const film = new Film(tape, { cam: 'scene', layers: { zones: false, eyes: false, routes: false } }); film.t = tape.snapAt + v.t; film.playing = false; app.film = film; this.stopAt = film.t; this.state = 'review'; this.aim();
  }
  /** Watch it move up to the moment, at half speed. */
  watch() { const f = this.app.film; if (this.state !== 'review' || !f) return; f.t = Math.max(0, f.tape.snapAt - 0.2); f.speed = 0.6; f.playing = true; }
  finish() {
    const t = this.total(), m = marks(t), B = this.book.lessons[this.lesson.id] || { read: 0, play: 0, runs: 0 }; B.runs++; B.passed = B.passed || m.passed; if (m.both > (B.both ?? -1)) { B.both = m.both; B.read = m.read; B.play = m.play; }
    this.book.lessons[this.lesson.id] = B; this.save(); this.state = 'end'; this.view = null; this.app.audio?.ui?.('select');
  }
  total() { const t = { read: [0, 0], play: [0, 0] }; for (const s of this.score) for (const k of ['read', 'play']) { t[k][0] += s[k][0]; t[k][1] += s[k][1]; } return t; }
  nextLesson() { const i = LESSONS.indexOf(this.lesson); return LESSONS[i + 1] || null; }
  /** Leave. Everything that was changed goes back. */
  stop() { if (!this.on) return false; this.state = null; this.told = false; this.app.speed = 1; this.app.film = null; this.view = null; return true; }

  // ---------------------------------------------------------------- the camera
  /** Frame the men a question or an explanation is about: from behind the offense, high enough to see depth. */
  aim() {
    const { sim } = this, pts = [], film = this.state === 'review', W = this.app.spots, add = (id) => { if (id >= 0) pts.push(film ? this.app.film.tape.where(this.app.film.t, id, {}) : { x: sim.players[id].p.x, z: sim.players[id].p.z }); };
    if (film) { const v = this.v; add(v.key); v.men.forEach(add); add(v.hero); if (this.app.width > this.app.height) add(sim.play.qb); } else {
      const q = this.q; if (q.kind === 'man') { q.among.forEach(add); } else if (q.kind === 'lane') { for (const l of q.lanes) { const p = sim.toWorld(l.u * YD, 2 * YD, {}); pts.push({ x: p.x, z: p.z }); } add(sim.ball.holder); } else q.mark.forEach(add);
      if (q.kind === 'man' && !this.frozen) this.look.men.forEach(add); if (q.kind !== 'lane') { pts.push({ x: this.look.men.length ? sim.play.ballX : sim.play.ballX, z: sim.play.losZ - sim.play.dir * 2 }); }
    }
    this.view = { ...fit(pts, sim.play.dir, this.app.width / this.app.height, film ? 21 : 13), of: this.state };
    this.app.director.s.path = this.path; this.app.director.go('scene', { cut: film || this.state === 'ask' && !this.frozen, force: true, path: this.path });
  }
  path = (t, c, out) => { const v = this.view; if (!v) return out(0, 20, c.losZ - c.dir * 30, 0, 0, c.losZ, 45); return out(v.px, v.py, v.pz, v.x, 0.6, v.z, v.fov, 5, 0, 0, 0, v.sx, v.sy); };
  /** True while the school decides what the camera shows (asked by Show.shot). */
  holdsCamera() { return this.on && !!this.view && (this.state === 'ask' || this.state === 'answered' || this.state === 'review'); }

  // ---------------------------------------------------------------- the coach's paint
  /** Drawn on the turf inside FieldPaint.draw. where(id) = where a man is drawn now. */
  draw(g, where, time) {
    if (!this.on) return; const { sim } = this;
    if (this.state === 'review') { // how they got there, how much room there is, who decided it
      const f = this.app.film, v = this.v, T = f.tape; if (!f) return;
      for (const id of [v.key, ...v.men, v.lane ? v.hero : -1]) if (id >= 0 && f.t > T.snapAt + 0.15) this.trail(g, T, id, T.snapAt, f.t, id === v.key ? INK.gain : INK.route);
      for (const x of v.tags) { const p = where(x.id); if (x.tone === 'key') { g.ring(p.x, p.z, 1.05, INK.gain, 1, { width: 0.13 }); } else { const c = TONE[x.tone]; g.disc(p.x, p.z, 1.15, c, 0.4); g.ring(p.x, p.z, 1.15, c, 1, { width: 0.12 }); } }
      if (v.lane) this.strip(g, v.lane.u, INK.gain, time);
      return;
    }
    const q = this.q; if ((this.state === 'ask' || this.state === 'answered') && !this.frozen && this.look.men.length) this.app.paint.routes({ R: this.app.describe(sim).R.filter((r) => this.look.men.includes(r.id)), focus: -1 }, where, 1);
    if (this.state === 'ask' && q.kind === 'man') { const r = 0.95 + 0.12 * Math.sin(time * 5); for (const id of q.among) { const p = where(id); g.ring(p.x, p.z, r, '#ffffff', 0.9, { width: 0.09 }); } }
    if (this.state === 'ask' && q.kind === 'lane') for (const l of q.lanes) this.strip(g, l.u, '#ffffff', time, 0.5);
    if (this.state === 'answered') {
      const list = q.kind === 'man' ? q.right : q.mark || []; for (const id of list) { const p = where(id); g.disc(p.x, p.z, 1.1, INK.gain, 0.35); g.ring(p.x, p.z, 1.1, INK.gain, 1, { width: 0.14 }); }
      if (q.kind === 'lane') this.strip(g, q.lanes.find((l) => l.id === q.best).u, INK.gain, time);
      if (this.frozen && list.length) { const T = this.app.session.rec; for (const id of list) this.trail(g, T, id, T.snapAt, T.length, sim.players[id].side === 'D' ? INK.gain : INK.route); }
    }
    if (this.state === 'play' && this.look.key >= 0 && this.rep.judge === 'read') { const p = where(this.look.key); g.ring(p.x, p.z, 0.95, INK.gain, 0.85, { width: 0.09 }); }
  }
  trail(g, T, id, t0, t1, ink) { const pts = [], n = Math.max(2, Math.min(24, Math.round((t1 - t0) / 0.12))); for (let i = 0; i <= n; i++) { const q = T.where(lerp(t0, t1, i / n), id, {}); const l = pts[pts.length - 1]; if (!l || Math.hypot(l.x - q.x, l.z - q.z) > 0.25) pts.push({ x: q.x, z: q.z }); } if (pts.length > 1) g.path(pts, ink, 0.9, { width: 0.16 }); }
  strip(g, u, ink, time, a = 0.9) { const s = this.sim, p = s.toWorld(u * YD, -1.2 * YD, {}), q = s.toWorld(u * YD, 5.5 * YD, {}); g.path([{ x: p.x, z: p.z }, { x: q.x, z: q.z }], ink, a, { width: 0.42, head: 0.9 }); }

  // ---------------------------------------------------------------- what the interface is told
  model(hud) {
    const m = this.m; if (!this.on) return null; const { sim, state, q } = this, L = this.lesson; m.state = state; m.name = L.name; m.i = this.i; m.of = L.reps.length; m.score = this.score; m.tags.length = 0;
    m.card = state === 'intro' || state === 'ask' || state === 'answered' || state === 'review' || state === 'end'; m.cue = state === 'play' && ['presnap', 'live'].includes(sim.game.phase) ? this.cue : '';
    m.kind = state === 'ask' ? q.kind : ''; m.text = state === 'intro' ? L.intro : state === 'ask' ? q.text : ''; m.options = state === 'ask' && q.kind === 'pick' ? q.options : null; m.said = state === 'answered' ? this.said : ''; m.right = this.right; m.live = !!this.frozen;
    m.v = state === 'review' ? this.v : null; m.total = state === 'end' ? this.total() : null; m.passed = state === 'end' ? marks(m.total).passed : false; m.more = state === 'end' ? this.nextLesson() : null; m.playing = !!this.app.film?.playing;
    const film = this.app.film; if (state === 'review' && film?.playing && film.t >= this.stopAt - 0.01) { film.t = this.stopAt; film.playing = false; }
    if (state === 'review') for (const x of this.v.tags) this.tag(m, hud, this.app.spots[x.id], x.text, x.tone, x.id);
    if (state === 'answered') { const list = q.kind === 'man' ? q.right : []; for (const id of list) this.tag(m, hud, this.app.spots[id], jobOf(sim.players[id]).replace(/^./, (c) => c.toUpperCase()), 'key', id); if (q.kind === 'pick') q.mark.forEach((id, i) => { if (q.mark.length < 4) this.tag(m, hud, this.app.spots[id], sim.players[id].side === 'D' ? jobOf(sim.players[id]).replace(/^./, (c) => c.toUpperCase()) : 'Receiver', 'key', id); else this.tag(m, hud, this.app.spots[id], String(i + 1), 'key', id); }); }
    if (state === 'ask' && q.kind === 'lane' || state === 'answered' && q.kind === 'lane') for (const l of q.lanes) { const p = sim.toWorld(l.u * YD, 5.5 * YD, _w); _p.x = p.x; _p.y = 0; _p.z = p.z; const t = this.tag(m, hud, _p, state === 'answered' ? `${l.label} ${Math.max(0, Math.round(l.gain))} yd` : l.label, state === 'ask' ? 'pick' : l.id === q.best ? 'key' : 'dim', l.id); if (state === 'ask') t.pick = l.id; }
    if (m.tags.length === 3 && q?.kind === 'lane' && state !== 'review') { const L = [...m.tags].sort((a, b) => a.x - b.x), gap = 92; const c = Math.max(gap + 52, Math.min(this.app.width - gap - 52, L[1].x)); L[1].x = c; L[0].x = Math.min(L[0].x, c - gap); L[2].x = Math.max(L[2].x, c + gap); const y = Math.min(L[0].y, L[1].y, L[2].y); for (const t of L) t.y = y; }
    return m;
  }
  /** While a card is up only the men it is about keep their markers. */
  quiet(m) { if (this.on && m.passing) { if (this.state === 'intro' || this.state === 'line') m.passing = null; else if (this.state !== 'play') { const R = m.passing.receivers; for (let i = R.length - 1; i >= 0; i--) if (this.frozen || !this.look.men.includes(R[i].id)) R.splice(i, 1); } } }
  tag(m, hud, w, text, tone, id) { const k = m.tags.length, t = this.pool[k] || (this.pool[k] = {}); const p = hud.project(w.x, tone === 'key' && typeof id === 'number' ? 0 : tone === 'pick' || tone === 'dim' ? 0.3 : w.y > 0.2 ? w.y + 1.05 : 2.1, w.z, _s); t.x = p.x; t.y = p.y; t.text = text; t.tone = tone; t.id = id; t.pick = null; t.on = p.front; m.tags.push(t); return t; }
  /** A finger on the field: the man whose picture is nearest. */
  tap(x, y) {
    if (this.state !== 'ask' || this.q.kind !== 'man') return; const hud = this.app.hud; let best = -1, cost = 62;
    for (const id of this.q.among) { const w = this.app.spots[id], a = hud.project(w.x, 1.7, w.z, _s), ax = a.x, ay = a.y, b = hud.project(w.x, 0, w.z, _s), k = clamp((y - ay) / (b.y - ay || 1), 0, 1), d = Math.hypot(x - lerp(ax, b.x, k), y - lerp(ay, b.y, k)); if (d < cost) { cost = d; best = id; } }
    if (best >= 0) this.reply(best);
  }
  /** For the school's own screen: what there is and how far he has got. */
  campus() {
    if (this._ver === this.ver && this._c) return this._c; this._ver = this.ver; const B = this.book, up = LESSONS.find((l) => !B.lessons[l.id]?.passed);
    return this._c = { lessons: LESSONS.map((l) => ({ id: l.id, name: l.name, idea: l.idea, chapter: l.chapter, reps: l.reps.length, ...(B.lessons[l.id] || {}), next: l === up })), chapters: CHAPTERS, done: LESSONS.filter((l) => B.lessons[l.id]?.passed).length };
  }
}
const _w = {}, _p = { x: 0, y: 0, z: 0 }, _s = {};

/** The camera that holds all these points: behind the offense, tilted down, in the part of the picture no card covers. */
function fit(pts, dir, aspect, near = 13) {
  const tall = aspect < 0.85; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const p of pts) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); const d = p.z * dir; z0 = Math.min(z0, d); z1 = Math.max(z1, d); }
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, fov = tall ? 48 : 36, pitch = (tall ? 38 : 30) * DEG, th = Math.tan(fov * DEG / 2), hw = tall ? 0.86 : 0.56, hh = tall ? 0.42 : 0.74; // the share of half the picture that is free
  let D = near; for (; D < 78; D += 0.5) { let ok = true; for (const p of pts) { const dx = p.x - cx, dz = p.z * dir - cz; for (const y of [0, 2.2]) { const deep = D + dz * Math.cos(pitch) - (y - 0.6) * Math.sin(pitch), up = dz * Math.sin(pitch) + (y - 0.6) * Math.cos(pitch); if (deep < 2 || Math.abs(dx) / (deep * th * aspect) > hw || Math.abs(up) / (deep * th) > hh) ok = false; } } if (ok) break; }
  return { x: cx, z: cz * dir, px: cx, py: 0.6 + Math.sin(pitch) * D, pz: (cz - Math.cos(pitch) * D) * dir, fov, sx: tall ? 0 : -0.36, sy: tall ? 0.24 : -0.06 };
}
