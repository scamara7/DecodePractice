// Graphics that belong to the picture, not to the controls: the replay strip, a man's name and his line, the drive that
// just ended, a quarter break. One at a time, at an edge, gone by themselves. Told through model.air:
//   { type: 'replay' | 'lower' | 'strip' | 'title', team, num, name, sub, title, line, skip, hot }     null = nothing
import { node, refs, htmlCell, classCell, attrCell, esc, replay } from './dom.js';
import { gaugeHTML } from './ruler.js';
import { logoSVG } from '../football/logos.js';

export function createBroadcast() {
  const el = node('<div class="air" aria-live="polite"><div class="air-in" data-ref="box"></div><div class="air-gauge" data-ref="gauge"></div></div>'), r = refs(el), html = htmlCell(r.box), on = classCell(el, 'show'), type = attrCell(el, 'data-type'), gauge = htmlCell(r.gauge), hasG = classCell(el, 'gauged'), hot = classCell(el, 'hot'); let last = null, key = '', n = 0;
  const colors = (t) => { el.style.setProperty('--bg', t.colors.primary); el.style.setProperty('--fg', t.colors.onPrimary); };
  function update(m, hidden) {
    const a = hidden ? null : m.air, g = a && a.gauge; hasG(!!g); if (g) gauge(gaugeHTML(g));
    on(!!a); if (!a) { last = null; key = ''; return; } if (a === last) return;
    const t = m.teams[a.team ?? 0], fresh = !last || last.type !== a.type || last.name !== a.name || last.title !== a.title; last = a; key = `air${++n}`; type(a.type); hot(!!a.hot); colors(t);
    const mark = logoSVG(t.id, { size: 30, bg: t.colors.primary }), who = a.name ? `<div class="air-who"><b class="air-num n">${a.num}</b><div class="air-txt"><h3>${esc(a.name)}</h3><p>${esc(a.line || a.sub || '')}</p></div></div>` : '';
    if (a.type === 'replay') html(`<div class="air-tag">Replay</div>${who || `<div class="air-txt"><h3>${esc(a.title)}</h3></div>`}<span class="air-skip">Tap to skip</span>`);
    else if (a.type === 'lower') html(`<div class="air-who big"><b class="air-num n">${a.num}</b><div class="air-txt"><i>${esc(a.sub)}</i><h3>${esc(a.name)}</h3>${a.line ? `<p>${esc(a.line)}</p>` : ''}</div></div>${a.skip ? '<span class="air-skip">Tap to skip</span>' : ''}`);
    else if (a.type === 'title') html(`<div class="air-match">${[1, 0].map((i) => { const x = m.teams[i]; return `<div style="background:${x.colors.primary};color:${x.colors.onPrimary}">${logoSVG(x.id, { size: 64, bg: x.colors.primary })}<div><i>${esc(i ? 'Visitors' : 'Home')}</i><h3>${esc(x.city)}</h3><p>${esc(x.nick)}</p></div>${a.scores ? `<b class="n air-pts">${a.scores[i]}</b>` : ''}</div>`; }).join('')}</div><p class="air-place">${esc(a.line || '')}</p>${a.skip ? '<span class="air-skip">Tap to skip</span>' : ''}`);
    else html(`<div class="air-mark">${mark}</div><div class="air-txt"><h3>${esc(a.title)}</h3><p>${esc(a.line)}</p></div>`);
    if (fresh) replay(r.box, 'in');
  }
  return { el, update, get key() { return key; } };
}
