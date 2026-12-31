// One situation: what is going on, what has to be done, one button. The same page serves today's drive, the thirty moments and what became
// of the one he has just played; only the row of small fields under it differs (his days, or the six of a group).
import { node, refs, htmlCell, textCell, classCell, esc, clockText } from '../dom.js';
import { icon } from '../icons.js';
import { logoSVG } from '../../football/logos.js';
import { TEAM } from '../../football/teams.js';
import { GROUPS, MOMENTS, groupOf, momentOf, lineOf, starsOf, told } from '../../football/moments.js';
import { pickKits } from '../../football/uniforms.js';
import { dayName, leaf, starRow, until } from './daily.js';
import { levelBar } from './card.js';

const WEEK = 7, LEVEL = { rookie: 'Rookie', pro: 'Pro', allpro: 'All-Pro', real: 'Real' };
const groupName = (M) => GROUPS.find((g) => g.id === (M.day ? M.group : M.id.replace(/\d+$/, '')));

function createSituation(kind, env, bus, nav) {
  const after = kind === 'verdict', tile = (what, name, pic, ref = '') => `<button class="tile" data-sit="${what}" data-focus${ref ? ` data-ref="${ref}"` : ''}>${icon(pic)}<b${ref ? ` data-ref="${ref}B"` : ''}>${name}</b></button>`;
  const el = node(`<section class="title fin sit ${kind}">
    <div class="title-stage" data-ref="stage"></div>
    <header class="fin-t"><p data-ref="over"></p><h1 data-ref="head"></h1><p class="sit-s" data-ref="story"></p></header>
    <nav class="menu"><div class="goals" data-ref="goals"></div>
      <div class="bill tally" data-ref="tally"></div><div data-ref="xp"></div>
      <button class="go-now" data-ref="on" data-focus data-default><b data-ref="onB"></b><span data-ref="onS"></span>${icon('next')}</button>
      <div class="sit-tabs" data-ref="tabs"></div><div class="sit-row" data-ref="row"></div>
      <div class="fin-b">${after ? tile('again', 'Again', 'replay', 'again') + tile('film', 'Best play', 'play', 'film') : ''}${kind === 'moments' ? tile('daily', 'Daily drive', 'sun') : tile('list', 'Moments', 'star', 'list')}${tile('quit', after ? 'Title' : 'Back', 'back', 'quit')}</div>
    </nav></section>`);
  const r = refs(el), over = textCell(r.over), head = textCell(r.head), story = textCell(r.story), goals = htmlCell(r.goals), tally = htmlCell(r.tally), onB = textCell(r.onB), onS = textCell(r.onS), tabs = htmlCell(r.tabs), row = htmlCell(r.row), listB = r.listB ? textCell(r.listB) : () => {}, won = classCell(el, 'won'), shut = classCell(el, 'shut');
  let m = null, M = null, group = '', seen = -1, tick = 0; const bar = after ? levelBar(bus, 1700) : null; if (bar) r.xp.replaceWith(bar.el); else r.xp.remove();
  const T = () => m?.trials; let rung = null;
  /** Every new star lands with a sound, each one higher than the last (modes.css, star-in, says when). */
  const ring = () => { const R = T()?.result; if (!R || R === rung) return; rung = R; let n = 0; for (let k = 0; k < 3; k++) if (R.fresh >> k & 1) { const rate = [1, 1.26, 1.5][n++]; setTimeout(() => { if (el.classList.contains('on') && T()?.result === R) bus.emit('sound', { name: 'select', rate }); }, 620 + 280 * k); } };

  /** Which one is on the page. */
  function pick(id = '') { const t = T(); if (!t) return; if (kind === 'daily') M = t.day(id || undefined); else if (after) M = t.result?.M || null; else { M = momentOf(id) || M || t.next(null) || MOMENTS[0]; group = M.id.replace(/\d+$/, ''); } draw(); requestAnimationFrame(show); }
  function draw() {
    const t = T(); if (!t || !M) return; const R = after ? t.result : null, mask = R ? R.mask : t.mask(M), open = t.open(M), g = groupName(M), i = M.day ? 0 : groupOf(g.id).indexOf(M) + 1, texts = starsOf(M).map((x) => told(M, x)); seen = t.version;
    over(R ? (M.day ? `Daily drive. ${dayName(M.day)}` : `${g.name}, ${i} of 6`) : M.day ? `Daily drive. ${dayName(M.day)}` : `${g.name}, ${i} of 6. ${LEVEL[M.level]}`);
    head(R ? R.title : M.title); story(R ? '' : open ? told(M, M.story) : 'Win the one before it, and it opens.'); won(!!R?.won); shut(!open);
    goals(texts.map((x, k) => `<div class="goal${mask >> k & 1 ? ' got' : ''}${R && R.fresh >> k & 1 ? ' fresh' : ''}" style="--i:${k}">${icon('star')}<span>${esc(x)}</span></div>`).join(''));
    const me = TEAM[M.me], them = TEAM[M.them], end = R && m.game ? m.game.score : null, score = end ? [end[M.away ? 1 : 0], end[M.away ? 0 : 1]] : M.score, left = R ? clockText(m.game.clock) : (M.q || 4) > 4 ? 'OT' : clockText(M.clock);
    tally([[me, score[0], score[1]], [them, score[1], score[0]]].map(([x, a, b]) => `<span class="bill-t${a < b ? ' less' : ''}" style="--bg:${x.colors.primary};--fg:${x.colors.onPrimary}">${logoSVG(x.id, { size: 40 })}<span style="--n:${Math.max(7, x.nick.length)}"><b data-ab="${x.abbr}">${esc(x.nick)}</b></span><em class="n">${a}</em></span>`).join('') + `<i class="n">${left}</i>`);
    const next = after && R.won ? t.next(M) : null; r.on.hidden = !open;
    if (after) { onB(R.won ? (next ? 'Next' : 'Again') : 'Again'); onS(R.won ? (next ? next.title : 'For the stars you do not have yet') : M.title); r.again.hidden = !R.won || !next; r.film.hidden = !m.story?.film; listB(M.day ? 'My days' : 'Moments'); r.list.dataset.sit = M.day ? 'days' : 'list'; }
    else { onB(mask & 1 ? 'Again' : 'Play'); onS(mask === 7 ? 'You have all three stars' : lineOf(M)); }
    if (M.day) { tabs(''); days(); } else { const G = groupOf(g.id); tabs(after ? '' : GROUPS.map((x) => `<button data-group="${x.id}" data-focus class="${x.id === g.id ? 'on' : ''}">${x.name}</button>`).join('')); row(G.map((x, k) => { const o = t.open(x), s = t.mask(x); return `<button data-id="${x.id}" data-focus class="cell${x === M ? ' on' : ''}${o ? '' : ' shut'}" ${x === M && !after ? 'aria-current="true"' : ''}><b class="n">${k + 1}</b>${o ? starRow(s) : icon('lock')}</button>`; }).join('')); }
  }
  /** His last seven days, and how long it is until the next one. */
  function days() { const t = T(), run = t.streak; row(t.row(WEEK).map((d) => `<button data-id="${d.key}" data-focus class="cell${d.key === M.day ? ' on' : ''}">${leaf(d.key, true)}${starRow(d.mask)}</button>`).join('') + `<div class="sit-wait"><b class="n">${until(t.wait())}</b><i>until the next</i>${run > 1 ? `<u>${run} in a row</u>` : ''}</div>`); }
  const show = () => {
    const b = r.stage.getBoundingClientRect(), o = el.getBoundingClientRect(); if (!M || !b.height) return; const foot = b.left - o.left < 9 ? Math.min(b.bottom, r.head.parentNode.getBoundingClientRect().top + b.height * 0.12) : b.bottom; /* on a phone the number on his chest stands above the words */ const home = TEAM[M.away ? M.them : M.me], away = TEAM[M.away ? M.me : M.them], S = after ? m.story : null;
    bus.emit('stage', { home, away, kits: m.progress ? m.progress.kits(home, away, M.away ? 1 : 0) : pickKits(home, away), user: M.away ? 1 : 0, star: S?.star ? { ...S.star, won: !!T().result?.won } : null, window: [(b.left - o.left) / o.width, (b.top - o.top) / o.height, (b.right - o.left) / o.width, (foot - o.top) / o.height] });
  };
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button'), t = T(); if (!b || !t || !M || b.dataset.go) return; const { sit, id, group: G } = b.dataset; bus.emit('sound', { name: id || G ? 'move' : 'select' });
    if (b === r.on) { const next = after && t.result?.won ? t.next(M) : null; bus.emit('moment', { id: (next || M).day || (next || M).id }); } else if (sit === 'again') bus.emit('moment', { id: M.day || M.id }); else if (sit === 'film') bus.emit('film', { on: true, id: m.story?.film });
    else if (sit === 'daily') nav.show('daily'); else if (sit === 'list') { if (m.screen === 'game') bus.emit('quit', { to: 'moments' }); else nav.show('moments'); } else if (sit === 'days') bus.emit('quit', { to: 'daily' }); else if (sit === 'quit') { if (after) bus.emit('quit'); else nav.back(); }
    else if (G) { const L = groupOf(G); pick((L.find((x) => t.open(x) && !(t.mask(x) & 1)) || L[0]).id); } else if (id) { if (after) { if (!M.day && t.open(momentOf(id))) bus.emit('moment', { id }); else if (M.day) bus.emit('moment', { id }); } else { pick(id); r.row.querySelector(`[data-id="${id}"]`)?.focus({ preventScroll: true }); } }
  });
  return {
    el, covers: false,
    enter(p, model) { if (model) m = model; if (!after) M = null; pick(p?.id); if (after) ring(); },
    update(model) { m = model; bar?.update(m); if (!M || seen !== T()?.version) pick(M && (M.day || M.id)); else if (M.day && performance.now() > tick) { tick = performance.now() + 1000; const n = r.row.querySelector('.sit-wait b'); if (n) n.textContent = until(T().wait()); } },
    relayout() { requestAnimationFrame(show); },
    step(d) { if (kind !== 'moments' || !M) return; const i = GROUPS.findIndex((g) => g.id === group); r.tabs.children[(i + d + GROUPS.length) % GROUPS.length]?.click(); },
  };
}
export const createDaily = (...a) => createSituation('daily', ...a), createMoments = (...a) => createSituation('moments', ...a), createVerdict = (...a) => createSituation('verdict', ...a);
