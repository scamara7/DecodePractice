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

export const KIND = { plain: 0, seat: 1, tread: 2, aisle: 3, soffit: 4, metal: 5, shops: 6, door: 7, skin: 8, deck: 9, suite: 10 };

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

export function buildBowl({ quality, colors }) {
  const g = new Geo(), fine = quality === 'high' || quality === 'ultra';
  const C = {
    concrete: new THREE.Color(0.36, 0.355, 0.34), dark: new THREE.Color(0.052, 0.056, 0.064), steel: new THREE.Color(0.12, 0.125, 0.135), white: new THREE.Color(0.62, 0.63, 0.64),
    seat: colors.seat, club: colors.club, primary: colors.primary, accent: colors.accent, secondary: colors.secondary, warm: new THREE.Color(0.5, 0.42, 0.33), pad: colors.primary.clone().multiplyScalar(0.75),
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
      const seatColor = t === CLUB ? C.club : C.seat;
      for (let r = 0; r < count; r++) {
        if (t === LOWER && bay === TUNNEL.bay && t.y[r + 1] < TUNNEL.top) continue;
        const d = t.d[r], y = t.y[r], back = backDepth(t, r);
        set(KIND.tread, C.concrete, lit(d + 0.35, y + 0.5, 0, 1, open, 0.62));
        g.band(whole, d, y, back + 0.13, y);
        const s = rowSpan(t, r, bay); if (!s) continue;
        const across = n === 1 ? [s.b0, s.b1] : [s.b0, ...whole.slice(1, -1).filter((b) => b > s.b0 && b < s.b1), s.b1];
        set(KIND.seat, seatColor, lit(back, y + 0.7, -0.92, 0.4, open));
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
      const hiddenTunnel = false;
      for (const [r0, r1] of cuts) for (let r = r0; r < r1;) {
        const e = Math.min(r1, r + (fine ? 4 : 10)), d0 = t.d[r], d1 = t.d[e], y0 = t.y[r] + 0.03, y1 = t.y[e] + 0.03;
        const c0 = arc(b, d0), c1 = arc(b, d1), h = AISLE / 2;
        plan(bayAtArc(c0 - h, d0, b), d0, A); const p0 = [A.x, y0, A.z]; plan(bayAtArc(c0 + h, d0, b), d0, A); const p1 = [A.x, y0, A.z];
        plan(bayAtArc(c1 + h, d1, b), d1, A); const p2 = [A.x, y1, A.z]; plan(bayAtArc(c1 - h, d1, b), d1, A); const p3 = [A.x, y1, A.z];
        set(KIND.aisle, C.concrete, lit((d0 + d1) / 2, (y0 + y1) / 2 + 0.5, -0.4, 0.9, open, 0.92));
        if (!hiddenTunnel) g.quad(p0, p1, p2, p3, 0, r * 2, 1, e * 2);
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

  roof(g, cover, C, lit, set);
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
  set(KIND.plain, C.concrete, front);
  g.quad(at(-w, d0, y0), at(-half, d0, y0), at(-half, d0, top), at(-w, d0, top));
  g.quad(at(half, d0, y0), at(w, d0, y0), at(w, d0, top), at(half, d0, top));
  g.quad(at(-half, d0, y0 + height - 0.35), at(half, d0, y0 + height - 0.35), at(half, d0, top), at(-half, d0, top));
  set(KIND.door, C.warm, front);
  g.quad(at(-half, d0 + 0.02, y0), at(half, d0 + 0.02, y0), at(half, d0 + 0.02, y0 + height), at(-half, d0 + 0.02, y0 + height));
  set(KIND.plain, C.concrete, side);
  g.quad(at(-w, d0, top), at(w, d0, top), at(w, d1 + 0.1, top), at(-w, d1 + 0.1, top));
  g.quad(at(-w, d1, y0), at(-w, d0, y0), at(-w, d0, top), at(-w, d1, top));
  g.quad(at(w, d0, y0), at(w, d1, y0), at(w, d1, top), at(w, d0, top));
}

/** The canopy over the upper deck: a thin wing with a deep front edge that carries the floodlights. */
function roof(g, cover, C, lit, set) {
  const R = ROOF, front = R.d0 - 0.4;
  set(KIND.metal, C.white, [0.05, 0.32, 0, 0.16]); g.band(cover, R.d1, R.y1, front, R.y0, { v0: 0, v1: 40 });
  set(KIND.metal, C.white, lit(front - 0.4, R.y0 + 0.6, -1, 0)); g.band(cover, front, R.y0, front, R.y0 + 1.5);
  set(KIND.metal, C.concrete, [0.9, 0, 0, 0.02]); g.band(cover, front, R.y0 + 1.5, R.d1, R.y1 + 1.3, { v0: 0, v1: 40 });
  // ribs under the wing, one per bay, so the underside is not a blank sheet
  for (let k = Math.ceil(cover[0]); k <= cover[cover.length - 1]; k++) {
    plan(k + 0.5, front + 0.6, A); const a = [A.x, R.y0 - 0.55, A.z]; plan(k + 0.5, R.d1 - 1, A);
    set(KIND.plain, C.white, [0.05, 0.5, 0.03, 0.2]); g.bar(a, [A.x, R.y1 - 0.9, A.z], 0.22, 3);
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
    set(KIND.skin, C.white, [1, 0, 0, 0]);
    plate(b, side, [[CONCOURSE.d1 + 0.4, CONCOURSE.y], [CONCOURSE.d1 + 0.4, FASCIA.club.y0], [FASCIA.club.d, FASCIA.club.y0], [FASCIA.club.d, FASCIA.club.y1],
      ...profile(CLUB, CLUB.rows), [GLASS.d, CLUB.y1], [GLASS.d, FASCIA.upper.y0], [FASCIA.upper.d, FASCIA.upper.y0], [FASCIA.upper.d, FASCIA.upper.y1],
      ...profile(UPPER, n), [dn, yn + 1.15], [61.5, yn + 1.15], [60, 0], [CONCOURSE.d1 + 0.4, 0]]);
  }
  for (const [b, side] of [[SOUTH_BOARD.to, -1], [SOUTH_BOARD.from, 1]]) {
    set(KIND.skin, C.white, [1, 0, 0, 0]);
    plate(b, side, [[FASCIA.upper.d, FASCIA.upper.y1], ...profile(UPPER, UPPER.rows), [UPPER.d1, UPPER.y1 + 1.15], [61.5, UPPER.y1 + 1.15], [61.5, FASCIA.upper.y1]]);
  }
}

/** What the building shows to the city: a glazed foot, a finned skin leaning outward, the back of the terrace. */
function outside(g, cover, north, C, lit, set) {
  const back = cover.slice().reverse(), backN = north.slice().reverse(), day = [0.62, 0.3, 0, 0.12];
  set(KIND.shops, C.warm, day); g.band(back, 59.4, 0, 59.4, 6.2, { v0: 0, v1: 6.2 });
  set(KIND.metal, C.white, day); g.band(back, 59.4, 6.2, 61.2, 6.2); g.band(back, 61.2, 6.2, 61.2, 7.2);
  set(KIND.skin, C.white, day); g.band(back, 61.2, 7.2, ROOF.d1 - 0.4, ROOF.y1 - 2.4, { v0: 0, v1: 40 });
  set(KIND.shops, C.warm, day); g.band(backN, TERRACE.d1 - 1, 0, TERRACE.d1 - 1, 5.6, { v0: 0, v1: 5.6 });
  set(KIND.skin, C.white, day); g.band(backN, TERRACE.d1, 5.6, TERRACE.d1 + 0.2, TERRACE.y + 1.2, { v0: 0, v1: 9 });
}

// ---- material -----------------------------------------------------------------------------------------------
export function bowlMaterial(shared, { crowd = 1 } = {}) {
  return stadiumMaterial(shared, {
    side: THREE.DoubleSide, uniforms: { uCrowd: { value: crowd } },
    vertex: /* glsl */`
      attribute vec4 aColor, aLight;
      varying vec3 vPos, vNor, vColor; varying vec2 vUv; varying vec4 vLight; varying float vWhat;
      void main() {
        vPos = position; vNor = normal; vColor = aColor.rgb * aColor.rgb; vUv = uv; vLight = aLight; vWhat = aColor.a * 255.;                // a whole number, the same at all corners; not "flat", see athlete-shader.js
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragment: /* glsl */`
      ${LIGHT_GLSL}${PLAN_GLSL}${NOISE_GLSL}
      uniform float uCrowd;
      varying vec3 vPos, vNor, vColor; varying vec2 vUv; varying vec4 vLight; varying float vWhat;
      void main() {
        int vKind = int(vWhat + .5); vec3 n = normalize(vNor) * (gl_FrontFacing ? 1. : -1.), col = vColor, glow = vec3(0);
        vec2 w = fwidth(vUv); float ao = 1., far = clamp(w.x * 1.5, 0., 1.);
        vec4 light = vLight;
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
          float cell = vUv.x / 5.24, id = floor(cell), x = (fract(cell) - .5) * 5.24, h = vUv.y * (vUv.y > 1.01 || w.y > 0. ? 1. : 1.);
          float r = hash1(id * 1.7 + floor(vPos.y / 9.)), top = vUv.y;
          vec3 tint = r < .4 ? vec3(1., .74, .45) : r < .75 ? vec3(1., .86, .68) : vec3(.72, .86, 1.);
          float mullion = stripe(vUv.x / 1.31, 0., .05, w.x / 1.31);
          float open = smoothstep(2.35, 2.25, abs(x)) * (1. - mullion * .7);
          float back = .55 + .45 * vnoise(vec2(vUv.x * 1.3, top * 5.));
          glow += tint * open * back * (r < .9 ? 1. : .15) * mix(.10, .85, uDark);
          col *= mix(1., .35, open);
        } else if (vKind == ${KIND.suite}) {
          // private boxes: a room behind every pane, some dark, some full of light
          float cell = vUv.x / 5.24, id = floor(cell), x = (fract(cell) - .5) * 5.24, r = hash1(id * 2.3 + floor(vPos.y / 3.) * 7.1), y = vUv.y;
          vec3 room = mix(vec3(1., .76, .48), vec3(1., .90, .74), hash1(id * 5.1)) * (r < .25 ? .10 : .35 + .65 * r) * (.45 + .55 * smoothstep(.2, 2.6, y));
          room *= mix(.30, 1., smoothstep(.75, 1.05, y));            // a counter with stools in front of the room
          float frame = max(smoothstep(2.50 - w.x, 2.50 + w.x, abs(x)), stripe(vUv.x / 1.31, 0., .03, w.x / 1.31));
          glow += room * (1. - frame * .85) * mix(.16, .62, uDark); col = mix(vec3(.02, .03, .04), col, frame);
        } else if (vKind == ${KIND.door}) {
          float x = abs(vUv.x - .5) * 2., y = vUv.y;
          col = mix(col * .18, vec3(.02), smoothstep(0., .5, y)) ;
          glow += vec3(1., .80, .52) * (smoothstep(.70, .98, y) * .16 + smoothstep(.93, .95, y) * .5 * step(x, .7)) * mix(.6, 1.1, uDark); ao = .6;
        } else if (vKind == ${KIND.skin}) {
          float fin = stripe(vUv.x / .88, 0., .34, w.x / .88);
          col *= mix(.34, 1., fin) * (.92 + .16 * vnoise(vUv * .35));
          glow += vec3(1., .80, .55) * (1. - fin) * .05 * uDark;
        } else if (vKind == ${KIND.deck}) {
          col *= .8 + .35 * vnoise(vPos.xz * .9);
        } else col *= .86 + .22 * vnoise(vPos.xz * .6 + vPos.y * .8);

        vec3 e = bakedLight(light);
        float nl = dot(n, uSunDir);
        if (nl > 0. && uSun.x > 0.) e += uSun * nl * sunReach(vPos + n * .05, uSunDir);
        gl_FragColor = vec4(col * ao * e * RECIPROCAL_PI + glow, 1.);
        ${FRAGMENT_END}
      }`,
  });
}
