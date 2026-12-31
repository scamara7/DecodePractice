// How loud the home crowd is, and what it does about what just happened. Pure: it reads the game and returns numbers, so whole
// games can be checked without a speaker. The crowd belongs to team 0.
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const HOME = 0, YD = 0.9144;

export class Stands {
  constructor() { this.level = 0.2; this.lift = 0; this.hush = 0; this.sour = 0; this.numb = 0; this.seen = -1; this.chant = false; this.pre = 0; this.out = { quiet: 0.5, charged: 0, roar: 0, chant: 0, bright: 0.3 }; }

  /** 0 nobody cares any more .. 1 everything is still open. Falls late, when the lead is more than the clock allows. */
  hope(g, quarterLen) {
    const diff = g.score[HOME] - g.score[1], left = (g.quarter >= 5 ? g.clock : Math.max(0, 4 - g.quarter) * quarterLen + g.clock) / quarterLen;
    if (g.phase === 'final') return diff > 0 ? 1 : 0.25;
    const lead = Math.abs(diff), reach = 6 + 15 * left; // points a team can still make up
    if (lead <= reach) return 1; const k = clamp((lead - reach) / 10, 0, 1); return diff < 0 ? 1 - 0.62 * k : 1 - 0.22 * k;
  }
  /** How much hangs on the next snap, 0..1. */
  stakes(g) {
    let s = 0.2; if (g.down === 3) s += 0.45; else if (g.down === 4) s += 0.6; else if (g.down === 2) s += 0.06;
    const to = g.yardsToGoal ? g.yardsToGoal() : 50; if (to < 20) s += 0.14; if (to < 5) s += 0.12;
    if (g.quarter >= 4 && Math.abs(g.score[0] - g.score[1]) <= 8) s += g.clock < 120 ? 0.28 : 0.12;
    return clamp(s, 0, 1);
  }

  /** Something happened. Returns { clip, gain, wait } to play now, or null. good: for the home team, -1..1. */
  event(e, sim) {
    const g = sim.game, off = sim.play.offTeam, homeBall = off === HOME, hope = this.hope(g, sim.settings.quarterLen), P = sim.players;
    const cheer = (n, gain, lift) => { this.lift = Math.max(this.lift, lift); return { clip: 'cheer', pick: n, gain: gain * hope, wait: 0 }; }, groan = (gain) => { this.lift *= 0.3; this.sour = Math.max(this.sour, gain); return { clip: 'groan', gain: gain * (0.5 + 0.5 * hope), wait: 0 }; }, ooh = (gain) => ({ clip: 'ooh', gain, wait: 0 });
    switch (e.type) {
      case 'snap': this.pre = 0; return null;
      // sixty thousand people need a quarter of a second to see what happened, and then they all breathe at once. A hit with a name gets the loud one
      case 'hit': return e.impulse > 300 ? { clip: 'ooh', gain: clamp((e.impulse - 240) / 480, 0.12, 0.6), wait: 0.2, front: true } : null;
      case 'impact': { const ours = P[e.by] && P[e.by].team === HOME; this.lift = Math.max(this.lift, (ours ? 0.4 : 0.2) + 0.45 * e.big); return { clip: 'ohh', gain: clamp(0.4 + 0.65 * e.big, 0, 1) * (e.name === 'Pancake' || e.name === 'Stood up' ? 0.4 : 1), wait: 0.2, front: true }; }
      case 'beat': return e.runner ? { clip: 'ooh', gain: e.sweet ? 0.5 : 0.28, wait: 0.15 } : null;
      case 'named': return { clip: 'ohh', gain: 0.8, wait: 0.12, front: true };
      case 'drop': return homeBall ? groan(0.75) : ooh(0.4);
      case 'breakup': return homeBall ? groan(0.35) : (this.lift = Math.max(this.lift, g.down >= 3 ? 0.8 : 0.45), { clip: 'clap', gain: 0.7, wait: 0.15 });
      case 'post': this.lift = Math.max(this.lift, 0.4); return ooh(1);
      case 'fumble': this.lift = Math.max(this.lift, 0.75); return ooh(1);
      case 'muff': this.lift = Math.max(this.lift, 0.7); return ooh(0.9);
      case 'intercept': return homeBall ? groan(1) : cheer(0, 0.95, 1);
      case 'blocked': return homeBall ? groan(0.9) : cheer(0, 0.95, 1);
      case 'recover': { const t = P[e.by].team; return t === off ? null : t === HOME ? cheer(1, 0.95, 1) : groan(0.9); }
      case 'sack': return homeBall ? groan(g.down >= 3 ? 0.8 : 0.55) : cheer(g.down >= 3 ? 0 : 1, g.down >= 3 ? 0.95 : 0.75, g.down >= 3 ? 1 : 0.75);
      case 'touchdown': if (e.team !== HOME) this.numb = 7; return e.team === HOME ? cheer(0, 1, 1) : groan(1); // theirs: a groan, and then one can hear the visitors on their bench
      case 'fieldgoal': return homeBall ? (e.good ? cheer(e.pat ? 2 : 1, e.pat ? 0.4 : 0.8, e.pat ? 0.35 : 0.75) : groan(0.9)) : e.good ? (e.pat ? null : groan(0.4)) : cheer(1, 0.85, 0.85);
      case 'safety': return e.team === HOME ? cheer(0, 0.95, 1) : groan(0.95);
      case 'firstDown': return homeBall ? (g.down >= 3 ? cheer(1, 0.7, 0.65) : { clip: g.result && g.result.yards > 14 ? 'cheer' : 'clap', pick: 2, gain: g.result && g.result.yards > 14 ? 0.6 : 0.6, wait: 0.1 }) : g.down >= 3 ? groan(0.6) : null;
      case 'flag': return homeBall === (e.by >= 0 && P[e.by] ? P[e.by].team === HOME : true) ? { clip: 'boo', gain: 0.5, wait: 0.5 } : null;
      case 'paper': { // a drive that is told in seconds: the stands have seen it all the same
        const h = e.team === HOME; if (e.td) return h ? cheer(0, 1, 1) : groan(1); if (e.good !== undefined) return e.good === h ? cheer(e.how === 'try' ? 2 : 1, e.how === 'try' ? 0.4 : 0.8, e.how === 'try' ? 0.35 : 0.75) : groan(e.how === 'try' ? 0.3 : 0.7);
        return e.how === 'int' || e.how === 'fumble' ? (h ? groan(1) : cheer(0, 0.95, 1)) : e.how === 'sack' ? (h ? groan(0.5) : cheer(1, 0.7, 0.6)) : e.how === 'punt' && !h ? cheer(2, 0.5, 0.5) : null;
      }
      case 'final': if (g.score[0] < g.score[1]) this.numb = 9; return g.score[0] > g.score[1] ? cheer(0, 1, 1) : null;
      case 'kickoff': return { clip: 'cheer', pick: 2, gain: 0.45, wait: 0 };
      default: return null;
    }
  }
  /** Once, when the ball is dead: a stop that no event tells about. */
  dead(sim) {
    const g = sim.game, r = g.result, homeBall = sim.play.offTeam === HOME, hope = this.hope(g, sim.settings.quarterLen); if (!r || sim.play.special || r.why === 'penalty' || r.turnover || r.why === 'touchdown') return null;
    if (!homeBall && g.down >= 3 && !r.first) { this.lift = 1; return { clip: 'cheer', pick: g.down === 4 ? 0 : 1, gain: (g.down === 4 ? 1 : 0.85) * hope, wait: 0.05 }; }
    if (!homeBall && g.down < 3 && r.yards < 0.6 && r.why !== 'incomplete') { this.lift = Math.max(this.lift, 0.5); return { clip: 'clap', gain: 0.75 * hope, wait: 0.05 }; }
    if (homeBall && g.down >= 3 && !r.first) { this.sour = 0.7; return { clip: hope < 0.6 ? 'boo' : 'groan', gain: hope < 0.6 ? 0.55 : 0.65, wait: 0.05 }; }
    if (homeBall && r.yards > 6 && !r.first) return { clip: 'clap', gain: 0.4, wait: 0.05 };
    return null;
  }

  /** Every frame. Returns the levels of the beds and of the chant, 0..1. */
  update(dt, sim, ex = 0.3) {
    const g = sim.game, o = this.out, homeBall = sim.play.offTeam === HOME, hope = this.hope(g, sim.settings.quarterLen), stakes = this.stakes(g), ball = sim.ball, live = g.phase === 'live', pre = g.phase === 'presnap', kick = !!sim.play.special;
    let want = 0.16 + 0.1 * stakes, hush = 0, chant = 0;
    if (pre || g.phase === 'playcall') {
      if (homeBall && !kick) { hush = pre ? 0.55 + 0.35 * stakes : 0.25 * stakes; want = 0.12; }
      else if (!homeBall && !kick) { this.pre += dt; const build = pre ? clamp(0.55 + this.pre / 5, 0, 1) : 0.5; want = 0.18 + (0.12 + 1.35 * Math.max(0, stakes - 0.2)) * build; chant = stakes > 0.55 && hope > 0.6 ? (pre ? 1 : 0.8) : 0; }
      else { want = 0.3 + 0.35 * stakes; }
    } else if (live) {
      const c = sim.carrier(), dir = sim.play.dir;
      want = homeBall ? 0.2 + 0.14 * stakes : 0.24 + 1.2 * Math.max(0, stakes - 0.2);
      if (c && c.ai.runner) { // a man in the open: the noise follows him down the field
        const up = c.team === sim.play.offTeam ? dir : -dir, gone = Math.max(0, (c.p.z - sim.play.losZ) * dir) / YD, free = clamp((gone - 8) / 25, 0, 1), near = clamp(1 - (45.72 - c.p.z * up) / 18, 0, 1);
        if (c.team === HOME) want = Math.max(want, 0.28 + 0.62 * free + 0.3 * near); else want = Math.max(want * (1 - 0.5 * free), 0.2);
      } else if (ball.state === 'air' && ball.kind === 'pass') { // everybody stands up while a deep ball hangs
        const far = clamp(((ball.p.z - sim.play.losZ) * dir / YD - 6) / 22, 0, 1); want += far * (homeBall ? 0.4 : 0.22);
      }
    } else if (g.phase === 'halftime' || g.phase === 'final') want = g.phase === 'final' && g.score[0] > g.score[1] ? 0.6 : 0.16;
    this.lift = Math.max(0, this.lift - dt * (0.11 + 0.05 * (1 - hope))); this.sour = Math.max(0, this.sour - dt * 0.12); this.hush += (hush - this.hush) * Math.min(1, dt * (hush > this.hush ? 1.1 : 2.4));
    want = Math.max(want * hope, this.lift * hope) * (1 - 0.45 * this.sour); this.level += (want - this.level) * Math.min(1, dt * (want > this.level ? (live ? 2.8 : 1.5) : 0.75));
    this.numb = Math.max(0, this.numb - dt); const N = 1 - 0.68 * clamp(this.numb / 2.5, 0, 1), L = this.level *= N < 1 ? 1 - Math.min(1, dt * 1.6 * (1 - N)) : 1, h = 1 - 0.72 * this.hush;
    o.quiet = (0.62 - 0.3 * L) * N * (1 - 0.55 * this.hush) * (0.55 + 0.45 * hope); o.charged = clamp(Math.sin(Math.min(1, L * 1.25) * Math.PI * 0.62), 0, 1) * 0.8 * h; o.roar = clamp((L - 0.3) / 0.7, 0, 1) ** 1.25 * h; o.chant += (chant * hope - o.chant) * Math.min(1, dt * (chant ? 1.4 : 5)); if (o.chant < 0.01) o.chant = 0; o.bright = clamp(0.25 + L + 0.2 * ex, 0, 1); o.L = L; o.hush = this.hush;
    return o;
  }
}
