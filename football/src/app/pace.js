// How fast the game runs on this very machine. Before the first picture is shown every shader is built, the graphics chip
// is timed with real pictures, and the detail it can hold is chosen (settle). While the game runs: which refreshes of the
// display get a picture (Beat), and a record of how it went (Notes), so that a slow device can be understood from its own
// numbers instead of from a guess.
import * as THREE from 'three';
import { TIERS, fitPicture, timePicture } from '../render/quality.js';
import { VERSION } from '../config.js';

const KEY = 'padlevel.pace', LONGEST = 9000;
const soon = (ms) => new Promise((done) => setTimeout(done, ms));

// ---------------------------------------------------------------- before the first picture
/** One picture with everything in it, seen or not: some drivers build a shader for good only when something is drawn with it, and that must not happen during a play. */
function wake(app) {
  const { scene, post } = app, undo = []; app.words?.show('1st & 10', 0, 0, 0);
  scene.traverse((o) => {
    if (o.isLight || o === scene) return; const g = o.geometry; undo.push([o, o.visible, o.frustumCulled, g, g?.instanceCount]);
    o.visible = true; o.frustumCulled = false; if (g?.isInstancedBufferGeometry && !g.instanceCount) g.instanceCount = 1;
  });
  try { for (const dof of [0, 1]) post.render(1 / 60, { focusDist: 9, dof }); } finally {
    for (const [o, visible, culled, g, n] of undo) { o.visible = visible; o.frustumCulled = culled; if (n !== undefined) g.instanceCount = n; }
    app.words?.hide();
  }
}

/** What a picture from behind the line costs: men in front of the lens, turf, stands and lamps behind them. */
function timeGame(app) {
  const { camera, post, renderer } = app, keep = [camera.position.clone(), camera.quaternion.clone(), camera.fov], at = app.spots.reduce((a, b) => (Math.abs(b.x) < Math.abs(a.x) ? b : a));
  camera.position.set(at.x + 1, 3.4, at.z - 9); camera.fov = 48; camera.lookAt(at.x, 1, at.z + 4); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  try { app.athletes.update(camera); return timePicture(renderer.getContext(), () => post.render(1 / 60, {})); } finally {
    camera.position.copy(keep[0]); camera.quaternion.copy(keep[1]); camera.fov = keep[2]; camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  }
}

/** Every shader ready, and one picture drawn with each of them. */
export async function build(app, log) {
  const t = performance.now();
  await Promise.race([Promise.resolve(app.post.compile?.()).catch(() => {}), soon(LONGEST)]); log.compile = Math.round((log.compile || 0) + performance.now() - t);
  const w = performance.now(), q = app.quality; q.begin(0); app.render(1 / 60); wake(app); q.begin(1); log.wake = Math.round((log.wake || 0) + performance.now() - w);      // the smallest picture will do
  const gl = app.renderer.getContext(); for (const p of app.renderer.info.programs) if (!gl.getProgramParameter(p.program, gl.LINK_STATUS) && !gl.isContextLost()) log.broken = `${p.name}: ${gl.getProgramInfoLog(p.program)}`.slice(0, 300);
}

/** Takes something down but leaves its shaders standing until the function that comes back is called: the next stadium is painted by the same ones, and a phone would build them all again. */
export function keepShaders(takeDown) {
  const P = THREE.Material.prototype, { dispose } = P, late = []; P.dispose = function () { late.push(this); }; try { takeDown(); } finally { P.dispose = dispose; }
  return () => { for (const m of late) m.dispose(); };
}

const recall = (gpu) => { try { const s = JSON.parse(localStorage.getItem(KEY)); return s && s.gpu === gpu && s.v === VERSION && TIERS[s.tier] ? s : null; } catch { return null; } };
const remember = (o) => { try { localStorage.setItem(KEY, JSON.stringify(o)); } catch { /* private mode: it is timed again next time */ } };

/** Builds every shader, times the chip, and picks tier and render scale. A tier the player chose stays; only the scale follows then. */
export async function settle(app) {
  const q = app.quality, log = app.pace.log, auto = !TIERS[app.settings.tier]; log.guess = q.tier; log.timed = []; q.hold = true;
  try { await choose(app, q, log, auto); } finally { q.hold = false; q.pause(); app.last = 0; }
  if (auto) q.guess = q.tier; app.pace.keep(); log.ready = Math.round(performance.now());
}
async function choose(app, q, log, auto) {
  const before = auto ? recall(q.hints.gpu) : null; if (before && before.tier !== q.tier) await app.changeTier(before.tier);
  await build(app, log); if (!q.dynamic) return;
  let up = false;
  for (let round = 0; round < 4; round++) {
    const ms = timeGame(app), fit = fitPicture(ms, q.tier, q.targetFps); log.timed.push([q.tier, +ms.toFixed(1)]);
    if (fit.tier !== q.tier && auto) { await app.changeTier(fit.tier); await build(app, log); up = true; continue; }
    // far faster than its name let us hope: a desktop card behind a browser that hides it
    if (auto && !up && !before && q.tier === 'medium' && !q.hints.mobile && ms * 7 < 1000 / q.targetFps) { up = true; await app.changeTier('high'); await build(app, log); continue; }
    q.begin(fit.tier === q.tier ? fit.scale : 0); break;
  }
}

// ---------------------------------------------------------------- while it runs
/** Which refreshes of the display get a picture: all of them at 60 Hz, every second one at 120 or 144, and with a target of 30 every second one at 60. */
export class Beat {
  constructor() { this.gaps = []; this.last = 0; this.hz = 60; this.turn = 0; }
  due(now, target = 60) {
    const gap = now - this.last; this.last = now;
    if (gap > 2 && gap < 60 && this.gaps.push(gap) >= 60) { this.gaps.sort((a, b) => a - b); this.hz = 1000 / this.gaps[10]; this.gaps.length = 0; }
    return ++this.turn % Math.max(1, Math.round(this.hz / target - 0.35)) === 0;
  }
}

const place = (a, share) => a[Math.min(a.length - 1, Math.floor(a.length * share))] || 0, r1 = (v) => Math.round(v * 10) / 10;

/** The record. It holds the graphics chip, the browser, sizes and times and one small picture of the field, nothing about the person, and goes nowhere but into the database of this very page, which only its owner can read. */
export class Pace {
  constructor(app) {
    this.app = app; this.beat = new Beat(); this.log = { start: Math.round(performance.now()) }; this.ms = []; this.js = [0, 0, 0]; this.worst = []; this.count = 0; this.late = 0; this.db = null; this.id = ''; this.sent = 0; this.at = 0; this.t = 0; this.second = [0, 0]; this.asked = 0; this.calm = 0; this.seen = '';
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.send(true); });       // whoever leaves after ten seconds tells the most
  }
  /** Once per picture shown: the time since the last one, and what the game itself took of it. */
  frame(ms, update, render) {
    if (!(ms > 0) || ms > 4000) return; const { app } = this, q = app.quality; this.t += ms; this.count++;
    if (this.ms.length >= 900) this.ms.shift(); this.ms.push(ms); this.js[0] += update; this.js[1] += render; this.js[2]++; if (ms > 50) this.late++;
    if (ms > 100 && (this.worst.length < 8 || ms > this.worst[7][0])) { this.worst.push([Math.round(ms), app.screen === 'game' ? app.session.sim.game.phase : app.menu, Math.round(this.t / 1000), Math.round(update), Math.round(render)]); this.worst.sort((a, b) => b[0] - a[0]); this.worst.length = Math.min(8, this.worst.length); }
    if (!this.seen && app.screen === 'game' && ['playcall', 'presnap'].includes(app.session.sim.game.phase) && ++this.calm === 45) { this.look(); this.at = this.t + 400; }
    this.second[0] += ms; this.second[1]++;
    if (this.second[0] >= 1000) { const i = app.post.info?.(); if (i?.render) q.draw = { w: i.render.width, h: i.render.height, fps: Math.round(this.second[1] * 1000 / this.second[0]), tier: q.tier }; this.second = [0, 0]; this.adapt(ms); this.send(); }
  }
  /** The picture has nothing left to give: a lighter one, at the next quiet moment, or at once when nobody could play like this. */
  adapt(ms) {
    const { app } = this, q = app.quality, next = TIERS[app.settings.tier] ? null : q.suggestTier();
    if (next && !app.loading && (ms > 70 || app.screen !== 'game' || app.paused || ['playcall', 'dead', 'final', 'coin'].includes(app.session.sim.game.phase))) { app.ui?.toast?.('Lighter picture, smoother game'); app.changeTier(next).then(() => { q.guess = q.tier; this.keep(); }); }
    else if (q.suggestSteady()) { q.set({ targetFps: 30 }); this.log.steady = Math.round(this.t / 1000); }
  }
  /** What worked here, for the next visit. */
  keep() { const q = this.app.quality; if (!TIERS[this.app.settings.tier]) remember({ gpu: q.hints.gpu, v: VERSION, tier: q.tier }); }

  report() {
    const { app, log } = this, q = app.quality, h = q.hints, a = [...this.ms].sort((x, y) => x - y), i = app.post.info?.() || {}, info = app.renderer.info, n = this.js[2] || 1, ua = navigator.userAgent;
    const os = /iPhone OS ([\d_]+)|CPU OS ([\d_]+)|Android ([\d.]+)|Windows NT ([\d.]+)|Mac OS X ([\d_.]+)|CrOS|Linux/.exec(ua)?.[0] || '', browser = /(Edg|OPR|CriOS|FxiOS|Firefox|Chrome|Version)\/[\d]+/.exec(ua)?.[0] || '';
    return {
      version: VERSION, when: new Date().toISOString(), gpu: h.gpu, os, browser, inApp: !/Safari|Firefox|Chrome/.test(ua), mobile: h.mobile, cores: h.cores, memory: h.memory, css: [app.width, app.height], dpr: devicePixelRatio, hz: Math.round(this.beat.hz),
      ...log, tier: q.tier, scale: r1(q.scale * 10) / 10, target: q.targetFps, canvas: i.canvas ? [i.canvas.width, i.canvas.height] : null, picture: i.render ? [i.render.width, i.render.height] : null, format: i.format || '', chosen: app.settings.tier, sharpness: app.settings.renderScale,
      screen: app.screen, seconds: Math.round(this.t / 1000), pictures: this.count, fps: r1(this.count * 1000 / Math.max(1, this.t)), ms: [0.1, 0.5, 0.9, 0.95, 0.99].map((s) => r1(place(a, s))), over50: r1(100 * this.late / Math.max(1, this.count)), update: r1(this.js[0] / n), render: r1(this.js[1] / n), worst: this.worst.map((w) => w.join(' ')),
      calls: i.calls || 0, triangles: info.render.triangles, programs: info.programs?.length || 0, textures: info.memory.textures, input: this.device || '',
    };
  }
  /** What this device really paints, as a small picture taken while the men stand at the line: a driver that draws them black or the grass grey shows there and nowhere else. Call it in the same turn as render(). It is packed beside the game. */
  look() {
    this.seen = 'none';
    try {
      const c = this.app.renderer.domElement, k = Math.min(1, 720 / Math.max(c.width, c.height)), b = document.createElement('canvas'); b.width = Math.round(c.width * k); b.height = Math.round(c.height * k);
      b.getContext('2d').drawImage(c, 0, 0, b.width, b.height);
      b.toBlob((file) => { const r = new FileReader(); r.onload = () => { this.seen = r.result; }; if (file) r.readAsDataURL(file); }, 'image/jpeg', 0.62);
    } catch { /* no picture, then */ }
  }
  /** Three seconds after the start, a few times in the first minute, then once a minute, and when the page is put away. */
  async send(leaving = false) {
    const { app } = this; if (app.settings.speedNotes === false || this.sending || this.sent >= 40 || (!leaving && (document.hidden || this.t < this.at))) return;
    this.at = this.t + ([3000, 8000, 15000, 30000][this.sent] || 60000); if (!leaving && !this.asked++) return;       // first call: only set the alarm
    this.sending = true;
    try {
      this.db ||= await window.claude?.use?.('db'); if (!this.db) { this.sent = 99; return; }
      this.id ||= `${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`; await this.db.doc(`speed/${this.id}`).set(this.report()); this.sent++;
      if (this.seen.length > 100 && !this.shown) { this.shown = true; await this.db.doc(`looks/${this.id}`).set({ when: new Date().toISOString(), tier: app.quality.tier, picture: this.seen }); }
    } catch { this.sent += 10; } finally { this.sending = false; }
  }
}
