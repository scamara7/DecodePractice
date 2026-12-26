// Decisions around the snap: the name of the call, hot routes, protection and coverage, audibles, and the
// questions the game asks (coin toss, penalties, tries).

import { node, refs, htmlCell, classCell, esc } from './dom.js';
import { playArt, HOT_ROUTES, routeGlyph } from './playart.js';
import { icon } from './icons.js';
import { hint } from './prompts.js';
import { playHTML } from './callsheet.js';

/** Every answer has a thumb button, the likely one the lowest. */
const thumbs = (list) => { const rest = ['X', 'Y', 'B'], one = list.findIndex((o) => o.primary || o.on); return list.map((o, i) => (i === Math.max(0, one) ? 'A' : rest.shift() || '')); };

export function createPanels(env, bus) {
  const el = node(`<div class="panels">
    <section class="panel hot" data-ref="hot"></section>
    <section class="panel adj" data-ref="adj"></section>
    <section class="panel aud" data-ref="aud"></section>
    <section class="panel ask" data-ref="ask"></section></div>`);
  const strip = node('<div class="call" data-ref="call"></div>');
  const r = refs(el);
  const c = {};
  for (const k of ['hot', 'adj', 'aud', 'ask']) c[k] = { html: htmlCell(r[k]), show: classCell(r[k], 'show') };
  const sc = { html: htmlCell(strip), show: classCell(strip, 'show') };
  const state = { hot: null, aud: false, adjWait: 0 };
  let cardKey = '', shown = null; // which panel owns the lower edge
  let model = null, stripKey = '', stripOn = false, adjKey = '', audKey = '', askKey = '';

  const close = () => { state.hot = null; state.aud = false; if (model?.adjust) bus.emit('adjust', { close: true }); };
  const head = (title, sub = '') => `<header><h2>${esc(title)}</h2>${sub ? `<p>${esc(sub)}</p>` : ''}<button class="x" data-panel="close" aria-label="Close">${icon('close')}</button></header>`;

  /** A receiver was tapped before the snap. */
  function openHot(id) {
    const x = model?.passing?.receivers.find((q) => q.id === id);
    if (!x) return;
    state.hot = state.hot === id ? null : id; state.aud = false;
    if (state.hot === null) return;
    // "In" bends toward the ball: compare him with the quarterback, or with the middle of the screen.
    const mid = model.passing.qb?.x ?? env.layout.w / 2, sideOf = x.x >= mid ? 1 : -1;
    c.hot.html(head(`${x.order ? `${x.order}. ` : ''}${x.last || x.slot}`, x.route ? `${x.route} now. Pick another.` : 'Pick a route.') +
      `<div class="routes">${HOT_ROUTES.map((q) => `<button data-route="${q.id}" data-focus class="${(x.route || '').toLowerCase() === q.id ? 'on' : ''}">${routeGlyph(q, { side: sideOf })}<span>${q.label}</span></button>`).join('')}</div>`);
  }
  function openAudible() { state.aud = !state.aud && (model?.audibles || []).length > 0; state.hot = null; }

  el.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.panel === 'close') { close(); bus.emit('sound', { name: 'back' }); return; }
    bus.emit('sound', { name: 'select' });
    if (b.dataset.route) { bus.emit('hotRoute', { id: state.hot, route: b.dataset.route }); state.hot = null; }
    else if (b.dataset.adj) bus.emit('adjust', { id: b.dataset.adj });
    else if (b.dataset.aud) { bus.emit('audible', { id: b.dataset.aud }); state.aud = false; }
    else if (b.dataset.ask) bus.emit('choose', { id: b.dataset.ask });
  });

  function update(m, blocked) {
    model = m;
    const pre = (m.mode === 'offPre' || m.mode === 'defPre') && !blocked;
    if (!pre) { state.hot = null; state.aud = false; }

    // The call, as a strip under the scorebug.
    const mine = m.mode === 'offPre' ? m.play.off : m.mode === 'defPre' ? m.play.def : null;
    const key = mine ? `${mine.id}|${m.play.flip}` : '';
    if (key !== stripKey) { stripKey = key; if (mine) sc.html(`<b>${esc(mine.name)}</b><span>${esc(mine.formation || mine.front || '')}</span>`); }
    stripOn = pre && !!mine; sc.show(stripOn);

    c.hot.show(pre && state.hot !== null);

    const a = pre && state.hot === null && !state.aud ? m.adjust : null;
    const ak = a ? `${a.title}|${a.options.map((o) => `${o.id}${o.on ? 1 : 0}${o.label}`).join()}` : '';
    if (a && ak !== adjKey) {
      adjKey = ak;
      c.adj.html(head(a.title) + `<div class="opts">${a.options.map((o) => `<button data-adj="${esc(o.id)}" data-focus class="${o.on ? 'on' : ''}" aria-pressed="${!!o.on}"><b>${esc(o.label)}</b>${o.detail ? `<span>${esc(o.detail)}</span>` : ''}${o.on ? icon('check') : ''}</button>`).join('')}</div>`);
    }
    c.adj.show(!!a);

    const list = state.aud ? m.audibles || [] : [];
    const big = env.layout.kind === 'wide', uk = list.map((p) => p.id).join() + (m.play.flip ? 'f' : '') + (big ? 'w' : '');
    if (list.length && uk !== audKey) {
      audKey = uk;
      const off = m.mode === 'offPre';
      c.aud.html(head('Audible', off ? 'Same formation, new idea.' : 'Same front, new coverage.') + `<div class="cards">${list.slice(0, 4).map((p, i) => big ? playHTML(p, off ? 'O' : 'D', i, { flip: m.play.flip, attr: 'data-aud' }) : `<button class="card" data-aud="${esc(p.id)}" data-focus>${off ? playArt(p, null, { flip: m.play.flip }) : playArt(null, p)}<b>${esc(p.name)}</b><span>${esc(p.note || '')}</span></button>`).join('')}</div>`);
    }
    c.aud.show(list.length > 0);

    const q = blocked ? null : m.choice;
    const qk = q ? `${q.title}|${q.options.map((o) => o.id).join()}` : '';
    if (q && qk !== askKey) {
      askKey = qk;
      c.ask.html(`<header><h2>${esc(q.title)}</h2>${q.detail ? `<p>${esc(q.detail)}</p>` : ''}</header><div class="opts">${q.options.map((o, i, all) => `<button data-ask="${esc(o.id)}" data-focus data-pad="${thumbs(all)[i]}" class="${o.primary ? 'on' : ''}" ${o.primary ? 'data-default' : ''}>${thumbs(all)[i] && hint(thumbs(all)[i])}<b>${esc(o.label)}</b>${o.detail ? `<span>${esc(o.detail)}</span>` : ''}</button>`).join('')}</div>`);
    }
    c.ask.show(!!q);
    const up = q ? 'ask' : list.length ? 'aud' : a ? 'adj' : pre && state.hot !== null ? 'hot' : ''; shown = up ? r[up] : null; cardKey = up && up + { ask: qk, aud: uk, adj: ak, hot: state.hot }[up];
  }
  return {
    el, strip, update, openHot, openAudible, close, get key() { return cardKey; }, get shown() { return shown; }, get stripKey() { return stripOn ? stripKey : ''; },
    /** True while a panel owns the bottom of the screen and the touch cluster should step aside. */
    get open() { return state.hot !== null || state.aud || !!(model?.adjust && (model.mode === 'offPre' || model.mode === 'defPre')) || !!model?.choice; },
    get modal() { return !!model?.choice; },
  };
}
