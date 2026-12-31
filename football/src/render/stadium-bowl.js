// The bowl: field wall, three seating tiers with real rows, aisles, doorways, concourse, soffits, the tunnel, the
// terrace at the open end and the outside skin. Everything opaque ends up in one mesh with one material; the
// pattern on each surface (seats, steps, joints, shop fronts, downlights) is drawn by the shader from a metric uv.
import * as THREE from 'three';
import {
  AISLE, BAYS, CLUB, CONCOURSE, FASCIA, GLASS, LOWER, NORTH, PORTALS, ROOF, SOUTH_BOARD, TERRACE, TIERS, TUNNEL, UPPER, WALL_TOP,
  arc, backDepth, bayAtArc, inNorth, plan, rowSpan, rowsIn,
} from './stadium-shape.js';
import { Geo, steps } from './stadium-geo.js';
import { bakeLight } from './stadium-light.js';
import { FRAGMENT_END, LIGHT_GLSL, NOISE_GLSL, PLAN_GLSL, stadiumMaterial } from './stadium-shaders.js';

export const KIND = { plain: 0, seat: 1, tread: 2, aisle: 3, soffit: 4, metal: 5, shops: 6, door: 7, skin: 8, deck: 9, suite: 10, mouth: 11, cloth: 12, sign: 13, canopy: 14 };

const SPREAD = { low: [1, 1, 2], medium: [1, 2, 2], high: [2, 3, 4], ultra: [2, 4, 6] };
/** Segments per bay: few on the straight sides, more where the plan bends. */
function segsIn(bay, quality) {
  const t = Math.abs(((bay % 24) + 24) % 24 - 12), s = SPREAD[quality];   // 12 at midfield, 0 behind the goal
  return t > 8 ? s[0] : t > 6.5 || t < 1.5 ? s[1] : s[2];
}
/** Bay coordinates from b0 to b1 following the segment budget. */
export function ring(b0, b1, quality) {
  const out = [b0];
  let bay = Math.round(b0 + 1e-6);
  while (bay - 0.5 < b1 - 1e-6) {
    const from = Math.max(b0, bay - 0.5), to = Math.min(b1, bay + 0.5), n = Math.max(1, Math.round(segsIn(bay, quality) * (to - from)));
    if (to > from + 1e-6) for (let i = 1; i <= n; i++) out.push(from + (to - from) * (i / n));
    bay++;
  }
  return out;
}

/** What makes each of the eight buildings its own: roof, its underside, the outer skin [colour, pattern], seats, the steel. */
export const HOMES = {
  POR: { roof: 'wing', under: '#a98a6c', skin: ['#8a6a4c', 0], seats: 'solid', steel: '#6e4a2e' },          // timber
  ORL: { roof: 'sail', under: '#e9edf0', skin: ['#dfe6ea', 0], seats: 'stripes', steel: '#eef2f4' },        // white tents on masts
  SAT: { roof: 'arch', under: '#cdb596', skin: ['#c2a27a', 2], seats: 'mosaic', steel: '#d8cdbd' },         // limestone and one great arch
  SLC: { roof: 'none', under: '#9aa0a4', skin: ['#8d8880', 2], seats: 'fade', steel: '#a9b0b5' },           // open to the mountains
  STL: { roof: 'masts', under: '#aeb6bc', skin: ['#9c5f47', 1], seats: 'bands', steel: '#e3e7ea' },         // a roof that hangs on cables
  COL: { roof: 'truss', under: '#4a4d52', skin: ['#54585d', 0], seats: 'solid', steel: '#7c3a2c' },         // a workshop
  MEM: { roof: 'none', under: '#a89c88', skin: ['#a4553f', 1], seats: 'bands', steel: '#3d4a45' },          // the old brick bowl
  SAC: { roof: 'crown', under: '#d9c69c', skin: ['#d8c49a', 2], seats: 'mosaic', steel: '#c39a3a' },        // gold
};
/** The colour of the seats in one row of one bay. */
function seatOf(pattern, C, bay, r) {
  if (pattern === 'stripes') return bay % 4 === 0 ? C.accent : C.seat;
  if (pattern === 'bands') return r % 13 > 10 ? C.secondary : C.seat;
  if (pattern === 'mosaic') { const h = Math.sin(bay * 12.99 + r * 78.23) * 43758.5; return h - Math.floor(h) < 0.28 ? C.accent : C.seat; }
  if (pattern === 'fade') return C.seat.clone().lerp(C.white, Math.min(0.6, r / 50));
  return C.seat;
}

export function buildBowl({ quality, colors, look = HOMES.POR }) {
  const g = new Geo(), fine = quality === 'high' || quality === 'ultra';
  const C = {
    concrete: new THREE.Color(0.36, 0.355, 0.34), dark: new THREE.Color(0.052, 0.056, 0.064), steel: new THREE.Color(0.12, 0.125, 0.135), white: new THREE.Color(0.62, 0.63, 0.64),
    seat: colors.seat, club: colors.club, primary: colors.primary, accent: colors.accent, secondary: colors.secondary, warm: new THREE.Color(0.5, 0.42, 0.33), wall: new THREE.Color(0.17, 0.168, 0.165), pad: colors.primary.clone().multiplyScalar(0.75), under: new THREE.Color(look.under), skin: new THREE.Color(look.skin[0]), frame: new THREE.Color(look.steel),
  };
  const lit = (d, y, nd, ny, open, k = 1) => { const l = bakeLight(d, y, nd, ny, open); return k === 1 ? l : [l[0] * k, l[1] * k, l[2] * k, l[3] * k]; };
  const set = (kind, color, light) => { g.kind = kind; g.color(color); g.light = light; };
  const mainRing = [NORTH.to, NORTH.from + BAYS];                       // the covered part of the building

  // ---- field wall: padding, the strip that carries the LED boards, cap, walkway behind it ----
  const gap = TUNNEL.half / (arc(TUNNEL.bay + 0.5, 0) - arc(TUNNEL.bay - 0.5, 0));
  const wallRing = ring(TUNNEL.bay + gap, TUNNEL.bay - gap + BAYS, quality);
  set(KIND.metal, C.dark, lit(-0.4, 1.6, -1, 0));
  g.band(wallRing, -0.05, WALL_TOP.pad1, -0.05, WALL_TOP.cap);
  g.color(C.pad); g.band(wallRing, -0.16, 0, -0.16, WALL_TOP.pad1); g.band(wallRing, -0.16, WALL_TOP.pad1, -0.05, WALL_TOP.pad1);
  g.light = lit(0.1, 2.1, 0, 1); g.color(C.steel);
  g.band(wallRing, -0.05, WALL_TOP.cap, 0.14, WALL_TOP.cap);
  g.band(wallRing, 0.14, WALL_TOP.cap, 0.14, LOWER.y[0]);
  set(KIND.deck, C.concrete, lit(0.4, 1.9, 0, 1, false, 0.7));
  g.band(wallRing, 0.14, LOWER.y[0], LOWER.d[0], LOWER.y[0]);

  // ---- rows ----
  for (const t of TIERS) {
    for (let bay = 0; bay < BAYS; bay++) {
      const n = segsIn(bay, quality), count = rowsIn(t, bay), open = inNorth(bay), whole = steps(bay - 0.5, bay + 0.5, n);
      
      for (let r = 0; r < count; r++) {
        if (t === LOWER && bay === TUNNEL.bay && t.y[r + 1] < TUNNEL.top) continue;
        const d = t.d[r], y = t.y[r], back = backDepth(t, r);
        set(KIND.tread, C.concrete, lit(d + 0.35, y + 0.5, 0, 1, open, 0.62));
        g.band(whole, d, y, back + 0.13, y);
        const s = rowSpan(t, r, bay); if (!s) continue;
        const across = n === 1 ? [s.b0, s.b1] : [s.b0, ...whole.slice(1, -1).filter((b) => b > s.b0 && b < s.b1), s.b1];
        set(KIND.seat, t === CLUB ? C.club : seatOf(look.seats, C, bay, r), lit(back, y + 0.7, -0.92, 0.4, open));
        g.band(across, back - 0.03, y + 0.02, back + 0.03, y + 0.86, { u0: 0, u1: s.n });
      }
      // the wall behind the last row, and the riser that closes it
      if (count && t !== LOWER) {
        const d = t.d[count], y = t.y[count];
        set(KIND.plain, C.concrete, lit(d - 0.3, y + 0.6, -1, 0, open));
        g.band(whole, d, y - 0.6, d, y + (t === UPPER ? 1.15 : 0.3), {});
        if (t === UPPER) { g.light = lit(d + 0.1, y + 1.2, 0, 1); g.band(whole, d, y + 1.15, d + 0.25, y + 1.15); }
      }
    }
    // aisles: one ramp per aisle with the steps drawn on it, split where a doorway interrupts it
    for (let k = 0; k < BAYS; k++) {
      const b = k + 0.5, count = Math.min(rowsIn(t, k), rowsIn(t, k + 1)); if (!count) continue;
      const open = inNorth(k) || inNorth(k + 1), door = PORTALS.find((p) => p.tier === t && p.b === b), cuts = door ? [[0, door.row], [door.rowEnd, count]] : [[0, count]];
      for (const [r0, r1] of cuts) for (let r = r0; r < r1;) {
        const e = Math.min(r1, r + (fine ? 4 : 10)), d0 = t.d[r], d1 = t.d[e], y0 = t.y[r] + 0.03, y1 = t.y[e] + 0.03;
        const c0 = arc(b, d0), c1 = arc(b, d1), h = AISLE / 2;
        plan(bayAtArc(c0 - h, d0, b), d0, A); const p0 = [A.x, y0, A.z]; plan(bayAtArc(c0 + h, d0, b), d0, A); const p1 = [A.x, y0, A.z];
        plan(bayAtArc(c1 + h, d1, b), d1, A); const p2 = [A.x, y1, A.z]; plan(bayAtArc(c1 - h, d1, b), d1, A); const p3 = [A.x, y1, A.z];
        set(KIND.aisle, C.concrete, lit((d0 + d1) / 2, (y0 + y1) / 2 + 0.5, -0.4, 0.9, open, 0.92));
        g.quad(p0, p1, p2, p3, 0, r * 2, 1, e * 2);
        r = e;
      }
    }
  }

  // ---- doorways in the seating ----
  for (const p of PORTALS) doorway(g, p, C, lit, set);

  // ---- behind the lower bowl: concourse under the club level, open terrace at the +z end ----
  const cover = ring(mainRing[0], mainRing[1], quality), north = ring(NORTH.from, NORTH.to, quality);
  set(KIND.deck, C.concrete, lit(CONCOURSE.d0 + 2, CONCOURSE.y + 0.6, 0, 1, false, 0.8));
  g.band(cover, CONCOURSE.d0, CONCOURSE.y, CONCOURSE.d1, CONCOURSE.y);
  set(KIND.shops, C.warm, lit(CONCOURSE.d1 - 0.4, CONCOURSE.y + 1.6, -1, 0));
  g.band(cover, CONCOURSE.d1, CONCOURSE.y, CONCOURSE.d1, FASCIA.club.y0);
  // soffits, seen from the field: run the band inward so that it faces down
  set(KIND.soffit, C.white, lit(FASCIA.club.d + 1.5, FASCIA.club.y0 - 0.2, 0, -1));
  g.band(cover, CONCOURSE.d1, FASCIA.club.y0, FASCIA.club.d, FASCIA.club.y0, { v0: CONCOURSE.d1 - FASCIA.club.d, v1: 0 });
  set(KIND.soffit, C.white, lit(FASCIA.upper.d + 1.5, FASCIA.upper.y0 - 0.2, 0, -1));
  g.band(cover, GLASS.d + 0.1, FASCIA.upper.y0, FASCIA.upper.d, FASCIA.upper.y0, { v0: GLASS.d - FASCIA.upper.d, v1: 0 });

  // ---- fascias: a dark return above and below the LED ribbon, a capped parapet and the floor behind it ----
  for (const [f, t] of [[FASCIA.club, CLUB], [FASCIA.upper, UPPER]]) {
    for (const part of t === UPPER ? [ring(NORTH.to, SOUTH_BOARD.from, quality), ring(SOUTH_BOARD.to, NORTH.from + BAYS, quality)] : [cover]) {
      set(KIND.metal, C.dark, lit(f.d - 0.3, (f.y0 + f.y1) / 2, -1, 0));
      g.band(part, f.d, f.y0, f.d, f.y1, { v0: 0, v1: f.y1 - f.y0 });
      set(KIND.metal, C.white, lit(f.d, f.y1 + 0.1, 0, 1)); g.band(part, f.d, f.y1, f.d + 0.22, f.y1);
      set(KIND.plain, C.dark, lit(f.d + 0.6, f.y1 - 0.4, 1, 0)); g.band(part, f.d + 0.22, f.y1, f.d + 0.22, t.y[0]);
      set(KIND.deck, C.concrete, lit(f.d + 0.4, t.y[0] + 0.5, 0, 1, false, 0.6)); g.band(part, f.d + 0.22, t.y[0], t.d[0], t.y[0]);
    }
  }
  // the deck in front of the board at the -z end
  const south = ring(SOUTH_BOARD.from, SOUTH_BOARD.to, quality);
  set(KIND.metal, C.dark, lit(FASCIA.upper.d - 0.3, 30.2, -1, 0)); g.band(south, FASCIA.upper.d, FASCIA.upper.y0, FASCIA.upper.d, FASCIA.upper.y1, { v0: 0, v1: 2.4 });
  set(KIND.deck, C.steel, lit(FASCIA.upper.d + 2, FASCIA.upper.y1 + 0.4, 0, 1)); g.band(south, FASCIA.upper.d, FASCIA.upper.y1, 60, FASCIA.upper.y1);

  // ---- slabs that frame the glass ----
  const storey = (GLASS.y1 - GLASS.y0) / GLASS.storeys;
  for (let i = 0; i <= GLASS.storeys; i++) {
    const y = GLASS.y0 + i * storey, h = 0.16, d = GLASS.d - 0.55;
    set(KIND.metal, C.white, lit(d - 0.2, y, -1, 0)); g.band(cover, d, y - h, d, y + h);
    if (i) { g.light = lit(d + 0.2, y - h - 0.2, 0, -1); g.band(cover, GLASS.d, y - h, d, y - h); }
    if (i < GLASS.storeys) { set(KIND.suite, C.dark, lit(GLASS.d - 0.4, y + 1.5, -1, 0)); g.band(cover, GLASS.d + 0.05, y + h, GLASS.d + 0.05, y + storey - h, { v0: 0, v1: storey - h * 2 }); set(KIND.metal, C.white, lit(d, y, 0, 1)); g.light = lit(d + 0.2, y + h + 0.1, 0, 1, false, 0.7); g.band(cover, d, y + h, GLASS.d, y + h); }
  }

  if (look.roof === 'none') rim(g, cover, C, lit, set); else if (look.roof === 'sail') sails(g, C, set); else roof(g, cover, C, lit, set);
  if (quality !== 'low') { frame(g, look.roof, C, set, fine); platforms(g, C, lit, set); }
  terrace(g, north, C, lit, set, quality);
  tunnel(g, C, lit, set);
  endWalls(g, C, lit, set);
  outside(g, cover, north, C, lit, set, quality);
  return g;
}
const A = {};

/** A vomitory: concrete cheeks and lintel around a dark mouth, flush with the row where it ends. */
function doorway(g, p, C, lit, set) {
  const { tier: t, b, row, rowEnd, half, height } = p, y0 = t.y[row], y1 = t.y[rowEnd], d0 = t.d[row] + 0.05, d1 = t.d[rowEnd], wall = 0.24;
  const at = (off, d, y) => { plan(bayAtArc(arc(b, d) + off, d, b), d, A); return [A.x, y, A.z]; };
  const w = half + wall, top = Math.max(y0 + height + 0.3, y1);
  const front = lit(d0 - 0.2, y0 + 1.4, -1, 0), side = lit(d0 + 1.5, y0 + 2, 0, 1);
  set(KIND.metal, C.wall, front);
  g.quad(at(-w, d0, y0), at(-half, d0, y0), at(-half, d0, top), at(-w, d0, top));
  g.quad(at(half, d0, y0), at(w, d0, y0), at(w, d0, top), at(half, d0, top));
  set(KIND.sign, C.pad, front);
  g.quad(at(-half, d0, y0 + height - 0.55), at(half, d0, y0 + height - 0.55), at(half, d0, top), at(-half, d0, top), -half, 0, half, top - y0 - height + 0.55);
  set(KIND.mouth, C.warm, front);
  g.quad(at(-half, d0 + 0.02, y0), at(half, d0 + 0.02, y0), at(half, d0 + 0.02, y0 + height), at(-half, d0 + 0.02, y0 + height), -half, 0, half, height);
  set(KIND.plain, C.wall, side);
  g.quad(at(-w, d0, top), at(w, d0, top), at(w, d1 + 0.1, top), at(-w, d1 + 0.1, top));
  g.quad(at(-w, d1, y0), at(-w, d0, y0), at(-w, d0, top), at(-w, d1, top));
  g.quad(at(w, d0, y0), at(w, d1, y0), at(w, d1, top), at(w, d0, top));
}

/** The canopy over the upper deck: a thin wing with a deep front edge that carries the floodlights. */
function roof(g, cover, C, lit, set) {
  const R = ROOF, front = R.d0 - 0.4;
  set(KIND.canopy, C.under, [0.08, 0.72, 0.03, 0.10]); g.band(cover, R.d1, R.y1, front, R.y0, { v0: 0, v1: 40 });
  set(KIND.metal, C.white, lit(front - 0.4, R.y0 + 0.6, -1, 0)); g.band(cover, front, R.y0, front, R.y0 + 1.5);
  set(KIND.metal, C.concrete, [0.9, 0, 0, 0.02]); g.band(cover, front, R.y0 + 1.5, R.d1, R.y1 + 1.3, { v0: 0, v1: 40 });
  // ribs under the wing, one per bay, so the underside is not a blank sheet
  for (let k = Math.ceil(cover[0]); k <= cover[cover.length - 1]; k++) {
    plan(k + 0.5, front + 0.6, A); const a = [A.x, R.y0 - 0.55, A.z]; plan(k + 0.5, R.d1 - 1, A);
    set(KIND.plain, C.under, [0.08, 0.95, 0.10, 0.32]); g.bar(a, [A.x, R.y1 - 0.9, A.z], 0.22, 3);
  }
}

/** Without a roof the bowl ends in a walk around the rim with a rail. */
function rim(g, cover, C, lit, set) {
  const d = UPPER.d1 + 0.25, y = UPPER.y1 + 1.15; set(KIND.deck, C.concrete, lit(d + 2, y + 0.5, 0, 1)); g.band(cover, d, y, 62.6, y);
  set(KIND.metal, C.frame, [0.7, 0.1, 0.1, 0]); g.band(cover, 62.6, y, 62.6, y + 1.3); g.band(cover, 62.6, y + 1.3, 62.9, ROOF.y1 - 2.4);
}

/** White cloth stretched between masts: every bay a tent of its own, daylight falling through. */
function sails(g, C, set) {
  const at = (b, d, y) => { plan(b, d, A); return [A.x, y, A.z]; };
  for (let k = Math.ceil(NORTH.to); k <= Math.floor(NORTH.from + BAYS); k += 1) {
    const D = [21.2, 31, 41, 52, 63.4], n = 4;
    const p = (i, j) => { const e = Math.abs(i / n * 2 - 1), ridge = 1 - e, f = j / 4, sag = Math.sin(f * Math.PI); return at(k - 0.5 + i / n, D[j] + (j ? 0 : 3.2 * (1 - e * e)), 53.6 - 3.4 * f + ridge * ridge * (9.5 * sag * (1.3 - f) + 1.2) - e * sag * 1.4); };
    for (let i = 0; i < n; i++) for (let j = 0; j < 4; j++) { set(KIND.cloth, C.under, [0.55, 0.42, 0.10, 0.12]); g.quad(p(i + 1, j), p(i, j), p(i, j + 1), p(i + 1, j + 1), (i + 1) / n, j, i / n, j + 1); }
    set(KIND.plain, C.frame, [0.5, 0.3, 0.2, 0.1]); g.bar(at(k, 41, 47), at(k, 41, 67.5), 0.34, 5, 0.16); g.bar(p(0, 0), at(k - 0.5, 63, 50), 0.14, 3);
  }
}

/** The big steel that people remember: arch, hanging cables, workshop trusses, a crown, lamp towers. */
function frame(g, kind, C, set, fine) {
  const at = (b, d, y) => { plan(b, d, A); return [A.x, y, A.z]; }, steel = () => set(KIND.plain, C.frame, [0.55, 0.25, 0.22, 0.10]), n0 = Math.ceil(NORTH.to), n1 = Math.floor(NORTH.from + BAYS), out = ROOF.d0 - 0.2;
  /** A girder of two or three chords with zigzag between. */
  const girder = (P, Q, r) => { for (let i = 0; i + 1 < P.length; i++) { g.bar(P[i], P[i + 1], r, 4); g.bar(Q[i], Q[i + 1], r, 4); g.bar(i % 2 ? P[i] : Q[i], i % 2 ? Q[i + 1] : P[i + 1], r * 0.55, 3); } };
  steel();
  if (kind !== 'none') for (let k = n0; k <= n1; k++) for (let i = 0; i < (fine ? 2 : 1); i++) {      // the walk for the lamp men below the edge of the roof
    const w = fine ? 0.5 : 1, a = k - 0.5 + i * w, b = a + w; g.bar(at(a, out + 1.5, 52.3), at(b, out + 1.5, 52.3), 0.10, 3); g.bar(at(a, out + 1.5, 53.4), at(b, out + 1.5, 53.4), 0.045, 3); g.bar(at(a, out + 1.5, 52.3), at(a, out + 1.2, 54.9), 0.07, 3); g.bar(at(a, out + 1.5, 52.3), at(b, out + 1.2, 54.9), 0.055, 3);
  }
  if (kind === 'arch') { const N = 28, P = [], Q = []; for (let i = 0; i <= N; i++) { const t = i / N * 2 - 1, y = 97 - 74 * t * t * (0.55 + 0.45 * t * t), x = t * 114; P.push([x, y, 74]); Q.push([x * 0.955, y - 6 - 2 * t * t, 77]); } girder(P, Q, 0.8); for (let i = 5; i <= N - 5; i++) if (Math.abs(i - N / 2) > 3) g.bar(Q[i], [Q[i][0], 52, 77], 0.07, 3); }
  if (kind === 'masts') for (const b of [NORTH.to + 1.2, 19.5, 28.5, 33, 39, 43.5, 52.5, NORTH.from + BAYS - 1.2]) { const top = at(b, 58, 96); g.bar(at(b, 66, 0), top, 0.95, 7, 0.4); for (const e of [-2, -1, 0, 1, 2]) g.bar(top, at(b + e * 0.9, out + 2 + Math.abs(e) * 3, 56.4), 0.10, 3); g.bar(top, at(b, 92, 0), 0.16, 3); }
  if (kind === 'truss') {
    const P = [], Q = [], step = 0.5; for (let b = n0 - 0.5; b <= n1 + 0.5; b += step) { P.push(at(b, out - 0.6, 56.6)); Q.push(at(b, out - 0.6, 52.0)); } girder(P, Q, 0.26);
    const a = at(NORTH.from - 0.3, 30, 0), b = at(NORTH.to + 0.3, 30, 0), z = 92; for (const e of [0, 5]) { const U = [], L = []; for (let i = 0; i <= 22; i++) { const x = b[0] + (a[0] - b[0]) * i / 22; U.push([x, 60, z + e]); L.push([x, 54, z + e]); } girder(U, L, 0.42); } for (const p of [a, b]) for (const e of [0, 5]) g.bar([p[0], 0, z + e], [p[0], 60, z + e], 0.7, 4);      // a crane bridge over the open end
  }
  if (kind === 'crown') for (let b = n0 - 0.5; b <= n1 + 0.5; b += 0.25) { const h = 60.5 + 4.5 * Math.pow(Math.abs(Math.sin(b * Math.PI / 2)), 0.7); g.quad(at(b, out, 55.4), at(b, out + 3.4, 55.4), at(b, out + 4.6, h), at(b, out + 3.4, h)); }
  if (kind === 'none') for (const b of TOWERS) {      // lamp towers on the rim
    const w = 2.4, foot = (e, f) => at(b + e * w / 13, 60 + f * w, 20), head = (e, f) => at(b + e * w / 24, 59 + f, 78);
    for (const e of [-1, 1]) for (const f of [-1, 1]) g.bar(foot(e, f), head(e, f), 0.28, 4, 0.18);
    for (let i = 5; i < 12; i++) { const t0 = i / 12, t1 = (i + 1) / 12, mix = (p, q, t) => p.map((v, j) => v + (q[j] - v) * t), s = i % 2 ? 1 : -1; g.bar(mix(foot(s, -1), head(s, -1), t0), mix(foot(-s, -1), head(-s, -1), t1), 0.12, 3); g.bar(mix(foot(s, 1), head(s, 1), t0), mix(foot(-s, 1), head(-s, 1), t1), 0.12, 3); g.bar(mix(foot(-1, s), head(-1, s), t0), mix(foot(-1, -s), head(-1, -s), t1), 0.12, 3); }
    plan(b, 58.4, A); g.box(A.x, 82.6, A.z, 7.4, 4.6, 0.25, Math.atan2(-A.nx, -A.nz)); for (const y of [79.5, 82.6, 85.7]) { const c = arc(b, 57.4), p = (o) => { plan(bayAtArc(c + o, 57.4, b), 57.4, A); return [A.x, y - 1.35, A.z]; }; g.bar(p(-7.2), p(7.2), 0.12, 3); }
  }
}
/** Where the lamp towers of an open bowl stand (bays). */
export const TOWERS = [0, 5.6, 18.4, 24, 30.5, 41.5];

/** Places for the television cameras: two on the club level, one behind each goal, with a rail, a cloth and a camera on its stand. */
function platforms(g, C, lit, set) {
  for (const [b, d, y] of [[23.0, 26.4, 15.9], [25.0, 26.4, 15.9], [1.5, 26.4, 15.9], [36, 30.4, 29.6]]) {
    plan(b, d, A); const { x, z, nx, nz } = A, yaw = Math.atan2(-nx, -nz), l = lit(d, y + 1, -1, 0.4), off = (r, f, h) => [x + nz * r - nx * f, y + h, z - nx * r - nz * f];
    set(KIND.metal, C.dark, l); g.box(x, y, z, 2.4, 0.10, 1.2, yaw, true); set(KIND.metal, C.primary, l); const p = off(0, 1.15, 0.5); g.box(p[0], p[1], p[2], 2.4, 0.46, 0.03, yaw);
    set(KIND.plain, C.steel, l); g.bar(off(-2.4, 1.15, 1.12), off(2.4, 1.15, 1.12), 0.03, 3); for (const e of [-1.1, 1.1]) { for (const t of [0, 2.1, 4.2]) g.bar(off(e, 0, 1.35), off(e + Math.cos(t) * 0.5, Math.sin(t) * 0.5, 0.1), 0.03, 3); const c = off(e, 0.1, 1.6), q = off(e, 0.85, 1.62); g.box(c[0], c[1], c[2], 0.16, 0.19, 0.34, yaw, true); g.box(q[0], q[1], q[2], 0.13, 0.13, 0.40, yaw, true); }
  }
}

function terrace(g, north, C, lit, set, quality) {
  const T = TERRACE;
  set(KIND.deck, C.concrete, lit(T.d0 + 4, T.y + 0.5, 0, 1, true)); g.band(north, T.d0, T.y, T.d1, T.y);
  // back parapet
  set(KIND.metal, C.steel, lit(T.d1 - 0.5, T.y + 0.8, -1, 0, true)); g.band(north, T.d1, T.y, T.d1, T.y + 1.2);
  // planters and bars give the deck something to stand behind
  const bar = quality === 'low' ? 2 : 1;
  for (let k = 9; k <= 15; k += bar) {
    plan(k, T.d0 + 10.5, A); const yaw = Math.atan2(-A.nx, -A.nz);
    set(KIND.plain, C.steel, lit(T.d0 + 6, T.y + 0.8, -1, 0, true)); g.box(A.x, T.y + 0.56, A.z, 3.0, 0.56, 0.5, yaw);
    set(KIND.shops, C.warm, lit(T.d0 + 6, T.y + 0.8, -1, 0, true));
    plan(k, T.d0 + 13.4, A); g.box(A.x, T.y + 1.5, A.z, 3.6, 1.5, 0.8, yaw);
    set(KIND.metal, C.white, lit(T.d0 + 6, T.y + 3.4, 0, 1, true)); g.box(A.x - A.nx, T.y + 3.12, A.z - A.nz, 4.1, 0.12, 2.1, yaw, true);
  }
}

/** The players' tunnel through the front rows behind the -z goal. */
function tunnel(g, C, lit, set) {
  const { bay, half, top } = TUNNEL, w = half + 0.45, end = LOWER.d[LOWER.y.findIndex((y) => y > top)] + 0.3, deep = 15;
  const at = (off, d, y) => { plan(bayAtArc(arc(bay, 0) + off, 0, bay), 0, A); return [A.x + A.nx * d, y, A.z + A.nz * d]; };
  const f = -0.12, open = top - 0.75;
  set(KIND.metal, C.primary, lit(-0.4, 2.2, -1, 0));
  g.quad(at(-w, f, 0), at(-half, f, 0), at(-half, f, top), at(-w, f, top)); g.quad(at(half, f, 0), at(w, f, 0), at(w, f, top), at(half, f, top));
  g.quad(at(-half, f, open), at(half, f, open), at(half, f, top), at(-half, f, top));
  set(KIND.metal, C.white, lit(2, top + 0.2, 0, 1)); g.quad(at(-w, f, top), at(w, f, top), at(w, end, top), at(-w, end, top));
  set(KIND.plain, C.concrete, lit(2, top, 0, 1, false, 0.8));
  g.quad(at(-w, end, 0), at(-w, f, 0), at(-w, f, top), at(-w, end, top)); g.quad(at(w, f, 0), at(w, end, 0), at(w, end, top), at(w, f, top));
  // inside: it gets dark quickly, with a line of light along each wall
  const dim = [0.05, 0.12, 0.1, 0.3], black = [0, 0.02, 0.02, 0.35];
  for (const [d0, d1, l] of [[f, 5, dim], [5, deep, black]]) {
    set(KIND.door, C.primary, l);
    g.quad(at(-half, d0, 0), at(-half, d1, 0), at(-half, d1, open), at(-half, d0, open)); g.quad(at(half, d1, 0), at(half, d0, 0), at(half, d0, open), at(half, d1, open));
    set(KIND.plain, C.dark, l);
    g.quad(at(-half, d0, 0.02), at(half, d0, 0.02), at(half, d1, 0.02), at(-half, d1, 0.02)); g.quad(at(-half, d1, open), at(half, d1, open), at(half, d0, open), at(-half, d0, open));
  }
  set(KIND.door, C.primary, black); g.quad(at(-half, deep, 0), at(half, deep, 0), at(half, deep, open), at(-half, deep, open));
}

/** Flat end walls where the stands stop: at both sides of the +z opening and of the board at -z. */
function endWalls(g, C, lit, set) {
  const profile = (t, count) => { const p = []; for (let r = 0; r <= count; r++) { if (r) p.push([t.d[r], t.y[r - 1]]); p.push([t.d[r], t.y[r]]); } return p; };
  const plate = (b, side, pts) => {
    const contour = pts.map(([x, y]) => new THREE.Vector2(x, y)), tris = THREE.ShapeUtils.triangulateShape(contour, []);
    plan(b, 0, A); const nx = -A.nz * side, nz = A.nx * side, bx = A.x, bz = A.z, ox = A.nx, oz = A.nz, first = g.n, ccw = THREE.ShapeUtils.area(contour) > 0;
    for (const [d, y] of pts) { g.light = lit(Math.max(33, d) - 8, Math.max(y, 20), -1, 0.3, true); g.vert(bx + ox * d, y, bz + oz * d, nx, 0, nz, d, y); }
    // (d, y, along b) is left handed, so a counter-clockwise contour faces decreasing b
    for (const [a, b2, c] of tris) (side > 0) === ccw ? g.tri(first + a, first + c, first + b2) : g.tri(first + a, first + b2, first + c);
  };
  for (const [b, side, bay] of [[NORTH.to, -1, 16], [NORTH.from, 1, 8]]) {
    const n = rowsIn(UPPER, bay), dn = UPPER.d[n], yn = UPPER.y[n];
    set(KIND.skin, C.skin, [1, 0, 0, 0]);
    plate(b, side, [[CONCOURSE.d1 + 0.4, CONCOURSE.y], [CONCOURSE.d1 + 0.4, FASCIA.club.y0], [FASCIA.club.d, FASCIA.club.y0], [FASCIA.club.d, FASCIA.club.y1],
      ...profile(CLUB, CLUB.rows), [GLASS.d, CLUB.y1], [GLASS.d, FASCIA.upper.y0], [FASCIA.upper.d, FASCIA.upper.y0], [FASCIA.upper.d, FASCIA.upper.y1],
      ...profile(UPPER, n), [dn, yn + 1.15], [61.5, yn + 1.15], [60, 0], [CONCOURSE.d1 + 0.4, 0]]);
  }
  for (const [b, side] of [[SOUTH_BOARD.to, -1], [SOUTH_BOARD.from, 1]]) {
    set(KIND.skin, C.skin, [1, 0, 0, 0]);
    plate(b, side, [[FASCIA.upper.d, FASCIA.upper.y1], ...profile(UPPER, UPPER.rows), [UPPER.d1, UPPER.y1 + 1.15], [61.5, UPPER.y1 + 1.15], [61.5, FASCIA.upper.y1]]);
  }
}

/** What the building shows to the city: a glazed foot, a finned skin leaning outward, the back of the terrace. */
function outside(g, cover, north, C, lit, set) {
  const back = cover.slice().reverse(), backN = north.slice().reverse(), day = [0.62, 0.3, 0, 0.12];
  set(KIND.shops, C.warm, day); g.band(back, 59.4, 0, 59.4, 6.2, { v0: 0, v1: 6.2 });
  set(KIND.metal, C.white, day); g.band(back, 59.4, 6.2, 61.2, 6.2); g.band(back, 61.2, 6.2, 61.2, 7.2);
  set(KIND.skin, C.skin, day); g.band(back, 61.2, 7.2, ROOF.d1 - 0.4, ROOF.y1 - 2.4, { v0: 0, v1: 40 });
  set(KIND.shops, C.warm, day); g.band(backN, TERRACE.d1 - 1, 0, TERRACE.d1 - 1, 5.6, { v0: 0, v1: 5.6 });
  set(KIND.skin, C.skin, day); g.band(backN, TERRACE.d1, 5.6, TERRACE.d1 + 0.2, TERRACE.y + 1.2, { v0: 0, v1: 9 });
}

// ---- material -----------------------------------------------------------------------------------------------
export function bowlMaterial(shared, { crowd = 1, fine = false, skin = 0 } = {}) {
  return stadiumMaterial(shared, {
    side: THREE.DoubleSide, uniforms: { uCrowd: { value: crowd } }, defines: { SKIN: skin, ...(fine && { FINE: '' }) },
    vertex: /* glsl */`
      attribute vec4 aColor, aLight;
      varying vec3 vPos, vNor, vColor; varying vec2 vUv; varying vec4 vLight; varying float vSort;
      void main() {
        vPos = position; vNor = normal; vColor = aColor.rgb * aColor.rgb; vUv = uv; vLight = aLight; vSort = aColor.a * 255.;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragment: /* glsl */`
      ${LIGHT_GLSL}${PLAN_GLSL}${NOISE_GLSL}
      uniform float uCrowd;
      varying vec3 vPos, vNor, vColor; varying vec2 vUv; varying vec4 vLight; varying float vSort;
      /** People standing side by side, seen from afar against a light: x along the row, y up from their feet, both in metres. w: width of a pixel. */
      float folk(float x, float y, float id, float share, float w) {
        float slot = floor(x / .62), h = hash1(slot * 3.1 + id * 7.7), px = (fract(x / .62) - .5) * .62 + (h - .5) * .24, top = 1.52 + .24 * fract(h * 13.); w = .02 + w * .6;
        return step(h, share) * max(smoothstep(.13 + w, .13 - w, length(vec2(px, (y - top) * .85))), smoothstep(.25 + w, .25 - w, abs(px) + .17 * smoothstep(top - .36, top - .12, y)) * smoothstep(top - .06, top - .16, y));
      }
      /** One lit figure of seven strokes, c from 0 to 1. */
      float figure(vec2 c, int n) {
        int m = n == 0 ? 63 : n == 1 ? 6 : n == 2 ? 91 : n == 3 ? 79 : n == 4 ? 102 : n == 5 ? 109 : n == 6 ? 125 : n == 7 ? 7 : n == 8 ? 127 : 111; vec2 p = c - .5, a = abs(p);
        int up = p.x > 0. ? (p.y > 0. ? 1 : 2) : (p.y > 0. ? 5 : 4), lie = a.y < .2 ? 6 : p.y > 0. ? 0 : 3; float y = a.y < .2 ? a.y : abs(a.y - .43);
        return max(step(abs(a.x - .27), .085) * step(a.y, .47) * float((m >> up) & 1), step(a.x, .33) * step(y, .07) * float((m >> lie) & 1));
      }
      #ifdef FINE
      /** Somebody standing behind glass, p in metres from the point between his feet: how much of the point he covers. */
      float person(vec2 p, float s) { float w = .03; p.y /= .92 + .14 * s; float head = smoothstep(.115 + w, .115 - w, length((p - vec2(0., 1.63)) * vec2(1.15, 1.))), body = smoothstep(.23 + w, .23 - w, abs(p.x) + .10 * smoothstep(1.30, 1.52, p.y)) * smoothstep(1.52, 1.44, p.y); return max(head, body); }
      /** A lit room behind the wall: p on the glass (metres, x from the middle), v the way the eye looks into it. */
      vec3 room(vec2 p, vec3 v, vec3 size, float id, vec3 lamp, float bar) {
        float z = size.z / v.z, side = max(0., size.x - (v.x < 0. ? -p.x : p.x)) / max(abs(v.x), .001), up = max(0., v.y < 0. ? p.y : size.y - p.y) / max(abs(v.y), .001), t = min(z, min(side, up)); vec3 q = vec3(p, 0.) + v * t, c;
        if (t == z) { float tv = step(abs(q.x - .9 * (hash1(id) - .5)), .85) * step(abs(q.y - 1.72), .48); c = mix(lamp * (.30 + .10 * step(.5, fract(q.x * .8 + id))), mix(vec3(.16, .42, .12), vec3(.5, .55, .7), hash1(floor(uTime * .45) + id)) * 1.3, tv * step(.3, hash1(id * 3.3)) * step(.1, bar)); }
        else if (t == side) c = lamp * .34 * (.6 + .4 * q.y / size.y); else if (v.y > 0.) c = lamp * (.35 + 2.2 * smoothstep(.12, .06, abs(abs(q.x) - size.x * .5)) * step(.4, fract(q.z * .8))); else c = lamp * .16;
        c *= 1. - .35 * q.z / size.z;
        for (float k = 1.; k > -.5; k--) {
          vec3 at = vec3(p, 0.) + v * ((.7 + k * 1.5) / v.z); float slot = floor(at.x / .72), h = hash1(slot * 3.1 + id * 7.7 + k * 19.), in_ = step(abs((slot + .5) * .72), size.x - .4) * step(.42, h); vec2 b = vec2(at.x - (slot + .5 + .3 * (h - .7)) * .72, at.y);
          vec3 cloth = h > .85 ? vec3(.34, .33, .31) : mix(vec3(.10, .09, .10), vColor + .05, step(.62, h)); c = mix(c, mix(cloth, vec3(.34, .22, .16) * (.4 + h), step(1.5, b.y)) * lamp * (.9 - .25 * k), person(b, h) * in_);
        }
        float top = p.y + v.y * .3 / v.z; return mix(c, lamp * vec3(.12, .08, .06) + lamp * .5 * smoothstep(.05, .0, abs(top - bar + .03)), step(top, bar));
      }
      #endif
      void main() {
        vec3 n = normalize(vNor) * (gl_FrontFacing ? 1. : -1.), col = vColor, glow = vec3(0);
        vec2 w = fwidth(vUv); float ao = 1., far = clamp(w.x * 1.5, 0., 1.);
        vec4 light = vLight; int vKind = int(vSort + .5);
        #ifdef FINE
          // which way the eye looks, in the axes of the wall: along it, up, and into it
          vec3 along = dFdx(vPos) * sign(dFdx(vUv.x)) + dFdy(vPos) * sign(dFdy(vUv.x)); along.y = 0.; vec3 eye = normalize(vPos - cameraPosition), across = normalize(vec3(n.z, 0., -n.x) + 1e-5); across *= sign(dot(across, along) + 1e-9); vec3 into = vec3(dot(eye, across), eye.y, max(.04, -dot(eye, n)));
          float stain = vKind == ${KIND.plain} || vKind == ${KIND.skin} || vKind == ${KIND.deck} ? 1. - .30 * smoothstep(.45, .95, vnoise(vec2(dot(vPos.xz, across.xz) * 1.9, vPos.y * .22)) * vnoise(vPos.xz * .31 + 7.) * 2.1) : 1.; col *= stain;
        #endif
        if (vKind == ${KIND.seat}) {
          if (gl_FrontFacing) {
            float f = abs(fract(vUv.x) - .5), v = vUv.y, id = floor(vUv.x);
            float edge = mix(smoothstep(.445 + w.x, .445 - w.x, f + .10 * smoothstep(.86, 1., v)), .86, clamp(w.x * 2.2 - .35, 0., 1.));
            float back = smoothstep(.45, .53, v), pan = smoothstep(.36, .40, v) * (1. - back);
            col *= mix(.86 + .22 * hash1(id + floor(vPos.y * 7.)), 1., far);
            ao = edge * (back * mix(.72, 1.05, v) + pan * .5) + .10;
            ao *= mix(1., .62, uCrowd);                      // people in front take a good part of the light
          } else { col = mix(col, vec3(.05), .55); ao = .35 + .5 * vUv.y; light.x *= .6; light.w *= .5; }
        } else if (vKind == ${KIND.tread}) {
          float nose = smoothstep(.0, .02, vUv.y) * smoothstep(.09, .07, vUv.y);
          col *= .82 + .3 * vnoise(vPos.xz * 1.7) + nose * .35 * (1. - far); ao = mix(1., .42, smoothstep(.25, .85, vUv.y)) * mix(1., .7, uCrowd);
        } else if (vKind == ${KIND.aisle}) {
          float s = fract(vUv.y), k = clamp(w.y * 1.6 - .2, 0., 1.);
          float riser = smoothstep(.62 - w.y, .62 + w.y, s), nose = smoothstep(.50 - w.y, .50 + w.y, s) * (1. - riser);
          col = mix(col * 1.15, vec3(.62, .47, .10), nose * .75 * (1. - k)); ao = mix(1. - .5 * riser, .84, k);
          col *= .85 + .25 * vnoise(vPos.xz * 2.3);
          float rail = smoothstep(.03 + w.x, .03, abs(vUv.x - .5)); col = mix(col, vec3(.05), rail * .55 * (1. - far));
        } else if (vKind == ${KIND.soffit}) {
          float joint = stripe(vUv.x / 2.6, 0., .025, w.x / 2.6);
          col *= .9 - .5 * joint;
          vec2 c = vec2((fract(vUv.x / 5.2) - .5) * 5.2, vUv.y - 2.); float r = length(c), a = max(w.x, w.y);
          float lamp = smoothstep(.34 + a, .34 - a, r) * min(1., .34 / a);
          glow += vec3(1., .86, .66) * lamp * mix(1.2, 9., uDark);
          c.y = vUv.y - 5.4; lamp = smoothstep(.24 + a, .24 - a, length(c)) * min(1., .24 / a); glow += vec3(1., .86, .66) * lamp * mix(.8, 5., uDark);
        } else if (vKind == ${KIND.metal}) {
          col *= 1. - .35 * stripe(vUv.x / 2.62, 0., .012, w.x / 2.62);
        } else if (vKind == ${KIND.shops}) {
          // food, shirts and a sign over each of them; people stand in front and wait
          float cell = vUv.x / 5.24, id = floor(cell), x = (fract(cell) - .5) * 5.24, y = vUv.y, r = hash1(id * 1.7 + floor(vPos.y / 9.)), open = smoothstep(2.35, 2.25, abs(x));
          vec3 tint = mix(vec3(1., .70, .40), vec3(1., .86, .66), r), sign = r < .25 ? vec3(1., .24, .10) : r < .5 ? vec3(1., .72, .18) : r < .7 ? vec3(.30, .62, 1.) : vec3(1., .93, .80);
          vec3 inside = tint * (.16 + .55 * r * vnoise(vec2(vUv.x * 1.9, y * 4.)) * smoothstep(2.6, 1.2, y)); inside = mix(inside, sign * (.35 + .65 * step(.42, vnoise(vec2(vUv.x * 5., id)))), smoothstep(2.62, 2.68, y) * smoothstep(3.45, 3.39, y) * smoothstep(1.9, 1.8, abs(x)));
          glow += inside * open * (1. - .88 * folk(vUv.x, y, id, .62, w.x)) * mix(.12, .85, uDark); col *= mix(1., .35, open);
        } else if (vKind == ${KIND.suite}) {
          // private boxes: a room behind every pane, some dark, some full of light
          float cell = vUv.x / 5.24, id = floor(cell), x = (fract(cell) - .5) * 5.24, r = hash1(id * 2.3 + floor(vPos.y / 3.) * 7.1), y = vUv.y, frame = max(smoothstep(2.50 - w.x, 2.50 + w.x, abs(x)), stripe(vUv.x / 1.31, 0., .03, w.x / 1.31));
          vec3 lamp = mix(vec3(1., .66, .36), vec3(1., .88, .70), hash1(id * 5.1)) * (r < .22 ? .06 : .12 + .88 * r * r), inside = lamp * (.35 + .65 * smoothstep(.6, 2.6, y)) * mix(.30, 1., smoothstep(.75, 1.05, y));
          if (r > .55) inside = mix(inside, mix(vec3(.10, .34, .08), vec3(.30, .42, .70), hash1(floor(uTime * .45) + id)), step(abs(x - 1.2 * (hash1(id) - .5)), .7) * step(abs(y - 1.95), .36));      // the game on a screen at the back
          inside *= 1. - .82 * folk(vUv.x, y - .12, id, .5, w.x);
          #ifdef FINE
            inside = mix(room(vec2(x, y), into, vec3(2.6, 2.6, 4.2), id + floor(vPos.y / 3.) * 31., lamp, .82) * 1.25, inside, clamp(w.x * 2.5 - .5, 0., 1.)); inside += uSky * .05 * pow(1. - into.z, 4.);
          #endif
          glow += inside * (1. - frame * .85) * mix(.16, .52, uDark); col = mix(vec3(.02, .03, .04), col, frame);
        } else if (vKind == ${KIND.mouth}) {
          // the way out: a painted passage with a light along the ceiling
          vec3 lamp = vec3(1., .82, .56); float y = vUv.y / 2.55; vec3 inside = lamp * (.16 + .30 * smoothstep(.15, .95, y) + .7 * smoothstep(.90, .94, y) * step(abs(vUv.x), 1.)) * (1. - .45 * smoothstep(.3, 1.4, abs(vUv.x)));
          #ifdef FINE
            inside = mix(room(vUv, into, vec3(1.45, 2.55, 6.5), floor(dot(vPos.xz, vec2(.31, .17))), lamp * .8, 0.), inside, clamp(w.x * 3. - .5, 0., 1.));
          #endif
          glow += inside * (1. - .85 * folk(vUv.x + 9., vUv.y, floor(dot(vPos.xz, vec2(.31, .17))), .5, w.x)) * mix(.30, .52, uDark); col *= .05;
        } else if (vKind == ${KIND.sign}) {
          // the number of the block over the way out
          vec2 q = vec2(vUv.x / .30 + 1.5, (vUv.y - .10) / .42); float place = floor(q.x), id = floor(dot(vPos.xz, vec2(.31, .17)) * .4); int n = place < .5 ? 1 + int(vPos.y > 14.) : int(hash1(id + place * 3.) * 9.99);
          glow += vec3(1., .93, .78) * figure(vec2(fract(q.x), q.y), n) * step(0., q.x) * step(q.x, 3.) * step(0., q.y) * step(q.y, 1.) * mix(.35, .75, uDark);
        } else if (vKind == ${KIND.cloth}) {
          // stretched cloth: seams, soft folds toward the masts, the sky and the lamps shining through it
          float seam = stripe(vUv.x * 4. + .5, .49, .51, w.x * 4.), pull = .5 + .5 * sin(vUv.x * 50.) ; col *= .86 + .10 * pull * smoothstep(1.2, 0., abs(vUv.y - 2.)) - .22 * seam; glow += col * (uSun * .085 + uSky * .10 + vec3(.10, .12, .16) * uDark) * (gl_FrontFacing ? 1. : .6);
        } else if (vKind == ${KIND.canopy}) {
          // under the roof: girders with their braces, boards between them, a lamp here and there, and the light of the floodlights, which dies away from the front edge (v 40) to the back
          float u = vUv.x / 5.24, x = abs(fract(u) - .5), a = w.x / 5.24, fold = abs(fract(vUv.y / 9.) - .5) * 2.;
          float girder = smoothstep(.445 - a, .445 + a, x), hem = smoothstep(.36, .445, x) * (1. - girder), brace = smoothstep(.026 + a, .026 - a, abs(x - .02 - .42 * fold)) * min(1., .026 / a), board = stripe(vUv.y / .7, 0., .2, w.y / .7), purlin = stripe(vUv.y / 9., 0., .04, w.y / 9.);
          col *= (.82 - .34 * board) * (1. - .45 * hem) * mix(1., 1.35, max(girder, .7 * max(brace, purlin))); float v = vUv.y / 40.; light.z = .012 + .20 * v * v * v * v; light.y *= .35 + .65 * v;
          vec2 q = vec2((fract(u) - .5) * 5.24, (fract(vUv.y / 13.3) - .5) * 13.3); float b = max(w.x, w.y); glow += vec3(1., .86, .66) * smoothstep(.26 + b, .26 - b, length(q)) * min(1., .26 / b) * 2.4 * uDark;
        } else if (vKind == ${KIND.door}) {
          float x = abs(vUv.x - .5) * 2., y = vUv.y;
          col = mix(col * .18, vec3(.02), smoothstep(0., .5, y)) ;
          glow += vec3(1., .80, .52) * (smoothstep(.70, .98, y) * .16 + smoothstep(.93, .95, y) * .5 * step(x, .7)) * mix(.6, 1.1, uDark); ao = .6;
        } else if (vKind == ${KIND.skin}) {
          #if SKIN == 0
            float fin = stripe(vUv.x / .88, 0., .34, w.x / .88); col *= mix(.34, 1., fin); glow += vec3(1., .80, .55) * (1. - fin) * .05 * uDark;
          #elif SKIN == 1
            vec2 c = vec2(fract(vUv.x / 6.) * 6. - 3., fract(vUv.y / 11.) * 11.); float arch = smoothstep(.12, -.12, max(abs(c.x) - 1.9, length(vec2(c.x, max(0., c.y - 6.4))) - 1.9)) * step(1., c.y), course = stripe(vUv.y / .24, 0., .14, w.y / .24) + .5 * stripe(vUv.y / 11., 0., .05, w.y / 11.);
            col *= (1. - .22 * course) * mix(1., .22, arch); glow += vec3(1., .74, .44) * arch * .16 * uDark;
          #else
            float block = max(stripe(vUv.y / 1.6, 0., .025, w.y / 1.6), stripe(vUv.x / 3.2 + .5 * floor(mod(vUv.y / 1.6, 2.)), 0., .013, w.x / 3.2)); col *= 1. - .5 * block; col *= .9 + .2 * hash2(floor(vec2(vUv.x / 3.2 + .5 * floor(mod(vUv.y / 1.6, 2.)), vUv.y / 1.6)));
          #endif
        } else if (vKind == ${KIND.deck}) {
          col *= .8 + .35 * vnoise(vPos.xz * .9);
        } else col *= .86 + .22 * vnoise(vPos.xz * .6 + vPos.y * .8);

        vec3 e = bakedLight(light, vPos.y);
        float nl = dot(n, uSunDir);
        if (nl > 0. && uSun.x > 0.) e += uSun * nl * sunReach(vPos + n * .05, uSunDir);
        gl_FragColor = vec4(col * ao * e * RECIPROCAL_PI + glow, 1.);
        ${FRAGMENT_END}
      }`,
  });
}

/** Flags on poles along the terrace and pennants around the rim, moving in the wind: one draw call, bent by the vertex shader. */
export function createFlags({ shared, colors, quality, look }) {
  const g = new Geo(), n = quality === 'low' ? 5 : 9, at = {}, flag = (b, d, y, w, h, color, second, phase, point) => {
    plan(b, d, at); const tx = -at.nz, tz = at.nx; for (let i = 0; i < n; i++) { const a = i / n, c = (i + 1) / n, taper = (u) => (point ? 1 - u * 0.96 : 1), q = (u, v) => [at.x + tx * w * u, y - h / 2 + (v - 0.5) * h * taper(u), at.z + tz * w * u]; g.kind = Math.round(phase * 7) % 256; g.light = [w / 8, 0, 0, 0]; g.color(i / n > 0.66 && !point ? second : color); g.quad(q(a, 0), q(c, 0), q(c, 1), q(a, 1), a, 0, c, 1); }
  }, pole = (b, d, y0, y1) => { plan(b, d, at); g.kind = 0; g.light = [0, 0, 0, 0]; g.color(new THREE.Color('#c9ced2')); g.bar([at.x, y0, at.z], [at.x, y1, at.z], 0.07, 4, 0.04); };
  for (let k = 9; k <= 15; k += 0.5) if (Math.abs(k - 12) > 1.9) { const y = TERRACE.y; pole(k, TERRACE.d1 - 1.2, y, y + 11); flag(k, TERRACE.d1 - 1.2, y + 10.9, 3.9, 2.4, k % 1 ? colors.primary : colors.secondary, k % 1 ? colors.accent : colors.primary, k * 1.7 + 1); }
  const [d, y] = look.roof === 'none' ? [62.4, UPPER.y1 + 2.4] : [ROOF.d0 + 0.4, ROOF.y0 + 1.6];
  if (look.roof !== 'crown' && look.roof !== 'sail') for (let b = NORTH.to + 0.4; b < NORTH.from + BAYS; b += look.roof === 'none' ? 0.5 : 1) { pole(b, d, y - 0.4, y + 4.4); flag(b, d, y + 4.3, 3.2, 1.3, Math.round(b * 2) % 4 < 2 ? colors.accent : colors.primary, colors.secondary, b * 2.3 + 1, true); }
  const mesh = new THREE.Mesh(g.build(), stadiumMaterial(shared, {
    side: THREE.DoubleSide,
    vertex: /* glsl */`
      attribute vec4 aColor, aLight; varying vec3 vColor, vNor; uniform float uTime;
      void main() {
        vec3 p = position; float wide = aLight.x * 8., u = uv.x * step(.01, wide), t = uTime * 5.2 + aColor.a * 255. * .7, wave = sin(u * 7.5 - t) * .5 + sin(u * 4.1 - t * .63) * .5, slope = cos(u * 7.5 - t) * .5 + cos(u * 4.1 - t * .63) * .3;
        p += normal * wave * u * wide * .17; p.y -= u * u * wide * (.13 + .06 * sin(uTime * .8 + aColor.a * 40.)); vColor = aColor.rgb * aColor.rgb * (.86 + .22 * slope * u); vNor = normalize(normal + vec3(slope * .5 * u));
        vec4 mvPosition = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragment: /* glsl */`${LIGHT_GLSL} varying vec3 vColor, vNor;
      void main() { vec3 n = normalize(vNor); gl_FragColor = vec4(vColor * (uSky * .7 + uSpill * 1.1 + uHouse * .1 + uSun * (.25 + .6 * abs(dot(n, uSunDir)))) * RECIPROCAL_PI, 1.); ${FRAGMENT_END} }`,
  }));
  mesh.name = 'flags'; mesh.frustumCulled = false; return mesh;
}
