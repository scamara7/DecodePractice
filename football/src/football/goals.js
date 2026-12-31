// What becomes of whoever plays: forty goals, twenty levels and what each of them brings. Count watches one game and writes down what his
// team did in it; add() puts that into the books of his career and says what is new. Nothing here knows of a screen or a store.

const max = Math.max, mph = (v) => Math.hypot(v.x, v.z) * 2.2369;
/** One game in numbers, his side only. */
const blank = () => ({ yards: 0, rush: 0, pass: 0, td: 0, tdPass: 0, tdDef: 0, first: 0, long: 0, catch: 0, air: 0, broken: 0, brokenOne: 0, hit: 0, sacks: 0, takes: 0, picks: 0, fourth: 0, perfect: 0, speed: 0, ankles: 0, hurdles: 0, trucks: 0, flips: 0, hands: 0, streak: 0, kick: 0, calls: {}, won: 0, by: 0, back: 0, late: 0, shut: 0 });

export class Count {
  /** from: what was written down before the page was closed in the middle of it. */
  constructor(sim, me, from = null) { this.sim = sim; this.me = me; this.r = { ...blank(), ...from }; this.rows = sim.game.box.plays.length; this.drive = null; this.clean = true; this.n = 0; this.got = 0; this.runs = 0; this.who = new Set(); this.worst = 0; }
  event(e) {
    const P = this.sim.players, { r, me } = this, his = (id) => id >= 0 && P[id].team === me;
    if (e.type === 'breakTackle') { if (his(e.by)) { r.broken++; this.runs++; r.brokenOne = max(r.brokenOne, this.runs); } }
    else if (e.type === 'snap') this.runs = 0;
    else if (e.type === 'hit') { if (his(e.a)) r.hit = max(r.hit, Math.round(e.force)); }
    else if (e.type === 'impact') { if (!his(e.by)) return; if (e.name === 'Ankles') r.ankles++; else if (e.name === 'Hurdled') r.hurdles++; else if (e.name === 'Truck' || e.name === 'Stiff arm') r.trucks++; else if (e.name === 'Flipped') r.flips++; }
    else if (e.type === 'fieldgoal') { if (e.good && !e.pat && his(e.by)) r.kick = max(r.kick, Math.round(e.dist)); }
    else if (e.type === 'touchdown' && e.team === me) r.td++;
  }
  /** Once a tick: the speed of the man with the ball, and every play that has just been written into the box score. */
  tick() {
    const { sim, me, r } = this, g = sim.game, L = g.box.plays; this.worst = max(this.worst, g.score[1 - me] - g.score[me]);
    if (g.phase === 'live' && sim.ball.state === 'held' && sim.ball.holder >= 0) { const c = sim.players[sim.ball.holder]; if (c.team === me) r.speed = max(r.speed, mph(c.v)); }
    if (L.length < this.rows) this.rows = 0; while (this.rows < L.length) this.play(L[this.rows++], g);
  }
  play(p, g) {
    const { r, me } = this; if (p.kind === 'special') return; const lost = p.res === 'int' || p.why === 'fumble', D = g.drive;
    if (p.team !== me) { if (p.res === 'sack') r.sacks++; if (p.res === 'int') r.picks++; if (D?.result && D.team !== me && /INT|FUMBLE|DEF/.test(D.result)) r.takes++; if (D?.result === 'DEF TD') r.tdDef++; if (p.down === 4 && D?.result === 'DOWNS') r.fourth++; return; }
    if (D !== this.drive) { this.drive = D; this.clean = true; this.n = 0; } this.n++; if (p.yards <= 0 || p.why === 'incomplete' || lost) this.clean = false;
    if (D?.result === 'TD' && this.clean && this.n > 4) r.perfect++; r.calls[p.off] = (r.calls[p.off] || 0) + 1; if (p.yards >= p.toGo) r.first++; const y = Math.round(p.yards);
    if (p.kind === 'run' || p.res === 'scramble') { r.rush += y; r.long = max(r.long, y); } else if (p.res === 'sack') r.pass += y;
    else if (p.res === 'comp' && !lost) { r.pass += y; r.catch = max(r.catch, y); r.air = max(r.air, Math.round(p.air || 0)); r.streak = max(r.streak, ++this.got); if (D?.result === 'TD') r.tdPass++; } else this.got = 0;
    r.yards = r.rush + r.pass;
  }
  /** The game is over. */
  end() {
    const g = this.sim.game, { r, me } = this, d = g.score[me] - g.score[1 - me], last = (g.box.scores || []).at(-1); r.hands = max(r.hands, [...g.box.players.values()].filter((x) => x.team === me && x.rec).length);
    r.won = d > 0 ? 1 : 0; r.by = d; r.back = d > 0 ? this.worst : 0; r.shut = d > 0 && !g.score[1 - me] ? 1 : 0; r.late = d > 0 && last?.team === me && (g.quarter > 4 || last.q === 4 && last.clock <= 60 && last.score[me] - last.points <= last.score[1 - me]) ? 1 : 0; return r;
  }
}

// ---------------------------------------------------------------- the books of a career
/** What a page and a goal can ask for: all.<number> is the sum of everything, best.<number> the most in one game (or in one play, for what is counted by the play). */
export const newCareer = () => ({ v: 1, xp: 0, games: 0, won: 0, lost: 0, run: 0, runBest: 0, pro: 0, allpro: 0, stars: 0, days: 0, titles: 0, all: {}, best: {}, calls: {}, got: {}, worn: {}, own: {} });   // worn: what he has on, by kind; own: the kinds he has chosen himself
const goal = (g, id, name, text, n, v, xp) => ({ id, g, name, text, n, v, xp }), best = (k) => (S) => S.best[k] || 0, all = (k) => (S) => S.all[k] || 0, own = (k) => (S) => S[k] || 0;
export const PARTS = [{ id: 'run', name: 'Run' }, { id: 'throw', name: 'Throw' }, { id: 'stop', name: 'Stop them' }, { id: 'win', name: 'Win' }, { id: 'stay', name: 'Keep at it' }];
export const GOALS = [
  goal('run', 'long15', 'Through the hole', 'Run for 15 yards on one play', 15, best('long'), 60), goal('run', 'truck1', 'Right through him', 'Run a man over, or keep him off with your arm', 1, best('trucks'), 60),
  goal('run', 'broken3', 'Three of them', 'Break three tackles in one run', 3, best('brokenOne'), 150), goal('run', 'hurdle1', 'Over the top', 'Hurdle a tackler', 1, best('hurdles'), 150), goal('run', 'ankles1', 'Broken ankles', 'Make a man fall with a juke or a spin', 1, best('ankles'), 150),
  goal('run', 'long40', 'Gone', 'Run for 40 yards on one play', 40, best('long'), 200), goal('run', 'speed21', 'Track speed', 'Reach 21 mph with the ball', 21, best('speed'), 200), goal('run', 'rush150', 'All day long', '150 yards on the ground in one game', 150, best('rush'), 250),

  goal('throw', 'td1', 'Six points', 'Throw a touchdown', 1, best('tdPass'), 60), goal('throw', 'hands5', 'Everybody eats', 'Throw to five different men in one game', 5, best('hands'), 100), goal('throw', 'air30', 'Let it fly', 'Complete a throw of 30 yards through the air', 30, best('air'), 100),
  goal('throw', 'streak10', 'Ten in a row', 'Complete ten throws in a row', 10, best('streak'), 150), goal('throw', 'tdpass3', 'Three of them count', 'Throw three touchdowns in one game', 3, best('tdPass'), 150), goal('throw', 'catch50', 'Catch and run', 'A catch that goes for 50 yards', 50, best('catch'), 200),
  goal('throw', 'pass300', 'The whole arm', '300 yards through the air in one game', 300, best('pass'), 200), goal('throw', 'air45', 'As far as it goes', 'Complete a throw of 45 yards through the air', 45, best('air'), 250),

  goal('stop', 'sack1', 'Got him', 'Sack the quarterback', 1, best('sacks'), 60), goal('stop', 'fourth1', 'Not today', 'Stop them on fourth down', 1, best('fourth'), 100), goal('stop', 'pick1', 'Thank you', 'Intercept a pass', 1, best('picks'), 100), goal('stop', 'hit1600', 'Heard upstairs', 'A 1,600-pound hit', 1600, best('hit'), 100),
  goal('stop', 'flip1', 'Head over heels', 'Turn a man upside down', 1, best('flips'), 150), goal('stop', 'sacks4', 'All night long', 'Four sacks in one game', 4, best('sacks'), 200), goal('stop', 'hit2000', 'The hardest hit', 'A 2,000-pound hit', 2000, best('hit'), 250), goal('stop', 'shut1', 'Nothing at all', 'Win without giving up a point', 1, best('shut'), 250),

  goal('win', 'won1', 'The first one', 'Win a game', 1, own('won'), 100), goal('win', 'perfect1', 'A perfect drive', 'Five plays or more, all of them forward, and a touchdown', 1, best('perfect'), 100), goal('win', 'by17', 'No contest', 'Win by 17', 17, best('by'), 100), goal('win', 'run3', 'Three in a row', 'Win three games in a row', 3, own('runBest'), 150),
  goal('win', 'late1', 'The last minute', 'Win it in the last minute, or in overtime', 1, best('late'), 200), goal('win', 'back7', 'Seven behind', 'Come back from seven points behind and win', 7, best('back'), 200), goal('win', 'pro1', 'With the grown-ups', 'Win a game on Pro', 1, own('pro'), 200), goal('win', 'allpro1', 'With the best', 'Win a game on All-Pro', 1, own('allpro'), 300),

  goal('stay', 'day3', 'Three days', 'Win the daily drive three days in a row', 3, own('days'), 150), goal('stay', 'yards1000', 'A thousand yards', 'Gain 1,000 yards, all games together', 1000, all('yards'), 100), goal('stay', 'calls30', 'The whole book', 'Call 30 different plays', 30, (S) => Object.keys(S.calls).length, 150), goal('stay', 'stars15', 'Fifteen stars', 'Earn 15 stars in the moments', 15, own('stars'), 200),
  goal('stay', 'broken50', 'Nobody holds you', 'Break 50 tackles, all games together', 50, all('broken'), 200), goal('stay', 'td50', 'Fifty times six', 'Score 50 touchdowns, all games together', 50, all('td'), 300), goal('stay', 'day7', 'A whole week', 'Win the daily drive seven days in a row', 7, own('days'), 300), goal('stay', 'title1', 'The trophy', 'Win the championship of a season', 1, own('titles'), 500),
];
export const GOAL = Object.fromEntries(GOALS.map((g) => [g.id, g]));
/** How far he is with it, 0 to 1. */
export const share = (S, g) => Math.min(1, Math.max(0, g.v(S)) / g.n);

// ---------------------------------------------------------------- levels, and what each of them brings
export const TOP = 20, needs = (level) => 300 + 100 * level;   // points from this level to the next
const TITLE = ['Walk-on', 'Backup', 'Starter', 'Captain', 'All-League', 'MVP', 'Legend'];
/** { level, title, at, of, f }: where he stands with so many points. */
export function levelOf(xp) { let level = 1, at = xp; while (level < TOP && at >= needs(level)) at -= needs(level++); return { level, title: TITLE[Math.min(TITLE.length - 1, Math.floor((level - 1) / 3))], at, of: needs(level), f: level < TOP ? at / needs(level) : 1 }; }
/** kind: 'finish' what the helmet is painted with, 'kit' a uniform every team has, 'joy' what a man does after a touchdown, 'ball', 'lamps' the light in the house when he scores. */
export const GIFTS = [
  [2, 'finish', 'matte', 'Matte helmet'], [3, 'joy', 'tdSpike', 'The spike'], [4, 'kit', 'dark', 'Lights out uniform'], [5, 'ball', 'night', 'Black ball'], [6, 'joy', 'tdSlide', 'Slide on the knees'], [7, 'finish', 'metallic', 'Metal flake helmet'], [8, 'lamps', 'team', 'House in your colors'], [9, 'joy', 'joyDance', 'The dance'],
  [10, 'kit', 'white', 'All white uniform'], [11, 'ball', 'old', 'Old leather ball'], [12, 'joy', 'tdGift', 'A ball for the stands'], [13, 'finish', 'pearl', 'Pearl helmet'], [14, 'lamps', 'gold', 'Golden light'], [15, 'joy', 'joyHammer', 'The hammer'], [16, 'kit', 'old', 'Leather helmet uniform'],
  [17, 'ball', 'white', 'White ball'], [18, 'joy', 'joyBump', 'Chest to chest'], [19, 'finish', 'chrome', 'Chrome helmet'], [20, 'kit', 'gold', 'Golden uniform'],
].map(([level, kind, id, name]) => ({ level, kind, id, name }));
export const giftOf = (kind, id) => GIFTS.find((g) => g.kind === kind && g.id === id) || null;

/** What one game is worth, in points: [what, how many]. */
const some = (n, what) => `${n} ${what}${n === 1 ? '' : 's'}`, worth = (r) => [[r.won ? 'Won' : 'Played', r.won ? 120 : 40], [some(r.yards, 'yard'), Math.round(Math.max(0, r.yards) / 2)], [some(r.td, 'touchdown'), r.td * 25], [some(r.sacks + r.takes, 'stop'), (r.sacks + r.takes) * 20], [some(r.broken, 'broken tackle'), r.broken * 5]].filter((x) => x[1] > 0);
/** The numbers of a game on top of all the others: sums, records, the plays he has called. */
function enter(S, r) { for (const k in r) if (typeof r[k] === 'number') { S.all[k] = (S.all[k] || 0) + r[k]; S.best[k] = max(S.best[k] ?? -99, r[k]); } for (const k in r.calls) S.calls[k] = (S.calls[k] || 0) + r.calls[k]; return S; }
/** Goals he has reached by these numbers and not before: into the books, and out as a list. */
function reach(S, by) { const L = GOALS.filter((g) => !S.got[g.id] && g.v(by) >= g.n); for (const g of L) { S.got[g.id] = S.games || 1; S.xp += g.xp; } return L; }
/** Points for something: { xp, parts, goals, from, to, gifts }. */
function pay(S, parts, by = S) { const was = S.xp, from = levelOf(was); S.xp += parts.reduce((s, x) => s + x[1], 0); const goals = reach(S, by), to = levelOf(S.xp); return { xp: S.xp - was, parts, goals, from, to, gifts: GIFTS.filter((g) => g.level > from.level && g.level <= to.level) }; }
/** One game (or a situation: part) goes into the books. r = Count.end(). */
export function add(S, r, { part = false, level = '' } = {}) {
  enter(S, r); if (!part) { S.games++; if (r.won) { S.won++; S.run++; S.runBest = max(S.runBest, S.run); if (level === 'pro' || level === 'allpro' || level === 'real') S.pro++; if (level === 'allpro' || level === 'real') S.allpro++; } else if (r.by < 0) { S.lost++; S.run = 0; } }
  return pay(S, part ? worth(r).slice(1).map(([w, n]) => [w, Math.round(n / 2)]).filter((x) => x[1]) : worth(r));
}
/** In the middle of a game: what he has reached with the count so far (r) is his at once. The game itself goes into the books when it is over. */
export const early = (S, r) => pay(S, [], enter({ ...S, all: { ...S.all }, best: { ...S.best }, calls: { ...S.calls } }, r));
/** Stars from a situation: how many new ones, how many he has in all, and his days in a row. */
export function addStars(S, fresh, stars, days) { S.stars = stars; S.days = max(S.days, days); return pay(S, fresh ? [[`${fresh} star${fresh > 1 ? 's' : ''}`, fresh * 40]] : []); }
/** The championship. */
export function addTitle(S) { S.titles++; return pay(S, [['Champions', 400]]); }
/** The goals he is nearest to, not reached yet: what the pages show him next. */
export const near = (S, n = 3) => GOALS.filter((g) => !S.got[g.id]).map((g) => [g, share(S, g)]).sort((a, b) => b[1] - a[1] || a[0].xp - b[0].xp).slice(0, n).map((x) => x[0]);
/** The same man's books from two devices: the fuller one, with the goals and the records only the other one has. */
export function both(a, b) {
  const [S, o] = b.xp > a.xp ? [b, a] : [a, b], R = { ...newCareer(), ...S, got: { ...o.got, ...S.got }, best: { ...S.best } }; for (const k of ['runBest', 'pro', 'allpro', 'stars', 'days', 'titles']) R[k] = max(S[k], o[k]); for (const k in o.best) R.best[k] = max(S.best[k] ?? -99, o.best[k]); return R;
}
/** Joins two reports about the same evening. */
export const join = (a, b) => (!a ? b : !b ? a : { xp: a.xp + b.xp, parts: [...a.parts, ...b.parts], goals: [...a.goals, ...b.goals], from: a.from, to: b.to, gifts: [...a.gifts, ...b.gifts] });
