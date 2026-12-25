// A small geometry accumulator. The whole building is appended to a handful of these and each becomes one draw
// call. Vertices carry colour + surface kind, a metric uv and four baked light numbers, all packed into bytes.
import * as THREE from 'three';
import { arc, plan } from './stadium-shape.js';

const P = {}, Q = {};

export class Geo {
  constructor() { this.n = 0; this.cap = 4096; this.alloc(this.cap); this.idx = []; this.color(1, 1, 1); this.kind = 0; this.light = [1, 0, 0, 0]; }

  alloc(cap) {
    const grow = (T, k, old) => { const a = new T(cap * k); if (old) a.set(old); return a; };
    this.pos = grow(Float32Array, 3, this.pos); this.nor = grow(Int8Array, 4, this.nor); this.uv = grow(Float32Array, 2, this.uv);
    this.col = grow(Uint8Array, 4, this.col); this.lit = grow(Uint8Array, 4, this.lit); this.cap = cap;
  }

  /** Current colour, linear 0..1, for the vertices that follow. */
  color(r, g, b) {
    if (r && r.isColor) { b = r.b; g = r.g; r = r.r; }
    // stored as square root: 8 bits then resolve dark concrete as finely as bright metal
    this.cr = Math.round(Math.sqrt(Math.min(1, r)) * 255); this.cg = Math.round(Math.sqrt(Math.min(1, g)) * 255); this.cb = Math.round(Math.sqrt(Math.min(1, b)) * 255);
    return this;
  }

  vert(x, y, z, nx, ny, nz, u = 0, v = 0) {
    const i = this.n++;
    if (i >= this.cap) this.alloc(this.cap * 2);
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.nor[i * 4] = Math.round(nx * 127); this.nor[i * 4 + 1] = Math.round(ny * 127); this.nor[i * 4 + 2] = Math.round(nz * 127);
    this.uv[i * 2] = u; this.uv[i * 2 + 1] = v;
    const c = i * 4, l = this.light;
    this.col[c] = this.cr; this.col[c + 1] = this.cg; this.col[c + 2] = this.cb; this.col[c + 3] = this.kind;
    for (let k = 0; k < 4; k++) this.lit[c + k] = Math.max(0, Math.min(255, Math.round(l[k] * 255)));
    return i;
  }

  tri(a, b, c) { this.idx.push(a, b, c); }

  /** Flat quad from four [x, y, z] corners, counter-clockwise seen from the front. uv spans [u0,v0]..[u1,v1]. */
  quad(a, b, c, d, u0 = 0, v0 = 0, u1 = 1, v1 = 1) {
    const ex = b[0] - a[0], ey = b[1] - a[1], ez = b[2] - a[2], fx = d[0] - a[0], fy = d[1] - a[1], fz = d[2] - a[2];
    let nx = ey * fz - ez * fy, ny = ez * fx - ex * fz, nz = ex * fy - ey * fx;
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const i = this.vert(a[0], a[1], a[2], nx, ny, nz, u0, v0);
    this.vert(b[0], b[1], b[2], nx, ny, nz, u1, v0); this.vert(c[0], c[1], c[2], nx, ny, nz, u1, v1); this.vert(d[0], d[1], d[2], nx, ny, nz, u0, v1);
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
    return i;
  }

  /**
   * A band that follows the building: the profile segment (d0,y0)-(d1,y1) swept along the bay coordinates `bs`.
   * Front face: left hand toward increasing b, so (0,1) walls face the field and (1,0) floors face up.
   * u = metres along the building measured at d0 (or a custom range), v = 0 at the first profile point.
   */
  band(bs, d0, y0, d1, y1, { u0 = null, u1 = null, v0 = 0, v1 = 1, lightTop = null } = {}) {
    const dd = d1 - d0, dy = y1 - y0, l = Math.hypot(dd, dy) || 1, nd = -dy / l, ny = dd / l;
    const base = this.light, first = this.n, last = bs.length - 1;
    for (let j = 0; j <= last; j++) {
      const b = bs[j]; plan(b, d0, P); plan(b, d1, Q);
      const u = u0 === null ? arc(b, d0) : u0 + (u1 - u0) * (j / last);
      this.vert(P.x, y0, P.z, P.nx * nd, ny, P.nz * nd, u, v0);
      if (lightTop) this.light = lightTop;
      this.vert(Q.x, y1, Q.z, P.nx * nd, ny, P.nz * nd, u, v1);
      this.light = base;
    }
    for (let j = 0; j < last; j++) { const a = first + j * 2; this.idx.push(a, a + 2, a + 3, a, a + 3, a + 1); }
  }

  /** A vertical plate across the building at one bay coordinate, between profile points. side +1 faces increasing b. */
  plate(b, pts, side = 1) {
    const at = pts.map(([d, y]) => { plan(b, d, P); return [P.x, y, P.z, d]; });
    plan(b, 0, P); const nx = -P.nz * side, nz = P.nx * side, first = this.n;
    for (const p of at) this.vert(p[0], p[1], p[2], nx, 0, nz, p[3], p[1]);
    for (let i = 1; i < at.length - 1; i++) side > 0 ? this.idx.push(first, first + i + 1, first + i) : this.idx.push(first, first + i, first + i + 1);
  }

  /** Axis-aligned or rotated box: centre, half sizes, yaw. Skips the bottom unless asked. */
  box(x, y, z, hx, hy, hz, yaw = 0, bottom = false) {
    const c = Math.cos(yaw), s = Math.sin(yaw), p = (a, b, d) => [x + a * c + d * s, y + b, z - a * s + d * c];
    const w = hx * 2, h = hy * 2, l = hz * 2;
    this.quad(p(-hx, -hy, hz), p(hx, -hy, hz), p(hx, hy, hz), p(-hx, hy, hz), 0, 0, w, h);
    this.quad(p(hx, -hy, -hz), p(-hx, -hy, -hz), p(-hx, hy, -hz), p(hx, hy, -hz), 0, 0, w, h);
    this.quad(p(hx, -hy, hz), p(hx, -hy, -hz), p(hx, hy, -hz), p(hx, hy, hz), 0, 0, l, h);
    this.quad(p(-hx, -hy, -hz), p(-hx, -hy, hz), p(-hx, hy, hz), p(-hx, hy, -hz), 0, 0, l, h);
    this.quad(p(-hx, hy, hz), p(hx, hy, hz), p(hx, hy, -hz), p(-hx, hy, -hz), 0, 0, w, l);
    if (bottom) this.quad(p(-hx, -hy, -hz), p(hx, -hy, -hz), p(hx, -hy, hz), p(-hx, -hy, hz), 0, 0, w, l);
  }

  /** Straight bar between two points with n flat sides. */
  bar(a, b, r, n = 4, r2 = r) {
    let dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2]; const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
    // any vector not parallel to the bar gives the first side
    let ux = Math.abs(dy) > 0.9 ? 1 : 0, uy = Math.abs(dy) > 0.9 ? 0 : 1, uz = 0;
    let px = dy * uz - dz * uy, py = dz * ux - dx * uz, pz = dx * uy - dy * ux; const m = Math.hypot(px, py, pz); px /= m; py /= m; pz /= m;
    const qx = dy * pz - dz * py, qy = dz * px - dx * pz, qz = dx * py - dy * px, first = this.n;
    for (let i = 0; i <= n; i++) {
      const t = (i / n) * Math.PI * 2 + Math.PI / n, c = Math.cos(t), s = Math.sin(t), nx = px * c + qx * s, ny = py * c + qy * s, nz = pz * c + qz * s;
      this.vert(a[0] + nx * r, a[1] + ny * r, a[2] + nz * r, nx, ny, nz, i / n, 0);
      this.vert(b[0] + nx * r2, b[1] + ny * r2, b[2] + nz * r2, nx, ny, nz, i / n, l);
    }
    for (let i = 0; i < n; i++) { const k = first + i * 2; this.idx.push(k, k + 2, k + 3, k, k + 3, k + 1); }
  }

  get triangles() { return this.idx.length / 3; }

  build() {
    const g = new THREE.BufferGeometry(), n = this.n, attr = (T, k, a, norm) => new THREE.BufferAttribute(a.slice(0, n * k), k, norm);
    g.setAttribute('position', attr(0, 3, this.pos, false));
    g.setAttribute('normal', attr(0, 4, this.nor, true));
    g.setAttribute('uv', attr(0, 2, this.uv, false));
    g.setAttribute('aColor', attr(0, 4, this.col, true));
    g.setAttribute('aLight', attr(0, 4, this.lit, true));
    g.setIndex(new THREE.BufferAttribute(n > 65535 ? new Uint32Array(this.idx) : new Uint16Array(this.idx), 1));
    g.computeBoundingSphere();
    return g;
  }
}

/** Evenly spaced bay coordinates from b0 to b1 with n segments. */
export function steps(b0, b1, n) { const a = []; for (let i = 0; i <= n; i++) a.push(b0 + (b1 - b0) * (i / n)); return a; }
