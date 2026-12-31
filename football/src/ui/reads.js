// What a quarterback needs on a big screen, and nobody else: his reads in their order on top of the score, a thin meter beside him
// while he winds up. On every screen: slim words over a man (src/app/hud.js says which), and for a hand on keys or a pad one prompt
// beside whoever the player is, at the moment when a button is worth pressing, and on a read option what can still be done with the ball.
import { node, refs, htmlCell, textCell, classCell, moveCell, scaleCell, attrCell, varCell, esc, clamp } from './dom.js';
import { CONTROL } from '../input/bindings.js';
import { badged, caps, glyph } from './prompts.js';
import { manGlyph } from './markers.js';
import { nearest } from './places.js';

const SAY = { jukeL: 'Juke', jukeR: 'Juke', spin: 'Spin', truck: 'Lower the pads', stiffarm: 'Stiff arm', tackle: 'Tackle', shed: 'Knock him off', hitstick: 'Big hit', strip: 'Go for the ball', catchSecure: 'Secure it', catchHigh: 'Jump for it', catchRun: 'On the run', pick: 'Play the ball', swat: 'Swat' };
const ENOUGH = 9; // times he has done it himself: he does not need to be told any more
const MOVES = new Set(['jukeL', 'jukeR', 'spin', 'truck', 'stiffarm']); // with keys one of them does them all, and the word says which one it will be

export function createReads(env) {
  const el = node(`<div class="reads" aria-hidden="true">
    <div class="meter" data-ref="meter" hidden><i><u data-ref="fill"></u></i><b data-ref="how"></b><span data-ref="mph"></span></div>
    <div class="cue" data-ref="cue" hidden><span data-ref="cueG"></span><b data-ref="cueT"></b></div>
    <div class="opt" data-ref="opt" hidden></div></div>`);
  const strip = node('<div class="prog" aria-hidden="true"></div>'), r = refs(el);
  const c = { meter: attrCell(r.meter, 'hidden'), at: moveCell(r.meter), fill: scaleCell(r.fill, 'Y'), how: textCell(r.how), mph: textCell(r.mph), cue: attrCell(r.cue, 'hidden'), cueAt: moveCell(r.cue), cueHot: classCell(r.cue, 'hot'), cueG: htmlCell(r.cueG), cueT: htmlCell(r.cueT), html: htmlCell(strip), show: classCell(strip, 'show') };
  const opt = { show: attrCell(r.opt, 'hidden'), at: moveCell(r.opt), html: htmlCell(r.opt), hot: classCell(r.opt, 'hot'), left: classCell(r.opt, 'l') };
  const tags = Array.from({ length: 3 }, () => { const e = node('<div class="tg" hidden></div>'); el.append(e); return { e, key: null, show: attrCell(e, 'hidden'), at: moveCell(e), html: htmlCell(e), tone: attrCell(e, 'data-tone'), w: 0, h: 0, was: { x: 0, y: 0 } }; }), blocks = [];
  let key = '', chips = [], wide = 0, high = 0; const hint = { x0: 0, y0: 0, x1: 0, y1: 0 }, boxes = [];

  /** Words over a man stand on nobody else's: they ask for the nearest free place, and are not shown when there is none near. */
  function words(m, quiet, pins) {
    const list = quiet ? [] : m.tags || [], { rem } = env.layout; blocks.length = 0; blocks.push(...env.places.blocks, ...pins);
    for (const t of tags) { const x = list.find((q) => q.key === t.key); if (!x) { t.show(''); t.key = null; } }
    for (const x of list) {
      let t = tags.find((q) => q.key === x.key), fresh = !t; if (fresh) { t = tags.find((q) => q.key === null); if (!t) continue; t.key = x.key; t.was.x = t.was.y = 0; }
      const out = x.x < 0 ? '\u25c2 ' : x.x > env.layout.w ? ' \u25b8' : ''; if (out && x.key !== 'read') { t.show(''); continue; } // he stands beyond the edge: only the man to read is worth an arrow
      if (t.html(`${x.num === '' ? '' : `<b class="n">${x.x < 0 ? out : ''}${x.num}${x.x < 0 ? '' : out}</b>`}<span>${esc(x.text)}</span>`) || fresh) { t.tone(x.tone); t.show(null); t.w = t.e.offsetWidth; t.h = t.e.offsetHeight; }
      const px = x.x - t.w / 2, py = x.low ? x.y + 0.1 * rem : x.y - t.h - 0.5 * rem, s = nearest(px, py, t.w, t.h, blocks, env.inside, { air: 3, was: t.was, far: 9 * rem }); if (!s) { t.show(''); continue; }
      t.show(null); t.was.x = s.x - px; t.was.y = s.y - py; t.at(s.x, s.y); blocks.push({ x0: s.x, y0: s.y, x1: s.x + t.w, y1: s.y + t.h });
    }
  }

  function update(m, quiet, pins = []) {
    words(m, quiet, pins); boxes.length = 0;
    const { w, h, rem, kind } = env.layout, p = kind === 'wide' && !quiet && !m.film && !m.school ? m.passing : null, live = p && (m.mode === 'pass' || m.hands === 'rpo'), pre = p && m.mode === 'offPre', row = (live || pre) && !badged(env, m); // (with badges over the men the thumb has them, and needs its corner)
    c.show(!!row);
    if (row) {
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
    // The ball rides in the back's belly: pull it out, or let him have it.
    const M = m.mesh, now = M && M.live && env.device !== 'touch' && !quiet && M.foot > M.top; opt.show(now ? null : '');
    if (now) {
      const H = M.foot - M.top, who = m.passing?.receivers.find((x) => x.id === m.passing.focusId); opt.left(M.side < 0); opt.hot(M.comes);
      opt.html(`<p>${M.keep ? caps(env, 'keep') : who ? manGlyph(env, who) : glyph('charge', env.device, env.keys, env.brand, env.pads)}<b>${M.keep ? 'Keep' : 'Throw'}</b></p><p class="no"><b>Give</b><span>hands off</span></p>`);
      opt.at(M.mid + M.side * H * 0.42, clamp(M.top + H * 0.12, env.inside.y0, env.bugTop - 8 * rem));
    }
    // One prompt, to the right of him, as long as he has not shown that he knows it.
    const s = m.prompt, one = s && (s.id === 'shed' ? 'tackle' : env.device === 'keys' && MOVES.has(s.id) ? 'skill' : s.id), how = m.settings?.hints || 'auto', due = env.device !== 'touch' && !quiet && s && CONTROL[one] && how !== 'off' && (how === 'on' || env.learned.count(one) < ENOUGH); c.cue(due ? null : '');
    if (due) { // on his right, and on his left when the picture ends there. It lights up at the moment itself
      c.cueHot(!!s.hot);
      const H = s.foot - s.y, off = H * 0.34 + 0.4 * rem; if (c.cueT(SAY[s.id] || CONTROL[s.id].label) | c.cueG(caps(env, one))) { const hot = r.cue.classList; hot.add('hot'); wide = r.cue.offsetWidth; high = r.cue.offsetHeight; hot.toggle('hot', !!s.hot); } // (lit up it is a little wider: it may not have to change sides at that moment)
      hint.x0 = s.x + off + wide < env.inside.x1 ? s.x + off : Math.max(env.inside.x0, s.x - off - wide); hint.y0 = clamp(s.y + H * 0.22, env.inside.y0, env.bugTop - 4 * rem); hint.x1 = hint.x0 + wide; hint.y1 = hint.y0 + high; boxes.push(hint); c.cueAt(hint.x0, hint.y0);
    }
  }
  return { el, strip, update, /** The hint beside his man, while there is one: numbers stand elsewhere. */ boxes };
}
