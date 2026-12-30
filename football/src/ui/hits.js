// The name of a hit, at the place of the hit, for a second: one or two words in the biggest type there is and one number.
// model.hits: [{ name, n, value, unit, sx, sy, left, or, small }] from src/app/impact.js; n counts up when the same hit gets a better
// name; or: 'nowhere' when it is left out rather than put on top of something; small: something beside the run, said with less noise.
import { node, attrCell, moveCell, textCell, classCell, replay, thousands, clamp } from './dom.js';
import { box, nearest } from './places.js';

const POOL = 2;
export function createHits(env) {
  const el = node('<div class="hits" aria-hidden="true"></div>'), blocks = [];
  const pool = Array.from({ length: POOL }, () => {
    const e = node('<div class="hit-t" hidden><div><b></b><i></i></div></div>'); el.append(e);
    return { e, in: e.firstElementChild, of: null, n: 0, x: 0, y: 0, w: 0, h: 0, show: attrCell(e, 'hidden'), move: moveCell(e), name: textCell(e.querySelector('b')), num: textCell(e.querySelector('i')), bye: classCell(e, 'bye'), small: classCell(e, 'small') };
  });
  /** blocked: something else has the screen. */
  function update(m, blocked) {
    const list = blocked ? [] : m.hits || [], I = env.inside, { rem } = env.layout;
    for (const c of pool) if (c.of && !list.includes(c.of)) { c.of = null; c.show(''); }
    for (const h of list) {
      const c = pool.find((q) => q.of === h) || pool.find((q) => !q.of); if (!c) continue;   // each keeps its place until it is gone
      if (c.of !== h || c.n !== h.n) {
        const fresh = c.of !== h; c.of = h; c.n = h.n; c.name(h.name); c.num(h.value ? `${thousands(h.value)} ${h.unit}` : ''); c.show(null); c.bye(false); replay(c.e, 'in');
        if (fresh) { // it is put down once and stays there: words that swim cannot be read. Where there is no room it is said with less noise
          let p = null, w = 0, H = 0; blocks.length = 0; for (const b of env.places.blocks) blocks.push(b); for (const b of m.keep || []) blocks.push(b); for (const q of pool) if (q !== c && q.of) blocks.push(box(q.x - q.w / 2, q.y - q.h, q.x + q.w / 2, q.y));
          for (const small of h.small ? [true] : [false, true]) { c.small(small); w = c.in.offsetWidth * 1.03 + rem; H = c.in.offsetHeight * 1.05 + 0.4 * rem; p = nearest(h.sx - w / 2, h.sy - H, w, H, blocks, I, { air: 6, up: 1, down: 1.6, side: 1.1 }); if (p) break; }
          if (!p && h.or === 'nowhere') { c.show(''); continue; } c.w = w; c.h = H; c.x = p ? p.x + w / 2 : clamp(h.sx, I.x0 + w / 2, I.x1 - w / 2); c.y = p ? p.y + H : clamp(h.sy, I.y0 + H, I.y1); c.move(c.x, c.y);
        }
      }
      c.bye(h.left < 0.2);
    }
  }
  return { el, update };
}
