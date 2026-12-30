// Bakes how light falls through the building's cross-section. Everything is worked out in the plane (d, y): d metres
// out from the field wall, y up. Four numbers per point and normal:
//   sky    share of the open sky it can see (the canopy lets a little through)
//   bounce share of the lit field and the stands across
//   spill  floodlight arriving, as a share of what the field gets
//   house  concourse, soffit and canopy lights
// This is what gives the stands their depth: bright front rows, dark mouths under the decks.
import { CLUB, CONCOURSE, FASCIA, GLASS, LOWER, ROOF, TERRACE, UPPER, WALL } from './stadium-shape.js';

/** A seating tier as a few straight pieces, sunk a little so that a point on any step sits above it. */
function rake(t, from = t.d[0]) {
  const out = [], n = 4;
  for (let i = 0; i < n; i++) { const a = Math.round((i / n) * t.rows), b = Math.round(((i + 1) / n) * t.rows); out.push([i ? t.d[a] : from, t.y[a] - 0.3, t.d[b], t.y[b] - 0.3]); }
  return out;
}
const COVERED = [
  ...rake(LOWER),
  [CONCOURSE.d0, CONCOURSE.y, CONCOURSE.d1, CONCOURSE.y], [CONCOURSE.d1, CONCOURSE.y, CONCOURSE.d1, FASCIA.club.y0],
  [FASCIA.club.d, FASCIA.club.y0, CONCOURSE.d1, FASCIA.club.y0], [FASCIA.club.d, FASCIA.club.y0, FASCIA.club.d, FASCIA.club.y1],
  ...rake(CLUB, FASCIA.club.d), [GLASS.d, CLUB.y1, GLASS.d, GLASS.y1 + 0.2],
  [FASCIA.upper.d, FASCIA.upper.y0, GLASS.d, FASCIA.upper.y0], [FASCIA.upper.d, FASCIA.upper.y0, FASCIA.upper.d, FASCIA.upper.y1],
  ...rake(UPPER, FASCIA.upper.d), [UPPER.d1, UPPER.y1, ROOF.d1, UPPER.y1],
];
const CANOPY = [[ROOF.d0, ROOF.y0, ROOF.d1, ROOF.y1]];
const OPEN = [...rake(LOWER), [TERRACE.d0, TERRACE.y, TERRACE.d1, TERRACE.y]];

/** Whether one of the segments stands in the way from (d, y) to (d + cd * far, y + cy * far). Asked two million times while somebody waits for the game. */
function blocked(d, y, cd, cy, segments, far = Infinity) {
  for (let i = 0; i < segments.length; i++) {
    const s = segments[i], ex = s[2] - s[0], ey = s[3] - s[1], den = cd * ey - cy * ex; if (den < 1e-9 && den > -1e-9) continue;
    const fx = s[0] - d, fy = s[1] - y, t = (fx * ey - fy * ex) / den; if (t <= 1e-3 || t >= far) continue;
    const u = (fx * cy - fy * cd) / den; if (u >= 0 && u <= 1) return true;
  }
  return false;
}

const DIRS = (() => { // even directions over the sphere
  const n = 260, a = [];
  for (let i = 0; i < n; i++) { const y = 1 - (2 * i + 1) / n, r = Math.sqrt(1 - y * y), t = i * 2.399963229728653; a.push([r * Math.cos(t), y, r * Math.sin(t)]); }
  return a;
})();

// Floodlights as seen from a seat on the side: a ring of lamps aimed at the field.
const LAMPS = (() => {
  const a = [], rx = WALL.A + ROOF.d0 + 0.5, rz = WALL.B + ROOF.d0;
  for (let i = 0; i < 24; i++) {
    const t = ((i + 0.5) / 24) * Math.PI * 2, x = rx * Math.cos(t), z = rz * Math.sin(t), tx = x * 0.12, tz = z * 0.4, y = ROOF.y0 - 1.4;
    const l = Math.hypot(tx - x, y, tz - z);
    a.push({ x, y, z, fx: (tx - x) / l, fy: -y / l, fz: (tz - z) / l });
  }
  return a;
})();
const lampAt = (L, x, y, z, nx, ny) => {
  let dx = L.x - x, dy = L.y - y, dz = L.z - z; const r2 = dx * dx + dy * dy + dz * dz, r = Math.sqrt(r2); dx /= r; dy /= r; dz /= r;
  const cos = dx * nx + dy * ny, axis = -(dx * L.fx + dy * L.fy + dz * L.fz);
  return cos <= 0 || axis <= 0 ? 0 : (cos / r2) * (0.05 + 0.95 * Math.pow(axis, 9));
};
const FIELD_LEVEL = LAMPS.reduce((s, L) => s + lampAt(L, 0, 0, 0, 0, 1), 0);

// House lights: [d, y, strength], pointing down.
const HOUSE = [[30.5, FASCIA.club.y0 - 0.15, 9], [35.5, FASCIA.club.y0 - 0.15, 9], [33.6, FASCIA.upper.y0 - 0.15, 14], [30, 53.4, 190], [44, 51.9, 210], [56, 50.6, 90]];

const cache = new Map();
/** [sky, bounce, spill, house] at (d, y) for a surface with section normal (nd, ny). open = the +z end. */
export function bakeLight(d, y, nd, ny, open = false) {
  const key = (((Math.round(d * 10) + 500) * 2048 + Math.round(y * 10) + 500) * 32 + Math.round(nd * 10) + 16) * 64 + Math.round(ny * 10) + 16 + (open ? 32 : 0);
  const hit = cache.get(key); if (hit) return hit;
  const l = Math.hypot(nd, ny) || 1; nd /= l; ny /= l;
  const walls = open ? OPEN : COVERED;
  let sky = 0, bounce = 0;
  for (let i = 0; i < DIRS.length; i++) {
    const v = DIRS[i], dx = v[0], dy = v[1], dz = v[2], w = dx * nd + dy * ny; if (w <= 0) continue;
    if (blocked(d, y, dx, dy, walls)) { bounce += w * 0.10; continue; }                  // concrete and crowd nearby: a dim fill
    if (!open && dy > 0 && blocked(d, y, dx, dy, CANOPY)) { sky += w * 0.16; bounce += w * 0.12; continue; }
    if (dy <= 0) { if (dx < 0) bounce += w; continue; }
    const across = Math.hypot(1, dz / Math.min(-0.05, dx)) * (d + WALL.A * 2 + ROOF.d0);
    if (dx < 0 && dy / Math.hypot(dx, dz) < (ROOF.y0 - y) / across) { bounce += w * 0.45; continue; }   // the stand across
    sky += w;
  }
  const k = 4 / DIRS.length;
  let spill = 0;
  for (const L of LAMPS) {
    const x = WALL.A + d, e = lampAt(L, x, y, 0, nd, ny); if (!e) continue;
    if (!blocked(d, y, L.x - x, L.y - y, walls, 1)) spill += e;
  }
  let house = 0;
  if (!open) for (const [hd, hy, s] of HOUSE) {
    const cd = hd - d, cy = hy - y, r2 = cd * cd + cy * cy + 1.5, cos = (cd * nd + cy * ny) / Math.sqrt(r2), down = cy / Math.sqrt(r2);
    if (cos <= 0 || down <= 0) continue;
    if (!blocked(d, y, cd, cy, walls, 0.98)) house += s * cos * (0.3 + 0.7 * down) / r2;
  }
  const out = [Math.min(1, sky * k), Math.min(1, bounce * k), Math.min(1, 1.6 * spill / FIELD_LEVEL), Math.min(1, house)];
  cache.set(key, out);
  return out;
}
