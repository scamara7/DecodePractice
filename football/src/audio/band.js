// When there is music, and which. The theme belongs to the menus. In the stadium the band and the organ play between plays,
// never while the ball is live: a song for a touchdown, a growl before a third down the crowd wants to stop, a drum cadence
// in a dead minute. This is the home team's building: its plays get the music, and after a touchdown of the visitors there is none.
// sing(clip, o) plays a clip of band.mp3 and returns { fade(seconds) }.
export class Band {
  constructor(sing, rand = Math.random) { this.sing = sing; this.rand = rand; this.t = 0; this.last = -30; this.now = null; this.phase = ''; this.plan = []; this.opened = null; this.grow = null; this.firsts = -99; }
  /** One thing at a time; rank decides who gives way. */
  cue(clip, o = {}) { const rank = o.rank ?? 1; if (this.playing && this.now.rank > rank) return; this.plan = this.plan.filter((p) => p.rank > rank); this.plan.push({ clip, rank, at: this.t + (o.wait || 0), gain: o.gain ?? 0.8, loop: !!o.loop }); }
  get playing() { return !!this.now && this.now.end > this.t; }
  hush(seconds = 0.25) { this.plan.length = 0; if (this.playing) { this.now.v.fade(seconds); this.now = null; } }
  /** The ball is in play: quiet, but a touchdown song goes on through the extra point, or waits until it is over. */
  live(g) { if (g.trying === null || g.trying === undefined || ![this.now, ...this.plan].some((p) => p && p.rank > 4)) this.hush(0.18); }
  event(e, sim) {
    const g = sim.game, o = sim.play.offTeam;
    if (e.type === 'snap' || e.type === 'kickoff' || e.type === 'punt') this.live(g);
    else if (e.type === 'touchdown') { if (!e.team) this.cue(`song_${sim.teams[0].id}`, { rank: 5, wait: 3.1, gain: 1.3 }); }       // after the horn
    else if (e.type === 'fieldgoal') { if (e.good && !e.pat && o === 0) this.cue('score', { rank: 4, wait: 0.9 }); }
    else if (e.type === 'intercept' || e.type === 'recover') { if (sim.players[e.by]?.team === 0 && o === 1) this.cue('score', { rank: 4, wait: 1.6 }); }
    else if (e.type === 'sack') { if (o === 1) this.cue('stop', { rank: 3, wait: 1.1 }); }
    else if (e.type === 'firstDown') { if (o === 0 && this.t - this.firsts > 50) { this.firsts = this.t; this.cue('first', { rank: 2, wait: 0.9, gain: 0.7 }); } }
    else if (e.type === 'timeout' || e.type === 'twoMinute' || e.type === 'quarterEnd') { if (g.phase !== 'final') this.cue(this.rand() < 0.5 ? 'cadence' : 'organ', { rank: 2, wait: 1.4, gain: 0.7 }); }
    else if (e.type === 'final') { if (g.score[0] > g.score[1]) this.cue(`song_${sim.teams[0].id}`, { rank: 5, wait: 3.7, gain: 1.3 }); }
  }
  /** talk = somebody is on the stadium loudspeakers, or about to be: the song waits for him. */
  update(dt, sim, still, talk) {
    if (still) { this.hush(0.12); return; } this.t += dt; const g = sim.game;
    if (g.box !== this.opened && g.box.plays.length === 0 && !sim.settings.practice) { this.opened = g.box; this.cue('open', { rank: 4, wait: 0.5, gain: 0.9 }); }
    if (g.phase !== this.phase) {
      this.phase = g.phase; if (g.phase === 'live') this.live(g);
      if (g.phase === 'playcall' && !sim.settings.practice && this.t - this.last > 38 && this.rand() < 0.45) this.cue(this.rand() < 0.6 ? 'cadence' : 'organ', { rank: 1, wait: 0.6, gain: 0.55 });
      if (g.phase === 'presnap' && g.down === 3 && sim.play.offTeam === 1 && !sim.play.special && !sim.settings.practice && g.toGoYards() >= 2) this.cue('third', { rank: 2, gain: 0.62, loop: true });
    }
    for (let i = this.plan.length - 1; i >= 0; i--) if (this.t >= this.plan[i].at && g.phase !== 'live' && !talk) { const p = this.plan.splice(i, 1)[0]; if (this.playing) this.now.v.fade(0.15); const v = this.sing(p.clip, p); this.now = v ? { v, rank: p.rank, end: p.loop ? Infinity : this.t + v.seconds } : null; if (v) this.last = this.t; }
  }
}
