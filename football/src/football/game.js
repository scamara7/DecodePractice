// The game: downs, clock, score, and the flow from play call to whistle.
import { YD, FIELD, yardLabel } from '../core/units.js';
import { clamp, hypot2 } from '../core/math.js';
import { OFFENSE, OFF, FORMATIONS, DEFENSE, DEF, alignOffense, alignDefense, tripsOf, tripsCheck, routePoints, routeSpec, ROUTES, JOBS } from './playbook/index.js';
import { callOffense, callDefense, known, film } from './callsheet.js';
import { suggest, firstSteps } from './advice.js';
import { convoy } from './ai/screens.js';
import { dressEntity, resetForPlay, startAct } from '../sim/player.js';
import { lineup, overall } from './roster.js';
import { newBox, creditPlay, creditKick, noteEvent, addScore } from './stats.js';
import { settle, lateGame, twoMinuteMark, overtimeDecided, isFree } from './rules.js';
import { setKick, startKick, climb, stepSpecial, afterSpecial, aOf, isPlace } from './special.js';
import { kickCard } from './kickcard.js';
import * as Coach from './decide.js';
import { atSnap, officials, seen, judgement, deadFoul } from './flags.js';
import { fieldGoalChance } from './odds.js';
import { blockRun } from './playbook/blocking.js';
import * as Motion from './motion.js';
import { level, hide } from './gameplan.js';
import { comeUp } from './ai/between.js';
import { honour } from './ai/after.js';
import { tell, stepPaper, hurryPaper } from './paper.js';

const _q = {}, STEP = 1.9; // metres somebody may still have to go when the picture cuts to the new look
/** The formation for a knee or a spike: under center, everybody tight. */
const KNEE = { ...OFFENSE.find((p) => FORMATIONS[p.formation].spots.QB[1] > -3 && p.kind === 'run'), id: 'knee', name: 'Take a knee', routes: {}, reads: [], hole: 0 };
/** What a man in the backfield runs when he is given a receiver's route. */
const BACK_ROUTE = { go: 'wheel', post: 'wheel', corner: 'wheel', dig: 'angle', slant: 'angle', drag: 'angle', out: 'flat', flat: 'flat', curl: 'check' };

export class Game {
  constructor(sim) {
    this.sim = sim; this.rested = [-1, -1];
    this.phase = 'coin'; this.phaseT = 0;
    this.quarter = 1; this.clock = sim.settings.quarterLen; this.playClock = 40; this.clockRunning = false;
    this.score = [0, 0]; this.timeouts = [3, 3];
    this.possession = 0; this.down = 1; this.toGo = 10; this.los = 0; this.first = 0; this.ballX = 0;
    this.attack = 1;                       // which way team 0 goes this quarter
    this.receiving2 = 1;
    this.result = null; this.playNo = 0; this.log = [];
    this.box = newBox(); this.trial = null;
    this.call = { off: null, def: null, flip: false, auto: false }; this.easy = this.blind = false;
    this.lined = false; this.advice = null; this.placed = 0; // both teams stand at the line while he chooses; how often men were put somewhere at once
    this.paper = null; this.told = null; this.away = false; this.wants2 = false; this.brisk = false; // the part of their drive that is only told (paper.js), and that he wants the rest of it told; that he does not want to wait
    this.motion = null; this.planned = null;  // the receiver who runs across before the snap (motion.js), and the computer's wish to send one
    this.up = null;                        // the ruling on the last play: what happens next (rules.js)
    this.trying = null;                    // the team that is trying for the extra point or two
    this.choice = null; this.had = [false, false]; this.warned = {}; this.sinceWhistle = 0; this.fresh = true; this.lastFree = null; this.notice = null;
  }
  get dir() { return this.possession === 0 ? this.attack : -this.attack; }
  get offTeam() { return this.possession; }
  get goalZ() { return this.dir * FIELD.GOAL_Z; }
  yardsToGoal() { return Math.abs(this.goalZ - this.los) / YD; }

  start() {
    const s = this.sim.settings; if (s.practice) return this.drill(); if (!s.quick) return this.toss();
    this.receiving2 = s.user === 0 ? 1 : 0; this.takeOver(1 - this.receiving2, 25); // no toss and no kickoff: his team has the ball at its own 25
  }
  /** The ball belongs to t at its own yard line, without a kick. */
  takeOver(t, own) { this.trying = null; this.clockRunning = false; this.playClock = 40; this.begin({ t, next: 'scrimmage', spot: own, line: Math.min(100, own + 10), x: 0, down: 1, fresh: true }); }
  /** Overtime of a quick game: one drive each from the other team's 25, his own last, so that he knows what he needs. o: whose turn is over. */
  shootout(o = -1) {
    const s = this.sim.settings; if (o >= 0) this.had[o] = true; if (overtimeDecided(this.score, this.had)) return this.over();
    if (this.had[0] && this.had[1]) { if (this.quarter >= 8 && !s.must) return this.over(); this.quarter++; this.had = [false, false]; this.notice = 'Still level. One more each'; }
    const u = s.user ?? 0; this.clock = 0; this.takeOver(this.had[1 - u] ? u : 1 - u, 75);
  }
  untimed() { return !!this.sim.settings.quick && this.quarter > 4; }
  /** How much of the other team's ball he plays himself: 'all' of it, the 'big' downs, or 'none'. The rest is told. */
  get plays() { const s = this.sim.settings; return s.user === null || s.user === undefined || s.auto || s.practice || s.fast ? 'all' : this.away ? 'none' : s.defense || 'all'; }
  /** He wants the ball back: what is left of their drive is told, from here or as soon as this play is over. */
  giveBack() {
    if (!this.mine(1 - this.possession) || this.trying !== null) return; this.away = true;
    if ((this.phase === 'playcall' || this.phase === 'presnap') && !this.sim.play.special) tell(this); else if (this.phase === 'dead') this.next();
  }
  /** Nobody has to be asked when no user plays for this team. */
  mine(team) { const s = this.sim.settings; return s.user === team && !s.auto; }
  ask(choice) { this.choice = choice; this.phaseT = 0; }
  choose(id) {
    const c = this.choice; if (!c || !c.options.some((o) => o.id === id)) return false; this.choice = null; c.then(id); return true;
  }
  /** The visitors call it in the air. Whoever wins takes the ball now or after halftime. */
  toss() {
    const r = this.sim.rng.game; this.setPhase('coin'); this.trying = null; this.up = null;
    const over = this.quarter >= 5, land = (call) => { const face = r.chance(0.5) ? 'heads' : 'tails', win = call === face ? 1 : 0; this.sim.emit('coin', { face, win }); this.won(win, face, over); };
    if (this.mine(1)) this.ask({ title: over ? 'Overtime coin toss' : 'Coin toss', detail: 'You are the visitors. Call it in the air.', options: [{ id: 'heads', label: 'Heads', detail: '', primary: true }, { id: 'tails', label: 'Tails', detail: '' }], then: land });
    else land(r.chance(0.5) ? 'heads' : 'tails');
  }
  won(win, face, over) {
    const who = this.sim.teams[win].city, Face = face === 'heads' ? 'Heads' : 'Tails', go = (receives) => { this.receiving2 = receives ? 1 - win : win; this.freeKick(receives ? 1 - win : win, 'kickoff'); };
    if (this.mine(win)) this.ask({ title: `${Face}. You won the toss`, detail: over ? 'Both teams get the ball once. After that the next score wins.' : 'Whoever kicks now gets the ball after halftime.', options: over ? [{ id: 'defer', label: 'Kick off', detail: 'Know what you need', primary: true }, { id: 'receive', label: 'Receive', detail: 'Ball first' }] : [{ id: 'defer', label: 'Defer', detail: 'Ball after halftime', primary: true }, { id: 'receive', label: 'Receive', detail: 'Ball now' }], then: (id) => go(id === 'receive') });
    else if (this.mine(1 - win)) { const receives = this.sim.rng.game.chance(0.12); this.ask({ title: `${Face}. ${who} won the toss`, detail: receives ? 'They want the ball first.' : over ? 'They kick off.' : 'They defer. You get the ball now, they get it after halftime.', options: [{ id: 'ok', label: receives ? 'Kick off' : 'Take the field', detail: '', primary: true }], then: () => go(receives) }); }
    else go(this.sim.rng.game.chance(0.12));
  }
  setPhase(p) { this.phase = p; this.phaseT = 0; if (p !== 'playcall') this.lined = p === 'paper'; }

  /** Practice: the same situation again and again. o = { off, def, flip, spot (yards from the own goal line), hash (metres), down, toGo, user } */
  drill() {
    const o = this.sim.settings.practice;
    this.possession = 0; this.attack = 1; this.quarter = 1; this.clock = this.sim.settings.quarterLen; this.clockRunning = false;
    this.los = -FIELD.GOAL_Z + (o.spot ?? 35) * YD; this.ballX = o.hash ?? 0; this.down = o.down ?? 1; this.setSticks();
    if (o.toGo && o.toGo !== 10) this.first = Math.min(FIELD.GOAL_Z, this.los + o.toGo * YD);
    if (!this.drive) { this.drive = { team: 0, start: o.spot ?? 35, plays: 0, yards: 0, t: 0, q: 1 }; this.box.drives.push(this.drive); }
    this.playCall(); this.callPlay('O', o.off, o.flip); this.callPlay('D', o.def); this.setPlay();
  }

  setSticks() { this.first = this.los + this.dir * 10 * YD; if ((this.goalZ - this.first) * this.dir <= 0) this.first = this.goalZ; }
  playCall() {
    const p = this.sim.play; if (p.special) { p.special = null; p.off = p.def = null; } this.call.off = this.call.def = null; this.call.flip = this.call.auto = false; this.lined = false; this.setPhase('playcall');
    const s = this.sim.settings; if (s.user !== null && s.user !== undefined && !s.auto && !s.fast && !s.practice) this.lineUp();
  }
  /** Whoever plays does not wait in a huddle: both teams are at the line, the other side in what it has called, his own in the look of the first card. He chooses from there. */
  lineUp() {
    const O = this.mine(this.possession), c = this.call; this.autoCall(O ? 'D' : 'O'); this.advice = suggest(this.sim, O ? 'O' : 'D'); if (O) c.off = OFF[this.advice[0].id]; else c.def = DEF[this.advice[0].id];
    this.deploy(false, true); if (O) c.off = null; else c.def = null; this.lined = true;
  }

  callPlay(side, id, flip) {
    if (side === 'O' && (id === 'punt' || id === 'fg' || id === 'kneel' || id === 'spike')) { if (this.phase === 'playcall') this.kickCalled = id; return; }
    const P = (side === 'O' ? OFF : DEF)[id]; if (!P || this.phase !== 'playcall') return;              // a card pressed twice, or pressed while the ball changed hands: what stands on the field stays
    if (side === 'O') { this.call.off = P; if (flip !== undefined) this.call.flip = flip; } else this.call.def = P;
  }

  autoCall(side) { if (side === 'O') { this.call.off = callOffense(this); this.call.flip = this.sim.rng.game.chance(0.5); this.call.auto = true; } else { const first = firstSteps(this); this.easy = !!first; this.call.def = first ? DEF[first.def] : callDefense(this); } }
  /** The kicks on offer on fourth down, best first, and what ends a half on any down. */
  kicks() {
    if (this.trying !== null) return []; if (this.down < 4) return this.endings();
    const togoal = this.yardsToGoal(), dist = Math.round(togoal + 17.5), want = Coach.fourth(this);
    const fg = dist <= 63 && (!this.trial || this.trial.kicks) && { id: 'fg', name: 'Field goal', note: `${dist} yards`, best: want === 'fg', why: `${dist} yards. Good about ${Math.round(kickChance(dist) * 100)} times in a hundred.` };
    const punt = togoal > 32 && !this.trial && { id: 'punt', name: 'Punt', note: 'Change the field', best: want === 'punt', why: 'Give up the ball and forty yards of grass with it.' };
    return (dist > 56 ? [punt, fg] : [fg, punt]).filter(Boolean);
  }
  endings() {
    const o = this.possession, d = this.score[o] - this.score[1 - o], H = Coach.halfLeft(this), want = Coach.endgame(this), out = [], dist = Math.round(this.yardsToGoal() + 17.5); if (H > 125) return out;
    if (this.quarter >= 4 && d > 0 || this.quarter === 2 && H < 60) out.push({ id: 'kneel', name: 'Take a knee', note: 'Run out the clock', best: want === 'kneel', why: 'The ball is safe and the clock keeps running.' });
    if (this.clockRunning && (d <= 0 || this.quarter === 2)) out.push({ id: 'spike', name: 'Spike it', note: 'Stop the clock', best: want === 'spike', why: 'Costs a down, saves about twenty seconds.' });
    if (dist <= 63 && H < 45 && (this.quarter === 2 || d <= 0)) out.push({ id: 'fg', name: 'Field goal', note: `${dist} yards`, best: want === 'fg', why: `${dist} yards. Good about ${Math.round(kickChance(dist) * 100)} times in a hundred.` });
    return out;
  }
  /** Same formation, new play: nobody has to move, everybody has a new job. */
  audibles(side = 'O') {
    if (this.phase !== 'presnap') return []; const f = this.call.off?.formation; if (side === 'D') return DEFENSE.filter((d) => d !== this.call.def).slice(0, 4);
    return f ? OFFENSE.filter((p) => p.formation === f && p !== this.call.off).slice(0, 4) : [];
  }
  audible(id) {
    if (this.phase !== 'presnap' || this.sim.play.quick) return false;
    if (DEF[id]) { this.call.def = DEF[id]; this.sim.play.def = DEF[id]; this.shift(); this.sim.emit('audible', { def: id }); return true; }
    if (!this.audibles().some((p) => p.id === id)) return false;
    this.call.off = OFF[id]; this.assignOffense(); this.sim.emit('audible', { off: id }); return true;
  }
  /** The same play to the other side. */
  flipCall() { if (this.phase !== 'presnap' || !this.call.off || !this.call.def) return false; this.call.flip = !this.call.flip; this.sim.play.flip = this.call.flip; this.shift(); this.sim.emit('audible', { flip: this.call.flip }); return true; }

  /** Pre-snap menus. kind: 'protection' or 'coverage'. */
  adjustments(kind) {
    const on = kind === 'coverage' ? this.cov : this.prot, list = kind === 'coverage' ? this.tripsMenu() ? [COVERAGE[0], ...TRIPS, ...COVERAGE.slice(1, 3)] : COVERAGE : PROTECTION;
    return { title: kind === 'coverage' ? this.tripsMenu() ? 'Three on one side' : 'How the backs play it' : 'Protection', options: list.map(([id, label, detail]) => ({ id, label, detail, on: id === on })) };
  }
  /** Three receivers on one side against Quarters: the call needs an answer. */
  tripsMenu() { return !!this.align && ['c4', 'palms'].includes(this.call.def?.id) && !!tripsOf(this.align); }
  /** The computer's answer: a star who stands alone gets two men, otherwise it depends on the day. */
  tripsCall(A) {
    const t = tripsOf(A); if (!t || !['c4', 'palms'].includes(this.call.def.id)) return 'base'; const r = this.sim.rng.game, best = (s) => { const e = this.sim.slot(s); return e && e.entry ? overall(e.entry) : 75; }, star = best(t.lone) - Math.max(...['X', 'Y', 'Z', 'H'].filter((s) => s !== t.lone).map(best));
    return r.weighted(['base', 'poach', 'bracket', 'two'], [4, 2.4, star > 5 ? 4 : star > 0 ? 1.6 : 0.5, 1.2]);
  }
  adjust(kind, id) {
    if (this.phase !== 'presnap' || !this.call.off || !this.call.def) return false;   // a lesson at school may have only one side on the field
    if (kind === 'coverage') { this.cov = id; this.sim.play.cov = id; this.shift(); } else { this.prot = id; this.assignOffense(); }
    this.sim.emit('adjust', { kind, id }); return true;
  }
  /** Everybody jogs to where the new call wants him. */
  shift() {
    const sim = this.sim, { off, def, flip } = this.call, dir = this.dir, L = right0(this.ballX, dir, -1), R = right0(this.ballX, dir, 1);
    const A = alignOffense(off, { flip, roomL: Math.min(26, L), roomR: Math.min(26, R) }), B = alignDefense(def, A, { roomL: L, roomR: R, goal: this.yardsToGoal() }); this.align = A; this.leverage(B, A); this.motion = null; // whoever was on his way goes home
    for (const e of sim.players) {
      const s = (e.side === 'O' ? A : B)[e.slot]; if (!s) continue; const w = sim.toWorld(s.u * YD, s.d * YD, _q), f = e.side === 'O' ? dir : -dir;
      e.ai.home = { x: w.x, z: w.z, yaw: f > 0 ? 0 : Math.PI, stance: s.stance }; e.flank = Math.sign(s.u) * (e.side === 'O' ? 1 : -1); if (e.side === 'D') e.assign = s.assign;
    }
    this.assignOffense();
  }
  /** Press or give ground: moves the corners and the nickel before the snap. */
  leverage(B, A) {
    if (TRIPS.some((t) => t[0] === this.cov)) { if (!tripsCheck(B, A, this.cov)) this.cov = 'base'; return; }
    if (this.cov !== 'press' && this.cov !== 'off') return;
    for (const s of ['CB1', 'CB2', 'NB']) { const b = B[s]; if (!b || b.assign.do === 'rush') continue; b.d = this.cov === 'press' ? 1.5 : s === 'NB' ? 6.5 : 8; }
  }
  hotRoute(id, route) {
    const e = this.sim.players[id]; if (this.phase !== 'presnap' || !e || e.team !== this.possession || !(e.ai.legs || e.ai.pickup)) return false;
    const back = e.slot === 'RB', name = back ? BACK_ROUTE[route] || route : route === 'flat' ? 'arrow' : route;
    if (route === 'block') { e.ai.legs = null; e.ai.pickup = true; e.ai.routeName = ''; const p = this.sim.play; p.reads = p.reads.filter((i) => i !== id); if (p.focus === id) p.focus = p.reads[0] ?? -1; }
    else if (!ROUTES[name]) return false;
    else { e.ai.pickup = false; e.ai.scan = undefined; e.ai.hot = name; this.giveRoute(e, name); if (!this.sim.play.reads.includes(id)) this.sim.play.reads.push(id); }
    this.sim.emit('hotRoute', { by: id, route: name }); return true;
  }
  timeout(team) {
    if (team === null || !this.timeouts[team] || !this.clockRunning || this.phase === 'live' || this.phase === 'final') return false;
    return this.halt(team);
  }
  halt(team, ice = false) { this.timeouts[team]--; this.box.team[team].timeouts++; this.clockRunning = false; this.playClock = Math.max(this.playClock, 25); this.sim.emit('timeout', { team, ice }); return true; }
  /** Skip the dead time after a play. */
  skip() { if (this.choice) return; if (this.phase === 'paper') return hurryPaper(this); if (this.phase === 'dead' && this.phaseT > 0.3) { this.brisk = true; this.next(); this.brisk = false; /* he wants to go on: the extra point is on the board without a picture of it (paper.js) */ } else if (this.phase === 'halftime' && this.phaseT > 0.5) this.secondHalf(); }
  toGoYards() { return Math.max(0, (this.first - this.los) * this.dir / YD); }

  /** The calls are in: both elevens to the line for them, or from the look they stand in already into the one he wants. */
  setPlay() {
    const sim = this.sim; this.runoff(this.rush ? 'hurry' : undefined); this.rush = false; this.deploy(this.lined); this.shifting = this.lined; this.hasty = false; this.lined = false;
    this.result = null; this.setPhase('presnap');
    sim.emit('playCalled', { off: this.call.off.id, def: this.call.def.id });
    this.motion = null; this.planned = this.call.auto ? Motion.plan(this) : null; if (this.planned && sim.settings.fast) { if (this.move(this.planned.side, this.planned.kind)) Motion.atOnce(this); this.planned = null; }
  }
  /** Where everybody stands for the two calls. shift: they are at the line already; who stands near walks over, the others come in a step away. walks: they are just coming up to the line. */
  deploy(shift = false, walks = false) {
    const sim = this.sim, { off, def, flip } = this.call, o = this.possession, dir = this.dir; this.jumped = !shift; this.motion = null;
    const A = alignOffense(off, { flip, roomL: Math.min(26, right0(this.ballX, dir, -1)), roomR: Math.min(26, right0(this.ballX, dir, 1)) });
    const B = alignDefense(def, A, { roomL: right0(this.ballX, dir, -1), roomR: right0(this.ballX, dir, 1), goal: this.yardsToGoal() });
    this.cov = 'base'; this.prot = 'base';
    Object.assign(sim.play, { special: null, quick: null, caught: null, faked: undefined, kept: undefined, pulled: undefined, gave: undefined, ride: undefined, wantKeep: false, key: -1, marks: null, other: false, count: null, trapped: 0, fits: null, sharedAt: undefined, deepAt: undefined, toGo: this.toGoYards(), off, def, flip, t: 0, snapped: false, dead: false, dir, losZ: this.los, ballX: this.ballX, offTeam: o, focusT: 0, tackler: -1, throwing: null, thrown: null, pressure: 0, charge: null, holeU: (off.hole ?? 0) * (flip ? -1 : 1) });
    this.place(o, A, dir, shift, walks); if (sim.settings.user !== 1 - o || sim.settings.auto) this.cov = this.tripsCall(A); this.leverage(B, A); if (this.mine(o)) hide(sim, B, def); this.place(1 - o, B, -dir, shift, walks); if (this.jumped) this.placed++;
    const p = sim.play, by = {};
    for (const e of sim.players) by[e.slot] = e;
    p.qb = by.QB.id; p.cov = this.cov; p.pump = null;
    by.QB.ai.gun = A.QB.d < -3; this.align = A;
    for (const slot in B) by[slot].assign = B[slot].assign;
    this.assignOffense();
    // defense: the user controls the middle linebacker by default
    p.userDef = by.MLB ? by.MLB.id : by.FS.id;
    const b = sim.ball; b.state = 'dead'; b.holder = -1; b.p.x = this.ballX; b.p.y = 0.1; b.p.z = this.los; b.v.x = b.v.y = b.v.z = 0;
  }
  /** Sends a receiver in motion: side 1 = to the offense's right. */
  move(side, kind) { return this.phase === 'presnap' && Motion.send(this, side, kind); }
  /** The same with one button: the man the quarterback looks at, or the one who can, goes to the other side; pressed again he comes back. */
  sendMan(id) { return this.phase === 'presnap' && Motion.toggle(this, id); }
  /** Routes, reads and blocking for the play that is called, from where everybody stands now. */
  assignOffense() {
    const sim = this.sim, off = this.call.off, p = sim.play, by = {};
    for (const e of sim.players) { by[e.slot] = e; if (e.side === 'O') { e.ai.legs = null; e.ai.hot = undefined; e.ai.manId = e.ai.scan = undefined; e.ai.pickup = e.ai.stalk = e.ai.convoy = false; e.ai.wait = 0; } }
    p.off = off; p.holeU = (off.hole ?? 0) * (this.call.flip ? -1 : 1);
    for (const slot in off.routes) { const e = by[slot], what = off.routes[slot]; if (!e) continue; if (JOBS.has(what)) { e.ai.routeName = ''; if (what === 'block') e.ai.pickup = true; else e.ai.stalk = true; } else this.giveRoute(e, what); }
    p.reads = (off.reads || []).map((s) => by[s]?.id).filter((i) => i !== undefined);
    p.focus = p.reads[0] ?? -1; p.focusT = 0;
    this.protection(off, by); p.known = known(this, off.id); if (sim.prep) sim.prep(sim, off, p.def || this.call.def); level(sim);
  }
  giveRoute(e, what) {
    const sim = this.sim, a = this.align[e.slot], { name, side } = routeSpec(what, a.u, this.call.flip), R = ROUTES[name];
    e.ai.legs = routePoints(name, a.u, a.d, side).map((q) => { const w = sim.toWorld(q.u * YD, q.d * YD); w.x = clamp(w.x, -FIELD.HALF_W + 0.9, FIELD.HALF_W - 0.9); w.z = clamp(w.z, -FIELD.END_Z + 1, FIELD.END_Z - 1); return { x: w.x, z: w.z, how: q.how }; });
    e.ai.kind = R.kind; e.ai.open = R.open; e.ai.routeName = name; e.ai.wait = R.wait || 0; e.ai.option = R.flat ? 'flat' : !!R.option; e.ai.chosen = false; e.ai.outward = -side * sim.play.dir;
  }
  /** Between two plays: half a minute gives back most of a sprint and never all of it, less when there is a hurry; whoever sits gets it back at once. Every snap takes a little off the top for the rest of the day. */
  breathe(team) {
    const sim = this.sim, n = this.box.plays.length; if (this.rested[team] === n || sim.settings.practice) return; this.rested[team] = n; const on = new Set(), back = Coach.pace(this) === 'hurry' ? 0.002 : 0.012;
    for (const e of sim.players) if (e.team === team && e.entry && e.onField) { const m = e.entry; m.stamina = Math.max(0.25, m.stamina - 4 * Math.max(0, m.stamina - e.stamina) - (this.result?.by === e.id ? 0.07 : 0)); on.add(m); }
    for (const m of sim.rosters[team].men) { const was = on.has(m); m.top = (m.top ?? m.stamina ?? 1) - (was ? 0.0019 + 0.26 / sim.settings.quarterLen : 0); m.stamina = Math.min(m.top, (m.stamina ?? 1) + (was ? back : 0.15)); }
  }
  place(team, spots, face, shift = false, walks = false) {
    if (!shift) this.breathe(team);
    const sim = this.sim, slots = Object.keys(spots), men = lineup(sim.rosters[team], slots.map((s) => spots[s].pos)), eleven = sim.players.slice(team * 11, team * 11 + 11), yaw = face > 0 ? 0 : Math.PI, who = shift ? eleven.map((e) => men.indexOf(e.entry)) : null; // who stays on the field keeps his body
    slots.forEach((slot, i) => {
      let k = i, same = false; if (shift) { k = who.indexOf(i); same = k >= 0; if (!same) { k = who.indexOf(-1); who[k] = i; } } const e = eleven[k], s = spots[slot];
      if (!same) dressEntity(e, men[i]); resetForPlay(e);
      e.slot = slot; e.side = team === this.possession ? 'O' : 'D'; e.stance = s.stance; e.flank = Math.sign(s.u) * (e.side === 'O' ? 1 : -1); e.onField = true;
      sim.toWorld(s.u * YD, s.d * YD, _q); if (!shift) { e.p.x = _q.x; e.p.z = _q.z; e.yaw = yaw; e.cut = true; if (walks) comeUp(e, this, yaw, s.stance, face); return; }
      const dx = e.p.x - _q.x, dz = e.p.z - _q.z, far = hypot2(dx, dz); e.ai.home = { x: _q.x, z: _q.z, yaw, stance: s.stance, v: 6.5 }; if (far > 0.12) e.stance = null; if (same && far < STEP) return;
      const r = Math.min(1, STEP * 0.8 / (far || 1)); e.p.x = _q.x + dx * r; e.p.z = _q.z + dz * r; e.v.x = -dx / (far || 1) * 4 * r; e.v.z = -dz / (far || 1) * 4 * r; e.yaw = yaw; e.cut = this.jumped = true;
    });
  }
  /** Who blocks whom: the five in front take those who stand on the line, in order. The one who comes from out wide, or one too many, is the back's; without a back he is the one the ball has to be faster than. */
  protection(off, by) {
    let rushers = Object.values(by).filter((e) => e.assign && e.assign.do === 'rush').sort((a, b) => this.uOf(a) - this.uOf(b));
    const line = ['LT', 'LG', 'C', 'RG', 'RT'].map((s) => by[s]).sort((a, b) => this.uOf(a) - this.uOf(b));
    if (off.kind === 'pass') {
      if (off.boot && rushers.length > 3) rushers = off.boot[0] * (this.call.flip ? -1 : 1) < 0 ? rushers.slice(1) : rushers.slice(0, -1); // the man on that side is left alone: the run fake has to take care of him
      if (off.screen) convoy(off, by, null, this.call.flip);
      const slide = this.prot === 'left' ? -1.5 : this.prot === 'right' ? 1.5 : 0, side = Math.sign(this.align.RB.u) || 1, wide = (r) => Math.abs(this.uOf(r)), out = rushers.filter((r) => wide(r) > 6.2 * YD && Math.abs((r.ai.home || r.p).z - this.los) > 1.5 * YD), front = rushers.filter((r) => !out.includes(r));
      while (front.length > 5) { const w = front.reduce((a, b) => (wide(b) + (this.uOf(b) * side > 0 ? 1 : 0) > wide(a) + (this.uOf(a) * side > 0 ? 1 : 0) ? b : a)); front.splice(front.indexOf(w), 1); out.unshift(w); }
      const pairs = matchInOrder(line, front, (a) => this.uOf(a) + (a.side === 'O' ? slide * YD : 0));
      for (const [o, d] of pairs) o.ai.manId = d.id;
      const stay = (e) => { if (!e || !e.ai.legs) return; e.ai.legs = null; e.ai.pickup = true; e.ai.routeName = ''; const P = this.sim.play; P.reads = P.reads.filter((i) => i !== e.id); if (P.focus === e.id) P.focus = P.reads[0] ?? -1; };
      // he sees who is coming, most of the time; when the ball is meant for him he goes, and it has to be out before the free man is there
      if (out.length && this.prot !== 'free' && !off.screen && !off.pa && off.reads[0] !== 'RB' && Math.abs(this.align.RB.u) < 6 && this.sim.rng.game.chance(0.72 + 0.26 * (by.RB.rt.awareness ?? 70) / 100)) by.RB.ai.scan = out[0].id;
      if (this.prot === 'max') { stay(by.RB); if (by.Y && Math.abs(this.align.Y?.u ?? 9) < 7) stay(by.Y); } else if (this.prot === 'back') stay(by.RB);
    } else { const k = blockRun(off, by, (e) => { const h = e.ai.home || e.p, q = this.sim.toPlay(h.x, h.z, _q); return { u: q.u / YD, d: q.d / YD }; }, Math.sign(this.sim.play.holeU) || 1); this.sim.play.key = k ? k.id : -1; }
  }
  uOf(e) { const h = e.ai.home || e.p; return this.sim.toPlay(h.x, h.z, _q).u; }

  /** Still on his way to where the play wants him. */
  restless() { if (!this.shifting) return false; if (this.phaseT > 0.12 && this.sim.players.every((e) => !e.ai.home || hypot2(e.ai.home.x - e.p.x, e.ai.home.z - e.p.z) < 0.3) || this.phaseT > 0.9) this.shifting = false; return this.shifting; }
  snap() {
    if (this.phase !== 'presnap') return; if (this.restless() && !this.hasty) { this.hasty = true; return; } // he is quicker than his men: the ball comes as soon as they are set, or at once if he asks again
    this.blind = this.easy || this.sim.settings.quick && this.sim.rng.game.chance(0.5); if (!this.blind && atSnap(this)) return; // nobody meets the rule book in his first four plays, and a quick game sees half of it
    const sim = this.sim, qb = sim.players[sim.play.qb]; this.notice = null;
    if (sim.play.special) { this.snapClock = this.clock; this.clockRunning = !isFree(sim.play.special.kind) && this.trying === null && !this.untimed(); startKick(this); this.setPhase('live'); this.playNo++; for (const e of sim.players) if (!['hold', 'kick', 'punt', 'cover', 'wall', 'return', 'hands'].includes(e.assign.role)) e.stance = null; if (sim.play.special.center >= 0) sim.emit('snap', { by: sim.play.special.center }); return; }
    Motion.snap(this); sim.play.snapped = true; sim.play.t = 0; this.snapClock = this.clock; this.clockRunning = this.trying === null && !this.untimed();
    sim.giveBall(qb); this.setPhase('live'); this.playNo++;
    for (const e of sim.players) { e.stance = null; e.cue = e.slot === 'C' ? 'snap' : e === qb && e.ai.gun ? 'take' : ''; }
    sim.emit('snap', { by: qb.id });
  }

  before(dt) {
    this.phaseT += dt; this.sinceWhistle += dt;
    const sim = this.sim, s = sim.settings, user = s.user;
    if (this.clockRunning && this.phase !== 'final' && this.phase !== 'halftime' && !(s.quick && this.phase !== 'live' && this.sinceWhistle > Coach.PACE.normal * s.quarterLen / 900)) this.runClock(dt); // in a quick game thinking is free
    if (this.choice) { if (this.phaseT > 30) this.choose((this.choice.options.find((o) => o.primary) || this.choice.options[0]).id); return; }
    if (this.phase === 'paper') return stepPaper(this, dt);
    if (this.phase === 'playcall' || this.phase === 'presnap') { if (!s.practice && !s.quick) this.playClock = Math.max(0, this.playClock - dt); }
    if (this.phase === 'playcall') {
      const wait = s.fast || this.lined ? 0 : 0.4, late = this.playClock < 9;
      if (this.kickCalled) { const k = this.kickCalled; this.kickCalled = null; return this.unusual(k); }
      for (const [side, team] of [['O', this.possession], ['D', 1 - this.possession]]) {
        const key = side === 'O' ? 'off' : 'def';
        if (!this.call[key] && (user !== team || s.auto || late)) this.autoCall(side);
      }
      if (this.call.off && this.call.def && this.phaseT > wait) this.setPlay();
    } else if (this.phase === 'presnap') {
      climb(this, dt);
      if (this.hasty && !this.restless()) { this.hasty = false; return this.snap(); }
      if (this.playClock <= 0 && this.mine(this.possession) && !s.practice && !sim.play.quick && !(sim.play.special && isFree(sim.play.special.kind))) return deadFoul(this, 'delay', sim.play.qb);
      const cpu = user !== this.possession || s.auto, sp = sim.play.special, moving = Motion.step(this, dt) || !!this.planned; if (this.planned && this.phaseT > 0.9) { this.move(this.planned.side, this.planned.kind); this.planned = null; }
      if (sim.play.quick ? this.phaseT > (s.fast ? 0.05 : 1.3) : cpu ? this.phaseT > (s.fast ? 0.05 : sp ? (user === null || s.auto ? 1.8 : 2.4) : user === null || s.auto ? 2.2 : 1.5) && !(moving && this.playClock > 2) : sp && isFree(sp.kind) && this.phaseT > 25) this.snap();
    } else if (this.phase === 'live') {
      sim.play.t += dt; sim.play.focusT += dt; if (sim.play.special) stepSpecial(this); else if (sim.play.quick) this.quick(); if (this.phase === 'live' && !this.blind) officials(this, dt);
    } else if (this.phase === 'halftime') { if (this.phaseT > (s.fast ? 0 : s.quick ? 4 : 7)) this.secondHalf(); }
    else if (this.phase === 'dead' && this.phaseT > this.rest()) this.next();
  }
  /** Seconds the picture stays on the end of a play: long enough to see who is under there and what it was worth. hold: somebody shows it again. */
  rest() {
    const s = this.sim.settings, r = this.result; if (s.fast) return 0; if (s.practice) return 2.2; const td = r?.why === 'touchdown'; if (s.user === null || s.auto) return td ? 4 : 2.6; if (this.hold) return 9;
    return !r ? 1.2 : td ? honour(this.sim)?.team === s.user ? s.quick ? 4 : 5 : s.quick ? 2.9 : 3.3 : honour(this.sim)?.kind === 'sack' ? 2.1 : r.turnover || r.why === 'safety' ? 2.6 : r.kick || r.why === 'penalty' ? 1.9 : r.first || r.yards >= 12 ? 1.6 : 1.3;
  }
  /** A game clock that runs between plays costs what it costs in a real game, in proportion to the length of the quarters. */
  runoff(how = Coach.pace(this)) {
    if (!this.clockRunning) return; const s = this.sim.settings, real = Coach.between(this, how) * s.quarterLen / 900; if (this.sinceWhistle < real) { const c = this.clock, m = this.mark(); this.clock = Math.max(0, c - (real - this.sinceWhistle)); if (c > m && this.clock <= m) this.clock = m; }
  }
  mark() { return !this.sim.settings.quick && (this.quarter === 2 || this.quarter === 4) && !this.warned[this.quarter] ? twoMinuteMark(this.sim.settings.quarterLen) : -1; }
  runClock(dt) {
    const m = this.mark(), was = this.clock; this.clock -= dt;
    if (was > m && this.clock <= m && this.phase !== 'live') { this.clock = m; this.warning(); }
    if (this.clock <= 0) { this.clock = 0; if (this.phase === 'presnap' || this.phase === 'playcall') this.endQuarter(); }
  }
  warning() { this.warned[this.quarter] = true; this.clockRunning = false; this.playClock = Math.max(this.playClock, 25); this.notice = 'Two-minute warning'; this.sim.emit('twoMinute', { quarter: this.quarter }); }

  /** Time has run out in this quarter. The situation waits in this.up, or on the field if a play was about to start. */
  endQuarter() {
    this.clockRunning = false; const q = this.quarter, s = this.sim.settings, tie = this.score[0] === this.score[1]; if (this.trial) return this.over();
    if (q === 4 && !tie || q >= 5 && !(s.must && tie)) return this.over(); // a playoff game goes on until somebody wins
    this.sim.emit('quarterEnd', { quarter: q });
    if (q === 2) { this.setPhase('halftime'); this.up = null; this.choice = null; this.result = null; return; }
    this.quarter++; this.clock = this.quarter >= 5 ? s.quarterLen * 10 / 15 : s.quarterLen;
    if (this.quarter === 5) { this.up = null; this.timeouts = [2, 2]; this.had = [false, false]; this.notice = 'Overtime'; return s.quick ? this.shootout() : this.toss(); }
    this.notice = q > 4 ? 'Still level. Another overtime' : `End of the ${q === 1 ? 'first' : 'third'} quarter`;
    // ends swap, the situation does not
    this.attack = -this.attack; this.los = -this.los; this.first = -this.first; this.ballX = -this.ballX; if (this.up) this.up.x = -this.up.x;
    if (this.phase === 'presnap' || this.phase === 'playcall') { this.playClock = 40; this.playCall(); }
  }
  secondHalf() { this.film = [film(this, 0), film(this, 1)]; this.quarter = 3; this.clock = this.sim.settings.quarterLen; this.timeouts = [3, 3]; this.attack = -this.attack; this.freeKick(1 - this.receiving2, 'kickoff'); }
  over() { this.up = null; this.choice = null; this.setPhase('final'); this.sim.emit('final'); }

  after() {
    if (this.phase !== 'live') return;
    const sim = this.sim, c = sim.carrier();
    if (sim.play.special) return afterSpecial(this);
    if (sim.play.t > 14) return this.whistle('timeUp', c ? c.p.z : sim.ball.p.z, c);
    if (c) {
      if (Math.abs(c.p.x) > FIELD.HALF_W - 0.1) { sim.emit('outOfBounds', { by: c.id }); return this.whistle('out', c.p.z, c); }
      const dir = c.team === sim.play.offTeam ? sim.play.dir : -sim.play.dir;
      if (c.p.z * dir >= FIELD.GOAL_Z - 0.2) { return this.whistle('touchdown', dir * (FIELD.GOAL_Z + 0.01), c); }
      if (c.state === 'down') return this.whistle('down', c.p.z, c);
    } else if (sim.ball.state === 'loose' && sim.ball.live) { // a fumble that leaves the field, or that nobody gets
      const b = sim.ball; if (Math.abs(b.p.x) > FIELD.HALF_W || Math.abs(b.p.z) > FIELD.END_Z) return this.whistle('out', b.p.z);
    }
  }
  onEvent(e) {
    if (this.phase !== 'live') return;
    const sim = this.sim; noteEvent(this, e); if (!this.blind) seen(this, e);
    if (e.type === 'tackle') sim.play.tackler = e.by; else if (e.type === 'snap') sim.play.tackler = -1;
    if (sim.play.special) { if (e.type === 'tackle') { const c = sim.players[e.on], spot = e.spot ?? c.p.z; e.yards = sim.toPlay(c.p.x, spot, _q).d / YD; this.specialDead('down', spot, c, e); } return; }
    if (e.type === 'tackle') { const c = sim.players[e.on], spot = e.spot ?? c.p.z; const p = sim.toPlay(c.p.x, spot, _q).d / YD; e.yards = p; if (c.team === sim.play.offTeam && c.slot === 'QB' && p < 0 && sim.play.off.kind === 'pass') sim.emit('sack', { by: e.by, on: c.id, yards: p }); this.whistle('down', spot, c, e); }
    else if (e.type === 'incomplete') this.whistle('incomplete', sim.play.losZ);
    else if (e.type === 'catch' || e.type === 'intercept') sim.play.caught = { by: e.by, z: sim.players[e.by].p.z, t: sim.play.t };
  }

  /** Ball dead at z. The rule book says what it means (rules.js); the men stay where they are until next(). */
  whistle(why, z, c = null, ev = null) {
    if (this.phase !== 'live') return;
    const sim = this.sim, play = sim.play; play.dead = true;
    const dir = play.dir, o = play.offTeam, a = aOf(this, z), gained = (z - play.losZ) * dir / YD, turnover = !!c && c.team !== o, caught = play.caught, spot = aOf(this, play.losZ);
    const before = { kind: this.trying !== null ? 'try' : 'scrimmage', down: this.down, spot, line: spot + this.toGoYards() };
    const facts = { why: why === 'touchdown' || why === 'timeUp' ? 'down' : why, a, poss: c ? (turnover ? 'B' : 'A') : why === 'incomplete' ? null : null, last: 'A', changed: turnover };
    if (turnover) { facts.how = play.thrown && caught ? 'INT' : 'FUMBLE'; if (caught && a > 100) { const at = aOf(this, caught.z); if (at < 100) facts.held = at; } }
    const r = { yards: why === 'incomplete' ? 0 : gained, turnover, by: c ? c.id : -1, thrown: play.thrown, t: play.t, fumble: turnover && facts.how === 'FUMBLE' }, x = c ? c.p.x : this.ballX, tried = this.trying !== null;
    judgement(this, before, facts, settle(before, facts), (n, card, wiped, note) => {
      r.why = n.score === 'SAFETY' ? 'safety' : n.score === 'TD' && c ? 'touchdown' : why; /* (they bring him down, but the ball was over the line) */ r.note = note; r.first = n.first; this.result = r;
      if (card) r.kick = card; if (wiped) r.why = 'penalty';
      if (tried && !wiped) { const T = this.box.team[o], good = n.points[0] === 2; if (!card) r.kick = { title: good ? 'Two points' : 'No good', detail: good ? 'The try is good' : 'The try fails', tone: good ? 'good' : 'bad', team: good ? o : 1 - o }; T.twoAtt++; if (good) T.twoMade++; }
      if (!tried && !wiped) { creditPlay(this, r, ev); const D = this.drive; if (D) { D.plays++; if (!turnover) D.yards += r.yards; } if (n.score === 'SAFETY') sim.emit('safety', { team: 1 - o }); if (n.score === 'TD') sim.emit('touchdown', { team: c.team, by: c.id }); }
      if (!tried && n.first) sim.emit('firstDown', {});
      this.rule(n, x, why === 'incomplete' || wiped); sim.emit('whistle', { why: r.why === 'touchdown' ? r.why : why });
    });
  }
  /** The same for a kick. c = whoever has it. */
  specialDead(why, z, c = null, ev = null) {
    if (this.phase !== 'live') return;
    const sim = this.sim, play = sim.play, sp = play.special, o = play.offTeam, a = why === 'touchback' ? Math.max(100.5, aOf(this, z)) : aOf(this, z), spot = aOf(this, play.losZ); play.dead = true; sp.stage = 'dead'; sp.meter = false; sp.endA = a;
    const pat = sp.kind === 'pat', poss = c && why !== 'good' && why !== 'miss' ? (c.team === o ? 'A' : 'B') : null;
    const before = { kind: pat ? 'try' : sp.kind, down: this.down, spot, line: spot + this.toGoYards(), from: spot - 7.5 };
    const facts = { why: why === 'touchdown' ? 'down' : why, a, poss, last: sp.touched && !sp.blocked ? 'B' : 'A', changed: sp.changed, landed: sp.landed, touched: sp.touched, blocked: sp.blocked, first: sp.first };
    const r = { why: why === 'touchdown' ? 'touchdown' : 'kick', yards: 0, by: c ? c.id : sp.good !== null ? sp.by : sp.retBy ?? sp.by, t: play.t, turnover: !!c && c.team !== o };
    const x = c ? c.p.x : sim.ball.p.x;
    judgement(this, before, facts, settle(before, facts), (n, card, wiped, note) => {
      if (!wiped) creditKick(this, sp, n, r, ev); r.kick = card || kickCard(this, sp, n, r, ev); r.note = note; if (wiped) r.why = 'penalty'; this.result = r;
      if (n.score === 'SAFETY') sim.emit('safety', { team: 1 - o }); if (n.score === 'TD' && c && !wiped) sim.emit('touchdown', { team: c.team, by: c.id });
      if (n.rekick) sp.again = true; if (pat && n.retry) n.kick = true;
      this.rule(n, wiped ? this.ballX : c ? x : sp.good !== null || n.touchback || n.foul ? 0 : x, false); sim.emit('whistle', { why: r.why });
    });
  }
  /** Write down what comes next, count the points, stop or start the clock. */
  rule(n, x, same) {
    const o = this.sim.play.offTeam, abs = (t) => (t === 'A' ? o : 1 - o), free = this.sim.play.special && isFree(this.sim.play.special.kind);
    n.t = abs(n.team); n.x = same ? this.ballX : clamp(x, -FIELD.HASH_X, FIELD.HASH_X); n.fresh = n.team === 'B' || free || n.next !== 'scrimmage' || n.turnover === 'MUFF';
    for (const i of [0, 1]) if (n.points[i]) addScore(this, abs(i ? 'B' : 'A'), n.points[i]);
    if (this.trying === null && this.drive && n.fresh && !free) this.drive.result = n.score === 'TD' && n.points[1] ? 'DEF TD' : n.score || n.turnover || (this.sim.play.special?.kind === 'punt' ? 'PUNT' : 'END');
    if (n.fresh && this.trying === null) { if (!free) this.had[o] = true; else if (n.t === o || n.score) this.had[1 - o] = true; }
    if (n.carry) this.carry = { team: abs(n.carry.by), yards: n.carry.yards };
    this.up = n; const late = lateGame(this.quarter, this.clock, this.sim.settings.quarterLen); this.clockRunning = this.trying === null && !this.untimed() && (n.clock === 'run' || n.clock === 'ready' && !late);
    this.playClock = 40; this.sinceWhistle = 0; this.setPhase('dead');
    const m = this.mark(); if (m > 0 && this.clock <= m) this.warning();
    if (this.clockRunning && n.next === 'scrimmage' && n.t === this.possession) { const d = this.down; this.down = n.down; const t = Coach.stops(this); this.down = d; if (t !== null) this.timeout(t); }
  }
  next() {
    if (this.sim.settings.practice) return this.drill();
    const n = this.up; if (this.sim.settings.quick && this.quarter > 4 && n && n.fresh && n.next !== 'try') { this.up = null; return this.shootout(this.sim.play.offTeam); }
    const last = this.quarter >= 4, lead = n && n.next === 'try' ? this.score[n.t] - this.score[1 - n.t] : 0;
    if (this.quarter >= 5 && n && (n.next !== 'try' || lead > 0) && overtimeDecided(this.score, this.had)) return this.over();
    if (this.clock <= 0 && !this.untimed() && !(n && n.untimed) && !(n && n.next === 'try' && !(last && (lead > 0 || lead < -2)))) { this.endQuarter(); if (this.phase !== 'dead') return; }
    this.up = null; this.trying = null; this.kickCalled = null; if (n) this.begin(n); else this.playCall();
  }
  /** Set up what the ruling says. Spots are yards from that team's own goal line. */
  begin(n) {
    if (this.trial?.ends(n)) return this.over(); this.possession = n.t; // (one situation instead of a game: moments.js)
    if (n.next === 'try') return this.tryPoint(n);
    if (n.next === 'kickoff' || n.next === 'safetykick') return this.freeKick(n.t, n.next, n);
    const z = (own) => this.dir * (own - 50) * YD; this.los = z(n.spot); this.first = z(Math.min(100, n.line)); this.ballX = n.x; this.down = n.down;
    if (n.fresh) this.openDrive(n.spot);
    if (!this.mine(this.possession)) {
      const k = Coach.endgame(this) || (this.down === 4 ? Coach.fourth(this) : 'go'), mode = this.plays, kick = k === 'fg' || k === 'punt';
      if (mode !== 'all') { if (kick) return tell(this, k); if (k !== 'go' || mode === 'none') return tell(this); if (!big(this.down, this.yardsToGoal())) return tell(this, null, (x) => big(x.down, x.ytg)); }
      else if (k !== 'go') return this.unusual(k);
    }
    this.playCall();
  }
  /** A kick on fourth down, a knee, a spike. */
  unusual(k) {
    if (this.sim.settings.quick && k === 'punt') { this.runoff(); return this.clock <= 0 && this.clockRunning ? this.endQuarter() : tell(this, k); }
    if (k === 'fg' || k === 'punt') { this.runoff(); return this.clock <= 0 && this.clockRunning ? this.endQuarter() : setKick(this, k === 'fg' ? 'fieldgoal' : 'punt'); }
    this.setPhase('playcall'); const p = this.sim.play; if (p.special) p.special = null; this.call.off = KNEE; this.call.flip = false; this.autoCall('D'); this.runoff(k); if (this.clock <= 0 && this.clockRunning) return this.endQuarter(); this.setPlay(); p.quick = k;
  }
  /** Taking a knee and spiking the ball: the quarterback does it alone, nobody hits anybody. */
  quick() {
    const sim = this.sim, p = sim.play, qb = sim.players[p.qb], b = sim.ball;
    if (p.quick === 'kneel') { if (!qb.ai.knee) { qb.ai.knee = true; startAct(qb, 'hold', 2); sim.emit('kneel', { by: qb.id }); } if (p.t > 0.9) this.whistle('down', p.losZ - p.dir * 0.9 * YD, qb); return; }
    if (p.t > 0.25 && !qb.ai.spiked) { qb.ai.spiked = true; startAct(qb, 'swat', 0.6); sim.emit('spike', { by: qb.id }); }
    if (p.t > 0.42 && b.state === 'held') { qb.hasBall = false; b.state = 'loose'; b.live = false; b.holder = -1; b.v.x = 0; b.v.y = -11; b.v.z = p.dir * 3; }
    if (p.t > 0.62) { p.thrown = { t: p.t, air: 0, to: -1, away: true }; this.whistle('incomplete', p.losZ); }
  }
  openDrive(own) { this.away = false; this.drive = { team: this.possession, start: own, plays: 0, yards: 0, t: 0, q: this.quarter }; this.box.drives.push(this.drive); }
  tryPoint(n) {
    this.trying = n.t; this.ballX = 0; this.down = 0; this.first = this.goalZ; const kickAt = n.retry && n.kick ? n.spot : 85, runAt = n.retry && !n.kick ? n.spot : 98;
    const one = () => { this.los = this.dir * (kickAt - 50) * YD; setKick(this, 'pat'); }, two = () => { this.los = this.dir * (runAt - 50) * YD; this.down = 1; this.playCall(); }; if (n.retry) return n.kick ? one() : two();
    if (this.sim.settings.quick) { const w = this.wants2; this.wants2 = false; if (w && this.mine(n.t)) return two(); if (!this.mine(n.t) || !Coach.wantsTwo(this)) return tell(this, 'try'); } // no stop for a kick that nearly always goes in: he may ask for two on the card
    if (!this.mine(n.t)) return Coach.wantsTwo(this) ? two() : one();
    const d = this.score[n.t] - this.score[1 - n.t], say = (x) => (x === 0 ? 'ties it' : x > 0 ? `lead by ${x}` : `trail by ${-x}`); this.setPhase('try');
    const best = Coach.wantsTwo(this); this.ask({ title: 'After the touchdown', detail: '', options: [{ id: 'one', label: 'Kick for one', detail: `33 yards, ${say(d + 1)}`, primary: !best }, { id: 'two', label: 'Go for two', detail: `One play from the 2, ${say(d + 2)}`, primary: best }], then: (id) => (id === 'two' ? two() : one()) });
  }
  /** Team t kicks the ball away: to start a half, after its own score, or after giving up a safety. */
  freeKick(t, kind, n = null) {
    this.possession = t; this.down = 0; this.trying = null; this.clockRunning = false; this.ballX = 0; this.lastFree = kind === 'safetykick' ? 'safety' : 'kickoff';
    const C = this.carry, more = C ? (C.team === t ? -C.yards : C.yards) : 0; this.carry = null; const go = (k) => { if (this.sim.settings.quick && k !== 'onside') return k === 'safetykick' ? this.takeOver(1 - t, 35) : tell(this, 'kickoff'); this.los = this.dir * ((n?.rekick ? n.spot : k === 'safetykick' ? 20 : 35) + more - 50) * YD; this.first = this.goalZ; setKick(this, k); };
    if (kind === 'kickoff' && this.mine(t) && Coach.mayOnside(this)) { this.setPhase('try'); return this.ask({ title: 'Kickoff', detail: 'You are behind late in the game.', options: [{ id: 'deep', label: 'Kick it deep', detail: 'Trust the defense', primary: !Coach.wantsOnside(this) }, { id: 'onside', label: 'Onside kick', detail: 'Ten yards, then it is anybody\'s', primary: Coach.wantsOnside(this) }], then: (id) => go(id === 'onside' ? 'onside' : 'kickoff') }); }
    go(kind === 'kickoff' && !this.mine(t) && Coach.wantsOnside(this) ? 'onside' : kind);
  }
  spotText() { const y = yardLabel(this.los); return String(y); }
}

/** The downs that decide a drive. */
const big = (down, togoal) => down >= 3 || togoal <= 20;
const PROTECTION = [
  ['base', 'Man for man', 'Five on their four. The back checks, then leaves.'], ['left', 'Slide left', 'The line shifts left. The back has the right edge.'], ['right', 'Slide right', 'The line shifts right. The back has the left edge.'],
  ['back', 'Keep the back in', 'Six blockers, four routes.'], ['max', 'Max protect', 'Back and tight end stay. Three routes, plenty of time.'], ['free', 'Empty it', 'Everybody out. Throw hot if they bring more.'],
];
const TRIPS = [
  ['poach', 'Poach the crosser', 'The far safety takes whoever comes across. Their lone man is one on one.'], ['bracket', 'Double the lone man', 'Corner under him, safety over him. Three against three on the other side.'], ['two', 'Cover 2 on the lone side', 'Corner in the flat, safety deep. Good against the quick throw.'],
];
const COVERAGE = [
  ['base', 'As called', 'Depth and leverage from the call.'], ['press', 'Press', 'Hands on them at the line. Beaten early means beaten deep.'], ['off', 'Play off', 'Eight yards of cushion. Gives up the quick game.'],
  ['over', 'Stay on top', 'Nobody gets deep. The comeback is open.'], ['under', 'Jump the short throw', 'Sit in front of them. Dangerous against a double move.'],
];

/** Share of kicks that go through from this distance. */
export const kickChance = (dist) => fieldGoalChance(dist);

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
