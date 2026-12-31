// The season's front page. One thing at a time: which team; the game that waits, what it is about and the one decision before it; the score
// of a game he lets run; the cup. Tables, contracts and scouting lie behind it (season.js), and nobody has to go there.
import { node, refs, htmlCell, textCell, classCell, attrCell, esc, clockText, quarterText } from '../dom.js';
import { icon } from '../icons.js';
import { shirtSVG } from '../kit.js';
import { playArt } from '../playart.js';
import { LEVELS, matchSetup } from '../setup.js';
import { playCard } from '../../app/cards.js';
import * as S from '../../football/season.js';
import { TEAM } from '../../football/teams.js';
import { OFF } from '../../football/playbook/index.js';
import { logoSVG } from '../../football/logos.js';
import { ahead, after, starOf } from '../../football/news.js';
import { offers, focusOf } from '../../football/focus.js';
import { styleOf } from '../../football/road.js';
import { scouting } from '../../football/scouting.js';
import { dateOf } from '../../football/climate.js';

const NTH = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'last'], SKY = { clear: 'clear', cloudy: 'cloudy', rain: 'rainy', snow: 'snowy' }, HOUR = { day: 'afternoon', dusk: 'evening', night: 'night' };
const LAST = { won: 'You win', lost: 'You lose', tie: 'A tie' }, WORTH = [['pass', 'Passing'], ['run', 'Running'], ['coverage', 'Coverage'], ['front', 'Front']], AWARDS = [['mvp', 'Most valuable player'], ['def', 'Best defender'], ['rookie', 'Rookie of the year']];
const where = (g, own) => `${g.h === own ? 'At home' : `At ${TEAM[g.h].city}`}, ${SKY[g.weather]}\u00a0${HOUR[g.time]}`;

/** What comes after a finished week: the words of the big button, here and after a game he has played (post.js). */
export function onward(L) { const g = S.playing(L) ? S.gameOf(L, L.user) : null; return { onB: g ? 'Next week' : 'Go on', onS: g ? `${S.weekName(g.w)}, ${g.h === L.user ? `${TEAM[g.a].city} comes to you` : `at ${TEAM[g.h].city}`}` : S.playing(L) ? 'The last four play on without you' : L.history[L.history.length - 1].champ === L.user ? 'The cup is yours' : 'The cup is given' }; }

export function createWeek(env, bus, nav) {
  const el = node(`<section class="title fin sit week">
    <div class="title-stage" data-ref="stage"></div>
    <header class="fin-t"><p data-ref="over"></p><h1 data-ref="head"></h1><p class="sit-s" data-ref="say"></p></header>
    <nav class="menu"><div class="bill tally" data-ref="tally"></div><div class="wk" data-ref="body"></div>
      <div class="start"><button class="go-now" data-ref="on" data-focus data-default><b data-ref="onB"></b><span data-ref="onS"></span>${icon('next')}</button><button class="go-new" data-ref="side" data-focus></button></div>
      <div class="wk-r" data-ref="row"></div><div class="fin-b" data-ref="tiles"></div></nav></section>`);
  const r = refs(el), over = textCell(r.over), head = textCell(r.head), say = textCell(r.say), tally = htmlCell(r.tally), body = htmlCell(r.body), onB = textCell(r.onB), onS = textCell(r.onS), side = htmlCell(r.side), row = htmlCell(r.row), tiles = htmlCell(r.tiles), split = classCell(el, 'kept'), won = classCell(el, 'won'), mode = attrCell(el, 'data-mode');
  let C = null, m = null, seen = -1, now = null, film = null, making = null; // making: { slot, i: which team, quick, level } while a season is being set up
  const ask = (o) => bus.emit('season', o), sound = (name) => bus.emit('sound', { name });

  // ---------------------------------------------------------------- pieces
  const half = (id, big = '', small = '', less = false) => { const t = TEAM[id]; return `<span class="bill-t${less ? ' less' : ''}" style="--bg:${t.colors.primary};--fg:${t.colors.onPrimary}">${logoSVG(id, { size: 40 })}<span style="--n:${Math.max(7, t.nick.length)}"><b data-ab="${t.abbr}">${esc(t.nick)}</b>${small ? `<i>${small}</i>` : ''}</span><em class="n">${big}</em></span>`; };
  const mine = (L, g) => (g.h === L.user ? [g.h, g.a] : [g.a, g.h]);
  /** His half on the left, whatever the venue. */
  const score = (L, g, s, chip) => { const i = g.h === L.user || g.a !== L.user ? 0 : 1, [a, b] = [i ? g.a : g.h, i ? g.h : g.a]; return half(a, s[i], '', s[i] < s[1 - i]) + half(b, s[1 - i], '', s[1 - i] < s[i]) + `<i class="n" data-chip>${chip}</i>`; };
  const table = (L) => { const T = S.standings(L); return `<button class="wk-t" data-do="page:league" data-focus aria-label="The table">${T.map((t, i) => `<span class="${t.id === L.user ? 'me' : ''}${i < 4 ? ' in' : ''}">${logoSVG(t.id, { size: 40 })}<b class="n">${S.recordText(t)}</b></span>`).join('')}</button>`; };
  const tile = (what, name, pic) => `<button class="tile" data-do="${what}" data-focus>${pic.startsWith('<') ? pic : icon(pic)}<b>${name}</b></button>`;
  const usual = (L) => tile('page:team', 'Your men', shirtSVG(TEAM[L.user].uniforms.home, { num: starOf(L, L.user).num })) + (S.playing(L) && S.gameOf(L, L.user) ? tile('page:scout', 'Scout them', 'eye') : '') + tile('page:news', 'News', 'news') + tile('quit', 'Title', 'back');
  const pic = (L, g, x) => { const [own, vs] = mine(L, g), kit = m?.progress?.kits(TEAM[g.h], TEAM[g.a], g.h === L.user ? 0 : 1) || ['home', 'away'], u = (id) => TEAM[id].uniforms[kit[id === g.h ? 0 : 1]], a = x.art; return a.shirt !== undefined ? shirtSVG(u(a.theirs ? vs : own), { num: a.shirt }) : a.play ? playArt(playCard(OFF[a.play])) : a.big ? `<strong class="n">${a.big}</strong>` : icon(a.icon); };
  const duel = (L, g) => ({ scene: 'duel', home: TEAM[g.h], away: TEAM[g.a], user: g.h === L.user ? 0 : 1, faces: [[starOf(L, g.h)], [starOf(L, g.a)]], time: g.time, weather: g.weather });
  /** The man of a game or of a year, with the ball, and two of his team behind him. */
  const hero = (man, id, vs, won, g) => { const t = C.L.teams[id], rest = t.men.filter((x) => x.pid !== man.pid && !x.out && ['QB', 'WR', 'DE', 'MLB'].includes(x.pos)).slice(0, 3), full = t.men.find((x) => x.pid === man.pid) || rest[0]; return { scene: 'post', home: TEAM[id], away: TEAM[vs], user: id === C.L.user ? 0 : 1, faces: [rest, rest], star: { man: full, team: 0, num: full.num, won, ball: !['DE', 'DT', 'OLB', 'MLB', 'CB', 'FS', 'SS'].includes(full.pos) }, time: g.time, weather: g.weather }; };

  // ---------------------------------------------------------------- what the page can be
  const PAGES = {
    /** No season yet: one of eight teams, its best men in the picture, how it plays in one line. */
    pick() {
      const id = S.IDS[making.i], t = TEAM[id], q = m?.ratings?.[id], men = scouting(t).men, opt = (key, list) => `<div class="sit-tabs">${list.map(([v, name]) => `<button data-do="set:${key}:${v}" data-focus class="${making[key] === v ? 'on' : ''}">${name}</button>`).join('')}</div>`;
      return { over: 'Pick your team', head: t.nick, say: `${t.city}. ${styleOf(id)}. ${men[0].last} throws, ${men[1].last} carries it.`.replace(/, (\S+) carries it/, men[1].pos === 'HB' ? ', $1 carries it' : ', $1 catches it'), tally: '',
        body: `<div class="wk-t">${S.IDS.map((x, i) => `<button data-do="team:${i}" data-focus class="${i === making.i ? 'me' : ''}" aria-label="${TEAM[x].city}">${logoSVG(x, { size: 40 })}<b>${TEAM[x].abbr}</b></button>`).join('')}</div>` + (q ? `<div class="figs">${WORTH.map(([k, name]) => `<div><p><b class="n">${q[k]}</b></p><span>${name}</span></div>`).join('')}</div>` : '') + opt('quick', [['yes', 'Short games, your drives'], ['no', 'Full games']]) + opt('level', LEVELS.map((x) => [x.id, x.label])),
        onB: 'Start', onS: 'Fourteen weeks, then the last four play for the cup', row: '',
        tiles: (C.index.slots.some(Boolean) ? tile('page:slots', 'Your seasons', 'trophy') : '') + tile('quit', 'Title', 'back'), stage: { home: t, away: TEAM[S.IDS[(making.i + 1) % 8]], user: 0 } };
    },
    /** The game that waits. */
    before(L) {
      const g = S.gameOf(L, L.user), [own, vs] = mine(L, g), T = S.standings(L), at = (id) => T.find((x) => x.id === id), A = ahead(L, g), f = S.forecast(L, g), by = Math.round(Math.abs(f.margin)), fav = f.margin >= 0 ? g.h : g.a, F = focusOf(L), rec = (id) => S.recordText(at(id));
      return { over: `${S.weekName(g.w)}, ${dateOf(g.w).text}`, head: A.head, say: A.line, tally: half(own, rec(own), L.week ? `${NTH[at(own).seed]} of eight`.replace(/^./, (c) => c.toUpperCase()) : '') + half(vs, rec(vs), L.week ? `${NTH[at(vs).seed]} of eight`.replace(/^./, (c) => c.toUpperCase()) : '') + `<i>${g.h === own ? 'vs' : 'at'}</i>`,
        body: `<p class="wk-q">This week you work on</p><div class="wk-c">${offers(L).map((x) => `<button data-do="focus:${x.id}" data-focus class="${x.id === F.id ? 'on' : ''}" aria-pressed="${x.id === F.id}"><span class="wk-p">${pic(L, g, x)}</span><b>${esc(x.name)}</b></button>`).join('')}</div><p class="wk-g">${esc(F.gain)}</p>`,
        onB: 'Play', onS: `${where(g, own)}. ${by ? `${fav === own ? 'Favored' : 'Underdog'}\u00a0by\u00a0${by}` : 'Nobody is favored'}`, side: ['sim', 'eye', 'Watch the result'], row: table(L), tiles: usual(L), stage: duel(L, g) };
    },
    /** He has left it in the middle. */
    live(L) {
      const g = S.gameOf(L, L.user), c = C.live, i = g.h === L.user ? 0 : 1, d = c.score[i] - c.score[1 - i], when = c.half ? 'halftime' : c.quarter > 4 ? 'overtime' : `${clockText(c.clock)} left in the ${['1st', '2nd', '3rd', '4th'][c.quarter - 1]}`;
      return { over: `${S.weekName(g.w)}. Your game is waiting`, head: `${d > 0 ? `Up ${d}` : d < 0 ? `Down ${-d}` : 'All square'}, ${when}`, say: '', tally: score(L, g, c.score, c.half ? 'Half' : c.quarter > 4 ? 'OT' : `${quarterText(c.quarter)}`), body: '', onB: 'Go on', onS: 'Where you left it', go: 'resume', side: ['sim', 'eye', 'Watch the rest'], row: table(L), tiles: usual(L), stage: duel(L, g) };
    },
    /** The score comes in by itself. */
    film(L) {
      const g = film.g, rows = g.r.sc.slice(0, film.n), last = rows[rows.length - 1];
      return { over: `${S.weekName(g.w)}, ${where(g, L.user).replace(/^A/, 'a')}`, head: film.n ? (last[3] === last[4] ? 'All square' : `${TEAM[last[3] > last[4] ? g.h : g.a].city} ${Math.max(last[3], last[4])}-${Math.min(last[3], last[4])}`) : 'Here they go', say: '', tally: score(L, g, last ? [last[3], last[4]] : [0, 0], ''), body: `<div class="wk-l">${rows.slice(-4).reverse().map(([t, q, c, h, a, text], i) => `<p class="${i ? '' : 'new'}"><s style="background:${TEAM[t ? g.a : g.h].colors.primary}"></s><i class="n">${q > 4 ? 'OT' : `Q${q} ${clockText(c)}`}</i><b>${esc(text.replace(', kick good', ''))}</b><em class="n">${g.h === L.user ? `${h}-${a}` : `${a}-${h}`}</em></p>`).join('')}</div>`, onB: 'To the end', onS: 'Everything that scored', go: 'skip', row: '', tiles: '', stage: duel(L, g) };
    },
    after(L) {
      const w = C.was.w, A = after(L, w), g = A.g, T = S.standings(L), me = T.find((x) => x.id === L.user), W = A.won === null ? L.user : S.winner(g);
      return { over: `${A.won === null ? LAST.tie : A.won ? LAST.won : LAST.lost}. ${S.recordText(me)}, ${NTH[me.seed]} of eight`, head: A.head, say: A.line, won: A.won, tally: score(L, g, g.r.s, g.r.ot ? 'OT' : 'Final'), body: C.was.brought ? `<p class="wk-g wk-w">${esc(C.was.brought)}</p>` : '', ...onward(L), go: 'seen', side: [`box:${L.games.indexOf(g)}`, 'board', 'Box score'], row: S.playing(L) ? table(L) : '', tiles: usual(L), stage: hero(A.star, W, S.otherTeam(g, W), true, g) };
    },
    /** The playoffs without him. */
    out(L) {
      const G = S.gamesIn(L, L.week), last = L.week > S.WEEKS, me = S.standings(L).find((x) => x.id === L.user), g = G[0];
      return { over: S.weekName(L.week), head: last ? `${TEAM[g.a].city} against ${TEAM[g.h].city} for the cup` : 'The last four play on without you', say: `You finished ${NTH[me.seed]}, ${S.recordText(me)}. Next year you start level with everybody.`, tally: half(g.h, S.recordText(S.standings(L).find((x) => x.id === g.h))) + half(g.a, S.recordText(S.standings(L).find((x) => x.id === g.a))) + '<i>vs</i>', body: '', onB: 'See who wins it', onS: last ? 'One game' : 'Two semi-finals and the last game', go: 'simTo:16', row: '', tiles: usual(L), stage: duel(L, g) };
    },
    /** The cup, the men of the year, and the next one. */
    cup(L) {
      const h = L.history[L.history.length - 1], me = h.champ === L.user, g = L.games[L.games.length - 1], n = L.history.filter((x) => x.champ === L.user).length, man = h.awards.final, end = { final: 'You lost the last game of the year', semi: 'You went out in the semi-final', out: `You finished ${NTH[h.me.seed]}` }[h.me.end], under = L.phase !== 'review';
      return { over: `Season ${h.y}`, head: me ? 'You are champions' : `${TEAM[h.champ].city} wins the cup`, say: me ? `${h.me.rec}, and nobody left to beat. ${n > 1 ? `Your ${NTH[n] || `${n}th`} title.` : 'Your first title.'}` : `${end}, ${h.me.rec}.`, won: me, tally: half(h.champ, h.score[0]) + half(h.second, h.score[1], '', true) + `<i class="n">${g.r?.ot ? 'OT' : 'Final'}</i>`,
        body: `<div class="wk-a">${AWARDS.map(([k, name]) => [h.awards[k], name]).filter((x) => x[0]).map(([a, name]) => { const f = S.findMan(L, a.pid); return `<div>${shirtSVG(TEAM[a.team].uniforms.home, { num: f?.m.num ?? '' })}<p><b>${esc(a.name.replace(/^(\S)\S* /, '$1. '))}</b><span>${name}</span></p></div>`; }).join('')}</div>`,
        onB: 'Next season', onS: under ? 'The coach does what is left of the summer' : 'Your best men stay with you', go: 'summer', side: ['hand', 'dials', under ? 'Finish it yourself' : 'Do it yourself'], row: '', tiles: tile('page:league', 'Table', 'board') + tile('page:news', 'News', 'news') + tile('page:slots', 'Seasons', 'trophy') + tile('quit', 'Title', 'back'), stage: { ...hero(man, h.champ, h.second, true, { time: 'night', weather: 'clear' }), cup: true } };
    },
  };
  const which = () => { const L = C.L; if (making || !L) { making ||= fresh(0); return 'pick'; } if (C.was && !C.was.seen) { if (after(L, C.was.w)) { const key = `${C.was.y}.${C.was.w}`; if (film?.key !== key) { const g = after(L, C.was.w).g; film = { key, g, n: C.was.from || 0, t: 0, gone: 0, done: false }; } return film.done ? 'after' : 'film'; } C.was = null; } return !S.playing(L) ? 'cup' : !S.gameOf(L, L.user) ? 'out' : C.live ? 'live' : 'before'; };
  const fresh = (slot) => ({ slot, i: Math.max(0, S.IDS.indexOf(m?.settings?.user === 1 ? m.settings.away : m?.settings?.home)), quick: 'yes', level: matchSetup().difficulty });

  function draw() {
    if (!C) return; const name = which(), was = mode.now, p = PAGES[name](C.L); seen = C.version; now = p; mode(name); mode.now = name; el.style.setProperty('--n', p.head.length);
    over(p.over); head(p.head); say(p.say); tally(p.tally); body(p.body); onB(p.onB); r.on.style.setProperty('--m', p.onB.length); onS(p.onS); won(!!p.won); split(!!p.side); r.tally.hidden = !p.tally; r.side.hidden = !p.side; if (p.side) { side(`${icon(p.side[1])}<b>${p.side[2]}</b>`); r.side.dataset.do = p.side[0]; } r.on.dataset.do = p.go || (name === 'pick' ? 'create' : 'play'); row(p.row); r.row.hidden = !p.row; tiles(p.tiles);
    if (was !== name && env.device !== 'touch' && el.classList.contains('on')) r.on.focus({ preventScroll: true }); requestAnimationFrame(show);
  }
  const show = () => { const b = r.stage.getBoundingClientRect(), o = el.getBoundingClientRect(), s = now?.stage; if (!s || !b.height || !o.width) return; const foot = b.left - o.left < 9 && s.scene === 'duel' ? r.head.parentNode.getBoundingClientRect().top + 6 : b.bottom; /* on a phone two men stand above the words, not behind them */ bus.emit('stage', { kits: m?.progress ? m.progress.kits(s.home, s.away, s.user) : ['home', 'away'], star: null, ...s, window: [(b.left - o.left) / o.width, (b.top - o.top) / o.height, (b.right - o.left) / o.width, (foot - o.top) / o.height] }); };

  const DO = {
    play() { ask({ do: 'play' }); }, resume() { ask({ do: 'resume' }); }, sim() { ask({ do: 'sim' }); }, seen() { ask({ do: 'seen' }); }, summer() { ask({ do: 'summer' }); }, simTo(w) { ask({ do: 'simTo', week: +w }); }, focus(id) { ask({ do: 'focus', id }); },
    skip() { film.done = true; draw(); }, hand() { if (C.L.phase === 'review') ask({ do: 'next' }); nav.show('league', { tab: 'week' }); }, box(id) { nav.show('league', { page: 'box', id }); }, page(tab) { nav.show('league', { tab }); }, quit() { making = null; nav.show('title'); },
    team(i) { making.i = +i; draw(); r.body.querySelector('.me')?.focus({ preventScroll: true }); }, set(key, v) { making[key] = v; draw(); r.body.querySelector(`[data-do="set:${key}:${v}"]`)?.focus({ preventScroll: true }); },
    create() { const { slot, i, quick, level } = making; making = null; ask({ do: 'create', slot, user: S.IDS[i], quick: quick === 'yes', difficulty: level, seed: (Date.now() % 4e9) | 0 }); },
  };
  el.addEventListener('click', (e) => { const b = e.target.closest('[data-do]'); if (!b || !C) return; const [what, ...x] = b.dataset.do.split(':'); sound(what === 'quit' ? 'back' : ['team', 'set', 'focus'].includes(what) ? 'move' : 'select'); DO[what](...x); if (what === 'focus') r.body.querySelector('.on')?.focus({ preventScroll: true }); });
  return {
    el, covers: false,
    enter(p, model) { if (model) m = model; C = m?.career || C; if (!C) return; if (p?.slot !== undefined) making = fresh(p.slot); else if (!C.L && C.latest) C.open(C.latest.slot); draw(); },
    update(model, dt = 0) {
      m = model; C = model.career || C; if (!C) return; if (C.version !== seen) { if (making && C.index.slots[making.slot]) { making = null; if (!C.L && C.latest) C.open(C.latest.slot); } return draw(); } /* (one of his seasons has come in from another device) */ if (mode.now !== 'film' || film.done) return;
      // the clock runs from one score to the next, faster than any clock
      const g = film.g, sc = g.r.sc, Q = C.L.minutes * 60, at = (x) => (x[1] - 1) * Q + (x[1] > 4 ? 0 : Q - x[2]), a = film.n ? at(sc[film.n - 1]) : 0, b = film.n < sc.length ? at(sc[film.n]) : Math.max(4 * Q, a), step = Math.max(0.55, Math.min(1.05, 7 / (sc.length + 1))); film.t += dt; const s = a + (b - a) * Math.min(1, film.t / step), q = Math.min(3, Math.floor(s / Q)), chip = r.tally.querySelector('[data-chip]');
      if (chip) chip.textContent = s >= 4 * Q && film.n && sc[film.n - 1][1] > 4 ? 'OT' : `Q${q + 1} ${clockText(Math.max(0, (q + 1) * Q - s))}`; if (film.t < step) return; film.t = 0; if (film.n < sc.length) { film.n++; sound('move'); } else film.done = true; draw();
    },
    relayout() { requestAnimationFrame(show); },
    back() { if (making && C?.L) { making = null; draw(); return true; } DO.quit(); return true; },
    step(d) { if (mode.now === 'pick') { DO.team((making.i + d + 8) % 8); sound('move'); } else if (mode.now === 'before') { const all = offers(C.L), i = all.findIndex((x) => x.id === focusOf(C.L).id); DO.focus(all[(i + d + all.length) % all.length].id); sound('move'); } },
  };
}
