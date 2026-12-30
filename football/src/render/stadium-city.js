// What stands around the stadium and shows over the open end: eight places that cannot be mistaken for one another. Streets of
// buildings with floors, setbacks, plant on the roof and offices lit by the tenant, hills and mountains behind them, trees close
// by, and one thing in every city that people know it by (all of them invented). One mesh, one draw call.
import * as THREE from 'three';
import { FRAGMENT_END, LIGHT_GLSL, NOISE_GLSL, stadiumMaterial } from './stadium-shaders.js';

export const KIND = { glass: 0, stone: 1, bands: 2, plain: 3, leaf: 4, rock: 5, ground: 6, lamp: 7, mill: 8, hall: 9 };

/**
 * towers: how many and how high (metres), where their middle lies (radians off the axis of the field) and how closely they stand;
 * faces: shares of glass, stone, bands, mill; tones of the walls; hills: [height, how jagged, snow from this height, distance],
 * trees: what grows here, landmark: the sign of the city.
 */
const PLACES = {
  POR: { towers: [62, 58, 150, 0.12, 0.34], faces: [5, 4, 3, 1], tones: ['#8f8779', '#a56a4c', '#c4bcab', '#5e6b70', '#74584a'], hills: [70, 0.35, 999, 760], peak: [-0.62, 215, 95], trees: ['fir', 170, 9], green: '#1f3a25', landmark: 'mast' },
  ORL: { towers: [46, 40, 120, -0.18, 0.30], faces: [7, 1, 4, 0], tones: ['#cfd3d3', '#b9c4c9', '#d8cfbe', '#8fa5ae'], hills: [0, 0, 999, 760], trees: ['palm', 84, 13], green: '#3a5a2a', landmark: 'wheel' },
  SAT: { towers: [44, 34, 90, 0.26, 0.42], faces: [2, 6, 3, 2], tones: ['#c9a983', '#b08763', '#d9c6a6', '#9b6e52', '#8a7f74'], hills: [46, 0.7, 999, 740], trees: ['oak', 60, 7], green: '#4d5a30', landmark: 'needle' },
  SLC: { towers: [40, 44, 105, 0.20, 0.24], faces: [4, 4, 3, 1], tones: ['#b8b2a6', '#8e9195', '#c9c3b6', '#6f6a66'], hills: [285, 1.0, 150, 830], trees: ['fir', 60, 8], green: '#2c4030', landmark: 'spires' },
  STL: { towers: [50, 46, 125, 0.34, 0.30], faces: [4, 5, 3, 2], tones: ['#9a5f48', '#b9ad9b', '#7d7a75', '#cdbfa6'], hills: [0, 0, 999, 760], trees: ['oak', 90, 9], green: '#33502c', landmark: 'arches' },
  COL: { towers: [54, 44, 130, -0.10, 0.36], faces: [3, 4, 3, 4], tones: ['#7a4433', '#5d5f63', '#94877a', '#8a4c36', '#3f4347'], hills: [0, 0, 999, 760], trees: ['oak', 50, 7], green: '#3a4a2c', landmark: 'stacks' },
  MEM: { towers: [42, 40, 100, -0.30, 0.34], faces: [2, 7, 2, 2], tones: ['#a7674d', '#c3b294', '#80604e', '#b5a48b'], hills: [0, 0, 999, 760], trees: ['oak', 120, 10], green: '#2f4a28', landmark: 'bridge' },
  SAC: { towers: [40, 38, 112, 0.05, 0.40], faces: [5, 4, 3, 0], tones: ['#d6cab0', '#b7a88d', '#8e979b', '#c9b48a'], hills: [58, 0.5, 999, 800], trees: ['oak', 130, 11], green: '#3f5628', landmark: 'dome' },
};

class City {
  constructor(seed) { this.p = []; this.n = []; this.u = []; this.c = []; this.k = []; this.i = []; this.s = seed; this.col = new THREE.Color(); }
  rnd() { this.s = (this.s * 48271) % 2147483647; return this.s / 2147483647; }
  range(a, b) { return a + (b - a) * this.rnd(); }
  of(list) { return list[Math.floor(this.rnd() * list.length)]; }
  vert(x, y, z, nx, ny, nz, u, v, kind, seed) { this.p.push(x, y, z); this.n.push(nx, ny, nz); this.u.push(u, v); this.c.push(this.col.r, this.col.g, this.col.b); this.k.push(kind, seed); return this.p.length / 3 - 1; }
  /** A block that may be turned: walls carry metres along the wall and up it, so that windows keep their size. */
  block(x, z, w, l, y0, y1, turn, kind, seed, roof = true) {
    const c = Math.cos(turn), s = Math.sin(turn), at = (a, b) => [x + a * c + b * s, z - a * s + b * c], corners = [[-w, -l], [w, -l], [w, l], [-w, l]].map(([a, b]) => at(a / 2, b / 2));
    for (let e = 0; e < 4; e++) { const [ax, az] = corners[e], [bx, bz] = corners[(e + 1) % 4], d = Math.hypot(bx - ax, bz - az), nx = (bz - az) / d, nz = -(bx - ax) / d, i = this.vert(ax, y0, az, nx, 0, nz, 0, y0, kind, seed); this.vert(bx, y0, bz, nx, 0, nz, d, y0, kind, seed); this.vert(bx, y1, bz, nx, 0, nz, d, y1, kind, seed); this.vert(ax, y1, az, nx, 0, nz, 0, y1, kind, seed); this.i.push(i, i + 1, i + 2, i, i + 2, i + 3); }
    if (roof) { const i = this.p.length / 3; for (const [a, b] of corners) this.vert(a, y1, b, 0, 1, 0, a, b, KIND.plain, seed); this.i.push(i, i + 1, i + 2, i, i + 2, i + 3); }
  }
  /** Anything three can build. */
  solid(g, color, kind, seed = 0.5) { this.col.set(color); const base = this.p.length / 3, a = g.attributes; for (let i = 0; i < a.position.count; i++) this.vert(a.position.getX(i), a.position.getY(i), a.position.getZ(i), a.normal.getX(i), a.normal.getY(i), a.normal.getZ(i), a.uv ? a.uv.getX(i) : 0, a.position.getY(i), kind, seed); const n = g.index; if (n) for (let i = 0; i < n.count; i++) this.i.push(base + n.getX(i)); else for (let i = 0; i < a.position.count; i++) this.i.push(base + i); }
  rod(color, a, b, r, r1 = r, sides = 8) { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), g = new THREE.CylinderGeometry(r1, r, d.length(), sides); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize())); g.translate(...A.add(B).multiplyScalar(0.5).toArray()); this.solid(g, color, KIND.plain); }
  beacon(x, y, z, r = 0.9, color = '#ff2a1a') { const g = new THREE.SphereGeometry(r, 6, 4); g.translate(x, y, z); this.solid(g, color, KIND.lamp, this.rnd()); }
  build() { const g = new THREE.BufferGeometry(); for (const [k, a, n] of [['position', this.p, 3], ['normal', this.n, 3], ['uv', this.u, 2], ['color', this.c, 3], ['aKind', this.k, 2]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, n)); g.setIndex(this.i); return g; }
}

/** One building: a foot, a body that steps back once or twice, plant and sometimes a mast on the roof. */
function tower(c, x, z, h, place) {
  const [g, s, b, m] = place.faces, k = c.rnd() * (g + s + b + (h < 45 ? m : 0)), kind = k < g ? KIND.glass : k < g + s ? KIND.stone : k < g + s + b ? KIND.bands : KIND.mill, seed = c.rnd(), turn = (c.rnd() < 0.8 ? 0.16 : -0.5) + (c.rnd() < 0.5 ? Math.PI / 2 : 0);
  let w = c.range(20, 34) * (h > 80 ? 1.1 : 1), l = c.range(18, 32), y = 0; c.col.set(kind === KIND.glass ? c.of(['#4a6272', '#38505e', '#5c7682', '#2f4048', '#6b7f86']) : kind === KIND.mill ? c.of(['#7d4635', '#8d5440', '#6b3e30']) : c.of(place.tones));
  const steps = h > 70 && kind !== KIND.glass ? 2 + (c.rnd() < 0.5) : h > 95 && c.rnd() < 0.5 ? 2 : 1;
  if (h > 55 && c.rnd() < 0.7) c.block(x, z, w * 1.28, l * 1.22, 0, y = c.range(9, 20), turn, kind, seed);
  for (let i = 0; i < steps; i++) { const y1 = i === steps - 1 ? h : y + (h - y) * c.range(0.5, 0.72); c.block(x, z, w, l, y, y1, turn, kind, seed); y = y1; w *= c.range(0.66, 0.84); l *= c.range(0.66, 0.84); }
  // the roof: plant room, tanks, a parapet that catches the light, masts on the tall ones
  const keep = c.col.clone(); c.col.multiplyScalar(0.7); c.block(x + c.range(-2, 2), z, w * 0.62, l * 0.55, h, h + c.range(2.5, 6), turn, KIND.plain, seed); c.col.copy(keep);
  if (h > 90) { if (c.rnd() < 0.45) { c.rod('#8b9094', [x, h, z], [x, h + c.range(14, 34), z], 0.55, 0.12, 5); c.beacon(x, h + 14, z, 0.7); } else c.beacon(x + w * 0.4, h + 1.5, z - l * 0.4, 0.8); if (c.rnd() < 0.3) { c.col.set(c.of(place.tones)).multiplyScalar(1.1); c.block(x, z, w * 0.9, l * 0.9, h, h + c.range(5, 9), turn, KIND.bands, seed, true); } }
}

function hills(c, place) {
  const [high, rough, , far] = place.hills; if (!high && !place.peak) return; const n = 150, rows = 7, base = c.p.length / 3, noise = (x, o) => { let v = 0, a = 1, f = 1; for (let k = 0; k < 5; k++) { const t = x * f + o * 17.3 + k * 5.1, i = Math.floor(t), g = t - i, s = g * g * (3 - 2 * g), hash = (q) => { const e = Math.sin(q * 127.1 + 311.7) * 43758.5453; return e - Math.floor(e); }; v += a * (hash(i) * (1 - s) + hash(i + 1) * s); a *= 0.42 + 0.14 * rough; f *= 2.1; } return v / 1.75; };
  c.col.set(place.green);
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= n; i++) {
    const a = (i / n - 0.5) * 3.5, up = j / rows, ridge = Math.max(0, noise(a * 4.2 + 7, 1) - 0.18) * 1.25; let h = high * (0.35 + 0.65 * ridge) * (0.8 + 0.2 * Math.cos(a * 1.4));
    if (place.peak) { const [at, top, wide] = place.peak, d = Math.abs(a - at) * far / wide; h = Math.max(h, top * Math.exp(-d * 1.15) * (1 - 0.05 * Math.sin(a * 160)) - 14); }    // one old volcano that stands alone
    const fold = (noise(a * 26 + j * 3.1, 3) - 0.5) * (1 - up) * 46 * (0.4 + rough), r = far - (1 - up) * 210 + fold; c.vert(Math.sin(a) * r, h * Math.pow(up, 1.15) + (j && j < rows ? (noise(a * 34 + j * 1.7, 5) - 0.5) * h * 0.16 : 0), Math.cos(a) * r, 0, 1, 0, a * 100, up, KIND.rock, 0.5);
    if (i < n && j < rows) { const o = base + j * (n + 1) + i; c.i.push(o, o + n + 1, o + 1, o + 1, o + n + 1, o + n + 2); }
  }
  // normals from the surface itself
  const at = (o) => new THREE.Vector3(c.p[o * 3], c.p[o * 3 + 1], c.p[o * 3 + 2]);
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= n; i++) { const o = base + j * (n + 1) + i, a = at(o - (i ? 1 : 0)), b = at(o + (i < n ? 1 : 0)), d = at(o - (j ? n + 1 : 0)), e = at(o + (j < rows ? n + 1 : 0)), v = b.sub(a).cross(e.sub(d)); if (v.y < 0) v.negate(); v.normalize(); c.n[o * 3] = v.x; c.n[o * 3 + 1] = v.y; c.n[o * 3 + 2] = v.z; }
}

/** Trees between the building and the streets, tall enough to look over the open end. */
function trees(c, [sort, count, tall], green) {
  const m = new THREE.Matrix4(), copy = new Map(), put = (g, color, x, y, z, turn, sx, sy, sz) => { if (!copy.has(g)) copy.set(g, g.clone()); const k = copy.get(g); for (const n of ['position', 'normal']) k.attributes[n].copy(g.attributes[n]); k.applyMatrix4(m.compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, turn, 0)), new THREE.Vector3(sx, sy, sz))); c.solid(k, color, KIND.leaf, c.rnd()); }, cone = new THREE.ConeGeometry(1, 1, 7, 1, true), lump = new THREE.IcosahedronGeometry(1, 1), tint = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const a = c.range(-0.95, 0.95), r = c.range(134, 250), x = Math.sin(a) * r, z = Math.cos(a) * r + 10, h = tall * c.range(1.4, 2.7); tint.set(green).multiplyScalar(c.range(0.75, 1.35)); const color = `#${tint.getHexString()}`;
    if (sort === 'fir') for (let k = 0; k < 5; k++) put(cone, color, x, h * (0.24 + k * 0.17), z, c.rnd() * 6, h * (0.19 - k * 0.032), h * 0.32, h * (0.19 - k * 0.032));
    else if (sort === 'oak') { c.rod('#4a3b2e', [x, 0, z], [x, h * 0.5, z], h * 0.025, h * 0.02, 5); for (let k = 0; k < 4; k++) put(lump, color, x + c.range(-0.2, 0.2) * h, h * c.range(0.5, 0.82), z + c.range(-0.2, 0.2) * h, c.rnd() * 6, h * c.range(0.2, 0.3), h * c.range(0.15, 0.21), h * c.range(0.2, 0.3)); }
    else { const lean = c.range(-0.06, 0.06) * h, top = [x + lean, h, z]; c.rod('#7c6a52', [x, 0, z], top, h * 0.012, h * 0.009, 5); c.col.copy(tint); for (let k = 0; k < 11; k++) { const t = k * 0.571 + c.rnd() * 0.3, l = h * c.range(0.16, 0.22), dx = Math.cos(t), dz = Math.sin(t), px = -dz * l * 0.10, pz = dx * l * 0.10, i0 = c.p.length / 3; for (let s = 0; s <= 4; s++) { const q = s / 4, y = h + l * (0.42 * Math.sin(q * 2.0) - 0.72 * q * q), f = Math.sin(0.25 + q * 2.75); for (const e of [-1, 1]) c.vert(top[0] + dx * l * q + px * f * e, y - 0.10 * l * Math.abs(e) * f * 0.6, z + dz * l * q + pz * f * e, 0, 1, 0, 0, 0, KIND.leaf, 0.4); if (s < 4) { const o = i0 + s * 2; c.i.push(o, o + 1, o + 3, o, o + 3, o + 2); } } } }
  }
}

const pose = (g, x, y, z, turn = 0) => { g.rotateY(turn); g.translate(x, y, z); return g; };
/** The one thing everybody knows the city by. */
const LANDMARKS = {
  mast(c) { const x = -92, z = 395; for (const [a, b] of [[-9, -9], [9, -9], [9, 9], [-9, 9]]) { c.rod('#c8cdd0', [x + a, 0, z + b], [x + a * 0.12, 150, z + b * 0.12], 0.8, 0.4, 5); for (let k = 0; k < 9; k++) { const y0 = k * 16, y1 = y0 + 16, s0 = 1 - y0 / 170, s1 = 1 - y1 / 170; c.rod('#b9402c', [x + a * s0, y0, z + b * s0], [x - b * s1, y1, z + a * s1], 0.3, 0.3, 4); } } const g = new THREE.CylinderGeometry(9, 6, 7, 20); c.solid(pose(g, x, 112, z), '#d7dadb', KIND.bands, 0.3); c.beacon(x, 152, z, 1.3); c.beacon(x + 6, 100, z, 0.8); c.beacon(x - 6, 60, z, 0.8); },       // a radio tower with a round restaurant
  wheel(c) { const x = -120, z = 330, y = 66, r = 56; const rim = new THREE.TorusGeometry(r, 0.9, 6, 60); c.solid(pose(rim, x, y, z, 0.35), '#dfe5e8', KIND.plain); for (let k = 0; k < 28; k++) { const a = k / 28 * Math.PI * 2, ex = Math.cos(a) * r, ey = Math.sin(a) * r, cx = Math.cos(0.35), sx = Math.sin(0.35); c.rod('#cfd6da', [x, y, z], [x + ex * cx, y + ey, z - ex * sx], 0.16, 0.16, 3); const g = new THREE.SphereGeometry(1.9, 8, 6); g.translate(x + ex * 1.05 * cx, y + ey * 1.05, z - ex * 1.05 * sx); c.solid(g, k % 2 ? '#38d6e8' : '#ff5fa2', KIND.lamp, 2); } for (const s of [-1, 1]) for (const e of [-1, 1]) c.rod('#dfe5e8', [x + s * 24, 0, z + e * 12], [x, y, z + e * 3], 1.3, 0.9, 6); },
  needle(c) { const x = 118, z = 350; const shaft = new THREE.LatheGeometry([[7, 0], [4.2, 30], [3.1, 80], [3.0, 132], [3.2, 140]].map(([a, b]) => new THREE.Vector2(a, b)), 16); c.solid(pose(shaft, x, 0, z), '#cfc3b0', KIND.plain); const crown = new THREE.LatheGeometry([[3.2, 134], [15, 143], [16.5, 146], [16.5, 151], [13, 154], [5, 159], [1.2, 164], [0.7, 190]].map(([a, b]) => new THREE.Vector2(a, b)), 32); c.solid(pose(crown, x, 0, z), '#e0d6c4', KIND.bands, 0.35); c.beacon(x, 191, z, 1.2); },
  spires(c) { for (const [x, h] of [[-40, 74], [-26, 96], [-12, 74]]) { c.col.set('#d8d4c8'); c.block(x, 330, 9, 9, 0, h * 0.7, 0, KIND.hall, 0.31); const g = new THREE.ConeGeometry(5.4, h * 0.42, 4); g.rotateY(Math.PI / 4); g.translate(x, h * 0.7 + h * 0.21, 330); c.solid(g, '#cfcac0', KIND.plain); c.beacon(x, h * 1.12, 330, 0.5, '#ffe2a0'); } c.col.set('#d8d4c8'); c.block(-26, 338, 46, 22, 0, 34, 0, KIND.hall, 0.31); },
  arches(c) { for (const [x, h, w, t] of [[-70, 150, 62, 0.35], [-44, 112, 50, -0.55]]) { const at = (u) => { const a = u * Math.PI; return new THREE.Vector3(x + Math.cos(a) * w * Math.cos(t), Math.pow(Math.sin(a), 0.72) * h, 380 - Math.cos(a) * w * Math.sin(t)); }; const curve = new THREE.CatmullRomCurve3(Array.from({ length: 33 }, (_, i) => at(i / 32))), g = new THREE.TubeGeometry(curve, 72, 4.4, 5); c.solid(g, '#cfd6db', KIND.plain, 0.9); c.beacon(x, h + 5, 380, 1.1); } },                     // two leaning hoops of steel, one through the other
  stacks(c) { for (const [x, z, h, r] of [[-130, 300, 112, 5.4], [-108, 306, 112, 5.4], [-86, 312, 96, 5.0], [150, 340, 84, 4.2]]) { const g = new THREE.CylinderGeometry(r * 0.72, r, h, 18); g.translate(x, h / 2, z); c.solid(g, '#8a5442', KIND.plain); const b = new THREE.CylinderGeometry(r * 0.76, r * 0.78, 9, 18, 1, true); b.translate(x, h - 8, z); c.solid(b, '#d8d4cc', KIND.plain); c.beacon(x + r, h, z, 0.9); c.beacon(x - r, h * 0.6, z, 0.7); } c.col.set('#6b3e30'); for (let i = 0; i < 6; i++) { c.block(-134 + i * 15, 290, 14, 40, 0, 30 + (i % 2) * 5, 0, KIND.mill, 0.2 + i * 0.1); } for (const x of [40, 66]) { const g = new THREE.CylinderGeometry(12, 12, 44, 24, 1, true); g.translate(x, 30, 300); c.solid(g, '#62676b', KIND.plain, 0.6); } },
  bridge(c) { const z = 340, steel = '#8d9aa0'; for (const x of [-230, -110, 10, 130]) for (const e of [-7, 7]) c.rod(steel, [x, 0, z + e], [x, 92, z + e], 2.0, 1.4, 6); for (const e of [-7, 7]) for (let s = 0; s < 3; s++) { const x0 = -230 + s * 120, n = 12, y = (k) => 34 + 56 * Math.pow(Math.abs(2 * k / n - 1), 1.7); for (let k = 0; k < n; k++) { const xa = x0 + k * 10, xb = xa + 10; c.rod(steel, [xa, y(k), z + e], [xb, y(k + 1), z + e], 1.1, 1.1, 5); c.rod(steel, [xb, 27, z + e], [xb, y(k + 1), z + e], 0.4, 0.4, 4); c.rod(steel, [xa, 27, z + e], [xb, k % 2 ? 27 : y(k + 1), z + e], 0.35, 0.35, 4); if (e > 0) c.beacon(xb, y(k + 1) + 1.6, z - 8, 0.55, '#ffd9a0'); } } c.col.set('#6d767a'); c.block(-50, z, 380, 16, 24, 28, 0, KIND.plain, 0.5); },
  dome(c) { const x = 70, z = 300; c.col.set('#e6ddc8'); c.block(x, z, 76, 34, 0, 34, 0.1, KIND.hall, 0.42); c.block(x, z, 30, 30, 34, 44, 0.1, KIND.hall, 0.42); const drum = new THREE.CylinderGeometry(13, 13.6, 18, 28, 1, true); drum.translate(x, 53, z); c.solid(drum, '#e9e1cf', KIND.hall, 0.42); const g = new THREE.LatheGeometry(Array.from({ length: 13 }, (_, i) => { const a = i / 12 * Math.PI / 2; return new THREE.Vector2(Math.cos(a) * 13.4 + 0.2, 62 + Math.sin(a) * 17); }), 32); c.solid(pose(g, x, 0, z), '#c79a35', KIND.plain, 0.95); const l = new THREE.CylinderGeometry(2, 2.4, 9, 12); l.translate(x, 83, z); c.solid(l, '#e9e1cf', KIND.plain); c.rod('#c79a35', [x, 87, z], [x, 97, z], 0.7, 0.1, 6); c.beacon(x, 82, z, 1.4, '#ffd98a'); for (const e of [-160, -60]) for (const s of [-8, 8]) c.rod('#c9a13c', [e, 0, 400 + s], [e, 108, 400 + s], 3.2, 2.4, 4); c.col.set('#b8922f'); c.block(-110, 400, 100, 18, 62, 70, 0, KIND.plain, 0.4); },
};

function cityOf(home) {
  const place = PLACES[home.id] || PLACES.POR, c = new City(home.id.charCodeAt(0) * 911 + home.id.charCodeAt(1) * 37 + 5), [count, low, high, middle, wide] = place.towers, taken = [];
  const free = (x, z, r) => { for (const [a, b, q] of taken) if (Math.hypot(a - x, b - z) < q + r) return false; taken.push([x, z, r]); return true; };
  if (place.landmark !== 'mast') taken.push([place.landmark === 'needle' ? 118 : place.landmark === 'dome' ? 70 : -60, 340, 46]);
  for (let i = 0, tries = 0; i < count && tries < 4000; tries++) { const a = middle + (c.rnd() + c.rnd() + c.rnd() - 1.5) * wide * 1.6, r = c.range(290, 640), x = Math.sin(a) * r, z = Math.cos(a) * r; if (z < 230 || !free(x, z, 21)) continue; const core = Math.exp(-Math.pow((a - middle) / wide, 2)) * (0.55 + 0.45 * Math.min(1, (r - 260) / 160)); tower(c, x, z, low * c.range(0.5, 1.0) + (high - low * 0.5) * Math.pow(core, 1.3) * c.range(0.45, 1.05), place); i++; }
  for (let i = 0, tries = 0; i < 120 && tries < 3000; tries++) { const a = c.range(-1.25, 1.25), r = c.range(210, 520), x = Math.sin(a) * r, z = Math.cos(a) * r; if (z < 165 || !free(x, z, 15)) continue; tower(c, x, z, c.range(9, 27), place); i++; }   // the ordinary streets
  LANDMARKS[place.landmark](c); hills(c, place); trees(c, place.trees, place.green);
  // the ground they all stand on
  const g = new THREE.RingGeometry(95, 860, 64, 6); g.rotateX(-Math.PI / 2); c.solid(g, '#3d4038', KIND.ground); return { geometry: c.build(), snow: place.hills[2], peak: place.peak?.[1] || 0 };
}

export function createCity({ shared, home, fine = true }) {
  const { geometry, snow, peak } = cityOf(home);
  const material = stadiumMaterial(shared, {
    side: THREE.DoubleSide, defines: fine ? {} : { PLAIN: '' }, uniforms: { uSnow: { value: peak ? peak * 0.52 : snow }, uTeam: { value: new THREE.Color(home.colors.accent) }, uGlow: { value: new THREE.Vector3(0.046, 0.044, 0.070) } },      // the light dome over a town at night, as in sky.js
    vertex: /* glsl */`
      attribute vec3 color; attribute vec2 aKind; varying vec3 vPos, vNor, vColor; varying vec2 vUv; varying vec2 vKind; varying float vFar;
      void main() { vPos = position; vNor = normal; vColor = color; vUv = uv; vKind = aKind; vec4 mvPosition = modelViewMatrix * vec4(position, 1.); vFar = -mvPosition.z; gl_Position = projectionMatrix * mvPosition; }`,
    fragment: /* glsl */`
      ${LIGHT_GLSL}${NOISE_GLSL}
      float crag(vec2 p) { return vnoise(p); }                                                  // mountains need it everywhere, and they are few pixels
      #ifdef PLAIN
        #define vnoise(p) .5
      #endif
      varying vec3 vPos, vNor, vColor; varying vec2 vUv; varying vec2 vKind; varying float vFar; uniform float uSnow; uniform vec3 uTeam, uGlow;
      void main() {
        int kind = int(vKind.x + .5); float seed = floor(vKind.y * 256. + .5) / 256., seed2 = fract(seed * 7.31); vec3 n = normalize(vNor), eye = normalize(cameraPosition - vPos); if (dot(n, eye) < 0. && kind != ${KIND.rock}) n = -n;
        vec2 wide = fwidth(vUv); vec3 col = vColor, glow = vec3(0.), sky = uSky * .32 * (.55 + .45 * n.y) + uSun * .035, sun = uSun * max(0., dot(n, uSunDir)) * .3183; float shine = 0.;
        if (kind == ${KIND.lamp}) glow = vColor * (seed > 1.5 ? mix(.35, 1.6, uDark) : mix(.25, 2.6, uDark) * (.35 + .65 * smoothstep(.2, .6, sin(uTime * 2.4 + seed * 40.))));
        else if (kind == ${KIND.rock}) {
          float gully = crag(vec2(vPos.x * .040 + vPos.y * .015, vPos.y * .012)), rough = gully * .55 + crag(vec2(vPos.x * .13 - vPos.y * .05, vPos.y * .09)) * .45, cap = smoothstep(uSnow - 12., uSnow + 26., vPos.y + (rough - .5) * 170. + (n.y - .5) * 40.); col = mix(mix(col, vec3(.20, .17, .15), smoothstep(.55, .80, rough) * .7 + smoothstep(uSnow * .5, uSnow, vPos.y) * .5), vec3(.80, .84, .90), cap); col *= .55 + .9 * rough; sun *= .5 + gully;
        } else if (kind == ${KIND.leaf}) { col *= .55 + .7 * vnoise(vPos.xz * .9 + vPos.y * 1.3); sun *= .7; sky *= .8; glow += col * vec3(1., .95, .78) * uDark * (.10 + .26 * max(0., .4 * n.y - .8 * n.z)); }      // the stadium lights the trees in front of it
        else if (kind == ${KIND.ground}) { vec2 street = abs(fract(vPos.xz / 62.) - .5); float road = smoothstep(.44, .46, max(street.x, street.y)); col *= .7 + .5 * vnoise(vPos.xz * .06); col = mix(col, vec3(.075), road); glow += vec3(1., .72, .40) * road * .10 * uDark; }
        else if (kind == ${KIND.plain}) { col *= .88 + .16 * vnoise(vPos.xz * .4 + vPos.y * .15); shine = seed > .8 ? .5 : 0.; glow += col * vec3(1., .86, .68) * .42 * uDark * smoothstep(190., 10., vPos.y) * (1. - .85 * max(0., n.y)); }   // floodlit from the ground
        else {
          // a wall of floors: what the glass shows is the sky by day and the rooms by night
          bool glass = kind == ${KIND.glass}, bands = kind == ${KIND.bands}, mill = kind == ${KIND.mill};
          vec2 cell = vec2(glass ? 1.6 : bands ? 3.2 : mill ? 3.6 : 2.5 + seed, mill ? 4.4 : 3.55 + .5 * seed2), c = vUv / cell, w = wide / cell, id = floor(c), f = abs(fract(c) - .5); float far = clamp(max(w.x, w.y) * 1.5 - .45, 0., 1.);
          vec2 half_ = glass ? vec2(.455, .37) : bands ? vec2(.60, .24) : mill ? vec2(.34, .36) : vec2(.26 + .08 * seed2, .30); vec2 e = smoothstep(half_ + w * .6, half_ - w * .6, f); float pane = mix(e.x * e.y, min(1., half_.x * 2.) * half_.y * 2., far);
          float tenant = floor(id.x / (3. + floor(seed * 5.))), storey = hash1(id.y * 3.7 + seed * 91.), use = hash2(vec2(tenant * 1.7 + seed * 53., id.y)), late = .13 + .30 * seed2 * seed2 - .08 * step(.72, storey) + .5 * step(.95, storey), on = step(1. - late, use) * step(.10, hash2(id + seed * 17.));
          vec3 warm = use > .97 - .12 * seed ? vec3(.62, .82, 1.) : mix(vec3(1., .70, .40), vec3(1., .88, .70), hash1(tenant + id.y * .37 + seed)); float room = mix(on * (.35 + .65 * hash2(id * 1.3 + 3.)) * (.65 + .35 * smoothstep(-.5, .5, fract(c.y) - .5)), late * .42, far);
          glow += warm * room * pane * .42 * smoothstep(.25, .9, uDark) + vec3(1., .78, .52) * smoothstep(7., 3., vPos.y) * .35 * uDark;
          if (kind == ${KIND.hall}) glow += col * vec3(1., .86, .66) * .52 * uDark * (1. - .7 * pane) * (.35 + .65 * smoothstep(9., 0., mod(vPos.y - 34., 26.)));          // stone that is lit from every ledge
          if (seed > .82 && vPos.y > 60.) glow += uTeam * uDark * .30 * (1. - pane);                                    // one or two towers wear the colours tonight
          col *= .80 + .24 * vnoise(vec2(vUv.x * .25, vPos.y * .07) + seed * 30.); col *= 1. - .22 * smoothstep(.40, .5, f.y) * (1. - far); if (glass) col *= .8;
          vec3 r = reflect(-eye, n); float open = smoothstep(-.12, .35, r.y + .25 * (vnoise(vec2(vUv.x * .05 + seed * 9., vPos.y * .035)) - .5)); vec3 mirror = mix(vec3(.10, .115, .125), mix(fogColor * 1.05, uSky * .30, clamp(r.y * 1.6, 0., 1.)) * 1.1, open) * (1. - uDark * .85); mirror += uSun * .30 * pow(max(0., dot(r, uSunDir)), 60.);
          float cover = pane * (glass ? .82 : .75); vec3 lit = col * (sky + sun); gl_FragColor.rgb = mix(lit, mirror, cover); col = vec3(0.); glow += gl_FragColor.rgb;
        }
        vec3 lit = col * (sky + sun) + glow + shine * mix(fogColor, uSky * .3, .5) * .5; lit += col * (kind == ${KIND.rock} ? vec3(.040, .052, .080) : vec3(.060, .062, .080)) * uDark + (kind == ${KIND.leaf} ? vec3(.006, .009, .005) : vec3(.030, .021, .014)) * uDark * exp(-vPos.y * .022);      // the town lights its own houses from below
        float haze = 1. - exp(-pow(vFar * (kind == ${KIND.rock} ? .00074 : .00078), 1.25)); lit = mix(lit, mix(fogColor, uGlow, uDark), haze);
        gl_FragColor = vec4(lit, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geometry, material); mesh.name = 'city'; mesh.renderOrder = 40; mesh.frustumCulled = false; return mesh;
}
