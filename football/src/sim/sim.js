// The simulation: 22 men, one ball, one referee's clock. Fixed 60 Hz ticks, fully deterministic from the seed.
import { startRise, stepRise } from './rise.js';
import { Rng } from '../core/rng.js';
import { TICK, playToWorld, worldToPlay } from '../core/units.js';
import { makeEntity } from './player.js';
import { stepMove } from './move.js';
import { makeBall } from './ball.js';
import { stepContact } from './contact.js';
import { stepBall } from './play-ball.js';
import { applyUser } from './user.js';
import { stepCarry } from './moves.js';
import { runBrains } from '../football/ai/index.js';
import { Game } from '../football/game.js';
import { buildRoster, starters } from '../football/roster.js';
import { TEAM, DEFAULT_HOME, DEFAULT_AWAY } from '../football/teams.js';

export class Sim {
  /**
   * @param {{seed?:number, home?:string, away?:string, settings?:object, animate?:object|null}} o
   *   animate: optional { makeAnim, stepAnim } from src/anim/motion.js. Without it the game still runs; bodies
   *   that need a starting pose fall back to the rest pose.
   */
  constructor({ seed = 1, home = DEFAULT_HOME, away = DEFAULT_AWAY, settings = {}, animate = null, rosters = null, prep = null } = {}) {
    this.seed = seed;
    const root = new Rng(seed);
    // separate streams: a new random call in one system must not reshuffle the others
    this.rng = { ai: root.fork('ai'), phys: root.fork('phys'), game: root.fork('game'), roster: root.fork('roster') };
    this.settings = Object.assign({ quarterLen: 300, difficulty: 'pro', user: null, auto: true, fast: false }, settings);
    this.teams = [TEAM[home], TEAM[away]];
    this.rosters = rosters || [buildRoster(this.teams[0]), buildRoster(this.teams[1])]; // a season brings its own men
    this.prep = prep; // what the two teams practised this week (gameplan.js)
    this.players = [];
    for (let t = 0; t < 2; t++) {
      const eleven = starters(this.rosters[t], 'O');
      for (let i = 0; i < 11; i++) this.players.push(makeEntity(t * 11 + i, t, eleven[i]));
    }
    this.animate = animate;
    if (animate) for (const p of this.players) p.anim = animate.makeAnim(p);

    this.ball = makeBall();
    this.env = { traction: 1, ballGrip: 1, wind: { x: 0, z: 0 } };
    this.events = [];
    this.t = 0; this.tick = 0;
    this.userCmd = null;
    /** Everything about the current down. Filled by game.setPlay. */
    this.play = { off: null, def: null, t: 0, snapped: false, dir: 1, losZ: 0, ballX: 0, offTeam: 0, qb: -1, focus: -1, focusT: 0 };
    this.game = new Game(this);
    this.game.start();
  }

  setUser(cmd) { this.userCmd = cmd; }

  emit(type, data) {
    const e = Object.assign({ type, t: this.t }, data);
    this.events.push(e);
    this.game.onEvent(e);
    return e;
  }
  takeEvents() { const e = this.events; this.events = []; return e; }

  step(dt = TICK) {
    this.tick++; this.t += dt;
    const g = this.game;
    g.before(dt);
    for (const e of this.players) {
      e.stateT += dt;
      if (e.act) { e.act.t += dt; if (e.act.t >= e.act.dur) e.act = null; }
      if (e.state === 'getup') { if (!e.rise) startRise(this, e); if (stepRise(this, e, dt)) { e.state = 'up'; e.stateT = 0; } } else if (e.rise) e.rise = null;
    }
    runBrains(this, dt);
    if (this.userCmd) { applyUser(this, this.userCmd, dt); this.userCmd.actions = []; }
    for (const e of this.players) if (e.onField && !e.body && !e.engaged && !e.hold) stepMove(e, dt, this.env);
    const c = this.carrier(); if (c) { stepCarry(c, dt); c.ai.ballArm = c.carry.side; }
    stepContact(this, dt);
    stepBall(this, dt);
    if (this.animate) { this.animate.apart?.(this.players, dt); for (const e of this.players) if (e.onField) this.animate.stepAnim(e, dt); }
    g.after(dt);
  }

  /** Play space in METRES to world, for the current down. */
  toWorld(u, d, out = {}) { const p = this.play; return playToWorld(u, d, p.ballX, p.losZ, p.dir, out); }
  toPlay(x, z, out = {}) { const p = this.play; return worldToPlay(x, z, p.ballX, p.losZ, p.dir, out); }

  offense() { const o = this.play.offTeam * 11; return this.players.slice(o, o + 11); }
  defense() { const o = (1 - this.play.offTeam) * 11; return this.players.slice(o, o + 11); }
  slot(name) { for (const p of this.players) if (p.slot === name && p.onField) return p; return null; }
  carrier() { return this.ball.state === 'held' ? this.players[this.ball.holder] : null; }

  giveBall(e) {
    for (const p of this.players) p.hasBall = false;
    const b = this.ball;
    b.state = 'held'; b.holder = e.id; e.hasBall = true;
    b.v.x = b.v.y = b.v.z = 0; b.to = -1;
  }
}
