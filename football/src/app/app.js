// The application: boots everything, runs the loop, and connects the game, the picture, the sound and the interface.
// Each of those only knows its own contract (docs/ARCHITECTURE.md); this file is where they meet.
import { createTalk } from '../audio/voice.js';
import * as THREE from 'three';
import { Session } from './session.js';
import { Hud, separation } from './hud.js';
import { Extras } from './extras.js';
import { Show } from './show.js';
import { FieldPaint, describe, ringed } from './paint.js';
import { Film, Replay } from './film.js';
import { GroundGraphics, TurfWords } from '../render/ground.js';
import { Director } from '../render/director.js';
import { Effects } from '../render/fx.js';
import { createBall } from '../render/ball.js';
import { makeWorldPose } from '../anim/skeleton.js';
import { userPlayer } from '../sim/user.js';
import { TICK, FIELD, YD, toMph } from '../core/units.js';
import { breath } from '../core/breath.js';
import { TEAM, TEAMS } from '../football/teams.js';
import { rosterOf } from '../football/roster.js';
import { loadSettings, saveSettings } from '../config.js';
import { playCard, callCard } from './cards.js';
import { boxScore } from '../football/stats.js';
import { Career } from './career.js';
import { Challenges } from './challenges.js';
import { Progress } from './progress.js';
import { Kept } from './kept.js';
import { Cloud } from './cloud.js';
import { Stage } from './stage.js';
import { pickKits } from '../football/uniforms.js';
import { School } from './school.js';
import { Pace, settle, recallTier } from './pace.js';
import { build, early, later, names, keepShaders } from './warm.js';
import { Impact } from './impact.js';

const MEN = 22;
const DEMO_SEEDS = [11, 23, 42, 58, 77];
const QUICK = 120, HASTE = { real: 1, quick: 1.15, fast: 1.25 }, SLOW = { steer: 0.72, throw: 0.6 }, DOWNS = { all: 'all', big: 'big', none: 'none' }; // a quarter of the quick game in seconds; how fast time runs; how much of their ball he plays
/** Lets the browser draw and answer a finger between two heavy steps. */

export class App {
  /** parts: every module the app needs, already loaded (see main.js), so tests can hand in stand-ins. */
  constructor(canvas, uiRoot, parts) {
    this.canvas = canvas; this.uiRoot = uiRoot; this.parts = parts;
    this.settings = loadSettings(); this.time = 0; this.describe = describe; this.acc = 0; this.paused = false; this.screen = 'title'; this.menu = 'title'; this.speed = 1; this.rate = 1; this.linger = 0; this.gave = 0; this.young = 0; this.manual = false; this.covered = false;       // covered: the start picture lies over the canvas (main.js)
    this.heard = { camera: { x: 0, y: 0, z: 0, yaw: 0 } }; this.userId = -1; this.replay = null; this.film = null; this.width = 1; this.height = 1; this.shelf = [];
    this.separation = separation; this.spots = Array.from({ length: MEN }, () => ({ x: 0, y: 0, z: 0 })); this.where = (i) => this.spots[i]; this.show = new Show(this); this.impact = new Impact(this); this.career = new Career(this); this.trials = new Challenges(this); this.progress = new Progress(this); this.kept = new Kept(this); this.cloud = new Cloud(this); this.stage = new Stage(this); this.kits = ['home', 'away']; this.school = new School(this); this.up = false; this.rising = new Promise((ok) => { this.rise = ok; }); this.taught = (g, where, time) => this.school.draw(g, where, time);
  }

  /** The menu comes first: it lies over the start picture (index.html) and works while everything behind it is still fetched and built. report(step) says how far it is. */
  async init(report = () => {}) {
    const { parts, settings } = this;
    this.teams = [TEAM[settings.home], TEAM[settings.away]]; this.bus = parts.bus; this.hud = new Hud(this);
    this.audio = parts.createAudio ? parts.createAudio() : null; this.talk = createTalk({ audio: this.audio, parent: this.uiRoot, seed: Date.now() % 1e9 }); this.volume();
    this.ui = parts.createUI ? parts.createUI(this.uiRoot, this.bus) : null;
    this.input = parts.createInput ? parts.createInput(this.canvas, this.uiRoot, this.bus) : null; if (this.input) this.input.field = { beyond: (x, y) => this.hud.beyond(x, y), toward: (x, y, out) => this.hud.toward(x, y, out), under: (x, y) => this.hud.under(x, y), man: (...at) => this.ui?.meant?.(...at) ?? null };
    this.wire();
    if (this.ui) { await this.ui.ready; this.ui.update(this.hud.idle(), 0); report('title'); await breath(); }
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: false, depth: false, powerPreference: 'high-performance', stencil: false, preserveDrawingBuffer: !!parts.keepBuffer });      // no depth: only the last pass paints on the canvas itself, 8 MB less on a phone
    this.renderer.debug.checkShaderErrors = /^(localhost|127\.|\[::1)/.test(location.host);           // four questions to the driver for every program, each of which waits for an answer: warm.js asks one, when all of them are done
    this.firstCorner(); this.pace = new Pace(this); this.watchChip();
    this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(42, 1, 0.12, 900); this.director = new Director(this.camera); this.director.shakeScale = settings.shake;
    this.quality = parts.createQuality({ renderer: this.renderer, tier: settings.tier, renderScale: settings.renderScale, targetFps: settings.fps, dynamic: settings.dynamicRes });
    if (!parts.quick) recallTier(this);
    this.hud.rate(); this.ui?.update(this.hud.idle(), 0);
    report('athletes'); await this.makeMen();
    report('stadium'); await breath(); this.makePicture(); await this.buildWorld();
    this.ball = createBall(); this.scene.add(this.ball.group);
    this.ground = new GroundGraphics(); this.scene.add(this.ground.group); this.paint = new FieldPaint(this.ground); this.words = new TurfWords(this.ground.group);
    this.fx = new Effects({ max: this.quality.tier === 'low' ? 300 : 900, amount: this.quality.config?.particles ?? 1 }); this.scene.add(this.fx.group);
    report('kickoff'); await breath(); this.demo();
    this.resize(); addEventListener('resize', () => this.resize());
    if (!parts.quick && this.post.inside) { report('light'); await settle(this, (app, log) => build(app, log, (share) => report('light', share))); }
    this.up = true; this.rise(); if (!parts.quick) later(this); this.audio?.load?.();
  }
  /** Whoever presses something before everything stands sees how far it is, and what he wanted begins by itself. Play says it on its own button, and
   *  he can still go somewhere else: then nothing begins (false). */
  async stands(here = false) {
    if (this.up) return true; const want = this.want = {}; if (here) this.bus.emit('wait'); else this.ui?.show('loading');
    await this.rising; return this.want === want;
  }

  /** What a triangle carries once comes from its first corner, as Metal and Direct3D do it by themselves. */
  firstCorner() { const e = this.renderer.getContext().getExtension('WEBGL_provoking_vertex'); e?.provokingVertexWEBGL(e.FIRST_VERTEX_CONVENTION_WEBGL); }
  async makeMen() { this.athletes?.dispose(); this.athletes = await this.parts.createAthletes(this.renderer, this.quality); this.scene.add(this.athletes.group); this.dressed = -1; this.stage.key = ''; }
  makePicture() { this.post?.dispose?.(); this.post = this.parts.createPost(this.renderer, this.scene, this.camera, this.quality); }

  /** The graphics chip can forget everything: a phone takes its memory away in the background, or a driver falls over. The game is not touched by that. It waits until
   *  the men, the stadium and the light stand again, and goes on where it was. When the browser gives nothing back within ten seconds, somebody has to press a button. */
  watchChip() {
    const note = Object.assign(document.createElement('div'), { className: 'chip', textContent: 'One moment, the picture is coming back' }); let clock = 0, busy = Promise.resolve();
    const tooLong = () => { if (document.hidden) clock = setTimeout(tooLong, 10000); else this.parts.sorry?.(new Error('WebGL')); };
    this.canvas.addEventListener('webglcontextlost', () => { clearTimeout(clock); if (!this.up) return; this.dark = true; document.body.append(note); clock = setTimeout(tooLong, 10000); });
    this.canvas.addEventListener('webglcontextrestored', () => {
      clearTimeout(clock); if (!this.up) return;
      busy = busy.then(async () => { this.firstCorner(); this.worldKey = ''; await this.makeMen(); if (this.session) this.dress(); this.makePicture(); this.resize(); await this.buildWorld(); await build(this); this.dark = false; this.last = 0; note.remove(); later(this); }).catch((e) => this.parts.sorry?.(e));
    });
  }

  /** One building at a time: a change of picture quality and the start of a game may ask for one in the same moment. */
  buildWorld() { return this.building = (this.building || Promise.resolve()).catch(() => {}).then(() => this.makeWorld()); }
  /** Another picture quality may have torn the stadium down again while somebody waited for something else: until it stands. */
  async standing() { while (!this.world && this.building) await this.building; return true; }
  async makeWorld() {
    const { settings, parts } = this, key = [this.teams[0].id, this.teams[1].id, this.quality.tier].join();   // another picture quality is another building: it comes with the next game
    if (this.world && this.worldKey === key) { this.world.setConditions({ time: settings.time, weather: settings.weather }); return; }
    let gone = null; if (this.world) { const old = this.world; this.world = null; gone = keepShaders(() => old.dispose()); }      // no picture and no game time until the new one stands: the last picture stays on the screen
    this.world = await parts.createWorld(this.renderer, this.scene, { home: this.teams[0], away: this.teams[1], time: settings.time, weather: settings.weather, quality: this.quality, athletes: this.athletes, kits: this.kits, atOnce: !!parts.quick, lit: () => { if (this.post.inside) early(this); } });
    this.progress.house(); this.worldKey = key; if (gone) { if (parts.quick) requestAnimationFrame(() => requestAnimationFrame(gone)); else { names(this); gone(); } }
  }

  /** Another level of detail: whatever is sized when it is built (stadium, shadows, turf) is built again. The last picture stays on the screen meanwhile. */
  async changeTier(name) {
    const q = this.quality, was = q.tier; if (this.loading) return; q.setTier(name); if (q.tier === was) return; this.loading = true;
    try { await this.buildWorld(); this.fx.amount = this.quality.config?.particles ?? 1; const env = this.session?.sim.env; if (env) Object.assign(env, this.world.conditions || {}); } finally { this.loading = false; this.last = 0; this.quality.pause?.(); }
  }

  // ---------------------------------------------------------------- starting and stopping games
  open(options) {
    const s = this.settings;
    this.session = new Session({ motion: this.parts.motion, home: this.teams[0].id, away: this.teams[1].id, ...options });
    Object.assign(this.session.sim.env, this.world?.conditions || {}); this.fx.weather = s.weather; this.athletes.setConditions?.({ weather: this.world?.weather || s.weather }, true); // (no stadium for a moment: another picture quality is being built, changeTier brings the rest)
    this.extras = new Extras(this.parts.motion, { officials: 7, bench: { low: 4, medium: 10, high: 20, ultra: 24 }[this.quality.tier] ?? 10 }, this.parts.SIDELINE_SPOTS || null);
    this.extraW = this.extras.men.map(makeWorldPose); this.dressed = -1; this.replay = null; this.film = null; this.acc = 0; this.replayedAt = -1; this.finished = false; this.show.open(); this.impact.open();
    this.hud.m.teams = this.teams;
  }
  /** The computer against itself behind the title screen. */
  demo() {
    this.screen = 'title'; this.paused = false; this.progress.leave(); this.kept.on = false;
    this.open({ seed: DEMO_SEEDS[(performance.now() | 0) % DEMO_SEEDS.length], settings: { user: null, auto: true, quarterLen: 300 } });
    this.sew(this.session.sim.rosters); this.director.go('aerial', { cut: true, force: true });
  }
  /** The names of both squads, all at once and beside the game. */
  sew(squads = this.teams.map(rosterOf)) { return this.athletes.expect?.(squads.flatMap((s) => s.men.map((m) => m.last))); }
  match(o) {
    const s = this.settings;
    Object.assign(s, { home: o.home ?? s.home, away: o.away ?? s.away, user: o.userTeam === undefined ? s.user : o.userTeam, time: o.time ?? s.time, weather: o.weather ?? s.weather, difficulty: o.difficulty ?? s.difficulty, quarterLen: o.minutes ? o.minutes * 60 : s.quarterLen }); this.talk.booth.sky = { time: s.time, weather: s.weather }; // (they say what kind of an evening it is)
    if (s.home === s.away) s.away = TEAMS.find((t) => t.id !== s.home).id;
    if (o.kits !== undefined) s.kits = o.kits;
    saveSettings(s); this.teams = [TEAM[s.home], TEAM[s.away]]; this.kits = o.kits || !o.home && s.kits ? pickKits(...this.teams, o.kits || s.kits) : this.progress.kits(...this.teams, s.user);
  }
  async startGame(o = {}) {
    if (this.starting) return false; const quick = this.quick = o.again ? !!this.quick : !!o.quick; if (!await this.stands(quick) || this.starting) return false;
    this.starting = true; const own = o.keep ? { ...this.settings } : null, s = {}; // (while one game is being built nobody can press for another: he would see the first for a moment, and then the second)
    try { this.match(o); Object.assign(s, this.settings); await Promise.all([this.buildWorld(), this.sew(o.sim?.rosters)]); await this.standing(); } finally { this.starting = false; if (own) saveSettings(Object.assign(this.settings, own)); } // a season game does not change what Kick off remembers
    this.open({ seed: (Date.now() % 1e9) | 0, settings: { user: s.user, auto: s.user === null, quarterLen: quick ? QUICK : s.quarterLen, difficulty: s.difficulty, quick, first: quick && !o.again && (this.ui?.done('snap') ?? 9) < 3, defense: DOWNS[s.defense] || (quick ? 'big' : 'all'), ...o.rules }, ...o.sim });
    if (o.situation) this.trials.begin(o.situation); else this.trials.leave(); this.progress.begin(); this.kept.begin(!o.situation && !o.keep && s.user !== null);
    this.enter('huddle'); if (o.situation) this.show.mission(o.situation); else if (!o.again && !quick) this.show.opening(s, o.note); return true;
  }
  /** Any play against any call, again and again, until the player has had enough. */
  async startPractice(o) {
    await this.stands(); await this.standing(); const keep = { ...this.settings }; this.match({ time: o.time, weather: o.weather }); Object.assign(this.settings, { time: keep.time, weather: keep.weather });
    if (this.world) this.world.setConditions({ time: o.time || 'day', weather: o.weather || 'clear' });
    const user = o.userTeam === undefined ? 0 : o.userTeam;
    this.open({ seed: (Date.now() % 1e9) | 0, settings: { user, auto: user === null, quarterLen: 900, difficulty: this.settings.difficulty, practice: { off: o.off, def: o.def, flip: !!o.flip, spot: 100 - (o.spot ?? 60), hash: (o.hash || 0) * FIELD.HASH_X } } });
    this.practice = true; this.trials.leave(); this.progress.leave(); this.kept.on = false; this.enter('pass');
  }
  /** A lesson: the same field and the same rules as practice, one situation, the school decides what comes next. */
  lesson(o, user) {
    this.world?.setConditions({ time: 'day', weather: 'clear' });
    this.open({ seed: (Date.now() % 1e9) | 0, settings: { user, auto: false, quarterLen: 900, difficulty: this.settings.difficulty, practice: o } });
    this.practice = true; this.trials.leave(); this.progress.leave(); this.kept.on = false; this.enter('pass');
  }
  enter(shot) { this.screen = 'game'; this.paused = false; this.young = 90; this.ui?.show('game'); this.director.go(shot, { cut: true, force: true }); }

  wire() {
    const b = this.bus, on = (n, f) => b.on(n, f), G = () => this.session.sim.game;
    on('season', (o) => { this.practice = false; this.career.act(o); }); on('startGame', (o) => { this.practice = false; this.startGame(o); }); on('startPractice', (o) => this.startPractice(o)); on('coming', ({ home, away, userTeam: user, time, weather }) => saveSettings({ ...this.settings, home, away, user, time, weather, kits: null }));  // the next pairing: whoever comes back tomorrow finds that stadium already built
    on('moment', ({ id }) => { this.practice = false; this.trials.start(id); }); on('goOn', () => { this.practice = false; this.kept.resume(); });
    on('school', async (o) => { await this.stands(); const s = this.school; if (o.act === 'lesson') s.start(o.id); else if (o.act === 'more') s.start(s.nextLesson().id); else if (o.act === 'answer') s.reply(o.a); else if (o.act === 'tap') s.tap(o.x, o.y); else if (o.act === 'next') s.next(); else if (o.act === 'again') s.again(); else if (o.act === 'watch') s.watch(); else if (o.act === 'leave') b.emit('quit'); });
    on('pause', () => { if (this.screen === 'game' && !this.film) { this.paused = true; this.ui?.show('pause'); } });
    on('resume', () => { if (this.paused && this.session?.sim.game.phase === 'live') this.linger = 0.9; this.paused = false; this.ui?.show('game'); }); // back in the middle of a play: it comes up to speed while his hands find the keys
    on('pad', (p) => { if (!p.on && p.mine && this.session?.sim.game.phase !== 'final') b.emit('pause'); }); // the battery is flat or the plug came out: nobody runs on without him
    on('quit', ({ to } = {}) => { const taught = this.school.stop(); if (!taught) this.keepFilms(); this.practice = false; this.film = null; if (this.world) this.world.setConditions({ time: this.settings.time, weather: this.settings.weather }); const back = this.career.on; this.career.leave(); this.trials.leave(); this.home = to || (taught ? 'school' : back ? 'season' : 'title'); this.demo(); this.ui?.show(this.home); });
    on('teach', ({ id }) => { this.teach = id; });
    on('callPlay', ({ id, flip }) => { const g = G(), side = g.possession === this.session.sim.settings.user ? 'O' : 'D'; g.callPlay(side, id, flip); });
    on('next', () => { if (!this.show.skip()) G().skip?.(); }); on('replay', () => this.show.replay(true));
    on('goForTwo', () => { G().wants2 = true; b.emit('next', {}); }); on('giveBack', () => { G().giveBack(); if (++this.gave >= 2 && this.settings.defense !== 'none') { this.setSetting('defense', 'none'); this.session.sim.settings.defense = 'none'; this.ui?.toast('Their ball is told from now on. Settings bring it back.', 3); } }); on('snap', () => G().snap()); on('timeout', () => { if (G().timeout(this.session.sim.settings.user)) this.ui?.toast('Timeout'); });
    on('choose', ({ id }) => G().choose(id));
    on('audible', ({ id }) => G().audible(id)); on('hotRoute', ({ id, route }) => G().hotRoute(id, route));
    on('flipPlay', () => G().flipCall?.());
    on('adjust', (o) => this.adjust(o));
    on('film', ({ on: show, id }) => (show ? this.openFilm(id) : this.closeFilm()));
    on('filmSeek', ({ t }) => this.film?.seek(t)); on('filmPlay', ({ playing, speed }) => this.film?.play(playing, speed));
    on('filmCam', ({ id }) => { if (this.film) { this.film.cam = id; this.film.cut = true; this.director.free = null; } });
    on('filmFocus', ({ id }) => { if (this.film) this.film.focusId = id; }); on('filmLayer', ({ key, on: v }) => { if (this.film) this.film.layers[key] = v; });
    on('setting', ({ key, value }) => this.setSetting(key, value));
    on('screen', ({ name }) => { this.menu = name; if (name !== 'loading') this.want = null; if (this.up || name !== 'loading') this.stage.open((this.screen === 'title' || this.finished && this.screen === 'game') && !['game', 'loading', 'pause'].includes(name) ? name : null); }); on('stage', (o) => this.stage.pick(o)); on('sound', ({ name, rate }) => this.audio?.ui?.(name, rate));
    on('device', ({ kind, brand }) => { this.brand = kind === 'pad' ? brand : ''; this.pace.device = `${kind} ${brand || ''}`.trim(); if (kind === 'pad') wake(); });       // somebody who only ever touches the controller hears the game too, where the browser lets him
    const wake = () => { this.audio?.unlock(); this.talk.wake(); }; for (const e of ['pointerdown', 'keydown']) addEventListener(e, (v) => { if ((this.replay || this.show.scene) && this.screen === 'game' && !this.paused && !v.target?.closest?.('button')) { v.stopPropagation(); v.preventDefault(); if (!v.repeat) b.emit(v.code === 'Digit4' && this.hud.m.two ? 'goForTwo' : 'next', {}); } }, { capture: true }); for (const e of ['pointerdown', 'keydown', 'touchend']) addEventListener(e, wake, { passive: true });
    for (const e of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(e, () => { if (!document.fullscreenElement && !document.webkitFullscreenElement && this.screen === 'game' && !this.paused && !this.film && this.session.sim.game.phase !== 'final') b.emit('pause'); });       // Escape in the full screen belongs to the browser (src/ui/wide.js): he meant "wait"
    addEventListener('visibilitychange', () => { if (document.hidden) { this.audio?.suspend(); this.talk.quiet(); if (this.screen === 'game' && !this.film && this.session.sim.game.phase !== 'final') b.emit('pause'); } else { this.audio?.resume(); this.last = 0; } });
  }
  setSetting(key, value) {
    const s = this.settings; s[key] = value; saveSettings(s);
    const done = key === 'tier' ? this.changeTier(value) : null; if (['renderScale', 'fps', 'dynamicRes'].includes(key)) this.quality.set({ renderScale: s.renderScale, targetFps: s.fps, dynamic: s.dynamicRes });
    if (key === 'shake') this.director.shakeScale = value;
    this.volume(); this.resize(); return done;
  }
  volume() { const s = this.settings; this.audio?.setVolumes?.({ master: s.master, crowd: s.crowd, hits: s.hits, field: s.field, voices: s.voices, music: s.music, booth: s.booth }); this.talk?.set(s.commentary, s.booth * s.master); }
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
    if (this.finished && this.screen === 'game') this.ui?.show(this.filmFrom === 'films' ? 'films' : this.trials.result ? 'verdict' : 'post');
    else if (this.filmFrom === 'films') { this.screen = 'title'; this.ui?.show('films', { films: this.shelf }); this.director.go('aerial', { cut: true, force: true }); }
    else { this.dressed = -1; this.director.s.fresh = true; }
  }
  resize() {
    const b = this.canvas.getBoundingClientRect(), w = b.width || innerWidth, h = b.height || innerHeight; this.width = Math.round(w); this.height = Math.round(h);
    this.post.setSize(w, h);      // with the fraction: at 150 % the page is no whole number high, and one line too many makes the picture soft in its middle
  }

  // ---------------------------------------------------------------- the loop
  start() { this.cloud.open(); const f = (now) => { this.raf = requestAnimationFrame(f); if (!this.manual && this.pace.beat.due(now, this.quality.targetFps)) this.frame(now); }; this.raf = requestAnimationFrame(f); }
  frame(now) {
    if (this.loading || this.dark || !this.world) { this.last = 0; return; } const ms = this.last ? now - this.last : 0, dt = ms ? Math.min(0.25, ms / 1000) : 1 / 60; this.last = now;    // the clock of the game is the clock on the wall, down to four pictures a second
    const a = performance.now(); this.update(dt); const b = performance.now(); this.render(dt); this.pace.frame(ms, b - a, performance.now() - b);
  }

  update(dt) {
    if (!this.world) return; this.time += dt; if (this.stage.on) return; const { session } = this, sim = session.sim, busy = this.ui?.menuOpen || this.film;
    const cmd = this.input && this.screen === 'game' ? this.input.poll(busy ? 'menu' : this.hud.m.hands || this.hud.m.mode) : null;
    if (cmd && !busy && !this.paused) { if ((this.replay || this.show.scene) && cmd.actions?.length) this.bus.emit('next', {}); cmd.camYaw = this.director.yaw; cmd.assist = this.settings.throwAssist; sim.setUser(cmd); }
    this.show.update(dt); const still = this.screen === 'game' && this.school.on && !this.paused && this.school.update(dt);
    if (!still && !this.paused && !this.film && !this.replay && !(this.show.scene && !['playcall', 'coin', 'final'].includes(sim.game.phase))) {
      this.acc += dt * this.speed * this.haste(dt) * this.impact.step(dt) * (this.linger > 0 ? 0.35 : 1); this.linger -= dt; let n = 0;
      const most = this.young > 0 ? 3 : 16; if (this.young > 0) this.young--;                        // the first pictures of a game are the slowest: nobody runs after the lost time there
      while (this.acc >= TICK && n++ < most) { this.acc -= TICK; this.tick(); }
      if (this.acc > TICK) this.acc = 0;
    }
    const u = sim.settings.user !== null && this.screen === 'game' ? userPlayer(sim) : null; this.userId = u ? u.id : -1;
    if (sim.game.phase === 'final' && !this.finished) { this.finished = true; this.keepFilms(); }
    if (this.screen === 'title' && sim.game.phase === 'final') this.demo();
  }

  /** A quick game runs a little faster than life, until he stands in the pocket and has to find somebody: reading takes as long as it takes.
   *  Somebody who looks for the stick or for his man for the first time gets more of it (src/ui/spot.js). */
  haste(dt) {
    const S = this.session.sim.settings, on = this.screen === 'game' && !S.practice && S.user !== null; S.hits = this.settings.contact; const want = on ? HASTE[this.settings.pace] || (S.quick ? HASTE.quick : 1) : 1, to = SLOW[this.teach] || (this.hud.m.mode === 'pass' ? 1 + (want - 1) * 0.3 : want);
    return this.rate = on ? this.rate + (to - this.rate) * Math.min(1, dt * 6) : 1;
  }

  tick() {
    const s = this.session, ev = s.tick(), sim = s.sim;
    if (s.dressed !== this.dressed) this.dress();
    this.extras.step(TICK, sim); if (this.extras.cloth.moved) { this.extras.cloth.moved = false; this.world.flag?.(this.extras.cloth); }
    if (s.cut) { s.cut = false; this.extras.place(sim.play); this.world.setChains?.({ los: sim.play.losZ, first: sim.game.first, dir: sim.play.dir }); }
    for (const e of ev) this.onEvent(e, sim);
    for (const e of ev) this.progress.event(e); this.progress.tick(); this.kept.tick(); if (this.career.on) this.career.tick(); if (this.trials.on) this.trials.tick();
    if (this.screen === 'game' && !this.practice) this.talk.tick(sim, ev);
  }
  dress() {
    const sim = this.session.sim, kits = sim.settings.practice ? ['practice0', 'practice1'] : this.kits; this.dressed = this.session.dressed; this.world?.dress?.(kits); this.adj = null; if (this.hud) this.hud.m.adjust = null;
    const his = sim.settings.user, finish = his === null ? '' : this.progress.paint;
    for (const e of sim.players) this.athletes.setLook(e.id, { kind: 'player', team: sim.teams[e.team], kit: kits[e.team], number: e.num, name: e.last, pos: e.pos, height: e.height, bulk: e.ph.bulk, finish: e.team === his ? finish : '', ...e.appearance });
    this.extras.men.forEach((m, i) => this.athletes.setLook(MEN + i, m.kind === 'official' ? { kind: 'official', height: m.height, bulk: 0.25, skin: (i * 0.37) % 1 } : { kind: m.kind, team: sim.teams[m.team], kit: kits[m.team], number: 40 + ((i * 7) % 50), pos: 'WR', height: m.height, bulk: m.ph.bulk, skin: (i * 0.61) % 1, helmet: m.kind === 'player' && i % 3 === 0, strap: 'open' }));
  }
  onEvent(e, sim) {
    const P = (id) => sim.players[id]?.p || sim.ball.p, hud = this.hud; this.impact.event(e, sim);
    this.extras.react(e, sim); if (this.screen === 'game' && sim.settings.user !== null) this.input?.feel(e, sim, this.userId);
    if ((e.type === 'timing' || e.type === 'impact' || e.type === 'beat' && e.runner) && (e.by === this.userId || e.type === 'impact' && e.on === this.userId) && this.screen === 'game') { hud.graded(e, sim.t); if (e.sweet) this.linger = 0.12; } // the perfect move: for a tenth of a second he has all the time in the world
    if (e.type === 'hit') {
      this.director.hit(e.impulse, 14); this.fx.impact(e.x, e.y, e.z, e.impulse); this.world.stamp?.({ x: e.x, z: e.z, r: 0.5, kind: 'divot', strength: Math.min(1, e.impulse / 700) });
    } else if (e.type === 'catch' && this.screen === 'game') { this.director.push(0.9); const s = separation(sim, sim.players[e.by]); hud.pin('sep', 'Separation', s.sep.toFixed(1), 'yd', 6, { x: P(e.by).x, y: 2.3, z: P(e.by).z }, 1.1, sim.t); }
    if (this.screen === 'game' && !this.practice) { if (e.type === 'twoMinute') this.ui?.toast('Two-minute warning'); else if (e.type === 'quarterEnd' && sim.game.quarter === 5 && sim.game.phase !== 'final') this.ui?.toast('Overtime'); else if (e.type === 'post') this.ui?.toast('Off the post', 1.4); else if (e.type === 'timeout' && e.team !== sim.settings.user) this.ui?.toast(`Timeout, ${sim.teams[e.team].city}${e.ice ? '. They want you to think about it' : ''}`); else if (e.type === 'fakePunt') this.ui?.toast('He never punted it', 1.8); }
    if (e.type === 'snap' && this.screen === 'game' && sim.play.offTeam !== sim.settings.user) this.gave = 0; // he plays it after all
    this.audio?.event?.(e, { sim, camera: this.camera.position, homeBias: sim.play.offTeam === 0 ? 1 : -1 });
    const w = { touchdown: 'touchdown', sack: 'sack', intercept: 'turnover', recover: 'turnover', drop: 'groan', kickoff: 'kickoff', fieldgoal: 'score' }[e.type]; if (w) this.world.react?.(w, e);
  }

  // ---------------------------------------------------------------- the picture
  render(dt) {
    if (!this.world) return; if (this.stage.on && !this.quality.hold) { this.stage.render(dt); return; }   // hold: the chip is being timed, with the view of a game
    const { session, athletes, director } = this, sim = session.sim, alpha = Math.min(1, this.acc / TICK), film = this.film || this.replay, game = this.screen === 'game';
    const W = film ? film.update(this.paused ? 0 : dt) : session.view(alpha), b = film ? film.ball : session.ballOut;
    const goes = this.fx.time(film, this.paused ? 0 : dt * this.impact.rate); // grass and dust fly in the time of the picture, slowly in a slow replay
    athletes.live = !film; for (let i = 0; i < MEN; i++) { athletes.setPose(i, W[i]); athletes.setVisible(i, sim.players[i].onField && !film?.look?.hide?.includes(i)); if (sim.players[i].onField) this.fx.step(i, W[i], goes); const o = this.spots[i]; o.x = W[i].p[0]; o.y = W[i].p[1]; o.z = W[i].p[2]; }
    this.extras.men.forEach((m, i) => { this.parts.motion.poseWorld(m, this.extraW[i]); athletes.setPose(MEN + i, this.extraW[i]); athletes.setVisible(MEN + i, !film || m.kind !== 'official'); });
    this.ball.group.visible = film ? true : sim.game.phase !== 'playcall' || sim.game.lined; { const c = this.camera, d = c.position; this.ball.set(b.p, b.axis, b.roll, this.fx.flight(film ? null : sim.ball, b.p, 2 * Math.tan(c.fov * Math.PI / 360) * Math.hypot(b.p.x - d.x, b.p.y - d.y, b.p.z - d.z))); }
    this.show.shot(); const ctx = film ? film.context(this.width / this.height) : this.show.context(); director.update(dt, ctx); if (!film) this.impact.lens(this.camera, dt);

    const s = film ? film.moment() : describe(sim), me = game && this.userId >= 0 && !film && sim.game.phase !== 'paper' ? sim.players[ringed(sim, this.userId)] : null, mine = game && sim.settings.user === sim.play.offTeam;
    this.show.painted(sim.game, sim.play, this.words);
    if (this.replay) { this.ground.group.visible = true; this.show.graphics(this.time); } else if ((!film && !game && sim.game.phase !== 'live')) this.ground.group.visible = false;
    else {
      this.ground.group.visible = true;
      const L = film?.layers, pre = s && s.phase === 'presnap', art = mine && !(this.school.on && this.school.holdsCamera()) && this.settings.art !== false && s.phase !== 'dead' ? Math.max(0, Math.min(1, 1.6 - (s.phase === 'live' ? s.t : 0))) : 0;
      this.paint.draw(s, this.where, { time: this.time, dt, user: me, ballAt: b.p, eyes: film ? L.eyes : game && mine, zones: film ? L.zones : game && !mine && pre && this.settings.art !== false, routes: film ? (L.routes ? 1 : 0) : art, openness: film && L.eyes ? s?.open : null, extra: this.school.on ? this.taught : null, lanes: film ? null : this.hud.lanes, lens: { at: this.camera.position, half: Math.tan(this.camera.fov * Math.PI / 360) } });
    }
    this.fx.update(film ? goes : dt * Math.max(0.3, this.impact.rate)); athletes.veil = director.veil; athletes.update(this.camera);          // nobody stands in the lens
    const ex = this.excitement(sim), f = ctx.carrier || ctx.ball, home = sim.play.offTeam === 0 ? 1 : -1;
    this.world.update(dt, { camera: this.camera, focus: { x: f.x, z: f.z }, excitement: ex, homeBias: home, clock: sim.game.clock, score: sim.game.score, game: sim.game, film: !!film });
    this.after(dt, director.yaw, ex, home);
    { const q = this.quality, phase = sim.game.phase; q.idle = game && (this.paused || !!this.ui?.menuOpen || phase === 'playcall'); q.calm = !game || q.idle || phase === 'halftime' || phase === 'final' || director.cuts !== this.cuts; this.cuts = director.cuts; }          // when a change of sharpness goes unseen: a menu, the call sheet, a new camera
    this.post.render(dt, { focusDist: director.focusDist, dof: director.dof, shot: director.cuts });
  }
  /** Sound, voices and interface, the same for a game and for the men behind the menus. */
  after(dt, yaw, ex = 0.2, home = 1) {
    const { session } = this, sim = session.sim, A = this.heard, cam = this.camera.position; A.sim = sim; A.excitement = ex; A.homeBias = home; A.phase = sim.game.phase; A.down = sim.game.down; A.screen = this.screen; A.quiet = !!this.film || this.paused; A.paused = this.paused; A.film = this.film || this.replay || null; A.camera.x = cam.x; A.camera.y = cam.y; A.camera.z = cam.z; A.camera.yaw = yaw; this.audio?.update(dt, A);
    this.talk.update(dt, { still: this.paused || !!this.film || this.screen !== 'game' || !!this.practice, menu: this.settings.commentary === 'voice' && !this.film && (this.screen === 'title' || this.paused) });
    const model = this.hud.update(session); model.screen = this.screen; model.career = this.career; model.trials = this.trials; model.progress = this.progress; model.kept = this.kept.waits; model.loose = this.practice || !!this.school.on; model.mission = this.show.scene?.name === 'mission' && !this.show.scene.leaving; model.home = this.home; model.scene = !!this.show.scene; model.hits = this.impact.model(this.hud); if (model.scene) model.choice = null; this.ui?.update(model, dt);
  }
  excitement(sim) {
    const g = sim.game, c = sim.carrier(), gain = c && c.ai.runner ? Math.max(0, (c.p.z - sim.play.losZ) * sim.play.dir / YD) : 0;
    const want = Math.min(1, 0.22 + (g.down === 3 ? 0.18 : 0) + (g.yardsToGoal() < 20 ? 0.12 : 0) + gain * 0.014 + (g.result?.why === 'touchdown' ? 0.8 : 0) + (sim.ball.state === 'air' && sim.ball.kind === 'pass' ? 0.15 : 0));
    this.ex = (this.ex ?? 0.2) + (want - (this.ex ?? 0.2)) * 0.05; return this.ex;
  }
  boxScore() { return boxScore(this.session.sim.game); }
}
