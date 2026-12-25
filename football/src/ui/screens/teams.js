// Team select. Two solid blocks of team colour, the men in their kits standing in front of their own names.
import { node, refs, htmlCell, textCell, esc } from '../dom.js';
import { TEAMS } from '../../football/teams.js';
import { kitSVG } from '../kit.js';
import { rulerSVG } from '../ruler.js';
import { icon } from '../icons.js';
import { footer } from '../screens.js';

const RATES = [['pass', 'Passing'], ['run', 'Running'], ['coverage', 'Coverage'], ['front', 'Front']];
const NUM = { home: 21, away: 7 };

export function createTeams(env, bus, nav) {
  const half = (s) => `<section class="half ${s}" data-side="${s}">
    <div class="half-name"><p data-ref="${s}City"></p><h2 data-ref="${s}Nick"></h2></div>
    <div class="half-kit" data-ref="${s}Kit"></div>
    <div class="half-info"><div class="rates" data-ref="${s}Rates"></div><p class="half-style" data-ref="${s}Style"></p></div>
    <div class="half-pick"><button data-step="-1" data-focus aria-label="Previous team">${icon('back')}</button><span data-ref="${s}Role"></span><button data-step="1" data-focus aria-label="Next team">${icon('next')}</button></div></section>`;
  const el = node(`<section class="teams">${half('away')}${half('home')}</section>`);
  el.append(footer('<button class="btn flag" data-go="match" data-focus data-default>Match settings</button>'));
  const r = refs(el), sides = {};
  for (const s of ['home', 'away']) {
    sides[s] = { city: textCell(r[`${s}City`]), nick: textCell(r[`${s}Nick`]), kit: htmlCell(r[`${s}Kit`]), rates: htmlCell(r[`${s}Rates`]), style: textCell(r[`${s}Style`]), role: textCell(r[`${s}Role`]), i: 0 };
  }
  let ratings = null;

  function draw(s) {
    const c = sides[s], t = TEAMS[c.i], box = el.querySelector(`.half.${s}`);
    nav.setup[s] = t.id;
    box.style.setProperty('--bg', t.colors.primary); box.style.setProperty('--fg', t.colors.onPrimary); box.style.setProperty('--n', Math.max(7, t.nick.length));
    c.city(`${t.city}${s === 'home' ? `, ${t.stadium}` : ''}`); c.nick(t.nick); c.style(`${t.style}.`);
    c.role(s === 'home' ? 'Home' : 'Away');
    c.kit(kitSVG(t, s, { num: NUM[s], face: s === 'home' ? -1 : 1 }));
    const q = ratings?.[t.id];
    c.rates(q ? RATES.filter(([k]) => q[k] !== undefined).map(([k, label]) => {
      const f = Math.max(0, Math.min(1, (q[k] - 50) / 50));
      return `<div class="rate"><span>${label}</span><b class="n">${esc(q[k])}</b><div>${rulerSVG({ from: 50, to: 100, minor: 5, mid: 10, major: 50, h: 8, len: [0.55, 1, 1] })}<u style="transform:scaleX(${f.toFixed(3)})"></u></div></div>`;
    }).join('') : '');
  }
  function step(s, d) {
    const other = sides[s === 'home' ? 'away' : 'home'], c = sides[s];
    do c.i = (c.i + d + TEAMS.length) % TEAMS.length; while (c.i === other.i);
    draw(s);
    bus.emit('sound', { name: 'move' });
  }
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-step]');
    if (b) step(b.closest('.half').dataset.side, +b.dataset.step);
  });
  // A swipe across either half does the same as its arrows.
  let from = null;
  el.addEventListener('pointerdown', (e) => { const h = e.target.closest('.half'); from = h && !e.target.closest('button') ? { x: e.clientX, y: e.clientY, s: h.dataset.side } : null; });
  el.addEventListener('pointerup', (e) => {
    if (!from) return;
    const dx = e.clientX - from.x, dy = e.clientY - from.y;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.5) step(from.s, dx < 0 ? 1 : -1);
    from = null;
  });
  return {
    el, covers: true,
    enter(params, model) {
      ratings = params.ratings || model?.ratings || null;
      const at = (id, d) => Math.max(0, TEAMS.findIndex((t) => t.id === id)) || d;
      sides.home.i = at(nav.setup.home || model?.teams[0].id, 0); sides.away.i = at(nav.setup.away || model?.teams[1].id, 1);
      if (sides.home.i === sides.away.i) sides.away.i = (sides.home.i + 1) % TEAMS.length;
      draw('home'); draw('away');
    },
  };
}
