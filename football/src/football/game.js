// The game: downs, clock, score, and the flow from play call to whistle.
import { YD, FIELD, yardLabel } from '../core/units.js';
import { clamp, hypot2 } from '../core/math.js';
import { OFFENSE, OFF, DEFENSE, DEF, alignOffense, alignDefense, routePoints, ROUTES } from './playbook/index.js';
import { dressEntity, resetForPlay } from '../sim/player.js';
import { lineup } from './roster.js';
import { newBox, creditPlay } from './stats.js';

const _q = {};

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
    this.possession = this.sim.rng.game.int(0, 1); this.receiving2 = 1 - this.possession;
    this.newDrive(30);
  }
  setPhase(p) { this.phase = p; this.phaseT = 0; }

  /** Start a drive at the offense's own yard line `own` (0 to 100 from its goal). */
  newDrive(own) {
    this.los = -this.dir * FIELD.GOAL_Z + this.dir * own * YD; this.ballX = 0; this.down = 1; this.setSticks();
    this.drive = { team: this.possession, start: own, plays: 0, yards: 0, t: 0, q: this.quarter };
    this.box.drives.push(this.drive);
    this.playCall();
  }
  setSticks() { this.first = this.los + this.dir * 10 * YD; if ((this.goalZ - this.first) * this.dir <= 0) this.first = this.goalZ; }
  playCall() { this.call.off = this.call.def = null; this.call.flip = false; this.setPhase('playcall'); }

  callPlay(side, id, flip) { if (side === 'O') { this.call.off = OFF[id]; if (flip !== undefined) this.call.flip = flip; } else this.call.def = DEF[id]; }

  autoCall(side) {
    const r = this.sim.rng.game, long = this.toGoYards();
    if (side === 'O') {
      const run = this.down === 1 ? 0.48 : this.down === 2 ? (long > 7 ? 0.32 : 0.5) : long <= 2 ? 0.55 : long < 5 ? 0.18 : 0.07;
      const kind = r.chance(run) ? 'run' : 'pass', list = OFFENSE.filter((p) => p.kind === kind);
      this.call.off = r.pick(list); this.call.flip = r.chance(0.5);
    } else this.call.def = r.weighted(DEFENSE, DEFENSE.map((d) => ({ c1: 1.1, c3sky: 1.5, c3buzz: 1, c2: 0.9, c4: 1.2, c2man: 0.5, blitz1: 0.8 })[d.id] ?? 1));
  }
  toGoYards() { return Math.max(0, (this.first - this.los) * this.dir / YD); }

  /** Put both elevens on the field for the called plays. */
  setPlay() {
    const sim = this.sim, { off, def, flip } = this.call, o = this.possession, dir = this.dir;
    const left = (FIELD.HALF_W + this.ballX * dir) / YD, right = (FIELD.HALF_W - this.ballX * dir) / YD; // room to the offense's left and right
    const A = alignOffense(off, { flip, roomL: Math.min(26, 0 + right0(this.ballX, dir, -1)), roomR: Math.min(26, right0(this.ballX, dir, 1)) });
    const B = alignDefense(def, A, { roomL: right0(this.ballX, dir, -1), roomR: right0(this.ballX, dir, 1) });
    Object.assign(sim.play, { off, def, flip, t: 0, snapped: false, dead: false, dir, losZ: this.los, ballX: this.ballX, offTeam: o, focusT: 0, throwing: null, thrown: null, pressure: 0, charge: null, holeU: (off.hole ?? 0) * (flip ? -1 : 1) });
    this.place(o, A, dir); this.place(1 - o, B, -dir);
    const p = sim.play, by = {};
    for (const e of sim.players) by[e.slot] = e;
    p.qb = by.QB.id;
    by.QB.ai.gun = A.QB.d < -3;
    for (const slot in off.routes) {
      const e = by[slot], a = A[slot]; if (!e) continue;
      const side = Math.sign(a.u || (flip ? -1 : 1)), pts = routePoints(off.routes[slot], a.u, a.d, side);
      e.ai.legs = pts.map((q) => { const w = sim.toWorld(q.u * YD, q.d * YD); w.x = clamp(w.x, -FIELD.HALF_W + 0.9, FIELD.HALF_W - 0.9); w.z = clamp(w.z, -FIELD.END_Z + 1, FIELD.END_Z - 1); return { x: w.x, z: w.z, how: q.how }; });
      e.ai.kind = ROUTES[off.routes[slot]].kind; e.ai.open = ROUTES[off.routes[slot]].open; e.ai.routeName = off.routes[slot];
    }
    for (const slot in B) by[slot].assign = B[slot].assign;
    p.reads = (off.reads || []).map((s) => by[s]?.id).filter((i) => i !== undefined);
    p.focus = p.reads[0] ?? -1;
    this.protection(off, by);
    // defense: the user controls the middle linebacker by default
    p.userDef = by.MLB ? by.MLB.id : by.FS.id;
    const b = sim.ball; b.state = 'dead'; b.holder = -1; b.p.x = this.ballX; b.p.y = 0.1; b.p.z = this.los; b.v.x = b.v.y = b.v.z = 0;
    this.result = null; this.setPhase('presnap');
    sim.emit('playCalled', { off: off.id, def: def.id });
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
      const pairs = matchInOrder(line, rushers, (a) => this.uOf(a));
      for (const [o, d] of pairs) o.ai.manId = d.id;
      if (rushers.length > line.length || rushers.some((r) => !pairs.find((p) => p[1] === r))) by.RB.ai.pickup = true;
    } else {
      const front = Object.values(by).filter((e) => e.side === 'D' && this.sim.toPlay(e.p.x, e.p.z, _q).d < 8 * YD && Math.abs(_q.u) < 9 * YD).sort((a, b) => this.uOf(a) - this.uOf(b));
      const men = [...line, by.Y, ...(by.H && by.H.pos === 'FB' ? [by.H] : [])].filter(Boolean).sort((a, b) => this.uOf(a) - this.uOf(b));
      const near = front.sort((a, b) => this.sim.toPlay(a.p.x, a.p.z, _q).d - this.sim.toPlay(b.p.x, b.p.z, {}).d).slice(0, men.length).sort((a, b) => this.uOf(a) - this.uOf(b));
      for (const [o, d] of matchInOrder(men, near, (a) => this.uOf(a))) o.ai.manId = d.id;
    }
  }
  uOf(e) { return this.sim.toPlay(e.p.x, e.p.z, _q).u; }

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
    } else if (this.phase === 'dead' && this.phaseT > (s.fast ? 0 : 2.6)) this.next();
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
      if (c.ai.goDown && sim.t > c.ai.goDown) return this.whistle('down', c.p.z, c);
    }
  }
  onEvent(e) {
    if (this.phase !== 'live') return;
    const sim = this.sim;
    if (e.type === 'tackle') { const c = sim.players[e.on]; const p = sim.toPlay(c.p.x, c.p.z, _q).d / YD; e.yards = p; if (c.team === sim.play.offTeam && c.slot === 'QB' && p < 0 && sim.play.off.kind === 'pass') sim.emit('sack', { by: e.by, on: c.id, yards: p }); this.whistle('down', c.p.z, c, e); }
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
    if (why === 'touchdown') { const t = c.team; this.score[t] += 7; this.drive.result = t === o ? 'TD' : 'DEF TD'; this.then = flip(1 - t, 30); return; }
    if (turnover) { this.drive.result = 'INT'; const own = (dir * FIELD.GOAL_Z - z) * dir / YD; this.then = flip(c.team, own); return; }
    if (why !== 'incomplete') { this.los = z; this.ballX = X; }
    if ((this.los + dir * FIELD.GOAL_Z) * dir <= 0) { this.score[1 - o] += 2; this.drive.result = 'SAFETY'; sim.emit('safety', { team: 1 - o }); this.then = flip(1 - o, 35); return; }
    if ((this.los - this.first) * dir >= -0.02) { this.down = 1; this.setSticks(); sim.emit('firstDown', {}); r.first = true; this.then = () => this.playCall(); return; }
    this.down++;
    this.then = () => (this.down === 4 ? this.fourthDown() : this.down > 4 ? this.turnOnDowns() : this.playCall());
  }
  next() {
    if (!this.clockRunning) { /* clock stays stopped until the snap */ }
    else if (this.sim.settings.fast) this.clock = Math.max(0, this.clock - 27 * this.sim.settings.quarterLen / 900);
    if (this.clock <= 0) { const q = this.quarter; this.endQuarter(); if (this.phase === 'final' || (q === 2)) return; }
    const f = this.then; this.then = null; if (f) f(); else this.playCall();
  }
  turnOnDowns() { this.drive.result = 'DOWNS'; const own = this.yardsToGoal(); this.possession = 1 - this.possession; this.newDrive(clamp(own, 1, 99)); }
  /** Kicks are resolved on paper in this version. */
  fourthDown() {
    const r = this.sim.rng.game, togoal = this.yardsToGoal(), need = this.toGoYards(), dist = togoal + 17.5;
    if ((need < 2.5 && togoal < 60 && r.chance(0.55)) || (togoal < 45 && togoal > 37 && need < 5 && r.chance(0.5))) return this.playCall();
    const o = this.possession;
    if (dist < 58) {
      const good = r.chance(clamp(1.03 - Math.pow(Math.max(0, dist - 22) / 52, 2.2), 0.2, 0.995));
      this.sim.emit('fieldgoal', { good, dist }); this.box.team[o].fga++; if (good) { this.box.team[o].fgm++; this.score[o] += 3; }
      this.drive.result = good ? 'FG' : 'MISS'; this.possession = 1 - o; return this.newDrive(good ? 30 : clamp(100 - 0 - (100 - togoal) + 7 - 0, 20, 99));
    }
    const net = clamp(r.normal(41, 7), 20, 62), spot = togoal - net;
    this.sim.emit('punt', { by: -1 }); this.box.team[o].punts++; this.drive.result = 'PUNT';
    this.possession = 1 - o; this.newDrive(spot <= 0 ? 20 : clamp(spot, 3, 90));
  }
  spotText() { const y = yardLabel(this.los); return String(y); }
}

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
