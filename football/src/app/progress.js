// His career on this device: what he has done in every game he has played himself, the goals he has reached, his level, and what he wears of
// all that he has earned (src/football/goals.js knows the rules). The pages read this object as model.progress.
import { Count, GIFTS, GOALS, add, addStars, addTitle, both, early, giftOf, join, levelOf, near, newCareer } from '../football/goals.js';
import { pickKits } from '../football/uniforms.js';
import { safeStore } from '../input/bindings.js';

const store = safeStore(), KEY = 'padlevel.career', GOLD = { primary: '#ffc31a', secondary: '#fff0b8', accent: '#ff8a12' };
function read() {
  const S = newCareer(); try { const v = JSON.parse(store?.getItem(KEY) || 'null'); if (v?.v === S.v) for (const k in S) if (typeof v[k] === typeof S[k] && v[k] !== null) S[k] = v[k]; } catch { /* he begins again */ } return S;
}
export class Progress {
  constructor(app) { this.app = app; this.S = read(); this.count = null; this.report = null; this.held = null; this.news = []; this.due = false; this.version = 0; }
  get level() { return levelOf(this.S.xp); }
  /** What he has earned so far, and what comes next: [{ level, kind, id, name, has }]. */
  get gifts() { const { level } = this.level; return GIFTS.map((g) => ({ ...g, has: g.level <= level })); }
  near(n) { return near(this.S, n); }
  has(kind, id) { const g = giftOf(kind, id); return !!g && g.level <= this.level.level; }
  /** What he has chosen of a kind, or ''. */
  worn(kind) { const id = this.S.worn[kind]; return id && this.has(kind, id) ? id : ''; }
  /** What the two teams wear when nobody has asked for anything else: his in the uniform he has earned and chosen. */
  kits(home, away, user) { const own = this.worn('kit'); return own && user !== null ? pickKits(home, away, user === 1 ? [null, own] : [own, null], user === 1 ? 1 : 0) : pickKits(home, away); }
  /** Puts it on; the same once more takes it off. */
  wear(kind, id) { if (!this.has(kind, id)) return; this.S.own[kind] = 1; this.S.worn[kind] = this.S.worn[kind] === id ? '' : id; this.save(); this.show(); }
  /** The paint on the helmet of his man in the picture. What he has just earned appears on it in the moment the bar reaches the new level (unveil). */
  get paint() { return this.held ?? this.worn('finish'); }
  unveil() { this.held = null; }
  /** What he has earned goes onto the field. */
  show() { this.app.ball?.wear(this.worn('ball')); const s = this.app.session?.sim.settings; if (s) s.joy = s.user === null ? '' : this.worn('joy'); this.house(); }
  /** The lights of the house: flames and rockets for his touchdowns wherever he plays, in his colours or all in gold. */
  house() {
    const { session, world, teams } = this.app, s = session?.sim.settings, u = s && !s.practice ? s.user : null, id = u === null ? '' : this.worn('lamps'), side = id ? u : 0;
    if (s) s.house = side; world?.house?.(side, id === 'gold' ? GOLD : id ? teams[u].colors : null);
  }
  /** What he has done on another device (src/app/cloud.js). */
  take(o) { const { S } = this; if (o?.v !== S.v || !o.best || !o.got) return; const R = both(S, o); if (JSON.stringify(R) === JSON.stringify(S)) return; Object.assign(S, R); this.save(); this.show(); }
  /** Where it is kept: 2 with his account as well (src/app/cloud.js), 1 on this device, 0 nowhere. */
  get safe() { if (this.with) return 2; try { store.setItem('padlevel.try', '1'); store.removeItem('padlevel.try'); return 1; } catch { return 0; } }
  away() { if (!this.with) { this.with = true; this.version++; } }
  save() { this.version++; try { store?.setItem(KEY, JSON.stringify(this.S)); } catch { /* this visit only */ } }

  // ---------------------------------------------------------------- while he plays
  /** from: what was counted before the page was closed in the middle of it. */
  begin(from = null) { const { sim } = this.app.session, u = sim.settings.user; this.report = null; this.held = null; this.news.length = 0; this.count = u === null || sim.settings.practice ? null : new Count(sim, u, from); this.show(); }
  leave() { this.count = null; this.held = null; }
  event(e) { this.count?.event(e); }
  tick() {
    const C = this.count; if (!C) return; C.tick(); const { sim, card } = this.app.session, g = sim.game; if (g.phase !== 'final') return this.whistle(C, g, card); this.count = null; this.news.length = 0;
    this.pay(add(this.S, C.end(), { part: !!this.app.trials.on, level: sim.settings.difficulty }));
  }
  /** After every play: what he has reached with it is his at once, and he hears of it as soon as the big word is out of the picture. */
  whistle(C, g, card) {
    if (g.phase === 'live') { this.due = true; return; } const dead = g.phase === 'dead'; if (this.due && (!dead || g.phaseT > 0.3)) { this.due = false; const r = early(this.S, C.r); if (r.goals.length) { this.pay(r); this.news.push(...r.goals); } }
    if (!this.news.length || g.phaseT < (!dead ? 0.4 : card?.tone === 'big' ? 3.2 : 0.9)) return; const n = Object.keys(this.S.got).length - this.news.length; this.news.forEach((x, i) => this.app.ui?.toast(`Goal ${n + i + 1} of ${GOALS.length}: ${x.name}`, 3)); this.news.length = 0; this.app.bus.emit('sound', { name: 'select', rate: 1.5 });
  }
  /** Stars from a situation. */
  stars(fresh, all, days) { this.pay(addStars(this.S, fresh, all, days)); }
  title() { this.pay(addTitle(this.S)); }
  /** What comes with a new level goes on at once, as long as he has not chosen for himself what he wears of that kind. Not the ball: a black one is harder to follow, that is up to him. */
  pay(r) {
    const gifts = r.gifts.map((g) => ({ ...g, on: g.kind !== 'ball' && !this.S.own[g.kind] })); for (const g of gifts) if (g.on) { if (g.kind === 'finish') this.held ??= this.worn('finish'); this.S.worn[g.kind] = g.id; }
    this.report = join(this.report, { ...r, gifts }); this.save();
  }
}
