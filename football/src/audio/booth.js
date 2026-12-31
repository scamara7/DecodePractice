// The booth: decides whether to talk, who talks and what he says. Pure, so that tests and tools/audio/talk.mjs can listen
// to a whole game without a page. It has its own small random numbers and never touches those of the simulation.
import { Watch, call as man } from './booth/watch.js';
import { CALLS, KICKS, FLAGS, LIVE } from './booth/calls.js';
import { WHY, SCENES } from './booth/why.js';
import { Aloud } from './booth/aloud.js';
import { FOULS } from '../football/penalties.js';
import { rowOf } from '../football/stats.js';
import { overall, rosterOf } from '../football/roster.js';
import { YD } from '../core/units.js';
import { num, nth, cap, clockWords, times, spot } from './booth/words.js';

const BROKEN = /undefined|NaN|null|\[object|  |\.\.| \.|, ,|the the /;
/** How long a sentence takes to say, in seconds. */
export const saying = (text) => 0.35 + text.length / 15.5;

export class Booth {
  constructor(seed = 1) { this.seed = seed >>> 0 || 1; this.t = 0; this.queue = []; this.watch = new Watch(); this.log = null; this.past = false; this.pace = 99; this.aloud = null; this.busy = 0; this.sky = {}; /* { time, weather } of the evening, from whoever builds the stadium */ this.reset(null); }
  rnd() { let x = (this.seed = (this.seed + 0x6d2b79f5) >>> 0); x = Math.imul(x ^ (x >>> 15), x | 1); x ^= x + Math.imul(x ^ (x >>> 7), x | 61); return ((x ^ (x >>> 14)) >>> 0) / 4294967296; }
  /** A new game: forget everything except the lines used lately. */
  reset(game) {
    this.game = game; this.queue.length = 0; this.said = this.said || new Map(); this.rules = new Map(); this.n = 0; this.phase = ''; this.done = true; this.lead = -1; this.driveSeen = null; this.quietB = 0; this.last = ''; this.opened = false; this.closed = false; this.live = { deep: false, open: false, gone: false, t: -9 }; this.noted = new Set(); this.heard = new Map(); this.deepAt = -9; this.whistleAt = -1; this.pace = 99; this.linedAt = -1; this.room = [2.2, 2.2];
    this.aloud?.reset(); this.mem = { pair: new Map(), pd: new Map(), drops: new Map(), streak: [0, 0], cold: [0, 0], calls: [new Map(), new Map()] };
  }

  clock(dt) { this.t += dt; }
  /** Two recorded men can be heard: from now on only what they have said is said (booth/aloud.js). voice.seconds(clip), or null when nobody hears them. */
  speak(voice) { if (!voice !== !this.aloud) { this.aloud = voice ? new Aloud(this, voice) : null; this.queue.length = 0; } }

  // ---- speaking --------------------------------------------------------------------------------------------------------
  /** pri 3 = now, it interrupts; 2 = the call; 1 = everything that can wait or be left out. past: it is about the play that is over. */
  say(who, text, pri, delay = 0, life = 4, clips = null, running = false) { if (!text || BROKEN.test(text)) return false; this.queue.push({ who, text, pri, clips, running, past: this.past, at: this.t + delay, die: this.t + delay + life }); return true; }
  /** Does somebody still have to say what has just happened? */
  get calls() { for (const q of this.queue) if (q.pri >= 2 && q.at < this.t + 0.3) return true; return false; }
  /** The next sentence that is due, or null. busy = the priority of what is being said now, 0 = nothing. least: nothing that matters less. */
  next(busy = 0, least = 0) {
    let best = -1; const q = this.queue;
    for (let i = q.length - 1; i >= 0; i--) if (this.t > q[i].die) q.splice(i, 1);
    for (let i = 0; i < q.length; i++) if (this.t >= q[i].at && q[i].pri >= least && (busy === 0 || q[i].pri > busy && q[i].pri > 2) && (best < 0 || q[i].pri > q[best].pri)) best = i;
    return best < 0 ? null : q.splice(best, 1)[0];
  }
  drop(pri) { for (let i = this.queue.length - 1; i >= 0; i--) if (this.queue[i].pri <= pri) this.queue.splice(i, 1); }
  /** They line up for the next one: what was left to say about the last play is not said any more. */
  turnPage() { for (let i = this.queue.length - 1; i >= 0; i--) if (this.queue[i].past) this.queue.splice(i, 1); }

  /** Heaviest rule that fits, a rule heard lately counts less, and one with nothing new to say in this game a good deal less; of its lines the one heard least. Returns { text, weight, rule }. */
  choose(rules, args, floor = 0) {
    let best = null, top = floor;
    for (const [name, weight, when, lines] of rules) {
      let fits = false; try { fits = when(...args); } catch { fits = false; } if (!fits) continue;
      const seen = this.rules.get(name), tired = seen === undefined ? 0 : Math.max(0, 18 - (this.n - seen) * 1.4), w = weight - tired - (seen !== undefined && weight < 90 && this.stale(name, lines, args) ? 9 : 0); if (w > top) { top = w; best = [name, weight, lines]; }
    }
    if (!best) return null; const text = this.vary(best[0], best[2](...args)); return text ? { text, weight: best[1], rule: best[0] } : null;
  }
  /** Has every line of this rule been heard in the last forty plays of this game? */
  stale(name, lines, args) { const L = lines(...args); for (let i = 0; i < L.length; i++) { const at = this.heard.get(name + i); if (at === undefined || this.n - at > 40) return false; } return true; }
  vary(name, lines) {
    let k = -1, low = 1e9; for (let i = 0; i < lines.length; i++) { const x = lines[i]; if (typeof x === 'string' && BROKEN.test(x)) continue; const s = (this.said.get(name + i) || 0) + this.rnd() * 0.9 + (this.heard.has(name + i) ? 1.5 : 0); if (s < low) { low = s; k = i; } }
    if (k < 0) return ''; this.said.set(name + k, (this.said.get(name + k) || 0) + 1); this.heard.set(name + k, this.n); this.rules.set(name, this.n); return lines[k];
  }
  /** room: only what can be said in so many seconds, or nothing. */
  scene(name, x, delay = 0, life = 5, pri = 1, room = 99) { const all = SCENES[name](x), s = this.vary('scene.' + name, room > 20 ? all : all.map((l) => (delay + l.reduce((n, [, w]) => n + saying(w), 0) < room ? l : 'NaN'))); if (!s) return; let d = delay; for (const [who, text] of s) { if (this.say(who, text, pri, d, life + (d - delay))) d += saying(text) + 0.25; } }

  // ---- watching --------------------------------------------------------------------------------------------------------
  /** Once per tick of the simulation, with the events of that tick. */
  tick(sim, events) {
    const g = sim.game; if (sim.settings.practice) return; if (g.box !== this.game) this.reset(g.box); this.sim = sim; const w = this.watch;
    for (const e of events) { w.event(e, sim); if (this.aloud) this.aloud.event(e, sim); else if (g.phase === 'live' || e.type === 'snap') this.onLive(e, sim); this.onGame(e, sim); }
    if (g.phase === 'live') { w.tick(sim); if (this.aloud) this.aloud.runs(sim); else this.running(sim); }
    if (g.phase !== this.phase) { this.phase = g.phase; this.onPhase(sim); }
    if (!this.done && g.phase !== 'live' && g.result) { this.done = true; this.whistleAt = this.t; this.past = true; this.after(sim); this.past = false; }
  }
  onPhase(sim) {
    const g = sim.game;
    if (g.phase === 'live') { const o = sim.play.offTeam; if (this.linedAt >= 0 && !sim.play.special) this.room[o] = this.room[o] * 0.5 + Math.min(6, this.t - this.linedAt) * 0.5; this.linedAt = -1; if (this.done && (!this.watch.snap || this.watch.snap.t < sim.t - 0.05)) this.watch.start(sim); this.done = false; this.drop(this.aloud ? 3 : 1); this.live.deep = this.live.open = this.live.gone = this.live.ret = false; }
    else if (!this.opened && g.phase !== 'final') { if (this.aloud || g.box.plays.length === 0) this.open(sim); this.opened = true; } else if (g.phase === 'presnap') { this.turnPage(); if (this.whistleAt >= 0 && sim.settings.user != null) this.pace = Math.min(this.pace, 12) * 0.6 + (this.t - this.whistleAt) * 0.4; this.whistleAt = -1; this.linedAt = this.t; this.before(sim); } else if (g.phase === 'final' && !this.closed) this.close(sim);
  }
  open(sim) {
    this.opened = true; if (this.aloud) return this.aloud.scene('open', sim); const [h, a] = sim.teams, men = rosterOf(h).men, star = men.reduce((b, m) => (/QB|HB|WR|TE|DE|MLB|CB/.test(m.pos) && overall(m) > overall(b) ? m : b), men[0]), night = (this.sky.time || 'night') !== 'day';
    this.scene('open', { stadium: h.stadium, home: h.city, away: a.city, Hn: h.nick, An: a.nick, star: star.last, styleH: `You know what you get from ${h.city}. ${h.style}.`, hello: night ? 'Good evening from' : 'Welcome to', lights: night ? 'Under the lights in' : 'Kickoff is close in' }, 0.8, 8);
  }
  onLive(e, sim) {
    const P = sim.players, p = sim.play, L = this.live, now = (kind, x, life = 0.5, delay = 0) => { if (this.t - L.t < 0.9 && kind !== 'loose' && kind !== 'int') return; L.t = this.t; this.say('A', this.vary('live.' + kind, LIVE[kind](x)), 3, delay, life); };
    if (e.type === 'throw' && e.to >= 0) { const th = this.watch.throwing; if (th && (e.dist || 0) / YD > 24) { L.deep = true; if (this.n - this.deepAt < 4 && this.rnd() < 0.7) return; this.deepAt = this.n; now('deep', { Q: man(sim, P[e.by]), T: man(sim, P[e.to]) }); } }
    else if (e.type === 'catch' && L.deep) now('deepCaught', { R: man(sim, P[e.by]) });
    else if (e.type === 'intercept') now('int', { R: man(sim, P[e.by]) }); else if (e.type === 'fumble') now('loose', {}); else if (e.type === 'blocked') now('block', {});
    else if (e.type === 'kick' && p.special && p.special.kind === 'fieldgoal' && p.special.dist >= 38) now('fgUp', { K: man(sim, P[p.special.by]), dist: Math.round(p.special.dist) });
  }
  /** A man in the open field. */
  running(sim) {
    const p = sim.play, L = this.live, c = sim.carrier(); if (!c || !c.ai.runner || L.gone) return; const d = c.team === p.offTeam ? p.dir : -p.dir, gain = c.team === p.offTeam ? (c.p.z - p.losZ) * d / YD : 0, left = 50 - c.p.z * d / YD; if (left < 6) return;
    if (p.special) { if (!L.ret && c.team !== p.offTeam && p.special.retFrom === undefined && 50 + c.p.z * d / YD > 34) { L.ret = true; L.t = this.t; this.say('A', this.vary('live.ret', LIVE.ret({ R: man(sim, c) })), 3, 0, 0.5); } }
    if (gain < 12 && !(c.team !== p.offTeam) || left > 45) return; if (L.open && this.t - L.t < 1.1) return;
    let ahead = 0, close = 99; for (const q of sim.players) { if (q.team === c.team || q.state !== 'up') continue; const z = (q.p.z - c.p.z) * d; close = Math.min(close, Math.hypot(q.p.x - c.p.x, z)); if (z > -1.6) ahead++; }
    if (!ahead && close > 3.4 && this.watch.top > 15 && left < close * (c.team === p.offTeam ? 9 : 6)) { L.gone = true; L.t = this.t; this.say('A', this.vary('live.gone', LIVE.gone({ R: man(sim, c) })), 3, 0, 0.5); }
    else if (!L.open && gain >= 12 && ahead <= 2 && close > 2.2) { L.open = true; L.t = this.t; this.say('A', this.vary('live.open', LIVE.open({ R: man(sim, c), wide: this.watch.wide > 14 })), 3, 0, 0.5); }
  }
  onGame(e, sim) {
    const g = sim.game, T = sim.teams, q = e.quarter, kind = e.type === 'twoMinute' ? 'two' : e.type === 'timeout' ? 'timeout' : e.type !== 'quarterEnd' ? '' : q >= 4 && g.score[0] === g.score[1] ? 'ot' : q === 2 ? 'half' : q === 1 || q === 3 ? 'quarter' : ''; if (!kind) return; if (this.aloud) return this.aloud.scene(kind, sim);
    if (kind === 'two') this.scene('two', { score: this.score(sim), note2: this.stops(sim) }, 0.6, 5); else if (kind === 'timeout') this.scene(e.ice ? 'ice' : 'timeout', { T: T[e.team].city, clock: clockWords(g.clock) }, 0.4, 4);
    else this.scene(kind, { q, score: this.score(sim), stadium: T[0].stadium, note: this.note(sim) }, kind === 'ot' ? 0.6 : 0.8, kind === 'half' ? 8 : kind === 'quarter' ? 6 : 5);
  }
  score(sim) { const S = sim.game.score, a = S[0] >= S[1] ? 0 : 1; return S[0] === S[1] ? S[0] ? `${num(S[0])} all` : 'no score' : `${sim.teams[a].city} ${S[a]}, ${sim.teams[1 - a].city} ${S[1 - a]}`; }
  stops(sim) { const g = sim.game, S = g.score, b = S[0] === S[1] ? g.possession : S[0] < S[1] ? 0 : 1, n = g.timeouts[b]; return `${sim.teams[b].city} has ${n ? `${num(n)} timeout${n === 1 ? '' : 's'}` : 'no timeouts'}. ${n ? 'That is plenty if they are careful.' : 'The sideline is the only friend they have.'}`; }

  /** The men who line up, before the snap. They take as long as they took the last few times, and he has to be done by then. */
  before(sim) {
    if (this.aloud) return this.aloud.lineUp(sim, this.room[sim.play.offTeam] + 0.2); const g = sim.game, p = sim.play, o = p.offTeam, T = sim.teams; if (p.special || p.quick || g.trying !== null || sim.settings.fast && !this.log) return; const tg = Math.max(1, Math.round(g.toGoYards())), goal = Math.abs(g.first) >= 45.7;
    if (g.drive && g.drive !== this.driveSeen) { this.driveSeen = g.drive; if (this.rnd() < 0.7) return this.drive(sim, g.drive); return; }
    const room = this.room[o] + 0.3; if (g.down === 4) return this.scene('fourth', { tg: goal ? 'goal' : num(tg) }, 0.1, 2.5, 1, room);
    if (g.down === 3 && o === 1 && g.quarter >= 2 && tg >= 3 && this.rnd() < 0.22) return this.scene('thirdHome', { next: `third and ${goal ? 'goal' : num(tg)}` }, 0.2, 1.5, 1, room);
    if (g.down === 1 && goal && !this.noted.has(g.drive) && this.rnd() < 0.6) { this.noted.add(g.drive); this.scene('goal', { O: T[o].city, ten: tg <= 10 }, 0.1, 1.5, 1, room); }
  }
  drive(sim, D) {
    const g = sim.game, o = D.team, T = sim.teams, box = g.box, d = g.score[o] - g.score[1 - o], qb = sim.players[sim.play.qb], r = rowOf(box, qb), mine = box.drives.filter((x) => x.team === o && x !== D), prev = mine[mine.length - 1], t = box.team[o]; let back = null; for (const m of box.players.values()) if (m.team === o && m.car >= 7 && m.rushYds / m.car >= 5 && (!back || m.rushYds > back.yds)) back = { name: m.name.split(' ').slice(1).join(' '), car: m.car, yds: Math.round(m.rushYds) };
    const late = g.quarter >= 4, sit = d === 0 ? (g.score[0] ? 'It is tied.' : 'No score yet.') : d > 0 ? `They lead by ${num(d)}.` : `They trail by ${num(-d)}.`, how = { TD: 'a touchdown', FG: 'a field goal', PUNT: 'a punt', MISS: 'a missed field goal', INT: 'an interception', FUMBLE: 'a fumble', DOWNS: 'a stop on fourth down' }[prev && prev.result], w = g.quarter < 5 && late && d < 0 && g.clock < sim.settings.quarterLen * 0.5;
    this.scene('drive', {
      O: T[o].city, On: T[o].nick, D: T[1 - o].city, n: mine.length + 1, half: g.quarter === 3 && mine.every((x) => x.q < 3), tied: d === 0, spot: D.start < 49.5 ? `their own ${Math.max(1, Math.round(D.start))}` : spot(D.start, T[o].city, T[1 - o].city), sit, last: how ? `Last time it was ${num(prev.plays)} play${prev.plays === 1 ? '' : 's'} and ${how}.` : '', Q: man(sim, qb), qb: r.att >= 6 ? `${r.cmp} of ${r.att} for ${Math.round(r.passYds)}` : '', turnovers: (t.ints || 0) + (t.fumblesLost || 0), back,
      short: D.start >= 55 && !late, need: w ? (-d > 8 ? `They need two scores, and there are ${clockWords(g.clock)} left. No more walking to the line.` : -d > 3 ? `Down ${num(-d)}. ${-d === 8 ? 'A touchdown and two gets them level' : -d === 7 ? 'A touchdown and the kick ties it' : 'A field goal does not do it, they need the end zone'}.` : `${cap(num(-d))} down, so they are playing for field goal range.`) : '',
    }, 0.1, 3, 1, this.room[o] + 0.3);
  }

  // ---- the whistle -----------------------------------------------------------------------------------------------------
  after(sim) {
    const g = sim.game, w = this.watch, r = g.result; this.n++; if (this.aloud) this.queue = this.queue.filter((q) => q.pri > 3 && !q.running); else this.drop(3); if (!w.snap && r.why !== 'penalty') return; if (r.why === 'penalty') return this.aloud ? undefined : this.flag(sim, true);
    const c = w.context(sim, this.mem); if (!c) return; c.s.dur = sim.play.thrown ? sim.play.thrown.t : r.t || 0; const p = g.lastFlag, wiped = w.flag && r.kick && r.kick.tone === 'flag';
    if (wiped) { this.remember(c, true); return this.aloud ? undefined : this.flag(sim, false); } this.remember(c, false); if (this.aloud) return this.aloud.after(sim, c);
    let call = null, why = null; const loud = c.td || c.turn || c.sack || c.stop4 || c.conv || Math.abs(c.y) >= 12;
    if (c.special) call = this.kicked(sim, c); else {
      call = this.choose(CALLS, [c]); if (c.quick && c.quick !== 'kneel' && c.quick !== 'spike') call = null;
      if (!c.quick && !c.trying) why = this.choose(WHY, [c], 30);
    }
    let speakB = false; if (why) { const p1 = why.weight >= 75 ? 0.92 : why.weight >= 60 ? 0.62 : 0.4; speakB = this.rnd() < p1 * (this.quietB >= 2 ? 1.35 : 1) * (this.talked ? 0.72 : 1) * (loud ? 1.15 : 1); }
    const dull = call && !speakB && call.weight < 53 && this.rnd() < 0.36; let d = c.td || c.turn ? 0.75 : 0.3;
    if (call && !dull) {
      const lead = c.lead >= 0 && this.lead !== c.lead && (this.lead >= 0 || c.total > 8); if (c.special && lead && !/\d, /.test(call.text) && /good|point/i.test(call.text) && !/no good/.test(call.text)) call.text += ` ${c.L} leads.`;
      this.say('A', call.text, 2, d, 3); d += saying(call.text) + 0.25;
    }
    if (c.special) this.lead = c.lead >= 0 ? c.lead : this.lead;
    if (w.flag && p) { const f = FOULS[p.foul]; this.say('A', this.vary('flag.declined', FLAGS.declined(c, man(sim, sim.players[p.who]), '', f ? f.name : 'The foul')), 2, d, 3); return; }
    if (speakB && d + saying(why.text) > this.pace + 1.2) speakB = false; // a player in a hurry: the second man would still be talking at the snap
    if (speakB) { this.say('B', why.text, 1, d, 4); this.quietB = 0; this.talked = true; return; }
    this.quietB++; this.talked = false;
  }
  /** What the next plays will be measured against. */
  remember(c, wiped) {
    const M = this.mem, o = c.o; if (wiped || c.special || c.trying || c.quick) return;
    if (c.comp && c.C) { const k = c.R + '|' + c.C, p = M.pair.get(k) || { n: 0, y: 0 }; p.n++; p.y += c.r.yards; M.pair.set(k, p); c.pair = p; }
    if (c.B) { const p = M.pd.get(c.B) || { n: 0 }; p.n++; M.pd.set(c.B, p); c.pd = p; }
    if (c.dropped) { c.drops = (M.drops.get(c.T) || 0) + 1; M.drops.set(c.T, c.drops); }
    if (c.comp) { M.streak[o]++; M.cold[o] = 0; } else if (c.pass) { M.streak[o] = 0; M.cold[o]++; } c.row_ = M.streak[o]; c.cold = M.cold[o];
    const n = (M.calls[o].get(c.play) || 0) + 1; M.calls[o].set(c.play, n); c.again = n; const b = c.beat[c.beat.length - 1]; c.beatBy = b ? man(c.sim, c.sim.players[b.by]) : ''; c.beatOn = b ? man(c.sim, c.sim.players[b.on]) : '';
  }
  kicked(sim, c) {
    const sp = sim.play.special, P = sim.players, back = sp.changed && sp.retBy !== undefined && !sp.fair ? Math.round(sp.retFrom - sp.endA) : 0; sp.dist = Math.round(sp.dist || 0);
    return this.choose(KICKS, [c, sp, sp.by >= 0 && P[sp.by] ? man(sim, P[sp.by]) : 'The kicker', sp.blockBy >= 0 && P[sp.blockBy] ? man(sim, P[sp.blockBy]) : 'Somebody', back, sp.retBy !== undefined && P[sp.retBy] ? man(sim, P[sp.retBy]) : '']);
  }
  flag(sim, dead) {
    const g = sim.game, p = g.lastFlag; if (!p) return; const who = man(sim, sim.players[p.who]), T = sim.teams[p.team].city, f = FOULS[p.foul], x = {}; const text = this.vary('flag.' + p.foul, (FLAGS[p.foul] || FLAGS.other)(x, who, T, f ? f.name : 'Penalty')); this.say('A', text, 2, dead ? 0.5 : 0.9, 4);
    const up = g.up; if (up && up.next === 'scrimmage' && this.rnd() < 0.5) this.say('A', `${cap(nth(up.down))} and ${up.line >= 99.9 ? 'goal' : num(Math.max(1, up.line - up.spot))} now.`, 1, saying(text) + 1.1, 3);
  }

  // ---- the numbers of the day --------------------------------------------------------------------------------------------
  note(sim) {
    const box = sim.game.box, T = sim.teams, S = sim.game.score, out = [], nm = (m) => m.name.split(' ').slice(1).join(' '), w = S[0] === S[1] ? -1 : S[0] > S[1] ? 0 : 1; const add = (w_, s) => out.push([w_ + this.rnd() * 6 - (this.noted.has(s.slice(0, 14)) ? 8 : 0), s]);
    for (const m of box.players.values()) {
      const win = m.team === w ? 4 : 0; if (m.car >= 5 && m.rushYds >= 35) add(m.rushYds / 9 + win, `${nm(m)} has ${Math.round(m.rushYds)} yards on ${m.car} carries. ${m.rushYds / m.car >= 5 ? 'They have not been able to stop him.' : 'Nothing easy, all of it earned.'}`);
      if (m.recYds >= 40) add(m.recYds / 9 + win, `${cap(num(m.rec))} catch${m.rec === 1 ? '' : 'es'} for ${Math.round(m.recYds)} from ${nm(m)}. ${m.team === w ? 'He has been the difference.' : 'He has done his part.'}`);
      if (m.sack >= 2) add(12 + m.sack * 3 + win, `${nm(m)} has ${num(m.sack)} sacks. ${T[1 - m.team].city} has not found anyone who can block him.`); if (m.pick >= 1) add(10 + win + m.pick * 4, m.pick > 1 ? `${nm(m)} has ${num(m.pick)} interceptions. That will do.` : `I keep coming back to the interception by ${nm(m)}. Plays like that move a game.`);
      if (m.att >= 8) add(m.passYds / 26 + win + m.passTD * 2, `${nm(m)}, ${m.cmp} of ${m.att} for ${Math.round(m.passYds)}${m.passTD ? ` and ${num(m.passTD)} touchdown${m.passTD === 1 ? '' : 's'}` : ''}. ${m.int >= 2 ? 'But the interceptions hurt.' : m.cmp / m.att >= 0.65 ? 'He has been in charge.' : 'He has had to work for it.'}`);
    }
    for (const o of [0, 1]) { const t = box.team[o], n = (t.ints || 0) + (t.fumblesLost || 0); if (n >= 2) add(11 + n * 3, `${T[o].city} has turned it over ${times(n)}. ${o === w ? 'They are winning in spite of themselves.' : 'You cannot give a team the ball like that.'}`); if (t.third >= 5 && t.thirdConv / t.third < 0.25) add(9, `Look at third down for ${T[o].city}: ${t.thirdConv ? num(t.thirdConv) : 'none'} of ${num(t.third)}. That is where drives go to die.`); }
    if (!out.length) return 'Two defenses feeling each other out. Somebody will have to take a chance.'; out.sort((a, b) => b[0] - a[0]); this.noted.add(out[0][1].slice(0, 14)); return out[0][1];
  }
  close(sim) { this.closed = true; if (this.aloud) return this.aloud.scene('final', sim); this.drop(3); const S = sim.game.score, T = sim.teams, w = S[0] > S[1] ? 0 : 1, x = { score: this.score(sim), stadium: T[0].stadium, note: this.note(sim), W: T[w].city }; this.scene(Math.abs(S[0] - S[1]) <= 7 && S[0] !== S[1] ? 'finalClose' : 'final', x, 1.2, 8); }
}
