// After the game: how it went in one line, the man who decided it in the shirt he got dirty, three numbers, and the next game where
// Play lies on the title. The box score waits behind it: the line, the two teams against each other, what only this game can measure, and the men.
import { node, refs, htmlCell, textCell, classCell, esc, clockText, quarterText, fixed } from '../dom.js';
import { gaugeHTML } from '../ruler.js';
import { icon } from '../icons.js';
import { logoSVG } from '../../football/logos.js';
import { TEAM } from '../../football/teams.js';
import { footer } from '../screens.js';
import { quickOf, readySetup } from './teams.js';
import { book, kickoffOf, road } from '../setup.js';
import { dailyTile } from './daily.js';
import { levelBar } from './card.js';
import { onward } from './week.js';

export function createPost(env, bus, nav) {
  const tile = (go, name, pic, ref = '') => `<button class="tile" ${go} data-focus${ref ? ` data-ref="${ref}"` : ''}>${icon(pic)}<b>${name}</b></button>`;
  const el = node(`<section class="title fin fulltime">
    <div class="title-stage" data-ref="stage"></div>
    <header class="fin-t"><p data-ref="over"></p><h1 data-ref="head"></h1><div class="fin-who" data-ref="who"></div></header>
    <nav class="menu">
      <div class="bill tally" data-ref="tally"></div><div class="figs" data-ref="figs"></div><p class="wk-g wk-w" data-ref="work"></p><div data-ref="xp"></div><div class="road" data-ref="road"></div>
      <button class="go-now" data-ref="on" data-focus data-default><b data-ref="onB"></b><span data-ref="onS"></span>${icon('next')}</button>
      <div class="title-day" data-ref="day"></div>
      <div class="fin-b">${tile('data-fin="film"', 'Best play', 'play', 'film')}${tile('data-go="box"', 'Box score', 'board')}${tile('data-fin="teams"', 'Teams', 'swap', 'teams')}${tile('data-fin="quit"', 'Title', 'back', 'quit')}</div>
    </nav></section>`);
  const r = refs(el), over = textCell(r.over), head = textCell(r.head), who = htmlCell(r.who), tally = htmlCell(r.tally), figs = htmlCell(r.figs), way = htmlCell(r.road), work = textCell(r.work), onB = textCell(r.onB), onS = htmlCell(r.onS), won = classCell(el, 'won'), day = dailyTile(env, bus, nav, 'post'); let m = null, told = null, next = null;
  if (day) r.day.append(day.el); const bar = levelBar(bus); r.xp.replaceWith(bar.el);

  function draw() {
    const S = m.story, score = m.game.score, season = !!m.career?.on; if (!S) return; const me = m.userTeam === 1 ? 1 : 0, own = m.teams[me].id, them = m.teams[1 - me].id; if (S.quick && S.won !== null && !S.books) { S.books = book(S.won, own, them); nav.setup.chosen = false; } over(S.books ? `${S.over}. ${S.books}` : S.over); head(S.title); won(S.won === true);
    who(S.star ? `<b class="n" style="background:${m.teams[S.star.team].colors.primary};color:${m.teams[S.star.team].colors.onPrimary}">${S.star.num}</b><p><strong>${esc(S.star.last)}</strong>${esc(S.star.line)}</p>` : '');
    tally([1, 0].map((i) => { const t = m.teams[i]; return `<span class="bill-t${score[i] < score[1 - i] ? ' less' : ''}" style="--bg:${t.colors.primary};--fg:${t.colors.onPrimary}">${logoSVG(t.id, { size: 40 })}<span style="--n:${Math.max(7, t.nick.length)}"><b data-ab="${t.abbr}">${esc(t.nick)}</b></span><em class="n">${score[i]}</em></span>`; }).join(''));
    figs(S.figures.map(([v, what, whose]) => `<div><p><b class="n">${esc(v)}</b>${esc(what)}</p><span>${esc(whose)}</span></div>`).join(''));
    next = season || !S.quick ? null : quickOf(nav, m); if (next) bus.emit('coming', next.go); const stop = next?.stop, again = stop?.id === them; r.road.hidden = !stop; if (stop) way(road(own).map((s) => `<i class="${s.done ? 'done' : s.next ? 'next' : ''}">${logoSVG(s.id, { size: 40 })}${s.done ? icon('check') : ''}</i>`).join(''));
    const week = season && m.career.L ? onward(m.career.L) : null; onB(week ? week.onB : !stop || again ? 'Again' : 'Next game'); onS(week ? week.onS : !stop ? 'Same teams' : again ? S.won === false ? 'They owe you one' : 'Same teams' : `${stop.away ? 'At' : 'Against'} ${TEAM[stop.id].city}<i>. ${stop.line}</i>`);
    work(season && m.career.was?.brought || ''); r.work.hidden = !r.work.textContent; r.film.hidden = S.film === null; r.teams.hidden = r.quit.hidden = season;
  }
  const show = () => {
    const S = m?.story, b = r.stage.getBoundingClientRect(), o = el.getBoundingClientRect(); if (!S || !b.height) return;
    bus.emit('stage', { home: m.teams[0], away: m.teams[1], user: m.userTeam, star: S.star && { ...S.star, won: S.won !== false }, window: [(b.left - o.left) / o.width, (b.top - o.top) / o.height, (b.right - o.left) / o.width, (b.bottom - o.top) / o.height] });
  };
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b || !m) return; const what = b === r.on ? (m.career?.on ? 'quit' : 'on') : b.dataset.fin; if (!what) return; bus.emit('sound', { name: 'select' });
    if (what === 'quit') bus.emit('quit'); else if (what === 'film') bus.emit('film', { on: true, id: m.story.film }); else if (what === 'teams') nav.show('teams', { quick: m.story.quick });
    else bus.emit('startGame', next ? { ...next.go, again: true } : { ...kickoffOf(readySetup(nav, m)), userTeam: m.userTeam, again: true });
  });
  return {
    el, covers: false,
    enter(params, model) { if (model) m = model; told = null; requestAnimationFrame(show); },
    update(model) { m = model; day?.update?.(m); bar.update(m); if (m.story && m.story !== told) { told = m.story; draw(); show(); } },
    relayout() { requestAnimationFrame(show); },
  };
}

const pair = (v) => (Array.isArray(v) ? v : [0, 0]);
const num = (v) => (Number.isFinite(v) ? v : 0);
// label, how it is written, and the number the bar is drawn from
const ROWS = [
  ['Total yards', (t) => num(t.yards)], ['Passing', (t) => num(t.pass)], ['Rushing', (t) => num(t.rush)], ['Plays', (t) => num(t.plays)], ['First downs', (t) => num(t.first)],
  ['Third down', (t) => pair(t.third).join(' of '), (t) => { const [a, b] = pair(t.third); return b ? a / b : 0; }],
  ['Red zone', (t) => pair(t.red).join(' of '), (t) => { const [a, b] = pair(t.red); return b ? a / b : 0; }],
  ['Turnovers', (t) => num(t.turnovers)], ['Sacks taken', (t) => pair(t.sacks)[0]], ['Penalties', (t) => pair(t.penalties).join(' for ')  , (t) => pair(t.penalties)[1]],
  ['Possession', (t) => clockText(num(t.possession)), (t) => num(t.possession)],
];
const TABLES = [
  ['passing', 'Passing', [['C-A', (p) => `${num(p.cmp)}-${num(p.att)}`], ['Yds', (p) => num(p.yds)], ['TD', (p) => num(p.td)], ['Int', (p) => num(p.int)], ['Time', (p) => (p.ttt ? `${fixed(p.ttt, 1)}s` : '')]]],
  ['rushing', 'Rushing', [['Att', (p) => num(p.att)], ['Yds', (p) => num(p.yds)], ['Long', (p) => num(p.long)], ['TD', (p) => num(p.td)], ['Broke', (p) => num(p.broken)]]],
  ['receiving', 'Receiving', [['Rec', (p) => `${num(p.rec)}-${num(p.tgt)}`], ['Yds', (p) => num(p.yds)], ['Long', (p) => num(p.long)], ['TD', (p) => num(p.td)], ['Gap', (p) => (p.sep !== undefined ? `${fixed(p.sep, 1)}` : '')]]],
  ['defense', 'Defense', [['Tkl', (p) => num(p.tkl)], ['TFL', (p) => num(p.tfl)], ['Sack', (p) => num(p.sack)], ['Int', (p) => num(p.int)], ['PD', (p) => num(p.pd)]]],
];

/** The box score. */
export function createBox(env, bus, nav) {
  const el = node(`<section class="boxs paper"><header class="box-h" data-ref="head"></header><nav class="tabs" data-ref="tabs"></nav>
    <div class="box-b" data-ref="body"></div></section>`);
  el.append(footer('<button class="btn flag" data-go="films" data-focus data-default>Films</button>'));
  const r = refs(el), head = htmlCell(r.head), tabs = htmlCell(r.tabs), body = htmlCell(r.body);
  let tab = 'team', m = null, key = '';

  function draw() {
    const s = m.stats || {}, score = m.game.score, line = s.line || [[], []], quarters = Math.max(4, line[0]?.length || 0, line[1]?.length || 0);
    const win = score[0] === score[1] ? null : score[0] > score[1] ? 0 : 1, over = m.game.phase === 'final';
    const say = win === null ? 'All square' : `${m.teams[win].nick} ${over ? 'win' : 'lead'} by ${Math.abs(score[0] - score[1])}`;
    head(`<h2>${esc(say)}</h2><table><tr><th></th>${Array.from({ length: quarters }, (_, i) => `<th>${i < 4 ? i + 1 : quarterText(i + 1)}</th>`).join('')}<th></th></tr>` +
      [1, 0].map((i) => { const t = m.teams[i]; return `<tr style="--bg:${t.colors.primary};--fg:${t.colors.onPrimary}"><td class="tm">${logoSVG(t.id, { size: 28 })}<b>${t.abbr}</b></td>${Array.from({ length: quarters }, (_, q) => `<td class="n">${line[i]?.[q] ?? '-'}</td>`).join('')}<td class="n tot">${score[i]}</td></tr>`; }).join('') + '</table>');
    const measured = s.measured || [], have = [['team', 'Teams', !!s.team], ['measured', 'Measured', measured.length > 0], ...TABLES.map(([id, label]) => [id, label, !!s.players?.[id]?.length])].filter((x) => x[2]);
    if (!have.some((x) => x[0] === tab)) tab = have[0]?.[0] || 'team';
    tabs(have.map(([id, label]) => `<button data-tab="${id}" data-focus class="${id === tab ? 'on' : ''}">${label}</button>`).join(''));

    if (!have.length) { body('<p class="box-none">Numbers appear here once there is a play to count.</p>'); return; }
    if (tab === 'team') {
      const [h, a] = s.team, top = (t) => `style="background:${t.colors.primary}"`;
      body(`<div class="vs-rows">${ROWS.map(([label, show, val = show]) => {
        const x = num(val(a)), y = num(val(h)), sum = x + y || 1;
        return `<div class="vs-row"><b class="n">${show(a)}</b><span>${label}</span><b class="n">${show(h)}</b><i class="l"><u ${top(m.teams[1])} data-w="${(x / sum * 100).toFixed(1)}"></u></i><i class="r"><u ${top(m.teams[0])} data-w="${(y / sum * 100).toFixed(1)}"></u></i></div>`;
      }).join('')}</div>`);
      for (const u of r.body.querySelectorAll('u[data-w]')) u.style.width = `${u.dataset.w}%`;
    } else if (tab === 'measured') {
      body(`<div class="measured">${measured.map((x) => `<div>${gaugeHTML({ ...x, label: esc(x.label), min: x.min ?? 0, max: x.max ?? (parseFloat(String(x.value).replace(/,/g, '')) * 1.25 || 1) })}<p>${esc(x.who || '')}</p></div>`).join('')}</div>`);
    } else {
      const [id, , cols] = TABLES.find((t) => t[0] === tab);
      body(`<table class="men"><tr><th></th>${cols.map(([c]) => `<th>${c}</th>`).join('')}</tr>${s.players[id].map((p) => `<tr><td><i style="background:${m.teams[p.team]?.colors.primary}"></i><b>${esc(p.name)}</b> <span>${esc(p.num ?? '')}</span></td>${cols.map(([, f]) => `<td class="n">${esc(f(p))}</td>`).join('')}</tr>`).join('')}</table>`);
    }
  }

  el.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.tab) { tab = b.dataset.tab; r.body.scrollTop = 0; bus.emit('sound', { name: 'move' }); draw(); }
  });
  return {
    el, covers: true,
    enter(params, model) { if (!model) return; m = model; key = ''; tab = 'team'; },
    update(model) { m = model; const k = `${m.game.score}|${m.game.phase}|${m.stats?.team?.[0]?.plays}|${m.stats?.team?.[1]?.plays}`; if (k !== key) { key = k; draw(); } },
    step(d) { const all = [...r.tabs.children], i = all.findIndex((b) => b.dataset.tab === tab); all[(i + d + all.length) % all.length]?.click(); },
  };
}
