// Receiver markers and the throw ruler.
//
// A marker is a pair of calipers around the read number: jaws wide apart, he is open; jaws shut, somebody is
// on him. The one the quarterback is looking at turns yellow and shows the measured gap in yards. Openness is
// a distance on screen, not a colour, so it reads at arm's length and for colour blind players.

import { node, refs, textCell, classCell, moveCell, scaleCell, attrCell, slideCell, fixed, clamp } from './dom.js';

const POOL = 7;
const JAW = 13; // px of travel at 1rem = 16px

export function createMarkers(env) {
  const el = node('<div class="markers" aria-live="off"></div>');
  const pool = [];
  for (let i = 0; i < POOL; i++) {
    const e = node(`<div class="mk" hidden><div class="mk-in">
      <button class="mk-hit" tabindex="-1"></button><i class="jaw l"></i><b class="mk-n n"></b><i class="jaw r"></i>
      <span class="mk-sub"></span><i class="mk-ch"><u></u></i><i class="mk-ar"></i></div></div>`);
    el.append(e);
    const q = (s) => e.querySelector(s);
    pool.push({
      e, move: moveCell(e), num: textCell(q('.mk-n')), sub: textCell(q('.mk-sub')), jl: moveCell(q('.jaw.l')), jr: moveCell(q('.jaw.r')),
      on: classCell(e, 'on'), off: attrCell(e, 'data-off'), show: attrCell(e, 'hidden'), look: attrCell(q('.mk-hit'), 'data-look'),
      name: attrCell(q('.mk-hit'), 'aria-label'), ch: scaleCell(q('.mk-ch u'), 'Y'), charging: classCell(e, 'charging'), pre: classCell(e, 'pre'), gone: classCell(e, 'gone'),
      dy: 0, id: null,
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
    const jaw = JAW * rem / 16;

    for (let i = 0; i < POOL; i++) {
      const c = pool[i], x = slots[i];
      if (!x) { c.show(''); c.id = null; continue; }
      const on = x.id === p.focusId;
      if (m.mode === 'air' && !on) { c.show(''); c.id = null; continue; }
      if (c.id !== x.id) { c.id = x.id; c.dy = 0; }
      c.show(null); c.look(x.id); c.on(on && !pre); c.pre(pre); c.num(x.order || '·');
      c.name(`Read ${x.order}${x.last ? `, ${x.last}` : ''}${x.route ? `, ${x.route}` : ''}`);

      // Keep him on screen: a receiver out of frame gets a marker on the edge with an arrow.
      const mx = 1.9 * rem;
      let px = clamp(x.x, mx, w - mx), bottom = h - rem;
      // Nor may he sit under a thumb: upright he waits above the controls, on its side he waits beside them.
      if (thumbs && x.y > h - (tall ? 14.5 : 12.4) * rem) { if (tall) bottom -= 13.5 * rem; else px = clamp(px, 11 * rem, w - 14.5 * rem); }
      const top = (tall || px < env.bugRight + 2 * rem ? env.bugBottom + (pre ? 2.6 * rem : 0) : env.layout.kind === 'short' ? 2.4 * rem : rem) + 3 * rem, py = clamp(x.y, top, bottom);
      const out = x.onScreen === false || Math.abs(px - x.x) > 2 || Math.abs(py - x.y) > 2;
      c.off(!out ? null : px > x.x + 2 ? 'l' : px < x.x - 2 ? 'r' : py > x.y ? 'u' : 'd');

      // Two markers may not sit on top of each other: the later read steps up, and eases there. Going over the
      // earlier ones twice is enough to find a gap among five.
      const step = (pre || on ? 3.4 : 2.6) * rem;
      let want = 0;
      for (let k = 0; k < 2 * i; k++) {
        const q = pool[k % i];
        if (q.id !== null && Math.abs(q.px - px) < 2.9 * rem && Math.abs(q.py - (py + want)) < step) want = q.py - py - step;
      }
      c.dy += (want - c.dy) * Math.min(1, dt * 14);
      if (Math.abs(want - c.dy) < 0.5) c.dy = want;
      c.px = px; c.py = py + want;
      c.move(px, py + c.dy);

      const open = m.settings?.openness === false && !on ? 0.5 : clamp(x.open ?? 0.5, 0, 1);
      const gap = Math.round(open * 14) / 14;
      c.jl(-gap * jaw, 0); c.jr(gap * jaw, 0);
      const charging = on && p.charging;
      c.charging(charging);
      if (charging) c.ch(p.charge);
      c.gone(!pre && !on && p.charging);
      c.sub(pre ? x.route || x.slot : !on ? '' : x.sep !== undefined ? `${fixed(Math.max(0, x.sep), 1)} yd` : open > 0.66 ? 'Open' : open > 0.33 ? 'Tight' : 'Covered');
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
