// The men he can throw to. Each carries a round badge as large as a finger over his helmet, and the badge is the button: a tap
// throws to him, held down the ring fills and the ball comes harder, pulled aside an arrow says where in front of him it goes.
// With a controller or a keyboard on a small screen the badge shows the button that does the same (on a big one: markers.js).
//
// A badge never stands on another one, on the passer, on a man who comes for him or on anything the thumbs need. Whoever is out
// of the picture has his at its edge. On the easier levels its colour says how open he is.
import { node, htmlCell, varCell, classCell, moveCell, attrCell, lineCell, clamp } from './dom.js';
import { box, around, nearest } from './places.js';
import { manGlyph } from './markers.js';
import { badged } from './prompts.js';

const POOL = 6;

export function createBadges(env) {
  const el = node('<div class="badges"></div>'), pool = [], boxes = [], blocks = [], beyond = [], aside = box(0, 0, 0, 0);
  for (let i = 0; i < POOL; i++) {
    const e = node('<button class="bd" tabindex="-1" hidden><i class="bd-ln"></i><i class="bd-ar"></i><i class="bd-c"><i class="bd-r"></i><b></b></i></button>'); el.append(e);
    pool.push({ e, id: null, move: moveCell(e), show: attrCell(e, 'hidden'), look: attrCell(e, 'data-look'), man: attrCell(e, 'data-man'), read: attrCell(e, 'data-read'), name: attrCell(e, 'aria-label'), text: htmlCell(e.querySelector('b')), open: attrCell(e, 'data-open'), on: classCell(e, 'on'), dim: classCell(e, 'dim'), off: classCell(e, 'off'), rim: varCell(e, '--lane'), pre: classCell(e, 'pre'), power: varCell(e, '--p'), way: varCell(e, '--a'), led: classCell(e, 'led'), stem: lineCell(e.querySelector('.bd-ln')), was: { x: 0, y: 0 }, dx: 0, dy: 0 });
  }

  function update(m, dt) {
    const p = m.passing, pre = m.mode === 'offPre', live = p && badged(env, m) && (pre || m.mode === 'pass' || m.hands === 'rpo') && !m.playSheet && !m.film && !m.result; boxes.length = blocks.length = 0;
    const list = live ? p.receivers : []; for (const c of pool) if (c.id !== null && !list.some((x) => x.id === c.id)) { c.id = null; c.show(''); } if (!live) return;
    const { w, h, rem } = env.layout, I = env.inside, touch = env.device === 'touch', r = (touch ? 1.6 : 1.35) * rem, low = touch ? h - (h > w ? 14.4 : 11.6) * rem - env.safe.b : I.y1;
    aside.x0 = I.x0; aside.x1 = I.x1; aside.y0 = I.y0; aside.y1 = low;
    blocks.push(...env.places.blocks); const Q = p.qb; if (Q && Q.foot > Q.top) { const half = (Q.foot - Q.top) * 0.26; blocks.push(box(Q.mid - half, Q.top, Q.mid + half, Q.foot)); } for (const b of p.rush || []) blocks.push(b);
    beyond.length = 0; beyond.push(...blocks, ...p.wall || []); // a badge at the edge may stand at any height: over the grass, not on the blockers
    const colour = m.settings?.openness !== false && !pre;
    for (let k = 0; k < 2; k++) for (const x of list) { // whoever is out of the picture first: the edge is his, the others stand beside him
      if ((x.onScreen === false) !== (k === 0)) continue; let c = pool.find((q) => q.id === x.id), fresh = false; if (!c) { c = pool.find((q) => q.id === null); if (!c) break; c.id = x.id; fresh = true; c.was.x = c.was.y = 0; c.show(null); c.look(x.id); c.read(x.order); c.name(`Throw to ${x.last || x.slot}`); }
      const off = c.away = x.onScreen === false, low = c.low = x.under, J = off ? aside : I, room = c.room = r + (off ? 0.85 * rem : 0), lx = c.lx = clamp(low ? low.x : x.x, J.x0 + room, J.x1 - room), ly = c.ly = clamp(low ? low.y + r + 0.2 * rem : x.y - r - 0.3 * rem, J.y0 + r, J.y1 - r);
      const s = nearest(lx - r, ly - r, 2 * r, 2 * r, off ? beyond : blocks, J, off ? { air: 0.35 * rem, up: 1, down: 1.2, side: 9, was: c.was } : { air: 4, up: 1, down: 1.7, side: 1.1, was: c.was }) /* those at the edge stand one above the other: each arrow points out, never at a neighbour */ || { x: lx - r, y: ly - r }, at = around(s.x + r, s.y + r, r); blocks.push(at); beyond.push(at);
      c.was.x = s.x + r - lx; c.was.y = s.y + r - ly; const go = fresh ? 1 : Math.min(1, dt * 14); c.dx += (c.was.x - c.dx) * go; c.dy += (c.was.y - c.dy) * go;   // it glides aside; the man himself it follows at once
    }
    // Two men who cross: on their way past each other the badges push each other aside, so that a finger never lies on both. At the edge there is only up and down.
    const gap = 2 * r + 0.3 * rem, inX = (c, v) => clamp(v, I.x0 + c.room, I.x1 - c.room), inY = (v) => clamp(v, I.y0 + r, I.y1 - r); for (const c of pool) if (c.id !== null) { c.dx = inX(c, c.lx + c.dx) - c.lx; c.dy = inY(c.ly + c.dy) - c.ly; }
    for (let n = 0; n < 6; n++) for (let i = 1; i < POOL; i++) for (let j = 0; j < i; j++) {
      const a = pool[i], b = pool[j]; if (a.id === null || b.id === null) continue; const ex = a.lx + a.dx - b.lx - b.dx, ey = a.ly + a.dy - b.ly - b.dy, D = Math.hypot(ex, ey) || 0.01; if (D >= gap - 0.01) continue;
      const q = (gap - D) / 2 / D, px = n < 3 ? ex * q : 0, py = n < 3 ? ey * q : (Math.sqrt(gap * gap - ex * ex) - Math.abs(ey)) / 2 * (ey < 0 ? -1 : 1);
      a.dx = inX(a, a.lx + a.dx + px) - a.lx; a.dy = inY(a.ly + a.dy + py) - a.ly; b.dx = inX(b, b.lx + b.dx - px) - b.lx; b.dy = inY(b.ly + b.dy - py) - b.ly;
    }
    for (const x of list) {
      const c = pool.find((q) => q.id === x.id); if (!c) continue; const mx = c.lx + c.dx, my = c.ly + c.dy; c.move(mx, my); boxes.push(box(mx - r, my - r, mx + r, my + r));
      const off = c.away, ex = (c.low ? c.low.x : x.x) - mx, ey = (c.low ? c.low.y : x.y) - my, D = Math.hypot(ex, ey) || 1; if (!off && D > r + 0.55 * rem) c.stem(ex / D * r, ey / D * r, ex, ey); else c.stem(0, 0, 0, 0);
      const on = p.charging && p.to === x.id, lead = on && p.pull && Math.hypot(p.pull.x, p.pull.y) > 0.15;
      c.man(x.man || null); c.text(touch ? String(x.num) : manGlyph(env, x)); c.on(on); c.dim(!!p.charging && !on); c.off(off && !lead); c.power(on ? p.charge.toFixed(2) : '0'); c.led(lead);
      if (lead) c.way(`${Math.atan2(p.pull.x, p.pull.y).toFixed(2)}rad`); else if (off) { const a = Math.atan2(ex, -ey), way = mx > w / 2 ? 1 : -1; c.way(`${(way * clamp(a * way < -1.6 ? 1.57 : Math.abs(a), 0.95, 2.2)).toFixed(1)}rad`); }
      c.open((colour && x.colour) || null); c.pre(pre); if (pre) c.rim(x.lane || '#fff'); // before the snap the rim says which of the lines on the grass is his
    }
  }
  return { el, update, /** Where they stand now, for whatever else wants to stand on the field. */ boxes };
}
