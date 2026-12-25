// The application: boots everything, runs the loop, and connects the game, the picture, the sound and the interface.
// Each of those only knows its own contract (docs/ARCHITECTURE.md); this file is where they meet.
import * as THREE from 'three';
import { Session } from './session.js';
import { Hud, separation, teamRatings } from './hud.js';
import { Extras } from './extras.js';
import { FieldPaint, describe } from './paint.js';
import { Film, Replay } from './film.js';
import { GroundGraphics } from '../render/ground.js';
import { Director, planReplay } from '../render/director.js';
import { Effects } from '../render/fx.js';
import { createBall } from '../render/ball.js';
import { makeWorldPose } from '../anim/skeleton.js';
import { userPlayer } from '../sim/user.js';
import { TICK, FIELD, YD, toMph } from '../core/units.js';
import { TEAM, TEAMS } from '../football/teams.js';
import { loadSettings, saveSettings } from '../config.js';
import { playCard, callCard } from './cards.js';
import { boxScore } from '../football/stats.js';
import { rosterOf } from '../football/roster.js';

const MEN = 22, _kick = { x: 0, z: 0, yaw: 0, place: false, away: false };
const kickOf = (sp) => { _kick.x = sp.spot.x; _kick.z = sp.spot.z; _kick.yaw = sp.yaw - (sp.meter || sp.away ? sp.aim * sp.turnMax * 0.8 : 0); _kick.place = sp.kind === 'fieldgoal' || sp.kind === 'pat'; _kick.away = sp.away; return _kick; };
const DEMO_SEEDS = [11, 23, 42, 58, 77];

export class App {
  /** parts: every module the app needs, already loaded (see main.js), so tests can hand in stand-ins. */
  constructor(canvas, uiRoot, parts) {
    this.canvas = canvas; this.uiRoot = uiRoot; this.parts = parts;
    this.settings = loadSettings(); this.time = 0; this.acc = 0; this.paused = false; this.screen = 'title'; this.menu = 'title'; this.speed = 1; this.manual = false;
    this.userId = -1; this.replay = null; this.film = null; this.width = 1; this.height = 1; this.shelf = [];
    this.separation = separation; this.spots = Array.from({ length: MEN }, () => ({ x: 0, y: 0, z: 0 })); this.where = (i) => this.spots[i];
  }

  async init(report = () => {}) {
    const { parts, settings } = this;
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: false, powerPreference: 'high-performance', stencil: false, preserveDrawingBuffer: !!parts.keepBuffer });
    this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(42, 1, 0.12, 900); this.director = new Director(this.camera); this.director.shakeScale = settings.shake;
    this.quality = parts.createQuality({ renderer: this.renderer, tier: settings.tier, renderScale: settings.renderScale, targetFps: settings.fps, dynamic: settings.dynamicRes });
    this.teams = [TEAM[settings.home], TEAM[settings.away]];
    report('athletes'); this.athletes = await parts.createAthletes(this.renderer, this.quality); this.scene.add(this.athletes.group);
    report('stadium'); await this.buildWorld();
    this.ball = createBall(); this.scene.add(this.ball.group);
    this.ground = new GroundGraphics(); this.scene.add(this.ground.group); this.paint = new FieldPaint(this.ground);
    this.fx = new Effects({ max: this.quality.tier === 'low' ? 300 : 900, amount: this.quality.config?.particles ?? 1 }); this.scene.add(this.fx.group);
    this.post = parts.createPost(this.renderer, this.scene, this.camera, this.quality);
    this.bus = parts.bus; this.audio = parts.createAudio ? parts.createAudio() : null; this.volume();
    this.ui = parts.createUI ? parts.createUI(this.uiRoot, this.bus) : null;
    this.input = parts.createInput ? parts.createInput(this.canvas, this.uiRoot, this.bus) : null;
    this.wire();
    report('kickoff'); this.demo();
    this.resize(); addEventListener('resize', () => this.resize());
    if (this.ui?.ready) await this.ui.ready;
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
    this.extraW = this.extras.men.map(makeWorldPose); this.dressed = -1; this.replay = null; this.film = null; this.acc = 0; this.replayedAt = -1; this.finished = false;
    this.hud = this.hud || new Hud(this); this.hud.m.teams = this.teams;
    this.ratings ||= Object.fromEntries(TEAMS.map((t) => [t.id, teamRatings(rosterOf(t))]));
  }
  /** The computer against itself behind the title screen. */
  demo() {
    this.screen = 'title'; this.paused = false;
    this.open({ seed: DEMO_SEEDS[(performance.now() | 0) % DEMO_SEEDS.length], settings: { user: null, auto: true, quarterLen: 300 } });
    this.director.go('aerial', { cut: true, force: true });
  }
  match(o) {
    const s = this.settings;
    Object.assign(s, { home: o.home ?? s.home, away: o.away ?? s.away, user: o.userTeam === undefined ? s.user : o.userTeam, time: o.time ?? s.time, weather: o.weather ?? s.weather, difficulty: o.difficulty ?? s.difficulty, quarterLen: o.minutes ? o.minutes * 60 : s.quarterLen });
    if (s.home === s.away) s.away = TEAMS.find((t) => t.id !== s.home).id;
    saveSettings(s); this.teams = [TEAM[s.home], TEAM[s.away]];
  }
  async startGame(o = {}) {
    this.match(o); const s = this.settings; await this.buildWorld();
    this.open({ seed: (Date.now() % 1e9) | 0, settings: { user: s.user, auto: s.user === null, quarterLen: s.quarterLen, difficulty: s.difficulty } });
    this.enter('huddle');
  }
  /** Any play against any call, again and again, until the player has had enough. */
  async startPractice(o) {
    const keep = { ...this.settings }; this.match({ time: o.time, weather: o.weather }); Object.assign(this.settings, { time: keep.time, weather: keep.weather });
    if (this.world) this.world.setConditions({ time: o.time || 'day', weather: o.weather || 'clear' });
    const user = o.userTeam === undefined ? 0 : o.userTeam;
    this.open({ seed: (Date.now() % 1e9) | 0, settings: { user, auto: user === null, quarterLen: 900, difficulty: this.settings.difficulty, practice: { off: o.off, def: o.def, flip: !!o.flip, spot: 100 - (o.spot ?? 60), hash: (o.hash || 0) * FIELD.HASH_X } } });
    this.practice = true; this.enter('pass');
  }
  enter(shot) { this.screen = 'game'; this.paused = false; this.ui?.show('game'); this.director.go(shot, { cut: true, force: true }); }

  wire() {
    const b = this.bus, on = (n, f) => b.on(n, f), G = () => this.session.sim.game;
    on('startGame', (o) => { this.practice = false; this.startGame(o); }); on('startPractice', (o) => this.startPractice(o));
    on('pause', () => { if (this.screen === 'game' && !this.film) { this.paused = true; this.ui?.show('pause'); } });
    on('resume', () => { this.paused = false; this.ui?.show('game'); });
    on('quit', () => { this.keepFilms(); this.practice = false; this.film = null; if (this.world) this.world.setConditions({ time: this.settings.time, weather: this.settings.weather }); this.demo(); this.ui?.show('title'); });
    on('callPlay', ({ id, flip }) => { const g = G(), side = g.possession === this.session.sim.settings.user ? 'O' : 'D'; g.callPlay(side, id, flip); });
    on('next', () => { this.replay = null; this.replayedAt = G().playNo; G().skip?.(); });
    on('timeout', () => { if (G().timeout(this.session.sim.settings.user)) this.ui?.toast('Timeout'); });
    on('choose', ({ id }) => G().choose(id));
    on('audible', ({ id }) => G().audible(id)); on('hotRoute', ({ id, route }) => G().hotRoute(id, route));
    on('flipPlay', () => G().flipCall?.());
    on('adjust', (o) => this.adjust(o));
    on('film', ({ on: show, id }) => (show ? this.openFilm(id) : this.closeFilm()));
    on('filmSeek', ({ t }) => this.film?.seek(t)); on('filmPlay', ({ playing, speed }) => this.film?.play(playing, speed));
    on('filmCam', ({ id }) => { if (this.film) { this.film.cam = id; this.film.cut = true; this.director.free = null; } });
    on('filmFocus', ({ id }) => { if (this.film) this.film.focusId = id; }); on('filmLayer', ({ key, on: v }) => { if (this.film) this.film.layers[key] = v; });
    on('setting', ({ key, value }) => this.setSetting(key, value));
    on('screen', ({ name }) => { this.menu = name; }); on('sound', ({ name }) => this.audio?.ui?.(name));
    const wake = () => { this.audio?.unlock(); }; for (const e of ['pointerdown', 'keydown', 'touchend']) addEventListener(e, wake, { passive: true });
    addEventListener('visibilitychange', () => { if (document.hidden) { this.audio?.suspend(); if (this.screen === 'game' && !this.film && this.session.sim.game.phase !== 'final') b.emit('pause'); } else { this.audio?.resume(); this.last = 0; } });
  }
  setSetting(key, value) {
    const s = this.settings; s[key] = value; saveSettings(s);
    if (key === 'tier') this.quality.setTier(value); if (['renderScale', 'fps', 'dynamicRes'].includes(key)) this.quality.set({ renderScale: s.renderScale, targetFps: s.fps, dynamic: s.dynamicRes });
    if (key === 'shake') this.director.shakeScale = value;
    this.volume(); this.resize();
  }
  volume() { const s = this.settings; this.audio?.setVolumes?.({ master: s.master, crowd: s.crowd, hits: s.hits, field: s.field, voices: s.voices }); }
  card(x) { return x.assign ? callCard(x) : playCard(x); }

  /** Pre-snap menus: the coverage or the protection, one tap to change. */
  adjust(o) {
    const sim = this.session.sim, g = sim.game, m = this.hud.m; if (g.phase !== 'presnap' || o.close) { this.adj = null; m.adjust = null; return; }
    if (o.open) this.adj = this.adj === o.open ? null : o.open;
    else if (o.id && g.adjust) g.adjust(this.adj, o.id);
    m.adjust = this.adj && g.adjustments ? g.adjustments(this.adj) : null;
  }

  // ---------------------------------------------------------------- film room and replays
  keepFilms() { if (this.screen === 'game' && this.session.films.length) this.shelf = this.session.films; }
  openFilm(id) {
    const s = this.session, list = s.films.length ? s.films : this.shelf, f = id ? list.find((x) => x.id === id) || this.shelf.find((x) => x.id === id) : null;
    if (id && !f) return;
    const tape = f ? f.tape : s.rec, notes = f ? f.notes : s.notes(); if (tape.n < 40) { this.ui?.toast('Nothing on film yet'); return; }
    const title = f ? f.title : tape.meta ? `${tape.meta.off.name} against ${tape.meta.def.name}` : '';
    this.film = new Film(tape, { title, notes, cam: this.width < this.height ? 'pass' : 'all22' }); this.film.cut = true; this.replay = null; this.filmFrom = this.menu; this.ui?.show('game');
    if (this.screen === 'title') { this.screen = 'game'; this.filmFrom = 'films'; }
  }
  closeFilm() {
    if (!this.film) return; this.film = null; this.director.free = null;
    if (this.filmFrom === 'films') { this.screen = 'title'; this.ui?.show('films', { films: this.shelf }); this.director.go('aerial', { cut: true, force: true }); }
    else { this.dressed = -1; this.director.s.fresh = true; }
  }
  /** Big moments run back on their own. The game waits, a tap moves on. */
  maybeReplay() {
    const s = this.session, g = s.sim.game, c = s.card, F = s.facts, rec = s.rec; if (this.screen !== 'game' || !c || this.replayedAt === g.playNo || g.phase !== 'dead' || g.phaseT < 1.7 || !rec.meta) return;
    this.replayedAt = g.playNo; if (this.practice) return;
    const at = (type) => { const e = rec.events.filter((x) => x.type === type).pop(); return e ? e : null; }, hit = rec.events.filter((x) => x.type === 'hit').sort((a, b) => b.impulse - a.impulse)[0];
    const td = at('touchdown'), pick = at('intercept'), sack = at('sack'), got = at('catch'), y = Math.abs(c.yards ?? 0);
    const pickOne = td ? ['touchdown', td, td.by] : pick ? ['intercept', pick, pick.by] : sack ? ['sack', hit || sack, sack.on] : hit && hit.impulse > 330 ? ['hit', hit, hit.b] : y >= 18 && got ? ['catch', got, got.by] : y >= 14 && hit ? ['hit', hit, hit.b] : null;
    if (!pickOne) return;
    let k = g.playNo * 0.618; this.replay = new Replay(rec, planReplay(pickOne[0], pickOne[1].at, rec.length - 0.05, () => { k = (k * 7.31 + 0.137) % 1; return k; }), pickOne[2] ?? -1);
  }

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
    this.time += dt; const { session } = this, sim = session.sim, busy = this.ui?.menuOpen || this.film;
    const cmd = this.input && this.screen === 'game' ? this.input.poll(busy ? 'menu' : this.hud.m.mode) : null;
    if (cmd && !busy && !this.paused) { cmd.camYaw = this.director.yaw; cmd.assist = this.settings.throwAssist; if (this.settings.autoSprint) cmd.sprint = 1; sim.setUser(cmd); }
    this.maybeReplay();
    if (!this.paused && !this.film && !this.replay) {
      this.acc += dt * this.speed; let n = 0;
      while (this.acc >= TICK && n++ < 6) { this.acc -= TICK; this.tick(); }
      if (n >= 6) this.acc = 0;
    }
    if (this.replay && this.replay.done) this.replay = null;
    const u = sim.settings.user !== null && this.screen === 'game' ? userPlayer(sim) : null; this.userId = u ? u.id : -1;
    if (sim.game.phase === 'final' && !this.finished) { this.finished = true; this.keepFilms(); }
    if (this.screen === 'title' && sim.game.phase === 'final') this.demo();
  }

  tick() {
    const s = this.session, ev = s.tick(), sim = s.sim;
    if (s.dressed !== this.dressed) this.dress();
    this.extras.step(TICK, sim);
    if (s.cut) { s.cut = false; this.extras.place(sim.play); this.world.setChains?.({ los: sim.play.losZ, first: sim.game.first, dir: sim.play.dir }); }
    for (const e of ev) this.onEvent(e, sim);
  }
  dress() {
    const sim = this.session.sim; this.dressed = this.session.dressed; this.adj = null; if (this.hud) this.hud.m.adjust = null;
    for (const e of sim.players) this.athletes.setLook(e.id, { kind: 'player', team: sim.teams[e.team], kit: e.team === 0 ? 'home' : 'away', number: e.num, name: e.last, height: e.height, bulk: e.ph.bulk, ...e.appearance });
    this.extras.men.forEach((m, i) => this.athletes.setLook(MEN + i, m.kind === 'official' ? { kind: 'official', height: m.height, bulk: 0.25, skin: (i * 0.37) % 1 } : { kind: m.kind, team: sim.teams[m.team], kit: m.team === 0 ? 'home' : 'away', number: 40 + ((i * 7) % 50), height: m.height, bulk: m.ph.bulk, skin: (i * 0.61) % 1, helmet: m.kind === 'player' && i % 3 === 0 }));
  }
  onEvent(e, sim) {
    const P = (id) => sim.players[id]?.p || sim.ball.p, hud = this.hud;
    this.extras.react(e, sim);
    if (e.type === 'hit') {
      this.director.hit(e.impulse, 14); this.fx.impact(e.x, e.y, e.z, e.impulse); this.world.stamp?.({ x: e.x, z: e.z, r: 0.5, kind: 'divot', strength: Math.min(1, e.impulse / 700) });
      if (this.settings.haptics !== false) this.input?.rumble?.(Math.min(1, e.impulse / 700), 120);
      if (e.impulse > 210 && this.screen === 'game') hud.pin('hit', 'Hit force', Math.round(e.force || e.impulse / 0.12 / 4.448).toLocaleString('en-US'), 'lb', 2400, { x: e.x, y: 1.9, z: e.z }, 1.5, sim.t);
    } else if (e.type === 'tackle') this.fx.scuff(P(e.on).x, P(e.on).z, 0, 0, 0.9);
    else if (e.type === 'footstep' && e.speed > 5) this.fx.scuff(e.x, e.z, 0, 0, 0.05);
    else if (e.type === 'throw' && !e.away && this.screen === 'game') hud.pin('throw', 'Throw', Math.round(toMph(e.speed)), 'mph', 65, { x: P(e.by).x, y: 2.3, z: P(e.by).z }, 0.9, sim.t);
    else if (e.type === 'catch' && this.screen === 'game') { const s = separation(sim, sim.players[e.by]); hud.pin('sep', 'Separation', s.sep.toFixed(1), 'yd', 6, { x: P(e.by).x, y: 2.3, z: P(e.by).z }, 1.1, sim.t); }
    if (this.screen === 'game' && !this.practice) { if (e.type === 'twoMinute') this.ui?.toast('Two-minute warning'); else if (e.type === 'quarterEnd' && e.quarter !== 2 && sim.game.phase !== 'final') this.ui?.toast(sim.game.quarter === 5 ? 'Overtime' : `End of the ${e.quarter === 1 ? 'first' : 'third'} quarter`); else if (e.type === 'post') this.ui?.toast('Off the post', 1.4); }
    this.audio?.event?.(e, { sim, camera: this.camera.position, homeBias: sim.play.offTeam === 0 ? 1 : -1 });
    const w = { touchdown: 'touchdown', sack: 'sack', intercept: 'turnover', recover: 'turnover', drop: 'groan', kickoff: 'kickoff', fieldgoal: 'score' }[e.type]; if (w) this.world.react?.(w, e);
  }

  // ---------------------------------------------------------------- the picture
  context() {
    const { session } = this, sim = session.sim, play = sim.play, c = sim.carrier(), b = sim.ball, W = session.out, at = (i) => (i >= 0 ? { x: W[i].p[0], y: W[i].p[1], z: W[i].p[2] } : null);
    return {
      dir: play.dir, losZ: play.losZ, ballX: play.ballX, aspect: this.width / this.height, t: play.t, ball: session.ballOut.p, qb: at(play.qb), focus: at(play.focus), carrier: c ? at(c.id) : null, carrierV: c ? c.v : null, runDir: c ? (c.team === play.offTeam ? play.dir : -play.dir) : play.dir,
      receivers: play.reads ? play.reads.map(at) : [], landing: b.state === 'air' && b.target ? { x: b.target.x, z: b.target.z, left: Math.max(0, b.flight - b.t), flight: b.flight } : null, kick: play.special ? kickOf(play.special) : null, user: at(this.userId), heroes: [at(c ? c.id : this.hero ?? play.qb)],
    };
  }
  chooseShot() {
    const sim = this.session.sim, g = sim.game, play = sim.play, d = this.director, c = sim.carrier(), b = sim.ball, st = this.settings, mine = sim.settings.user !== null && play.offTeam === sim.settings.user;
    const film = this.film || this.replay;
    if (film) { const cut = film.cut; film.cut = false; return d.go(film.cam, { cut: true, force: cut, side: film.side ?? 1 }); }
    if (this.screen === 'title') return d.go(...this.titleShot(g, c));
    d.s.zoom = 0.82 + 0.36 * (st.camHeight ?? 0.5);
    if (g.phase === 'final') return d.go('aerial', { cut: d.shot !== 'aerial' });
    if (g.phase === 'playcall') return d.go('huddle', { cut: true, side: g.playNo % 2 ? 1 : -1 });
    if (g.phase === 'coin' || g.phase === 'halftime') return d.go('aerial', { cut: true });
    if (play.special && this.kickShot(g, play.special, c, b, d, st)) return;
    const base = st.camera === 'broadcast' ? 'sideline' : st.camera === 'all22' ? 'all22' : st.camera === 'cable' ? 'cable' : mine || sim.settings.user === null ? 'pass' : 'defense', fixed = base === 'sideline' || base === 'all22' || base === 'cable';
    if (g.phase === 'presnap') return d.go(base, { cut: d.shot !== base });
    if (g.phase === 'live') {
      if (fixed) return d.go(base);
      if (c && c.ai.runner && c.team === sim.settings.user) return d.go('run');
      if (base === 'defense') return d.go('defense');
      if (b.state === 'air' && b.kind === 'pass') return d.go('air');
      if (c && c.ai.runner) return d.go('run');
      return d.go('pass');
    }
    if (g.phase === 'dead' && g.phaseT > 1.0) { if (d.shot !== 'hero') { this.hero = g.result?.by >= 0 ? g.result.by : play.qb; d.go('hero', { cut: true, seed: play.dir > 0 ? 0.6 : 3.6 }); } }
  }
  /** Kicks: behind the kicker, or behind the returner when he is ours. */
  kickShot(g, sp, c, b, d) {
    const sim = this.session.sim, user = sim.settings.user, recv = user !== null && user !== sim.play.offTeam, place = sp.kind === 'fieldgoal' || sp.kind === 'pat';
    if (g.phase === 'presnap') { const want = recv && !place ? 'field' : 'kick'; d.go(want, { cut: d.shot !== want }); return true; }
    if (g.phase !== 'live') return !(g.phaseT > 1 && g.result?.by >= 0 && !place);
    if (c && sp.away && user === sim.play.offTeam && c.team !== user) d.go('cover'); else if (c && c.ai.runner && sp.away) d.go('run', { cut: d.shot === 'kickAir' && c.team !== sim.play.offTeam }); else if (place && !sp.blocked) d.go('kick'); else if (recv) d.go('field'); else if (sp.away) d.go('kickAir'); return true;
  }
  /** Behind the menus the computer plays on, and the cameras go looking for good pictures. */
  titleShot(g, c) {
    const n = g.playNo % 4;
    if (g.phase === 'live') return [n === 0 ? 'sideline' : n === 1 ? 'pass' : n === 2 ? 'aerial' : c && c.ai.runner ? 'run' : 'pass', { cut: true }];
    if (g.phase === 'presnap') return [n === 2 ? 'aerial' : 'huddle', { cut: true }];
    return ['aerial', { cut: true }];
  }

  render(dt) {
    const { session, athletes, director } = this, sim = session.sim, alpha = Math.min(1, this.acc / TICK), film = this.film || this.replay, game = this.screen === 'game';
    const W = film ? film.update(dt) : session.view(alpha), b = film ? film.ball : session.ballOut;
    for (let i = 0; i < MEN; i++) { athletes.setPose(i, W[i]); athletes.setVisible(i, sim.players[i].onField); const o = this.spots[i]; o.x = W[i].p[0]; o.y = W[i].p[1]; o.z = W[i].p[2]; }
    this.extras.men.forEach((m, i) => { this.parts.motion.poseWorld(m, this.extraW[i]); athletes.setPose(MEN + i, this.extraW[i]); athletes.setVisible(MEN + i, true); });
    this.ball.group.visible = film ? true : sim.game.phase !== 'playcall'; this.ball.set(b.p, b.axis, b.roll);
    this.chooseShot(); const ctx = film ? film.context(this.width / this.height) : this.context(); director.update(dt, ctx);

    const s = film ? film.moment() : describe(sim), me = game && this.userId >= 0 && !film ? sim.players[this.userId] : null, mine = game && sim.settings.user === sim.play.offTeam;
    if (this.replay || (!film && !game && sim.game.phase !== 'live')) this.ground.group.visible = false;
    else {
      this.ground.group.visible = true;
      const L = film?.layers, pre = s && s.phase === 'presnap', art = mine && this.settings.art !== false && s.phase !== 'dead' ? Math.max(0, Math.min(1, 1.6 - (s.phase === 'live' ? s.t : 0))) : 0;
      this.paint.draw(s, this.where, { time: this.time, dt, user: me, ballAt: b.p, eyes: film ? L.eyes : game && mine, zones: film ? L.zones : game && !mine && pre && this.settings.art !== false, routes: film ? (L.routes ? 1 : 0) : art, openness: film && L.eyes ? s?.open : null });
    }
    this.fx.update(film ? 0 : dt); athletes.update(this.camera);
    const ex = this.excitement(sim), f = ctx.carrier || ctx.ball, home = sim.play.offTeam === 0 ? 1 : -1;
    this.world.update(dt, { camera: this.camera, focus: { x: f.x, z: f.z }, excitement: ex, homeBias: home, clock: sim.game.clock, score: sim.game.score });
    this.audio?.update(dt, { excitement: ex, homeBias: home, phase: sim.game.phase, down: sim.game.down, screen: this.screen, quiet: !!film || this.paused, camera: { x: this.camera.position.x, y: this.camera.position.y, z: this.camera.position.z, yaw: director.yaw } });
    const model = this.hud.update(session); model.screen = this.screen; this.ui?.update(model, dt);
    this.post.render(dt, { focusDist: director.focusDist, dof: director.dof });
  }
  excitement(sim) {
    const g = sim.game, c = sim.carrier(), gain = c && c.ai.runner ? Math.max(0, (c.p.z - sim.play.losZ) * sim.play.dir / YD) : 0;
    const want = Math.min(1, 0.22 + (g.down === 3 ? 0.18 : 0) + (g.yardsToGoal() < 20 ? 0.12 : 0) + gain * 0.014 + (g.result?.why === 'touchdown' ? 0.8 : 0) + (sim.ball.state === 'air' && sim.ball.kind === 'pass' ? 0.15 : 0));
    this.ex = (this.ex ?? 0.2) + (want - (this.ex ?? 0.2)) * 0.05; return this.ex;
  }
  boxScore() { return boxScore(this.session.sim.game); }
}
