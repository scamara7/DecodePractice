// Graphics painted on the turf: rings, discs, zones, lines, arrows. Players stand on them, never under them.
// Everything is one instanced quad drawn by distance functions, so it is sharp at any resolution, plus one
// ribbon mesh for curved paths. Two draw calls however much is shown.
import * as THREE from 'three';

const KIND = { zone: 0, disc: 1, ring: 2, line: 3, arrow: 4, chevron: 5, glow: 6, cone: 7, arc: 8 };
const MAX = 160;

const VERT = /* glsl */`
attribute vec4 iPos;    // x, z, half width, half length
attribute vec4 iDir;    // cos, sin, kind, p
attribute vec4 iCol;
attribute vec4 iEx;     // line width, dash length, phase, corner radius (of a line: how much the grass shows through)
uniform float uLift;
varying vec2 vP; varying vec2 vH; varying vec4 vC; varying vec4 vE; varying float vK; varying float vPar;
#include <common>
#include <logdepthbuf_pars_vertex>
void main(){
  vec2 h = iPos.zw + 0.25; vP = position.xy * h; vH = iPos.zw; vC = iCol; vE = iEx; vK = iDir.z; vPar = iDir.w;
  vec2 w = vec2(vP.x * iDir.x + vP.y * iDir.y, -vP.x * iDir.y + vP.y * iDir.x) + iPos.xy;
  vec4 mvPosition = viewMatrix * vec4(w.x, uLift, w.y, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <logdepthbuf_vertex>
}`;
const FRAG = /* glsl */`
precision highp float;
varying vec2 vP; varying vec2 vH; varying vec4 vC; varying vec4 vE; varying float vK; varying float vPar;
uniform float uTime; uniform float uGain; uniform sampler2D uBlades;
float box(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
void main(){
  float px = length(fwidth(vP)) * 0.75; int k = int(vK + 0.5); float a = 0.0; float w = vE.x;
  if (k == 0) {                                  // zone: tinted floor, bright border, faint diagonal weave
    float d = box(vP, vH, vE.w); float body = smoothstep(px, -px, d);
    float rim = smoothstep(px, -px, abs(d + w * 0.5) - w * 0.5);
    float inner = exp(d * 1.1) * 0.55;
    float weave = smoothstep(0.42, 0.5, abs(fract((vP.x + vP.y) * 0.45 + uTime * 0.06) - 0.5));
    a = body * (0.34 + inner * 0.5 + weave * 0.16); a = max(a, rim * 0.95);
  } else if (k == 1) { float d = length(vP) - vH.x; a = smoothstep(px, -px, d); a *= 0.55 + 0.45 * smoothstep(-vH.x, 0.0, d);
  } else if (k == 2) { float d = length(vP) - vH.x + w * 0.5; a = smoothstep(px, -px, abs(d) - w * 0.5);
    float t = atan(vP.x, vP.y) / 6.2831853 + 0.5; if (vPar < 0.999) a *= mix(0.22, 1.0, step(t, vPar));
    if (vE.y > 0.0) a *= smoothstep(0.35, 0.65, abs(fract(t * vE.y + uTime * 0.25) - 0.5) * 2.0);
  } else if (k == 3) { float d = box(vP, vec2(w * 0.5, vH.y), w * 0.5); a = smoothstep(px, -px, d);
    a *= 1.0 - vE.w * clamp(1.6 - px * 30.0, 0.0, 1.0) * textureLod(uBlades, vP * 1.6, log2(px * 205.0)).r; // blades of grass stand in it
    if (vE.y > 0.0) { float s = abs(fract((vP.y + vE.z) / vE.y) - 0.5) * vE.y; a *= smoothstep(px, -px, s - vE.y * 0.29); }
  } else if (k == 4) { // arrow head pointing along +y
    vec2 p = vP; float d = max(abs(p.x) * 0.86 + p.y * 0.5 - vH.x * 0.5, -p.y - vH.x * 0.5); a = smoothstep(px, -px, d);
  } else if (k == 5) { vec2 p = vP; p.y = mod(p.y - uTime * vE.z + vE.y * 40.0, vE.y) - vE.y * 0.5; float d = abs(p.y + abs(p.x) * 0.7) - w; a = smoothstep(px, -px, max(d, abs(p.x) - vH.x)); a *= smoothstep(-vH.y, -vH.y + 1.0, vP.y) * smoothstep(vH.y, vH.y - 1.0, vP.y);
  } else if (k == 7) { float y = vP.y / vH.y * 0.5 + 0.5; a = smoothstep(vH.x * y, vH.x * y * 0.3, abs(vP.x)) * smoothstep(0.02, 0.2, y) * smoothstep(1.0, 0.72, y); // a beam: narrow at -y, soft at its sides
  } else if (k == 8) { float d = length(vP) - vH.x + w * 0.5, t = abs(atan(vP.x, vP.y)) / 3.14159265; a = smoothstep(px, -px, abs(d) - w * 0.5) * smoothstep(vPar, vPar * 0.55, t); // a piece of a ring, in the middle of it its direction
  } else { float d = length(vP / vH); a = pow(max(0.0, 1.0 - d), 1.6); }
  a *= vC.a; if (a < 0.004) discard;
  gl_FragColor = vec4(vC.rgb * uGain, a);
  #include <colorspace_fragment>
}`;

const RVERT = /* glsl */`
attribute vec2 aSide; attribute vec4 aCol; attribute vec4 aInfo; // side -1..1, distance; colour; width, dash, total, phase
uniform float uLift; varying vec4 vC; varying vec4 vI; varying vec2 vS;
void main(){ vC = aCol; vI = aInfo; vS = aSide; gl_Position = projectionMatrix * viewMatrix * vec4(position.x, position.y + uLift, position.z, 1.0); }`;
const RFRAG = /* glsl */`
precision highp float; varying vec4 vC; varying vec4 vI; varying vec2 vS; uniform float uGain;
void main(){ float px = fwidth(vS.x) * 0.8; float a = smoothstep(1.0, 1.0 - px * 2.0, abs(vS.x));
  if (vI.y > 0.0) { float s = abs(fract((vS.y - vI.w) / vI.y) - 0.5) * vI.y, p2 = fwidth(vS.y); a *= smoothstep(p2, -p2, s - vI.y * 0.29); }
  a *= vC.a * smoothstep(0.0, 0.4, vS.y); if (a < 0.004) discard; gl_FragColor = vec4(vC.rgb * uGain, a);
  #include <colorspace_fragment>
}`;

const _c = new THREE.Color();
/** What the grass hides of a line painted on it: blades that lean across it. 0.62 m, then it repeats. */
function tuft(n = 128) {
  const a = new Uint8Array(n * n); let s = 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 1100; i++) { const x = r() * n | 0, y = r() * n | 0, long = 5 + r() * 13 | 0, v = 70 + r() * 185; for (let k = 0; k < long; k++) { const o = y * n + (x + k) % n; a[o] = Math.max(a[o], v * (1 - k / long)); } }
  const t = new THREE.DataTexture(a, n, n, THREE.RedFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.unpackAlignment = 1; t.needsUpdate = true; return t;
}

export class GroundGraphics {
  constructor(lift = 0.040) {                                   // a finger over the tips of the grass (field.js)
    this.group = new THREE.Group(); this.n = 0; this.v = 0;
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 2, 1, 0, 3, 2]);
    for (const [k, name] of [['P', 'iPos'], ['D', 'iDir'], ['C', 'iCol'], ['E', 'iEx']]) { this[k] = new Float32Array(MAX * 4); g.setAttribute(name, new THREE.InstancedBufferAttribute(this[k], 4).setUsage(THREE.DynamicDrawUsage)); }
    this.uniforms = { uTime: { value: 0 }, uGain: { value: 1 }, uLift: { value: lift }, uBlades: { value: tuft() } };
    const base = { transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: this.uniforms, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, toneMapped: false };
    this.quads = new THREE.Mesh(g, new THREE.ShaderMaterial({ ...base, vertexShader: VERT, fragmentShader: FRAG }));
    this.quads.frustumCulled = false; this.quads.renderOrder = 5; this.group.add(this.quads);
    // ribbons
    const V = this.maxV = 6000, r = new THREE.BufferGeometry();
    this.rp = new Float32Array(V * 3); this.rs = new Float32Array(V * 2); this.rc = new Float32Array(V * 4); this.ri = new Float32Array(V * 4);
    r.setAttribute('position', new THREE.BufferAttribute(this.rp, 3).setUsage(THREE.DynamicDrawUsage)); r.setAttribute('aSide', new THREE.BufferAttribute(this.rs, 2).setUsage(THREE.DynamicDrawUsage));
    r.setAttribute('aCol', new THREE.BufferAttribute(this.rc, 4).setUsage(THREE.DynamicDrawUsage)); r.setAttribute('aInfo', new THREE.BufferAttribute(this.ri, 4).setUsage(THREE.DynamicDrawUsage));
    const idx = new Uint16Array(V * 3); this.idx = idx; r.setIndex(new THREE.BufferAttribute(idx, 1).setUsage(THREE.DynamicDrawUsage)); this.ni = 0;
    this.ribbons = new THREE.Mesh(r, new THREE.ShaderMaterial({ ...base, vertexShader: RVERT, fragmentShader: RFRAG }));
    this.ribbons.frustumCulled = false; this.ribbons.renderOrder = 6; this.group.add(this.ribbons);
  }
  begin(time) { this.n = 0; this.v = 0; this.ni = 0; this.uniforms.uTime.value = time; }

  add(kind, x, z, hw, hl, color, alpha, { yaw = 0, width = 0.12, dash = 0, phase = 0, radius = 0.6, part = 1, grass = 0 } = {}) {
    if (this.n >= MAX) return; const i = this.n++ * 4; _c.set(color);
    this.P[i] = x; this.P[i + 1] = z; this.P[i + 2] = hw; this.P[i + 3] = hl;
    this.D[i] = Math.cos(yaw); this.D[i + 1] = Math.sin(yaw); this.D[i + 2] = KIND[kind]; this.D[i + 3] = part;
    this.C[i] = _c.r; this.C[i + 1] = _c.g; this.C[i + 2] = _c.b; this.C[i + 3] = alpha;
    this.E[i] = width; this.E[i + 1] = dash; this.E[i + 2] = phase; this.E[i + 3] = kind === 'line' ? grass : radius;
  }
  zone(x, z, w, h, color, alpha = 0.5) { this.add('zone', x, z, w, h, color, alpha, { width: 0.16, radius: Math.min(w, h) * 0.35 }); }
  ring(x, z, r, color, alpha = 1, o) { this.add('ring', x, z, r, r, color, alpha, o); }
  /** A piece of a ring in the direction yaw; part: how much of the way round, 0..1. */
  arc(x, z, r, yaw, part, color, alpha = 1, width = 0.14) { this.add('arc', x, z, r, r, color, alpha, { yaw, part, width }); }
  disc(x, z, r, color, alpha = 1) { this.add('disc', x, z, r, r, color, alpha); }
  glow(x, z, r, color, alpha = 0.5) { this.add('glow', x, z, r, r, color, alpha); }
  line(x0, z0, x1, z1, color, alpha = 1, o = {}) {
    const dx = x1 - x0, dz = z1 - z0, l = Math.hypot(dx, dz); if (l < 0.02) return;
    this.add('line', (x0 + x1) / 2, (z0 + z1) / 2, (o.width || 0.12), l / 2, color, alpha, { ...o, yaw: Math.atan2(dx, dz) });
  }
  /** A beam of light on the grass from one point to another, w metres wide at the far end. */
  cone(x0, z0, x1, z1, w, color, alpha = 1) { const dx = x1 - x0, dz = z1 - z0; this.add('cone', (x0 + x1) / 2, (z0 + z1) / 2, w / 2, Math.hypot(dx, dz) / 2, color, alpha, { yaw: Math.atan2(dx, dz) }); }
  arrow(x, z, yaw, size, color, alpha = 1) { this.add('arrow', x, z, size, size, color, alpha, { yaw }); }

  /** A path on the ground (or in the air when points have y). pts: [{x, z, y?, w?}], w: how much of the width is left at this point. */
  path(pts, color, alpha = 1, { width: wide = 0.16, dash = 0, phase = 0, head = 0 } = {}) {
    const n = pts.length; if (n < 2 || this.v + n * 2 > this.maxV) return; _c.set(color);
    let len = 0; const v0 = this.v;
    for (let i = 0; i < n; i++) {
      const p = pts[i], a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
      let dx = b.x - a.x, dz = b.z - a.z; const l = Math.hypot(dx, dz) || 1, width = wide * (p.w ?? 1); dx /= l; dz /= l;
      if (i) len += Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z);
      for (let s = -1; s <= 1; s += 2) {
        const k = this.v++, w = width * 0.5 * s;
        this.rp[k * 3] = p.x - dz * w; this.rp[k * 3 + 1] = p.y || 0; this.rp[k * 3 + 2] = p.z + dx * w;
        this.rs[k * 2] = s; this.rs[k * 2 + 1] = len;
        this.rc[k * 4] = _c.r; this.rc[k * 4 + 1] = _c.g; this.rc[k * 4 + 2] = _c.b; this.rc[k * 4 + 3] = alpha;
        this.ri[k * 4] = width; this.ri[k * 4 + 1] = dash; this.ri[k * 4 + 2] = 0; this.ri[k * 4 + 3] = phase;
      }
      if (i) { const q = v0 + i * 2; this.idx.set([q - 2, q - 1, q, q, q - 1, q + 1], this.ni); this.ni += 6; }
    }
    if (head) { const a = pts[n - 2], b = pts[n - 1]; this.arrow(b.x, b.z, Math.atan2(b.x - a.x, b.z - a.z), head, color, alpha); }
  }
  end() {
    const g = this.quads.geometry; g.instanceCount = this.n; this.quads.visible = this.n > 0;
    for (const k of ['iPos', 'iDir', 'iCol', 'iEx']) { const a = g.attributes[k]; a.clearUpdateRanges(); a.addUpdateRange(0, this.n * 4); a.needsUpdate = true; }
    const r = this.ribbons.geometry; r.setDrawRange(0, this.ni); this.ribbons.visible = this.ni > 0;
    if (this.ni) { for (const [k, w] of [['position', 3], ['aSide', 2], ['aCol', 4], ['aInfo', 4]]) { const a = r.attributes[k]; a.clearUpdateRanges(); a.addUpdateRange(0, this.v * w); a.needsUpdate = true; } r.index.clearUpdateRanges(); r.index.addUpdateRange(0, this.ni); r.index.needsUpdate = true; }
  }
}

/** The down and the distance, painted on the grass beside the ball like television does: on the colour of the team that has it, thin enough for the blades to show. One textured quad, redrawn only when the words change. */
/** Blades over painted words, 1024 x 256. Drawn once: 2600 strokes are too many for a moment in which play goes on. */
let blades = null;
const grassOver = () => {
  if (blades) return blades; blades = document.createElement('canvas'); blades.width = 1024; blades.height = 256; const g = blades.getContext('2d'); let s = 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 2600; i++) { g.globalAlpha = 0.10 + r() * 0.34; g.fillRect(r() * 1024, r() * 256, 1.5 + r() * 3, 4 + r() * 11); } return blades;
};
export class TurfWords {
  constructor(parent) { this.parent = parent; this.mesh = null; this.text = ''; }
  hide() { if (this.mesh) this.mesh.visible = false; }
  /** yaw: the way the reader looks. x, z: middle of the words. color: what they stand on. */
  show(text, x, z, yaw, color = '#0c0c0d', ink = '#ffffff', alpha = 1, size = 5) {
    if (!this.mesh) {
      const c = this.canvas = document.createElement('canvas'); c.width = 1024; c.height = 256; const t = this.tex = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
      const g = new THREE.PlaneGeometry(1, 0.25); g.rotateX(-Math.PI / 2);
      this.mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); this.mesh.renderOrder = 4; this.mesh.position.y = 0.035; this.parent.add(this.mesh);
    }
    const key = text + color; if (key !== this.text) { this.text = key; this.draw(text, color, ink); }
    const m = this.mesh; m.visible = alpha > 0.02; m.material.opacity = alpha * 0.9; m.position.x = x; m.position.z = z; m.rotation.y = yaw + Math.PI; m.scale.set(size, 1, size * 1.75);
  }
  draw(text, color, ink) {
    const c = this.canvas, g = c.getContext('2d'); g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, 1024, 256); g.font = "900 188px Archivo, 'Arial Black', sans-serif"; try { g.fontStretch = 'extra-condensed'; } catch { /* older Safari keeps the normal width */ }
    const w = Math.min(980, g.measureText(text).width + 150), x0 = 512 - w / 2, slab = (a, b) => { g.beginPath(); g.moveTo(a + 46, 14); g.lineTo(b, 14); g.lineTo(b - 46, 242); g.lineTo(a, 242); g.closePath(); g.fill(); };
    g.globalAlpha = 0.78; g.fillStyle = color; slab(x0, x0 + w); g.globalAlpha = 1; g.fillStyle = ink; slab(x0 - 34, x0 - 14 + 28);
    g.textBaseline = 'middle'; g.textAlign = 'center'; g.setTransform(1, 0, -0.16, 1, 22, 0); g.fillText(text, 512, 139, 860); g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = 'destination-out'; g.drawImage(grassOver(), 0, 0); this.tex.needsUpdate = true;                              // the grass pushes through
  }
}
