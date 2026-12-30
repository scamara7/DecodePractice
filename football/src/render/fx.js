// Small things that make contact with the ground and with men visible: turf pellets, grass, dust, spray, snow, sweat,
// breath, and the streak behind a hard throw. One instanced draw call, simulated on the CPU in flat arrays.
import * as THREE from 'three';
import { B } from '../anim/skeleton.js';
import { qRot } from '../core/math.js';

const VERT = /* glsl */`
attribute vec4 iA;  // world position, size
attribute vec4 iB;  // rgb, alpha
attribute vec4 iC;  // spin, stretch x, stretch y, shape (0 soft puff, 1 chip, 2 drop)
varying vec2 vU; varying vec4 vB; varying float vS;
void main(){ vU = position.xy; vB = iB; vS = iC.w;
  float c = cos(iC.x), s = sin(iC.x); vec2 q = position.xy * vec2(iC.y, iC.z); q = vec2(q.x * c - q.y * s, q.x * s + q.y * c);
  vec4 mv = viewMatrix * vec4(iA.xyz, 1.0); mv.xy += q * iA.w; gl_Position = projectionMatrix * mv; }`;
const FRAG = /* glsl */`
precision highp float; varying vec2 vU; varying vec4 vB; varying float vS; uniform vec3 uLight;
void main(){ float r = length(vU), a;
  if (vS < 0.5) a = pow(max(0.0, 1.0 - r), 1.4) * 0.8; else if (vS < 1.5) a = smoothstep(1.0, 0.85, abs(vU.x) + abs(vU.y) * 0.8); else a = smoothstep(1.0, 0.5, r);
  a *= vB.a; if (a < 0.01) discard; gl_FragColor = vec4(vB.rgb * uLight * (vS < 1.5 && vS > 0.5 ? 0.75 + 0.35 * vU.y : 1.0), a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class Particles {
  constructor(max = 900) {
    this.max = max; this.head = 0; this.live = 0;
    this.p = new Float32Array(max * 3); this.v = new Float32Array(max * 3); this.life = new Float32Array(max); this.age = new Float32Array(max);
    this.size = new Float32Array(max); this.grow = new Float32Array(max); this.grav = new Float32Array(max); this.drag = new Float32Array(max); this.spin = new Float32Array(max); this.rot = new Float32Array(max);
    this.rgb = new Float32Array(max * 4); this.shape = new Float32Array(max); this.st = new Float32Array(max);
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    for (const [k, n] of [['A', 'iA'], ['B', 'iB'], ['C', 'iC']]) { this[k] = new Float32Array(max * 4); g.setAttribute(n, new THREE.InstancedBufferAttribute(this[k], 4).setUsage(THREE.DynamicDrawUsage)); }
    this.light = new THREE.Vector3(1, 1, 1);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, uniforms: { uLight: { value: this.light } } }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 20;
  }
  spawn(x, y, z, vx, vy, vz, { life = 0.6, size = 0.02, grow = 0, gravity = 9.8, drag = 0.6, color = [0.1, 0.1, 0.08], alpha = 1, shape = 1, spin = 0, stretch = 1 }) {
    const i = this.head; this.head = (i + 1) % this.max; const a = i * 3;
    this.p[a] = x; this.p[a + 1] = y; this.p[a + 2] = z; this.v[a] = vx; this.v[a + 1] = vy; this.v[a + 2] = vz;
    this.life[i] = life; this.age[i] = 0; this.size[i] = size; this.grow[i] = grow; this.grav[i] = gravity; this.drag[i] = drag; this.spin[i] = spin; this.rot[i] = Math.random() * 6.28; this.shape[i] = shape; this.st[i] = stretch;
    this.rgb.set([color[0], color[1], color[2], alpha], i * 4);
  }
  update(dt) {
    let n = 0;
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) continue;
      this.age[i] += dt; if (this.age[i] >= this.life[i]) { this.life[i] = 0; continue; }
      const a = i * 3, k = Math.exp(-this.drag[i] * dt), v = this.v, p = this.p;
      v[a] *= k; v[a + 1] = v[a + 1] * k - this.grav[i] * dt; v[a + 2] *= k; p[a] += v[a] * dt; p[a + 1] += v[a + 1] * dt; p[a + 2] += v[a + 2] * dt;
      if (p[a + 1] < 0.008) { p[a + 1] = 0.008; v[a + 1] *= -0.25; v[a] *= 0.5; v[a + 2] *= 0.5; }
      this.rot[i] += this.spin[i] * dt;
      const u = this.age[i] / this.life[i], o = n++ * 4;
      this.A[o] = p[a]; this.A[o + 1] = p[a + 1]; this.A[o + 2] = p[a + 2]; this.A[o + 3] = this.size[i] + this.grow[i] * this.age[i];
      this.B[o] = this.rgb[i * 4]; this.B[o + 1] = this.rgb[i * 4 + 1]; this.B[o + 2] = this.rgb[i * 4 + 2]; this.B[o + 3] = this.rgb[i * 4 + 3] * (u < 0.7 ? 1 : (1 - u) / 0.3);
      this.C[o] = this.rot[i]; this.C[o + 1] = 1; this.C[o + 2] = this.st[i]; this.C[o + 3] = this.shape[i];
    }
    const g = this.mesh.geometry; g.instanceCount = n; this.mesh.visible = n > 0; this.live = n;
    if (n) for (const k of ['iA', 'iB', 'iC']) { const t = g.attributes[k]; t.clearUpdateRanges(); t.addUpdateRange(0, n * 4); t.needsUpdate = true; }
  }
}

const rnd = (a, b) => a + Math.random() * (b - a);
/** Effects by event. weather: 'clear' | 'rain' | 'snow'. amount scales the count per quality tier. */
export class Effects {
  constructor({ max = 900, amount = 1 } = {}) { this.parts = new Particles(max); this.group = this.parts.mesh; this.group.userData.marks = []; this.amount = amount; this.weather = 'clear'; this.men = []; this.film = null; this.at = 0; }
  /** How far the picture goes on by this frame. A film has a clock of its own, may jump, and leaves no second set of prints in the turf. */
  time(film, dt) {
    if (film !== this.film) { this.film = film; this.at = film ? film.t : 0; this.parts.life.fill(0); this.men.length = 0; } if (!film) return dt;
    const from = this.at, go = film.t - from; this.at = film.t; if (go < 0 || go > 0.15) { this.parts.life.fill(0); this.men.length = 0; return 0; }
    for (const e of film.tape.events) if (e.type === 'hit' && e.at > from && e.at <= film.t) this.impact(e.x, e.y, e.z, e.impulse); return go;
  }
  /** A foot plants hard, or a body slides: strength 0..1. The turf keeps the mark: world.js collects them. */
  scuff(x, z, vx, vz, strength) {
    if (!this.film) this.group.userData.marks.push(strength < 0.3 ? { x, z, r: 0.17, kind: 'scuff', strength: 0.10 + strength } : { x, z, r: 0.45 + 0.3 * strength, kind: 'slide', strength: 0.22 + 0.25 * strength });
    const n = Math.round((3 + 14 * strength) * this.amount), wet = this.weather === 'rain', snow = this.weather === 'snow', plastic = this.group.userData.plastic, line = Math.abs(((z / 4.572) % 1 + 1.5) % 1 - 0.5) * 4.572 < 0.12;
    for (let i = 0; i < n; i++) {
      const s = rnd(0.4, 1.6) * (0.6 + strength), a = rnd(0, 6.28);
      if (snow) this.parts.spawn(x + rnd(-0.1, 0.1), 0.03, z + rnd(-0.1, 0.1), vx * 0.25 + Math.cos(a) * s * 0.7, rnd(0.5, 2) * (0.5 + strength), vz * 0.25 + Math.sin(a) * s * 0.7, { life: rnd(0.4, 0.9), size: rnd(0.015, 0.05), grow: 0.06, gravity: 5, drag: 1.6, color: [0.9, 0.94, 1], alpha: 0.85, shape: 0 });
      else if (wet) this.parts.spawn(x + rnd(-0.1, 0.1), 0.02, z + rnd(-0.1, 0.1), vx * 0.3 + Math.cos(a) * s, rnd(0.8, 2.6) * (0.5 + strength), vz * 0.3 + Math.sin(a) * s, { life: rnd(0.25, 0.5), size: rnd(0.006, 0.016), color: [0.75, 0.82, 0.88], alpha: 0.6, shape: 2, stretch: 1.6 });
      if (!snow) { // what cleats tear out: loose blades that turn in the air, crumbs of soil, or the black rubber of artificial turf that hops
        const g = !plastic && Math.random() < 0.65, c = rnd(0.7, 1.3);
        this.parts.spawn(x + rnd(-0.08, 0.08), 0.03, z + rnd(-0.08, 0.08), vx * 0.3 + Math.cos(a) * s * 0.8, rnd(0.8, 2.6) * (0.4 + strength), vz * 0.3 + Math.sin(a) * s * 0.8, { life: rnd(0.45, 0.95), size: plastic ? rnd(0.003, 0.007) : rnd(0.005, 0.013), color: g ? [0.11 * c, 0.19 * c, 0.045 * c] : plastic ? [0.015, 0.015, 0.016] : [0.10 * c, 0.068 * c, 0.038 * c], spin: rnd(-14, 14), stretch: g ? rnd(1.6, 3.4) : 1, drag: 1 });
      }
    }
    if (!snow && !plastic && strength > 0.5) for (let i = 0; i < 4 * this.amount; i++) { const a = rnd(0, 6.28), c = rnd(0.8, 1.2), g = i % 2; this.parts.spawn(x, 0.04, z, vx * 0.35 + Math.cos(a) * 0.9, rnd(1.4, 2.8), vz * 0.35 + Math.sin(a) * 0.9, { life: rnd(0.7, 1.1), size: rnd(0.014, 0.030), color: g ? [0.10 * c, 0.15 * c, 0.04 * c] : [0.11 * c, 0.075 * c, 0.042 * c], spin: rnd(-9, 9), stretch: rnd(0.6, 1.5), drag: 0.5 }); }   // a divot
    if (line && !wet && !snow) for (let i = 0; i < 1 + 4 * strength * this.amount; i++) this.parts.spawn(x + rnd(-0.1, 0.1), 0.04, z + rnd(-0.05, 0.05), vx * 0.12 + rnd(-0.3, 0.3), rnd(0.15, 0.5), vz * 0.12 + rnd(-0.3, 0.3), { life: rnd(0.5, 0.9), size: 0.03, grow: 0.28, gravity: 0.2, drag: 2.4, color: [0.80, 0.82, 0.76], alpha: 0.16, shape: 0 });   // chalk
  }
  /** A man lands on the turf or slides over it on his back: v how fast he comes down, vx vz where he goes on to. What lies on the grass jumps, dust hangs over it for a moment. */
  thud(x, z, vx, vz, v) {
    const k = Math.min(1, v / 5.5), wet = this.weather === 'rain', snow = this.weather === 'snow', plastic = this.group.userData.plastic; this.scuff(x, z, vx, vz, 0.35 + 0.6 * k);
    for (let i = 0, n = Math.round((6 + 26 * k) * this.amount); i < n; i++) { // a ring of it, thrown outwards from under him
      const a = rnd(0, 6.28), s = rnd(0.8, 2.6) * (0.5 + k), c = rnd(0.7, 1.3), g = Math.random() < 0.7, x0 = x + Math.cos(a) * rnd(0.12, 0.34), z0 = z + Math.sin(a) * rnd(0.12, 0.34), color = snow ? [0.9, 0.94, 1] : wet ? [0.70, 0.78, 0.85] : plastic ? [0.02, 0.02, 0.022] : g ? [0.12 * c, 0.20 * c, 0.05 * c] : [0.12 * c, 0.08 * c, 0.045 * c];
      this.parts.spawn(x0, 0.03, z0, vx * 0.3 + Math.cos(a) * s, rnd(0.7, 2.7) * (0.5 + 0.7 * k), vz * 0.3 + Math.sin(a) * s, { life: rnd(0.4, 0.85), size: snow ? rnd(0.02, 0.05) : wet ? rnd(0.006, 0.014) : plastic ? rnd(0.006, 0.012) : rnd(0.008, 0.018), grow: snow ? 0.05 : 0, color, alpha: wet ? 0.6 : 1, shape: snow ? 0 : wet ? 2 : 1, spin: rnd(-13, 13), stretch: wet ? 1.6 : g && !plastic ? rnd(1.4, 2.8) : 1, drag: 0.9 });
    }
    const dust = snow ? [0.92, 0.95, 1] : wet ? [0.72, 0.78, 0.82] : plastic ? [0.10, 0.10, 0.10] : [0.42, 0.37, 0.26];
    for (let i = 0, n = Math.round((2 + 7 * k) * Math.min(1, 0.4 + this.amount)); i < n; i++) { const a = rnd(0, 6.28), s = rnd(0.3, 1.1) * (0.5 + k); this.parts.spawn(x + Math.cos(a) * 0.25, rnd(0.05, 0.14), z + Math.sin(a) * 0.25, vx * 0.22 + Math.cos(a) * s, rnd(0.15, 0.55), vz * 0.22 + Math.sin(a) * s, { life: rnd(0.55, 1.15), size: rnd(0.08, 0.16), grow: rnd(0.35, 0.7), gravity: 0.05, drag: 2.6, color: dust, alpha: (snow ? 0.30 : wet ? 0.16 : 0.13) * (0.5 + 0.5 * k), shape: 0 }); }
  }
  /** Two men collide at a point. impulse in newton seconds. */
  impact(x, y, z, impulse) {
    const k = Math.min(1, impulse / 700); if (k < 0.2) return;
    for (let i = 0; i < 16 * k * this.amount; i++) this.parts.spawn(x + rnd(-0.15, 0.15), y + rnd(-0.15, 0.2), z + rnd(-0.15, 0.15), rnd(-2, 2) * k, rnd(0.2, 2.2) * k, rnd(-2, 2) * k, { life: rnd(0.25, 0.55), size: rnd(0.005, 0.012), color: [0.8, 0.85, 0.9], alpha: 0.5, shape: 2, drag: 2 });
    if (k > 0.5) for (let i = 0; i < 5 * this.amount; i++) this.parts.spawn(x + rnd(-0.2, 0.2), y, z + rnd(-0.2, 0.2), rnd(-0.5, 0.5), rnd(0, 0.4), rnd(-0.5, 0.5), { life: rnd(0.35, 0.7), size: 0.08, grow: 0.7, gravity: 0, drag: 2.5, color: [0.8, 0.82, 0.86], alpha: 0.10 * k, shape: 0 });
  }
  /** Watches one man's drawn body, every frame: his shoes tear at the turf when they land, the harder the more he turns or brakes on them; in the cold his breath shows. */
  step(i, W, dt) {
    if (!(dt > 0)) return; const p = W.p, x = p[0], z = p[2], m = this.men[i] ||= { x, z, vx: 0, vz: 0, y: 1, vy: 0, lies: false, slid: 0, up: [0, 0], push: [0, 0], next: rnd(0, 2), puff: 0 }, vx = (x - m.x) / dt, vz = (z - m.z) / dt, low = Math.min(p[1], p[B.chest * 3 + 1]), down = (m.y - low) / dt;
    m.x = x; m.z = z; m.y = low; if (Math.hypot(vx, vz) > 14) { m.vx = m.vz = m.vy = 0; return; }    // he was put somewhere else
    if (low < 0.30) { // his back, his chest or his seat is on the grass
      const fast = Math.hypot(vx, vz); if (!m.lies) { m.lies = true; m.slid = 0.12; if (m.vy > 1.1) this.thud(p[1] < p[B.chest * 3 + 1] ? x : p[B.chest * 3], p[1] < p[B.chest * 3 + 1] ? z : p[B.chest * 3 + 2], vx, vz, m.vy); }
      else if (fast > 1.5 && (m.slid -= dt) <= 0) { m.slid = 0.09; this.scuff(x + rnd(-0.15, 0.15), z + rnd(-0.15, 0.15), vx * 1.3, vz * 1.3, Math.min(0.6, 0.12 + fast * 0.08)); }
    } else if (low > 0.5) m.lies = false; m.vy = Math.max(down, m.vy * (1 - Math.min(1, dt * 9)));
    const k = 1 - Math.exp(-dt * 9), ax = (vx - m.vx) * 9, az = (vz - m.vz) * 9, speed = Math.hypot(vx, vz), snow = this.weather === 'snow'; m.vx += (vx - m.vx) * k; m.vz += (vz - m.vz) * k;
    for (let f = 0; f < 2; f++) {
      const t = (f ? B.toeR : B.toeL) * 3, y = p[t + 1]; m.push[f] -= dt; if (y > 0.075) m.up[f] = Math.max(m.up[f], y);
      if (y > 0.05 || m.push[f] > 0 || !(m.up[f] || Math.hypot(ax, az) > 9)) continue;
      const hard = Math.min(1, Math.max(0, Math.hypot(ax, az) - 7) / 16); m.up[f] = 0; m.push[f] = 0.16;
      if (snow && !this.film) this.group.userData.marks.push({ x: p[t], z: p[t + 2] - 0.04, r: 0.13, kind: 'scuff', strength: 0.55 });
      if (speed > 3.5 || hard > 0.1) this.scuff(p[t], p[t + 2], -ax * 0.10, -az * 0.10, 0.03 + 0.5 * hard);        // it flies the way the shoe pushes
    }
    if (!snow || (m.next -= dt) > 0) return;
    const h = B.head, o = [0, 0, 0]; qRot(o, 0, W.q, h * 4, 0, 0.03, 0.17); const c = Math.hypot(o[0], o[2]) || 1;
    this.parts.spawn(p[h * 3] + o[0], p[h * 3 + 1] + o[1], p[h * 3 + 2] + o[2], vx * 0.6 + (o[0] / c) * 0.8, 0.10, vz * 0.6 + (o[2] / c) * 0.8, { life: rnd(0.8, 1.3), size: 0.045, grow: 0.24, gravity: -0.12, drag: 1.6, color: [0.80, 0.84, 0.92], alpha: 0.13, shape: 0, spin: rnd(-1, 1) });
    if (++m.puff > 5) { m.puff = 0; m.next = rnd(1.3, 2.4) - Math.min(0.8, speed * 0.12); } else m.next = 0.07;
  }
  update(dt) { this.parts.update(dt); }
}
