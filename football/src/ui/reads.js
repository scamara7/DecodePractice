// What a quarterback needs on a big screen, and nobody else: his reads in their order on top of the score, a thin meter beside him
// while he winds up, and one prompt beside whoever the player is, at the moment when a button is worth pressing.
import { node, refs, htmlCell, textCell, classCell, moveCell, scaleCell, attrCell, varCell, esc, clamp } from './dom.js';
import { CONTROL } from '../input/bindings.js';
import { glyph } from './prompts.js';
import { manGlyph } from './markers.js';

const SAY = { jukeL: 'Juke', jukeR: 'Juke', spin: 'Spin', truck: 'Lower the pads', stiffarm: 'Stiff arm', tackle: 'Wrap up', hitstick: 'Big hit', strip: 'Go for the ball', catchSecure: 'Secure it', catchHigh: 'High point', catchRun: 'Catch and run', pick: 'Play the ball', swat: 'Swat' };
const ENOUGH = 9; // times he has done it himself: he does not need to be told any more

export function createReads(env) {
  const el = node(`<div class="reads" aria-hidden="true">
    <div class="meter" data-ref="meter" hidden><i><u data-ref="fill"></u></i><b data-ref="how"></b><span data-ref="mph"></span></div>
    <div class="cue" data-ref="cue" hidden><span data-ref="cueG"></span><b data-ref="cueT"></b></div></div>`);
  const strip = node('<div class="prog" aria-hidden="true"></div>'), r = refs(el);
  const c = { meter: attrCell(r.meter, 'hidden'), at: moveCell(r.meter), fill: scaleCell(r.fill, 'Y'), how: textCell(r.how), mph: textCell(r.mph), cue: attrCell(r.cue, 'hidden'), cueAt: moveCell(r.cue), cueG: htmlCell(r.cueG), cueT: textCell(r.cueT), html: htmlCell(strip), show: classCell(strip, 'show') };
  let key = '', chips = [];

  function update(m, quiet) {
    const { w, h, rem, kind } = env.layout, p = kind === 'wide' && !quiet && !m.film && !m.school ? m.passing : null, live = p && m.mode === 'pass', pre = p && m.mode === 'offPre';
    c.show(!!(live || pre));
    if (live || pre) {
      const k = `${env.device}${env.brand}${env.keysVersion}${pre}${p.receivers.map((x) => x.id + x.route + x.man).join()}`;
      if (k !== key) {
        key = k; const side = (id) => (env.device === 'touch' ? '' : `<i class="rd-s">${glyph(id, env.device, env.keys, env.brand, env.pads)}</i>`);
        c.html(side(pre ? 'preEyes' : 'prevRead') + p.receivers.map((x) => `<div class="rd">${manGlyph(env, x)}<p><b>${esc(x.last || x.slot)}</b><span>${esc(x.route || '')}</span></p><i class="rd-t"><u></u></i></div>`).join('') + (pre ? '' : side('nextRead')));
        chips = [...strip.querySelectorAll('.rd')].map((e) => ({ on: classCell(e, 'on'), ripe: classCell(e, 'ripe'), cut: scaleCell(e.querySelector('u'), 'X') }));
      }
      const to = p.charging ? p.to : p.focusId; p.receivers.forEach((x, i) => { const q = chips[i]; if (!q) return; q.on(x.id === to); q.ripe(live && x.cut >= 1); q.cut(live && m.settings?.readClock !== false ? x.cut : 0); });
    }
    // The meter stands at his throwing side, at the height of his chest. A tap floats it, a long hold drills it.
    const Q = p?.qb, wind = live && p.charging && Q && Q.foot > Q.top; c.meter(wind ? null : '');
    if (wind) { const H = Q.foot - Q.top; c.at(clamp(Q.mid + H * 0.36, 0, w - 8 * rem), clamp(Q.top + H * 0.08, env.inside.y0, h)); c.fill(p.charge); c.how(p.charge < 0.33 ? 'Lob' : p.charge < 0.78 ? 'Touch' : 'Bullet'); c.mph(p.mph ? `${Math.round(p.mph)} mph` : ''); }
    // One prompt, to the right of him, as long as he has not shown that he knows it.
    const s = m.prompt, how = m.settings?.hints || 'auto', due = kind === 'wide' && env.device !== 'touch' && !quiet && s && CONTROL[s.id] && how !== 'off' && (how === 'on' || env.learned.count(s.id) < ENOUGH); c.cue(due ? null : '');
    if (due) { const H = s.foot - s.y; c.cueAt(clamp(s.x + H * 0.34 + 0.4 * rem, 0, w - 11 * rem), clamp(s.y + H * 0.22, env.inside.y0, env.bugTop - 4 * rem)); c.cueG(glyph(s.id, env.device, env.keys, env.brand, env.pads)); c.cueT(SAY[s.id] || CONTROL[s.id].label); }
  }
  return { el, strip, update };
}
