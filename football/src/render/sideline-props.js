// Things: a small builder for solid objects made of boxes, tubes and lathes with a colour per corner, and everything the people
// beside the field carry or wear on top of their clothes (sideline-people.js hangs these on their bones).
import * as THREE from 'three';

export const BOX = new THREE.BoxGeometry(1, 1, 1), TUBE = new THREE.CylinderGeometry(1, 1, 1, 12), BALL = new THREE.SphereGeometry(1, 12, 8);

export class Parts {
  constructor() { this.p = []; this.n = []; this.c = []; this.s = []; this.i = []; this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.v = new THREE.Vector3(); this.col = new THREE.Color(); this.tag = 0; }
  put(g, color, x, y, z, yaw = 0, pitch = 0, roll = 0, sx = 1, sy = 1, sz = 1) {
    this.m.compose(this.v.set(x, y, z), this.q.setFromEuler(new THREE.Euler(pitch, yaw, roll, 'YXZ')), new THREE.Vector3(sx, sy, sz)); g = g.clone().applyMatrix4(this.m); this.col.set(color);
    const base = this.p.length / 3, pos = g.attributes.position, nor = g.attributes.normal, idx = g.index;
    for (let i = 0; i < pos.count; i++) { this.p.push(pos.getX(i), pos.getY(i), pos.getZ(i)); this.n.push(nor.getX(i), nor.getY(i), nor.getZ(i)); this.c.push(this.col.r, this.col.g, this.col.b); this.s.push(this.tag); }
    if (idx) for (let i = 0; i < idx.count; i++) this.i.push(base + idx.getX(i)); else for (let i = 0; i < pos.count; i++) this.i.push(base + i); return this;
  }
  box(color, x, y, z, w, h, l, yaw = 0, pitch = 0, roll = 0) { return this.put(BOX, color, x, y, z, yaw, pitch, roll, w, h, l); }
  tube(color, x, y, z, r, h, yaw = 0, pitch = 0, roll = 0) { return this.put(TUBE, color, x, y, z, yaw, pitch, roll, r, h, r); }
  ball(color, x, y, z, a, b = a, c = a) { return this.put(BALL, color, x, y, z, 0, 0, 0, a, b, c); }
  /** A round bar from one point to another. */
  rod(color, a, b, r) { const d = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), y = Math.atan2(b[0] - a[0], b[2] - a[2]), t = Math.acos((b[1] - a[1]) / d); return this.put(TUBE, color, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, y, t, 0, r, d, r); }
  /** A cloth or a shell: point(u, v) for u, v in 0..1, coloured by shade(u, v). */
  sheet(nu, nv, point, shade) {
    const base = this.p.length / 3, e = 1e-3, a = [], b = [], c = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const u = i / nu, w = j / nv, p = point(u, w), pu = point(u + e, w), pv = point(u, w + e); for (let k = 0; k < 3; k++) { a[k] = pu[k] - p[k]; b[k] = pv[k] - p[k]; }
      c[0] = a[1] * b[2] - a[2] * b[1]; c[1] = a[2] * b[0] - a[0] * b[2]; c[2] = a[0] * b[1] - a[1] * b[0]; const l = Math.hypot(...c) || 1; this.col.set(typeof shade === 'function' ? shade(u, w) : shade);
      this.p.push(...p); this.n.push(c[0] / l, c[1] / l, c[2] / l); this.c.push(this.col.r, this.col.g, this.col.b); this.s.push(this.tag);
      if (i < nu && j < nv) { const o = base + j * (nu + 1) + i; this.i.push(o, o + 1, o + nu + 2, o, o + nu + 2, o + nu + 1); }
    }
    return this;
  }
  build() { const g = new THREE.BufferGeometry(); for (const [k, a] of [['position', this.p], ['normal', this.n], ['color', this.c]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, 3)); g.setIndex(this.i); return g; }
}

const TAU = Math.PI * 2, grey = (v) => { const h = Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0'); return `#${h}${h}${h}`; };
/** A football helmet on the head bone: shell with its opening, bars in front. White parts take the team's colour. */
function helmet(b) {
  b.sheet(18, 10, (u, v) => { const a = (u - 0.5) * TAU * 0.80, t = v * 2.15, s = Math.sin(t), k = 1 - 0.12 * Math.max(0, v - 0.7); return [Math.sin(a + Math.PI) * s * 0.135 * k, 0.125 + Math.cos(t) * 0.135, Math.cos(a + Math.PI) * s * 0.160 * k + 0.015]; }, '#ffffff');
  b.sheet(6, 2, (u, v) => { const a = (u - 0.5) * 1.5; return [Math.sin(a) * 0.133, 0.20 - v * 0.028, Math.cos(a) * 0.157 + 0.017]; }, '#ffffff');
  for (const y of [0.085, 0.045, 0.005]) for (let k = 0; k < 6; k++) { const p = (j) => { const a = (j / 6 - 0.5) * 2.2; return [Math.sin(a) * 0.115, y, Math.cos(a) * 0.165 + 0.035]; }; b.rod('#3a3d42', p(k), p(k + 1), 0.0045); }
  for (const x of [-0.035, 0.035]) b.rod('#3a3d42', [x, 0.09, 0.197], [x, 0.0, 0.197], 0.0045);
}
const pom = (b, s) => { for (let k = 0; k < 90; k++) { const y = 1 - (2 * k + 1) / 90, r = Math.sqrt(1 - y * y), t = k * 2.4, l = 0.13 + 0.05 * ((k * 7) % 5) / 4; b.box(k % 3 ? '#ffffff' : '#9a9a9a', s * 0.09 + Math.cos(t) * r * l * 0.6, y * l * 0.6, Math.sin(t) * r * l * 0.6, 0.012, l, 0.012, t, Math.acos(y) * 0.98, 0); } };

/** bone he wears it on, where and how it is turned there, the colour that the white parts of it take, and how it is built. */
export const PROPS = {
  headset: { bone: 'head', color: () => '#ffffff', make(b) {
    for (let k = 0; k < 10; k++) { const p = (j) => { const a = (j / 10) * Math.PI; return [Math.cos(a) * 0.092, 0.095 + Math.sin(a) * 0.142, -0.004]; }; b.rod('#1a1c20', p(k), p(k + 1), 0.0085); }
    for (const s of [-1, 1]) { b.tube('#16181b', s * 0.088, 0.085, 0.0, 0.036, 0.032, 0, 0, Math.PI / 2); b.tube('#5c6168', s * 0.106, 0.085, 0.0, 0.022, 0.008, 0, 0, Math.PI / 2); } b.rod('#1a1c20', [0.098, 0.07, 0.02], [0.05, 0.02, 0.118], 0.005); b.ball('#0f1012', 0.045, 0.018, 0.122, 0.014);
  } },
  sheet: { bone: 'handR', at: [-0.10, 0.03, 0.05], turn: [0.5, 0.2, 0.35], color: () => '#ffffff', make(b) { // the laminated card with every call of the week
    b.box('#e9eaea', 0, 0, 0, 0.30, 0.004, 0.235); const tint = ['#c8473c', '#3c6fc8', '#d9b13a', '#58a15a', '#8b8f95', '#c98438'];
    for (const y of [-0.0026, 0.0026]) for (let c = 0; c < 4; c++) for (let r = 0; r < 3; r++) { const x = -0.108 + c * 0.072, z = -0.078 + r * 0.076; b.box(tint[(c * 2 + r * 3) % 6], x, y, z - 0.030, 0.064, 0.0008, 0.010); b.box('#b9bcbe', x, y, z + 0.006, 0.060, 0.0006, 0.044); }
  } },
  tablet: { bone: 'handL', at: [0.10, 0.02, 0.06], turn: [0.6, 0, -0.3], color: () => '#ffffff', make(b) { b.box('#202329', 0, 0, 0, 0.27, 0.014, 0.20); b.box('#8fb58a', 0, 0.008, 0, 0.24, 0.002, 0.17); } },
  bottle: { bone: 'handR', at: [-0.085, -0.035, 0.02], turn: [1.45, 0, 0], color: (c, m) => (m.seed < 0.6 ? '#7fd04a' : '#f0f1ef'), make(b) { b.tube('#ffffff', 0, 0.03, 0, 0.037, 0.20); b.tube('#1d2024', 0, 0.143, 0, 0.034, 0.03); b.tube('#e9e9e6', 0, 0.175, 0, 0.011, 0.045); b.tube('#e8702a', 0, 0.02, 0, 0.0375, 0.07); } },
  crate: { bone: 'handR', at: [-0.09, 0, 0], turn: [0, 0, Math.PI / 2 - 0.05], color: () => '#ffffff', make(b) { // six bottles in a carrier
    b.rod('#23262b', [-0.02, 0, -0.16], [-0.02, 0, 0.16], 0.009); for (const s of [-1, 1]) b.rod('#23262b', [-0.02, 0, s * 0.16], [-0.24, 0, s * 0.17], 0.007); b.box('#2b2f36', -0.36, 0, 0, 0.08, 0.17, 0.36); b.box('#2b2f36', -0.24, 0, 0, 0.015, 0.17, 0.36);
    for (const y of [-0.045, 0.045]) for (const z of [-0.115, 0, 0.115]) { b.tube('#7fd04a', -0.28, y, z, 0.036, 0.2, 0, 0, Math.PI / 2); b.tube('#e8702a', -0.165, y, z, 0.032, 0.03, 0, 0, Math.PI / 2); }
  } },
  towel: { bone: 'chest', color: (c, m) => (m.seed < 0.75 ? '#dcdcd8' : c.secondary), make(b) { // round the neck, ends on the chest
    for (const s of [-1, 1]) b.sheet(4, 14, (u, v) => { const a = v < 0.4 ? v / 0.4 : 1, d = Math.max(0, v - 0.4) / 0.6, r = 0.095 + (u - 0.5) * 0.075 * (a + 0.4), t = a * 2.35; return [s * (Math.sin(t) * r * 0.95 * (1 - d * 0.1) + d * 0.022 + (a >= 1 ? 0.012 : 0)), 0.185 - (u - 0.5) * 0.05 - a * a * 0.05 - d * 0.33, 0.0 - Math.cos(t) * r * 1.05 + (a >= 1 ? 0.02 + Math.min(1, d * 3) * 0.055 - d * d * 0.02 : 0) + Math.sin(u * 9 + v * 11) * 0.005]; }, (u) => grey(0.86 + 0.14 * Math.sin(u * 9)));
  } },
  cape: { bone: 'chest', color: (c) => c.primary, make(b) { // the big warm coat, hood down, arms inside
    b.sheet(40, 16, (u, v) => { const a = u * TAU, d = Math.pow(v, 0.9), wide = v < 0.16 ? 0.095 + v * 1.12 : 0.274 + d * 0.085, deep = v < 0.16 ? 0.085 + v * 0.75 : 0.205 + d * 0.085, f = 1 + 0.055 * d * Math.sin(a * 9 + Math.sin(v * 5) * 1.4) + 0.02 * Math.sin(a * 4 + v * 9); return [Math.sin(a) * wide * f, 0.205 - (v < 0.16 ? v * 0.62 : 0.10 + (v - 0.16) * 1.03), Math.cos(a) * deep * f + 0.045 - 0.02 * v]; }, (u, v) => grey((0.80 + 0.20 * Math.sin(u * TAU * 9 + Math.sin(v * 5) * 1.4)) * (Math.abs(u - 0.5) > 0.492 ? 0.35 : v > 0.93 ? 0.55 : 1)));
    b.sheet(16, 6, (u, v) => { const a = u * TAU, t = v * TAU * 0.5; return [Math.sin(a) * (0.125 + Math.cos(t) * 0.028), 0.205 + Math.sin(t) * 0.05 + Math.cos(a) * -0.045, Math.cos(a) * (0.115 + Math.cos(t) * 0.028) - 0.02]; }, '#b9b9b9');
  } },
  helmet: { bone: 'handR', at: [-0.02, -0.02, 0.0], turn: [0.3, 0.6, Math.PI / 2 + 0.25], color: (c, m) => m.shell || c.primary, make(b) { helmet(b); } },
  camera: { bone: 'head', at: [0, 0.075, 0.155], color: (c, m) => (m.seed < 0.55 ? '#d8d7d0' : '#2a2c30'), make(b) { // a body and a very long lens
    b.box('#17191c', 0, 0, 0, 0.15, 0.115, 0.075); b.box('#17191c', 0, 0.072, 0, 0.06, 0.04, 0.06); b.tube('#24262a', 0, 0, 0.085, 0.045, 0.10, 0, Math.PI / 2); b.tube('#ffffff', 0, 0, 0.20, 0.052, 0.15, 0, Math.PI / 2); b.tube('#ffffff', 0, 0, 0.33, 0.066, 0.13, 0, Math.PI / 2); b.tube('#17191c', 0, 0, 0.44, 0.078, 0.11, 0, Math.PI / 2); b.tube('#30415c', 0, 0, 0.496, 0.066, 0.004, 0, Math.PI / 2); b.box('#17191c', 0, -0.10, 0.24, 0.03, 0.09, 0.07);
  } },
  tv: { bone: 'chest', at: [-0.17, 0.30, 0.06], color: () => '#ffffff', make(b) { // on the shoulder
    b.box('#1c1e22', 0, 0.02, -0.02, 0.13, 0.21, 0.42); b.box('#2b2e33', 0, 0.02, -0.30, 0.11, 0.17, 0.16); b.tube('#121316', 0, 0.03, 0.29, 0.058, 0.22, 0, Math.PI / 2); b.box('#121316', 0, 0.03, 0.43, 0.17, 0.13, 0.07); b.box('#1c1e22', 0.12, 0.09, 0.12, 0.09, 0.06, 0.13); b.rod('#1c1e22', [0, 0.13, -0.15], [0, 0.17, 0.16], 0.014); b.ball('#c33b2e', 0, 0.15, 0.16, 0.012); b.tube('#4b4e53', -0.05, 0.17, 0.12, 0.02, 0.2, 0, Math.PI / 2);
  } },
  dish: { bone: 'chest', at: [0, -0.10, 0.40], color: () => '#ffffff', make(b) { // the big ear that catches the pads
    b.sheet(24, 6, (u, v) => { const a = u * TAU, r = v * 0.29; return [Math.sin(a) * r, Math.cos(a) * r, r * r * 1.9]; }, (u, v) => (v > 0.9 ? '#2b2e33' : '#8f979e')); b.rod('#1a1c20', [0, 0, 0], [0, 0, 0.19], 0.014); for (const s of [-1, 1]) b.rod('#1a1c20', [s * 0.21, 0.07, 0.03], [s * 0.21, -0.07, 0.03], 0.013);
  } },
  belt: { bone: 'hips', color: () => '#ffffff', make(b) { b.sheet(20, 2, (u, v) => { const a = u * TAU; return [Math.sin(a) * 0.182, 0.055 - v * 0.05, Math.cos(a) * 0.135 + 0.0]; }, '#0c0d10'); b.box('#101114', -0.195, -0.03, 0.0, 0.05, 0.16, 0.10); b.box('#0e0f12', 0.19, 0.01, 0.03, 0.05, 0.09, 0.07); b.box('#0e0f12', 0.13, 0.02, 0.12, 0.05, 0.07, 0.04); b.box('#b9a35a', 0, 0.03, 0.139, 0.04, 0.035, 0.008); } },
  ball: { bone: 'handR', at: [-0.03, -0.10, 0.02], turn: [0.3, 0.6, 0], color: () => '#ffffff', make(b) { b.sheet(14, 10, (u, v) => { const t = v * Math.PI, a = u * TAU, r = Math.pow(Math.sin(t), 0.82) * 0.086; return [Math.cos(t) * 0.142, Math.cos(a) * r, Math.sin(a) * r]; }, '#6b3a22'); b.box('#ddd8cb', 0, 0.084, 0, 0.075, 0.006, 0.012); } },
  pomL: { bone: 'handL', color: (c) => c.secondary, make(b) { pom(b, 1); } }, pomR: { bone: 'handR', color: (c) => c.secondary, make(b) { pom(b, -1); } },
  skirt: { bone: 'hips', color: (c) => c.primary, make(b) { b.sheet(48, 5, (u, v) => { const a = u * TAU, r = 1 + v * 0.55 + v * 0.10 * Math.sin(a * 12); return [Math.sin(a) * 0.168 * r, 0.10 - v * 0.30, Math.cos(a) * 0.128 * r]; }, (u, v) => grey((0.78 + 0.22 * Math.sin(u * TAU * 12)) * (v > 0.85 ? 0.7 : 1))); } },
  hair: { bone: 'head', color: (c, m) => ['#5a3a20', '#1c1310', '#a5793f', '#7a3a1c', '#241812', '#c49a5a'][Math.floor(m.seed * 6)], make(b) { // long hair, tied behind
    b.sheet(16, 8, (u, v) => { const a = (u - 0.5) * 4.5, t = v * 1.75; return [Math.sin(a + Math.PI) * Math.sin(t) * 0.094, 0.115 + Math.cos(t) * 0.122, Math.cos(a + Math.PI) * Math.sin(t) * 0.112 - 0.002]; }, '#e0e0e0'); b.ball('#ffffff', 0, 0.13, -0.125, 0.035); b.sheet(8, 8, (u, v) => { const a = u * TAU, r = 0.035 * (1 - v * 0.75) + 0.008; return [Math.sin(a) * r * 1.2, 0.13 - v * 0.32, -0.14 - Math.sin(v * 2.4) * 0.05 + Math.cos(a) * r]; }, '#d0d0d0');
  } },
  mascot: { bone: 'head', color: (c) => c.primary, make(b) { // a big foam head: brows, snout, a grin
    b.ball('#ffffff', 0, 0.17, 0.0, 0.29, 0.31, 0.28); b.ball('#e9e4d8', 0, 0.06, 0.20, 0.17, 0.12, 0.14); b.ball('#1a1512', 0, 0.12, 0.335, 0.05, 0.035, 0.03); b.box('#2a1210', 0, -0.005, 0.315, 0.17, 0.035, 0.03);
    for (const s of [-1, 1]) { b.ball('#f4f3ee', s * 0.095, 0.24, 0.225, 0.06, 0.075, 0.05); b.ball('#14110f', s * 0.085, 0.235, 0.27, 0.026, 0.034, 0.018); b.box('#2a201a', s * 0.10, 0.335, 0.235, 0.13, 0.03, 0.05, s * 0.4, 0, s * -0.35); b.ball('#ffffff', s * 0.21, 0.42, -0.02, 0.085, 0.10, 0.05); b.ball('#d9a58d', s * 0.21, 0.42, 0.02, 0.05, 0.065, 0.03); }
  } },
};
const built = {}; const shapeOf = (k) => (built[k] ||= (() => { const b = new Parts(); PROPS[k].make(b); return b.build(); })());
export const propGeometry = (k) => shapeOf(k);
/** Corners and indices of all shapes together. */
propGeometry.size = () => Object.keys(PROPS).reduce((n, k) => { const g = shapeOf(k); return [n[0] + g.attributes.position.count, n[1] + g.index.count]; }, [0, 0]);
