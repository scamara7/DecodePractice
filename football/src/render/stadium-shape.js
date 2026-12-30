// The shape of the stadium as pure numbers: plan curve, seating tiers, bays, openings. No three.js in here, so
// the bowl, the crowd, the roof and the lighting all read one truth and can never drift apart.
//
// Plan coordinates (b, d): b runs around the building in bays, 0..48, starting at midfield on the +x side and
// going toward +z (12 = middle of the +z end, 24 = midfield on the -x side, 36 = middle of the -z end).
// d is metres straight out from the field wall. Bay centres sit on whole numbers, aisles on the halves, so no
// aisle ever runs up the 50-yard line.

export const BAYS = 48;
export const WALL = { A: 38, B: 65, N: 4.6 };      // half width, half length and squareness of the field wall
const D_REF = 22;                                  // bays are equally wide at this depth
const SUB = 64;                                    // table entries per bay
const COUNT = BAYS * SUB;

// ---- plan curve ---------------------------------------------------------------------------------------------
// tables indexed by b * SUB: wall point, outward normal, wall arc length and accumulated turn of the normal
const X = new Float64Array(COUNT + 1), Z = new Float64Array(COUNT + 1), NX = new Float64Array(COUNT + 1), NZ = new Float64Array(COUNT + 1);
const LEN = new Float64Array(COUNT + 1), TURN = new Float64Array(COUNT + 1);

(function buildPlan() {
  const { A, B, N } = WALL, M = 24000;
  const px = new Float64Array(M + 1), pz = new Float64Array(M + 1), nx = new Float64Array(M + 1), nz = new Float64Array(M + 1), s = new Float64Array(M + 1);
  for (let i = 0; i <= M; i++) {
    const t = (i / M) * Math.PI * 2, c = Math.cos(t), k = Math.sin(t);
    const r = Math.pow(Math.pow(Math.abs(c) / A, N) + Math.pow(Math.abs(k) / B, N), -1 / N);
    const x = r * c, z = r * k;
    let gx = Math.sign(x) * Math.pow(Math.abs(x) / A, N - 1) / A, gz = Math.sign(z) * Math.pow(Math.abs(z) / B, N - 1) / B;
    const l = Math.hypot(gx, gz); gx /= l; gz /= l;
    px[i] = x; pz[i] = z; nx[i] = gx; nz[i] = gz;
    if (i) s[i] = s[i - 1] + Math.hypot(x + gx * D_REF - px[i - 1] - nx[i - 1] * D_REF, z + gz * D_REF - pz[i - 1] - nz[i - 1] * D_REF);
  }
  const total = s[M];
  for (let i = 0, j = 0; i <= COUNT; i++) {
    const want = (i / COUNT) * total;
    while (j < M - 1 && s[j + 1] < want) j++;
    const f = Math.min(1, (want - s[j]) / (s[j + 1] - s[j] || 1));
    X[i] = px[j] + (px[j + 1] - px[j]) * f; Z[i] = pz[j] + (pz[j + 1] - pz[j]) * f;
    const ax = nx[j] + (nx[j + 1] - nx[j]) * f, az = nz[j] + (nz[j + 1] - nz[j]) * f, l = Math.hypot(ax, az);
    NX[i] = ax / l; NZ[i] = az / l;
    if (i) {
      LEN[i] = LEN[i - 1] + Math.hypot(X[i] - X[i - 1], Z[i] - Z[i - 1]);
      TURN[i] = TURN[i - 1] + Math.asin(Math.max(-1, Math.min(1, NX[i - 1] * NZ[i] - NZ[i - 1] * NX[i])));
    }
  }
})();

const wrapB = (b) => { b %= BAYS; return b < 0 ? b + BAYS : b; };

/** World point (x, z) and outward normal (nx, nz) at bay coordinate b, d metres out from the field wall. */
export function plan(b, d = 0, out = {}) {
  const t = wrapB(b) * SUB, i = Math.min(COUNT - 1, Math.floor(t)), f = t - i;
  let nx = NX[i] + (NX[i + 1] - NX[i]) * f, nz = NZ[i] + (NZ[i + 1] - NZ[i]) * f;
  const l = Math.hypot(nx, nz); nx /= l; nz /= l;
  out.x = X[i] + (X[i + 1] - X[i]) * f + nx * d; out.z = Z[i] + (Z[i + 1] - Z[i]) * f + nz * d;
  out.nx = nx; out.nz = nz;
  return out;
}

/** Arc length around the building at depth d, from b = 0. Works for b outside 0..48 too. */
export function arc(b, d) {
  const lap = Math.floor(b / BAYS), t = (b - lap * BAYS) * SUB, i = Math.min(COUNT - 1, Math.floor(t)), f = t - i;
  const l = LEN[i] + (LEN[i + 1] - LEN[i]) * f, a = TURN[i] + (TURN[i + 1] - TURN[i]) * f;
  return lap * (LEN[COUNT] + d * TURN[COUNT]) + l + d * a;
}

/** Inverse of arc() near a known bay: the b whose arc length at depth d is s. */
export function bayAtArc(s, d, near) {
  const lap = LEN[COUNT] + d * TURN[COUNT], at = (i) => { const k = Math.floor(i / COUNT), j = i - k * COUNT; return k * lap + LEN[j] + d * TURN[j]; };
  let lo = Math.floor((near - 1.5) * SUB), hi = Math.ceil((near + 1.5) * SUB);
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (at(m) < s) lo = m; else hi = m; }
  const a = at(lo); return (lo + (s - a) / (at(hi) - a)) / SUB;
}

/** Signed distance from the field wall, metres: negative on the field side. Also returns the bay coordinate. */
export function wallDistance(x, z, out = {}) {
  // Start from the closest coarse sample, then refine on the segment next to it.
  let best = 1e9, bi = 0;
  for (let i = 0; i < COUNT; i += 32) { const e = (X[i] - x) ** 2 + (Z[i] - z) ** 2; if (e < best) { best = e; bi = i; } }
  for (let step = 16; step; step >>= 1) for (const i of [bi - step, bi + step]) { const j = (i + COUNT) % COUNT, e = (X[j] - x) ** 2 + (Z[j] - z) ** 2; if (e < best) { best = e; bi = j; } }
  const t = (x - X[bi]) * -NZ[bi] + (z - Z[bi]) * NX[bi];
  out.b = wrapB((bi + t / Math.max(1e-6, Math.hypot(X[bi + 1] - X[bi], Z[bi + 1] - Z[bi]))) / SUB);
  out.d = (x - X[bi]) * NX[bi] + (z - Z[bi]) * NZ[bi];
  return out;
}

/** True when a ground point is inside the field wall, with an optional margin in metres. */
export const insideWall = (x, z, margin = 0) =>
  Math.pow(Math.abs(x) / (WALL.A - margin), WALL.N) + Math.pow(Math.abs(z) / (WALL.B - margin), WALL.N) < 1;

// ---- the two ends -------------------------------------------------------------------------------------------
// The +z end is open above the lower bowl: a terrace, the big board and the skyline. The -z end carries the upper
// deck, split by the second board, with the players' tunnel below it.
export const NORTH = { from: 8.5, to: 15.5 };
export const SOUTH_BOARD = { from: 34.5, to: 37.5 };
export const TUNNEL = { bay: 36, half: 3.4, top: 4.1 };
export const inNorth = (bay) => bay > NORTH.from && bay < NORTH.to;
const inSouthBoard = (bay) => bay > SOUTH_BOARD.from && bay < SOUTH_BOARD.to;
/** Bays that carry the canopy, the club level and the suites. */
export const covered = (bay) => !inNorth(wrapB(bay));

// ---- tiers --------------------------------------------------------------------------------------------------
function tier(id, name, d0, y0, rows, tread, riseA, riseB) {
  const d = [], y = [];
  let h = y0;
  for (let r = 0; r <= rows; r++) { d.push(d0 + r * tread); y.push(h); h += riseA + (riseB - riseA) * (r / rows); }
  return { id, name, rows, tread, d, y, d1: d[rows], y1: y[rows] };
}
export const LOWER = tier(0, 'lower', 0.78, 1.45, 38, 0.81, 0.255, 0.40);
export const CLUB = tier(1, 'club', 27.6, 18.3, 10, 0.90, 0.42, 0.46);
export const UPPER = tier(2, 'upper', 32.2, 30.6, 32, 0.79, 0.47, 0.57);
export const TIERS = [LOWER, CLUB, UPPER];

// Faces and floors that more than one module needs. d is depth from the wall, y is height.
export const FASCIA = { club: { d: 27.0, y0: 17.0, y1: 19.15 }, upper: { d: 31.6, y0: 29.15, y1: 31.55 } };
export const GLASS = { d: 36.9, y0: 22.95, y1: 29.0, storeys: 2 };
export const CONCOURSE = { d0: LOWER.d1, d1: 39, y: LOWER.y1 };
export const TERRACE = { d0: LOWER.d1, d1: 50, y: LOWER.y1 };
export const ROOF = { d0: 22, y0: 54.6, d1: 63.5, y1: 50.4 };
export const WALL_TOP = { pad0: 0.04, pad1: 1.28, led0: 1.34, led1: 1.96, cap: 2.02 };

/** How many rows a tier has in a bay. The upper deck steps down toward the open end instead of stopping dead. */
export function rowsIn(t, bay) {
  bay = wrapB(bay);
  if (t === LOWER) return t.rows;
  if (inNorth(bay)) return 0;
  if (t === CLUB) return t.rows;
  if (inSouthBoard(bay)) return 0;
  const off = Math.abs(bay - 12) - 3.5;              // bays away from the edge of the opening
  return off < 1 ? 14 : off < 2 ? 20 : off < 3 ? 26 : t.rows;
}

// ---- openings in the seating --------------------------------------------------------------------------------
export const AISLE = 1.24;                          // metres
const SEAT = 0.505;

/** Vomitories: a dark doorway in the middle of an aisle, with the rows above it cut back. */
export const PORTALS = (() => {
  const list = [], height = 2.55, half = 1.45;
  const add = (t, b, row) => { let r = row; while (r < t.rows && t.y[r] < t.y[row] + height) r++; list.push({ tier: t, b, row, rowEnd: r, half, height }); };
  for (let k = 1; k < BAYS; k += 2) {
    const b = k + 0.5;
    add(LOWER, b, 19);
    if (rowsIn(UPPER, k) >= 20 && rowsIn(UPPER, k + 1) >= 20) add(UPPER, b, 7);
  }
  return list;
})();

const portalAt = new Map();
for (const p of PORTALS) for (let r = p.row; r < p.rowEnd; r++) for (const bay of [p.b - 0.5, p.b + 0.5]) portalAt.set(p.tier.id * 1e6 + r * 100 + bay, p);

/** Depth of the seat (where a person's hips are) and of the seat back in a row. */
export const seatDepth = (t, r) => t.d[r] + t.tread - 0.40;
export const backDepth = (t, r) => t.d[r] + t.tread - 0.13;

const span = { n: 0, a0: 0, a1: 0, b0: 0, b1: 0, pitch: 0, d: 0, y: 0 };
/**
 * The seats of one row in one bay: how many, and the stretch of arc they fill, clear of aisles, doorways and the
 * tunnel. Seat j sits at arc a0 + (j + 0.5) * pitch. Returns a shared object, or null when there are none.
 */
export function rowSpan(t, r, bay) {
  if (r >= rowsIn(t, bay)) return null;
  const d = backDepth(t, r);
  let a0 = arc(bay - 0.5, d) + AISLE / 2, a1 = arc(bay + 0.5, d) - AISLE / 2;
  const p = portalAt.get(t.id * 1e6 + r * 100 + bay);
  if (p) { const c = arc(p.b, d); if (p.b > bay) a1 = Math.min(a1, c - p.half - 0.3); else a0 = Math.max(a0, c + p.half + 0.3); }
  if (t === LOWER && bay === TUNNEL.bay && t.y[r] < TUNNEL.top + 0.5) return null;
  const n = Math.floor((a1 - a0) / SEAT);
  if (n < 1) return null;
  span.n = n; span.a0 = a0; span.a1 = a1; span.pitch = (a1 - a0) / n; span.d = d; span.y = t.y[r];
  span.b0 = bayAtArc(a0, d, bay); span.b1 = bayAtArc(a1, d, bay);
  return span;
}

/** Seats in the building. */
export function capacity() {
  let n = 0;
  for (const t of TIERS) for (let bay = 0; bay < BAYS; bay++) for (let r = 0; r < rowsIn(t, bay); r++) n += rowSpan(t, r, bay)?.n || 0;
  return n;
}

// ---- cameras ------------------------------------------------------------------------------------------------
/** Places a camera can stand without a beam or a fan in the lens. The press box is on the -x side. */
export const CAMERA_SPOTS = {
  broadcast: { x: -(WALL.A + 29), y: 23.6, z: 0 },
  broadcastHigh: { x: -(WALL.A + 29.5), y: 27.8, z: 0 },
  endZoneHigh: { x: 0, y: 20.5, z: -(WALL.B + 28) },
  aerial: { x: -150, y: 120, z: -170 },
};
