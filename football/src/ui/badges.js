// The men he can throw to. Each carries a round badge as large as a finger over his helmet, and the badge is the button: a tap
// throws to him, held down the ring fills and the ball comes harder, pulled aside an arrow says where in front of him it goes.
// With a controller or a keyboard on a small screen the badge shows the button that does the same (on a big one: markers.js).
//
// A badge never stands on another one, on the passer, on a man who comes for him or on anything the thumbs need. Whoever is out
// of the picture has his at its edge, one above the other, and there they keep their order until the ball is gone. None of them
// jumps: they slide, never faster than an eye and a finger can follow. On the easier levels the colour says how open he is.
import { node, htmlCell, varCell, classCell, moveCell, attrCell, lineCell, clamp } from './dom.js';
import { box, around, nearest, stack } from './places.js';
import { manGlyph } from './markers.js';
import { badged } from './prompts.js';

const POOL = 6, SLIDE = 36, CREEP = 14, SLACK = 1.8;       // rem a second: ten pixels a picture on a phone, and at the edge, where it does not have to keep up with a man, only four. SLACK (rem): so far he may go up or down out there before his badge comes after him

export function createBadges(env) {
  const el = node('<div class="badges"></div>'), pool = [], boxes = [], blocks = [], edge = [], want = [], spot = [];
  for (let i = 0; i < POOL; i++) {
    const e = node('<button class="bd" tabindex="-1" hidden><i class="bd-ln"></i><i class="bd-ar"></i><i class="bd-c"><i class="bd-r"></i><b></b></i></button>'); el.append(e);
    pool.push({ e, id: null, move: moveCell(e), show: attrCell(e, 'hidden'), look: attrCell(e, 'data-look'), man: attrCell(e, 'data-man'), read: attrCell(e, 'data-read'), name: attrCell(e, 'aria-label'), text: htmlCell(e.querySelector('b')), open: attrCell(e, 'data-open'), on: classCell(e, 'on'), dim: classCell(e, 'dim'), off: classCell(e, 'off'), rim: varCell(e, '--lane'), pre: classCell(e, 'pre'), power: varCell(e, '--p'), way: varCell(e, '--a'), led: classCell(e, 'led'), stem: lineCell(e.querySelector('.bd-ln')), was: { x: 0, y: 0 }, dx: 0, dy: 0, px: 0, py: 0, side: 0, away: false, row: false, hold: 0 });
  }

  /**
   * The strip along one side. Whoever is out of the picture there has his badge in it, about as high as he would be seen, and whoever is
   * only just inside is one of the row as well: none stands on another or on the buttons there, and none ever gets past another.
   */
  function column(side, I, low, r, rem, step, creep, go) {
    const x = side < 0 ? I.x0 + r + 0.85 * rem : I.x1 - r - 0.85 * rem; edge.length = want.length = 0; for (const c of pool) if (c.id !== null && (c.away ? c.side === side : (c.lx - x) * side > -2 * r - 0.3 * rem)) { c.row = true; edge.push(c); } if (!edge.length) return;
    let y0 = I.y0 + r, y1 = low - r; for (const b of env.places.blocks) { const u = b.r === undefined ? b.x0 : b.cx - b.r, v = b.r === undefined ? b.x1 : b.cx + b.r, t = b.r === undefined ? b.y0 : b.cy - b.r, f = b.r === undefined ? b.y1 : b.cy + b.r; if (u > x + r || v < x - r) continue; if (t + f < env.layout.h) y0 = Math.max(y0, f + r + 0.35 * rem); else y1 = Math.min(y1, t - r - 0.35 * rem); } y1 = Math.max(y0, y1);
    for (const c of edge) if (c.away) { c.lx = x; c.dx = c.px - x; c.hold = clamp(c.hold, c.ly - SLACK * rem, c.ly + SLACK * rem); } else c.py = c.ly + c.dy; // (a man in the picture takes his badge along at once)
    edge.sort((a, b) => a.py - b.py); for (const c of edge) want.push(c.away ? c.hold : c.ly); stack(want, 2 * r + 0.35 * rem, y0, y1, spot);
    edge.forEach((c, i) => { const most = c.away ? creep : step; c.dx += clamp(-c.dx * go, -most, most); want[i] = c.py + clamp((spot[i] - c.py) * go, -most, most); }); stack(want, 2 * r + 0.15 * rem, y0, y1, spot);
    edge.forEach((c, i) => { c.py += clamp(spot[i] - c.py, -step, step); c.dy = c.py - c.ly; c.was.x = c.dx; c.was.y = c.dy; });
  }

  function update(m, dt) {
    const p = m.passing, pre = m.mode === 'offPre', live = p && badged(env, m) && (pre || m.mode === 'pass' || m.hands === 'rpo') && !m.playSheet && !m.film && !m.result; boxes.length = blocks.length = 0;
    const list = live ? p.receivers : []; for (const c of pool) if (c.id !== null && !list.some((x) => x.id === c.id)) { c.id = null; c.show(''); } if (!live) return;
    const { w, h, rem } = env.layout, I = env.inside, touch = env.device === 'touch', r = (touch ? 1.6 : 1.35) * rem, low = touch ? h - (h > w ? 14.4 : 11.6) * rem - env.safe.b : I.y1, step = pre ? 1e4 : SLIDE * rem * dt, creep = pre ? 1e4 : CREEP * rem * dt, go = pre ? 1 : Math.min(1, dt * 14);
    blocks.push(...env.places.blocks); const Q = p.qb; if (Q && Q.foot > Q.top) { const half = (Q.foot - Q.top) * 0.26; blocks.push(box(Q.mid - half, Q.top, Q.mid + half, Q.foot)); } for (const b of p.rush || []) blocks.push(b);
    const colour = m.settings?.openness !== false && !pre;
    for (const x of list) { // where each of them would like to stand
      let c = pool.find((q) => q.id === x.id), fresh = false; if (!c) { c = pool.find((q) => q.id === null); if (!c) break; c.id = x.id; fresh = true; c.was.x = c.was.y = c.side = 0; c.away = false; c.show(null); c.look(x.id); c.read(x.order); c.name(`Throw to ${x.last || x.slot}`); }
      const low = c.low = x.under, was = c.away, off = x.onScreen === false || was && (x.x < 1.2 * rem || x.x > w - 1.2 * rem); if (off && !(c.side && was && x.x > 0 && x.x < w)) c.side = x.x < w / 2 ? -1 : 1; c.away = off; // (under the picture he keeps the side he left it on)
      c.lx = clamp(low ? low.x : x.x, I.x0 + r, I.x1 - r); c.ly = clamp(low ? low.y + r + 0.2 * rem : x.y - r - 0.3 * rem, I.y0 + r, I.y1 - r); if (fresh) { c.px = off ? (c.side < 0 ? 0 : w) : c.lx; c.py = c.ly; c.dx = c.dy = 0; } else if (was !== off) { c.dx = c.px - c.lx; c.dy = c.py - c.ly; } if (fresh || !was) c.hold = clamp(c.py, I.y0 + r, I.y1 - r); c.fresh = fresh; c.row = false;
    }
    column(-1, I, low, r, rem, step, creep, go); column(1, I, low, r, rem, step, creep, go); for (const c of pool) if (c.id !== null && c.row) blocks.push(around(c.lx + c.dx, c.ly + c.dy, r));
    for (const x of list) { // the strips are theirs, the others stand beside them
      const c = pool.find((q) => q.id === x.id); if (!c || c.row) continue; const { lx, ly } = c, s = nearest(lx - r, ly - r, 2 * r, 2 * r, blocks, I, { air: 4, up: 1, down: 1.7, side: 1.1, was: c.was }) || { x: lx - r, y: ly - r }; blocks.push(around(s.x + r, s.y + r, r));
      c.was.x = s.x + r - lx; c.was.y = s.y + r - ly; if (c.fresh) { c.dx = c.was.x; c.dy = c.was.y; } else { c.dx += clamp((c.was.x - c.dx) * go, -step, step); c.dy += clamp((c.was.y - c.dy) * go, -step, step); }
    }
    // Two men who cross: on their way past each other the badges push each other aside, so that a finger never lies on both. One in the strip gives no way.
    const gap = 2 * r + 0.3 * rem, inX = (v) => clamp(v, I.x0 + r, I.x1 - r), inY = (v) => clamp(v, I.y0 + r, I.y1 - r); for (const c of pool) if (c.id !== null && !c.row) { c.dx = inX(c.lx + c.dx) - c.lx; c.dy = inY(c.ly + c.dy) - c.ly; }
    for (let n = 0; n < 6; n++) for (let i = 1; i < POOL; i++) for (let j = 0; j < i; j++) {
      const a = pool[i], b = pool[j]; if (a.id === null || b.id === null || a.row && b.row) continue; const ex = a.lx + a.dx - b.lx - b.dx, ey = a.ly + a.dy - b.ly - b.dy, D = Math.hypot(ex, ey) || 0.01; if (D >= gap - 0.01) continue;
      const q = (gap - D) / (a.row || b.row ? 1 : 2) / D, px = n < 3 ? ex * q : 0, py = n < 3 ? ey * q : (Math.sqrt(gap * gap - ex * ex) - Math.abs(ey)) / (a.row || b.row ? 1 : 2) * (ey < 0 ? -1 : 1);
      if (!a.row) { a.dx = inX(a.lx + a.dx + px) - a.lx; a.dy = inY(a.ly + a.dy + py) - a.ly; } if (!b.row) { b.dx = inX(b.lx + b.dx - px) - b.lx; b.dy = inY(b.ly + b.dy - py) - b.ly; }
    }
    for (const c of pool) if (c.id !== null) { c.px = c.lx + c.dx; c.py = c.ly + c.dy; env.trail.put(c.id, c.px, c.py, r); }
    for (const x of list) {
      const c = pool.find((q) => q.id === x.id); if (!c) continue; const mx = c.px, my = c.py; c.move(mx, my); boxes.push(box(mx - r, my - r, mx + r, my + r));
      const off = c.away, ex = (c.low ? c.low.x : x.x) - mx, ey = (c.low ? c.low.y : x.y) - my, D = Math.hypot(ex, ey) || 1; if (!off && D > r + 0.55 * rem) c.stem(ex / D * r, ey / D * r, ex, ey); else c.stem(0, 0, 0, 0);
      const on = p.charging && p.to === x.id, lead = on && p.pull && Math.hypot(p.pull.x, p.pull.y) > 0.15;
      c.man(x.man || null); c.text(touch ? String(x.num) : manGlyph(env, x)); c.on(on); c.dim(!!p.charging && !on); c.off(off && !lead); c.power(on ? p.charge.toFixed(2) : '0'); c.led(lead);
      if (lead) c.way(`${Math.atan2(p.pull.x, p.pull.y).toFixed(2)}rad`); else if (off) { const a = Math.atan2(ex, -ey), way = mx > w / 2 ? 1 : -1; c.way(`${(way * clamp(a * way < -1.6 ? 1.57 : Math.abs(a), 0.95, 2.2)).toFixed(1)}rad`); }
      c.open((colour && x.colour) || null); c.pre(pre); if (pre) c.rim(x.lane || '#fff'); // before the snap the rim says which of the lines on the grass is his
    }
  }
  return { el, update, /** Where they stand now, for whatever else wants to stand on the field. */ boxes };
}
