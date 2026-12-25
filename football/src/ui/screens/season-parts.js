// The pieces the season pages are made of. A page is a function (X) => { title, sub, body, foot, seg } where
// X = { L league, C career, v what is being looked at }; it returns markup and never touches the document. Buttons say what
// they do in data-a (an action of src/ui/screens/season.js) with data-x as its argument.
import { esc } from '../dom.js';
import { icon } from '../icons.js';
import { rulerSVG } from '../ruler.js';
import { TEAM } from '../../football/teams.js';
import { logoSVG } from '../../football/logos.js';
import { bestOn, inkOn } from '../color.js';
import * as S from '../../football/season.js';
import * as P from '../../football/people.js';

export { esc, icon, TEAM, logoSVG, S, P, inkOn };
export const team = (id) => TEAM[id];
export const colors = (id) => `--bg:${TEAM[id].colors.primary};--fg:${TEAM[id].colors.onPrimary}`;
export const btn = (a, x, inner, cls = '') => `<button data-a="${a}" data-x="${esc(x ?? '')}" data-focus class="${cls}">${inner}</button>`;
export const head = (text, note = '') => `<h3 class="sh">${text}${note ? `<span>${note}</span>` : ''}</h3>`;
/** A line you can open: what it is, what it says now, an arrow. */
export const link = (a, x, name, note, tag = '') => btn(a, x, `<b>${name}</b><span>${note}</span>${tag ? `<em>${tag}</em>` : ''}${icon('next')}`, 'sline');
export const seg = (key, options, on) => `<div class="seg sseg">${options.map(([id, label]) => `<button data-a="set" data-x="${key}:${id}" data-focus class="${String(id) === String(on) ? 'on' : ''}">${label}</button>`).join('')}</div>`;
export const foot = (...b) => b.filter(Boolean).map(([a, x, label, cls = 'ink']) => `<button class="btn ${cls}" data-a="${a}" data-x="${esc(x ?? '')}" data-focus ${cls.includes('flag') ? 'data-default' : ''}>${label}</button>`).join('');
export const signed = (n, d = 0) => `${n > 0 ? '+' : n < 0 ? '\u2212' : ''}${Math.abs(n).toFixed(d)}`;
export const nth = (n) => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`;
export const share = (f) => Math.round(f * 100);

/** Two teams, two numbers, one ruler: who is ahead of whom by how much. a stands left. */
export function split(a, b, f, say) {
  const A = TEAM[a].colors, B = TEAM[b].colors; let cb = B.primary; if (A.primary === B.primary) cb = B.accent;
  return `<div class="ssplit"><div class="ssplit-b"><i style="width:${(f * 100).toFixed(1)}%;background:${A.primary}"></i><i style="flex:1;background:${cb}"></i>${rulerSVG({ from: 0, to: 100, minor: 5, mid: 25, major: 50, h: 12, len: [0.35, 0.6, 1] })}</div><p><b class="n">${share(f)}</b><span>${say}</span><b class="n">${share(1 - f)}</b></p></div>`;
}
/** A number on its own short ruler. */
export const bar = (v, from = 50, to = 99, color = 'currentColor') => `<div class="sbar">${rulerSVG({ from, to: to > 98 && from === 50 ? 100 : to, minor: (to - from) > 60 ? 10 : 5, mid: 25, major: 50, h: 8, len: [0.6, 1, 1] })}<u style="width:${Math.max(0, Math.min(100, (v - from) / (to - from) * 100)).toFixed(1)}%;background:${color}"></u></div>`;
export const legsWord = (m) => (m.legs >= 0.88 ? 'Fresh' : m.legs >= 0.76 ? 'A little tired' : m.legs >= 0.62 ? 'Tired' : 'Worn out');
export const hurtWord = (m) => (m.hurt ? `${m.hurt.what[0].toUpperCase()}${m.hurt.what.slice(1)}, ${m.hurt.weeks > 11 ? 'out for the season' : m.hurt.weeks === 1 ? 'out this week' : `out ${m.hurt.weeks} weeks`}` : '');
export const contract = (m) => (m.years > 0 ? `${P.money(m.pay)}, ${m.years} year${m.years === 1 ? '' : 's'}` : 'No contract');

/** One man in a list: his place, his name, what matters about him here, his rating. */
export function row(m, note, { a = 'man', x = m.pid, lead = m.num, on = false, tag = '', cls = '', num = P.ovr(m) } = {}) {
  return btn(a, x, `<i class="n lead">${lead}</i><div><b>${esc(m.first)} ${esc(m.last)}</b><span>${note}</span></div>${tag}<strong class="n">${num}</strong>`, `srow ${on ? 'on' : ''} ${m.out ? 'out' : ''} ${cls}`);
}
/** A result or a game to come, one line, visitors first. */
export function gameLine(L, g, { open = true } = {}) {
  const side = (id, i) => { const won = g.r && S.winner(g) === id; return `<div class="${g.r && !won ? 'lost' : ''}">${logoSVG(id, { size: 24 })}<b>${TEAM[id].city}</b><strong class="n">${g.r ? g.r.s[i] : ''}</strong></div>`; };
  const f = g.r ? null : S.forecast(L, g), say = g.r ? `${g.r.ot ? 'Final, overtime' : 'Final'}` : f.margin > 0.5 ? `${TEAM[g.h].abbr} by ${Math.max(1, Math.round(f.margin))}` : f.margin < -0.5 ? `${TEAM[g.a].abbr} by ${Math.max(1, Math.round(-f.margin))}` : 'Even';
  const wx = g.weather === 'clear' || g.weather === 'cloudy' ? '' : icon(g.weather); return btn(g.r && open ? 'box' : 'none', L.games.indexOf(g), `<div class="gl-t">${side(g.a, 1)}${side(g.h, 0)}</div><div class="gl-n"><span>${say}</span><span class="wx">${wx}${g.temp}\u00b0</span></div>`, `gline ${g.h === L.user || g.a === L.user ? 'mine' : ''}`);
}
export const story = (n) => `<article class="story">${n.team ? `<i style="background:${TEAM[n.team].colors.primary}"></i>` : '<i></i>'}<div><b>${esc(n.t)}</b>${n.d ? `<p>${esc(n.d)}</p>` : ''}</div></article>`;
/** The championship cup: a football on a tee, cut from flat planes like everything else here. */
export const trophy = (id) => { const c = TEAM[id].colors; return `<svg class="cup" viewBox="0 0 200 260" aria-hidden="true"><path d="M58 236h84l10 18H48z" fill="${c.dark}"/><path d="M70 214h60l12 22H58z" fill="#8d9096"/><path d="M86 132h28l14 82H72z" fill="#d9dbde"/><path d="M100 132h14l14 82h-28z" fill="#a9acb1"/><g transform="rotate(-24 100 74)"><path d="M18 74C34 40 64 22 100 22s66 18 82 52c-16 34-46 52-82 52S34 108 18 74z" fill="#eceded"/><path d="M18 74h164c-16 34-46 52-82 52S34 108 18 74z" fill="#b9bcc1"/><path d="M41 41l10 66M159 41l-10 66" stroke="#8d9096" stroke-width="7" fill="none"/><path d="M72 58h56M80 50v16M93 50v16M107 50v16M120 50v16" stroke="#6a6d73" stroke-width="5" fill="none"/></g></svg>`; };
export { bestOn };
