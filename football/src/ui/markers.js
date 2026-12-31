// Receiver markers and the throw ruler.
//
// A marker is a pair of calipers around the read number: jaws wide apart, he is open; jaws shut, somebody is
// on him. The one the quarterback is looking at turns yellow and shows the measured gap in yards. Openness is
// a distance on screen, not a colour, so it reads at arm's length and for colour blind players.
// Before the snap there is nothing to measure yet: the marker is one line, the read number and the route.
// On a big screen the marker is the button that throws to him, in a ring that closes the more open he is, and the man looked
// at has his name over it. What belongs to the quarterback himself, meter and reads, is drawn by src/ui/reads.js there.

import { node, refs, textCell, htmlCell, varCell, classCell, moveCell, scaleCell, attrCell, slideCell, lineCell, fixed, clamp } from './dom.js';
import { box, free, nearest } from './places.js';
import { padGlyph, keyGlyph, badged } from './prompts.js';

/** The button that throws to a man, for whatever is in the player's hands. */
export const manGlyph = (env, x) => { const id = `man${x.man}`; return env.device === 'touch' || !x.man ? `<b class="rd-n">${x.order || ''}</b>` : env.device === 'pad' ? padGlyph(env.pads[id], env.brand) : keyGlyph(env.keys[id]); };

const POOL = 7;
const JAW = 13; // px of travel at 1rem = 16px

export function createMarkers(env) {
  const el = node('<div class="markers" aria-live="off"></div>');
  const pool = [];
  for (let i = 0; i < POOL; i++) {
    const e = node(`<div class="mk" hidden><div class="mk-in">
      <button class="mk-hit" tabindex="-1"></button><span class="mk-who"></span><span class="mk-bt"></span><i class="jaw l"></i><b class="mk-n n"></b><i class="jaw r"></i>
      <span class="mk-sub"></span><i class="mk-ch"><u></u></i><i class="mk-ar"></i></div><i class="mk-ln"></i></div>`);
    el.append(e);
    const q = (s) => e.querySelector(s);
    pool.push({
      e, move: moveCell(e), num: textCell(q('.mk-n')), sub: textCell(q('.mk-sub')), jl: moveCell(q('.jaw.l')), jr: moveCell(q('.jaw.r')),
      on: classCell(e, 'on'), off: attrCell(e, 'data-off'), tone: attrCell(e, 'data-open'), show: attrCell(e, 'hidden'), look: attrCell(q('.mk-hit'), 'data-look'),
      name: attrCell(q('.mk-hit'), 'aria-label'), man: attrCell(q('.mk-hit'), 'data-man'), read: attrCell(q('.mk-hit'), 'data-read'), bt: htmlCell(q('.mk-bt')), ring: varCell(q('.mk-bt'), '--o'), who: htmlCell(q('.mk-who')), rank: (z) => { if (e.style.zIndex !== z) e.style.zIndex = z; }, ch: scaleCell(q('.mk-ch u'), 'Y'), lane: varCell(e, '--lane'), charging: classCell(e, 'charging'), pre: classCell(e, 'pre'), gone: classCell(e, 'gone'),
      stem: lineCell(q('.mk-ln')), dx: 0, dy: 0, was: { x: 0, y: 0 }, id: null,
    });
  }

  const charge = node(`<div class="charge" hidden><div class="charge-in">
    <div class="charge-f"><u data-ref="fill"></u></div>
    <div class="charge-t">${rulerVertical()}</div>
    <div class="charge-l"><span style="bottom:12%">Touch</span><span style="bottom:46%">Drive</span><span style="bottom:82%">Bullet</span></div>
    <div class="charge-p" data-ref="ptr"><b class="n" data-ref="mph"></b></div></div></div>`);
  el.append(charge);
  const cr = refs(charge);
  const cc = { show: attrCell(charge, 'hidden'), dock: classCell(charge, 'dock'), move: moveCell(charge), fill: scaleCell(cr.fill, 'Y'), ptr: slideCell(cr.ptr, 'Y', 1), mph: textCell(cr.mph) };

  const slots = [], blocks = [], boxes = [], aside = box(0, 0, 0, 0);
  function update(m, dt) {
    const p = m.passing, pre = m.mode === 'offPre', active = p && !badged(env, m) && (pre || m.mode === 'pass' || m.mode === 'air' || m.hands === 'rpo') && !m.playSheet && !m.film && !m.result;
    const { w, h, rem } = env.layout, big = env.layout.kind === 'wide', thumbs = env.device === 'touch' && env.layout.kind !== 'wide', jaw = JAW * rem / 16, I = env.inside;
    // The ruler beside the quarterback. It appears with the first ounce of pressure on the button. Under a thumb it stands
    // above the button that is held, where the buttons for the next read were: nobody can reach them now.
    const show = active && p.charging && !big; cc.show(show ? null : '');
    if (show) {
      const qb = p.qb || { x: w * 0.5, y: h * 0.62 }; cc.dock(thumbs);
      if (thumbs) cc.move(0, 0); else cc.move(clamp(qb.x + 1.6 * rem, 0, w - 7 * rem), clamp(qb.y - 6 * rem, env.bugBottom + rem, h - 13 * rem));
      cc.fill(p.charge); cc.ptr(-p.charge); cc.mph(p.mph ? `${Math.round(p.mph)} mph` : p.charge < 0.33 ? 'Touch' : p.charge < 0.72 ? 'Drive' : 'Bullet');
    }
    env.places.put('charge', show && thumbs ? (m.settings?.leftHanded ? 'L' : 'R') : '', () => { const b = env.places.measure(charge.firstElementChild), r = 5 * rem; return m.settings?.leftHanded ? box(b.x0, b.y0, b.x1 + r, b.y1 + 0.9 * rem) : box(b.x0 - r, b.y0, b.x1, b.y1 + 0.9 * rem); }); // with the words beside it

    slots.length = boxes.length = 0;
    // Who is out of the picture gets his marker at its edge, above the thumbs: not somewhere between the buttons.
    aside.x0 = I.x0; aside.x1 = I.x1; aside.y0 = I.y0; aside.y1 = thumbs ? h - (h > w ? 13.6 : 11.4) * rem - (env.safe?.b || 0) : I.y1;
    if (active) for (const x of p.receivers) if ((x.order || x.id === p.focusId) && (m.mode !== 'air' || x.id === p.focusId)) slots.push(x);
    if (slots.length > POOL) slots.length = POOL;
    slots.sort((a, b) => (b.id === p.focusId) - (a.id === p.focusId) || a.order - b.order); // the man he looks at chooses his place first
    blocks.length = 0;
    if (active) { for (const b of env.places.blocks) blocks.push(b); const Q = p.qb; if (Q && Q.foot > Q.top) { const half = (Q.foot - Q.top) * 0.24; blocks.push(box(Q.mid - half, Q.top, Q.mid + half, Q.foot)); } } // the quarterback himself stays in sight

    // Each man keeps the marker he had, so that nothing blinks when another one is looked at.
    for (const c of pool) if (c.id !== null && !slots.some((x) => x.id === c.id)) { c.show(''); c.id = null; }
    for (const x of slots) {
      const on = x.id === (p.charging && big ? p.to : p.focusId); let c = pool.find((q) => q.id === x.id); if (!c) { c = pool.find((q) => q.id === null); if (!c) continue; c.id = x.id; c.fresh = true; } if (c.mode !== pre) { c.mode = pre; c.fresh = true; }
      c.show(null); c.look(x.id); c.on(on && !pre); c.pre(pre); c.num(x.order || '·'); c.rank(String(POOL - (x.order || 0)));
      c.name(`Read ${x.order}${x.last ? `, ${x.last}` : ''}${x.route ? `, ${x.route}` : ''}`);

      // Where it would like to stand: over his helmet. A man out of the picture gets it at the edge, with an arrow.
      const label = pre ? x.route || x.slot : '', hw = (big ? pre ? 1.75 + label.length * 0.25 : on ? 1.3 + (x.last || '').length * 0.27 : 1.35 : pre ? 1.1 + label.length * 0.23 : 1.9) * rem, up = (big ? pre ? 2 : on ? 3.9 : 2.7 : pre ? 1.85 : on ? 2.4 : 1.95) * rem, down = (on && !pre && !big ? 1.25 : 0) * rem, off = x.onScreen === false, side = off ? 0.9 * rem : 0, J = off ? aside : I;
      if (c.fresh) c.was.x = c.was.y = 0;
      const lx = clamp(x.x, I.x0 + hw + side, I.x1 - hw - side), s = nearest(lx - hw, x.y - up, 2 * hw, up + down, blocks, J, { air: 3, down: 1.5, was: c.was }) || { x: lx - hw, y: x.y - up };
      const px = s.x + hw, py = s.y + up; c.was.x = px - lx; c.was.y = py - x.y;
      const out = off || Math.abs(lx - x.x) > hw; c.off(!out ? null : x.x > px + 2 ? 'r' : x.x < px - 2 ? 'l' : py > x.y ? 'u' : 'd');
      // The shift glides, the man under it does not: it always follows him at once.
      const k = c.fresh ? 1 : Math.min(1, dt * 14); c.fresh = false; c.dx += (c.was.x - c.dx) * k; c.dy += (c.was.y - c.dy) * k; if (Math.abs(c.was.x - c.dx) < 0.5) c.dx = c.was.x; if (Math.abs(c.was.y - c.dy) < 0.5) c.dy = c.was.y;
      // On the way there it may not cross anything either: rather a jump than one on top of another.
      if (!free(lx + c.dx - hw, x.y + c.dy - up, 2 * hw, up + down, blocks, 1)) { c.dx = c.was.x; c.dy = c.was.y; }
      const mx = clamp(lx + c.dx, I.x0 + hw, I.x1 - hw), my = clamp(x.y + c.dy, I.y0 + up, I.y1 - down); c.move(mx, my); boxes.push(box(mx - hw, my - up, mx + hw, my + down)); env.trail.put(x.id, mx, my - (big ? 1.2 : 0.7) * rem, 1.7 * rem);
      blocks.push(box(mx - hw, my - up - (pre ? 1.05 : on ? 0.2 : 0.7) * rem, mx + hw, my + down + (pre ? 0.95 : 0.2) * rem)); // and round it the room a thumb needs
      // And a line down to him when it could not stay.
      const ex = x.x - mx, ey = x.y - my, sx = clamp(ex, -hw, hw), sy = clamp(ey, -up, down); if (!out && Math.hypot(ex - sx, ey - sy) > 0.6 * rem) c.stem(sx, sy, ex, ey); else c.stem(0, 0, 0, 0);

      c.man(x.man || null); c.read(x.order); if (big) c.bt(manGlyph(env, x)); if (pre) c.lane(x.lane || 'transparent'); // (his line on the grass has the same colour)
      const open = m.settings?.openness === false && !on ? 0.5 : clamp(x.open ?? 0.5, 0, 1), gap = Math.round(open * 14) / 14, charging = on && p.charging;
      c.tone((big && !pre && m.settings?.openness !== false && x.colour) || null); // (green, yellow, red as on the badges)
      if (big) { c.ring(charging ? p.charge.toFixed(2) : pre ? '0' : gap.toFixed(2)); c.who(pre ? `<b>${label}</b>` : on ? `<b>${x.last || ''}</b>${x.sep !== undefined ? `<em>${fixed(Math.max(0, x.sep), 1)}</em>` : ''}` : ''); }
      c.jl(-gap * jaw, 0); c.jr(gap * jaw, 0); c.charging(charging); if (charging) c.ch(p.charge); c.gone(!pre && !on && p.charging);
      c.sub(pre ? label : !on ? '' : x.sep !== undefined ? `${fixed(Math.max(0, x.sep), 1)} yd` : open > 0.66 ? 'Open' : open > 0.33 ? 'Tight' : 'Covered');
    }
  }
  return { el, update, /** Where they stand now, for whatever else wants to stand on the field. */ boxes };
}
function rulerVertical() {
  // Same ruler, stood on its end.
  let thin = '', bold = '';
  for (let i = 0; i <= 30; i++) {
    const y = 1000 - i * 1000 / 30, major = i % 10 === 0;
    const seg = `M0 ${y.toFixed(1)}H${major ? 24 : i % 5 === 0 ? 17 : 10}`;
    if (major) bold += seg; else thin += seg;
  }
  return `<svg class="ticks" viewBox="0 0 24 1000" preserveAspectRatio="none" aria-hidden="true"><path class="t1" d="${thin}"/><path class="t2" d="${bold}"/></svg>`;
}
