// Title and loading. The 3D scene plays behind both; the menu sits where a thumb is.
import { node, refs, textCell, htmlCell, classCell, clockText, scaleCell, slideCell, clamp } from '../dom.js';
import { wordmark } from '../wordmark.js';
import { rulerSVG, rulerLabels } from '../ruler.js';
import { icon } from '../icons.js';
import { TEAM } from '../../football/teams.js';
import { logoSVG } from '../../football/logos.js';
import { weekName } from '../../football/season.js';
import { quickOf } from './teams.js';
import { setupLine, record } from '../setup.js';
import { dailyTile } from './daily.js';
import { levelChip } from './card.js';
import { canWide, isWide, onWide, wide } from '../wide.js';

const BALL = 'Your ball at the 25';
export function createTitle(env, bus, nav) {
  const tile = (go, name, pic, ref = '') => `<button class="tile${ref ? ' big' : ''}" data-go="${go}" data-focus>${icon(pic)}<b>${name}</b>${ref ? `<span data-ref="${ref}"></span>` : ''}</button>`;
  const el = node(`<section class="title">
    <div class="title-stage" data-ref="stage"></div>
    <div class="title-top">${wordmark()}</div>
    <nav class="menu">
      <div class="start"><button class="go-now" data-ref="play" data-focus data-default><b data-ref="playB"></b><span data-ref="line"></span>${icon('next')}</button><button class="go-new" data-ref="fresh" data-focus>${icon('replay')}<b>New game</b></button>${canWide ? `<button class="go-wide" data-ref="wide" data-focus>${icon('grow')}<b>Full screen</b></button>` : ''}</div>
      <button class="bill" data-ref="bill" data-focus aria-label="Change the teams"><span class="bill-t" data-ref="me"></span><i data-ref="at"></i><span class="bill-t" data-ref="you"></span></button>
      <div class="title-day" data-ref="day"></div>
      ${tile('season', 'Season', 'trophy', 'season')}${tile('teams', 'Full game', 'whistle', 'full')}
      ${tile('practice', 'Practice', 'cone')}${tile('school', 'School', 'board')}${tile('films', 'Films', 'film')}${tile('settings', 'Settings', 'dials')}
    </nav></section>`);
  const r = refs(el), playB = textCell(r.playB), line = textCell(r.line), half = classCell(el, 'kept'), season = textCell(r.season), full = textCell(r.full), at = textCell(r.at), sides = [htmlCell(r.me), htmlCell(r.you)], day = dailyTile(env, bus, nav, 'title'); let last = null, rated = null, kept = null;
  const chip = levelChip(); el.append(chip.el); if (r.wide) { onWide((on) => { r.wide.hidden = on; }); r.wide.hidden = isWide(); r.wide.addEventListener('click', () => { wide(true); r.play.click(); }); }
  if (day) r.day.append(day.el); line(BALL); bus.on('wait', () => el.classList.add('waits'));
  const fresh = () => { bus.emit('sound', { name: 'start' }); bus.emit('startGame', quickOf(nav, last).go); };
  r.play.addEventListener('click', () => { if (!kept) return fresh(); bus.emit('sound', { name: 'start' }); bus.emit('goOn'); }); r.fresh.addEventListener('click', fresh);
  r.bill.addEventListener('click', () => { bus.emit('sound', { name: 'select' }); nav.show('teams', { quick: true }); });
  /** Who plays whom, in their colours: his team on the left. Or the game he was in the middle of, with its score. */
  function draw() {
    const S = kept || nav.setup, { stop } = kept ? {} : quickOf(nav, last); at(S.user === 1 ? 'at' : 'vs'); half(!!kept); r.bill.classList.toggle('tally', !!kept); playB(kept ? 'Go on' : 'Play');
    line(kept ? `${kept.me === kept.them ? 'All square' : kept.me > kept.them ? `Up ${kept.me - kept.them}` : `Down ${kept.them - kept.me}`}, ${kept.half ? 'halftime' : kept.quarter > 4 ? 'overtime' : `${kept.clock < 1 ? 'end of' : `${clockText(kept.clock)} left in`} the ${['1st', '2nd', '3rd', '4th'][kept.quarter - 1]}`}` : !record() ? BALL : stop ? `Game ${stop.n} of 7. ${stop.line}` : `You are ${record()}. ${BALL}`);
    [S.user === 1 ? S.away : S.home, S.user === 1 ? S.home : S.away].forEach((id, k) => { const t = TEAM[id], q = rated?.[id]; sides[k](`${logoSVG(id, { size: 40 })}<span style="--n:${Math.max(7, t.nick.length)}"><b>${t.nick}</b>${q && !kept ? `<i>${q.overall} overall</i>` : ''}</span>${kept ? `<em class="n">${k ? kept.them : kept.me}</em>` : ''}`); const s = k ? r.you : r.me; s.style.setProperty('--bg', t.colors.primary); s.style.setProperty('--fg', t.colors.onPrimary); });
  }
  const show = () => {
    const S = nav.setup, b = r.stage.getBoundingClientRect(), o = el.getBoundingClientRect(); if (!S.home || !b.height) return;
    bus.emit('stage', { home: TEAM[S.home], away: TEAM[S.away], kits: S.kits, user: S.user, window: [(b.left - o.left) / o.width, (b.top - o.top) / o.height, (b.right - o.left) / o.width, (b.bottom - o.top) / o.height] });
  };
  return {
    el, covers: false,
    enter(p, model) { el.classList.remove('waits'); last = model; rated = model?.ratings || rated; kept = model?.kept || null; draw(); full(setupLine(true)); requestAnimationFrame(show); },
    relayout() { requestAnimationFrame(show); },
    /** He has pressed Play and not everything stands yet: the button fills up. */
    progress(f, text) { r.play.style.setProperty('--p', f.toFixed(3)); if (el.classList.contains('waits')) line(`${text}...`); },
    /** One tap goes on where the last season stands. */
    update(m) {
      if (!rated && m.ratings || kept !== (m.kept || null)) { rated = m.ratings; kept = m.kept || null; draw(); } day?.update?.(m); chip.update(m);
      const s = m.career?.latest; season(!s ? 'Fourteen weeks' : s.live ? 'Your game is waiting' : s.vs ? `${weekName(s.week)} ${s.home ? 'against' : 'at'} ${TEAM[s.vs].city}` : `${TEAM[s.user].city} ${s.rec}. ${s.phase === 'regular' || s.phase === 'playoffs' ? weekName(s.week) : 'Off-season'}`);
    },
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
