// The scorebug, and the ruler under it. The ruler is one strip that changes what it measures:
//   between plays   the field, in yards: where the ball is, how far to the sticks
//   on a pass       the read clock, in seconds: when each receiver makes his cut, and where "now" is
//   on a run        a yard tape sliding under a fixed pointer, like the altitude tape in a cockpit
// Nothing ever stands on its numbers: tags and pointers keep to the row of the ticks.
// White while the ball is dead, black while it is live.
// On a big screen the same pieces are laid out as one slim bar and the ruler stays away (css/wide.css).

import { node, refs, textCell, classCell, slideCell, scaleCell, attrCell, replay, clockText, quarterText, ordinal, fixed, clamp } from './dom.js';
import { rulerSVG, rulerLabels } from './ruler.js';
import { icon } from './icons.js';
import { badge } from './wordmark.js';
import { logoSVG } from '../football/logos.js';

const KICKS = { kickoff: 'Kickoff', onside: 'Onside kick', safetykick: 'Free kick', punt: 'Punt', fieldgoal: 'Field goal', pat: 'Extra point' };
const CLOCK_MAX = 4.5;       // seconds shown on the read clock
const TAPE = 34;             // yards visible on the run tape
const TAPE_W = 120 / TAPE;   // tape width in bug widths, end zones included

const teamHTML = (side) => `<div class="bug-team ${side}" data-ref="${side}">
  <span class="bug-logo" data-ref="${side}Logo"></span>
  <span class="bug-name"><b data-ref="${side}Abbr"></b><i class="tos" data-ref="${side}Tos"><s></s><s></s><s></s></i></span>
  <span class="bug-ball" data-ref="${side}Ball">${icon('ball')}</span>
  <span class="bug-score n"><b data-ref="${side}Score">0</b></span></div>`;

export function createScorebug(env) {
  const el = node(`<div class="bug" data-ref="bug">
    <div class="bug-net" aria-hidden="true">${badge()}</div>
    ${teamHTML('away')}
    <div class="bug-clock"><b class="n" data-ref="clock">0:00</b><span data-ref="quarter">1st</span></div>
    ${teamHTML('home')}
    <div class="bug-down" data-ref="downRow"><b class="dd" data-ref="down"></b><span class="spot" data-ref="spot"></span>
      <span class="readout" data-ref="readout"><b class="n" data-ref="readV"></b><i data-ref="readU"></i></span></div>
    <div class="bug-ruler" data-ref="ruler">
      <div class="scale yards">
        <u class="ez l"></u><u class="ez r"></u>
        <div class="field">
          <div class="chain-t" data-ref="chainT"><u data-ref="chain"></u></div>
          ${rulerSVG({ from: 0, to: 100, minor: 1, mid: 5, major: 10, h: 24 })}
          ${rulerLabels({ from: 0, to: 100, major: 10, label: (v) => (v === 0 || v === 100 ? '' : v <= 50 ? v : 100 - v) })}
          <div class="ptr-t" data-ref="ptrT"><s></s></div>
        </div>
      </div>
      <div class="scale secs">
        <div class="el-t"><u data-ref="elapsed"></u></div>
        ${rulerSVG({ from: 0, to: CLOCK_MAX, minor: 0.1, mid: 0.5, major: 1, h: 24 })}
        ${rulerLabels({ from: 0, to: CLOCK_MAX, major: 1, label: (v) => (v ? `${v}s` : '') })}
        <div class="tags" data-ref="tags"></div>
        <div class="ptr-t now" data-ref="nowT"><s></s></div>
      </div>
      <div class="scale tape">
        <div class="tape-w" data-ref="tapeT" style="width:${(TAPE_W * 100).toFixed(2)}%">
          <u class="ez l"></u><u class="ez r"></u>
          <div class="field">
            <div class="chain-t" data-ref="tapeLosT"><u data-ref="tapeGain"></u></div>
            <div class="stick-t" data-ref="stickT"><s></s></div>
            ${rulerSVG({ from: 0, to: 100, minor: 1, mid: 5, major: 10, h: 24 })}
            ${rulerLabels({ from: 0, to: 100, major: 10, label: (v) => (v === 0 || v === 100 ? '' : v <= 50 ? v : 100 - v) })}
          </div>
        </div>
        <i class="idx"></i>
      </div>
    </div></div>`);
  const r = refs(el);

  const c = {
    clock: textCell(r.clock), quarter: textCell(r.quarter), down: textCell(r.down), spot: textCell(r.spot),
    readV: textCell(r.readV), readU: textCell(r.readU), readHot: classCell(r.readout, 'hot'),
    clockHot: classCell(r.clock, 'hot'), live: classCell(el, 'live'), scale: attrCell(el, 'data-scale'),
    ptr: slideCell(r.ptrT), chainT: slideCell(r.chainT), chain: scaleCell(r.chain), now: slideCell(r.nowT), elapsed: scaleCell(r.elapsed),
    tape: slideCell(r.tapeT, 'X', 3), tapeLos: slideCell(r.tapeLosT), tapeGain: scaleCell(r.tapeGain), stick: slideCell(r.stickT), won: classCell(r.spot, 'won'),
    noDown: classCell(r.downRow, 'none'), flag: classCell(el, 'flagged'),
  };
  const side = (s) => {
    const tos = [...r[`${s}Tos`].children].map((e) => classCell(e, 'used'));
    return {
      abbr: textCell(r[`${s}Abbr`]), score: textCell(r[`${s}Score`]), has: classCell(r[s], 'has'),
      tos: (n) => tos.forEach((t, i) => t(i >= n)), last: null,
    };
  };
  const sides = { away: side('away'), home: side('home') };
  let kits = '', tagKey = '', tagEls = [], losPos = 0, downWas = '';

  function setTeams([home, away]) {
    const k = `${home.id}|${away.id}`;
    if (k === kits) return;
    kits = k;
    for (const [s, t] of [['home', home], ['away', away]]) {
      r[`${s}Logo`].innerHTML = logoSVG(t.id, { size: 40, detail: 'small' });
      sides[s].abbr(t.abbr);
    }
  }

  /** 0..100 along the strip: the away end zone is under the away score, the home end zone under the home one. */
  function ballPos(m) {
    const g = m.game, abbr = String(g.spot?.text || '').split(' ')[0];
    const yard = g.spot?.yard ?? 50;
    let owner = abbr === m.teams[0].abbr ? 0 : abbr === m.teams[1].abbr ? 1 : null;
    if (owner === null) owner = (g.spot?.half === -(g.dir || 1)) ? (g.possession ?? 0) : 1 - (g.possession ?? 0);
    return owner === 1 ? yard : 100 - yard;
  }

  function readTags(p) {
    const list = p.receivers.filter((x) => x.breakAt > 0 && x.order).sort((a, b) => a.breakAt - b.breakAt);
    const key = list.map((x) => `${x.id}:${x.order}:${x.breakAt.toFixed(2)}`).join('|');
    if (key !== tagKey) {
      tagKey = key;
      // Two receivers who break together get tags side by side, not on top of each other.
      let lastX = -1;
      r.tags.innerHTML = list.map((x) => {
        const f = Math.max(x.breakAt / CLOCK_MAX, lastX + 0.062); lastX = f;
        return `<div class="tag" style="left:${(f * 100).toFixed(2)}%"><b class="n">${x.order}</b></div>`;
      }).join('');
      tagEls = list.map((x, i) => ({ id: x.id, at: x.breakAt, on: classCell(r.tags.children[i], 'on'), past: classCell(r.tags.children[i], 'past') }));
    }
    for (const t of tagEls) { t.on(t.id === p.focusId); t.past((p.t || 0) > t.at + 0.55); }
  }

  function update(m) {
    const g = m.game;
    setTeams(m.teams);
    const live = m.mode === 'pass' || m.mode === 'run' || m.mode === 'air' || m.mode === 'def';
    const pass = m.passing && m.mode !== 'run' && m.passing.t !== undefined && !m.runner;
    const scale = live && pass ? 'secs' : live && m.runner ? 'tape' : 'yards';
    c.live(live); c.scale(scale);

    for (const [s, i] of [['home', 0], ['away', 1]]) {
      const v = g.score[i], cell = sides[s];
      if (cell.last !== null && v !== cell.last) replay(r[s], 'scored');
      cell.last = v;
      cell.score(String(v)); cell.tos(g.timeouts[i]); cell.has(g.possession === i);
    }
    c.clock(clockText(g.clock)); c.clockHot((g.quarter === 2 || g.quarter >= 4) && g.clock <= 120 && g.phase !== 'halftime');
    c.quarter(g.phase === 'final' ? 'Final' : g.phase === 'halftime' ? 'Half' : quarterText(g.quarter));

    const kick = KICKS[g.kick], scrimmage = !kick && g.down >= 1 && g.down <= 4 && !['kickoff', 'coin', 'final', 'halftime', 'pat'].includes(g.phase);
    const yards = Math.max(1, Math.round(g.toGo)), flag = !!g.flag && env.layout.kind === 'wide';
    const down = flag ? 'Flag' : scrimmage ? `${ordinal(g.down)} & ${g.goalToGo ? 'goal' : g.toGo < 0.5 ? 'inches' : yards}`
      : kick || g.phase === 'pat' ? kick || 'Try' : g.phase === 'kickoff' ? 'Kickoff' : g.phase === 'halftime' ? 'Halftime' : g.phase === 'final' ? 'Final' : g.phase === 'coin' ? 'Coin toss' : '';
    c.flag(flag); if (down !== downWas) { c.down(down); if (downWas) replay(r.downRow, 'new'); downWas = down; }
    // On a run the place he started from is no news any more: how far he has come is. It stands here, so that nothing lies on the numbers of the tape.
    const won = scale === 'tape' ? Math.round(m.runner.gained || 0) + 0 : 0; c.won(scale === 'tape');
    c.spot(scale === 'tape' ? `${won > 0 ? '+' : won < 0 ? '−' : ''}${Math.abs(won)} yd` : g.phase === 'coin' || g.phase === 'final' || g.phase === 'halftime' ? '' : g.spot?.text || '');

    // The box on the right is whatever matters this second.
    if (scale === 'secs') { c.readV(fixed(m.passing.t, 1)); c.readU('s'); c.readHot(m.passing.pressure > 0.66); }
    else if (m.runner && live) { c.readV(fixed(m.runner.mph, 1)); c.readU('mph'); c.readHot(false); }
    else if (m.kick) { c.readV(String(Math.round(m.kick.distance))); c.readU('yd'); c.readHot(false); }
    else if (g.playClock > 0 && scrimmage) { c.readV(`:${String(Math.ceil(g.playClock)).padStart(2, '0')}`); c.readU(''); c.readHot(g.playClock <= 5); }
    else { c.readV(''); c.readU(''); c.readHot(false); }

    // Attack direction on the strip: always toward the other team's block.
    const pos = ballPos(m), to = g.possession === 1 ? 1 : -1;
    if (scale === 'yards') {
      losPos = pos;
      c.ptr(pos / 100);
      const len = scrimmage ? Math.min(g.toGo, to > 0 ? 100 - pos : pos) : 0;
      c.chainT((to > 0 ? pos : pos - len) / 100); c.chain(len / 100);
    } else if (scale === 'secs') {
      const f = clamp(m.passing.t / CLOCK_MAX, 0, 1);
      c.now(f); c.elapsed(f); readTags(m.passing);
    } else {
      const gained = m.runner.gained || 0, now = clamp(losPos + to * gained, -10, 110);
      c.tape(0.5 / TAPE_W - (now + 10) / 120);
      const a = Math.min(losPos, now), b = Math.max(losPos, now);
      c.tapeLos(clamp(a, 0, 100) / 100); c.tapeGain((clamp(b, 0, 100) - clamp(a, 0, 100)) / 100);
      c.stick(clamp(losPos + to * g.toGo, 0, 100) / 100);
    }
  }
  return { el, update };
}
