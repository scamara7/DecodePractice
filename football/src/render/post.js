// From light to picture. The scene is drawn once into an HDR target; everything after that is a glare pyramid at a
// quarter of the size or less, and ONE full-screen pass that upscales, sharpens, adds glare, darkens the corners,
// applies the film curve and the colour grade (one lookup in a small 3D table) and dithers. Phones stop there.
// Depth of field joins for replays and close-ups. High and ultra always look through a lens: shade between bodies
// (ambient occlusion), motion blur, and stands that lie a little out of focus behind the play. Low and medium get the last
// of these from house.js, for less than sharp stands would cost.
//
// The world leaves its look for the hour and the weather in scene.userData.look; the lookup table follows it.
import * as THREE from 'three';
import { createQuality } from './quality.js';
import { createMotion } from './motion.js';
import { createHouse, HOUSE } from './house.js';
import { beside } from '../core/beside.js';

// ---- film curve and grade, in plain JavaScript so it can be tested ---------------------------------------------
export const LUT_SIZE = 32, LUT_K = 64, LUT_MAX = 16;          // the table covers light from 0 to 16 times card white

function mix(a, b, t) { return a + (b - a) * t; }
function sat(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
function smooth(a, b, v) { const t = sat((v - a) / (b - a)); return t * t * (3 - 2 * t); }
export function encodeSRGB(v) { return v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055; }

/** Film curve: a soft toe, a straight middle so that team colours stay true, a long shoulder. 1 = display white. */
export function filmCurve(x, { slope = 1, toe = 1.17, from = 0.2, length = 0.5 } = {}) {
  if (x <= 0) return 0;
  const l0 = ((1 - from) * length) / slope, s0 = from + l0, s1 = from + slope * l0, k = slope / (1 - s1);
  const low = 1 - smooth(0, from, x), high = x > s0 ? 1 : 0;
  return from * Math.pow(x / from, toe) * low + (from + slope * (x - from)) * (1 - low - high) + (1 - (1 - s1) / (1 + k * (x - s0))) * high;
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

const STEPS = Array.from({ length: LUT_SIZE }, (_, i) => lutLight(i / (LUT_SIZE - 1)));
/** The grade baked into a 3D table, RGBA bytes, red fastest. axis: how much light every step of it stands for. */
function bakeLut(grade, axis) {
  const size = axis.length, out = new Uint8Array(size * size * size * 4); let o = 0;
  for (let b = 0; b < size; b++) for (let g = 0; g < size; g++) for (let r = 0; r < size; r++) {
    const c = gradeColor([axis[r], axis[g], axis[b]], grade);
    for (let k = 0; k < 3; k++) out[o++] = Math.round(c[k] * 255);
    out[o++] = 255;
  }
  return out;
}
bakeLut.needs = [gradeColor, filmCurve, encodeSRGB, mix, sat, smooth];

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
    sum += max(0., c - .10) * max(0., 1. - k / (uRadius * uRadius));
  }
  float open = clamp(1. - sum * 2.6 / float(TAPS), 0., 1.); outColor = vec4(open * mix(open, 1., .35));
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

// ---- the lens, all at half the size. A blurred picture does not need more, and what is sharp comes from the full one ----
// Blur size in pixels of the half-size picture; negative in front of the focus. A whole man is sharp, not a plane through him.
const COC = /* glsl */`
uniform vec4 uLens;                                               // sharp from x to y metres; largest blur in front of that and behind it
float cocOf(float z) { return z > uLens.y ? uLens.w * (z - uLens.y) / z : -uLens.z * smoothstep(0., 1., (uLens.x - z) / z); }
`;
const LENS_FIRST = /* glsl */`${HEAD}${DEPTH}${COC}
uniform sampler2D tMap; uniform vec2 uTexel;
void main() {
  float c[4], pick = 0., w = 0.; vec3 sum = vec3(0);
  for (int i = 0; i < 4; i++) { c[i] = cocOf(depthAt(vUv + (vec2(i & 1, i >> 1) - .5) * uTexel)); if (abs(c[i]) > abs(pick)) pick = c[i]; }
  for (int i = 0; i < 4; i++) { vec3 k = max(texture(tMap, vUv + (vec2(i & 1, i >> 1) - .5) * uTexel).rgb, vec3(0)); float m = 1. / ((1. + m3(k)) * (1. + 8. * abs(c[i] - pick))); sum += k * m; w += m; }
  outColor = vec4(sum / w, pick);                                 // on an edge the blurred side wins: the sharp one never leaks into it
}`;
// Velocity of everything that stands still, from the camera's own movement; men and ball are drawn over it (motion.js).
const SPEED = /* glsl */`${HEAD}${DEPTH}
uniform mat4 uBack; uniform vec2 uOpen;
void main() { vec3 v = viewAt(vUv); vec4 q = uBack * vec4(v, 1.); outColor = vec4((vUv - (q.xy / q.w * .5 + .5)) * uOpen, -v.z, 1.); }`;
const TILE = 20;                                                  // the furthest a blur reaches to either side
const FASTEST = /* glsl */`${HEAD}
uniform sampler2D tMap; uniform int uStep;                        // first the fastest thing in every tile, then around every tile
void main() {
  ivec2 at = ivec2(gl_FragCoord.xy), size = textureSize(tMap, 0); vec2 best = vec2(0); float most = 0.; int from = uStep > 1 ? 0 : -1, to = uStep > 1 ? uStep : 2;
  for (int y = from; y < to; y++) for (int x = from; x < to; x++) { vec2 v = texelFetch(tMap, clamp(at * uStep + ivec2(x, y), ivec2(0), size - 1), 0).xy; float l = dot(v, v); if (l > most) { most = l; best = v; } }
  outColor = vec4(best, 0., 1.);
}`;
// Motion blur after McGuire: along the fastest movement near by, a sample counts if it smears over this spot, or this spot over it.
const MOVE = /* glsl */`${HEAD}
uniform sampler2D tMap, tSpeed, tFastest; uniform vec2 uTexel;
vec2 halfOf(vec2 v) { v *= .5; return v * min(1., ${TILE.toFixed(1)} / max(length(v), 1e-3)); }
void main() {
  vec3 c = texture(tMap, vUv).rgb; vec2 way = halfOf(texture(tFastest, vUv).xy);
  if (length(way) < .4) { outColor = vec4(c, 0.); return; }
  vec3 me = texture(tSpeed, vUv).xyz; float own = max(length(halfOf(me.xy)), .3), total = 1. / own, away = 0., start = ign(gl_FragCoord.xy); vec3 sum = c * total;
  for (int i = 0; i < TAPS; i++) {
    float t = (float(i) + start) / float(TAPS) * 2. - 1., d = abs(t) * length(way); vec2 uv = vUv + way * t * uTexel;
    vec3 you = texture(tSpeed, uv).xyz; float its = max(length(halfOf(you.xy)), .3), soft = .05 * me.z;
    float front = clamp(1. - (you.z - me.z) / soft, 0., 1.), behind = clamp(1. - (me.z - you.z) / soft, 0., 1.);
    float k = front * clamp(1. - d / its, 0., 1.) + behind * clamp(1. - d / own, 0., 1.) + 2. * (1. - smoothstep(.95 * its, 1.05 * its, d)) * (1. - smoothstep(.95 * own, 1.05 * own, d));
    total += k; away += k * smoothstep(.5, 1.5, d); sum += texture(tMap, uv).rgb * k;
  }
  outColor = vec4(sum / total, away / total);                     // what moves by a pixel or two stays in the full picture: this one has half its size
}`;
// What lies behind the focus and what stands in front of it are gathered apart: the first ends at the edge of a sharp man,
// the second spreads over him.
const BLUR = /* glsl */`${HEAD}
uniform sampler2D tMap, tColor; uniform vec2 uTexel; uniform float uLargest; layout(location = 1) out vec4 outNear;
void main() {
  outNear = vec4(0);
  vec4 c = texture(tMap, vUv); float own = max(c.a, 0.), total = 1.; vec3 sum = texture(tColor, vUv).rgb;
#ifdef USE_NEAR
  float widest = uLargest; vec4 front = vec4(0);
#else
  float widest = own;
  if (own < .3) { outColor = vec4(sum, own); return; }
#endif
  for (int i = 0; i < TAPS; i++) {
    float r = sqrt((float(i) + .5) / float(TAPS)) * widest, a = float(i) * 2.39996323; vec2 uv = vUv + vec2(cos(a), sin(a)) * r * uTexel;
    float s = texture(tMap, uv).a, k = smoothstep(r - 1., r + 1., min(s, own * 2.)); vec3 it = texture(tColor, uv).rgb;
    sum += it * k; total += k;
#ifdef USE_NEAR
    k = smoothstep(r - 1., r + 1., -s) * widest * widest / (max(s * s, 1.) * float(TAPS)); front += vec4(it, 1.) * k;
#endif
  }
  outColor = vec4(sum / total, own);
#ifdef USE_NEAR
  if (front.a > 0.) outNear = vec4(front.rgb / front.a, 1.) * min(front.a, 1.);
#endif
}`;
// Every pixel has gathered from the same few directions, which would show a lamp as a flower of dots: a second, small blur as
// wide as the gaps between them makes it a round disc.
const SMOOTH = /* glsl */`${HEAD}
uniform sampler2D tMap, tNear; uniform vec2 uTexel; layout(location = 1) out vec4 outNear;
void main() {
  vec4 c = texture(tMap, vUv); float w = min(c.a, 3.) + 1e-3; vec3 sum = c.rgb * w; outNear = vec4(0);
#ifdef USE_NEAR
  vec4 front = texture(tNear, vUv);
#endif
  float wide = max(1., abs(c.a) * .12);
  for (int i = 0; i < 8; i++) {
    float a = float(i) * .7853982 + .3927; vec2 uv = vUv + vec2(cos(a), sin(a)) * (i % 2 == 0 ? 1.3 : 2.3) * wide * uTexel; vec4 s = texture(tMap, uv);
    float k = min(s.a, 3.); sum += s.rgb * k; w += k;
#ifdef USE_NEAR
    front += texture(tNear, uv);
#endif
  }
  outColor = vec4(mix(c.rgb, sum / w, smoothstep(.5, 2.5, c.a)), c.a);
#ifdef USE_NEAR
  outNear = front / 9.;
#endif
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
#ifdef USE_MOTION
uniform sampler2D tMoved;
#endif
#ifdef USE_NEAR
uniform sampler2D tNear;
#endif
#ifdef USE_LENS
uniform sampler2D tFar; ${DEPTH}${COC}
float beyond(float x, float y) { return smoothstep(.35, 1.6, cocOf(depthAt(vUv + vec2(x, y) * uTap))); }
#endif
vec3 tap(float x, float y) { return squeeze(max(textureLod(tScene, vUv + vec2(x, y) * uTap, 0.).rgb, vec3(0))); }
vec2 hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
void main() {
  vec3 e = tap(0., 0.), a = tap(0., -1.), b = tap(-1., 0.), c = tap(1., 0.), d = tap(0., 1.);
  // Sharpening that first looks how much room there is (after AMD's RCAS, MIT): no edge gets darker than black or brighter than its
  // brighter side allows. It also makes up beforehand for the blur of a browser that stretches a small canvas over a fine screen.
  vec3 lo = min(min(a, b), min(c, d)), hi = max(max(a, b), max(c, d));
  float k = clamp(m3(max(-min(lo, e) / (4. * hi + 1e-4), (1. - max(hi, e)) / (4. * lo - 4.0001))), -.1875, 0.) * uSharpen;
  vec3 col = unsqueeze(clamp((e + (a + b + c + d) * k) / (1. + 4. * k), 0., .997));
#ifdef USE_MOTION
  vec4 moved = texture(tMoved, vUv); col = mix(col, moved.rgb, smoothstep(.02, .40, moved.a));
#endif
#ifdef USE_LENS
  col = mix(col, texture(tFar, vUv).rgb, beyond(0., 0.) * .4 + (beyond(0., -1.) + beyond(-1., 0.) + beyond(1., 0.) + beyond(0., 1.)) * .15);
#endif
#ifdef USE_NEAR
  vec4 front = texture(tNear, vUv); col = mix(col, front.rgb / max(front.a, 1e-3), front.a);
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
  vec2 r = hash(s); float n = r.x + r.y - 1.;                     // triangular noise: hides 8-bit steps in a dark sky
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
  /** The lens works at half the size: the picture with its blur, what is blurred behind and in front (twice), what moves. */
  get soft() {
    const f = { ...this.format, type: this.format.hdr ? THREE.HalfFloatType : THREE.UnsignedByteType, format: THREE.RGBAFormat }, make = (w, h, more) => { this.bytes += w * h * 8 * (more?.count || 1); return texture(w, h, f, more); };
    return (this._soft ||= { first: make(this.hw, this.hh), blur: make(this.hw, this.hh, { count: 2 }), smooth: make(this.hw, this.hh, { count: 2 }) });
  }
  get moving() {
    const f = { type: THREE.HalfFloatType, format: THREE.RGBAFormat }, near = { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }, tw = Math.ceil(this.hw / TILE), th = Math.ceil(this.hh / TILE); if (!this._moving) this.bytes += this.hw * this.hh * 16;
    return (this._moving ||= { speed: texture(this.hw, this.hh, f, { ...near, depthBuffer: true }), tile: texture(tw, th, f, near), around: texture(tw, th, f, near), moved: texture(this.hw, this.hh, f) });
  }
  dispose() {
    this.scene.depthTexture.dispose(); this.scene.dispose();
    for (const t of [...this.glare, ...(this._ao || []), ...Object.values(this._soft || {}), ...Object.values(this._moving || {})]) t.dispose();
  }
}

/**
 *   const post = createPost(renderer, scene, camera, quality);
 *   post.setSize(innerWidth, innerHeight);               // CSS pixels, again on every resize
 *   post.render(dt, { focusDist: 12, dof: 0 });          // once per frame, instead of renderer.render
 *
 * Options of render: camera (another one than usual), shot (another number after a cut: nothing is smeared then), dof 0..1 with focusDist in metres, fade 0..1 (to black),
 * exposure (a multiplier), vignette, grain, sharpen (overrides). quality is the object from createQuality, or a tier name.
 */
export function createPost(renderer, scene, camera, quality) {
  const q = quality && typeof quality === 'object' ? quality : createQuality({ renderer, tier: quality || 'high', dynamic: false });
  const small = q.config.small, format = hdrFormat(renderer, small), maxSamples = renderer.capabilities.maxSamples;
  const knee = format.hdr ? new THREE.Vector2(1.35, 3.2) : new THREE.Vector2(0.86, 1);
  const V2 = () => new THREE.Vector2(), V4 = () => new THREE.Vector4(), motion = q.config.motion ? createMotion(renderer, scene) : null, house = q.config.house ? createHouse(renderer, scene, { config: q.config, format, samples: Math.min(q.config.msaa, maxSamples), Pass }) : null;
  const passes = {
    bright: new Pass(GLARE_FIRST, { tMap: null, uTexel: V2(), uKnee: knee }),
    down: new Pass(GLARE_DOWN, { tMap: null, uTexel: V2() }),
    up: new Pass(GLARE_UP, { tMap: null, uTexel: V2(), uGain: 1 }, ADD),
    accumulate: new Pass(ACCUMULATE, { tMap: null, uGain: 1 }, ADD),
    resolve: new Pass(RESOLVE, { tMap: null }),
  };
  const lens = { tDepth: null, uProj: V4(), uNearFar: V2() };
  const optional = {                                            // built the first time they are needed
    ao: () => new Pass(AO, { ...lens, uProj: V4(), uNearFar: V2(), uTexel: V2(), uRadius: 0.62 }, { defines: { TAPS: q.config.ao } }),
    aoBlur: () => new Pass(AO_BLUR, { ...lens, uProj: V4(), uNearFar: V2(), tMap: null, uTexel: V2() }),
    first: () => new Pass(LENS_FIRST, { ...lens, uProj: V4(), uNearFar: V2(), uLens: V4(), tMap: null, uTexel: V2() }),
    speed: () => new Pass(SPEED, { ...lens, uProj: V4(), uNearFar: V2(), uBack: motion.back.value, uOpen: motion.open.value }),
    fastest: () => new Pass(FASTEST, { tMap: null, uStep: 1 }),
    move: () => new Pass(MOVE, { tMap: null, tSpeed: null, tFastest: null, uTexel: V2() }, { defines: { TAPS: q.config.motion } }),
    far: () => new Pass(BLUR, { tMap: null, tColor: null, uTexel: V2(), uLargest: 1 }, { defines: { TAPS: 22 } }),
    both: () => new Pass(BLUR, { tMap: null, tColor: null, uTexel: V2(), uLargest: 1 }, { defines: { TAPS: q.config.dofTaps, USE_NEAR: 1 } }),
    smoothFar: () => new Pass(SMOOTH, { tMap: null, uTexel: V2() }),
    smoothBoth: () => new Pass(SMOOTH, { tMap: null, tNear: null, uTexel: V2() }, { defines: { USE_NEAR: 1 } }),
  };
  const pass = (name) => (passes[name] ||= optional[name]());
  const finals = {};
  const lut = new THREE.Data3DTexture(new Uint8Array(LUT_SIZE ** 3 * 4), LUT_SIZE, LUT_SIZE, LUT_SIZE);      // followLook fills it
  lut.minFilter = lut.magFilter = THREE.LinearFilter; lut.wrapS = lut.wrapT = lut.wrapR = THREE.ClampToEdgeWrapping; lut.unpackAlignment = 1; lut.needsUpdate = true;
  let look = NEUTRAL_LOOK, seenLook = null, seenVersion = -1, css = null, live = null, frame = 0, drawn = 0;

  function final(ao, far, near, moved) {
    const key = [ao, far, near, moved].map(Number).join('');
    return (finals[key] ||= new Pass(FINAL, {
      tScene: null, tGlare: null, tLut: lut, uTap: V2(), uWindow: new THREE.Vector4(0, 0, 1, 1), uFrame: new THREE.Vector3(1, 0, 1),
      uExposure: 1, uGlare: 1, uVignette: 0, uGrain: 0, uSharpen: 0, tAO: null, tFar: null, tNear: null, tMoved: null, ...lens, uProj: V4(), uNearFar: V2(), uLens: V4(),
    }, { defines: { ...(ao && { USE_AO: 1 }), ...(far && { USE_LENS: 1 }), ...(near && { USE_NEAR: 1 }), ...(moved && { USE_MOTION: 1 }) } }));
  }
  function setLens(p, cam, b) {
    const e = cam.projectionMatrix.elements;
    p.uniforms.tDepth.value = b.scene.depthTexture; p.uniforms.uProj.value.set(e[0], e[5], e[8], e[9]); p.uniforms.uNearFar.value.set(cam.near, cam.far);
  }

  /** Another hour, another light. table: the colours for it, if somebody has had time to work them out (compile). */
  function followLook(table) {
    const next = scene.userData.look || NEUTRAL_LOOK;
    if (next === seenLook && next.version === look.seen) return;
    seenLook = next; look = { ...NEUTRAL_LOOK, ...next, seen: next.version };
    lut.image.data.set(table || bakeLut(look.grade, STEPS)); lut.needsUpdate = true;
  }

  /** The 3D picture itself. Depth is only copied out of the multisampled buffer when somebody will read it. */
  function drawScene(b, cam, needDepth, far = null, o = {}) {
    const tone = renderer.toneMapping; renderer.toneMapping = THREE.NoToneMapping; b.scene.resolveDepthBuffer = needDepth;
    if (far) far.paint(cam, b.width, b.height, o); else cam.layers.enable(HOUSE);
    renderer.setRenderTarget(b.scene); renderer.autoClear = true;
    renderer.render(scene, cam);
    far?.done(cam); renderer.toneMapping = tone;
  }
  function drawGlare(b) {
    const g = b.glare, f = passes.bright, d = passes.down, u = passes.up;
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
  /** Sharp from .. to, and the largest blur before and behind, for a picture this high. dof 1 is a long lens wide open; without it only the stands go soft. */
  function lensFor(o, wholeHeight) {
    const focus = Math.max(0.3, o.focusDist ?? 10), close = smooth(0, 0.15, o.dof || 0), half = wholeHeight * 0.5, most = half * 0.024 * (o.dof || 0);
    // the man in focus and whoever stands with him are sharp; what stands in front of them never dissolves as far as what lies behind
    return [focus * 0.90 - 0.55, mix(Math.max(34, focus + 20), focus * 1.12 + 0.7, close), most * 0.42, Math.max(q.config.motion ? half * 0.0105 : 0, most)];
  }
  /** Motion blur and depth of field. Returns the pictures the last pass mixes in. */
  function drawLens(b, cam, o, l, moves) {
    const near = o.dof > 0.01, { first, blur, smooth: done } = b.soft, tx = 1 / b.hw, ty = 1 / b.hh, f = pass('first'), g = pass(near ? 'both' : 'far'), s = pass(near ? 'smoothBoth' : 'smoothFar'); let color = first.texture, moved = null;
    setLens(f, cam, b); f.uniforms.uLens.value.set(...l); f.uniforms.tMap.value = b.scene.texture; f.uniforms.uTexel.value.set(1 / b.width, 1 / b.height); f.draw(renderer, first);
    if (moves) {
      const m = b.moving, v = pass('speed'), t = pass('fastest'), p = pass('move'), u = p.uniforms;
      motion.aim(cam, o.dt, m.speed, b.scene.depthTexture, o.shot); setLens(v, cam, b); v.draw(renderer, m.speed); motion.draw(m.speed, cam);
      t.uniforms.tMap.value = m.speed.texture; t.uniforms.uStep.value = TILE; t.draw(renderer, m.tile); t.uniforms.tMap.value = m.tile.texture; t.uniforms.uStep.value = 1; t.draw(renderer, m.around);
      u.tMap.value = color; u.tSpeed.value = m.speed.texture; u.tFastest.value = m.around.texture; u.uTexel.value.set(tx, ty); p.draw(renderer, m.moved); color = moved = m.moved.texture;
    }
    g.uniforms.tMap.value = first.texture; g.uniforms.tColor.value = color; g.uniforms.uTexel.value.set(tx, ty); g.uniforms.uLargest.value = Math.max(l[2], l[3], 1); g.draw(renderer, blur);
    s.uniforms.tMap.value = blur.textures[0]; if (near) s.uniforms.tNear.value = blur.textures[1]; s.uniforms.uTexel.value.set(tx, ty); s.draw(renderer, done);
    return { far: done.textures[0], near: near ? done.textures[1] : null, moved };
  }
  function compose(b, cam, o, glare, target, out, window, wholeHeight, aspect) {
    const near = o.dof > 0.01, useAO = q.config.ao > 0, moves = !!motion && !o.still, l = near || motion ? lensFor(o, wholeHeight) : null;
    const ao = useAO ? drawAO(b, cam) : null, seen = l ? drawLens(b, cam, o, l, moves) : {}, f = final(useAO, !!l, near, moves), u = f.uniforms;
    u.tScene.value = b.scene.texture; u.tGlare.value = glare; u.tAO.value = ao; u.tFar.value = seen.far; u.tNear.value = seen.near; u.tMoved.value = seen.moved;
    if (l) { setLens(f, cam, b); u.uLens.value.set(...l); }
    // Neighbours one output pixel apart when supersampling, one source pixel apart when upscaling.
    u.uTap.value.set(1 / Math.min(b.width, out.width), 1 / Math.min(b.height, out.height));
    u.uWindow.value.set(...window); u.uFrame.value.set(aspect, frame % 64, 1 - sat(o.fade || 0));
    u.uExposure.value = look.exposure * (o.exposure ?? 1);
    u.uGlare.value = look.glare * look.exposure * 0.16;
    u.uVignette.value = o.vignette ?? look.vignette; u.uGrain.value = o.grain ?? look.grain;
    // one dot of a small canvas covers several of a fine screen, and the browser smears them: that is made up for here
    const stretch = o.still || !css ? 1 : Math.min(css.width * (css.ratio || globalThis.devicePixelRatio || 1) / b.width, 2); u.uSharpen.value = o.sharpen ?? Math.min(0.85, q.config.sharpen + Math.max(0, stretch - 1) * 0.9);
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
    /** f() is called as if the 3D picture were being painted: into its target, in its colours. For whoever builds shaders ahead of time (src/app/warm.js). */
    inside(f) {
      if (!live || seenVersion !== q.version) { seenVersion = q.version; resize(); }
      const tone = renderer.toneMapping; renderer.toneMapping = THREE.NoToneMapping; renderer.setRenderTarget(live.scene); renderer.autoClear = true;
      try { return f(); } finally { renderer.toneMapping = tone; renderer.setRenderTarget(null); }
    },
    /** The colours of this hour, worked out beside the page. */
    async grade() {
      const light = scene.userData.look; if (!light || light === seenLook) return;
      const found = await beside(bakeLut, light.grade || {}, STEPS); if (light === scene.userData.look && light !== seenLook) followLook(found);
    },
    render(dt, o = {}) {
      const cam = o.camera || camera;
      q.tick(performance.now());
      if (!live || seenVersion !== q.version) { seenVersion = q.version; resize(); }
      followLook(); frame++;
      renderer.info.autoReset = false; renderer.info.reset();                               // count the whole picture, not its last pass
      drawScene(live, cam, q.config.ao > 0 || o.dof > 0.01, o.sharp ? null : house, o); scene.userData.picture = live.scene.texture;      // the big screens in the stadium show it
      const glare = drawGlare(live);
      compose(live, cam, { ...o, dt }, glare, null, live.out, [0, 0, 1, 1], live.height, live.width / live.height);
      motion?.keep(cam);
      drawn = renderer.info.render.calls;
    },
    /** Used by renderStill in quality.js: begin once, draw every tile, end. */
    beginStill(width, height, options = {}) {
      const o = { ...options, still: true };                  // a photograph freezes everything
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
          const picture = { ...b, scene: { texture: flat.texture, depthTexture: b.scene.depthTexture }, get ao() { return b.ao; }, get soft() { return b.soft; } };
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
        format: format.bytes === 8 ? 'RGBA16F' : format.hdr ? 'R11F_G11F_B10F' : 'RGBA8', megabytes: live ? +((live.bytes + (house?.bytes || 0)) / 1048576).toFixed(1) : 0 };
    },
    dispose() {
      live?.dispose(); live = null; lut.dispose(); motion?.dispose(); house?.dispose();
      for (const p of [...Object.values(passes), ...Object.values(finals)]) p.dispose();
    },
  };
  return api;
}

function halton(i, base) { let f = 1, r = 0; for (i += 1; i > 0; i = Math.floor(i / base)) { f /= base; r += f * (i % base); } return r; }
