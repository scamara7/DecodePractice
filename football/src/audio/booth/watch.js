// What the booth sees. Watches one play from the snap to the whistle and writes down only things that really happened,
// so that every sentence built on it is true. Pure: no clock, no page, no random numbers.
import { YD, toMph } from '../../core/units.js';
import { rowOf } from '../../football/stats.js';
import { num, yards, spot, route, NTH, poss } from './words.js';

/** What to call a man: his last name, with the first when somebody else out there has the same one. */
export const call = (sim, e) => (e ? (e.slot !== 'QB' && sim.players.some((q) => q !== e && q.last === e.last) ? `${e.first} ${e.last}` : e.last) : '');
const hyp = Math.hypot;

export class Watch {
  constructor() { this.clear(); }
  clear() {
    this.snap = null; this.throwing = null; this.caught = null; this.picked = null; this.broken = []; this.moves = []; this.missed = 0; this.hit = null; this.qbHit = null; this.beat = []; this.tackle = null; this.drop = -1; this.breakup = -1; this.fumble = null; this.recovered = -1; this.sack = null; this.out = false; this.contact = null;
    this.top = 0; this.handoff = false; this.flag = null; this.stiff = false; this.firstHit = null; this.post = false; this.blocked = -1; this.wide = 0; this.press = 0; this.left = false; this.quick = null; this.fg = null;
  }
  /** The situation when the ball is snapped. */
  start(sim) {
    const g = sim.game, p = sim.play, d = p.dir; this.clear(); const o = p.offTeam, box = sim.players.filter((e) => e.side === 'D' && Math.abs(e.p.x - p.ballX) < 7.5 && (e.p.z - p.losZ) * d < 7.5 * 0.9144 && (e.p.z - p.losZ) * d > 0).length;
    this.snap = { t: sim.t, down: g.down, toGo: Math.max(1, Math.round(g.toGoYards())), goal: Math.abs(g.first) >= 45.7, own: 50 + p.losZ * d / YD, q: g.quarter, clock: g.clock, score: [...g.score], off: o, off_: p.off, def_: p.def, box, rush: p.special ? 0 : sim.players.filter((e) => e.side === 'D' && e.assign && e.assign.do === 'rush').length, trying: g.trying !== null && g.trying !== undefined, qb: p.qb, special: p.special ? p.special.kind : null, quick: p.quick || null };
  }
  tick(sim) {
    const p = sim.play; if (!this.snap) return; const c = sim.carrier();
    if (c && c.id === p.qb && !p.thrown) { const u = Math.abs(c.p.x - p.ballX) / YD; if (u > 5 && !p.special) this.left = true; this.press = Math.max(this.press * 0.985, p.pressure || 0); }
    if (c && c.ai.runner) { const v = toMph(hyp(c.v.x, c.v.z)); if (v > this.top) this.top = v; this.wide = Math.max(this.wide, Math.abs(c.p.x - p.ballX) / YD); }
  }
  at(sim, z) { return (z - sim.play.losZ) * sim.play.dir / YD; }
  near(sim, e, team) { let b = null, D = 99; for (const q of sim.players) { if (q.team === team || q.state !== 'up') continue; const d = hyp(q.p.x - e.p.x, q.p.z - e.p.z); if (d < D) { D = d; b = q; } } return { man: b, yd: Math.max(0, D / YD - 0.4) }; }
  event(e, sim) {
    const P = sim.players, play = sim.play;
    switch (e.type) {
      case 'snap': this.start(sim); break;
      case 'handoff': this.handoff = true; break;
      case 'throw': {
        const qb = P[e.by], to = e.to >= 0 ? P[e.to] : null, th = { t: play.t, to: e.to, away: !!e.away || e.to < 0, mph: toMph(e.speed || 0), press: play.pressure || 0, moving: hyp(qb.v.x, qb.v.z) > 2.4, out: this.left, rest: [] };
        if (to) { const n = this.near(sim, to, to.team); th.sep = n.yd; th.by = n.man ? n.man.id : -1; th.route = to.ai.routeName; th.depth = this.at(sim, to.p.z); }
        for (const id of play.reads || []) if (id !== e.to && P[id]) { const n = this.near(sim, P[id], P[id].team); th.rest.push({ id, sep: n.yd, depth: this.at(sim, P[id].p.z) }); } this.throwing = th; break;
      }
      case 'catch': case 'intercept': { const c = P[e.by], n = this.near(sim, c, c.team), r = { by: e.by, sep: n.yd, man: n.man ? n.man.id : -1, contested: !!e.contested, depth: this.at(sim, c.p.z), t: play.t }; if (e.type === 'catch') { if (!this.caught) this.caught = r; } else this.picked = r; break; }
      case 'breakTackle': this.broken.push({ by: e.by, from: e.from }); break;
      case 'miss': this.missed++; break;
      case 'juke': case 'spin': case 'hurdle': this.moves.push({ by: e.by, kind: e.type }); break;
      case 'stiffarm': this.stiff = true; break;
      case 'beat': if (this.beat.length < 12) this.beat.push({ by: e.by, on: e.on, move: e.move, t: play.t }); break;
      case 'hit': {
        const c = sim.carrier(), on = c && (e.a === c.id || e.b === c.id); if (on && c.ai.runner && this.contact === null) this.contact = this.at(sim, c.p.z);
        if (c && c.id === play.qb && !c.ai.runner && on) this.qbHit = { by: e.a, t: play.t }; if (!this.hit || e.impulse > this.hit.v) this.hit = { v: e.impulse, by: e.a, on: e.b, lb: e.force || 0 }; break;
      }
      case 'tackle': this.tackle = e; break; case 'drop': this.drop = e.by; break; case 'breakup': this.breakup = e.by; break; case 'fumble': this.fumble = e; break; case 'recover': this.recovered = e.by; break; case 'sack': this.sack = e; break;
      case 'outOfBounds': this.out = true; break; case 'flag': this.flag = e; break; case 'post': this.post = true; break; case 'blocked': this.blocked = e.by; break; case 'fieldgoal': this.fg = e; break;
    }
  }

  /** Everything the lines may talk about, once the ball is dead. Names are last names, numbers are whole yards. */
  context(sim, M) {
    const g = sim.game, r = g.result, s = this.snap, play = sim.play, P = sim.players; if (!r || !s) return null;
    const o = s.off, d = 1 - o, T = sim.teams, th = r.thrown || null, by = r.by >= 0 ? P[r.by] : null, qb = P[s.qb], name = (id) => (id >= 0 && P[id] ? call(sim, P[id]) : ''), y = Math.round(r.yards), up = g.up || null, box = g.box;
    const c = { sim, g, r, s, M, w: this, o, d, O: T[o].city, D: T[d].city, On: T[o].nick, Dn: T[d].nick, y, Y: yards(y), yn: num(y), down: s.down, toGo: s.toGo, goal: s.goal, q: s.q, clock: g.clock, own: s.own, red: 100 - s.own <= 20, trying: s.trying };
    c.off = s.off_; c.def = s.def_; c.play = c.off?.name || ''; c.cov = c.def?.name || ''; c.run = c.off?.kind === 'run'; c.special = s.special; c.quick = s.quick; c.group = c.off?.group || ''; c.man = c.def?.group === 'Man' || c.def?.group === 'Pressure'; c.zone = c.def?.group === 'Zone'; c.pa = !!c.off?.pa; c.screen = !!c.off?.screen; c.deep2 = c.def?.shell === 2; c.blitz = s.rush >= 5; c.rush = s.rush; c.box = s.box;
    c.Q = call(sim, qb); c.qb = qb; c.by = by; c.R = call(sim, by); c.first = !!r.first; c.td = r.why === 'touchdown'; c.safety = r.why === 'safety'; c.turn = !!r.turnover; c.int = c.turn && !!this.picked; c.fum = c.turn && !c.int; c.penalty = r.why === 'penalty'; c.kick = r.kick || null; c.out = this.out;
    c.sack = !!this.sack && !c.penalty; c.S = c.sack ? name(this.sack.by) : ''; c.pass = !!th; c.away = !!th && th.away; c.inc = r.why === 'incomplete' && !c.away; c.comp = !!th && r.why !== 'incomplete' && !c.turn && !c.penalty; c.scramble = !th && !c.run && !c.sack && by === qb && !c.quick && !c.special; c.keep = false;
    const tk = this.tackle && this.tackle.by >= 0 && by && P[this.tackle.by].team !== by.team ? P[this.tackle.by] : null; c.K = call(sim, tk); c.tk = tk; c.solo = !!tk;
    const t = this.throwing; c.T = th && !c.away ? name(th.to) : ''; c.to = th && th.to >= 0 ? P[th.to] : null; c.route = c.to ? route(t?.route) : ''; c.sep = t?.sep; c.N = t && t.by >= 0 ? name(t.by) : ''; c.ttt = th ? th.t : 0; c.air = Math.max(0, Math.round((this.caught && c.comp ? this.caught.depth : t?.depth) || 0)); c.yac = c.comp ? Math.max(0, y - Math.round(this.caught?.depth ?? y)) : 0; c.contested = !!this.caught?.contested; c.C = this.caught && this.caught.man >= 0 ? name(this.caught.man) : ''; c.csep = this.caught?.sep;
    c.press = t ? t.press : this.press; c.moving = !!t?.moving; c.outside = !!t?.out || this.left; c.mph = t ? Math.round(t.mph) : 0; c.B = this.breakup >= 0 ? name(this.breakup) : ''; c.dropped = this.drop >= 0; c.top = Math.round(this.top); c.wide = c.run && /outsideZone|toss/.test(c.off.scheme || '') ? Math.max(7, this.wide) : this.wide; c.missed = this.missed;
    c.broke = this.broken.filter((b) => by && b.by === by.id); c.brokeFrom = c.broke.length ? name(c.broke[c.broke.length - 1].from) : ''; c.move = by ? this.moves.filter((m) => m.by === by.id).pop()?.kind || '' : ''; c.contact = this.contact; c.after = this.contact !== null && c.run ? Math.max(0, Math.round(r.yards - Math.max(0, this.contact))) : 0; c.stiff = this.stiff; c.hitV = this.hit ? this.hit.v : 0; c.H = this.hit ? name(this.hit.by) : ''; c.hitOnBall = this.hit && by && this.hit.on === by.id;
    c.beat = this.beat.filter((b) => b.t < (th ? th.t : play.t) && P[b.by].side === 'D'); c.sackBeat = c.sack ? this.beat.filter((b) => b.by === this.sack.by).pop() : null; c.BO = c.sackBeat ? name(c.sackBeat.on) : '';
    if (t) { const open = t.rest.filter((x) => x.sep > 3 && x.sep > (t.sep ?? 9) + 1.8 && x.depth > 2).sort((a, b) => b.sep - a.sep)[0]; c.X = open ? name(open.id) : ''; c.xsep = open ? open.sep : 0; } else { c.X = ''; c.xsep = 0; }
    // what comes next
    if (up && up.next === 'scrimmage') { c.nt = up.t; c.nspot = up.spot; c.nd = up.down; c.ntg = Math.max(1, Math.round(up.line - up.spot)); c.ngoal = up.line >= 99.9; c.spot = spot(up.spot, T[up.t].city, T[1 - up.t].city); c.next = `${NTH[up.down]} and ${c.ngoal ? 'goal' : c.ntg === 1 && up.line - up.spot < 0.7 ? 'inches' : num(c.ntg)}`; } else { c.nt = -1; c.nd = 0; c.spot = ''; c.next = ''; c.ntg = 0; }
    c.stop = !c.first && !c.td && !c.turn && !c.penalty && !c.trying && !c.special; c.stop3 = c.stop && s.down === 3; c.stop4 = c.stop && s.down === 4; c.conv = c.first && s.down >= 3; c.short = c.stop && c.pass && c.comp ? s.toGo - y : 0;
    // the score, as it now stands
    const S = g.score; c.S0 = S; c.diff = S[o] - S[d]; c.lead = S[0] === S[1] ? -1 : S[0] > S[1] ? 0 : 1; c.L = c.lead < 0 ? '' : T[c.lead].city; c.by_ = Math.abs(S[0] - S[1]); c.score = c.lead < 0 ? `${num(S[0])} all` : `${T[c.lead].city} ${S[c.lead]}, ${T[1 - c.lead].city} ${S[1 - c.lead]}`; c.total = S[0] + S[1];
    c.left = s.q >= 5 ? g.clock : (4 - s.q) * sim.settings.quarterLen + g.clock; c.late = s.q >= 4 && g.clock <= Math.max(60, sim.settings.quarterLen * 0.35); c.close = Math.abs(S[0] - S[1]) <= 8; c.half2 = s.q === 2 && g.clock < Math.max(40, sim.settings.quarterLen * 0.2);
    // the men's days so far (the box score already has this play in it)
    c.rowQ = rowOf(box, qb); c.row = by ? rowOf(box, by) : null; c.rowT = c.to ? rowOf(box, c.to) : null; c.rowS = c.sack ? rowOf(box, P[this.sack.by]) : null; c.rowK = tk ? rowOf(box, tk) : null; c.tO = box.team[o]; c.tD = box.team[d]; c.drive = g.drive; c.p = poss;
    return c;
  }
}
