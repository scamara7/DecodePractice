// Receiver markers and the throw ruler.
//
// A marker is a pair of calipers around the read number: jaws wide apart, he is open; jaws shut, somebody is
// on him. The one the quarterback is looking at turns yellow and shows the measured gap in yards. Openness is
// a distance on screen, not a colour, so it reads at arm's length and for colour blind players.
// Before the snap there is nothing to measure yet: the marker is one line, the read number and the route.

import { node, refs, textCell, classCell, moveCell, scaleCell, attrCell, slideCell, fixed, clamp } from './dom.js';

const POOL = 7;
const JAW = 13; // px of travel at 1rem = 16px

export function createMarkers(env) {
  const el = node('<div class="markers" aria-live="off"></div>');
  const pool = [];
  for (let i = 0; i < POOL; i++) {
    const e = node(`<div class="mk" hidden><div class="mk-in">
      <button class="mk-hit" tabindex="-1"></button><i class="jaw l"></i><b class="mk-n n"></b><i class="jaw r"></i>
      <span class="mk-sub"></span><i class="mk-ch"><u></u></i><i class="mk-ar"></i></div><i class="mk-ln"></i></div>`);
    el.append(e);
    e.style.zIndex = POOL - i; // an earlier read stands in front, and the line of a later one passes behind it
    const q = (s) => e.querySelector(s);
    pool.push({
      e, move: moveCell(e), num: textCell(q('.mk-n')), sub: textCell(q('.mk-sub')), jl: moveCell(q('.jaw.l')), jr: moveCell(q('.jaw.r')),
      on: classCell(e, 'on'), off: attrCell(e, 'data-off'), show: attrCell(e, 'hidden'), look: attrCell(q('.mk-hit'), 'data-look'),
      name: attrCell(q('.mk-hit'), 'aria-label'), ch: scaleCell(q('.mk-ch u'), 'Y'), charging: classCell(e, 'charging'), pre: classCell(e, 'pre'), gone: classCell(e, 'gone'),
      stem: stemCell(q('.mk-ln')), dy: 0, id: null, px: 0, py: 0, hw: 0,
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

  const slots = [];
  function update(m, dt) {
    const p = m.passing, pre = m.mode === 'offPre';
    const active = p && (pre || m.mode === 'pass' || m.mode === 'air') && !m.playSheet && !m.film;
    const { w, h, rem } = env.layout, tall = env.layout.kind === 'tall', thumbs = env.device === 'touch' && env.layout.kind !== 'wide';
    slots.length = 0;
    if (active) for (const x of p.receivers) if (x.order || x.id === p.focusId) slots.push(x);
    if (slots.length > POOL) slots.length = POOL;
    const jaw = JAW * rem / 16, lefty = !!m.settings?.leftHanded;

    for (let i = 0; i < POOL; i++) {
      const c = pool[i], x = slots[i];
      if (!x) { c.show(''); c.id = null; continue; }
      const on = x.id === p.focusId;
      if (m.mode === 'air' && !on) { c.show(''); c.id = null; continue; }
      if (c.id !== x.id || c.mode !== pre) { c.id = x.id; c.mode = pre; c.fresh = true; c.want = 0; }
      c.show(null); c.look(x.id); c.on(on && !pre); c.pre(pre); c.num(x.order || '·');
      c.name(`Read ${x.order}${x.last ? `, ${x.last}` : ''}${x.route ? `, ${x.route}` : ''}`);

      // Keep him on screen: a receiver out of frame gets a marker on the edge with an arrow.
      const label = pre ? x.route || x.slot : '', hw = pre ? (1.1 + label.length * 0.23) * rem : 1.9 * rem, edge = hw + 0.9 * rem;
      const px = clamp(x.x, edge, w - edge), right = px > w - 14.5 * rem, left = px < 11 * rem;
      let bottom = h - rem;
      // Nor may he sit under a thumb: his marker waits above the buttons, and before the snap only one hand has any.
      if (thumbs && (tall || (lefty ? left : right) || (!pre && (left || right)))) bottom -= (tall ? 13.5 : 11.6) * rem;
      const top = (tall || px - hw < env.bugRight + rem ? env.bugBottom + (pre ? 2.6 * rem : 0) : env.layout.kind === 'short' ? 2.4 * rem : rem) + 3 * rem, py = clamp(x.y, top, Math.max(top, bottom));
      const out = x.onScreen === false || Math.abs(px - x.x) > hw || py - x.y > 2 || (x.y - py > 2 && !thumbs);
      c.off(!out ? null : px > x.x + 2 ? 'l' : px < x.x - 2 ? 'r' : py > x.y ? 'u' : 'd');

      // No two markers may touch. Each looks for the nearest free height, up or down, and prefers the one it had.
      const step = (pre ? 2.75 : on ? 3.4 : 2.7) * rem, was = c.want || 0, Q = p.qb, up_ = 1.9 * rem, below_ = (pre || !on ? 0.2 : 1.4) * rem;
      const him = Q && Q.foot > Q.top && Math.abs(Q.mid - px) < hw + (Q.foot - Q.top) * 0.22; // the quarterback himself stays in sight
      const free = (dy) => { const y = py + dy; if (y < top - 1 || y > bottom + 1 || (him && y + below_ > Q.top + 1 && y - up_ < Q.foot - 1)) return false; for (let k = 0; k < i; k++) { const q = pool[k]; if (q.id !== null && Math.abs(q.px - px) < q.hw + hw + 2 && Math.abs(q.at - y) < Math.max(step, q.step) - 0.5) return false; } return true; };
      let want = 0, cost = Infinity;
      const weigh = (dy) => { const k = (dy > 0 ? 1.5 * dy : -dy) + Math.abs(dy - was) * 0.4; if (k < cost && free(dy)) { cost = k; want = dy; } };
      weigh(0); if (him) { weigh(Q.top - below_ - py); weigh(Q.foot + up_ - py); }
      for (let k = 0; k < i; k++) { const q = pool[k], g = Math.max(step, q.step); if (q.id !== null) { weigh(q.at - py - g); weigh(q.at - py + g); } }
      c.px = px; c.at = py + want; c.want = want; c.hw = hw; c.step = step;
      c.dy += (want - c.dy) * (c.fresh ? 1 : Math.min(1, dt * 14)); c.fresh = false;
      if (Math.abs(want - c.dy) < 0.5) c.dy = want;
      c.move(px, py + c.dy);
      const lift = x.y - (py + c.dy), high = !out && lift > (pre ? 0.7 : 1.7) * rem; c.stem(high ? clamp(x.x - px, -hw, hw) : 0, high ? lift : 0);

      const open = m.settings?.openness === false && !on ? 0.5 : clamp(x.open ?? 0.5, 0, 1);
      const gap = Math.round(open * 14) / 14;
      c.jl(-gap * jaw, 0); c.jr(gap * jaw, 0);
      const charging = on && p.charging;
      c.charging(charging);
      if (charging) c.ch(p.charge);
      c.gone(!pre && !on && p.charging);
      c.sub(pre ? label : !on ? '' : x.sep !== undefined ? `${fixed(Math.max(0, x.sep), 1)} yd` : open > 0.66 ? 'Open' : open > 0.33 ? 'Tight' : 'Covered');
    }

    // The ruler beside the quarterback. It appears with the first ounce of pressure on the button.
    const show = active && p.charging;
    cc.show(show ? null : '');
    if (show) {
      // Under a thumb it stands above the button that is held, where the buttons for the next read were: nobody can reach them now.
      const qb = p.qb || { x: w * 0.5, y: h * 0.62 }; cc.dock(thumbs);
      if (thumbs) cc.move(0, 0); else cc.move(clamp(qb.x + 1.6 * rem, 0, w - 7 * rem), clamp(qb.y - 6 * rem, env.bugBottom + rem, h - 13 * rem));
      cc.fill(p.charge); cc.ptr(-p.charge);
      cc.mph(p.mph ? `${Math.round(p.mph)} mph` : p.charge < 0.33 ? 'Touch' : p.charge < 0.72 ? 'Drive' : 'Bullet');
    }
  }
  return { el, update };
}

/** The line from a lifted marker down to its man. */
function stemCell(el) {
  let lx = 0, ly = 0;
  return (x, y) => { x = Math.round(x); y = Math.round(y); if (x === lx && y === ly) return; lx = x; ly = y; el.style.transform = `translate(${x}px,0) scaleY(${y})`; };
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
