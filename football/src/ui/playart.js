// Play art drawn from the play data, the way a coach draws it: black ink on white paper, first read in the
// team's colour. Returns an SVG string; colours are CSS variables (--ink --paper --team) so a card can turn
// itself inside out when it is selected. The field names are documented in src/ui/sample-plays.js.

import { esc } from './dom.js';

// How much field a card shows. Runs happen at the line, so they get a closer look than passes.
const VIEW = {
  pass: { u: 22, d: 24, back: 9, los: 0.72 },
  run: { u: 17.5, d: 11.5, back: 8.4, los: 0.6 },
  call: { u: 22, d: 24, back: 7.5, los: 0.8 },
};

/** Yards to pixels. Both axes are gently compressed away from the ball, so the line of scrimmage has room
 *  for eleven symbols and a twenty yard route still fits on the card. */
export function artMap(w, h, { view = VIEW.pass, pad = 8, flip = false } = {}) {
  const cx = w / 2, half = w / 2 - pad, yl = h * view.los, up = yl - 8, down = h - yl - 5;
  const bend = (t, k) => { const a = Math.min(1, Math.abs(t)); return Math.sign(t) * (1 + k) * a / (1 + k * a); };
  return (u, d) => [
    cx + half * bend((flip ? -u : u) / view.u, 0.85),
    d >= 0 ? yl - up * bend(d / view.d, 0.5) : yl + down * Math.min(1, -d / view.back),
  ];
}

const f1 = (v) => (Math.round(v * 10) / 10).toString();
const pt = (p) => `${f1(p[0])} ${f1(p[1])}`;

function pathD(pts, bend) {
  if (!bend || pts.length < 3) return 'M' + pts.map(pt).join('L');
  // Quadratic through the midpoints: one smooth stroke for swings, wheels and pulls.
  let d = `M${pt(pts[0])}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const end = i === pts.length - 2 ? pts[i + 1] : [(pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2];
    d += `Q${pt(pts[i])} ${pt(end)}`;
  }
  return d;
}

/** Direction of the last stretch, ignoring segments too short to have one. */
function heading(pts) {
  const b = pts[pts.length - 1];
  for (let i = pts.length - 2; i >= 0; i--) {
    const dx = b[0] - pts[i][0], dy = b[1] - pts[i][1], l = Math.hypot(dx, dy);
    if (l > 1.5) return [dx / l, dy / l];
  }
  return [0, -1];
}

function arrow(p, dir, s, cls) {
  const [x, y] = p, [dx, dy] = dir;
  const bx = x - dx * s * 0.35, by = y - dy * s * 0.35;
  return `<path class="${cls}" d="M${f1(x + dx * s * 0.75)} ${f1(y + dy * s * 0.75)}L${f1(bx - dy * s * 0.6)} ${f1(by + dx * s * 0.6)}L${f1(bx + dy * s * 0.6)} ${f1(by - dx * s * 0.6)}Z"/>`;
}
function bar(p, dir, s, cls) {
  return `<path class="${cls}" d="M${f1(p[0] - dir[1] * s)} ${f1(p[1] + dir[0] * s)}L${f1(p[0] + dir[1] * s)} ${f1(p[1] - dir[0] * s)}"/>`;
}

/**
 * @param {object|null} play  offense, or null
 * @param {object|null} call  defense, or null. Give both for the practice board.
 * @param {{w?:number,h?:number,flip?:boolean,callFlip?:boolean,big?:boolean,title?:string}} o big adds
 *        slot letters, read numbers, zone names and yard numbers
 */
export function playArt(play, call = null, { w = 170, h = 112, flip = false, callFlip = false, big = false, title = '' } = {}) {
  const view = !play ? VIEW.call : play.type === 'run' && !call ? VIEW.run : VIEW.pass;
  const map = artMap(w, h, { view, flip, pad: big ? 24 : 8 });
  const cmap = artMap(w, h, { view, flip: callFlip, pad: big ? 24 : 8 });
  const k = big ? Math.min(w / 340, h / 250) : w / 170;
  const r = 4.3 * k * (big ? 1.75 : 1);
  let grid = '', zones = '', under = '', lines = '', marks = '', tags = '';
  const reads = [];

  for (let d = 5; d < view.d - 2; d += 5) {
    const y = f1(map(0, d)[1]);
    grid += `<path class="yl" d="M0 ${y}H${w}"/>`;
    if (big) grid += `<text class="yn" x="${f1(4 * k)}" y="${f1(+y - 4 * k)}">${d}</text>`;
  }
  grid += `<path class="los" d="M0 ${f1(map(0, 0)[1])}H${w}"/>`;

  if (call) {
    const ghosts = play ? play.players : call.versus || GHOST;
    if (!play) for (const [s, p] of Object.entries(ghosts)) marks += symbol(s, cmap(p.u, p.d), r * 0.86, 'g', false);
    for (const [slot, p] of Object.entries(call.players)) {
      const at = cmap(p.u, p.d);
      if (p.zone) {
        const a = cmap(p.zone.u0, p.zone.d1), b = cmap(p.zone.u1, p.zone.d0);
        const x = Math.min(a[0], b[0]), W = Math.abs(b[0] - a[0]), y = a[1], H = b[1] - a[1];
        zones += `<rect class="z z-${p.zone.kind || 'under'}" x="${f1(x)}" y="${f1(y)}" width="${f1(W)}" height="${f1(H)}"/>`;
        const c = [x + W / 2, y + H / 2];
        under += `<path class="drop" d="M${pt(at)}L${pt(c)}"/>`;
        if (big && p.zone.label) tags += `<text class="zn" x="${f1(x + 5 * k)}" y="${f1(y + 15 * k)}">${esc(p.zone.label)}</text>`;
      } else if (p.job === 'man' && p.man && ghosts[p.man]) {
        const q = ghosts[p.man], t = (play ? map : cmap)(q.u, q.d);
        under += `<path class="mn" d="M${pt(at)}L${pt(t)}"/>`;
      } else if (p.path?.length) {
        const pts = [at, ...p.path.map(([u, d]) => cmap(u, d))];
        lines += `<path class="rush" d="${pathD(pts, true)}"/>` + arrow(pts[pts.length - 1], heading(pts), 7.2 * k, 'rush-h');
      }
      marks += defender(slot, at, r, p.job, big);
    }
  }

  if (play) {
    // The first read is drawn last so nothing crosses over it.
    const order = Object.entries(play.players).sort((a, b) => rank(a[1]) - rank(b[1]));
    for (const [slot, p] of order) {
      const at = map(p.u, p.d), main = p.read === 1 || p.job === 'run';
      if (p.motion) under += `<path class="mot" d="${pathD(p.motion.map(([u, d]) => map(u, d)))}"/>`;
      if (p.path?.length) {
        const pts = [at, ...p.path.map(([u, d]) => map(u, d))], end = pts[pts.length - 1], dir = heading(pts);
        const kind = p.end || (p.job === 'block' || p.job === 'lead' ? 'block' : 'arrow');
        const cls = main ? 'rt main' : p.job === 'block' || p.job === 'lead' ? 'rt blk' : p.job === 'qb' || p.job === 'fake' ? 'rt soft' : 'rt';
        lines += `<path class="${cls}" d="${pathD(pts, p.bend)}"/>`;
        if (kind === 'arrow') lines += arrow(end, dir, (main ? 9.4 : 7.4) * k, main ? 'hd main' : cls === 'rt soft' ? 'hd soft' : 'hd');
        else if (kind === 'block') lines += bar(end, dir, 3.6 * k * (big ? 1.4 : 1), cls);
        else if (kind === 'sit') lines += `<circle class="${main ? 'hd main' : 'hd'}" cx="${f1(end[0])}" cy="${f1(end[1])}" r="${f1((main ? 4 : 3.2) * k * (big ? 1.25 : 1))}"/>`;
        if (p.option) {
          const alt = [at, ...p.option.map(([u, d]) => map(u, d))];
          lines += `<path class="rt alt" d="${pathD(alt)}"/>` + arrow(alt[alt.length - 1], heading(alt), 6 * k, 'hd alt');
        }
        if (big && p.read) reads.push({ n: p.read, main, x: end[0] + dir[0] * 15 * k, y: end[1] + dir[1] * 15 * k });
      }
      marks += symbol(slot, at, r, main ? 'm' : 'o', big);
    }
  }
  tags += readTags(reads, w, k);
  const label = title || [play?.name, call?.name].filter(Boolean).join(' against ');
  return `<svg class="art${big ? ' big' : ''}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(label)}" style="--k:${f1(k * 100) / 100}">` +
    grid + zones + under + lines + marks + tags + '</svg>';
}

/** Read numbers at the route ends. When two land on the same spot the later read steps out of the way. */
function readTags(reads, w, k) {
  const placed = [];
  let out = '';
  for (const t of reads.sort((a, b) => a.n - b.n)) {
    let x = Math.max(34 * k, Math.min(w - 12 * k, t.x)), y = Math.max(12 * k, t.y);
    for (const q of placed) if (Math.abs(q.x - x) < 20 * k && Math.abs(q.y - y) < 21 * k) y = q.y + (t.y < q.y ? -21 * k : 21 * k);
    placed.push({ x, y });
    out += `<g class="rd${t.main ? ' main' : ''}"><rect x="${f1(x - 9 * k)}" y="${f1(y - 9.5 * k)}" width="${f1(18 * k)}" height="${f1(19 * k)}"/><text x="${f1(x)}" y="${f1(y + 5.4 * k)}">${t.n}</text></g>`;
  }
  return out;
}

const rank = (p) => (p.job === 'run' ? 9 : p.read ? 8 - p.read : p.job === 'route' ? 2 : 1);

const SHORT = { TE2: 'U', FB: 'F' };
function symbol(slot, [x, y], r, cls, big) {
  const box = slot === 'C';
  let s = box ? `<rect class="${cls}" x="${f1(x - r * 0.92)}" y="${f1(y - r * 0.92)}" width="${f1(r * 1.84)}" height="${f1(r * 1.84)}"/>`
    : `<circle class="${cls}" cx="${f1(x)}" cy="${f1(y)}" r="${f1(r)}"/>`;
  if (big && !LINEMEN.has(slot) && cls !== 'g') s += `<text class="sl${cls === 'm' ? ' main' : ''}" x="${f1(x)}" y="${f1(y + r * 0.56)}" font-size="${f1(r * 1.55)}">${SHORT[slot] || (slot === 'QB' || slot === 'RB' ? slot[0] : slot)}</text>`;
  return s;
}
const LINEMEN = new Set(['LT', 'LG', 'C', 'RG', 'RT']);

const LETTER = { DE1: 'E', DE2: 'E', DT1: 'T', DT2: 'N', WLB: 'W', MLB: 'M', SLB: 'S', CB1: 'C', CB2: 'C', NB: 'N', SS: 'SS', FS: 'FS', DB: 'D' };
function defender(slot, [x, y], r, job, big) {
  if (big) {
    const t = LETTER[slot] || slot[0], fs = r * (t.length > 1 ? 1.25 : 1.55);
    return `<circle class="df ${job}" cx="${f1(x)}" cy="${f1(y)}" r="${f1(r)}"/><text class="sl dfn" x="${f1(x)}" y="${f1(y + fs * 0.36)}" font-size="${f1(fs)}">${t}</text>`;
  }
  const s = r * 1.12;
  return `<path class="df ${job}" d="M${f1(x - s)} ${f1(y - s * 0.78)}H${f1(x + s)}L${f1(x)} ${f1(y + s * 0.98)}Z"/>`;
}

/** Three by one, the look a defensive card is drawn against when nobody has lined up yet. */
const GHOST = {
  LT: { u: -2.9, d: -0.9 }, LG: { u: -1.45, d: -0.6 }, C: { u: 0, d: -0.35 }, RG: { u: 1.45, d: -0.6 }, RT: { u: 2.9, d: -0.9 },
  QB: { u: 0, d: -5 }, RB: { u: -1.9, d: -5.2 }, X: { u: -16.2, d: -0.4 }, Y: { u: 5.4, d: -0.6 }, H: { u: 9.4, d: -1.2 }, Z: { u: 15.6, d: -0.8 },
};

// ---- hot routes: the ten a receiver can be given at the line, with their glyphs ----
export const HOT_ROUTES = [
  { id: 'go', label: 'Go', path: [[0, 0], [0, 20]] },
  { id: 'post', label: 'Post', path: [[0, 0], [0, 12], [-7, 20]] },
  { id: 'corner', label: 'Corner', path: [[0, 0], [0, 11], [8, 19]] },
  { id: 'dig', label: 'Dig', path: [[0, 0], [0, 13], [-11, 13]] },
  { id: 'out', label: 'Out', path: [[0, 0], [0, 12], [10, 12]] },
  { id: 'curl', label: 'Curl', path: [[0, 0], [0, 14], [-4, 10]] },
  { id: 'slant', label: 'Slant', path: [[0, 0], [0, 4], [-11, 12]] },
  { id: 'drag', label: 'Drag', path: [[0, 0], [-2, 4], [-13, 5]] },
  { id: 'flat', label: 'Flat', path: [[0, 0], [4, 3], [13, 4]] },
  { id: 'block', label: 'Block', path: [[0, 0], [0, 6]], end: 'block' },
];

/** side: +1 when the receiver lines up right of the ball, so "in" always bends toward the ball. */
export function routeGlyph(route, { size = 44, side = 1 } = {}) {
  const s = size / 26, cx = size / 2 - (route.path[route.path.length - 1][0] * side * s) / 2, by = size - 5;
  const pts = route.path.map(([x, y]) => [cx + x * side * s, by - y * s * 0.98]);
  const e = pts[pts.length - 1], dir = heading(pts);
  return `<svg class="art glyph" viewBox="0 0 ${size} ${size}" aria-hidden="true"><path class="rt" d="${pathD(pts)}"/>` +
    (route.end === 'block' ? bar(e, dir, 7, 'rt') : arrow(e, dir, 8, 'hd')) + `<circle class="o" cx="${f1(pts[0][0])}" cy="${f1(pts[0][1])}" r="3.6"/></svg>`;
}
