// The menus: which one is open, where "back" goes, and how you get from one to the next.
//
// A screen is a factory (env, bus, nav) => { el, covers, enter(params, model), update(model, dt), leave(),
// relayout(), step(d), back(), press(button of a pad) }; everything but el is optional. covers = it hides the game completely.

import { node, classCell } from './dom.js';
import { createTitle, createLoading } from './screens/title.js';
import { createTeams } from './screens/teams.js';
import { createMatch } from './screens/match.js';
import { createPractice } from './screens/practice.js';
import { createFilms } from './screens/films.js';
import { createControlsPage, createHowto } from './screens/howto.js';
import { createSettings } from './screens/settings.js';
import { createCredits } from './screens/credits.js';
import { createPause } from './screens/pause.js';
import { createPost, createBox } from './screens/post.js';
import { createWeek } from './screens/week.js';
import { createSeason } from './screens/season.js';
import { createSchoolScreen } from './screens/school.js';
import { createDaily, createMoments, createVerdict } from './screens/moments.js';
import { createCard } from './screens/card.js';

const FACTORY = {
  loading: createLoading, title: createTitle, teams: createTeams, match: createMatch, practice: createPractice, films: createFilms,
  howto: createHowto, controls: createControlsPage, settings: createSettings, credits: createCredits, pause: createPause, post: createPost, box: createBox, season: createWeek, league: createSeason, school: createSchoolScreen,
  daily: createDaily, moments: createMoments, verdict: createVerdict, card: createCard,
};
const ROOTS = new Set(['loading', 'title', 'pause', 'post', 'verdict', 'game', 'season']); // "back" never goes past one of these
// Moves big enough to deserve the stripes. Everything else just slides.
const WIPES = new Set(['loading>title', 'match>game', 'teams>game', 'practice>game', 'post>title', 'post>game', 'pause>title', 'game>title', 'game>post', 'films>game', 'season>game', 'game>season', 'post>season', 'pause>season', 'title>season', 'season>title', 'school>game', 'game>school', 'game>verdict', 'verdict>game', 'verdict>title', 'verdict>daily', 'verdict>moments', 'daily>game', 'moments>game', 'pause>moments', 'pause>daily', 'card>game']);

export function createScreens(host, env, bus, { wipe }) {
  const live = new Map();
  let name = 'game', stack = [], model = null, setup = {}, turn = 0;

  const nav = {
    show, back,
    /** Choices carried from screen to screen on the way to a kickoff. */
    setup,
  };
  function get(id) {
    if (!live.has(id)) {
      const s = FACTORY[id](env, bus, nav);
      s.el.classList.add('screen'); s.el.dataset.screen = id;
      s.on = classCell(s.el, 'on');
      host.append(s.el);
      live.set(id, s);
    }
    return live.get(id);
  }

  function swap(next, params) {
    const prev = name;
    if (prev !== 'game') { const p = live.get(prev); p?.on(false); p?.leave?.(); }
    name = next;
    host.classList.toggle('open', next !== 'game');
    if (next !== 'game') {
      const s = get(next);
      s.enter?.(params || {}, model);
      if (model) s.update?.(model, 0);
      s.on(true);
      // A pad or a keyboard needs somewhere to stand. A thumb does not, and would only see a stray outline.
      if (env.device !== 'touch') (s.el.querySelector('[data-default][data-focus]') || s.el.querySelector('[data-focus]'))?.focus({ preventScroll: true });
    }
    bus.emit('screen', { name: next });
  }

  function show(next, params, { returning = false, cut = false } = {}) {
    if (next !== 'game' && !FACTORY[next]) throw new Error(`No screen called ${next}`);
    const mine = ++turn; // a wipe takes a moment: if another screen was asked for meanwhile, the older one must not come back over it
    if (next === name) { if (next !== 'game') live.get(next).enter?.(params || {}, model); return; }
    if (ROOTS.has(next)) stack = [];
    else if (!returning && !['game', 'loading'].includes(name)) stack.push(name);
    if (!cut && WIPES.has(`${name}>${next}`)) wipe(() => { if (mine === turn) swap(next, params); }); else swap(next, params);
  }
  function back() {
    const s = live.get(name);
    if (s?.back?.()) return;             // the screen dealt with it itself (a tab, a key being remapped)
    if (stack.length) { show(stack.pop(), {}, { returning: true }); return; }
    if (name === 'pause') bus.emit('resume');
    else if (name === 'post' || name === 'verdict') bus.emit('quit');
    else if (name !== 'title' && name !== 'game' && name !== 'loading') show(model?.screen === 'game' ? 'pause' : 'title', {}, { returning: true });
  }

  host.addEventListener('click', (e) => {
    const b = e.target.closest('[data-go]');
    if (!b) return;
    bus.emit('sound', { name: b.dataset.go === 'back' ? 'back' : 'select' });
    if (b.dataset.go === 'back') back(); else show(b.dataset.go);
  });

  return {
    el: host, show, back,
    update(m, dt) { model = m; if (name !== 'game') live.get(name)?.update?.(m, dt); },
    relayout() { for (const s of live.values()) s.relayout?.(); },
    step(d) { live.get(name)?.step?.(d); }, press: (btn) => name !== 'game' && !!live.get(name)?.press?.(btn),
    progress(f, label) { for (const id of ['loading', 'title']) live.get(id)?.progress(f, label); },
    get open() { return name !== 'game'; },
    get covers() { return name !== 'game' && live.get(name)?.covers !== false; },
    get name() { return name; },
  };
}

/** The bar every menu ends with: back on the left, the way forward on the right, both in reach of a thumb. */
export const footer = (forward = '', back = 'Back') => node(`<footer class="foot"><button class="btn ink back" data-go="back" data-focus>${back}</button>${forward}</footer>`);
