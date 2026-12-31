// Who may stand where. Nothing on the screen ever covers anything else, and this is the rule that sees to it:
//
//   TOP      the score, pause beside it, and one row below: what is called, and one line of talk (src/ui/talk.js).
//   BOTTOM   the thumbs, or one card: a question, a result, the kicking meter, a name. Never two of them.
//   FIELD    belongs to the players. What is pinned to it (read numbers, measurements) has to ask here for room: not on the
//            top, not on the bottom, not on another pin, not on a man who matters. A measurement that finds no room is not
//            shown. A read number always is, because it has to be touched: it moves to the nearest free spot and draws a line.
//
// A block is a box { x0, y0, x1, y1 } or a circle { cx, cy, r }, in CSS pixels.

export const box = (x0, y0, x1, y1) => ({ x0, y0, x1, y1 });
export const around = (cx, cy, r) => ({ cx, cy, r });

/** Does the box at x, y (w by h) touch this block, with so much air around it? */
export function hits(x, y, w, h, b, air = 0) {
  if (b.r !== undefined) { const dx = b.cx - Math.max(x, Math.min(b.cx, x + w)), dy = b.cy - Math.max(y, Math.min(b.cy, y + h)), r = b.r + air; return dx * dx + dy * dy < r * r; }
  return x < b.x1 + air && x + w > b.x0 - air && y < b.y1 + air && y + h > b.y0 - air;
}
export const free = (x, y, w, h, blocks, air = 0) => { for (let i = 0; i < blocks.length; i++) if (hits(x, y, w, h, blocks[i], air)) return false; return true; };

const E = 0.01, spots = [];
/**
 * The nearest free spot for a box of w by h that would like to stand at x, y. Every block in the way offers four ways round it
 * (over, under, left, right); each of those is tried again until one is free. up, down and side say how dear a way is, was the
 * shift it had a moment ago, so that it does not jump between two equal ones.  -> { x, y } or null
 */
export function nearest(x, y, w, h, blocks, inside, { air = 0, up = 1, down = 1.4, side = 1.2, was = null, far = Infinity, tries = 60 } = {}) {
  const lx = inside.x0, hx = inside.x1 - w, ly = inside.y0, hy = inside.y1 - h; if (hx < lx || hy < ly) return null;
  const X = Math.min(hx, Math.max(lx, x)), Y = Math.min(hy, Math.max(ly, y)); spots.length = 0;
  const price = (a, b) => (b < y ? (y - b) * up : (b - y) * down) + Math.abs(a - x) * side + (was ? (Math.abs(a - x - was.x) + Math.abs(b - y - was.y)) * 0.35 : 0);
  const offer = (a, b) => { if (a < lx - E || a > hx + E || b < ly - E || b > hy + E) return; for (const s of spots) if (Math.abs(s.x - a) < 0.5 && Math.abs(s.y - b) < 0.5) return; spots.push({ x: a, y: b, k: price(a, b), seen: false }); };
  offer(X, Y); if (was) offer(Math.min(hx, Math.max(lx, x + was.x)), Math.min(hy, Math.max(ly, y + was.y)));
  for (let n = 0; n < tries; n++) {
    let s = null; for (const q of spots) if (!q.seen && (!s || q.k < s.k)) s = q; if (!s || s.k > far) return null; s.seen = true;
    let hit = null; for (const b of blocks) if (hits(s.x, s.y, w, h, b, air)) { hit = b; break; }
    if (!hit) return { x: s.x, y: s.y };
    const r = hit.r, x0 = r === undefined ? hit.x0 : hit.cx - r, x1 = r === undefined ? hit.x1 : hit.cx + r, y0 = r === undefined ? hit.y0 : hit.cy - r, y1 = r === undefined ? hit.y1 : hit.cy + r;
    offer(s.x, y0 - air - h - E); offer(s.x, y1 + air + E); offer(x0 - air - w - E, s.y); offer(x1 + air + E, s.y);
    // A circle leaves room beside its shoulder: at this height, how far aside, and at this place, how far up.
    if (r !== undefined) {
      const R = r + air, cy = Math.max(s.y, Math.min(hit.cy, s.y + h)) - hit.cy, cx = Math.max(s.x, Math.min(hit.cx, s.x + w)) - hit.cx, dx = Math.sqrt(Math.max(0, R * R - cy * cy)), dy = Math.sqrt(Math.max(0, R * R - cx * cx));
      offer(hit.cx - dx - w - E, s.y); offer(hit.cx + dx + E, s.y); offer(s.x, hit.cy - dy - h - E); offer(s.x, hit.cy + dy + E);
    }
  }
  return null;
}

/**
 * Things that stand one above the other in a fixed order, each as near as possible to where it wants to be (want: heights, top to bottom),
 * at least a gap apart, between y0 and y1. When what they want changes a little, where they stand changes a little: nothing ever jumps. -> out
 */
export function stack(want, gap, y0, y1, out = []) {
  const n = want.length, g = n > 1 ? Math.min(gap, (y1 - y0) / (n - 1)) : gap; out.length = 0; const S = [], N = [];
  for (let i = 0; i < n; i++) { let s = want[i] - i * g, k = 1; while (S.length && S[S.length - 1] / N[N.length - 1] > s / k) { s += S.pop(); k += N.pop(); } S.push(s); N.push(k); } // (those who are in each other's way share what they lose)
  for (let i = 0, j = 0; i < S.length; i++) for (let k = 0; k < N[i]; k++, j++) out.push(Math.min(y1 - (n - 1) * g, Math.max(y0, S[i] / N[i])) + j * g);
  return out;
}

/**
 * Where the buttons on the men have stood in the last moments. A finger sets out for a place a quarter of a second before it lands
 * there, and people follow what moves only a little on the way: so the way a button has gone counts as much as the place where it is.
 */
export function createTrail() {
  const N = 40, T = new Float64Array(N).fill(-9), men = Array.from({ length: 8 }, () => ({ id: null, from: 0, last: -1, r: 0, X: new Float32Array(N), Y: new Float32Array(N) })); let n = 0, t = 0;
  return {
    /** The next picture. (On a fast screen not every one is kept: the last half second has to fit in.) */
    step(dt) { t += dt; if (T[n % N] - T[(n + N - 1) % N] >= 0.013) n++; T[n % N] = t; },
    put(id, x, y, r) { let m = null, old = men[0]; for (const q of men) { if (q.id === id) m = q; if (q.last < old.last) old = q; } if (!m || m.last < n - 1) { m ||= old; m.id = id; m.from = n; } m.last = n; m.r = r; m.X[n % N] = x; m.Y[n % N] = y; },
    /** Whom does a finger mean that lands here? He himself stands just under his button (tall pixels): a tap on him counts as much. -> his id, or null: nobody within reach */
    aimed(x, y, reach, tall) {
      let best = null, top = 1e-3, near = null, least = reach;
      for (const m of men) if (m.id !== null && m.last === n) {
        let sum = 0, d1 = Infinity; for (let i = n; i >= m.from && i > n - N; i--) { const k = i % N, late = t - T[k], dy = y - m.Y[k], d = Math.hypot(x - m.X[k], dy > 0 ? Math.max(0, dy - tall) : dy); sum += Math.exp(-0.5 * (d / (0.45 * m.r)) ** 2 - 0.5 * ((late - 0.12) / 0.16) ** 2); if (d < d1) d1 = d; }
        if (d1 < reach && sum > top) { top = sum; best = m.id; } if (d1 < least) { least = d1; near = m.id; }
      }
      return best ?? near;
    },
  };
}

/** Keeps the boxes of the pieces that have a fixed place. A piece is measured once when it appears or says something new, never per frame. */
export function createPlaces(root) {
  const all = new Map(), list = [];
  /** Where an element stands inside the interface, without the slide of the animation that brings it in. */
  const measure = (el) => { let x = 0, y = 0; for (let e = el; e && e !== root; e = e.offsetParent) { x += e.offsetLeft; y += e.offsetTop; } return box(x, y, x + el.offsetWidth, y + el.offsetHeight); };
  const round = (el) => { const b = el.getBoundingClientRect(), o = root.getBoundingClientRect(); return around(b.left + b.width / 2 - o.left, b.top + b.height / 2 - o.top, b.width / 2); };
  const put = (id, key, make) => {
    const p = all.get(id); if (p ? p.key === key : !key) return; if (key) all.set(id, { key, b: make() }); else all.delete(id);
    list.length = 0; for (const q of all.values()) if (q.b.r || q.b.x1 > q.b.x0) list.push(q.b);
  };
  return {
    /** key: '' while it is not on the screen; anything else, and a new one whenever its size or its spot changed. */
    set: (id, key, el) => put(id, key, () => measure(el)),
    /** The same for a round button, and for a box that is known without measuring. */
    round: (id, key, el) => put(id, key, () => round(el)), put, measure,
    get: (id) => all.get(id)?.b || null,
    /** Everything that is taken, the same array until something changes. */
    get blocks() { return list; },
    /** Another size of screen: every box is wrong. */
    forget() { all.clear(); list.length = 0; },
  };
}
