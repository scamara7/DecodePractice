// The season on this phone: three places to keep one, saved after every step, and the bridge between the league on paper
// (src/football/season.js) and the game on the field. The interface reads this object as model.career and asks for things
// with bus 'season' { do: name, ... }; the names are the methods in ACTIONS.
//   was    the week that has just been finished: { w, y, seen (he has played it himself), from (which score the film begins with), brought (what his work was good for) }
//   focus  what he worked on this week (src/football/focus.js), during a game: with `team`, and `used` once the trick play has been shown
import * as S from '../football/season.js';
import * as O from '../football/offseason.js';
import { pack, unpack } from '../football/save.js';
import { takeSnapshot, restore, toPaper } from '../football/snapshot.js';
import { makePrep } from '../football/gameplan.js';
import { workout, ROSTER, spare, money } from '../football/people.js';
import { choose, focusOf, brought } from '../football/focus.js';

export const SLOTS = 3;
const KEY = 'padlevel.season.', LIVE = 'padlevel.live.', INDEX = 'padlevel.seasons';
const memory = new Map(); // when the browser keeps nothing, a season lasts as long as the visit
const store = {
  works: true,
  get(k) { try { return localStorage.getItem(k) ?? memory.get(k) ?? null; } catch { return memory.get(k) ?? null; } },
  set(k, v) { memory.set(k, v); try { localStorage.setItem(k, v); this.works = true; } catch { this.works = false; } },
  del(k) { memory.delete(k); try { localStorage.removeItem(k); } catch { /* nothing to remove */ } },
};

export class Career {
  constructor(app) {
    this.app = app; this.L = null; this.slot = -1; this.live = null; this.on = false; this.version = 0; this.was = null; this.home = false;
    try { this.index = JSON.parse(store.get(INDEX)) || { last: -1, slots: [] }; } catch { this.index = { last: -1, slots: [] }; }
  }
  get kept() { return store.works; }
  /** The season the title screen offers to go on with. */
  get latest() { const s = this.index.slots[this.index.last]; return s ? { ...s, slot: this.index.last } : null; }

  save() {
    const L = this.L; if (!L) return; store.set(KEY + this.slot, pack(L)); const g = S.playing(L) ? S.gameOf(L, L.user) : null, row = S.records(L)[L.user];
    this.index.slots[this.slot] = { user: L.user, year: L.year, week: L.week, phase: L.phase, rec: S.recordText(row), vs: g ? S.otherTeam(g, L.user) : null, home: g ? g.h === L.user : false, live: !!this.live, seed: L.seed, at: Date.now() }; this.index.last = this.slot; store.set(INDEX, JSON.stringify(this.index)); this.version++;
  }
  keepLive(o) { if (o) o.at = Date.now(); this.live = o; if (o) store.set(LIVE + this.slot, JSON.stringify(o)); else store.del(LIVE + this.slot); }
  open(slot) {
    if (this.L && this.slot === slot) return true; const text = store.get(KEY + slot), L = text && unpack(text); if (!L) return false; this.L = L; this.slot = slot; this.was = null; this.index.last = slot;
    try { this.live = JSON.parse(store.get(LIVE + slot)); } catch { this.live = null; } if (this.live && (this.live.year !== L.year || this.live.week !== L.week)) this.keepLive(null); this.version++; return true;
  }

  /** What stands in a place, or the game he is in the middle of there: as it is written down. */
  text(i, live = false) { return this.index.slots[i] && store.get((live ? LIVE : KEY) + i) || ''; }
  /** His seasons from another device (src/app/cloud.js), one [season, game] for each place: of the same league the newer one counts, another league goes into a free place.
   *  Nothing is given up: it answers with the places where two leagues meet and nothing is free. */
  join(all) {
    const { slots } = this.index, places = Array.from({ length: SLOTS }, (_, i) => i), apart = [], mine = (i) => JSON.parse(store.get(LIVE + i) || '{}').at || 0;
    const put = (i, r, l) => {
      const o = l?.text ? JSON.parse(l.text) : null, on = !!o && o.year === r.row.year && o.week === r.row.week; store.set(KEY + i, r.text); if (on) store.set(LIVE + i, l.text); else store.del(LIVE + i); slots[i] = { ...r.row, live: on };
      if (this.slot === i) { this.L = null; this.slot = -1; this.open(i); }
    };
    for (const i of places) {
      const [r, l] = all[i], here = slots[i]; if (!r?.text || !r.row) continue; const same = here && here.user === r.row.user && (here.seed ?? r.row.seed) === r.row.seed;
      if (!here || same && (r.at > (here.at || 0) || r.at === here.at && l?.text && l.at > mine(i))) put(i, r, l); else if (!same) { const free = places.find((k) => !slots[k] && !all[k][0]?.text); if (free === undefined) apart.push(i); else put(free, r, l); }
    }
    for (const i of places) if (slots[i] && (slots[i].at || 0) > (slots[this.index.last]?.at || 0)) this.index.last = i; store.set(INDEX, JSON.stringify(this.index)); this.version++; return apart;
  }

  /** The user's game of this week, on the field: a quick one unless he wants all of it. again: go on where it was left. */
  async play(again = false) {
    const L = this.L, g = L && S.gameOf(L, L.user); if (!g || g.r) return; const s = S.gameSetup(L, g), app = this.app, live = again ? this.live : null, quick = L.quick !== false, F = this.focus = s.focus; if (live) { app.quick = quick; if (F) { F.used = live.used; F.yards = live.yards; } } else this.keepLive(null);
    this.on = true; this.game = g; this.phase = ''; this.told = null; this.sc = live?.sc || []; this.done = false; this.rosters = s.rosters; this.was = null;
    const up = await app.startGame({ home: s.home, away: s.away, userTeam: s.userTeam, minutes: s.minutes, difficulty: s.difficulty, time: s.time, weather: s.weather, quick, keep: true, again: !!live, note: S.weekName(g.w), rules: { must: g.w >= S.WEEKS, trick: F?.id === 'trick' && !F.used ? F.play : null }, sim: { rosters: s.rosters, prep: makePrep(s.plans, F), seed: live ? (s.seed + live.snap.playNo * 131) >>> 0 : s.seed } });
    if (!up) { this.on = false; return; }
    if (live) { restore(app.session.sim, live.snap); app.session.lastPhase = ''; } else if (F) app.ui?.toast(F.id === 'rest' ? `${F.name.slice(5)} sits this one out` : `This week you worked on: ${F.name.toLowerCase()}`, 3); this.score = [...app.session.sim.game.score];
  }
  /** Called once a tick while a season game is on. */
  tick() {
    const sim = this.app.session.sim, g = sim.game; if (g.told && g.told !== this.told) { this.told = g.told; this.tell(g.told.rows); } if (g.phase === this.phase) return; this.phase = g.phase; this.feel(sim, g);
    if (g.phase === 'dead') { const card = this.app.session.card; for (const t of [0, 1]) { const d = g.score[t] - this.score[t]; if (!d) continue; const last = this.sc[this.sc.length - 1]; if (d <= 2 && last && last[0] === t && g.trying !== null) { last[3] = g.score[0]; last[4] = g.score[1]; last[5] += d === 2 ? ', two points good' : ', kick good'; } else this.sc.push([t, g.quarter, Math.round(g.clock), g.score[0], g.score[1], scoring(sim, card, d)]); } this.score = [...g.score]; }
    if (g.phase === 'dead' || g.phase === 'halftime') { const snap = takeSnapshot(g); if (snap) { this.keepLive({ year: this.L.year, week: this.L.week, used: !!this.focus?.used, yards: this.focus?.yards, snap, sc: this.sc, score: [...g.score], quarter: g.quarter, clock: Math.round(g.clock), half: g.phase === 'halftime' }); if (!this.index.slots[this.slot].live) this.save(); } }
    if (g.phase === 'final' && !this.done) { this.done = true; this.finish(this.result(g), true); }
  }
  /** What was scored in a drive that is only told (src/football/paper.js) belongs to the list as well. */
  tell(rows) {
    for (const x of rows) for (const t of [0, 1]) { const d = x.points?.[t]; if (!d) continue; this.score[t] += d; const [h, a] = this.score, last = this.sc[this.sc.length - 1], who = x.by?.last || '';
      if (x.how === 'try' && last?.[0] === t) { last[3] = h; last[4] = a; last[5] += x.two ? ', two points good' : ', kick good'; continue; }
      this.sc.push([t, x.q, Math.round(x.clock), h, a, x.how === 'fg' ? `${who}, ${x.y}-yard field goal` : x.back ? `${who}, ${x.how === 'int' ? 'interception' : 'fumble'} return` : x.td ? `${who}, ${Math.max(1, x.y)}-yard ${x.how === 'pass' ? `pass from ${x.from?.last}` : 'run'}` : x.text]); }
  }
  /** What he worked on this week is said at the moment it counts. */
  feel(sim, g) {
    const F = this.focus, say = (text) => this.app.ui?.toast(text), own = g.possession === F?.team, ph = g.phase; if (!F) return;
    if (F.id === 'signals' && ph === 'presnap' && own && g.call.def?.group === 'Pressure') say('They bring the blitz. Throw it early');
    if (F.id === 'third' && ph === 'presnap' && own && g.down === 3 && !F.said) { F.said = true; say('Third down. This is what you worked on'); }
    if (F.id !== 'trick' || !own) return; if (ph === 'live' && sim.play.fresh) { F.used = this.shown = true; sim.settings.trick = null; } else if (ph === 'dead' && this.shown) { this.shown = false; const y = F.yards = g.result?.turnover ? 0 : Math.round(g.result?.yards || 0); if (y > 9) say(`They had never seen that one: ${y} yards`); }
  }
  /** The box of a game that was played, in the league's shape. */
  result(g) {
    const who = new Map(); this.rosters.forEach((r, t) => r.men.forEach((m) => who.set(`${t}:${m.num}`, m.pid))); const rows = [...g.box.players].map(([k, r]) => ({ ...r, pid: who.get(k) })), of = (t, pos) => { const m = this.rosters[t].by[pos].find((x) => !x.out) || this.rosters[t].by[pos][0]; let r = rows.find((x) => x.pid === m.pid); if (!r) rows.push((r = { pid: m.pid })); return r; };
    g.box.team.forEach((T, t) => { if (T.fga || T.xpa) { const k = of(t, 'K'), good = g.box.plays.filter((p) => p.team === t && p.kind === 'special' && p.good && p.score === 'FG').map((p) => p.dist); Object.assign(k, { fga: T.fga, fgm: T.fgm, xpa: T.xpa, xpm: T.xpm, fgLong: Math.round(Math.max(0, ...good)) }); } if (T.punts) Object.assign(of(t, 'P'), { punts: T.punts, puntYds: T.puntNet || T.puntYds }); });
    return { s: [...g.score], line: g.box.line.map((l) => [...l]), ot: g.quarter > 4, team: g.box.team, rows, sc: this.sc, mine: true };
  }
  finish(res, seen = false, from = 0) {
    const L = this.L, g = S.gameOf(L, L.user), F = seen ? this.focus && { used: false, ...this.focus } : focusOf(L), w = S.finishWeek(L, res); this.keepLive(null); this.was = { w, y: L.year, seen, from, brought: brought(L, F, g, g?.h === L.user ? 0 : 1) }; if (L.phase === 'review' && L.history[L.history.length - 1].champ === L.user) this.app.progress.title(); this.save();
  }
  /** Back from the field: the interface opens on the week that was, or on the game that waits. */
  leave() { this.on = false; this.game = null; this.version++; }

  act(o) { const f = ACTIONS[o.do]; if (!f) return; const say = f(this, o); if (say) this.app.ui?.toast(say); }
}
const man = (C, pid) => C.L.teams[C.L.user].men.find((m) => m.pid === pid);
function scoring(sim, card, d) {
  const r = sim.game.result; if (d === 3) return `${sim.players[r?.by]?.last || 'Kick'}, ${Math.round(sim.play.special?.dist || 0)}-yard field goal`; if (d === 2 && r?.why === 'safety') return 'Safety';
  const by = sim.players[r?.by]?.last || '', y = Math.max(1, Math.round(r?.yards || 0)); if (sim.play.special) return `${by}, kick return`; if (r?.turnover) return `${by}, ${r.fumble ? 'fumble' : 'interception'} return`; if (r?.thrown) return `${by}, ${y}-yard pass from ${sim.players[sim.play.qb]?.last}`; return by ? `${by}, ${y}-yard run` : card?.title || 'Touchdown';
}

/** Everything the season screens can ask for. A returned sentence is shown to the player. */
const ACTIONS = {
  open(C, o) { if (!C.open(o.slot)) return 'This season could not be read'; },
  create(C, o) { C.L = S.newLeague({ seed: o.seed >>> 0, user: o.user, minutes: o.quick ? 2 : 5, difficulty: o.difficulty, quick: o.quick }); C.slot = o.slot; /* (the league plays games as long as his: then his men stand among the leaders where they belong) */ C.was = null; C.keepLive(null); C.save(); },
  erase(C, o) { store.del(KEY + o.slot); store.del(LIVE + o.slot); C.index.slots[o.slot] = null; if (C.index.last === o.slot) C.index.last = C.index.slots.findIndex(Boolean); if (C.slot === o.slot) { C.L = null; C.slot = -1; C.live = null; } store.set(INDEX, JSON.stringify(C.index)); C.version++; },
  play(C) { C.play(false); }, resume(C) { C.play(true); }, focus(C, o) { choose(C.L, o.id); C.save(); }, seen(C) { C.was = null; C.version++; },
  sim(C) { if (C.live) return ACTIONS.rest(C); C.finish(null); },
  /** Several weeks at once, up to the one that is asked for. */
  simTo(C, o) { const L = C.L; if (C.live) ACTIONS.rest(C); while (S.playing(L) && L.week < o.week) { const w = S.finishWeek(L, null); C.was = { w, y: L.year }; } C.was = null; C.save(); },
  /** Let the computer finish a game that was left. */
  rest(C) { const L = C.L, g = S.gameOf(L, L.user), l = C.live, r = S.simulate(L, g, toPaper(l.snap)), box = new Map(r.rows.map((x) => [x.pid, x])); mergeLive(C, g, l, r, box); C.finish(r, false, l.sc.length); },
  swap(C, o) { if (S.swapDepth(C.L, C.L.user, o.a, o.b)) { C.L.own = true; C.save(); } }, // (whoever moves his men about himself goes on doing so: the coach leaves them alone from now on)
  plan(C, o) { Object.assign(C.L.teams[C.L.user].plan, { [o.key]: o.val, own: true }); C.save(); },
  sign(C, o) { const L = C.L, m = L.free.find((x) => x.pid === o.pid), out = S.playing(L) && L.teams[L.user].men.length >= ROSTER ? spare(L, m.pos) : null; if (out) { const left = S.room(L.teams[L.user]) + out.pay / 2, want = m.want?.pay || 0; if (want > 0.9 && left < want) return `He costs ${money(want)} and you have ${money(Math.max(0, left))}`; S.release(L, L.user, out.pid); } const no = S.sign(C.L, C.L.user, o.pid, m?.want || { pay: 0.9, years: 1 }); if (no) return no; C.save(); return out ? `${m.last} signs, ${out.last} goes` : `${m.last} signs`; },
  cut(C, o) { const m = S.release(C.L, C.L.user, o.pid); C.save(); return m ? `${m.last} is released` : ''; },
  visit(C, o) { const L = C.L, m = L.prospects.find((x) => x.pid === o.pid); if (!m || m.sure < 4) return; if (L.visits < 1) return 'No workouts left. You get one more each week.'; L.visits--; workout(m); C.save(); },
  keep(C, o) { const m = man(C, o.pid), no = O.keep(C.L, o.pid); if (no) return no; C.save(); return `${m.last} stays`; },
  letGo(C, o) { const L = C.L; if (S.release(L, L.user, o.pid)) L.expiring = L.expiring.filter((x) => x !== o.pid); C.save(); },
  draft(C, o) { const L = C.L; if (O.onClock(L) !== L.user || O.draftOver(L)) return; O.draft(L, o.pid); O.draftOn(L); C.save(); },
  /** The whole off-season at once. */
  summer(C) { O.summer(C.L); C.was = null; C.save(); },
  /** On to the next step of the off-season. */
  next(C) {
    const L = C.L; if (L.phase === 'review') O.toResign(L); else if (L.phase === 'resign') O.toFree(L); else if (L.phase === 'free') { if (L.day < O.FREE_DAYS) O.freeDay(L); else { O.toDraft(L); O.draftOn(L); } } else if (L.phase === 'draft') O.toCamp(L); else if (L.phase === 'camp') { const no = O.notReady(L); if (no) return no; O.toSeason(L); C.was = null; } C.save();
  },
};
/** What was played before the computer took over, added to what it did. */
function partOf(C, g, l) { const s = S.gameSetup(C.L, g); C.rosters = s.rosters; C.sc = l.sc; const b = l.snap.box; return C.result({ score: l.snap.score, quarter: l.snap.quarter, box: { ...b, players: new Map(b.players) } }); }
function mergeLive(C, g, l, r, box) {
  const p = partOf(C, g, l); for (const x of p.rows) { if (!x.pid) continue; const y = box.get(x.pid); if (!y) { r.rows.push(x); continue; } for (const k in x) if (typeof x[k] === 'number' && k !== 'pid' && k !== 'num' && k !== 'team') y[k] = /Long$/.test(k) ? Math.max(y[k] || 0, x[k]) : (y[k] || 0) + x[k]; }
  r.team = r.team.map((t, i) => { const o = { ...t }; for (const k in p.team[i]) if (typeof p.team[i][k] === 'number') o[k] = (o[k] || 0) + p.team[i][k]; return o; }); r.sc = [...p.sc, ...r.sc]; r.mine = true; r.rows.forEach((x) => { delete x.man; });
}
