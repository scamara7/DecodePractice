// Small things that make contact with the ground and with men visible: clods and grains of turf, dust, spray, snow, sweat, breath.
// Simulated on the CPU in flat arrays, painted in two instanced draw calls with one program: solid bits first, which leave their depth
// (without it the lens of a replay takes a clod in front of the far stand for a part of the stand, and blurs it away), then the haze.
import * as THREE from 'three';
import { B } from '../anim/skeleton.js';
import { qRot } from '../core/math.js';

const VERT = /* glsl */`
attribute vec4 iA;  // world position, size
attribute vec4 iB;  // rgb, alpha
attribute vec4 iC;  // spin, stretch x, stretch y, shape (0 soft puff, 1 blade or grain, 2 drop, 3 to 4 a clod: soil with grass on one side, each fraction has its own outline)
varying vec3 vU; varying vec4 vB; varying float vS;
void main(){ vB = iB; vS = iC.w;
  float c = cos(iC.x), s = sin(iC.x); vec2 q = position.xy * vec2(iC.y, iC.z); q = vec2(q.x * c - q.y * s, q.x * s + q.y * c); vU = vec3(position.xy, q.y);
  vec4 mv = viewMatrix * vec4(iA.xyz, 1.0); mv.xy += q * iA.w; gl_Position = projectionMatrix * mv; }`;
const FRAG = /* glsl */`
precision highp float; varying vec3 vU; varying vec4 vB; varying float vS; uniform vec3 uLight;
void main(){ float r = length(vU.xy), a, l = 0.62 + 0.55 * clamp(vU.z, -1.0, 1.0); vec3 c = vB.rgb;   // what is solid has a side to the lamps
  if (vS < 0.5) { a = pow(max(0.0, 1.0 - r), 1.4) * 0.8; l = 1.0; }
  else if (vS < 1.5) a = smoothstep(1.0, 0.85, abs(vU.x) + abs(vU.y) * 0.8);
  else if (vS < 2.5) { a = smoothstep(1.0, 0.5, r); l = 1.0; }
  else { float k = (vS - 3.0) * 37.0; a = smoothstep(0.96, 0.80, r + 0.17 * sin(vU.x * 4.7 + k) + 0.13 * sin(vU.y * 6.3 - k * 1.7)); c = mix(c, vec3(0.20, 0.31, 0.075), smoothstep(0.30, 0.42, vU.y + 0.16 * sin(vU.x * 11.0 + k))); }
  a *= vB.a; if (a < 0.01) discard; gl_FragColor = vec4(c * uLight * l, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class Particles {
  constructor(max = 900, solid = false) {
    this.max = max; this.head = 0; this.live = 0;
    this.p = new Float32Array(max * 3); this.v = new Float32Array(max * 3); this.life = new Float32Array(max); this.age = new Float32Array(max);
    this.size = new Float32Array(max); this.grow = new Float32Array(max); this.grav = new Float32Array(max); this.drag = new Float32Array(max); this.spin = new Float32Array(max); this.rot = new Float32Array(max);
    this.rgb = new Float32Array(max * 4); this.shape = new Float32Array(max); this.st = new Float32Array(max);
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    for (const [k, n] of [['A', 'iA'], ['B', 'iB'], ['C', 'iC']]) { this[k] = new Float32Array(max * 4); g.setAttribute(n, new THREE.InstancedBufferAttribute(this[k], 4).setUsage(THREE.DynamicDrawUsage)); }
    this.light = new THREE.Vector3(1, 1, 1);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: solid, uniforms: { uLight: { value: this.light } } }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = solid ? 19 : 20;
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

const LANDS = [0, B.chest, B.head];                     // what of a man strikes the ground hard: hips, chest, helmet
const rnd = (a, b) => a + Math.random() * (b - a);
/** Effects by event. weather: 'clear' | 'rain' | 'snow'. amount scales the count per quality tier. */
const SEEN = 0.022;      // a ball in flight is at least this share of the picture long
export class Effects {
  constructor({ max = 900, amount = 1 } = {}) {
    this.bits = new Particles(max, true); this.haze = new Particles(Math.round(max * 0.45)); this.group = new THREE.Group(); this.group.add(this.bits.mesh, this.haze.mesh); this.group.userData.marks = [];
    this.amount = amount; this.weather = 'clear'; this.men = []; this.film = null; this.at = 0; this.from = null;
  }
  clear() { this.bits.life.fill(0); this.haze.life.fill(0); this.men.length = 0; }
  /** How far the picture goes on by this frame. A film has a clock of its own, may jump, and leaves no second set of prints in the turf. */
  time(film, dt) {
    if (film !== this.film) { this.film = film; this.at = film ? film.t : 0; this.clear(); } if (!film) return dt;
    const from = this.at, go = film.t - from; this.at = film.t; if (go < 0 || go > 0.15) { this.clear(); return 0; }
    for (const e of film.tape.events) if (e.type === 'hit' && e.at > from && e.at <= film.t) this.impact(e.x, e.y, e.z, e.impulse); return go;
  }
  /** n loose things leave the ground around x z, outwards from it and on the way vx vz goes; up: how fast at most (m/s); size: half their width (m). Torn grass is paler than the turf and soil darker: what has the colour of the field cannot be seen flying over it. */
  spray(n, x, z, vx, vz, { r = 0.1, out = 1, up = 2, size = 0.008, clods = false }) {
    const wet = this.weather === 'rain', snow = this.weather === 'snow', plastic = this.group.userData.plastic;
    for (let i = 0; i < n; i++) {
      const a = rnd(0, 6.28), s = out * rnd(0.3, 1), c = rnd(0.7, 1.3), x0 = x + Math.cos(a) * r * rnd(0.3, 1), z0 = z + Math.sin(a) * r * rnd(0.3, 1), u = vx * rnd(0.5, 1.1) + Math.cos(a) * s, w = vz * rnd(0.5, 1.1) + Math.sin(a) * s, v = up * rnd(0.35, 1);
      if (snow) this.haze.spawn(x0, 0.03, z0, u * 0.8, v * 0.8, w * 0.8, { life: rnd(0.4, 0.9), size: size * rnd(1.6, 4), grow: 0.07, gravity: 5, drag: 1.6, color: [0.9, 0.94, 1], alpha: 0.85, shape: 0 });
      else if (wet && !clods && i % 2) this.haze.spawn(x0, 0.02, z0, u * 1.2, v, w * 1.2, { life: rnd(0.25, 0.5), size: size * rnd(0.7, 1.5), color: [0.75, 0.82, 0.88], alpha: 0.6, shape: 2, stretch: 1.6 });
      else if (clods && !plastic) this.bits.spawn(x0, 0.04, z0, u, v, w, { life: rnd(0.8, 1.3), size: size * rnd(0.55, 1.25), color: [0.050 * c, 0.033 * c, 0.019 * c], spin: rnd(-11, 11), stretch: rnd(0.65, 1.1), drag: 0.35, shape: 3 + Math.random() * 0.99 });   // a divot
      else { const g = !plastic && Math.random() < 0.45; this.bits.spawn(x0, 0.03, z0, u, v, w, { life: rnd(0.5, 1), size: size * rnd(0.6, 1.3) * (g ? 0.8 : 1), color: g ? [0.27 * c, 0.40 * c, 0.095 * c] : plastic ? [0.012, 0.012, 0.013] : [0.045 * c, 0.031 * c, 0.018 * c], spin: rnd(-14, 14), stretch: g ? rnd(1.6, 3.2) : 1, drag: 0.8 }); }   // loose blades that turn in the air, crumbs of soil, or the black rubber of artificial turf that hops
    }
  }
  /** A foot plants hard, or a body slides: strength 0..1, vx vz where it throws what it tears out. The turf keeps the mark: world.js collects them. */
  scuff(x, z, vx, vz, strength) {
    if (!this.film) this.group.userData.marks.push(strength < 0.3 ? { x, z, r: 0.17, kind: 'scuff', strength: 0.10 + strength } : { x, z, r: 0.45 + 0.3 * strength, kind: 'slide', strength: 0.22 + 0.25 * strength });
    const f = this.amount, n = (3 + 20 * strength) * f; this.spray(Math.round(n), x, z, vx * 0.4, vz * 0.4, { out: 0.5 + 1.1 * strength, up: 1.1 + 2.0 * strength, size: 0.006 + 0.006 * strength });
    if (strength > 0.2) this.spray(Math.round((1 + 5 * strength) * f), x, z, vx * 0.45, vz * 0.45, { r: 0.05, out: 0.35 + 0.5 * strength, up: 1.7 + 1.6 * strength, size: 0.016 + 0.018 * strength, clods: true });
    if (Math.abs(((z / 4.572) % 1 + 1.5) % 1 - 0.5) * 4.572 < 0.12 && this.weather === 'clear') for (let i = 0; i < 1 + 4 * strength * f; i++) this.haze.spawn(x + rnd(-0.1, 0.1), 0.04, z + rnd(-0.05, 0.05), vx * 0.12 + rnd(-0.3, 0.3), rnd(0.15, 0.5), vz * 0.12 + rnd(-0.3, 0.3), { life: rnd(0.5, 0.9), size: 0.03, grow: 0.28, gravity: 0.2, drag: 2.4, color: [0.80, 0.82, 0.76], alpha: 0.18, shape: 0 });   // chalk
  }
  /** A man lands on the turf or slides over it on his back: v how fast he comes down, vx vz where he goes on to. What lies on the grass jumps, dust hangs over it for a moment. */
  thud(x, z, vx, vz, v) {
    const k = Math.min(1, Math.max(0.1, (v - 1) / 2.6)), f = this.amount, wet = this.weather === 'rain', snow = this.weather === 'snow', plastic = this.group.userData.plastic, u = vx * 0.35, w = vz * 0.35;
    if (!this.film) this.group.userData.marks.push({ x, z, r: 0.55 + 0.25 * k, kind: 'slide', strength: 0.35 + 0.15 * k });
    this.spray(Math.round((14 + 80 * k) * f), x, z, u, w, { r: 0.32, out: 1.1 + 1.9 * k, up: 1.4 + 2.3 * k, size: 0.011 });            // a crown of it, thrown outwards from under him
    this.spray(Math.round((2 + 24 * k) * f), x, z, u, w, { r: 0.26, out: 0.7 + 1.1 * k, up: 1.8 + 2.3 * k, size: 0.022 + 0.018 * k, clods: true });
    const dust = snow ? [0.92, 0.95, 1] : wet ? [0.72, 0.78, 0.82] : plastic ? [0.20, 0.20, 0.20] : [0.50, 0.44, 0.31];
    for (let i = 0, n = Math.round((2 + 9 * k) * Math.min(1, 0.4 + f)); i < n; i++) { const a = rnd(0, 6.28), s = rnd(0.4, 1.5) * (0.5 + k); this.haze.spawn(x + Math.cos(a) * 0.25, rnd(0.06, 0.18), z + Math.sin(a) * 0.25, vx * 0.22 + Math.cos(a) * s, rnd(0.2, 0.7), vz * 0.22 + Math.sin(a) * s, { life: rnd(0.7, 1.4), size: rnd(0.09, 0.18), grow: rnd(0.4, 0.8), gravity: 0.05, drag: 2.6, color: dust, alpha: (snow ? 0.32 : wet ? 0.18 : 0.20) * (0.4 + 0.6 * k), shape: 0 }); }
  }
  /** Two men collide at a point. impulse in newton seconds. Sweat leaves the helmets, bright in the floodlight, and four feet dig in. */
  impact(x, y, z, impulse) {
    const k = Math.min(1, impulse / 700), f = this.amount; if (k < 0.2) return;
    for (let i = 0; i < 34 * k * f; i++) { const a = rnd(0, 6.28), s = rnd(0.6, 3.2) * k; this.haze.spawn(x + rnd(-0.15, 0.15), y + rnd(-0.1, 0.3), z + rnd(-0.15, 0.15), Math.cos(a) * s, rnd(0.4, 3) * k, Math.sin(a) * s, { life: rnd(0.3, 0.7), size: rnd(0.004, 0.010), color: [1.1, 1.15, 1.2], alpha: 0.7, shape: 2, drag: 1.6 }); }
    if (k > 0.45) { for (let i = 0; i < 7 * f; i++) this.haze.spawn(x + rnd(-0.2, 0.2), y + rnd(0, 0.2), z + rnd(-0.2, 0.2), rnd(-0.7, 0.7), rnd(0, 0.5), rnd(-0.7, 0.7), { life: rnd(0.35, 0.75), size: 0.09, grow: 0.9, gravity: 0, drag: 2.5, color: [0.8, 0.82, 0.86], alpha: 0.13 * k, shape: 0 }); this.spray(Math.round(22 * k * f), x, z, 0, 0, { r: 0.4, out: 1.3, up: 2.0 * k, size: 0.010 }); this.spray(Math.round(5 * k * f), x, z, 0, 0, { r: 0.4, out: 0.8, up: 2.6 * k, size: 0.026, clods: true }); }
  }
  /**
   * A ball in the air has to be found at a glance: behind a pass or a kick hangs a short bright streak that runs out to nothing, and from far away the ball is
   * drawn a little larger than it is. p: where it is drawn, size: how tall the picture is there in metres. Returns how large to draw it.
   */
  flight(ball, p, size) {
    if (!ball || ball.state !== 'air' || ball.kind !== 'pass' && ball.kind !== 'kick') { this.from = null; return 1; }
    const o = this.from || (this.from = { x: p.x, y: p.y, z: p.z }), dx = p.x - o.x, dy = p.y - o.y, dz = p.z - o.z, d = Math.hypot(dx, dy, dz), w = Math.max(0.06, 0.0045 * size), n = d > 3 ? 0 : Math.round(d / (0.5 * w));
    for (let i = 1; i <= n; i++) { const k = i / n; this.haze.spawn(o.x + dx * k, o.y + dy * k, o.z + dz * k, 0, 0, 0, { life: 0.30 + 0.02 * Math.random(), size: w, grow: -2.6 * w, gravity: 0, drag: 0, color: [1.15, 1.08, 0.86], alpha: 0.19, shape: 0 }); }
    if (n || d > 3) { o.x = p.x; o.y = p.y; o.z = p.z; } return Math.min(1.7, Math.max(1, SEEN * size / 0.28));
  }
  /** Watches one man's drawn body, every frame: his shoes tear at the turf when they land, the harder the more he turns or brakes on them; in the cold his breath shows. */
  step(i, W, dt) {
    if (!(dt > 0)) return; const p = W.p, x = p[0], z = p[2], m = this.men[i] ||= { x, z, vx: 0, vz: 0, at: LANDS.map((b) => p[b * 3 + 1]), fall: [0, 0, 0], rest: 0, last: 0, slid: 0, up: [0, 0], push: [0, 0], next: rnd(0, 2), puff: 0 }, vx = (x - m.x) / dt, vz = (z - m.z) / dt;
    m.x = x; m.z = z; if (Math.hypot(vx, vz) > 14) { m.vx = m.vz = 0; m.fall.fill(0); for (let j = 0; j < 3; j++) m.at[j] = p[LANDS[j] * 3 + 1]; return; }    // he was put somewhere else
    m.rest -= dt;
    for (let j = 0; j < 3; j++) { // it came down fast, and the grass has stopped it
      const t = LANDS[j] * 3, y = p[t + 1], v = (m.at[j] - y) / dt; m.at[j] = y;
      if (y > 0.40 || m.fall[j] < 1.5 || v > 0.45 * m.fall[j]) { m.fall[j] = Math.max(v, m.fall[j] * (1 - Math.min(1, dt * 5))); continue; }
      if (m.rest <= 0 || m.fall[j] > 1.3 * m.last) { m.last = m.fall[j]; m.rest = 0.22; m.slid = 0.12; this.thud(p[t], p[t + 2], vx, vz, m.last); } m.fall[j] = 0;
    }
    if (Math.min(m.at[0], m.at[1]) < 0.30 && (m.slid -= dt) <= 0) { const fast = Math.hypot(vx, vz); if (fast > 1.5) { m.slid = 0.09; this.scuff(x + rnd(-0.15, 0.15), z + rnd(-0.15, 0.15), vx * 1.3, vz * 1.3, Math.min(0.6, 0.12 + fast * 0.08)); } }   // he slides over it on his back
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
    this.haze.spawn(p[h * 3] + o[0], p[h * 3 + 1] + o[1], p[h * 3 + 2] + o[2], vx * 0.6 + (o[0] / c) * 0.8, 0.10, vz * 0.6 + (o[2] / c) * 0.8, { life: rnd(0.8, 1.3), size: 0.045, grow: 0.24, gravity: -0.12, drag: 1.6, color: [0.80, 0.84, 0.92], alpha: 0.13, shape: 0, spin: rnd(-1, 1) });
    if (++m.puff > 5) { m.puff = 0; m.next = rnd(1.3, 2.4) - Math.min(0.8, speed * 0.12); } else m.next = 0.07;
  }
  update(dt) { this.bits.update(dt); this.haze.update(dt); }
}
