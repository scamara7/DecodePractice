// The next play, over the living field: four cards along the lower edge while the men already stand at the line behind them.
// The first one is the coach's pick, in yellow. A tap on a card is the call, and the card turns into the Snap button under the
// same thumb. Everything else in the book is one swipe or one tab away. With a pad the four thumb buttons lie on the four cards.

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

/** How many lie on the table: one for each thumb button. */
const HAND = 4, DRAG = 34, GUARD = 140; // pixels that make a swipe; ms in which a bouncing thumb is not a second tap
const pickHTML = (x, side, n, flip, best) => `<button class="pick${best && n === 0 ? ' hl' : ''}" data-play="${esc(x.play.id)}" data-focus data-pad="${THUMB[n]}"${n === 0 ? ' data-default' : ''}>${hint(THUMB[n], DIGIT[n])}${artOf(x.play, side, { flip, w: 176, h: 66 })}<span><b${x.play.name.length > 14 ? ' class="long"' : ''}>${esc(x.play.name)}</b><i>${esc(x.play.note || where(x.play, side))}</i></span></button>`;

export function createCallSheet(env, bus) {
  const el = node(`<section class="sheet" aria-label="Plays">
    <div class="was" data-ref="was"></div>
    <nav class="tabs" data-ref="tabs"></nav>
    <div class="sheet-t"><button class="tool" data-ref="flip" data-sheet="flip" data-focus data-pad="LT" aria-label="Flip the plays">${hint('LT', 'Digit5')}${icon('flip')}</button><button class="tool give" data-ui="giveback" data-focus data-pad="LT">${hint('LT', 'Digit5')}Get the ball back${icon('next')}</button>
      <button class="tool" data-ui="timeout" data-focus data-pad="BACK" aria-label="Timeout">${hint('BACK', 'KeyT')}<i class="tos" data-ref="tos"><s></s><s></s><s></s></i>Timeout</button></div>
    <button class="turn l" data-turn="-1" aria-label="Previous plays">${icon('back')}</button>
    <div class="hand" data-ref="hand"></div>
    <button class="turn r" data-turn="1" aria-label="More plays">${icon('next')}</button>
    <p class="leaf" data-ref="leaf"></p></section>`), go = node(`<button class="go">${hint('A', 'Space')}<b>Snap</b><span></span></button>`);
  const r = refs(el), called = textCell(go.lastElementChild), ready = classCell(go, 'show'), corner = classCell(go, 'low');
  const c = { was: htmlCell(r.was), hasWas: classCell(r.was, 'on'), tone: attrCell(r.was, 'data-tone'), tabs: htmlCell(r.tabs), hand: htmlCell(r.hand), leaf: htmlCell(r.leaf), show: classCell(el, 'show'), flip: classCell(r.flip, 'on'), side: attrCell(el, 'data-side'), many: classCell(el, 'many') };
  const tos = [...r.tos.children].map((e) => classCell(e, 'used'));
  let sheet = null, sheetKey = '', groups = [], tab = 0, flip = false, leaf = 0, from = null, swiped = 0, spot = null, side = 'l', at = 0, came = 0;
  const leaves = () => Math.ceil(groups[tab].items.length / HAND);

  function build(m) {
    const s = m.playSheet, all = s.groups.flatMap((g) => g.plays);
    const best = (s.suggested || []).slice(0, HAND).map((x) => (typeof x === 'object' ? x : { id: x })).map((x) => ({ play: all.find((p) => p.id === x.id), why: x.why })).filter((x) => x.play);
    groups = [...(best.length ? [{ name: 'Best now', items: best, best: true }] : []), ...s.groups.map((g) => ({ name: g.name, items: g.plays.map((play) => ({ play })) }))];
    tab = leaf = 0; flip = !!s.flip; c.side(s.side); spot = null;
    const off = s.side === 'O' ? m.game.possession ?? m.userTeam ?? 0 : 1 - (m.game.possession ?? 1 - (m.userTeam ?? 0));
    env.teamInk(el, m.teams[off]); render(); r.tabs.scrollLeft = 0;
  }
  /** The last play in one line. A tap on it tells why. */
  function was(x) {
    c.hasWas(!!x); if (!x) return; const y = typeof x.yards === 'number' ? Math.round(x.yards) : null; c.tone(x.tone || 'info');
    c.was(`${y === null ? '' : `<b class="n">${y > 0 ? '+' : y < 0 ? '−' : ''}${Math.abs(y)}</b>`}<span>${esc(x.title)}</span><i>${esc(x.coach || '')}</i>${x.coach || x.gauges?.length ? `<button class="see" data-ui="replay" data-focus aria-label="Replay">${icon('replay')}</button><button data-ui="why" data-focus data-pad="RT">${hint('RT', 'Digit6')}Why${icon('next')}</button>` : ''}`);
  }
  /** Four plays, and dots for how many more there are. */
  function render() {
    const g = groups[tab], n = g ? leaves() : 0; if (!g) return; leaf = Math.min(leaf, n - 1);
    c.flip(flip); c.tabs(hint('LB', 'KeyQ') + groups.map((x, i) => `<button data-tab="${i}" class="${i === tab ? 'on' : ''}" aria-pressed="${i === tab}">${esc(x.name)}</button>`).join('') + hint('RB', 'KeyE'));
    c.hand(g.items.slice(leaf * HAND, leaf * HAND + HAND).map((x, i) => pickHTML(x, sheet.side, i, flip, g.best)).join(''));
    c.leaf(n > 1 ? Array.from({ length: n }, (_, i) => `<i class="${i === leaf ? 'on' : ''}"></i>`).join('') : ''); c.many(n > 1 || groups.length > 1);
  }
  function deal(d) { r.hand.dataset.from = d < 0 ? 'l' : d > 0 ? 'r' : ''; replay(r.hand, 'in'); const t = r.tabs.children[tab + 1]; if (t && r.tabs.scrollWidth > r.tabs.clientWidth) r.tabs.scrollTo({ left: t.offsetLeft - 60, behavior: 'smooth' }); bus.emit('sound', { name: 'move' }); }
  /** Sideways through the cards of a group, and on into the next one: every play can be reached with one direction. */
  function turn(d) {
    leaf += d; if (leaf < 0) { tab = (tab - 1 + groups.length) % groups.length; leaf = leaves() - 1; } else if (leaf >= leaves()) { tab = (tab + 1) % groups.length; leaf = 0; }
    render(); deal(d);
  }
  function group(i) { const d = i - tab; tab = (i + groups.length) % groups.length; leaf = 0; render(); deal(d); }
  function toggleFlip() { flip = !flip; render(); bus.emit('sound', { name: 'move' }); }
  /** The call. The Snap button lies where the card was, as large as the card: the same thumb, the same spot. On a screen that is wider than high the cards lie across the men: there it waits in the corner where the left thumb rests. */
  function call(b) {
    const q = b.getBoundingClientRect(), o = env.root.getBoundingClientRect(), low = env.layout.kind !== 'tall'; spot = sheet.side === 'O' && env.device !== 'pad' ? groups[tab].items.find((x) => x.play.id === b.dataset.play)?.play : null; at = performance.now();
    if (spot) { corner(low); side = q.left + q.width / 2 < o.left + o.width / 2 ? 'l' : 'r'; go.style.cssText = low ? '' : `left:${q.left - o.left}px;top:${q.top - o.top}px;width:${q.width}px;height:${q.height}px`; called(spot.name); }
    bus.emit('sound', { name: 'select' }); bus.emit('callPlay', { id: b.dataset.play, flip });
  }

  el.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b || !sheet || performance.now() - swiped < 350) return;
    if (b.dataset.tab) group(+b.dataset.tab); else if (b.dataset.turn) turn(+b.dataset.turn); else if (b.dataset.sheet === 'flip') toggleFlip(); else if (b.dataset.play && !(env.went > came - 900 && performance.now() - came < 380)) call(b); // (a finger that was tapping on has not chosen the card that came up under it)
  });
  // One swipe over the cards is the next four.
  r.hand.addEventListener('pointerdown', (e) => { from = { x: e.clientX, y: e.clientY }; });
  r.hand.addEventListener('pointerup', (e) => { const dx = from ? e.clientX - from.x : 0; if (sheet && Math.abs(dx) > DRAG && Math.abs(dx) > Math.abs(e.clientY - from.y)) { swiped = performance.now(); turn(dx < 0 ? 1 : -1); } from = null; });
  go.addEventListener('pointerdown', () => { if (performance.now() - at < GUARD) return; bus.emit('snap'); bus.emit('act', { name: 'snap', device: env.device }); });

  function update(m, blocked) {
    const s = blocked ? null : m.playSheet;
    if (s) {
      if (!sheet) came = performance.now(); const key = `${s.side}|${s.groups.map((g) => g.plays.length).join()}|${(s.suggested || []).map((x) => x.id || x).join()}|${m.game.down}|${Math.round(m.game.toGo)}`;
      if (s !== sheet && (key !== sheetKey || !sheet)) { sheet = s; sheetKey = key; build(m); }
      sheet = s; was(m.last); tos.forEach((t, i) => t(i >= m.game.timeouts[m.userTeam ?? 0]));
    } else if (sheet) sheet = null;
    c.show(!!s); if (spot && !s && m.mode !== 'offPre' && performance.now() - at > 400) spot = null;
    const on = !blocked && !!spot && !s && m.mode === 'offPre' && !env.more; ready(on); env.snapAt = on ? side : ''; env.places.set('go', on ? go.style.cssText || 'corner' : '', go);
  }
  return {
    el, go, update, toggleFlip,
    relayout() { spot = null; if (sheet) render(); },
    /** Shoulder buttons walk through the groups. */
    step(d) { if (sheet && groups.length) group(tab + d); },
    /** Left and right turn the cards, up and down change the group. With a keyboard the mark walks along the four first. */
    nav(dir) {
      if (!sheet) return false; const d = dir === 'left' || dir === 'up' ? -1 : 1;
      if (dir === 'up' || dir === 'down') { group(tab + d); return true; }
      if (dir !== 'left' && dir !== 'right') return false;
      if (env.device === 'keys') { const all = [...r.hand.children], i = all.indexOf(document.activeElement), to = all[i + d]; if (i >= 0 && to) { to.focus(); bus.emit('sound', { name: 'move' }); return true; } turn(d); (d > 0 ? r.hand.firstElementChild : r.hand.lastElementChild)?.focus(); return true; }
      turn(d); return true;
    },
    get open() { return !!sheet; },
  };
}
