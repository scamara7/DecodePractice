// The call sheet. On a phone it is white paper, black ink, the coach's pick run over with a yellow marker. The first tab is
// always "Best now", up to three calls with the reason in one sentence, so a good call is one tap and any other is two: group, play.
// On a big screen it is a row of three cards along the lower edge, one for each thumb button that lies the same way: square, cross,
// circle. The cards turn sideways, the shoulder buttons change the group, and the huddle stays in sight above them.

import { node, refs, htmlCell, textCell, classCell, attrCell, replay, esc } from './dom.js';
import { playArt } from './playart.js';
import { icon } from './icons.js';
import { hint } from './prompts.js';

const artOf = (p, side, o = {}) => (side === 'D' ? playArt(null, p, { callFlip: o.flip, ...o }) : playArt(p, null, o));
const where = (p, side) => (side === 'D' ? [p.front, p.shell] : [p.formation, p.personnel && /^\d/.test(p.personnel) ? `${p.personnel} personnel` : '']).filter(Boolean).join(', ');

export function cardHTML(p, side, { flip = false, on = false, first = false, attr = 'data-play' } = {}) {
  return `<button class="card${on ? ' on' : ''}" ${attr}="${esc(p.id)}" data-focus${first ? ' data-default' : ''}>${artOf(p, side, { flip })}<b>${esc(p.name)}</b><span>${esc(p.note || where(p, side))}</span></button>`;
}
const THUMB = 'XABY', DIGIT = ['Digit1', 'Digit2', 'Digit3', 'Digit4'];
/** A play as the big screen shows it: the thumb button that calls it (n counts from the left), the drawing, the reason. */
export const playHTML = (p, side, n, { flip = false, why = '', attr = 'data-play' } = {}) => `<button class="play" ${attr}="${esc(p.id)}" data-focus data-pad="${THUMB[n]}"${n === 0 ? ' data-default' : ''}>${hint(THUMB[n], DIGIT[n])}${artOf(p, side, { flip, w: 200, h: 104 })}<div><b>${esc(p.name)}</b><span>${esc(where(p, side).split(',')[0])}</span><p>${esc(why || p.note || p.why || '')}</p></div></button>`;

export function createCallSheet(env, bus) {
  const el = node(`<section class="sheet paper" aria-label="Call sheet">
    <header class="sheet-h"><h2 data-ref="title"></h2>
      <button class="tool" data-ui="timeout" data-focus data-pad="BACK">${hint('BACK', 'KeyT')}<i class="tos" data-ref="tos"><s></s><s></s><s></s></i>Timeout</button>
      <button class="tool" data-ref="flip" data-sheet="flip" data-focus data-pad="Y">${hint('Y', 'Digit4')}${icon('flip')}Flip</button></header>
    <nav class="tabs" data-ref="tabs"></nav>
    <button class="turn l" data-turn="-1" aria-label="Previous plays">${icon('back')}</button>
    <div class="grid" data-ref="grid"></div>
    <button class="turn r" data-turn="1" aria-label="More plays">${icon('next')}</button>
    <p class="leaf" data-ref="leaf"></p></section>`);
  const r = refs(el);
  const c = { title: textCell(r.title), tabs: htmlCell(r.tabs), grid: htmlCell(r.grid), leaf: htmlCell(r.leaf), show: classCell(el, 'show'), flip: classCell(r.flip, 'on'), side: attrCell(el, 'data-side'), best: classCell(el, 'best') };
  const tos = [...r.tos.children].map((e) => classCell(e, 'used'));
  let sheet = null, sheetKey = '', groups = [], tab = 0, flip = false, leaf = 0;
  const wide = () => env.layout.kind === 'wide', leaves = () => Math.ceil(groups[tab].items.length / 3);

  function build(m) {
    const s = m.playSheet, all = s.groups.flatMap((g) => g.plays);
    const best = (s.suggested || []).slice(0, 3).map((x) => (typeof x === 'object' ? x : { id: x })).map((x) => ({ play: all.find((p) => p.id === x.id), why: x.why })).filter((x) => x.play);
    for (const b of best) b.why ||= b.play.why || '';
    groups = [...(best.length ? [{ name: 'Best now', items: best, best: true }] : []), ...s.groups.map((g) => ({ name: g.name, items: g.plays.map((play) => ({ play })) }))];
    tab = leaf = 0; flip = !!s.flip;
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
    c.flip(flip); c.best(!!g.best); if (wide()) { cards(side, g); return; }
    c.tabs(groups.map((x, i) => `<button data-tab="${i}" data-focus class="${i === tab ? 'on' : ''}" aria-pressed="${i === tab}">${esc(x.name)}</button>`).join(''));
    c.grid(g.best
      ? g.items.map((x, i) => `<button class="row${i === 0 ? ' hl' : ''}" data-play="${esc(x.play.id)}" data-focus ${i === 0 ? 'data-default' : ''}>${artOf(x.play, side, { flip })}<div><b>${esc(x.play.name)}</b><span>${esc(where(x.play, side).split(',')[0])}</span><p>${esc(x.why)}</p></div></button>`).join('')
      : g.items.map((x, i) => cardHTML(x.play, side, { flip, first: i === 0 })).join(''));
  }
  /** Three plays, and under them how many more there are. */
  function cards(side, g) {
    const n = leaves(); leaf = Math.min(leaf, n - 1);
    c.tabs(hint('LB', 'KeyQ') + groups.map((x, i) => `<button data-tab="${i}" class="${i === tab ? 'on' : ''}" aria-pressed="${i === tab}">${esc(x.name)}</button>`).join('') + hint('RB', 'KeyE'));
    c.grid(g.items.slice(leaf * 3, leaf * 3 + 3).map((x, i) => playHTML(x.play, side, i, { flip, why: x.why })).join(''));
    c.leaf(n > 1 ? Array.from({ length: n }, (_, i) => `<i class="${i === leaf ? 'on' : ''}"></i>`).join('') : '');
    el.classList.toggle('many', n > 1 || groups.length > 1);
  }
  /** Sideways through the cards of a group, and on into the next one: every play can be reached with one direction. */
  function turn(d) {
    leaf += d; if (leaf < 0) { tab = (tab - 1 + groups.length) % groups.length; leaf = leaves() - 1; } else if (leaf >= leaves()) { tab = (tab + 1) % groups.length; leaf = 0; }
    render(); r.grid.dataset.from = d < 0 ? 'l' : 'r'; replay(r.grid, 'in'); bus.emit('sound', { name: 'move' });
  }
  function group(i) { tab = (i + groups.length) % groups.length; leaf = 0; r.grid.scrollTop = 0; render(); if (wide()) { r.grid.dataset.from = ''; replay(r.grid, 'in'); } }

  el.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || !sheet) return;
    if (b.dataset.tab) { group(+b.dataset.tab); bus.emit('sound', { name: 'move' }); }
    else if (b.dataset.turn) turn(+b.dataset.turn);
    else if (b.dataset.sheet === 'flip') { toggleFlip(); }
    else if (b.dataset.play) { bus.emit('sound', { name: 'select' }); bus.emit('callPlay', { id: b.dataset.play, flip }); }
  });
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
    step(d) { if (sheet && groups.length) group(tab + d); },
    /** On a big screen left and right turn the cards, up and down change the group. With a keyboard the mark walks along the three first. */
    nav(dir) {
      if (!sheet || !wide()) return false; const d = dir === 'left' || dir === 'up' ? -1 : 1;
      if (dir === 'up' || dir === 'down') { group(tab + d); bus.emit('sound', { name: 'move' }); return true; }
      if (dir !== 'left' && dir !== 'right') return false;
      if (env.device === 'keys') { const all = [...r.grid.children], i = all.indexOf(document.activeElement), to = all[i + d]; if (i >= 0 && to) { to.focus(); bus.emit('sound', { name: 'move' }); return true; } turn(d); (d > 0 ? r.grid.firstElementChild : r.grid.lastElementChild)?.focus(); return true; }
      turn(d); return true;
    },
    get open() { return !!sheet; },
  };
}
