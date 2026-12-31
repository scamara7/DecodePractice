// How fast the game runs on this very machine. Before the first picture is shown everything is built (warm.js), the graphics
// chip is timed with real pictures, and the detail it can hold is chosen (settle). While the game runs: which refreshes of the
// display get a picture (Beat), and a record of how it went (Notes), so that a slow device can be understood from its own
// numbers instead of from a guess.
import { TIERS, TIER_NAMES, fitPicture, timePicture } from '../render/quality.js';
import { VERSION } from '../config.js';
import { breath } from '../core/breath.js';

const KEY = 'padlevel.pace';

// ---------------------------------------------------------------- before the first picture
/** What a picture from behind the line costs: men in front of the lens, turf, stands and lamps behind them. */
async function timeGame(app) {
  const { camera, post, renderer } = app, keep = [camera.position.clone(), camera.quaternion.clone(), camera.fov], at = app.spots.reduce((a, b) => (Math.abs(b.x) < Math.abs(a.x) ? b : a));
  camera.position.set(at.x + 1, 3.4, at.z - 9); camera.fov = 48; camera.lookAt(at.x, 1, at.z + 4); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  try { app.athletes.update(camera); return await timePicture(renderer.getContext(), () => post.render(1 / 60, {}), { rest: breath }); } finally {
    camera.position.copy(keep[0]); camera.quaternion.copy(keep[1]); camera.fov = keep[2]; camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  }
}

const DAYS = 2, recall = (gpu) => { try { const s = JSON.parse(localStorage.getItem(KEY)); return s && s.gpu === gpu && s.v === VERSION && TIERS[s.tier] ? s : null; } catch { return null; } };
/** What this machine could hold the last time is known before anything is built. */
export function recallTier({ quality: q, settings, pace }) {
  let s = TIERS[settings.tier] ? null : recall(q.hints.gpu); if (s && lighter(s.tier, q.guess) && !(Date.now() - s.since < DAYS * 864e5)) s = null;       // perhaps another program was busy that day: after two days the better picture gets a new chance
  pace.before = s; if (s && s.tier !== q.tier) q.setTier(s.tier);
}
const lighter = (a, b) => TIER_NAMES.indexOf(a) < TIER_NAMES.indexOf(b);
const remember = (o) => { try { localStorage.setItem(KEY, JSON.stringify(o)); } catch { /* private mode: it is timed again next time */ } };

/** Has everything built (build: src/app/warm.js), times the chip, and picks tier and render scale. A tier the player chose stays; only the scale follows then. */
export async function settle(app, build) {
  const q = app.quality, log = app.pace.log, auto = !TIERS[app.settings.tier]; log.guess = q.tier; log.timed = []; q.hold = true;
  try { await choose(app, q, log, auto, build); } finally { q.hold = false; q.pause(); app.last = 0; }
  if (auto) q.guess = q.tier; app.pace.keep(); log.ready = Math.round(performance.now());
}
async function choose(app, q, log, auto, build) {
  const { before } = app.pace; await build(app, log); if (!q.dynamic) return;
  let up = false;
  for (let round = 0; round < 4; round++) {
    const ms = await timeGame(app), fit = fitPicture(ms, q.tier, q.targetFps, 1, q.page); log.timed.push([q.tier, +ms.toFixed(1)]); q.timed(ms);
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

/** What a picture costs on the graphics chip itself, whole and part by part, in milliseconds. Chrome and Edge on a computer can tell; elsewhere nothing is noted. */
class Stopwatch {
  constructor(app) { this.app = app; this.gl = app.renderer.getContext(); this.ext = this.gl.getExtension('EXT_disjoint_timer_query_webgl2'); this.asked = []; this.part = ''; this.off = null; this.left = { line: 12, play: 12 }; }
  /** From here on the chip works for this part. */
  to(when, part) {
    if (part === this.part) return; const { gl, ext } = this; if (this.part) gl.endQuery(ext.TIME_ELAPSED_EXT); this.part = part; if (!part) return;
    const q = gl.createQuery(); gl.beginQuery(ext.TIME_ELAPSED_EXT, q); this.asked.push([when, part, q]);
  }
  /** Has the next picture timed, a few times at the line and a few in a play, by turns in one piece and in parts: a coarse clock loses the ends of many small parts.
   *  What is drawn into the picture goes by its name; square targets hold shadows, all others belong to the passes after it. */
  next(when) {
    this.off?.(); if (!this.ext || !this.left[when]) return; const whole = this.left[when]-- % 2 === 0;
    const { renderer: r, scene } = this.app, { gl } = this, draw = r.renderBufferDirect;
    r.renderBufferDirect = (...a) => { const t = r.getRenderTarget(); this.to(when, whole ? 'all' : !t ? 'last' : t.texture === scene.userData.picture ? (a[4].name || a[4].parent?.name || 'other').split(' ')[0] : t.texture.name === 'house' ? 'house' : t.width === t.height ? 'shadows' : 'passes'); draw.apply(r, a); };
    gl.blitFramebuffer = (...a) => { this.to(when, whole ? 'all' : 'resolve'); Object.getPrototypeOf(gl).blitFramebuffer.apply(gl, a); };
    this.off = () => { this.off = null; this.to('', ''); r.renderBufferDirect = draw; delete gl.blitFramebuffer; };
  }
  /** The answers come some pictures later. */
  read(log) {
    const { gl, ext, asked } = this; if (!asked.length) return; if (gl.getParameter(ext.GPU_DISJOINT_EXT)) { for (const a of asked) gl.deleteQuery(a[2]); asked.length = 0; log.unsure = true; return; }
    while (asked.length && gl.getQueryParameter(asked[0][2], gl.QUERY_RESULT_AVAILABLE)) { const [when, part, q] = asked.shift(), sum = log[when] ||= {}; sum[part] = Math.round(((sum[part] || 0) + gl.getQueryParameter(q, gl.QUERY_RESULT) / 6e6) * 1000) / 1000; gl.deleteQuery(q); }
  }
}

const place = (a, share) => a[Math.min(a.length - 1, Math.floor(a.length * share))] || 0, r1 = (v) => Math.round(v * 10) / 10;

/** The record. It holds the graphics chip, the browser, sizes and times and one small picture of the field, nothing about the person, and goes nowhere but into the database of this very page, which only its owner can read. */
export class Pace {
  constructor(app) {
    this.app = app; this.beat = new Beat(); this.log = { start: Math.round(performance.now()) }; this.ms = []; this.js = [0, 0, 0]; this.worst = []; this.count = 0; this.late = 0; this.db = null; this.id = ''; this.sent = 0; this.at = 0; this.t = 0; this.second = [0, 0]; this.asked = 0; this.calm = 0; this.live = 0; this.seen = ''; this.clock = null;
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.send(true); });       // whoever leaves after ten seconds tells the most
  }
  /** Once per picture shown: the time since the last one, and what the game itself took of it. */
  frame(ms, update, render) {
    if (!(ms > 0) || ms > 4000) return; const { app } = this, q = app.quality; this.t += ms; this.count++;
    if (this.ms.length >= 900) this.ms.shift(); this.ms.push(ms); this.js[0] += update; this.js[1] += render; this.js[2]++; if (ms > 50) this.late++;
    if (ms > 100 && (this.worst.length < 8 || ms > this.worst[7][0])) { this.worst.push([Math.round(ms), app.screen === 'game' ? app.session.sim.game.phase : app.menu, Math.round(this.t / 1000), Math.round(update), Math.round(render)]); this.worst.sort((a, b) => b[0] - a[0]); this.worst.length = Math.min(8, this.worst.length); }
    const phase = app.screen === 'game' ? app.session.sim.game.phase : '', still = ['playcall', 'presnap'].includes(phase); if (still) this.calm++; if (phase === 'live') this.live++;
    if (!this.seen && this.calm === 45) { this.look(); this.at = this.t + 400; this.clock = new Stopwatch(app); }
    else if (this.clock) this.clock.next(still && this.calm > 60 ? 'line' : this.live > 45 ? 'play' : '');
    this.second[0] += ms; this.second[1]++;
    if (this.second[0] >= 1000) { const i = app.post.info?.(); if (i?.render) q.draw = { w: i.render.width, h: i.render.height, fps: Math.round(this.second[1] * 1000 / this.second[0]), tier: q.tier }; this.second = [0, 0]; this.clock?.read(this.log.chip ||= {}); this.adapt(ms); this.send(); }
  }
  /** The picture has nothing left to give: a lighter one, at the next quiet moment, or at once when nobody could play like this. */
  adapt(ms) {
    const { app } = this, q = app.quality, next = TIERS[app.settings.tier] ? null : q.suggestTier();
    if (next && !app.loading && (ms > 70 || app.screen !== 'game' || app.paused || ['playcall', 'dead', 'final', 'coin'].includes(app.session.sim.game.phase))) { app.ui?.toast?.('Lighter picture, smoother game'); app.changeTier(next).then(() => { q.guess = q.tier; this.keep(); }); }
    else if (q.suggestSteady()) { q.set({ targetFps: 30 }); this.log.steady = Math.round(this.t / 1000); }
  }
  /** What worked here, for the next visit. */
  keep() { const q = this.app.quality, was = recall(q.hints.gpu); if (!TIERS[this.app.settings.tier]) remember({ gpu: q.hints.gpu, v: VERSION, tier: q.tier, since: was?.tier === q.tier && was.since || Date.now() }); }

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
