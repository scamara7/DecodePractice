// Graphics that belong to the picture, not to the controls: who meets whom, a man and what he has done today, the drive that
// just ended, the replay. One at a time, at an edge, gone by themselves; a tap takes them away. Told through model.air:
//   { type: 'title' | 'lower' | 'strip' | 'replay', team, num, first, last, name, sub, title, line, cells: [[value, label]], scores, gauge, speed, skip, hot }
import { node, refs, htmlCell, textCell, classCell, attrCell, esc, replay } from './dom.js';
import { logoSVG } from '../football/logos.js';
import { hint, mouseGlyph } from './prompts.js';

/** How fast the tape runs, in words that do not flicker while it slows down. */
const SPEED = (v) => (v > 0.85 ? 'Full speed' : v > 0.6 ? '\u00be speed' : v > 0.42 ? '\u00bd speed' : v > 0.29 ? '\u2153 speed' : '\u00bc speed');

export function createBroadcast() {
  const el = node('<div class="air" aria-live="polite"><div class="air-in" data-ref="box"></div><div class="air-gauge" data-ref="gauge"></div></div>'), r = refs(el), html = htmlCell(r.box), on = classCell(el, 'show'), type = attrCell(el, 'data-type'), gauge = htmlCell(r.gauge), hasG = classCell(el, 'gauged'), hot = classCell(el, 'hot'); let last = null, key = '', n = 0, tape = null;
  const kit = (t) => `--bg:${t.colors.primary};--fg:${t.colors.onPrimary};--dk:${t.colors.dark}`, logo = (t) => logoSVG(t.id, { size: 100, detail: 'full' });
  const cells = (a) => (a.cells && a.cells.length ? `<div class="air-s">${a.cells.map(([v, l], i) => `<span style="--i:${i}"><b class="n">${esc(v)}</b><i>${esc(l)}</i></span>`).join('')}</div>` : '');
  /** His number on his team's colour with its sign behind it, and his name. */
  const man = (a, t) => `<div class="air-n"><span>${logo(t)}</span><b class="n">${a.num}</b></div><div class="air-b"><h3><i>${esc(a.first || '')}</i>${esc(a.last || a.name)}</h3>${a.sub ? `<p>${esc(a.sub)}</p>` : ''}</div>`;
  const WAYS = {
    title: (a, t, m) => `<div class="air-vs${a.scores ? ' pts' : ''}">${[1, 0].map((i) => { const x = m.teams[i]; return `<div class="air-t" style="${kit(x)};--k:${Math.max(7, x.nick.length)}"><span>${logo(x)}</span><h3><i>${esc(x.city)}</i>${esc(x.nick)}</h3>${a.scores ? `<b class="n">${a.scores[i]}</b>` : ''}</div>`; }).join('')}</div><p class="air-p">${esc(a.line || '')}</p>`,
    lower: (a, t) => man(a, t) + cells(a),
    replay: (a, t) => `<b class="air-r">Replay<i></i></b>${a.num !== undefined ? man({ ...a, sub: a.line }, t) : `<div class="air-b"><h3>${esc(a.title)}</h3></div>`}`,
    strip: (a, t) => (a.num !== undefined ? `<div class="air-n"><b class="n">${a.num}</b></div>` : `<div class="air-n"><span>${logo(t)}</span></div>`) + `<div class="air-b"><h3>${esc(a.title || a.last)}</h3><p>${esc(a.line)}</p></div>`,
  };
  function update(m, hidden) {
    const a = hidden ? null : m.air, g = a && a.gauge; hasG(!!g); if (g) gauge(`<b class="n">${esc(g.value)}<i>${esc(g.unit || '')}</i></b><span>${esc(g.label)}</span>`);
    on(!!a); if (!a) { last = null; key = ''; return; } if (a === last) { if (tape) tape(SPEED(a.speed ?? 1)); return; }
    const t = m.teams[a.team ?? 0], fresh = !last || last.type !== a.type || last.name !== a.name || last.title !== a.title; last = a; key = `air${++n}`; type(a.type); hot(!!a.hot); r.box.style.cssText = kit(t);
    html(WAYS[a.type](a, t, m) + (a.skip || a.type === 'replay' ? `<span class="air-skip">${hint('A', 'Space')}${mouseGlyph('l')}<i>Skip</i><i>Tap to skip</i></span>` : '')); const q = r.box.querySelector('.air-r i'); tape = q ? textCell(q) : null; if (fresh) replay(r.box, 'in');
  }
  return { el, update, get key() { return key; } };
}
