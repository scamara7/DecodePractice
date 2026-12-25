// The game: downs, clock, score, and the flow from play call to whistle.
import { YD, FIELD, yardLabel } from '../core/units.js';
import { clamp, hypot2 } from '../core/math.js';
import { OFFENSE, OFF, DEFENSE, DEF, alignOffense, alignDefense, routePoints, ROUTES } from './playbook/index.js';
import { dressEntity, resetForPlay } from '../sim/player.js';
import { lineup } from './roster.js';
import { newBox, creditPlay, noteEvent, addScore } from './stats.js';
import { blockRun } from './playbook/blocking.js';

const _q = {};
/** What a man in the backfield runs when he is given a receiver's route. */
const BACK_ROUTE = { go: 'wheel', post: 'wheel', corner: 'wheel', dig: 'angle', slant: 'angle', drag: 'angle', out: 'flat', flat: 'flat', curl: 'check' };

export class Game {
  constructor(sim) {
    this.sim = sim;
    this.phase = 'coin'; this.phaseT = 0;
    this.quarter = 1; this.clock = sim.settings.quarterLen; this.playClock = 40; this.clockRunning = false;
    this.score = [0, 0]; this.timeouts = [3, 3];
    this.possession = 0; this.down = 1; this.toGo = 10; this.los = 0; this.first = 0; this.ballX = 0;
    this.attack = 1;                       // which way team 0 goes this quarter
    this.receiving2 = 1;
    this.result = null; this.playNo = 0; this.log = [];
    this.box = newBox();
    this.call = { off: null, def: null, flip: false };
  }
  get dir() { return this.possession === 0 ? this.attack : -this.attack; }
  get offTeam() { return this.possession; }
  get goalZ() { return this.dir * FIELD.GOAL_Z; }
  yardsToGoal() { return Math.abs(this.goalZ - this.los) / YD; }

  start() {
    if (this.sim.settings.practice) return this.drill();
    this.possession = this.sim.rng.game.int(0, 1); this.receiving2 = 1 - this.possession;
    this.newDrive(30);
  }
  setPhase(p) { this.phase = p; this.phaseT = 0; }

  /** Practice: the same situation again and again. o = { off, def, flip, spot (yards from the own goal line), hash (metres), down, toGo, user } */
  drill() {
    const o = this.sim.settings.practice;
    this.possession = 0; this.attack = 1; this.quarter = 1; this.clock = this.sim.settings.quarterLen; this.clockRunning = false;
    this.los = -FIELD.GOAL_Z + (o.spot ?? 35) * YD; this.ballX = o.hash ?? 0; this.down = o.down ?? 1; this.setSticks();
    if (o.toGo && o.toGo !== 10) this.first = Math.min(FIELD.GOAL_Z, this.los + o.toGo * YD);
    if (!this.drive) { this.drive = { team: 0, start: o.spot ?? 35, plays: 0, yards: 0, t: 0, q: 1 }; this.box.drives.push(this.drive); }
    this.playCall(); this.callPlay('O', o.off, o.flip); this.callPlay('D', o.def); this.setPlay();
  }

  /** Start a drive at the offense's own yard line `own` (0 to 100 from its goal). */
  newDrive(own) {
    this.los = -this.dir * FIELD.GOAL_Z + this.dir * own * YD; this.ballX = 0; this.down = 1; this.setSticks();
    this.drive = { team: this.possession, start: own, plays: 0, yards: 0, t: 0, q: this.quarter };
    this.box.drives.push(this.drive);
    this.playCall();
  }
  setSticks() { this.first = this.los + this.dir * 10 * YD; if ((this.goalZ - this.first) * this.dir <= 0) this.first = this.goalZ; }
  playCall() { this.call.off = this.call.def = null; this.call.flip = false; this.setPhase('playcall'); }

  callPlay(side, id, flip) { if (side === 'O' && (id === 'punt' || id === 'fg')) { if (this.phase === 'playcall') this.kickCalled = id; return; } if (side === 'O') { this.call.off = OFF[id]; if (flip !== undefined) this.call.flip = flip; } else this.call.def = DEF[id]; }

  autoCall(side) {
    const r = this.sim.rng.game, long = this.toGoYards();
    if (side === 'O') {
      const run = this.down === 1 ? 0.48 : this.down === 2 ? (long > 7 ? 0.32 : 0.5) : long <= 2 ? 0.55 : long < 5 ? 0.18 : 0.07;
      const kind = r.chance(run) ? 'run' : 'pass', list = OFFENSE.filter((p) => p.kind === kind);
      this.call.off = r.pick(list); this.call.flip = r.chance(0.5);
    } else this.call.def = r.weighted(DEFENSE, DEFENSE.map((d) => ({ c1: 1.1, c3sky: 1.5, c3buzz: 1, c2: 0.9, c4: 1.2, c2man: 0.5, blitz1: 0.8 })[d.id] ?? 1));
  }
  /** The kicks on offer on fourth down, best first. */
  kicks() {
    const togoal = this.yardsToGoal(), dist = Math.round(togoal + 17.5), need = this.toGoYards(), out = [];
    const make = kickChance(dist);
    if (dist <= 63) out.push({ id: 'fg', name: 'Field goal', note: `${dist} yards`, best: dist <= 56 && need > 1.2, why: `${dist} yards. Good about ${Math.round(make * 100)} times in a hundred.` });
    if (togoal > 32) out.push({ id: 'punt', name: 'Punt', note: 'Change the field', best: dist > 56 && need > 1.2, why: 'Give up the ball and forty yards of grass with it.' });
    return out;
  }
  /** Same formation, new play: nobody has to move, everybody has a new job. */
  audibles(side = 'O') {
    if (this.phase !== 'presnap') return []; const f = this.call.off?.formation; if (side === 'D') return DEFENSE.filter((d) => d !== this.call.def).slice(0, 4);
    return f ? OFFENSE.filter((p) => p.formation === f && p !== this.call.off).slice(0, 4) : [];
  }
  audible(id) {
    if (this.phase !== 'presnap') return false;
    if (DEF[id]) { this.call.def = DEF[id]; this.sim.play.def = DEF[id]; this.shift(); this.sim.emit('audible', { def: id }); return true; }
    if (!this.audibles().some((p) => p.id === id)) return false;
    this.call.off = OFF[id]; this.assignOffense(); this.sim.emit('audible', { off: id }); return true;
  }
  /** The same play to the other side. */
  flipCall() { if (this.phase !== 'presnap') return false; this.call.flip = !this.call.flip; this.sim.play.flip = this.call.flip; this.shift(); this.sim.emit('audible', { flip: this.call.flip }); return true; }

  /** Pre-snap menus. kind: 'protection' or 'coverage'. */
  adjustments(kind) {
    const on = kind === 'coverage' ? this.cov : this.prot, list = kind === 'coverage' ? COVERAGE : PROTECTION;
    return { title: kind === 'coverage' ? 'How the backs play it' : 'Protection', options: list.map(([id, label, detail]) => ({ id, label, detail, on: id === on })) };
  }
  adjust(kind, id) {
    if (this.phase !== 'presnap') return false;
    if (kind === 'coverage') { this.cov = id; this.sim.play.cov = id; this.shift(); } else { this.prot = id; this.assignOffense(); }
    this.sim.emit('adjust', { kind, id }); return true;
  }
  /** Everybody jogs to where the new call wants him. */
  shift() {
    const sim = this.sim, { off, def, flip } = this.call, dir = this.dir, L = right0(this.ballX, dir, -1), R = right0(this.ballX, dir, 1);
    const A = alignOffense(off, { flip, roomL: Math.min(26, L), roomR: Math.min(26, R) }), B = alignDefense(def, A, { roomL: L, roomR: R }); this.align = A; this.leverage(B, A);
    for (const e of sim.players) {
      const s = (e.side === 'O' ? A : B)[e.slot]; if (!s) continue; const w = sim.toWorld(s.u * YD, s.d * YD, _q), f = e.side === 'O' ? dir : -dir;
      e.ai.home = { x: w.x, z: w.z, yaw: f > 0 ? 0 : Math.PI, stance: s.stance }; if (e.side === 'D') e.assign = s.assign;
    }
    this.assignOffense();
  }
  /** Press or give ground: moves the corners and the nickel before the snap. */
  leverage(B, A) {
    if (this.cov !== 'press' && this.cov !== 'off') return;
    for (const s of ['CB1', 'CB2', 'NB']) { const b = B[s]; if (!b || b.assign.do === 'rush') continue; b.d = this.cov === 'press' ? 1.5 : s === 'NB' ? 6.5 : 8; }
  }
  hotRoute(id, route) {
    const e = this.sim.players[id]; if (this.phase !== 'presnap' || !e || e.team !== this.possession || !(e.ai.legs || e.ai.pickup)) return false;
    const back = e.slot === 'RB', name = back ? BACK_ROUTE[route] || route : route === 'flat' ? 'arrow' : route;
    if (route === 'block') { e.ai.legs = null; e.ai.pickup = true; e.ai.routeName = ''; const p = this.sim.play; p.reads = p.reads.filter((i) => i !== id); if (p.focus === id) p.focus = p.reads[0] ?? -1; }
    else if (!ROUTES[name]) return false;
    else { e.ai.pickup = false; this.giveRoute(e, name); if (!this.sim.play.reads.includes(id)) this.sim.play.reads.push(id); }
    this.sim.emit('hotRoute', { by: id, route: name }); return true;
  }
  timeout(team) {
    if (team === null || !this.timeouts[team] || !this.clockRunning || this.phase === 'live' || this.phase === 'final') return false;
    this.timeouts[team]--; this.clockRunning = false; this.sim.emit('timeout', { team }); return true;
  }
  /** Skip the dead time after a play. */
  skip() { if (this.phase === 'dead' && this.phaseT > 0.3) this.next(); }
  toGoYards() { return Math.max(0, (this.first - this.los) * this.dir / YD); }

  /** Put both elevens on the field for the called plays. */
  setPlay() {
    const sim = this.sim, { off, def, flip } = this.call, o = this.possession, dir = this.dir;
    const A = alignOffense(off, { flip, roomL: Math.min(26, right0(this.ballX, dir, -1)), roomR: Math.min(26, right0(this.ballX, dir, 1)) });
    const B = alignDefense(def, A, { roomL: right0(this.ballX, dir, -1), roomR: right0(this.ballX, dir, 1) });
    this.cov = 'base'; this.prot = 'base';
    Object.assign(sim.play, { off, def, flip, t: 0, snapped: false, dead: false, dir, losZ: this.los, ballX: this.ballX, offTeam: o, focusT: 0, tackler: -1, throwing: null, thrown: null, pressure: 0, charge: null, holeU: (off.hole ?? 0) * (flip ? -1 : 1) });
    this.place(o, A, dir); this.place(1 - o, B, -dir);
    const p = sim.play, by = {};
    for (const e of sim.players) by[e.slot] = e;
    p.qb = by.QB.id; p.cov = this.cov; p.pump = null;
    by.QB.ai.gun = A.QB.d < -3; this.align = A;
    for (const slot in B) by[slot].assign = B[slot].assign;
    this.assignOffense();
    // defense: the user controls the middle linebacker by default
    p.userDef = by.MLB ? by.MLB.id : by.FS.id;
    const b = sim.ball; b.state = 'dead'; b.holder = -1; b.p.x = this.ballX; b.p.y = 0.1; b.p.z = this.los; b.v.x = b.v.y = b.v.z = 0;
    this.result = null; this.setPhase('presnap');
    sim.emit('playCalled', { off: off.id, def: def.id });
  }
  /** Routes, reads and blocking for the play that is called, from where everybody stands now. */
  assignOffense() {
    const sim = this.sim, off = this.call.off, p = sim.play, by = {};
    for (const e of sim.players) { by[e.slot] = e; if (e.side === 'O') { e.ai.legs = null; e.ai.manId = undefined; e.ai.pickup = false; } }
    p.off = off; p.holeU = (off.hole ?? 0) * (this.call.flip ? -1 : 1);
    for (const slot in off.routes) if (by[slot]) this.giveRoute(by[slot], off.routes[slot]);
    p.reads = (off.reads || []).map((s) => by[s]?.id).filter((i) => i !== undefined);
    p.focus = p.reads[0] ?? -1; p.focusT = 0;
    this.protection(off, by);
  }
  giveRoute(e, name) {
    const sim = this.sim, a = this.align[e.slot], side = Math.sign(a.u || (this.call.flip ? -1 : 1)), R = ROUTES[name];
    e.ai.legs = routePoints(name, a.u, a.d, side).map((q) => { const w = sim.toWorld(q.u * YD, q.d * YD); w.x = clamp(w.x, -FIELD.HALF_W + 0.9, FIELD.HALF_W - 0.9); w.z = clamp(w.z, -FIELD.END_Z + 1, FIELD.END_Z - 1); return { x: w.x, z: w.z, how: q.how }; });
    e.ai.kind = R.kind; e.ai.open = R.open; e.ai.routeName = name;
  }
  place(team, spots, face) {
    const sim = this.sim, slots = Object.keys(spots), men = lineup(sim.rosters[team], slots.map((s) => spots[s].pos));
    slots.forEach((slot, i) => {
      const e = sim.players[team * 11 + i];
      if (e.entry) e.entry.stamina = Math.min(1, e.stamina + 0.12);
      dressEntity(e, men[i]); resetForPlay(e);
      e.slot = slot; e.side = team === this.possession ? 'O' : 'D'; e.stance = spots[slot].stance;
      sim.toWorld(spots[slot].u * YD, spots[slot].d * YD, _q);
      e.p.x = _q.x; e.p.z = _q.z; e.yaw = face > 0 ? 0 : Math.PI; e.onField = true;
    });
  }
  /** Who blocks whom: linemen take the nearest rusher in order, a back takes the man left over. */
  protection(off, by) {
    const rushers = Object.values(by).filter((e) => e.assign && e.assign.do === 'rush').sort((a, b) => this.uOf(a) - this.uOf(b));
    const line = ['LT', 'LG', 'C', 'RG', 'RT'].map((s) => by[s]).sort((a, b) => this.uOf(a) - this.uOf(b));
    if (off.kind === 'pass') {
      const slide = this.prot === 'left' ? -1.5 : this.prot === 'right' ? 1.5 : 0, pairs = matchInOrder(line, rushers, (a) => this.uOf(a) + (a.side === 'O' ? slide * YD : 0));
      for (const [o, d] of pairs) o.ai.manId = d.id;
      const left = rushers.some((r) => !pairs.find((p) => p[1] === r)), stay = (e) => { if (!e || !e.ai.legs) return; e.ai.legs = null; e.ai.pickup = true; e.ai.routeName = ''; const P = this.sim.play; P.reads = P.reads.filter((i) => i !== e.id); if (P.focus === e.id) P.focus = P.reads[0] ?? -1; };
      if (left && this.prot !== 'free') by.RB.ai.pickup = true;
      if (this.prot === 'max') { stay(by.RB); if (by.Y && Math.abs(this.align.Y?.u ?? 9) < 7) stay(by.Y); } else if (this.prot === 'back') stay(by.RB);
    } else blockRun(off, by, (e) => { const h = e.ai.home || e.p, q = this.sim.toPlay(h.x, h.z, _q); return { u: q.u / YD, d: q.d / YD }; }, Math.sign(this.sim.play.holeU) || 1);
  }
  uOf(e) { const h = e.ai.home || e.p; return this.sim.toPlay(h.x, h.z, _q).u; }

  snap() {
    if (this.phase !== 'presnap') return;
    const sim = this.sim, qb = sim.players[sim.play.qb];
    sim.play.snapped = true; sim.play.t = 0; this.snapClock = this.clock; this.clockRunning = true;
    sim.giveBall(qb); this.setPhase('live'); this.playNo++;
    for (const e of sim.players) e.stance = null;
    sim.emit('snap', { by: qb.id });
  }

  before(dt) {
    this.phaseT += dt;
    const sim = this.sim, s = sim.settings, user = s.user;
    if (this.clockRunning && this.phase !== 'final') this.runClock(dt);
    if (this.phase === 'playcall') {
      const wait = s.fast ? 0 : 0.4;
      if (this.kickCalled) { const k = this.kickCalled; this.kickCalled = null; return k === 'fg' ? this.fieldGoal() : this.punt(); }
      for (const [side, team] of [['O', this.possession], ['D', 1 - this.possession]]) {
        const key = side === 'O' ? 'off' : 'def';
        if (!this.call[key] && (user !== team || s.auto || this.phaseT > 25)) this.autoCall(side);
      }
      if (this.call.off && this.call.def && this.phaseT > wait) this.setPlay();
    } else if (this.phase === 'presnap') {
      const cpu = user !== this.possession || s.auto;
      if (cpu && this.phaseT > (s.fast ? 0.05 : 2.2)) this.snap();
    } else if (this.phase === 'live') {
      sim.play.t += dt; sim.play.focusT += dt;
    } else if (this.phase === 'dead' && this.phaseT > (s.fast ? 0 : s.practice ? 2.2 : user === null || s.auto ? 2.6 : 5)) this.next();
  }
  runClock(dt) {
    this.clock -= dt;
    if (this.clock <= 0) { this.clock = 0; if (this.phase !== 'live') this.endQuarter(); }
  }
  endQuarter() {
    this.clockRunning = false;
    if (this.quarter === 4) { this.setPhase('final'); this.sim.emit('final'); return; }
    this.quarter++; this.clock = this.sim.settings.quarterLen; this.sim.emit('quarterEnd', { quarter: this.quarter - 1 });
    if (this.quarter === 3) { this.possession = this.receiving2; this.attack = -this.attack; this.newDrive(30); return; }
    // ends swap, the situation does not
    this.attack = -this.attack; this.los = -this.los; this.first = -this.first; this.ballX = -this.ballX;
  }

  after() {
    if (this.phase !== 'live') return;
    const sim = this.sim, c = sim.carrier();
    if (sim.play.t > 14) return this.whistle('timeUp', sim.ball.p.z);
    if (c) {
      if (Math.abs(c.p.x) > FIELD.HALF_W - 0.1) { sim.emit('outOfBounds', { by: c.id }); return this.whistle('out', c.p.z, c); }
      const dir = c.team === sim.play.offTeam ? sim.play.dir : -sim.play.dir;
      if (c.p.z * dir >= FIELD.GOAL_Z - 0.2) { sim.emit('touchdown', { team: c.team, by: c.id }); return this.whistle('touchdown', dir * FIELD.GOAL_Z, c); }
      if (c.state === 'down') return this.whistle('down', c.p.z, c);
    }
  }
  onEvent(e) {
    if (this.phase !== 'live') return;
    const sim = this.sim; noteEvent(this, e);
    if (e.type === 'tackle') sim.play.tackler = e.by; else if (e.type === 'snap') sim.play.tackler = -1;
    if (e.type === 'tackle') { const c = sim.players[e.on], spot = e.spot ?? c.p.z; const p = sim.toPlay(c.p.x, spot, _q).d / YD; e.yards = p; if (c.team === sim.play.offTeam && c.slot === 'QB' && p < 0 && sim.play.off.kind === 'pass') sim.emit('sack', { by: e.by, on: c.id, yards: p }); this.whistle('down', spot, c, e); }
    else if (e.type === 'incomplete') this.whistle('incomplete', sim.play.losZ);
    else if (e.type === 'catch' || e.type === 'intercept') sim.play.caught = { by: e.by, z: sim.players[e.by].p.z, t: sim.play.t };
  }

  /** Ball dead at z. Works out the next situation, but leaves the men where they are until next(). */
  whistle(why, z, c = null, ev = null) {
    if (this.phase !== 'live') return;
    const sim = this.sim, play = sim.play; play.dead = true;
    const dir = play.dir, o = play.offTeam, gained = (z - play.losZ) * dir / YD;
    const turnover = c && c.team !== o;
    const r = { why, yards: why === 'incomplete' ? 0 : gained, turnover, by: c ? c.id : -1, thrown: play.thrown, t: play.t };
    this.result = r; creditPlay(this, r, ev); this.drive.plays++; if (!turnover) this.drive.yards += r.yards;
    this.clockRunning = !(why === 'incomplete' || why === 'out' || why === 'touchdown' || turnover);
    this.setPhase('dead'); sim.emit('whistle', { why });
    const X = clamp(c ? c.p.x : this.ballX, -FIELD.HASH_X, FIELD.HASH_X);
    const flip = (team, own) => () => { this.possession = team; this.newDrive(clamp(own, 1, 99)); };
    if (why === 'touchdown') { const t = c.team; addScore(this, t, 7); this.drive.result = t === o ? 'TD' : 'DEF TD'; this.then = flip(1 - t, 30); return; }
    if (turnover) { this.drive.result = 'INT'; const own = (dir * FIELD.GOAL_Z - z) * dir / YD; this.then = flip(c.team, own); return; }
    if (why !== 'incomplete') { this.los = z; this.ballX = X; }
    if ((this.los + dir * FIELD.GOAL_Z) * dir <= 0) { addScore(this, 1 - o, 2); this.drive.result = 'SAFETY'; sim.emit('safety', { team: 1 - o }); this.then = flip(1 - o, 35); return; }
    if ((this.los - this.first) * dir >= -0.02) { this.down = 1; this.setSticks(); sim.emit('firstDown', {}); r.first = true; this.then = () => this.playCall(); return; }
    this.down++;
    this.then = () => (this.down === 4 ? this.fourthDown() : this.down > 4 ? this.turnOnDowns() : this.playCall());
  }
  next() {
    if (this.sim.settings.practice) return this.drill();
    if (!this.clockRunning) { /* clock stays stopped until the snap */ }
    else if (this.sim.settings.fast) this.clock = Math.max(0, this.clock - 27 * this.sim.settings.quarterLen / 900);
    if (this.clock <= 0) { const q = this.quarter; this.endQuarter(); if (this.phase === 'final' || (q === 2)) return; }
    const f = this.then; this.then = null; if (f) f(); else this.playCall();
  }
  turnOnDowns() { this.drive.result = 'DOWNS'; const own = this.yardsToGoal(); this.possession = 1 - this.possession; this.newDrive(clamp(own, 1, 99)); }
  fourthDown() {
    const r = this.sim.rng.game, togoal = this.yardsToGoal(), need = this.toGoYards(), dist = togoal + 17.5, s = this.sim.settings;
    if (s.user === this.possession && !s.auto) return this.playCall();
    if ((need < 2.5 && togoal < 60 && r.chance(0.55)) || (togoal < 45 && togoal > 37 && need < 5 && r.chance(0.5))) return this.playCall();
    if (dist < 58) this.fieldGoal(); else this.punt();
  }
  /** Kicks are resolved on paper in this version: the result card tells the story. */
  kicked(kick, own) { this.result = { why: 'kick', yards: 0, by: -1, kick }; this.clockRunning = false; this.setPhase('dead'); this.then = () => this.newDrive(own); }
  fieldGoal() {
    const togoal = this.yardsToGoal(), dist = togoal + 17.5, o = this.possession, good = this.sim.rng.game.chance(kickChance(dist)), t = this.box.team[o];
    this.sim.emit('fieldgoal', { good, dist }); t.fga++; if (good) { t.fgm++; addScore(this, o, 3); }
    this.drive.result = good ? 'FG' : 'MISS'; this.possession = 1 - o;
    this.kicked({ title: good ? 'Field goal' : 'No good', detail: `${Math.round(dist)} yards`, tone: good ? 'good' : 'bad', team: good ? o : 1 - o }, good ? 30 : clamp(107 - togoal, 20, 99));
  }
  punt() {
    const togoal = this.yardsToGoal(), net = clamp(this.sim.rng.game.normal(41, 7), 20, 62), spot = togoal - net, o = this.possession;
    this.sim.emit('punt', { by: -1 }); this.box.team[o].punts++; this.drive.result = 'PUNT'; this.possession = 1 - o;
    this.kicked({ title: spot <= 0 ? 'Touchback' : `Punt, net ${Math.round(net)}`, detail: `${this.sim.teams[1 - o].city} ball`, tone: 'info', team: o }, spot <= 0 ? 20 : clamp(spot, 3, 90));
  }
  spotText() { const y = yardLabel(this.los); return String(y); }
}

const PROTECTION = [
  ['base', 'Man for man', 'Five on their four. The back checks, then leaves.'], ['left', 'Slide left', 'The line shifts left. The back has the right edge.'], ['right', 'Slide right', 'The line shifts right. The back has the left edge.'],
  ['back', 'Keep the back in', 'Six blockers, four routes.'], ['max', 'Max protect', 'Back and tight end stay. Three routes, plenty of time.'], ['free', 'Empty it', 'Everybody out. Throw hot if they bring more.'],
];
const COVERAGE = [
  ['base', 'As called', 'Depth and leverage from the call.'], ['press', 'Press', 'Hands on them at the line. Beaten early means beaten deep.'], ['off', 'Play off', 'Eight yards of cushion. Gives up the quick game.'],
  ['over', 'Stay on top', 'Nobody gets deep. The comeback is open.'], ['under', 'Jump the short throw', 'Sit in front of them. Dangerous against a double move.'],
];

/** Share of kicks that go through from this distance (league-wide, 2022 to 2025). */
export const kickChance = (dist) => clamp(1.03 - Math.pow(Math.max(0, dist - 22) / 52, 2.2), 0.2, 0.995);

/** Yards from the ball to the sideline on the offense's left (-1) or right (+1). */
function right0(ballX, dir, side) { const wx = -dir * side * FIELD.HALF_W; return Math.abs(wx - ballX) / YD; }

/** Pair two left-to-right ordered lists so that no pair crosses and the total distance is smallest. */
function matchInOrder(a, b, u) {
  const n = a.length, m = b.length, swap = n < m, A = swap ? b : a, B = swap ? a : b, N = A.length, M = B.length;
  const cost = Array.from({ length: N + 1 }, () => new Float64Array(M + 1).fill(1e9)), take = Array.from({ length: N + 1 }, () => new Uint8Array(M + 1));
  for (let i = 0; i <= N; i++) cost[i][0] = 0;
  const ua = A.map(u), ub = B.map(u);
  for (let i = 1; i <= N; i++) for (let j = 1; j <= M; j++) {
    const skip = cost[i - 1][j], use = cost[i - 1][j - 1] + Math.abs(ua[i - 1] - ub[j - 1]);
    if (use <= skip) { cost[i][j] = use; take[i][j] = 1; } else cost[i][j] = skip;
  }
  const out = [];
  for (let i = N, j = M; i > 0 && j > 0; i--) if (take[i][j]) { out.push(swap ? [B[j - 1], A[i - 1]] : [A[i - 1], B[j - 1]]); j--; }
  return out;
}
