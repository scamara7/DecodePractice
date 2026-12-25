// The call sheet: white paper, black ink, the coach's pick run over with a yellow marker. The first tab is
// always "Best now", up to three calls with the reason in one sentence, so a good call is one tap and any
// other is two: group, play. Large screens add a full size drawing of whatever is focused.

import { node, refs, htmlCell, textCell, classCell, attrCell, esc } from './dom.js';
import { playArt } from './playart.js';
import { icon } from './icons.js';

const artOf = (p, side, o = {}) => (side === 'D' ? playArt(null, p, { callFlip: o.flip, ...o }) : playArt(p, null, o));
const where = (p, side) => (side === 'D' ? [p.front, p.shell] : [p.formation, p.personnel && /^\d/.test(p.personnel) ? `${p.personnel} personnel` : '']).filter(Boolean).join(', ');

export function cardHTML(p, side, { flip = false, on = false, first = false, attr = 'data-play' } = {}) {
  return `<button class="card${on ? ' on' : ''}" ${attr}="${esc(p.id)}" data-focus${first ? ' data-default' : ''}>${artOf(p, side, { flip })}<b>${esc(p.name)}</b><span>${esc(p.note || where(p, side))}</span></button>`;
}
export function bigHTML(p, side, { flip = false, why = '', call = null } = {}) {
  return `${side === 'D' ? playArt(null, p, { big: true, w: 340, h: 250, callFlip: flip }) : playArt(p, call, { big: true, w: 340, h: 250, flip })}` +
    `<h3>${esc(p.name)}</h3><span>${esc(where(p, side))}</span><p>${esc(why || p.why || p.note || '')}</p>`;
}

export function createCallSheet(env, bus) {
  const el = node(`<section class="sheet paper" aria-label="Call sheet">
    <header class="sheet-h"><h2 data-ref="title"></h2>
      <button class="tool" data-ui="timeout" data-focus><i class="tos" data-ref="tos"><s></s><s></s><s></s></i>Timeout</button>
      <button class="tool" data-ref="flip" data-sheet="flip" data-focus>${icon('flip')}Flip</button></header>
    <nav class="tabs" data-ref="tabs"></nav>
    <div class="grid" data-ref="grid"></div>
    <aside class="big" data-ref="big"></aside></section>`);
  const r = refs(el);
  const c = { title: textCell(r.title), tabs: htmlCell(r.tabs), grid: htmlCell(r.grid), big: htmlCell(r.big), show: classCell(el, 'show'), flip: classCell(r.flip, 'on'), side: attrCell(el, 'data-side'), best: classCell(el, 'best') };
  const tos = [...r.tos.children].map((e) => classCell(e, 'used'));
  let sheet = null, sheetKey = '', groups = [], tab = 0, flip = false, focus = null;

  const find = (id) => { for (const g of groups) for (const x of g.items) if (x.play.id === id) return x; return null; };

  function build(m) {
    const s = m.playSheet, all = s.groups.flatMap((g) => g.plays);
    const best = (s.suggested || []).slice(0, 3).map((x) => (typeof x === 'object' ? x : { id: x })).map((x) => ({ play: all.find((p) => p.id === x.id), why: x.why })).filter((x) => x.play);
    for (const b of best) b.why ||= b.play.why || '';
    groups = [...(best.length ? [{ name: 'Best now', items: best, best: true }] : []), ...s.groups.map((g) => ({ name: g.name, items: g.plays.map((play) => ({ play })) }))];
    tab = 0; flip = !!s.flip; focus = groups[0]?.items[0] || null;
    c.title(s.title || (s.side === 'D' ? 'Call the defense' : 'Call the play'));
    c.side(s.side);
    const off = s.side === 'O' ? m.game.possession ?? m.userTeam ?? 0 : 1 - (m.game.possession ?? 1 - (m.userTeam ?? 0));
    env.teamInk(el, m.teams[off]);
    render();
    r.tabs.scrollLeft = 0; r.grid.scrollTop = 0;
  }

  function render() {
    const side = sheet.side, g = groups[tab];
    if (!g) return;
    c.flip(flip); c.best(!!g.best);
    c.tabs(groups.map((x, i) => `<button data-tab="${i}" data-focus class="${i === tab ? 'on' : ''}" aria-pressed="${i === tab}">${esc(x.name)}</button>`).join(''));
    c.grid(g.best
      ? g.items.map((x, i) => `<button class="row${i === 0 ? ' hl' : ''}" data-play="${esc(x.play.id)}" data-focus ${i === 0 ? 'data-default' : ''}>${artOf(x.play, side, { flip })}<div><b>${esc(x.play.name)}</b><span>${esc(where(x.play, side).split(',')[0])}</span><p>${esc(x.why)}</p></div></button>`).join('')
      : g.items.map((x, i) => cardHTML(x.play, side, { flip, first: i === 0 })).join(''));
    preview();
  }
  function preview() {
    if (env.layout.kind !== 'wide' || !focus) return;
    c.big(bigHTML(focus.play, sheet.side, { flip, why: focus.why }));
  }

  el.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || !sheet) return;
    if (b.dataset.tab) { tab = +b.dataset.tab; focus = groups[tab].items[0]; r.grid.scrollTop = 0; render(); bus.emit('sound', { name: 'move' }); }
    else if (b.dataset.sheet === 'flip') { toggleFlip(); }
    else if (b.dataset.play) { bus.emit('sound', { name: 'select' }); bus.emit('callPlay', { id: b.dataset.play, flip }); }
  });
  const look = (e) => {
    const b = e.target.closest?.('[data-play]');
    if (!b) return;
    const x = find(b.dataset.play);
    if (x && x !== focus) { focus = x; preview(); }
  };
  el.addEventListener('focusin', look);
  el.addEventListener('pointerover', look);

  function toggleFlip() { flip = !flip; render(); bus.emit('sound', { name: 'move' }); }

  function update(m, blocked) {
    const s = blocked ? null : m.playSheet;
    if (s) {
      const key = `${s.side}|${s.groups.map((g) => g.plays.length).join()}|${(s.suggested || []).map((x) => x.id || x).join()}|${m.game.down}|${Math.round(m.game.toGo)}`;
      if (s !== sheet && (key !== sheetKey || !sheet)) { sheet = s; sheetKey = key; build(m); }
      sheet = s;
      tos.forEach((t, i) => t(i >= m.game.timeouts[m.userTeam ?? 0]));
    } else if (sheet) sheet = null;
    c.show(!!s);
  }
  return {
    el, update, toggleFlip,
    relayout() { if (sheet) render(); },
    /** Shoulder buttons walk through the groups. */
    step(d) { if (!sheet || !groups.length) return; tab = (tab + d + groups.length) % groups.length; focus = groups[tab].items[0]; r.grid.scrollTop = 0; render(); },
    get open() { return !!sheet; },
  };
}
