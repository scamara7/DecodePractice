// One situation a day and thirty to work through (src/football/moments.js): starts them, writes down what he has made of them, and tells
// the pages. Everything stays on this device.
import { MOMENTS, Trial, daily, dayNo, momentOf, odds } from '../football/moments.js';
import { safeStore } from '../input/bindings.js';

const store = safeStore(), KEY = 'padlevel.moments', DAYS = 'padlevel.days', two = (n) => String(n).padStart(2, '0');
const read = (key) => { try { const v = JSON.parse(store?.getItem(key) || '{}'); return v && typeof v === 'object' ? v : {}; } catch { return {}; } };
const count = (mask) => (mask & 1) + (mask >> 1 & 1) + (mask >> 2 & 1), QUARTER = 300; // the clock of a situation runs as in five-minute quarters: a play in bounds costs about ten seconds
/** The day on the wall of the man who plays, 2026-12-30, and k days before or after it. */
export const dayKey = (k = 0, now = new Date()) => { const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + k); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`; };

export class Challenges {
  constructor(app) { this.app = app; this.on = null; this.trial = null; this.result = null; this.version = 0; this.done = read(KEY); this.days = read(DAYS); this.made = new Map(); }

  // ---------------------------------------------------------------- what the pages want to know
  /** The situation of a day. */
  day(key = dayKey()) { if (!this.made.has(key)) this.made.set(key, daily(key)); return this.made.get(key); }
  /** Seconds until the next one. */
  wait() { const n = new Date(); return Math.max(0, Math.round((new Date(n.getFullYear(), n.getMonth(), n.getDate() + 1) - n) / 1000)); }
  /** Which of the three stars he has: a number of three bits. */
  mask(M) { return (M.day ? this.days[M.day] : this.done[M.id])?.s || 0; }
  tries(M) { return (M.day ? this.days[M.day] : this.done[M.id])?.n || 0; }
  /** Days in a row up to today, or up to yesterday while today's is still to come. */
  get streak() { let k = this.days[dayKey()]?.s & 1 ? 0 : -1, n = 0; while (this.days[dayKey(k)]?.s & 1) { n++; k--; } return n; }
  /** The last days, today at the end: [{ key, mask, today }]. */
  row(n = 7) { return Array.from({ length: n }, (_, i) => { const key = dayKey(i - n + 1); return { key, mask: this.days[key]?.s || 0, today: i === n - 1 }; }); }
  get stars() { return MOMENTS.reduce((s, m) => s + count(this.mask(m)), 0); }
  /** Each opens the next one of its group. */
  open(M) { if (M.day) return true; const i = MOMENTS.indexOf(M), was = MOMENTS[i - 1]; return !was || was.id.replace(/\d+$/, '') !== M.id.replace(/\d+$/, '') || !!(this.mask(was) & 1); }
  /** What to play after this one: the next of the group, then the first that is not done yet. */
  next(M) { if (!M || M.day) return MOMENTS.find((m) => this.open(m) && !(this.mask(m) & 1)) || null; const i = MOMENTS.indexOf(M), n = MOMENTS[i + 1]; return n && this.open(n) && !(this.mask(n) & 1) ? n : MOMENTS.find((m) => m !== M && this.open(m) && !(this.mask(m) & 1)) || null; }
  odds(M) { if (M.odds === undefined) M.odds = odds(M); return M.odds; }

  // ---------------------------------------------------------------- playing one
  /** id: of a moment, a day, or nothing for today's. */
  async start(id = '') {
    const M = momentOf(id) || this.day(id || dayKey()), { app } = this;
    await app.startGame({ quick: true, keep: true, home: M.away ? M.them : M.me, away: M.away ? M.me : M.them, userTeam: M.away ? 1 : 0, time: M.time, weather: M.sky, difficulty: M.level, rules: { quarterLen: QUARTER, defense: 'all', first: false }, situation: M });
  }
  /** The game stands: put it where the story begins. */
  begin(M) { this.on = M; this.result = null; this.trial = new Trial(this.app.session.sim, M); this.version++; }
  tick() {
    const { on: M, trial: T } = this; if (this.result || this.app.session.sim.game.phase !== 'final') return; const v = T.verdict(), had = this.mask(M), now = v.stars.reduce((s, x, i) => s | (x ? 1 << i : 0), 0);
    const book = M.day ? this.days : this.done, r = book[M.day || M.id] ||= { s: 0, n: 0 }; r.n++; r.s |= now; if (now & 1 && !r.w) r.w = r.n; // w: the try that did it
    this.write(M.day ? DAYS : KEY, book);
    this.result = { ...v, M, now, had, mask: r.s, fresh: r.s & ~had, tries: r.n, streak: this.streak }; this.version++; this.app.progress.stars(count(r.s & ~had), this.stars, this.streak);
  }
  leave() { this.on = this.trial = null; this.version++; }
  /** What he has done on another device (src/app/cloud.js): the stars of both, and the shorter way to the first. */
  take(o) {
    if (!o) return; for (const [book, more] of [[this.done, o.done], [this.days, o.days]]) for (const k in more || {}) { const r = book[k], x = more[k]; if (!r) book[k] = { ...x }; else { r.s |= x.s; r.n = Math.max(r.n, x.n); if (x.w) r.w = r.w ? Math.min(r.w, x.w) : x.w; } }
    this.write(KEY, this.done); this.write(DAYS, this.days); this.version++;
  }
  write(key, book) { try { store?.setItem(key, JSON.stringify(book)); } catch { /* this visit only */ } }
}
export { count, dayNo };
