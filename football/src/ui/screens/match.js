// Match settings: one page, no sub-menus. They are remembered, so most visits never come here.
import { node, refs, htmlCell, esc } from '../dom.js';
import { TEAM } from '../../football/teams.js';
import { logoSVG } from '../../football/logos.js';
import { segment, field } from '../widgets.js';
import { LEVELS, TIMES, SKIES, matchSetup, changeSetup, kickoffOf } from '../setup.js';
import { readySetup } from './teams.js';
import { icon } from '../icons.js';
import { footer } from '../screens.js';

const pics = (list) => list.map(([id, label, ic]) => ({ id, label, icon: icon(ic) }));
const NOTES = { rain: 'A wet ball slips and cuts take longer.', snow: 'Footing goes first. Run downhill.', cloudy: 'Flat light, no shadows.', clear: '' };

export function createMatch(env, bus, nav) {
  const el = node(`<section class="match"><header class="versus" data-ref="versus"></header><div class="fields" data-ref="fields"></div></section>`);
  el.append(footer('<button class="btn flag" data-match="start" data-focus data-default>Kick off</button>'));
  const r = refs(el), versus = htmlCell(r.versus), fields = htmlCell(r.fields);

  function draw() {
    const S = nav.setup, s = matchSetup(), h = TEAM[S.home], a = TEAM[S.away];
    const side = (t, cls, v) => `<div class="vs ${cls}" style="--bg:${t.colors.primary};--fg:${t.colors.onPrimary};--n:${t.nick.length}">${logoSVG(t.id, { size: 56 })}<div><span>${esc(v === 0 ? t.stadium : t.city)}</span><b>${esc(t.nick)}</b></div></div>`;
    versus(side(a, 'away', 1) + side(h, 'home', 0));
    const level = LEVELS.find((x) => x.id === s.difficulty) || LEVELS[1];
    fields(
      field('You control', segment('control', [{ id: '1', label: a.nick }, { id: '0', label: h.nick }, { id: 'none', label: 'Just watch' }], s.watch ? 'none' : S.user)) +
      field('Difficulty', segment('difficulty', LEVELS, s.difficulty), level.note) +
      field('Minutes a quarter', segment('minutes', [2, 4, 6, 8, 10, 15].map((n) => ({ id: n, label: String(n) })), s.minutes, 'nums'), `About ${Math.round(s.minutes * 9 / 5) * 5 || 10} minutes with the clock stops and the huddles.`) +
      field('Kickoff', segment('time', pics(TIMES), s.time, 'pics')) +
      field('Weather', segment('weather', pics(SKIES), s.weather, 'pics'), NOTES[s.weather]));
  }
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.set) {
      const { set: key, val } = b.dataset;
      if (key === 'control') { changeSetup('watch', val === 'none'); if (val !== 'none') nav.setup.user = +val; } else changeSetup(key, key === 'minutes' ? +val : val);
      bus.emit('sound', { name: 'move' }); draw();
    } else if (b.dataset.match) { bus.emit('sound', { name: 'select' }); bus.emit('startGame', kickoffOf(nav.setup)); }
  });
  return { el, covers: true, enter(params, model) { readySetup(nav, model); draw(); } };
}
