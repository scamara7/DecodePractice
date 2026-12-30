// Title and loading. The 3D scene plays behind both; the menu sits where a thumb is.
import { node, refs, textCell, scaleCell, slideCell, clamp } from '../dom.js';
import { wordmark } from '../wordmark.js';
import { rulerSVG, rulerLabels } from '../ruler.js';
import { icon } from '../icons.js';
import { TEAM } from '../../football/teams.js';
import { weekName } from '../../football/season.js';
import { readySetup } from './teams.js';
import { kickoffOf } from '../setup.js';

export function createTitle(env, bus, nav) {
  const row = (go, name, note, cls = '', ref = '') => `<button class="item ${cls}" data-go="${go}" data-focus ${cls.includes('flag') ? 'data-default' : ''}><b>${name}</b><span ${ref ? `data-ref="${ref}"` : ''}>${note}</span>${icon('next')}</button>`;
  const el = node(`<section class="title">
    <div class="title-stage" data-ref="stage"></div>
    <div class="title-top">${wordmark()}</div>
    <nav class="items">
      <button class="item flag" data-ref="play" data-focus data-default><b>Play</b><span data-ref="game"></span>${icon('next')}</button>
      ${row('teams', 'Full game', 'Your team, your rules, every kick', 'full')}
      ${row('season', 'Season', 'Fourteen weeks and the years after', 'full', 'season')}
      ${row('practice', 'Practice', 'Any play, any coverage', 'part')}
      ${row('school', 'Football school', 'Learn to read a defense', 'part')}
      ${row('films', 'Film room', 'Your last game', 'part')}
      ${row('settings', 'Settings', 'Picture, sound, controls', 'part')}
    </nav></section>`);
  const r = refs(el), season = textCell(r.season), game = textCell(r.game);
  r.play.addEventListener('click', () => { bus.emit('sound', { name: 'select' }); bus.emit('startGame', { ...kickoffOf(readySetup(nav, last)), userTeam: nav.setup.user, quick: true }); });
  let last = null;
  const show = () => {
    const S = nav.setup, b = r.stage.getBoundingClientRect(), o = el.getBoundingClientRect(); if (!S.home || !b.height) return;
    bus.emit('stage', { home: TEAM[S.home], away: TEAM[S.away], kits: S.kits, user: S.user, window: [(b.left - o.left) / o.width, (b.top - o.top) / o.height, (b.right - o.left) / o.width, (b.bottom - o.top) / o.height] });
  };
  return {
    el, covers: false,
    enter(p, model) { last = model; const S = readySetup(nav, model), me = TEAM[S.user === 1 ? S.away : S.home], you = TEAM[S.user === 1 ? S.home : S.away]; game(`${me.nick} ${S.user === 1 ? 'at' : 'against'} ${you.nick}`); requestAnimationFrame(show); },
    relayout() { requestAnimationFrame(show); },
    /** One tap goes on where the last season stands. */
    update(m) { const s = m.career?.latest; season(!s ? 'Fourteen weeks and the years after' : `${TEAM[s.user].city} ${s.rec}. ${s.live ? 'Your game is waiting' : s.vs ? `${weekName(s.week)} ${s.home ? 'against' : 'at'} ${TEAM[s.vs].city}` : s.phase === 'regular' || s.phase === 'playoffs' ? weekName(s.week) : 'Off-season'}`); },
  };
}

/** Loading is a drive: a hundred yards, and the ball is on the yard you have reached. */
export function createLoading() {
  const el = node(`<section class="loading">${wordmark()}
    <div class="load"><p><span data-ref="label">Getting the field ready</span><b class="n" data-ref="pct">0</b></p>
    <div class="bug-ruler" ><div class="scale yards on"><div class="field"><div class="chain-t"><u data-ref="fill"></u></div>
      ${rulerSVG({ from: 0, to: 100, minor: 1, mid: 5, major: 10, h: 24 })}
      ${rulerLabels({ from: 0, to: 100, major: 10, label: (v) => (v === 0 || v === 100 ? '' : v <= 50 ? v : 100 - v) })}
      <div class="ptr-t" data-ref="ptr"><s></s></div></div></div></div></div></section>`);
  const r = refs(el), label = textCell(r.label), pct = textCell(r.pct), fill = scaleCell(r.fill), ptr = slideCell(r.ptr);
  return {
    el, covers: true,
    enter(p) { if (p.progress !== undefined) this.progress(p.progress, p.label); },
    progress(f, text) { f = clamp(f, 0, 1); fill(f); ptr(f); pct(String(Math.round(f * 100))); if (text) label(text); },
  };
}
