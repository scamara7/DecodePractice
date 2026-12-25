// The application: boots everything, runs the loop, and connects the game, the picture, the sound and the interface.
// Each of those only knows its own contract (docs/ARCHITECTURE.md); this file is where they meet.
import * as THREE from 'three';
import { Session } from './session.js';
import { Hud, separation } from './hud.js';
import { Extras } from './extras.js';
import { FieldPaint, describe } from './paint.js';
import { Film } from './film.js';
import { GroundGraphics } from '../render/ground.js';
import { Director, planReplay } from '../render/director.js';
import { Effects } from '../render/fx.js';
import { createBall } from '../render/ball.js';
import { makeWorldPose } from '../anim/skeleton.js';
import { userPlayer } from '../sim/user.js';
import { TICK, toMph } from '../core/units.js';
import { TEAM } from '../football/teams.js';
import { loadSettings, saveSettings } from '../config.js';
import { playCard, callCard } from './cards.js';

const MEN = 22;

export class App {
  /** parts: every module the app needs, already loaded (see main.js), so tests can hand in stand-ins. */
  constructor(canvas, uiRoot, parts) {
    this.canvas = canvas; this.uiRoot = uiRoot; this.parts = parts;
    this.settings = loadSettings(); this.time = 0; this.acc = 0; this.paused = false; this.screen = 'title'; this.speed = 1; this.manual = false;
    this.userId = -1; this.replay = null; this.film = null; this.cards = new Map(); this.width = 1; this.height = 1;
    this.separation = separation; this.spots = Array.from({ length: MEN }, () => ({ x: 0, y: 0, z: 0 }));
  }

  async init(report = () => {}) {
    const { parts, settings } = this;
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: false, powerPreference: 'high-performance', stencil: false, preserveDrawingBuffer: !!parts.keepBuffer });
    this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(42, 1, 0.12, 900); this.director = new Director(this.camera);
    this.quality = parts.createQuality({ renderer: this.renderer, tier: settings.tier, renderScale: settings.renderScale, targetFps: settings.fps, dynamic: settings.dynamicRes });
    this.teams = [TEAM[settings.home], TEAM[settings.away]];
    report('athletes'); this.athletes = await parts.createAthletes(this.renderer, this.quality); this.scene.add(this.athletes.group);
    report('stadium'); await this.buildWorld();
    this.ball = createBall(); this.scene.add(this.ball.group);
    this.ground = new GroundGraphics(); this.scene.add(this.ground.group); this.paint = new FieldPaint(this.ground);
    this.fx = new Effects({ max: this.quality.tier === 'low' ? 300 : 900, amount: this.quality.config?.particles ?? 1 }); this.scene.add(this.fx.group);
    this.post = parts.createPost(this.renderer, this.scene, this.camera, this.quality);
    this.bus = parts.bus; this.audio = parts.createAudio ? parts.createAudio() : null;
    this.ui = parts.createUI ? parts.createUI(this.uiRoot, this.bus) : null;
    this.input = parts.createInput ? parts.createInput(this.canvas, this.uiRoot, this.bus) : null;
    this.wire();
    report('kickoff'); this.demo();
    this.resize(); addEventListener('resize', () => this.resize());
    this.ui?.show('title');
  }

  async buildWorld() {
    const { settings, parts } = this, key = [this.teams[0].id, this.teams[1].id].join();
    if (this.world && this.worldKey === key) { this.world.setConditions({ time: settings.time, weather: settings.weather }); return; }
    if (this.world) this.world.dispose();
    this.world = await parts.createWorld(this.renderer, this.scene, { home: this.teams[0], away: this.teams[1], time: settings.time, weather: settings.weather, quality: this.quality });
    this.worldKey = key;
  }

  // ---------------------------------------------------------------- starting and stopping games
  open(options) {
    const s = this.settings;
    this.session = new Session({ motion: this.parts.motion, home: this.teams[0].id, away: this.teams[1].id, ...options });
    Object.assign(this.session.sim.env, this.world.conditions || {}); this.fx.weather = s.weather;
    this.extras = new Extras(this.parts.motion, { officials: 7, bench: { low: 4, medium: 10, high: 20, ultra: 24 }[this.quality.tier] ?? 10 }, this.parts.SIDELINE_SPOTS || null);
    this.extraW = this.extras.men.map(makeWorldPose); this.dressed = -1; this.replay = null; this.film = null; this.acc = 0;
    this.hud = this.hud || new Hud(this); this.hud.m.teams = this.teams;
  }
  /** The computer against itself behind the title screen. */
  demo() { this.screen = 'title'; this.paused = false; this.open({ seed: 7 + ((performance.now() | 0) % 90), settings: { user: null, auto: true, quarterLen: 300 } }); this.director.go('aerial', { cut: true, force: true }); }

  async startGame(o) {
    const s = this.settings; Object.assign(s, { home: o.home ?? s.home, away: o.away ?? s.away, user: o.userTeam === undefined ? s.user : o.userTeam, time: o.time ?? s.time, weather: o.weather ?? s.weather, difficulty: o.difficulty ?? s.difficulty, quarterLen: (o.minutes ?? s.quarterLen / 60) * 60 }); saveSettings(s);
    this.teams = [TEAM[s.home], TEAM[s.away]]; await this.buildWorld();
    this.open({ seed: (Date.now() % 1e9) | 0, settings: { user: s.user, auto: s.user === null, quarterLen: s.quarterLen, difficulty: s.difficulty } });
    this.screen = 'game'; this.paused = false; this.ui?.show('game'); this.director.go('huddle', { cut: true, force: true });
  }

  wire() {
    const b = this.bus, on = (n, f) => b.on(n, f), G = () => this.session.sim.game;
    on('startGame', (o) => this.startGame(o)); on('pause', () => { if (this.screen === 'game') { this.paused = true; this.ui?.show('pause'); } }); on('resume', () => { this.paused = false; this.ui?.show('game'); });
    on('quit', () => { this.demo(); this.ui?.show('title'); });
    on('callPlay', ({ id, flip }) => { const g = G(), side = g.possession === this.session.sim.settings.user ? 'O' : 'D'; g.callPlay(side, id, flip); });
    on('next', () => { G().skip?.(); this.replay = null; });
    on('timeout', () => G().timeout?.(this.session.sim.settings.user));
    on('setting', ({ key, value }) => this.setSetting(key, value));
    const wake = () => { this.audio?.unlock(); }; for (const e of ['pointerdown', 'keydown', 'touchend']) addEventListener(e, wake, { passive: true });
    addEventListener('visibilitychange', () => { if (document.hidden) this.audio?.suspend(); else { this.audio?.resume(); this.last = 0; } });
  }
  setSetting(key, value) {
    const s = this.settings; s[key] = value; saveSettings(s);
    if (key === 'tier') this.quality.setTier(value); if (['renderScale', 'fps', 'dynamicRes'].includes(key)) this.quality.set({ renderScale: s.renderScale, targetFps: s.fps, dynamic: s.dynamicRes });
    if (key === 'shake') this.director.shakeScale = value; this.resize();
  }
  card(x) { return x.assign ? callCard(x) : playCard(x); }

  resize() {
    this.width = this.canvas.clientWidth || innerWidth; this.height = this.canvas.clientHeight || innerHeight;
    this.post.setSize(this.width, this.height);
  }

  // ---------------------------------------------------------------- the loop
  start() { const f = (now) => { this.raf = requestAnimationFrame(f); if (!this.manual) this.frame(now); }; this.raf = requestAnimationFrame(f); }
  frame(now) {
    const dt = this.last ? Math.min(0.1, (now - this.last) / 1000) : 1 / 60; this.last = now;
    this.update(dt); this.render(dt);
  }

  update(dt) {
    this.time += dt; const { session } = this, sim = session.sim;
    const cmd = this.input && this.screen === 'game' ? this.input.poll(this.hud.m.mode) : null;
    if (cmd) { cmd.camYaw = this.director.yaw; sim.setUser(cmd); }
    if (!this.paused && !this.film && !this.replay) {
      this.acc += dt * this.speed; let n = 0;
      while (this.acc >= TICK && n++ < 6) { this.acc -= TICK; this.tick(); }
      if (n >= 6) this.acc = 0;
    }
    const u = sim.settings.user !== null && this.screen === 'game' ? userPlayer(sim) : null; this.userId = u ? u.id : -1;
  }

  tick() {
    const s = this.session, ev = s.tick(), sim = s.sim;
    if (s.dressed !== this.dressed) this.dress();
    this.extras.step(TICK, sim);
    if (s.cut) { s.cut = false; this.extras.place(sim.play); }
    for (const e of ev) this.onEvent(e, sim);
  }
  dress() {
    const sim = this.session.sim; this.dressed = this.session.dressed;
    for (const e of sim.players) this.athletes.setLook(e.id, { kind: 'player', team: sim.teams[e.team], kit: e.team === 0 ? 'home' : 'away', number: e.num, name: e.last, height: e.height, bulk: e.ph.bulk, ...e.appearance });
    this.extras.men.forEach((m, i) => this.athletes.setLook(MEN + i, m.kind === 'official' ? { kind: 'official', height: m.height, bulk: 0.25, skin: (i * 0.37) % 1 } : { kind: m.kind, team: sim.teams[m.team], kit: m.team === 0 ? 'home' : 'away', number: 40 + ((i * 7) % 50), height: m.height, bulk: m.ph.bulk, skin: (i * 0.61) % 1, helmet: m.kind === 'player' && i % 3 === 0 }));
  }
  onEvent(e, sim) {
    const P = (id) => sim.players[id]?.p || sim.ball.p;
    this.extras.react(e, sim);
    if (e.type === 'hit') { this.director.hit(e.impulse, 14); this.fx.impact(e.x, e.y, e.z, e.impulse); this.input?.rumble?.(Math.min(1, e.impulse / 700), 120); }
    else if (e.type === 'tackle') this.fx.scuff(P(e.on).x, P(e.on).z, 0, 0, 0.9);
    else if (e.type === 'footstep' && e.speed > 5) this.fx.scuff(e.x, e.z, 0, 0, 0.05);
    const w = { touchdown: 'touchdown', sack: 'sack', intercept: 'turnover', drop: 'groan', kickoff: 'kickoff' }[e.type]; if (w) this.world.react?.(w, e);
  }

  // ---------------------------------------------------------------- the picture
  context() {
    const { session } = this, sim = session.sim, play = sim.play, c = sim.carrier(), b = sim.ball, W = session.out, at = (i) => (i >= 0 ? { x: W[i].p[0], y: W[i].p[1], z: W[i].p[2] } : null);
    return {
      dir: play.dir, losZ: play.losZ, ballX: play.ballX, aspect: this.width / this.height, t: play.t, ball: session.ballOut.p, qb: at(play.qb), focus: at(play.focus), carrier: c ? at(c.id) : null, carrierV: c ? c.v : null, runDir: c ? (c.team === play.offTeam ? play.dir : -play.dir) : play.dir,
      receivers: play.reads ? play.reads.map(at) : [], landing: b.state === 'air' && b.target ? { x: b.target.x, z: b.target.z, left: Math.max(0, b.flight - b.t), flight: b.flight } : null, user: at(this.userId), heroes: [at(c ? c.id : this.hero ?? play.qb)],
    };
  }
  chooseShot() {
    const sim = this.session.sim, g = sim.game, play = sim.play, d = this.director, c = sim.carrier(), b = sim.ball;
    if (this.screen === 'title') return d.go('aerial');
    if (g.phase === 'playcall') return d.go('huddle', { cut: true, side: g.playNo % 2 ? 1 : -1 });
    if (play.special) return d.go(b.state === 'air' ? 'kickAir' : c && c.ai.runner ? 'run' : 'kick');
    if (g.phase === 'presnap') return d.go('pass', { cut: d.shot !== 'pass' });
    if (g.phase === 'live') {
      if (b.state === 'air' && b.kind === 'pass') return d.go('air');
      if (c && c.ai.runner) return d.go('run');
      return d.go('pass');
    }
    if (g.phase === 'dead' && g.phaseT > 0.9) { if (d.shot !== 'hero') { this.hero = g.result?.by >= 0 ? g.result.by : play.qb; d.go('hero', { cut: true, seed: play.dir > 0 ? 0.6 : 3.6 }); } }
  }

  render(dt) {
    const { session, athletes, director } = this, sim = session.sim, alpha = Math.min(1, this.acc / TICK);
    const W = this.film ? this.film.update(dt) : session.view(alpha);
    for (let i = 0; i < MEN; i++) { athletes.setPose(i, W[i]); athletes.setVisible(i, sim.players[i].onField); }
    this.extras.men.forEach((m, i) => { this.parts.motion.poseWorld(m, this.extraW[i]); athletes.setPose(MEN + i, this.extraW[i]); athletes.setVisible(MEN + i, true); });
    this.ball.group.visible = sim.game.phase !== 'playcall'; const b = this.film ? this.film.ball : session.ballOut; this.ball.set(b.p, b.axis, b.roll);
    this.chooseShot(); const ctx = this.context(); director.update(dt, ctx);
    for (let i = 0; i < MEN; i++) { const o = this.spots[i]; o.x = W[i].p[0]; o.y = W[i].p[1]; o.z = W[i].p[2]; }
    const where = (i) => this.spots[i];
const film = this.film, s = film ? film.moment() : describe(sim), me = this.screen === 'game' && this.userId >= 0 && !film ? sim.players[this.userId] : null, mine = this.screen === 'game' && sim.settings.user === sim.play.offTeam;
    this.paint.draw(s, where, { time: this.time, dt, user: me, ballAt: film ? film.ball.p : b.p, eyes: film ? film.layers.eyes : this.screen === 'game' && mine, zones: film ? film.layers.zones : this.showZones || false, routes: film ? (film.layers.routes ? 1 : 0) : mine && this.settings.art !== false && s.phase !== 'dead' ? Math.max(0, Math.min(1, 1.6 - (s.phase === 'live' ? s.t : 0))) : 0, openness: film && film.layers.eyes ? s?.open : null });
    this.fx.update(dt); athletes.update(this.camera);
    const ex = this.excitement(sim); const f = ctx.carrier || ctx.ball;
    this.world.update(dt, { camera: this.camera, focus: { x: f.x, z: f.z }, excitement: ex, homeBias: sim.play.offTeam === 0 ? 1 : -1, clock: sim.game.clock, score: sim.game.score });
    this.audio?.update(dt, { excitement: ex, homeBias: sim.play.offTeam === 0 ? 1 : -1, phase: sim.game.phase, down: sim.game.down, camera: { x: this.camera.position.x, y: this.camera.position.y, z: this.camera.position.z, yaw: director.yaw } });
    const model = this.hud.update(session); model.screen = this.screen; this.ui?.update(model, dt);
    this.post.render(dt, { focusDist: director.focusDist, dof: director.dof });
  }
  excitement(sim) {
    const g = sim.game, c = sim.carrier(), gain = c && c.ai.runner ? Math.max(0, (c.p.z - sim.play.losZ) * sim.play.dir / 0.9144) : 0;
    const want = Math.min(1, 0.22 + (g.down === 3 ? 0.18 : 0) + (g.yardsToGoal() < 20 ? 0.12 : 0) + gain * 0.014 + (g.result?.why === 'touchdown' ? 0.8 : 0) + (sim.ball.state === 'air' && sim.ball.kind === 'pass' ? 0.15 : 0));
    this.ex = (this.ex ?? 0.2) + (want - (this.ex ?? 0.2)) * 0.05; return this.ex;
  }
}
