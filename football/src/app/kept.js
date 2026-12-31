// The game he is in the middle of, written down after every play: whoever closes the page, or goes back to the title, goes on where he was.
// Season games keep themselves (src/app/career.js), a situation is over in two minutes, practice has nothing to lose.
import { takeSnapshot, restore } from '../football/snapshot.js';
import { safeStore } from '../input/bindings.js';

const store = safeStore(), KEY = 'padlevel.game', V = 1;

export class Kept {
  constructor(app) { this.app = app; this.on = false; this.phase = ''; this.o = this.waits = null; try { const o = JSON.parse(store?.getItem(KEY) || 'null'); if (o?.v === V && o.snap) this.o = o; } catch { /* nothing kept */ } this.look(); }
  /** What the title says about it, in `waits`: { home, away, user, me, them, quarter, clock, half, quick }, or null. */
  look() { const s = this.o?.snap, go = this.o?.go, u = go?.user === 1 ? 1 : 0; this.waits = s ? { home: go.home, away: go.away, user: u, me: s.score[u], them: s.score[1 - u], quarter: s.quarter, clock: s.clock, half: s.phase === 'halftime', quick: go.quick } : null; }
  /** at: when it was like this (src/app/cloud.js brings one from another device). */
  keep(o, at = Date.now()) { if (o) o.at = at; this.o = o; this.look(); try { if (o) store?.setItem(KEY, JSON.stringify(o)); else store?.removeItem(KEY); } catch { /* this visit only */ } }
  /** A game has begun. counts: it is one of those that are kept. */
  begin(counts) { this.on = counts; this.user = this.app.session.sim.settings.user; this.phase = ''; if (counts) this.keep(null); }
  tick() {
    const { app } = this, sim = app.session.sim, g = sim.game; if (!this.on || g.phase === this.phase) return; this.phase = g.phase; if (g.phase === 'final') { this.on = false; this.keep(null); return; }
    const snap = takeSnapshot(g), s = sim.settings, set = app.settings; if (!snap) return;
    this.keep({ v: V, snap, go: { home: app.teams[0].id, away: app.teams[1].id, kits: app.kits, user: this.user, quick: !!s.quick, length: s.quarterLen, difficulty: s.difficulty, defense: s.defense, time: set.time, weather: set.weather }, count: app.progress.count?.r || null });
  }
  /** On with it. */
  async resume() {
    const { app, o } = this; if (!o) return; const { go, snap } = o; app.quick = go.quick;
    if (!await app.startGame({ home: go.home, away: go.away, kits: go.kits, userTeam: go.user, difficulty: go.difficulty, time: go.time, weather: go.weather, again: true, rules: { quarterLen: go.length, defense: go.defense, first: false } })) return;
    restore(app.session.sim, snap); app.session.lastPhase = ''; app.progress.begin(o.count); this.keep(o); this.phase = 'dead';
  }
}
