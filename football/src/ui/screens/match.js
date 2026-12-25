// Match settings: one page, no sub-menus, then kick off.
import { node, refs, htmlCell, esc } from '../dom.js';
import { TEAM } from '../../football/teams.js';
import { logoSVG } from '../../football/logos.js';
import { segment, field } from '../widgets.js';
import { icon } from '../icons.js';
import { footer } from '../screens.js';
import { safeStore } from '../../input/bindings.js';

const STORE = 'padlevel.match';
const LEVELS = [
  { id: 'rookie', label: 'Rookie', note: 'Wider windows, slower rush, and defenders bite on every look.' },
  { id: 'pro', label: 'Pro', note: 'Coverages play their rules. Late throws get punished.' },
  { id: 'allpro', label: 'All-Pro', note: 'They disguise it before the snap and remember what you call.' },
  { id: 'real', label: 'Real', note: 'No help at all. Physics, timing and what you can read.' },
];
const DEFAULTS = { minutes: 4, difficulty: 'pro', time: 'night', weather: 'clear', control: 'home' };

export function createMatch(env, bus, nav) {
  const el = node(`<section class="match"><header class="versus" data-ref="versus"></header><div class="fields" data-ref="fields"></div></section>`);
  el.append(footer('<button class="btn flag" data-match="start" data-focus data-default>Kick off</button>'));
  const r = refs(el), versus = htmlCell(r.versus), fields = htmlCell(r.fields);
  const store = safeStore();
  let s = { ...DEFAULTS };
  try { s = { ...s, ...JSON.parse(store?.getItem(STORE) || '{}') }; } catch { /* defaults */ }

  function draw() {
    const h = TEAM[nav.setup.home], a = TEAM[nav.setup.away];
    const side = (t, cls, note) => `<div class="vs ${cls}" style="--bg:${t.colors.primary};--fg:${t.colors.onPrimary};--n:${t.nick.length}">${logoSVG(t.id, { size: 56 })}<div><span>${note}</span><b>${esc(t.nick)}</b></div></div>`;
    versus(side(a, 'away', a.city) + side(h, 'home', h.city));
    const level = LEVELS.find((x) => x.id === s.difficulty) || LEVELS[1];
    fields(
      field('You control', segment('control', [{ id: 'away', label: a.nick }, { id: 'home', label: h.nick }, { id: 'none', label: 'Just watch' }], s.control)) +
      field('Difficulty', segment('difficulty', LEVELS, s.difficulty), level.note) +
      field('Minutes a quarter', segment('minutes', [2, 4, 6, 8, 10, 15].map((n) => ({ id: n, label: String(n) })), s.minutes, 'nums')) +
      field('Kickoff', segment('time', [{ id: 'day', label: 'Day', icon: icon('sun') }, { id: 'dusk', label: 'Dusk', icon: icon('dusk') }, { id: 'night', label: 'Night', icon: icon('moon') }], s.time, 'pics')) +
      field('Weather', segment('weather', [{ id: 'clear', label: 'Clear', icon: icon('clear') }, { id: 'cloudy', label: 'Cloudy', icon: icon('cloud') }, { id: 'rain', label: 'Rain', icon: icon('rain') }, { id: 'snow', label: 'Snow', icon: icon('snow') }], s.weather, 'pics'),
        s.weather === 'rain' ? 'A wet ball slips and cuts take longer.' : s.weather === 'snow' ? 'Footing goes first. Run downhill.' : ''),
    );
  }
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.set) {
      s[b.dataset.set] = b.dataset.set === 'minutes' ? +b.dataset.val : b.dataset.val;
      try { store?.setItem(STORE, JSON.stringify(s)); } catch { /* session only */ }
      bus.emit('sound', { name: 'move' });
      draw();
    } else if (b.dataset.match) {
      bus.emit('sound', { name: 'select' });
      bus.emit('startGame', { home: nav.setup.home, away: nav.setup.away, userTeam: s.control === 'none' ? null : s.control === 'home' ? 0 : 1, minutes: s.minutes, difficulty: s.difficulty, time: s.time, weather: s.weather });
    }
  });
  return {
    el, covers: true,
    enter(params, model) { nav.setup.home ||= model?.teams[0].id; nav.setup.away ||= model?.teams[1].id; draw(); },
  };
}
