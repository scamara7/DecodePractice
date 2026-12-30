// The name of a hit, at the place of the hit, for a second: one or two words in the biggest type there is and one number.
// model.hits: [{ name, n, value, unit, sx, sy, left, corner, small }] from src/app/impact.js; n counts up when the same hit gets a better
// name; corner: in a replay it stands at the edge; small: something beside the run, said with less noise.
import { node, attrCell, moveCell, textCell, classCell, replay, thousands, clamp } from './dom.js';
import { box, nearest } from './places.js';

const POOL = 2;
export function createHits(env) {
  const el = node('<div class="hits" aria-hidden="true"></div>'), blocks = [];
  const pool = Array.from({ length: POOL }, () => {
    const e = node('<div class="hit-t" hidden><div><b></b><i></i></div></div>'); el.append(e);
    return { e, in: e.firstElementChild, of: null, n: 0, x: 0, y: 0, show: attrCell(e, 'hidden'), move: moveCell(e), name: textCell(e.querySelector('b')), num: textCell(e.querySelector('i')), bye: classCell(e, 'bye'), corner: classCell(e, 'corner'), small: classCell(e, 'small') };
  });
  /** blocked: something else has the screen. */
  function update(m, blocked) {
    const list = blocked ? [] : m.hits || [], I = env.inside, { rem, kind } = env.layout, size = kind === 'tall' ? 3.1 : 3.4;
    for (const c of pool) if (c.of && !list.includes(c.of)) { c.of = null; c.show(''); }
    for (const h of list) {
      const c = pool.find((q) => q.of === h) || pool.find((q) => !q.of); if (!c) continue;   // each keeps its place until it is gone
      if (c.of !== h || c.n !== h.n) {
        const fresh = c.of !== h; c.of = h; c.n = h.n; c.name(h.name); c.num(h.value ? `${thousands(h.value)} ${h.unit}` : ''); c.show(null); c.bye(false); c.small(!!h.small); replay(c.e, 'in');
        c.corner(!!h.corner); if (h.corner) c.move(I.x0, kind === 'tall' ? env.bugBottom + size * 2.6 * rem : (kind === 'wide' ? I.y0 : env.bugBottom) + size * 2.45 * rem);   // under the line of the booth, which stands at the same edge
        else if (fresh) { // it is put down once and stays there: words that swim cannot be read
          const w = c.in.offsetWidth * 1.03 + rem, H = c.in.offsetHeight * 1.05 + 0.4 * rem; blocks.length = 0; for (const b of env.places.blocks) blocks.push(b); for (const b of m.keep || []) blocks.push(b); for (const q of pool) if (q !== c && q.of) blocks.push(box(q.x - w / 2, q.y - H, q.x + w / 2, q.y));
          const p = nearest(h.sx - w / 2, h.sy - H, w, H, blocks, I, { air: 6, up: 1, down: 1.6, side: 1.1 }); c.x = p ? p.x + w / 2 : clamp(h.sx, I.x0 + w / 2, I.x1 - w / 2); c.y = p ? p.y + H : clamp(h.sy, I.y0 + H, I.y1); c.move(c.x, c.y);
        }
      }
      c.bye(h.left < 0.2);
    }
  }
  return { el, update };
}
