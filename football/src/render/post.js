// From light to picture. The scene is drawn once into an HDR target; everything after that is a glare pyramid at a
// quarter of the size or less, and ONE full-screen pass that upscales, sharpens, adds glare, darkens the corners,
// applies the film curve and the colour grade (one lookup in a small 3D table) and dithers. Phones stop there.
// Ambient occlusion (high and ultra) and depth of field (replays and close-ups) join only when they are wanted.
//
// The world leaves its look for the hour and the weather in scene.userData.look; the lookup table follows it.
import * as THREE from 'three';
import { createQuality } from './quality.js';

// ---- film curve and grade, in plain JavaScript so it can be tested ---------------------------------------------
export const LUT_SIZE = 32, LUT_K = 64, LUT_MAX = 16;          // the table covers light from 0 to 16 times card white

const mix = (a, b, t) => a + (b - a) * t;
const sat = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (a, b, v) => { const t = sat((v - a) / (b - a)); return t * t * (3 - 2 * t); };
export const encodeSRGB = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);

/** Film curve: a soft toe, a straight middle so that team colours stay true, a long shoulder. 1 = display white. */
export function filmCurve(x, { slope = 1, toe = 1.25, from = 0.2, length = 0.38 } = {}) {
  if (x <= 0) return 0;
  const l0 = ((1 - from) * length) / slope, s0 = from + l0, s1 = from + slope * l0, k = slope / (1 - s1);
  const low = 1 - smooth(0, from, x), high = x > s0 ? 1 : 0;
  return from * Math.pow(x / from, toe) * low + (from + slope * (x - from)) * (1 - low - high) + (1 - (1 - s1) * Math.exp(-k * (x - s0))) * high;
}

/** Scene light (linear, 1 = card white) to display colour (sRGB encoded, 0..1) for a grade. */
export function gradeColor(rgb, g = {}) {
  const { tint = [1, 1, 1], contrast = 1, saturation = 1, shadows = [0, 0, 0], highlights = [1, 1, 1], lift = 0, curve } = g;
  let r = rgb[0] * tint[0], gr = rgb[1] * tint[1], b = rgb[2] * tint[2];
  // Contrast pivots on middle grey, in stops.
  const stops = (v) => (v <= 0 ? 0 : 0.18 * Math.pow(v / 0.18, contrast));
  r = stops(r); gr = stops(gr); b = stops(b);
  // Let very strong colours leak a little into the other channels before the curve: glare and neon go towards
  // white the way film does it, instead of clipping to a flat primary.
  const leak = 0.055, sum = r + gr + b, inset = (v) => v * (1 - 3 * leak) + sum * leak;
  r = filmCurve(inset(r), curve); gr = filmCurve(inset(gr), curve); b = filmCurve(inset(b), curve);
  const back = leak * 0.8, s2 = r + gr + b, outset = (v) => (v - s2 * back) / (1 - 3 * back);
  r = outset(r); gr = outset(gr); b = outset(b);
  const y = Math.max(0, 0.2126 * r + 0.7152 * gr + 0.0722 * b), dark = (1 - smooth(0, 0.35, y)), light = smooth(0.25, 1, y);
  const finish = (v, i) => {
    v = y + (v - y) * saturation;
    v = v * mix(1, highlights[i], light) + shadows[i] * dark;
    return sat(encodeSRGB(sat(v)) * (1 - lift) + lift);
  };
  return [finish(r, 0), finish(gr, 1), finish(b, 2)];
}

/** Position 0..1 in the table for an amount of light, and back. The shader does the same sum. */
export const lutCoord = (x) => Math.log2(1 + LUT_K * x) / Math.log2(1 + LUT_K * LUT_MAX);
export const lutLight = (t) => (Math.pow(2, t * Math.log2(1 + LUT_K * LUT_MAX)) - 1) / LUT_K;

/** The grade baked into a 3D table, RGBA bytes, red fastest. */
export function bakeLut(grade, size = LUT_SIZE) {
  const out = new Uint8Array(size * size * size * 4), axis = Array.from({ length: size }, (_, i) => lutLight(i / (size - 1)));
  let o = 0;
  for (let b = 0; b < size; b++) for (let g = 0; g < size; g++) for (let r = 0; r < size; r++) {
    const c = gradeColor([axis[r], axis[g], axis[b]], grade);
    for (let k = 0; k < 3; k++) out[o++] = Math.round(c[k] * 255);
    out[o++] = 255;
  }
  return out;
}

export const NEUTRAL_LOOK = { exposure: 1, glare: 0.9, vignette: 0.22, grain: 0.014, grade: {}, version: 0 };

// ---- shaders ------------------------------------------------------------------------------------------------
const HEAD = /* glsl */`
precision highp float; precision highp int; precision highp sampler2D; precision highp sampler3D;
in vec2 vUv; layout(location = 0) out vec4 outColor;
float m3(vec3 c) { return max(c.r, max(c.g, c.b)); }
vec3 squeeze(vec3 c) { return c / (1. + m3(c)); }                  // averaging squeezed light keeps edges smooth next to lamps
vec3 unsqueeze(vec3 c) { return c / max(1. - m3(c), 2e-3); }
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
`;
const VERT = /* glsl */`
in vec3 position; out vec2 vUv;
void main() { vUv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }`;

const GLARE_FIRST = /* glsl */`${HEAD}
uniform sampler2D tMap; uniform vec2 uTexel; uniform vec2 uKnee;
vec3 bright(vec2 o) {
  vec3 c = texture(tMap, vUv + o * uTexel).rgb; float m = m3(c);
  if (!(m >= 0.)) return vec3(0);                                 // a stray NaN must not spread over the whole picture
  c *= min(1., 48. / max(m, 1e-3)); m = min(m, 48.);
  return c * smoothstep(uKnee.x, uKnee.y, m) / (1. + m);
}
void main() {                                                     // four bilinear taps see all sixteen texels, so small glints cannot flicker
  vec3 a = bright(vec2(-1, -1)), b = bright(vec2(1, -1)), c = bright(vec2(-1, 1)), d = bright(vec2(1, 1)), s = (a + b + c + d) * .25;
  outColor = vec4(unsqueeze(s), 1.);
}`;
const GLARE_DOWN = /* glsl */`${HEAD}
uniform sampler2D tMap; uniform vec2 uTexel;
vec3 t(float x, float y) { return texture(tMap, vUv + vec2(x, y) * uTexel).rgb; }
void main() {
  vec3 c = t(0., 0.) * .125 + (t(-2., -2.) + t(2., -2.) + t(-2., 2.) + t(2., 2.)) * .03125
    + (t(0., -2.) + t(-2., 0.) + t(2., 0.) + t(0., 2.)) * .0625 + (t(-1., -1.) + t(1., -1.) + t(-1., 1.) + t(1., 1.)) * .125;
  outColor = vec4(c, 1.);
}`;
const GLARE_UP = /* glsl */`${HEAD}
uniform sampler2D tMap; uniform vec2 uTexel; uniform float uGain;
vec3 t(float x, float y) { return texture(tMap, vUv + vec2(x, y) * uTexel).rgb; }
void main() {
  vec3 c = t(0., 0.) * 4. + (t(-1., 0.) + t(1., 0.) + t(0., -1.) + t(0., 1.)) * 2. + t(-1., -1.) + t(1., -1.) + t(-1., 1.) + t(1., 1.);
  outColor = vec4(c * uGain / 16., 1.);
}`;

const DEPTH = /* glsl */`
uniform sampler2D tDepth; uniform vec4 uProj; uniform vec2 uNearFar;  // uProj: scale xy, shift zw of the projection
float depthAt(vec2 uv) { float d = textureLod(tDepth, uv, 0.).r; return uNearFar.x * uNearFar.y / (uNearFar.y - d * (uNearFar.y - uNearFar.x)); }
vec3 viewAt(vec2 uv) { float z = depthAt(uv); return vec3((uv * 2. - 1. + uProj.zw) * z / uProj.xy, -z); }
`;
const AO = /* glsl */`${HEAD}${DEPTH}
uniform vec2 uTexel; uniform float uRadius;
void main() {
  vec3 p = viewAt(vUv);
  if (-p.z > 140.) { outColor = vec4(1); return; }
  vec3 l = viewAt(vUv - vec2(uTexel.x, 0)), r = viewAt(vUv + vec2(uTexel.x, 0)), d = viewAt(vUv - vec2(0, uTexel.y)), u = viewAt(vUv + vec2(0, uTexel.y));
  vec3 dx = abs(l.z - p.z) < abs(r.z - p.z) ? p - l : r - p, dy = abs(d.z - p.z) < abs(u.z - p.z) ? p - d : u - p;
  vec3 n = normalize(cross(dx, dy));
  vec2 reach = min(uRadius * uProj.xy * .5 / -p.z, vec2(.09));
  if (reach.y < uTexel.y * 1.5) { outColor = vec4(1); return; }   // too small on screen to matter
  float turn = ign(gl_FragCoord.xy) * 6.2831853, start = ign(gl_FragCoord.yx + 17.), sum = 0.;
  for (int i = 0; i < TAPS; i++) {
    float f = (float(i) + start) / float(TAPS), a = turn + float(i) * 2.39996323;
    vec3 v = viewAt(vUv + vec2(cos(a), sin(a)) * reach * mix(.12, 1., f)) - p;
    float k = dot(v, v), c = dot(v, n) * inversesqrt(k + 1e-6);
    sum += max(0., c - .12) * max(0., 1. - k / (uRadius * uRadius));
  }
  outColor = vec4(clamp(1. - sum * 2.3 / float(TAPS), 0., 1.));
}`;
const AO_BLUR = /* glsl */`${HEAD}${DEPTH}
uniform sampler2D tMap; uniform vec2 uTexel;
void main() {
  float z = depthAt(vUv), sum = 0., w = 0.;
  for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) {
    vec2 uv = vUv + (vec2(x, y) - 1.5) * uTexel; float k = 1. / (1. + 60. * abs(depthAt(uv) - z) / z);
    k *= k; sum += textureLod(tMap, uv, 0.).r * k; w += k;
  }
  outColor = vec4(sum / w);
}`;

// Blur size in pixels of the half-size picture; negative in front of the focus.
const COC = /* glsl */`
uniform vec3 uLens;                                               // focus distance, strength, largest blur
float cocOf(float z) { return clamp(uLens.y * (z - uLens.x) / z, -uLens.z, uLens.z); }
`;
const DOF_FIRST = /* glsl */`${HEAD}${DEPTH}${COC}
uniform sampler2D tMap; uniform vec2 uTexel;
void main() {
  vec3 sum = vec3(0); float w = 0., near = 0., far = 0.;
  for (int i = 0; i < 4; i++) {
    vec2 uv = vUv + (vec2(i & 1, i >> 1) - .5) * uTexel; float c = cocOf(depthAt(uv)); vec3 k = texture(tMap, uv).rgb;
    float m = 1. / (1. + m3(k)); sum += k * m; w += m; near = min(near, c); far = max(far, c);
  }
  outColor = vec4(sum / w, -near > far ? near : far);
}`;
const DOF_GATHER = /* glsl */`${HEAD}
uniform sampler2D tMap; uniform vec2 uTexel; uniform float uLargest;
void main() {
  vec4 c = texture(tMap, vUv); float own = abs(c.a), total = 1., spread = own; vec3 sum = c.rgb;
  float turn = ign(gl_FragCoord.xy) * 6.2831853;
  for (int i = 1; i < TAPS; i++) {
    float r = sqrt(float(i) / float(TAPS)) * uLargest, a = turn + float(i) * 2.39996323;
    vec4 s = texture(tMap, vUv + vec2(cos(a), sin(a)) * r * uTexel);
    float size = abs(s.a); if (s.a > c.a) size = min(size, own * 2.);   // the background must not bleed over a sharp subject
    float k = smoothstep(r - 1., r + 1., size);
    sum += mix(sum / total, s.rgb, k); spread += mix(spread / total, size, k); total += 1.;
  }
  outColor = vec4(sum / total, spread / total);
}`;
// Every pixel gathers in its own direction, which shows as hatching: sixteen neighbours together have looked everywhere.
const DOF_SMOOTH = /* glsl */`${HEAD}
uniform sampler2D tMap; uniform vec2 uTexel;
void main() {
  vec4 c = texture(tMap, vUv); vec3 sum = vec3(0); float w = 0.;
  for (int i = 0; i < 8; i++) {
    float a = float(i) * .7853982 + .3927; vec4 s = texture(tMap, vUv + vec2(cos(a), sin(a)) * (i % 2 == 0 ? 1.3 : 2.3) * uTexel);
    float k = min(s.a, 3.) + .02; sum += s.rgb * k; w += k;
  }
  outColor = vec4(mix(c.rgb, (sum + c.rgb * min(c.a, 3.)) / (w + min(c.a, 3.)), smoothstep(.5, 2.5, c.a)), c.a);
}`;

const ACCUMULATE = /* glsl */`${HEAD}
uniform sampler2D tMap; uniform float uGain;
void main() { outColor = vec4(squeeze(max(texture(tMap, vUv).rgb, vec3(0))) * uGain, uGain); }`;
const RESOLVE = /* glsl */`${HEAD}
uniform sampler2D tMap;
void main() { outColor = vec4(unsqueeze(texture(tMap, vUv).rgb), 1.); }`;

const FINAL = /* glsl */`${HEAD}
uniform sampler2D tScene, tGlare; uniform sampler3D tLut;
uniform vec2 uTap; uniform vec4 uWindow; uniform vec3 uFrame;     // tap distance; this picture's place in the whole one; aspect, seed, fade
uniform float uExposure, uGlare, uVignette, uGrain, uSharpen;
#ifdef USE_AO
uniform sampler2D tAO;
#endif
#ifdef USE_DOF
uniform sampler2D tDof; ${DEPTH}${COC}
#endif
vec3 tap(float x, float y) { return squeeze(max(textureLod(tScene, vUv + vec2(x, y) * uTap, 0.).rgb, vec3(0))); }
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
void main() {
  vec3 e = tap(0., 0.), a = tap(0., -1.), b = tap(-1., 0.), c = tap(1., 0.), d = tap(0., 1.);
  // Contrast-adaptive sharpening: strong in flat grass, gentle on edges that are already crisp.
  vec3 lo = min(e, min(min(a, b), min(c, d))), hi = max(e, max(max(a, b), max(c, d)));
  vec3 k = sqrt(clamp(min(lo, 1. - hi) / max(hi, vec3(1e-4)), 0., 1.)) * uSharpen * -.2;
  vec3 col = unsqueeze(clamp((e + (a + b + c + d) * k) / (1. + 4. * k), lo * .9, min(hi * 1.06, vec3(.997))));
#ifdef USE_DOF
  vec4 soft = texture(tDof, vUv);
  col = mix(col, soft.rgb, smoothstep(.25, 1.4, max(abs(cocOf(depthAt(vUv))), soft.a * .8)));
#endif
#ifdef USE_AO
  col *= mix(texture(tAO, vUv).r, 1., smoothstep(.7, 3., m3(col)));
#endif
  vec2 whole = uWindow.xy + vUv * uWindow.zw, q = (whole - .5) * vec2(uFrame.x, 1.) / max(uFrame.x, 1.);
  col = col * uExposure + texture(tGlare, whole).rgb * uGlare;
  col *= 1. - uVignette * smoothstep(.05, .42, dot(q, q));
  vec3 t = log2(1. + ${LUT_K.toFixed(1)} * col) * ${(1 / Math.log2(1 + LUT_K * LUT_MAX)).toFixed(6)};
  col = texture(tLut, clamp(t, 0., 1.) * ${((LUT_SIZE - 1) / LUT_SIZE).toFixed(6)} + ${(0.5 / LUT_SIZE).toFixed(6)}).rgb;
  vec2 s = gl_FragCoord.xy + uWindow.xy * 7919. + uFrame.y * 61.7;
  float n = hash(s) + hash(s + 37.7) - 1.;                        // triangular noise: hides 8-bit steps in a dark sky
  col += n * (uGrain * (1. - .65 * dot(col, vec3(.25, .6, .15))) + 1. / 255.);
  outColor = vec4(col * uFrame.z, 1.);
}`;

// ---- plumbing -----------------------------------------------------------------------------------------------
const TRIANGLE = new THREE.BufferGeometry();
TRIANGLE.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
const FLAT = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

class Pass {
  constructor(fragmentShader, uniforms, extra = {}) {
    this.uniforms = Object.fromEntries(Object.entries(uniforms).map(([k, v]) => [k, { value: v }]));
    this.material = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader, uniforms: this.uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...extra });
    this.mesh = new THREE.Mesh(TRIANGLE, this.material); this.mesh.frustumCulled = false;
  }
  draw(renderer, target, keep = false) {
    renderer.setRenderTarget(target); renderer.autoClear = !keep;   // clearing first spares tile-based GPUs a reload
    renderer.render(this.mesh, FLAT); renderer.autoClear = true;
  }
  dispose() { this.material.dispose(); }
}
const ADD = { blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true };

/** Best colour format this GPU can really draw into: packed 32-bit HDR when asked for, 64-bit HDR, or plain bytes. */
export function hdrFormat(renderer, small) {
  const gl = renderer.getContext(), half = gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float');
  const works = (internal) => {
    const rb = gl.createRenderbuffer(), fb = gl.createFramebuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, rb); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, 2, internal, 4, 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, rb);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE && gl.getError() === gl.NO_ERROR;
    gl.deleteFramebuffer(fb); gl.deleteRenderbuffer(rb); renderer.resetState();
    return ok;
  };
  if (half && small && works(gl.R11F_G11F_B10F)) return { type: THREE.UnsignedInt101111Type, format: THREE.RGBFormat, bytes: 4, hdr: true };
  if (half && works(gl.RGBA16F)) return { type: THREE.HalfFloatType, format: THREE.RGBAFormat, bytes: 8, hdr: true };
  return { type: THREE.UnsignedByteType, format: THREE.RGBAFormat, bytes: 4, hdr: false };
}
const texture = (w, h, f, more = {}) => new THREE.WebGLRenderTarget(Math.max(1, w), Math.max(1, h), { type: f.type, format: f.format, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false, ...more });
const BYTE = { type: THREE.UnsignedByteType, format: THREE.RedFormat, bytes: 1 };

/** The targets for one picture size. The live view keeps one set, a still borrows another. */
class Buffers {
  constructor(width, height, config, format, samples) {
    this.width = width; this.height = height; this.config = config; this.format = format;
    const depth = new THREE.DepthTexture(width, height, THREE.UnsignedIntType);
    depth.minFilter = depth.magFilter = THREE.NearestFilter;
    this.scene = texture(width, height, format, { depthBuffer: true, depthTexture: depth, samples });
    this.hw = Math.max(1, width >> 1); this.hh = Math.max(1, height >> 1);
    this.glare = [];
    this.bytes = width * height * (format.bytes + 4) * (1 + (samples > 1 ? samples : 0));
  }
  makeGlare(levels) {
    let w = this.width >> 2, h = this.height >> 2;
    for (let i = 0; i < levels && Math.min(w, h) >= 4; i++, w >>= 1, h >>= 1) { this.glare.push(texture(w, h, this.format)); this.bytes += w * h * this.format.bytes; }
  }
  get ao() { return (this._ao ||= [0, 1].map(() => { this.bytes += this.hw * this.hh; return texture(this.hw, this.hh, BYTE); })); }
  get dof() {
    return (this._dof ||= [0, 1].map(() => { this.bytes += this.hw * this.hh * 8; return texture(this.hw, this.hh, { ...this.format, type: this.format.hdr ? THREE.HalfFloatType : THREE.UnsignedByteType, format: THREE.RGBAFormat }); }));
  }
  dispose() {
    this.scene.depthTexture.dispose(); this.scene.dispose();
    for (const t of [...this.glare, ...(this._ao || []), ...(this._dof || [])]) t.dispose();
  }
}

/**
 *   const post = createPost(renderer, scene, camera, quality);
 *   post.setSize(innerWidth, innerHeight);               // CSS pixels, again on every resize
 *   post.render(dt, { focusDist: 12, dof: 0 });          // once per frame, instead of renderer.render
 *
 * Options of render: camera (another one than usual), dof 0..1 with focusDist in metres, fade 0..1 (to black),
 * exposure (a multiplier), vignette, grain, sharpen (overrides). quality is the object from createQuality, or a tier name.
 */
export function createPost(renderer, scene, camera, quality) {
  const q = quality && typeof quality === 'object' ? quality : createQuality({ renderer, tier: quality || 'high', dynamic: false });
  const small = q.config.small, format = hdrFormat(renderer, small), maxSamples = renderer.capabilities.maxSamples;
  const knee = format.hdr ? new THREE.Vector2(1.35, 3.2) : new THREE.Vector2(0.86, 1);
  const V2 = () => new THREE.Vector2(), V4 = () => new THREE.Vector4();
  const passes = {
    first: new Pass(GLARE_FIRST, { tMap: null, uTexel: V2(), uKnee: knee }),
    down: new Pass(GLARE_DOWN, { tMap: null, uTexel: V2() }),
    up: new Pass(GLARE_UP, { tMap: null, uTexel: V2(), uGain: 1 }, ADD),
    accumulate: new Pass(ACCUMULATE, { tMap: null, uGain: 1 }, ADD),
    resolve: new Pass(RESOLVE, { tMap: null }),
  };
  const lens = { tDepth: null, uProj: V4(), uNearFar: V2() };
  const optional = {                                            // built the first time they are needed
    ao: () => new Pass(AO, { ...lens, uProj: V4(), uNearFar: V2(), uTexel: V2(), uRadius: 0.55 }, { defines: { TAPS: q.config.ao } }),
    aoBlur: () => new Pass(AO_BLUR, { ...lens, uProj: V4(), uNearFar: V2(), tMap: null, uTexel: V2() }),
    dofFirst: () => new Pass(DOF_FIRST, { ...lens, uProj: V4(), uNearFar: V2(), uLens: new THREE.Vector3(), tMap: null, uTexel: V2() }),
    dofSmooth: () => new Pass(DOF_SMOOTH, { tMap: null, uTexel: V2() }),
    dofGather: () => new Pass(DOF_GATHER, { tMap: null, uTexel: V2(), uLargest: 1 }, { defines: { TAPS: q.config.dofTaps } }),
  };
  const pass = (name) => (passes[name] ||= optional[name]());
  const finals = {};
  const lut = new THREE.Data3DTexture(bakeLut({}), LUT_SIZE, LUT_SIZE, LUT_SIZE);
  lut.minFilter = lut.magFilter = THREE.LinearFilter; lut.wrapS = lut.wrapT = lut.wrapR = THREE.ClampToEdgeWrapping; lut.unpackAlignment = 1; lut.needsUpdate = true;
  let look = NEUTRAL_LOOK, seenLook = null, seenVersion = -1, css = null, live = null, frame = 0, drawn = 0;

  function final(ao, dof) {
    const key = (ao ? 'a' : '') + (dof ? 'd' : '');
    return (finals[key] ||= new Pass(FINAL, {
      tScene: null, tGlare: null, tLut: lut, uTap: V2(), uWindow: new THREE.Vector4(0, 0, 1, 1), uFrame: new THREE.Vector3(1, 0, 1),
      uExposure: 1, uGlare: 1, uVignette: 0, uGrain: 0, uSharpen: 0, tAO: null, tDof: null, ...lens, uProj: V4(), uNearFar: V2(), uLens: new THREE.Vector3(),
    }, { defines: { ...(ao && { USE_AO: 1 }), ...(dof && { USE_DOF: 1 }) } }));
  }
  function setLens(p, cam, b) {
    const e = cam.projectionMatrix.elements;
    p.uniforms.tDepth.value = b.scene.depthTexture; p.uniforms.uProj.value.set(e[0], e[5], e[8], e[9]); p.uniforms.uNearFar.value.set(cam.near, cam.far);
  }

  function followLook() {
    const next = scene.userData.look || NEUTRAL_LOOK;
    if (next === seenLook && next.version === look.seen) return;
    seenLook = next; look = { ...NEUTRAL_LOOK, ...next, seen: next.version };
    lut.image.data.set(bakeLut(look.grade)); lut.needsUpdate = true;
  }

  /** The 3D picture itself. Depth is only copied out of the multisampled buffer when somebody will read it. */
  function drawScene(b, cam, needDepth) {
    const tone = renderer.toneMapping;
    renderer.toneMapping = THREE.NoToneMapping; b.scene.resolveDepthBuffer = needDepth;
    renderer.setRenderTarget(b.scene); renderer.autoClear = true;
    renderer.render(scene, cam);
    renderer.toneMapping = tone;
  }
  function drawGlare(b) {
    const g = b.glare, f = passes.first, d = passes.down, u = passes.up;
    if (!g.length) b.makeGlare(q.config.bloom);
    f.uniforms.tMap.value = b.scene.texture; f.uniforms.uTexel.value.set(1 / b.width, 1 / b.height); f.draw(renderer, g[0]);
    for (let i = 1; i < g.length; i++) { d.uniforms.tMap.value = g[i - 1].texture; d.uniforms.uTexel.value.set(1 / g[i - 1].width, 1 / g[i - 1].height); d.draw(renderer, g[i]); }
    for (let i = g.length - 1; i > 0; i--) { u.uniforms.tMap.value = g[i].texture; u.uniforms.uTexel.value.set(1 / g[i].width, 1 / g[i].height); u.uniforms.uGain.value = 0.82; u.draw(renderer, g[i - 1], true); }
    return g[0].texture;
  }
  function drawAO(b, cam) {
    const a = pass('ao'), s = pass('aoBlur'), [t0, t1] = b.ao;
    setLens(a, cam, b); a.uniforms.uTexel.value.set(1 / b.hw, 1 / b.hh); a.draw(renderer, t0);
    setLens(s, cam, b); s.uniforms.uTexel.value.set(1 / b.hw, 1 / b.hh); s.uniforms.tMap.value = t0.texture; s.draw(renderer, t1);
    return t1.texture;
  }
  function lensFor(o, wholeHeight) {                            // strength 1 is a long lens wide open: an 85 mm look on a close-up
    const largest = wholeHeight * 0.5 * 0.021 * Math.min(1, 0.35 + o.dof);
    return [Math.max(0.3, o.focusDist ?? 10), wholeHeight * 0.5 * 0.03 * o.dof, largest];
  }
  function drawDof(b, cam, l) {
    const f = pass('dofFirst'), g = pass('dofGather'), s = pass('dofSmooth'), [t0, t1] = b.dof;
    setLens(f, cam, b); f.uniforms.uLens.value.set(...l); f.uniforms.tMap.value = b.scene.texture; f.uniforms.uTexel.value.set(1 / b.width, 1 / b.height); f.draw(renderer, t0);
    g.uniforms.tMap.value = t0.texture; g.uniforms.uTexel.value.set(1 / b.hw, 1 / b.hh); g.uniforms.uLargest.value = l[2]; g.draw(renderer, t1);
    s.uniforms.tMap.value = t1.texture; s.uniforms.uTexel.value.set(1 / b.hw, 1 / b.hh); s.draw(renderer, t0);
    return t0.texture;
  }
  function compose(b, cam, o, glare, target, out, window, wholeHeight, aspect) {
    const useDof = o.dof > 0.01, useAO = q.config.ao > 0, l = useDof ? lensFor(o, wholeHeight) : null;
    const ao = useAO ? drawAO(b, cam) : null, dof = useDof ? drawDof(b, cam, l) : null, f = final(useAO, useDof), u = f.uniforms;
    u.tScene.value = b.scene.texture; u.tGlare.value = glare; u.tAO.value = ao; u.tDof.value = dof;
    if (useDof) { setLens(f, cam, b); u.uLens.value.set(...l); }
    // Neighbours one output pixel apart when supersampling, one source pixel apart when upscaling.
    u.uTap.value.set(1 / Math.min(b.width, out.width), 1 / Math.min(b.height, out.height));
    u.uWindow.value.set(...window); u.uFrame.value.set(aspect, frame % 64, 1 - sat(o.fade || 0));
    u.uExposure.value = look.exposure * (o.exposure ?? 1);
    u.uGlare.value = look.glare * look.exposure * 0.16;
    u.uVignette.value = o.vignette ?? look.vignette; u.uGrain.value = o.grain ?? look.grain; u.uSharpen.value = o.sharpen ?? q.config.sharpen;
    f.draw(renderer, target);
  }

  function resize() {
    if (!css) { const s = renderer.getSize(new THREE.Vector2()); css = { width: s.x, height: s.y }; }
    const s = q.sizeFor(css.width, css.height, css.ratio), canvas = renderer.domElement;
    if (canvas.width !== s.width || canvas.height !== s.height) { renderer.setPixelRatio(1); renderer.setSize(s.width, s.height, false); }
    if (live && live.width === s.renderWidth && live.height === s.renderHeight && live.config === q.config) return;
    live?.dispose();
    live = new Buffers(s.renderWidth, s.renderHeight, q.config, format, Math.min(q.config.msaa, maxSamples));
    live.out = { width: s.width, height: s.height };
  }

  const api = {
    quality: q,
    setSize(width, height, ratio) { css = { width, height, ratio }; seenVersion = q.version; resize(); },
    render(dt, o = {}) {
      const cam = o.camera || camera;
      q.tick(performance.now());
      if (!live || seenVersion !== q.version) { seenVersion = q.version; resize(); }
      followLook(); frame++;
      const calls = renderer.info.render.calls;
      drawScene(live, cam, q.config.ao > 0 || o.dof > 0.01);
      const glare = drawGlare(live);
      compose(live, cam, o, glare, null, live.out, [0, 0, 1, 1], live.height, live.width / live.height);
      drawn = renderer.info.render.calls - calls;
    },
    /** Used by renderStill in quality.js: begin once, draw every tile, end. */
    beginStill(width, height, o = {}) {
      const base = o.camera || camera, cam = base.clone(); cam.aspect = width / height; cam.clearViewOffset?.(); cam.updateProjectionMatrix(); base.updateMatrixWorld(); cam.matrixAutoUpdate = false; cam.matrix.copy(base.matrixWorld); cam.matrixWorld.copy(base.matrixWorld); cam.matrixWorldInverse.copy(base.matrixWorld).invert(); cam.matrixWorldAutoUpdate = false;
      followLook(); frame++;
      const undo = scene.userData.beforeStill?.(cam, width, height), wide = Math.min(1600, width), samplesAA = Math.min(4, maxSamples);
      // Glare first, from one small picture of the whole view: it reaches across tile borders.
      const whole = new Buffers(wide, Math.round(wide * height / width), q.config, format, samplesAA);
      drawScene(whole, cam, false); const glare = drawGlare(whole);
      const deep = q.config.ao > 0 || o.dof > 0.01, pad = deep ? Math.ceil(height * 0.026) + 8 : 4;
      const limit = Math.min(renderer.capabilities.maxTextureSize, q.hints?.mobile ? 1280 : 2048), tile = Math.min(limit - pad * 2, Math.max(width, height));
      const W = Math.min(width, tile) + pad * 2, H = Math.min(height, tile) + pad * 2;
      const b = new Buffers(W, H, q.config, format, samplesAA), sum = texture(W, H, { ...format, type: format.hdr ? THREE.HalfFloatType : THREE.UnsignedByteType, format: THREE.RGBAFormat }), shot = texture(W, H, { type: THREE.UnsignedByteType, format: THREE.RGBAFormat });
      const flat = texture(W, H, format, { depthBuffer: false });
      const buffer = new Uint8Array(tile * tile * 4), row = new Uint8Array(tile * 4);
      return {
        tile,
        draw(t, samples) {
          for (let i = 0; i < samples; i++) {
            const jx = halton(i, 2) - 0.5, jy = halton(i, 3) - 0.5;
            cam.setViewOffset(width, height, t.x - pad + (samples > 1 ? jx : 0), t.y - pad + (samples > 1 ? jy : 0), W, H);
            drawScene(b, cam, deep);
            passes.accumulate.uniforms.tMap.value = b.scene.texture; passes.accumulate.uniforms.uGain.value = 1 / samples;
            passes.accumulate.draw(renderer, sum, i > 0);
          }
          passes.resolve.uniforms.tMap.value = sum.texture; passes.resolve.draw(renderer, flat);
          const picture = { ...b, scene: { texture: flat.texture, depthTexture: b.scene.depthTexture }, get ao() { return b.ao; }, get dof() { return b.dof; } };
          compose(picture, cam, o, glare, shot, { width: W, height: H }, [(t.x - pad) / width, 1 - (t.y - pad + H) / height, W / width, H / height], height, width / height);
          renderer.readRenderTargetPixels(shot, pad, H - pad - t.h, t.w, t.h, buffer);
          const line = t.w * 4;
          for (let y = 0, z = t.h - 1; y < z; y++, z--) { // GPUs count rows from the bottom
            row.set(buffer.subarray(y * line, (y + 1) * line)); buffer.copyWithin(y * line, z * line, (z + 1) * line); buffer.set(row.subarray(0, line), z * line);
          }
          return buffer;
        },
        end() { for (const t of [whole, b, sum, flat, shot]) t.dispose(); renderer.setRenderTarget(null); undo?.(); },
      };
    },
    /** Numbers for a debug panel: sizes, draw calls of the last frame, memory of the picture buffers. */
    info() {
      return { tier: q.tier, canvas: live?.out, render: live && { width: live.width, height: live.height }, scale: q.scale, calls: drawn,
        format: format.bytes === 8 ? 'RGBA16F' : format.hdr ? 'R11F_G11F_B10F' : 'RGBA8', megabytes: live ? +(live.bytes / 1048576).toFixed(1) : 0 };
    },
    dispose() {
      live?.dispose(); live = null; lut.dispose();
      for (const p of [...Object.values(passes), ...Object.values(finals)]) p.dispose();
    },
  };
  return api;
}

function halton(i, base) { let f = 1, r = 0; for (i += 1; i > 0; i = Math.floor(i / base)) { f /= base; r += f * (i % base); } return r; }
