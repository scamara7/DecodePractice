// The score strip: who plays, the score, the clock, the down, the ball. One row on a screen that lies on its side, two on an upright
// phone, always at the edge (css/strip.css).
//
// Its sign is the measuring chain: ten links between two poles, the ten yards a team has to make. Links light up as yards are made,
// while he runs, and when the last one lights the strip says "First down" before anybody else does. A short third or fourth down
// is yellow like a flag and stands out of the row. Numbers roll, words lean the way they move.

import { node, refs, textCell, classCell, slideCell, attrCell, rollCell, replay, clockText, quarterText, ordinal, fixed, clamp } from './dom.js';
import { icon } from './icons.js';
import { badge } from './wordmark.js';
import { logoSVG } from '../football/logos.js';

const KICKS = { kickoff: 'Kickoff', onside: 'Onside kick', safetykick: 'Free kick', punt: 'Punt', fieldgoal: 'Field goal', pat: 'Extra point' };
const NONE = { kickoff: 'Kickoff', coin: 'Coin toss', final: 'Final', halftime: 'Halftime', pat: 'Try' };
const SHOUT = 1.7;            // seconds "First down" stays before the new down stands there

const teamHTML = (side) => `<div class="bug-team ${side}" data-ref="${side}">
  <span class="bug-logo" data-ref="${side}Logo"></span>
  <span class="bug-name"><b data-ref="${side}Abbr"></b><i class="tos" data-ref="${side}Tos"><s></s><s></s><s></s></i></span>
  <span class="bug-ball" data-ref="${side}Ball">${icon('ball')}</span>
  <span class="bug-score n" data-ref="${side}Score"></span></div>`;
const LINKS = Array.from({ length: 10 }, (_, i) => `<rect x="${i * 12 + 0.8}" y="1.2" width="12.6" height="7.6" rx="3.8"/>`).join('');
const links = `<svg viewBox="0 0 122 10" preserveAspectRatio="none" aria-hidden="true">${LINKS}</svg>`;

export function createScorebug(env) {
  const el = node(`<div class="bug" data-ref="bug">
    <div class="bug-net" aria-hidden="true">${badge()}</div>
    ${teamHTML('away')}
    <div class="bug-clock"><b class="n" data-ref="clock">0:00</b><span data-ref="quarter">1st</span></div>
    ${teamHTML('home')}
    <div class="bug-down" data-ref="row">
      <div class="dd" data-ref="cell"><b data-ref="down"></b></div>
      <div class="chain"><i class="pole a"></i><div class="run">${links}<div class="lit" data-ref="lit"><div data-ref="litIn">${links}</div></div><div class="at" data-ref="at">${icon('ball')}</div></div><i class="pole b"></i></div>
      <span class="spot" data-ref="spot"></span>
      <span class="readout" data-ref="readout"><b class="n" data-ref="readV"></b><i data-ref="readU"></i></span></div></div>`);
  const r = refs(el);
  const c = {
    clock: textCell(r.clock), quarter: textCell(r.quarter), clockHot: classCell(r.clock, 'hot'), down: textCell(r.down), spot: textCell(r.spot), won: attrCell(r.spot, 'data-won'),
    readV: textCell(r.readV), readU: textCell(r.readU), readHot: classCell(r.readout, 'hot'), timed: classCell(el, 'timed'), live: classCell(el, 'live'), loud: classCell(el, 'loud'), made: classCell(el, 'made'), flag: classCell(el, 'flagged'), plain: classCell(el, 'plain'),
    lit: slideCell(r.lit), litIn: slideCell(r.litIn), at: slideCell(r.at), goal: classCell(el, 'goal'),
  };
  const side = (s) => { const tos = [...r[`${s}Tos`].children].map((e) => classCell(e, 'used')); return { abbr: textCell(r[`${s}Abbr`]), score: rollCell(r[`${s}Score`]), has: classCell(r[s], 'has'), tos: (n) => tos.forEach((t, i) => t(i >= n)), last: null }; };
  const sides = { away: side('away'), home: side('home') };
  let kits = '', said = '', told = '', foul = '', shout = 0, was = false, lit = 0;

  function setTeams([home, away]) {
    const k = `${home.id}|${away.id}`; if (k === kits) return; kits = k;
    for (const [s, t] of [['home', home], ['away', away]]) { r[`${s}Logo`].innerHTML = logoSVG(t.id, { size: 40, detail: 'small' }); sides[s].abbr(t.abbr); sides[s].last = null; }
  }
  /** The words of the down. A new one comes in from below. */
  function say(text) { if (text === said) return; c.down(text); if (said) replay(r.row, 'new'); said = text; }

  function update(m, dt = 1 / 60) {
    const g = m.game; setTeams(m.teams);
    const live = m.mode === 'pass' || m.mode === 'run' || m.mode === 'air' || m.mode === 'def' || m.live && g.now !== null; c.live(live);
    for (const [s, i] of [['home', 0], ['away', 1]]) {
      const v = g.score[i], cell = sides[s]; cell.score(String(v), cell.last !== null && v > cell.last); if (cell.last !== null && v > cell.last) replay(r[s], 'scored');
      cell.last = v; cell.tos(g.timeouts[i]); cell.has(g.possession === i);
    }
    c.clock(g.phase === 'final' ? 'Final' : g.untimed ? 'OT' : clockText(g.clock)); c.clockHot((g.quarter === 2 || g.quarter >= 4) && g.clock <= 120 && g.phase !== 'halftime');
    c.quarter(g.phase === 'final' ? '' : g.phase === 'halftime' ? 'Half' : g.untimed ? '' : quarterText(g.quarter));

    const kick = KICKS[g.kick], scrimmage = !kick && g.down >= 1 && g.down <= 4 && !NONE[g.phase], yards = Math.max(1, Math.round(g.toGo));
    // First down: said the moment he crosses the line, and once more until the next play has a down of its own.
    const made = scrimmage && !g.goalToGo && g.now !== null && g.now !== undefined && g.now >= g.toGo - 0.02; if (made && !was) shout = SHOUT; else if (made) shout = Math.max(shout, 0.4); else shout = Math.max(0, shout - dt); was = made;
    if (g.phase !== 'dead') told = foul = ''; else if (m.result && m.result.tone === 'big') told = m.result.title; else if (m.result && m.result.tone === 'flag') foul = 'Flag'; const big = told, flag = !!g.flag || !!foul; // a touchdown stays there until the next play is up, and so does the flag: the down that was played is no longer true
    const loud = scrimmage && !made && !big && shout <= 0 && !live && (g.down === 4 || g.down === 3 && g.toGo <= 2.5); c.made(!!big || scrimmage && (made || shout > 0)); c.loud(loud); c.flag(flag); c.goal(!!g.goalToGo); c.plain(!scrimmage || !!big);
    say(big ? big : flag ? 'Flag' : scrimmage && (made || shout > 0) ? 'First down' : scrimmage ? `${ordinal(g.down)} & ${g.goalToGo ? 'goal' : g.toGo < 0.5 ? 'inches' : yards}` : kick || NONE[g.phase] || '');

    // The chain. A long way to go makes the links longer, there are always ten.
    const span = Math.max(10, g.toGo), got = scrimmage && g.now !== null && g.now !== undefined ? g.now : 0, f = scrimmage ? clamp(1 - g.toGo / span + got / span, -0.06, 1) : 0;
    lit += (f - lit) * (Math.abs(f - lit) < 0.002 ? 1 : Math.min(1, dt * 14)); c.lit(Math.max(0, lit) - 1); c.litIn(1 - Math.max(0, lit)); c.at(lit);
    // On a run the place he started from is no news any more: how far he has come is.
    const run = live && g.now !== null && g.now !== undefined && scrimmage, won = run ? Math.round(got) + 0 : 0; c.won(run ? (won < 0 ? 'less' : 'more') : null);
    c.spot(run ? `${won > 0 ? '+' : won < 0 ? '−' : ''}${Math.abs(won)} yd` : NONE[g.phase] && g.phase !== 'pat' && g.phase !== 'kickoff' ? '' : g.spot?.text || '');

    // The box on the right is whatever matters this second.
    c.timed(!!(m.mode === 'pass' || m.kick || g.playClock > 0 && scrimmage && !m.live));
    if (m.runner && live) { c.readV(fixed(m.runner.mph, 1)); c.readU('mph'); c.readHot(false); }
    else if (m.mode === 'pass' && m.passing && m.passing.t !== undefined) { c.readV(fixed(m.passing.t, 1)); c.readU('s'); c.readHot(m.passing.pressure > 0.66); }
    else if (m.kick) { c.readV(String(Math.round(m.kick.distance))); c.readU('yd'); c.readHot(false); }
    else if (g.playClock > 0 && scrimmage && !m.live) { c.readV(`:${String(Math.ceil(g.playClock)).padStart(2, '0')}`); c.readU(''); c.readHot(g.playClock <= 5); }
    else { c.readV(''); c.readU(''); c.readHot(false); }
  }
  return { el, update };
}
