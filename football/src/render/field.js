// The playing surface: one quad and one shader. Every line, number, letter and mowing band is worked out per pixel
// from the position on the field, so paint stays sharp at any resolution and any distance, and nothing shimmers:
// lines are averaged over the pixel exactly, the blades live in a mipmapped tile.
import * as THREE from 'three';
import { FIELD, YD, IN, FT } from '../core/units.js';
import { WALL } from './stadium-shape.js';
import { logoSVG } from '../football/logos.js';
import { TOUCH } from './shade.js';

const FONTS = new URL('../../assets/look/fonts/', import.meta.url).href;
const HALF_X = 41, HALF_Z = 68;                              // the quad; the stands cover its corners
const TILE = 1.44;                                           // metres of turf in one tile of blades
export const SOD = 0.018;                                    // the grass stands this high over the ground: shoes sink into it
/** Homes that play on artificial turf: olive fibres of plastic, all of one length, filled with black rubber. */
const PLASTIC = new Set(['SLC', 'STL', 'COL']);
const WEAR = { x: 27, z: 57 };                               // half size of the area that remembers scuffs

// ---- blades of grass, drawn into a repeating tile ------------------------------------------------------------
const TUFTS = 24;                                            // bunches of grass along one side of the tile: three fingers wide each
/**
 * RGBA: brightness of the blades, slope x, slope z, and slow blotches for large-scale variation.
 * A mown field is quiet: thin blades stand close together, light and dark change from blade to blade and hardly at all
 * from hand to hand. What is too strong at the size of a hand reads as moss, so the bunches only carry a hint.
 */
export function turfTile(size, seed = 7) {
  const height = new Float32Array(size * size), shade = new Float32Array(size * size).fill(0.42); let k = seed;
  const rnd = () => { k = (k * 48271) % 2147483647; return k / 2147483647; }, mask = size - 1, px = size / TILE, cell = size / TUFTS;
  // grass grows in bunches: each leans its own way and has its own tone. It is set against its neighbours, so no large
  // pattern is left that would show the tile repeating from far away.
  const T2 = TUFTS * TUFTS, bx = new Float32Array(T2), by = new Float32Array(T2), bt = new Float32Array(T2), lx = new Float32Array(T2), ly = new Float32Array(T2), wrap = (i) => (i + TUFTS) % TUFTS;
  for (let i = 0; i < T2; i++) { bx[i] = (i % TUFTS + 0.5 + (rnd() - 0.5) * 0.9) * cell; by[i] = (Math.floor(i / TUFTS) + 0.5 + (rnd() - 0.5) * 0.9) * cell; bt[i] = rnd() - 0.5; lx[i] = rnd() - 0.5; ly[i] = rnd() - 0.5; }
  const tone0 = bt.slice(); for (let i = 0; i < T2; i++) for (let q = 0; q < 9; q++) if (q !== 4) bt[i] -= tone0[wrap(Math.floor(i / TUFTS) + Math.floor(q / 3) - 1) * TUFTS + wrap(i % TUFTS + q % 3 - 1)] / 8;
  const bunch = (x, y) => { // number of the nearest one
    const i = Math.floor(x / cell), j = Math.floor(y / cell); let near = 1e9, own = 0;
    for (let v = j - 1; v < j + 2; v++) for (let u = i - 1, row = wrap(v) * TUFTS; u < i + 2; u++) { const t = row + wrap(u); let dx = Math.abs(x - bx[t]), dy = Math.abs(y - by[t]); if (dx > size / 2) dx = size - dx; if (dy > size / 2) dy = size - dy; const d = dx * dx + dy * dy; if (d < near) { near = d; own = t; } }
    return own;
  };
  // the blades: scattered evenly (one per square of a fine grid, in mixed order), the last ones on top and lightest
  const grid = Math.round(TILE * 175), count = grid * grid, stride = 7919;
  for (let i = 0; i < count; i++) {
    const g = (i * stride) % count, x = (g % grid + rnd()) / grid * size, y = (Math.floor(g / grid) + rnd()) / grid * size, b = bunch(x, y), len = (0.014 + rnd() * 0.022) * px, w = Math.max(0.55, (0.0008 + rnd() * 0.0009) * px), age = i / count;
    const vx = lx[b] * 0.7 + (rnd() + rnd() - 1) * 0.9, vy = (rnd() < 0.35 ? -1 : 1) + ly[b] * 0.7 + (rnd() + rnd() - 1) * 0.6, l = Math.sqrt(vx * vx + vy * vy) || 1;
    const tone = (0.62 + 0.42 * age) * (0.70 + 0.60 * rnd()) * (1 + 0.10 * bt[b]), c = vx / l, s = vy / l, bend = (rnd() - 0.5) * 0.9, steps = Math.ceil(len);
    for (let j = 0; j < steps; j++) {
      const t = j / steps, r = w * (1 - 0.7 * t * t), cx = x + (c + bend * t * -s) * len * t, cy = y + (s + bend * t * c) * len * t, h = age * 0.6 + 0.4 * Math.sin(t * 2.4), n = Math.floor(r + 0.35);
      for (let q = -n; q <= n; q++) {
        const o = ((Math.round(cy + c * q) & mask) * size) + (Math.round(cx - s * q) & mask);
        height[o] = h - Math.abs(q) * 0.05; shade[o] = tone * (0.70 + 0.50 * t) * (q < 0 ? 0.92 : 1.06);
      }
    }
  }
  // value noise that repeats with the tile, in three octaves
  const slow = new Float32Array(size * size), line = new Float32Array(size), ease = (t) => t * t * (3 - 2 * t);
  for (const [n, gain] of [[5, 0.5], [13, 0.32], [37, 0.18]]) {
    const g = new Float32Array(n * n).map(rnd);
    for (let y = 0; y < size; y++) {
      const v = y / size * n, j = v | 0, b = ease(v - j), up = j * n, low = (j + 1) % n * n;
      for (let x = 0; x < size; x++) { const u = x / size * n, i = u | 0, a = ease(u - i), k = (i + 1) % n; line[x] = (g[up + i] * (1 - a) + g[up + k] * a) * (1 - b) + (g[low + i] * (1 - a) + g[low + k] * a) * b; }
      for (let x = 0, o = y * size; x < size; x++, o++) slow[o] += line[x] * gain;
    }
  }
  const out = new Uint8ClampedArray(size * size * 4); let sum = 0; for (const v of shade) sum += v; const mean = sum / shade.length;
  // whose ground a texel is: the ground of a bunch has no dents, so four corners that agree speak for the whole square between them
  const own = new Uint16Array(size * size), B = 4;
  for (let y = 0; y < size; y += B) for (let x = 0, a = bunch(0, y), c = bunch(0, y + B - 1); x < size; x += B) {
    const b = bunch(x + B - 1, y), d = bunch(x + B - 1, y + B - 1), same = a === b && c === d && a === c;
    for (let j = y; j < y + B; j++) for (let i = x; i < x + B; i++) own[j * size + i] = same ? a : bunch(i, j);
    a = bunch(x + B, y); c = bunch(x + B, y + B - 1);
  }
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const o = y * size + x, dx = height[y * size + ((x + 1) & mask)] - height[y * size + ((x - 1) & mask)], dy = height[((y + 1) & mask) * size + x] - height[((y - 1) & mask) * size + x], b = own[o];
    out[o * 4] = (shade[o] / mean) * 110; out[o * 4 + 1] = 128 - dx * 110 + lx[b] * 18; out[o * 4 + 2] = 128 - dy * 110 + ly[b] * 18; out[o * 4 + 3] = slow[o] * 255;
  }
  return new Uint8Array(out.buffer);
}

// ---- lettering as distance fields -----------------------------------------------------------------------------
const FAR = 1e12;
function distance1d(f, d, v, z, n) {
  let k = 0; v[0] = 0; z[0] = -FAR; z[1] = FAR;
  for (let q = 1; q < n; q++) { let s; do { const r = v[k]; s = (f[q] - f[r] + q * q - r * r) / (q - r) / 2; } while (s <= z[k] && --k > -1); k++; v[k] = q; z[k] = s; z[k + 1] = FAR; }
  for (let q = 0, j = 0; q < n; q++) { while (z[j + 1] < q) j++; const r = v[j]; d[q] = f[r] + (q - r) * (q - r); }
}
function distance2d(g, w, h) {
  const n = Math.max(w, h), f = new Float64Array(n), d = new Float64Array(n), v = new Uint16Array(n), z = new Float64Array(n + 1);
  for (let x = 0; x < w; x++) { for (let y = 0; y < h; y++) f[y] = g[y * w + x]; distance1d(f, d, v, z, h); for (let y = 0; y < h; y++) g[y * w + x] = d[y]; }
  for (let y = 0; y < h; y++) { for (let x = 0; x < w; x++) f[x] = g[y * w + x]; distance1d(f, d, v, z, w); for (let x = 0; x < w; x++) g[y * w + x] = d[x]; }
}
/** Signed distance (inside positive) of a drawn alpha channel, 0.5 on the edge, `spread` pixels to either end. */
export function signedDistance(alpha, w, h, spread) {
  const out = new Float64Array(w * h), inn = new Float64Array(w * h), r = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) { const a = alpha[i] / 255; out[i] = a >= 1 ? 0 : a <= 0 ? FAR : Math.max(0, 0.5 - a) ** 2; inn[i] = a >= 1 ? FAR : a <= 0 ? 0 : Math.max(0, a - 0.5) ** 2; }
  distance2d(out, w, h); distance2d(inn, w, h);
  for (let i = 0; i < w * h; i++) r[i] = Math.max(0, Math.min(255, 127.5 + (Math.sqrt(inn[i]) - Math.sqrt(out[i])) / spread * 127.5));
  return r;
}
const alphaOf = (g, w, h) => { const d = g.getImageData(0, 0, w, h).data, a = new Uint8Array(w * h); for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3]; return a; };
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d', { willReadFrequently: true })]; };
export async function loadFont(name, url, options) { try { const f = await new FontFace(name, `url(${url})`, options).load(); document.fonts.add(f); return name; } catch { return 'Arial Black'; } }

const DIGIT = { w: 80, h: 120 };                             // pixels per numeral cell: 6 cells side by side, 0 to 5
/** Red: the numerals 0..5. Then the two end zone words, one per row. */
async function lettering(home, config) {
  const [numbers, words] = await Promise.all([loadFont('field-numerals', FONTS + 'numerals.woff2'), loadFont(`field-${home.id}`, FONTS + home.id + '.woff2')]);
  const W = 1024, H = 192 * 2 + 128, scale = config.words >= 4096 ? 2 : 1, w = W * scale, h = H * scale, [, g] = canvas(w, h);
  g.scale(scale, scale); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  for (let i = 0; i < 6; i++) { // every numeral is stretched to fill its cell, like the stencils a grounds crew uses
    g.save(); g.textAlign = 'left'; g.font = `100px "${numbers}"`; const m = g.measureText(String(i)), mw = m.actualBoundingBoxLeft + m.actualBoundingBoxRight, mh = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent, pad = 9;
    g.translate(i * DIGIT.w + pad, pad); g.scale((DIGIT.w - pad * 2) / mw, (DIGIT.h - pad * 2) / mh); g.fillText(String(i), m.actualBoundingBoxLeft, m.actualBoundingBoxAscent); g.restore();
  }
  [home.city, home.nick].forEach((text, row) => {
    const word = text.toUpperCase(), cw = W - 40, ch = 192 - 44; g.save(); g.font = `100px "${words}"`; if ('letterSpacing' in g) g.letterSpacing = word.length < 8 ? '14px' : '5px';
    const m = g.measureText(word), mw = m.actualBoundingBoxLeft + m.actualBoundingBoxRight, mh = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent, sy = ch / mh, sx = Math.min(cw / mw, sy * 1.55), real = Math.min(sy, sx * 1.5);
    g.translate(W / 2 - sx * (m.actualBoundingBoxRight - m.actualBoundingBoxLeft) / 2, 128 + 192 * row + 96 + (mh * real) / 2 - m.actualBoundingBoxDescent * real); g.scale(sx, real); g.fillText(word, 0, 0); g.restore();
  });
  const t = new THREE.DataTexture(signedDistance(alphaOf(g, w, h), w, h, 16 * scale), w, h, THREE.RedFormat); t.minFilter = t.magFilter = THREE.LinearFilter; t.flipY = false; t.unpackAlignment = 1; t.needsUpdate = true;
  return t;
}
/** The home team's mark for midfield, premultiplied so that its edge does not go dark in the distance. */
async function midfield(renderer, home, size) {
  const svg = logoSVG(home.id, { size }), img = new Image(), url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  const [c, g] = canvas(size, size);
  try { img.src = url; await img.decode(); g.drawImage(img, 0, 0, size, size); } catch { /* a missing mark leaves plain grass */ } finally { URL.revokeObjectURL(url); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.premultiplyAlpha = true; t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); return t;
}

// ---- the shader -----------------------------------------------------------------------------------------------
const f = (n) => n.toFixed(4);
const VERTEX = /* glsl */`
varying vec3 vWorld; varying vec3 vToEye;
#include <common>
#include <fog_pars_vertex>
#include <shadowmap_pars_vertex>
void main() {
  vec3 transformedNormal = normalMatrix * vec3(0., 1., 0.); vec4 worldPosition = modelMatrix * vec4(position, 1.), mvPosition = viewMatrix * worldPosition;
  #define HAS_NORMAL
  vWorld = worldPosition.xyz; vToEye = cameraPosition - worldPosition.xyz; gl_Position = projectionMatrix * mvPosition;
  #include <shadowmap_vertex>
  #include <fog_vertex>
}`;
// Near the camera grass has height: single blades stand on the turf, wear its paint and its light, hide the soles of the
// shoes and lie flat where somebody stands or lies. aRoot: place in the patch, lean and length; aPatch: middle of the patch, turn, tone.
const BLADE_VERTEX = /* glsl */`
attribute vec4 aRoot; attribute vec4 aPatch; attribute float aTone; varying vec3 vWorld; varying vec3 vToEye; varying vec4 vBlade;
uniform mat3 uShadeTo; uniform float uSlabSize, uPixel, uFar, uSnow, uWet, uPlastic; uniform sampler2D uWear;
#include <common>
#include <fog_pars_vertex>
#include <shadowmap_pars_vertex>
${TOUCH}
void main() {
  float c = cos(aPatch.z), s = sin(aPatch.z); vec2 root = aPatch.xy + mat2(c, -s, s, c) * aRoot.xy, lean = mat2(c, -s, s, c) * vec2(cos(aRoot.z), sin(aRoot.z));
  vec3 eye = cameraPosition - vec3(root.x, ${SOD.toFixed(3)}, root.y); float far = length(eye), pixel = far * uPixel; vec3 at = uShadeTo * vec3(root, 1.); at.xy /= at.z;
  float press = at.z > 0. && all(lessThan(abs(at.xy - .5), vec2(.495))) ? touching(at.xy, uSlabSize * .5 / at.z) : 0.; vec4 marks = textureLod(uWear, root / vec2(${(WEAR.x * 2).toFixed(1)}, ${(WEAR.z * 2).toFixed(1)}) + .5, 0.);
  float tall = mix(aRoot.w, .021, .75 * uPlastic) * smoothstep(uFar, uFar * .55, far) * (1. - .72 * press * press) * (1. - .55 * marks.g) * (1. - .65 * uSnow) * (abs(root.x) < 41. ? 1. : 0.), t = position.y;
  vec2 side = normalize(vec2(eye.z, -eye.x)), bend = lean * (.45 + 1.3 * press + .25 * uWet) * tall * t * t; float wide = max(${(0.0012).toFixed(4)}, pixel * .55) * (1. - .75 * t * t);
  vec4 worldPosition = vec4(root.x + bend.x + side.x * position.x * wide, ${(SOD - 0.004).toFixed(3)} + tall * t * (1. - .25 * t), root.y + bend.y + side.y * position.x * wide, 1.), mvPosition = viewMatrix * worldPosition;
  vec3 transformedNormal = normalMatrix * vec3(0., 1., 0.);
  #define HAS_NORMAL
  vWorld = vec3(root.x, worldPosition.y, root.y); vToEye = eye; vBlade = vec4(fract(aTone + aPatch.w), t, pixel, fract(aTone * 7.3 + aPatch.w * 3.1)); gl_Position = projectionMatrix * mvPosition; if (tall < .002) gl_Position = vec4(2., 2., 2., 1.);
  #include <shadowmap_vertex>
  #include <fog_vertex>
}`;
const FRAGMENT = /* glsl */`
#include <common>
#include <packing>
#include <fog_pars_fragment>
#include <lights_pars_begin>
#include <shadowmap_pars_fragment>
#include <shadowmask_pars_fragment>
varying vec3 vWorld; varying vec3 vToEye;
#ifdef BLADE
varying vec4 vBlade;                                                                // tone, height along the blade, size of a pixel, another number
#endif
uniform sampler2D uTurf, uLetters, uLogo, uWear, uShade;
uniform mat3 uShadeTo; uniform float uSunMap, uSlabSize; uniform vec3 uKeyDir, uKey, uFillDir, uFill, uAmbient, uPrimary, uSecondary, uAccent;
uniform vec4 uEdge; uniform vec3 uMirror, uGlow; uniform float uWet, uSnow, uAge, uPlastic;

/** Share of a pixel of width w centred on x that lies inside [a, b]. */
float span(float x, float w, float a, float b) { return clamp((min(x + w * .5, b) - max(x - w * .5, a)) / w, 0., 1.); }
float letter(vec2 uv) { return textureLod(uLetters, uv, 0.).r; }
${TOUCH}

void main() {
#ifdef BLADE
  vec2 p = vWorld.xz, w = vec2(vBlade.z), a = abs(p);
#else
  vec2 p = vWorld.xz, w = max(fwidth(p), vec2(1e-4)), a = abs(p);
#endif
  float eye = length(vToEye); vec3 V = vToEye / eye;
  float px = max(w.x, w.y);

  // ---- grass -------------------------------------------------------------------------------------------------
  // The tile once as blades, drawn as they look from behind the play and, for a camera at the side, turned with it; and once
  // more three times as large without its blades: bunches of bunches.
  const mat2 TURN = mat2(.857, .515, -.515, .857);
  float across = smoothstep(.35, .65, abs(V.x) / (abs(V.x) + abs(V.z) + 1e-4));
  vec4 blades = mix(texture(uTurf, p / ${f(TILE)}), texture(uTurf, p.yx / ${f(TILE)} + .5), across), wide = texture(uTurf, TURN * p / 4.37 + .37, 2.);
#ifdef BLADE
  blades = vec4(.26 + .36 * vBlade.x, .2 + .6 * vBlade.w, .2 + .6 * vBlade.x, .5); across = 0.;
#endif
  float blotch = texture(uTurf, p / 23.).a * .55 + texture(uTurf, p.yx / 71. + .2).a * .45, fine = wide.a;
  float close = smoothstep(.02, .003, px);                                     // the tile is only read as blades when it is near
  float tone = mix(1., blades.r * 2.32, .84) * mix(1., wide.r * 2.32, .06);
  vec2 lie = (blades.gb - .5) * 1.1 + ((wide.gb - .5) * TURN) * .3;            // blades, their bunches, and the uneven ground under them
  vec3 N = normalize(vec3(lie.x, 1., lie.y));

  bool field = a.x < ${f(FIELD.HALF_W)} && a.y < ${f(FIELD.END_Z)};
  // mowing: every other five yards the blades lie the other way, light when they lean away from the eye
  float cell = p.y / ${f(5 * YD)}, edge = w.y / ${f(5 * YD)} * .7 + .045, tri = abs(fract((cell + (fine - .5) * .05) * .5) - .5) * 2.;
  float band = smoothstep(.5 - edge * .5, .5 + edge * .5, tri) * 2. - 1.;
  float lean = band * V.z; float mow = (band * .085 - lean * .115 * smoothstep(.95, .4, V.y)) * (1. - .55 * uPlastic);
  if (!field) mow = -.05;
  // A sports camera sees turf far more yellow than it feels to the eye: hardly any blue, and light that has gone through the blades.
  vec3 deep = mix(vec3(.094, .166, .042), vec3(.077, .095, .030), uPlastic), pale = mix(vec3(.150, .228, .060), vec3(.122, .144, .049), uPlastic);
  vec3 col = mix(deep, pale, clamp(.50 + mow * 2.4 + (blotch - .5) * .62 + (fine - .5) * .30, 0., 1.)) * tone;
#ifndef BLADE
  float rubber = uPlastic * close * smoothstep(.40, .16, blades.r); col = mix(col, vec3(.020, .021, .021), rubber * .75);        // black crumbs between the fibres
#endif
  col *= mix(vec3(.86, .98, 1.10), vec3(1.12, 1.02, .90), clamp(tone * .5, 0., 1.));                  // cool in the depth, warm at the tips

  // ---- wear: between the hashes and where men have been digging in, a little at kickoff, plenty at the end -------
  // Worn grass is thin and dry: single blades turn to straw, more and more of them stand together, and only where men have
  // really dug in does the soil show, with torn blades lying across it.
  vec4 marks = texture(uWear, p / vec2(${f(WEAR.x * 2)}, ${f(WEAR.z * 2)}) + .5);
  float used = smoothstep(9., 1.5, a.x) * smoothstep(${f(FIELD.GOAL_Z)}, 26., a.y) * mix(.20, .82, uAge) + smoothstep(8., 2., a.x) * smoothstep(5., .5, abs(a.y - ${f(FIELD.GOAL_Z - 3)})) * mix(.08, .55, uAge);
  used = clamp(used * (.55 + .9 * blotch) + marks.r * .45, 0., 1.);
  float chip = texture(uTurf, TURN * p / .61 + .71).a, heap = texture(uTurf, p / 5.3 + .13).a, single = (blades.g * 1.6 + blades.b * 1.2 - .9);     // single: another number for every blade
  float thin = used * smoothstep(.38, .74, fine * .42 + heap * .30 + chip * .40), straw = smoothstep(-mix(.34, .20, close), mix(.34, .20, close), thin * 1.05 + (chip - .5) * .30 * min(1., used * 3.) - .27 - (single - .5) * .8);
  float torn = marks.r * smoothstep(.16, .60, marks.r + (chip + blades.r * .4 - .62) * .9), worn = clamp(smoothstep(.0, .10, chip * .6 + heap * .4 + used * .30 - .87 + (blades.r - .43) * .22) * step(.05, used) + torn, 0., 1.);
  float flat_ = uPlastic * clamp(used * .8 + marks.g * .3, 0., 1.); straw *= 1. - uPlastic; worn *= 1. - uPlastic; col = mix(col, vec3(.145, .165, .085) * (.4 + 1.3 * blades.r), flat_ * .45);
  col = mix(col, vec3(.300, .262, .092) * (.25 + 1.6 * blades.r), straw * mix(.34, .60, close));
  col = mix(col, vec3(.200, .128, .058) * (.30 + 1.6 * blades.r), worn * (1. - .45 * step(.52, blades.r) * close) * .72);
  N = normalize(mix(N, vec3(0., 1., 0.), worn * .4));

  // ---- paint ---------------------------------------------------------------------------------------------------
  // it is sprayed on the blades, so its edge is as ragged as they are; from far away that is a clean edge again
  vec3 ink = vec3(.67, .70, .64); float white = 0.; vec4 color = vec4(0.); p += (blades.gb - .5) * .046 * close + (wide.gb - .5) * .034; a = abs(p);
  if (field) {
    float yard = p.y / ${f(YD)}, line = abs(fract(yard / 5. + .5) - .5) * ${f(5 * YD)};
    if (a.y < ${f(FIELD.GOAL_Z + 0.2)}) {
      white = span(line, w.y, ${f(-FIELD.LINE_W / 2)}, ${f(FIELD.LINE_W / 2)});
      white = max(white, span(a.y, w.y, ${f(FIELD.GOAL_Z)}, ${f(FIELD.GOAL_Z + FIELD.GOAL_LINE_W)}));
      // one-yard marks at the hashes and along both sidelines
      float tick = span(abs(fract(yard + .5) - .5) * ${f(YD)}, w.y, ${f(-FIELD.LINE_W / 2)}, ${f(FIELD.LINE_W / 2)}) * step(a.y, ${f(FIELD.GOAL_Z - 0.5 * YD)});
      white = max(white, tick * max(span(a.x, w.x, ${f(FIELD.HASH_X)}, ${f(FIELD.HASH_X + 2 * FT)}), span(a.x, w.x, ${f(FIELD.HALF_W - 4 * IN - 2 * FT)}, ${f(FIELD.HALF_W - 4 * IN)})));
      white = max(white, span(a.y, w.y, ${f(FIELD.GOAL_Z - 2 * YD - FIELD.LINE_W / 2)}, ${f(FIELD.GOAL_Z - 2 * YD + FIELD.LINE_W / 2)}) * span(a.x, w.x, -1., ${f(YD / 2)}));
      // numbers: six feet tall, four feet wide, read from the nearer sideline, with an arrow toward the nearer goal
      float side = p.x < 0. ? -1. : 1., ten = floor(a.y / ${f(10 * YD)} + .5), v = ${f(FIELD.NUM_BOTTOM)} - a.x, u = -side * (p.y - sign(p.y) * ten * ${f(10 * YD)});
      if (ten < 4.5 && v > -.3 && v < ${f(FIELD.NUM_H + 0.3)}) {
        float which = u < 0. ? 5. - ten : 0., c = abs(u) - .92;
        if (abs(c) < .74) {
          vec2 q = vec2((u < 0. ? u + .92 : u - .92) / ${f(FIELD.NUM_W)} * .775 + .5, 1. - (v / ${f(FIELD.NUM_H)} * .85 + .075));
          float d = (letter(vec2((which + clamp(q.x, .02, .98)) * ${f(DIGIT.w / 1024)}, clamp(q.y, 0., 1.) * ${f(DIGIT.h / 512)})) - .5) * .50, s = clamp(fwidth(d), px * .6, px);
          white = max(white, clamp(d / s + .5, 0., 1.));
        }
        if (ten > .5) { // the arrow
          float along = abs(p.y) - (ten * ${f(10 * YD)} + 1.72), t = ${f(18 * IN / 2)} * (1. - along / ${f(36 * IN)}) - abs(v - 1.28); float tip = min(t * .97, along);
          white = max(white, clamp(tip / px + .5, 0., 1.) * step(along, ${f(36 * IN)}));
        }
      }
      // midfield mark
      vec2 m = vec2(p.y, -p.x) / 11.6;
      if (max(abs(m.x), abs(m.y)) < .5) { color = texture(uLogo, vec2(m.x + .5, .5 - m.y)); white *= 1. - color.a; color.a *= .93; }
    }
    if (a.y > ${f(FIELD.GOAL_Z + FIELD.GOAL_LINE_W)}) {
      // end zone: team colour, the city at one end and the nickname at the other
      float inside = span(a.x, w.x, -1., ${f(FIELD.HALF_W - 0.42)}) * span(a.y, w.y, ${f(FIELD.GOAL_Z + FIELD.GOAL_LINE_W + 0.42)}, ${f(FIELD.END_Z - 0.42)});
      float far = p.y > 0. ? -1. : 1.; vec2 q = vec2(far * p.x / 46.5 + .5, 1. - (a.y - ${f(FIELD.GOAL_Z + 0.25)}) / 8.72);
      float d = (letter(vec2(clamp(q.x, .002, .998), (128. + 192. * clamp(q.y, .01, .99) + (p.y > 0. ? 0. : 192.)) / 512.)) - .5) * 32. * 46.5 / 1024., s = clamp(fwidth(d), px * .6, px);
      vec3 paint = mix(uPrimary, uAccent, clamp((d + .34) / s + .5, 0., 1.)); paint = mix(paint, uSecondary, clamp((d + .05) / s + .5, 0., 1.));
      color = vec4(paint, inside);
    }
  } else {
    float o = max(w.x, w.y);
    float bench = span(a.y, w.y, -1., ${f(32 * YD)});
    // the restraining line in front of the benches, broken every foot
    white = max(white, span(a.x, w.x, 29.2, 29.32) * bench * step(.5, fract(p.y / .61)));
    float wall = pow(pow(a.x / ${f(WALL.A)}, ${f(WALL.N)}) + pow(a.y / ${f(WALL.B)}, ${f(WALL.N)}), ${f(1 / WALL.N)});
    float track = smoothstep(-o, o, (wall - 1.) * 38. + 2.6);
    color = vec4(mix(uPrimary * .55, vec3(.055), .55), span(a.x, w.x, 29.32, 33.6) * bench * .94);
    col = mix(col, vec3(.050, .052, .056) * (.8 + .4 * fine), track); color.a *= 1. - track;
  }
  // the white border, six feet wide all round, averaged over the pixel on both of its edges
  vec2 in0 = clamp((a - vec2(${f(FIELD.HALF_W)}, ${f(FIELD.END_Z)})) / w + .5, 0., 1.), out0 = 1. - clamp((a - vec2(${f(FIELD.HALF_W + FIELD.BORDER)}, ${f(FIELD.END_Z + FIELD.BORDER)})) / w + .5, 0., 1.);
  white = max(white, max(in0.x, in0.y) * out0.x * out0.y);
  // paint sits on the blades: the gaps between them stay green, the coat is thicker here and thinner there, and cleats wear it off
  float coat = .50 + .56 * fine + .46 * (chip - .5) + .22 * (heap - .5), gaps = mix(coat, smoothstep(.16, .50, blades.r + (coat - .86) * .5), close * .85), keep = (1. - worn * .8) * (1. - straw * mix(.15, .55, uAge)), ground = tone * .5 + .5;
  col = mix(col, color.rgb / max(color.a, 1e-3) * ground * (1. + mow * 1.6), color.a * keep * mix(.30, .97, gaps));
  col = mix(col, ink * ground, white * keep * mix(.26, .97, gaps));

  // ---- weather ---------------------------------------------------------------------------------------------------
  float pool = 0., snow = 0.;
  if (uWet > .5) { pool = smoothstep(.46, .86, blotch * .62 + fine * .34 + chip * .10 + worn * .10) * (1. - white * .5); col *= mix(.68, .46, pool) + white * .18; }      // wet blades are darker, and in the hollows water stands
  if (uSnow > 0.) {
    // the crew blows the lines and the numbers free; what they push aside lies in a ridge along the edge
    float ragged = (fine - .5) * .34 + (wide.r - .43) * .22 + (blades.r - .43) * .10 * close, line = abs(fract(p.y / ${f(5 * YD)} + .5) - .5) * ${f(5 * YD)} + ragged;
    vec2 q = abs(a - vec2(${f(FIELD.NUM_BOTTOM - FIELD.NUM_H / 2)}, clamp(floor(a.y / ${f(10 * YD)} + .5), 0., 4.) * ${f(10 * YD)})) - vec2(1.10, 2.05); float box = max(q.x, q.y) + ragged, rim = min(abs(a.x - ${f(FIELD.HALF_W)}), abs(a.y - ${f(FIELD.GOAL_Z)})) + ragged;
    float gap = field ? min(min(line - .46, box), rim - .50) : (max(in0.x, in0.y) * out0.x * out0.y > .01 ? -.3 : 1.);
    float swept = smoothstep(.30, -.24, gap + (heap - .5) * .5), ridge = smoothstep(-.02, .10, gap) * smoothstep(.42, .14, gap);
    // it fills the grass from below: the tips stay out until it lies deep, and least is left where men have run
    float deep = .80 + .22 * smoothstep(5., 22., a.x) + (blotch - .5) * .55 + (fine - .5) * .60 + ridge * .5 - used * .50 - marks.r * .75 - marks.g * .35 - swept * (1.02 + .5 * heap) + (chip - .5) * .5 + (field ? 0. : .2);
    float tips = .10 + blades.r * .80 + (wide.r - .43) * .75, soft = mix(.46, .30, close);
    snow = smoothstep(-soft, soft, deep - tips) * uSnow;
    col = mix(col, vec3(.545, .570, .605) * (.74 + .30 * wide.r + .30 * blades.r + .10 * ridge + .22 * (chip - .5) + .16 * (heap - .5)), snow * .97); N = normalize(mix(N, vec3(0., 1., 0.), snow * .35));
  }

  // ---- light ------------------------------------------------------------------------------------------------------
  vec3 at = uShadeTo * vec3(p, 1.), shade = vec3(1.); at.xy /= at.z; float open = 1.;           // open: no shoe, knee or ball resting here
  if (at.z > 0. && all(lessThan(abs(at.xy - .5), vec2(.495)))) { shade = texture(uShade, at.xy).rgb; open = 1. - touching(at.xy, uSlabSize * .5 / at.z); }
  float key = mix(shade.b, getShadowMask(), uSunMap), lit = uEdge.w > 0. ? smoothstep(-uEdge.w, uEdge.w, dot(uEdge.xy, p) - uEdge.z + (fine - .5) * .3) : 1.; key = min(key, lit);
  float fall = 1. - .16 * smoothstep(10., 60., length(p * vec2(1.3, 1.)));                         // the banks aim at the middle
  // Blades stand upright: a low light finds their sides, so turf stays bright where a floor would go dark. And they let light
  // through: against the sun the whole field glows.
  vec2 way = V.xz / max(length(V.xz), 1e-3), sun = uKeyDir.xz / max(length(uKeyDir.xz), 1e-3); float against = uSunMap * max(0., -dot(way, sun)) * (1. - V.y);
  float kd = .74 * max(0., dot(N, uKeyDir)) + .34 * length(uKeyDir.xz) * (1. + .8 * against), fd = .74 * max(0., dot(N, uFillDir)) + .34 * length(uFillDir.xz);
  vec3 light = ((uKey * kd * key + uFill * fd * shade.r) * fall + uAmbient * shade.g) * open;
  col *= light * RECIPROCAL_PI * mix(vec3(1.), vec3(1.02, 1.10, .80), against * lit * (1. - white));
  // sheen: grass is a forest of tiny waxy mirrors
  vec3 H1 = normalize(uKeyDir + V), H2 = normalize(uFillDir + V); float grazing = pow(1. - V.y, 4.);
  col += (uKey * pow(max(0., dot(N, H1)), 18.) * key + uFill * pow(max(0., dot(N, H2)), 18.) * shade.r) * (.006 + .016 * grazing) * (1. + 1.6 * uPlastic) * (1. - white * .6) * (.4 + .6 * tone);
  if (uWet > .5) {
    // a wet field shines toward the lamps. They stand in banks all round, so there is always one straight ahead: the
    // blades draw each bank out into a long soft streak, standing water shows it hard. Far away the field mirrors the stands.
    vec2 tilt = ((blades.gb - .5) * mix(.30, 1.3, close * close) + ((wide.gb - .5) * TURN) * .30) * mix(1., .14, pool);
    vec3 M = normalize(vec3(tilt.x, 1., tilt.y)), H = normalize(vec3(-way.x * .777, .629, -way.y * .777) + V);
    float bank = abs(fract((atan(-way.x, -way.y) + tilt.x * .35) * 3.1831 + .25) - .5) * 2., hard = mix(mix(24., 150., pool), 14., smoothstep(.006, .09, px));
    float g = pow(max(0., dot(M, H)), hard) * (hard + 8.) * .0398 * (.024 + .976 * pow(1. - max(0., dot(V, H)), 5.)) * (.10 + 1.25 * smoothstep(.95, .20, bank));
#ifdef BLADE
    g *= .40;                                                                       // an upright blade shows the lamps only along its edge
#endif
    col = mix(col, uMirror, min(.24, .8 * pow(1. - max(0., dot(M, V)), 5.)) * (.45 + .55 * pool)) + uGlow * g / (1. + .55 * g) * mix(shade.r, 1., .3) * (.35 + .65 * tone) * mix(1., 2.2, pool);
  }
#ifdef BLADE
  col *= mix(.55, 1.22, vBlade.y);                                                 // dark at the root, light comes through the tip
#endif
  gl_FragColor = vec4(col, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

// ---- blades -----------------------------------------------------------------------------------------------------
const PATCH = 0.25;                                          // metres; one patch of blades, turned and toned differently wherever it stands
/** Two draws of instanced patches around the camera: close by many bent blades, further out fewer and simple ones. */
function createBlades(uniforms, { reach, near, far }) {
  let k = 11; const rnd = () => { k = (k * 48271) % 2147483647; return k / 2147483647; }, group = new THREE.Group(), most = 1400;
  const material = new THREE.ShaderMaterial({ lights: true, fog: true, side: THREE.DoubleSide, defines: { BLADE: 1 }, vertexShader: BLADE_VERTEX, fragmentShader: FRAGMENT, uniforms });
  const sets = [[near, [[-1, 0], [1, 0], [-1, 0.55], [1, 0.55], [0, 1]], [0, 1, 2, 2, 1, 3, 2, 3, 4]], [far, [[-1, 0], [1, 0], [0, 1]], [0, 1, 2]]].map(([count, shape, faces]) => {
    const g = new THREE.InstancedBufferGeometry(), at = [], root = [], tone = [], index = [];
    for (let i = 0; i < count; i++) {
      const r = [(rnd() - 0.5) * PATCH * 1.15, (rnd() - 0.5) * PATCH * 1.15, rnd() * 6.283, 0.018 + 0.020 * rnd()], t = rnd(), b = i * shape.length;
      for (const [x, y] of shape) { at.push(x, y, 0); root.push(...r); tone.push(t); } for (const f of faces) index.push(b + f);
    }
    const places = new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); g.setAttribute('aRoot', new THREE.Float32BufferAttribute(root, 4)); g.setAttribute('aTone', new THREE.Float32BufferAttribute(tone, 1)); g.setAttribute('aPatch', places); g.setIndex(index); g.instanceCount = 0;
    const mesh = new THREE.Mesh(g, material); mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.renderOrder = 11; mesh.name = 'blades'; group.add(mesh); return { g, mesh, places, n: 0 };
  });
  return {
    group,
    update(camera, height) {
      const e = camera.matrixWorld.elements, pr = camera.projectionMatrix.elements, x = e[12], y = e[13], z = e[14], r2 = reach * reach - y * y; for (const s of sets) s.n = 0;
      uniforms.uPixel.value = 2 / (pr[5] * height); uniforms.uFar.value = reach;
      if (r2 > 0) {
        const r = Math.sqrt(r2), ax = 1 / pr[0] * 1.06, ay = 1 / pr[5] * 1.06; 
        for (let j = Math.floor((z - r) / PATCH); j <= (z + r) / PATCH; j++) for (let i = Math.floor((x - r) / PATCH); i <= (x + r) / PATCH; i++) {
          const px = (i + 0.5) * PATCH, pz = (j + 0.5) * PATCH, dx = px - x, dz = pz - z, d2 = dx * dx + dz * dz; if (d2 > r2 || Math.abs(px) > HALF_X - 1 || Math.abs(pz) > HALF_Z - 1) continue;
          const v = -(e[8] * dx - e[9] * y + e[10] * dz); if (v < -0.3 || Math.abs(e[0] * dx - e[1] * y + e[2] * dz) > ax * Math.max(0, v) + 0.35 || Math.abs(e[4] * dx - e[5] * y + e[6] * dz) > ay * Math.max(0, v) + 0.35) continue;
          const s = d2 + y * y < 16 ? sets[0] : sets[1]; if (s.n >= most) continue; const h = Math.abs(Math.sin(i * 127.1 + j * 311.7) * 43758.5453) % 1; s.places.setXYZW(s.n++, px, pz, h * 6.283, (h * 57) % 1);
        }
      }
      for (const s of sets) { s.g.instanceCount = s.n; s.mesh.visible = s.n > 0; s.places.clearUpdateRanges(); s.places.addUpdateRange(0, s.n * 4); s.places.needsUpdate = s.n > 0; }
    },
    dispose() { material.dispose(); for (const s of sets) s.g.dispose(); },
  };
}

// ---- scuffs ---------------------------------------------------------------------------------------------------
const MAX_STAMPS = 64;
/** A map of the field that remembers cleat marks: red torn turf, green pressed or swept clean. */
function wearMap(renderer, width) {
  const target = new THREE.WebGLRenderTarget(width, width * 2, { format: THREE.RGFormat, type: THREE.UnsignedByteType, depthBuffer: false, generateMipmaps: false, minFilter: THREE.LinearFilter });
  const g = new THREE.InstancedBufferGeometry(), place = new THREE.InstancedBufferAttribute(new Float32Array(MAX_STAMPS * 4), 4), how = new THREE.InstancedBufferAttribute(new Float32Array(MAX_STAMPS * 4), 4);
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('aPlace', place); g.setAttribute('aHow', how); g.instanceCount = 0;
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcColorFactor,
    vertexShader: `attribute vec4 aPlace, aHow; varying vec2 vQ; varying vec4 vHow; void main() { vQ = position.xy; vHow = aHow; float c = cos(aPlace.w), s = sin(aPlace.w); vec2 q = vec2(position.x * (aHow.w > .5 ? .35 : 1.), position.y) * aPlace.z; q = vec2(q.x * c + q.y * s, -q.x * s + q.y * c); gl_Position = vec4((aPlace.xy + q) / vec2(${f(WEAR.x)}, ${f(WEAR.z)}), 0., 1.); }`,
    fragmentShader: `varying vec2 vQ; varying vec4 vHow; float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); } void main() { float r = length(vQ), n = h(floor(vQ * 7. + vHow.z * 91.)); float k = smoothstep(1., .25, r) * mix(.45, 1., n); gl_FragColor = vec4(vHow.xy * k, 0., 1.); }`,
  })); mesh.frustumCulled = false;
  const scene = new THREE.Scene(), eye = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); scene.add(mesh); let n = 0, fresh = true;
  const draw = () => {
    const to = renderer.getRenderTarget(), was = renderer.autoClear, back = renderer.getClearColor(new THREE.Color()), alpha = renderer.getClearAlpha(); renderer.autoClear = fresh; if (fresh) renderer.setClearColor(0x000000, 0);
    g.instanceCount = n; place.needsUpdate = how.needsUpdate = true; renderer.setRenderTarget(target); renderer.render(scene, eye); renderer.setRenderTarget(to); renderer.autoClear = was; renderer.setClearColor(back, alpha); n = 0; fresh = false;
  };
  return {
    texture: target.texture,
    add({ x, z, r = 0.3, kind = 'scuff', strength = 0.5, yaw = Math.random() * 6.283 }) {
      if (Math.abs(x) > WEAR.x || Math.abs(z) > WEAR.z || n >= MAX_STAMPS) return;
      place.setXYZW(n, x, z, r, yaw); how.setXYZW(n++, kind === 'press' ? 0 : strength, strength, Math.random(), kind === 'slide' ? 1 : 0);
    },
    flush() { if (n || fresh) draw(); },
    clear() { fresh = true; n = 0; },
    dispose() { target.dispose(); g.dispose(); mesh.material.dispose(); },
  };
}

/** A paint is a little duller than the cloth it is named after; very dark ones are lifted so they read as paint. */
const paintOf = (hex) => { const c = new THREE.Color(hex), h = {}; c.getHSL(h); c.setHSL(h.h, h.s * 0.9, Math.max(0.10, Math.min(0.72, h.l))); return c.multiplyScalar(0.92); };

export async function createField(renderer, { home, config, light, group }) {
  const size = config.turf, tile = new THREE.DataTexture(turfTile(size), size, size); tile.wrapS = tile.wrapT = THREE.RepeatWrapping; tile.generateMipmaps = true; tile.minFilter = THREE.LinearMipmapLinearFilter; tile.magFilter = THREE.LinearFilter; tile.anisotropy = Math.min(config.aniso, renderer.capabilities.getMaxAnisotropy()); tile.needsUpdate = true;
  const [letters, logo] = await Promise.all([lettering(home, config), midfield(renderer, home, config.logo)]), wear = wearMap(renderer, config.stamp);
  const own = { uTurf: { value: tile }, uLetters: { value: letters }, uLogo: { value: logo }, uWear: { value: wear.texture }, uPrimary: { value: paintOf(home.colors.primary) }, uSecondary: { value: paintOf(home.colors.secondary) }, uAccent: { value: paintOf(home.colors.accent) }, uWet: { value: 0 }, uSnow: { value: 0 }, uAge: { value: 0 }, uPlastic: { value: PLASTIC.has(home.id) ? 1 : 0 } };
  const material = new THREE.ShaderMaterial({ lights: true, fog: true, vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsUtils.merge([THREE.UniformsLib.lights, THREE.UniformsLib.fog])), ...own } });
  Object.assign(material.uniforms, light, own);              // by reference: lights.js writes, the turf reads
  const plane = new THREE.PlaneGeometry(HALF_X * 2, HALF_Z * 2, 4, 6); plane.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(plane, material); mesh.position.y = SOD; mesh.receiveShadow = true; mesh.name = 'field'; mesh.renderOrder = 10; group.add(mesh);
  Object.assign(material.uniforms, { uPixel: { value: 0.001 }, uFar: { value: 1 } }); const blades = config.blades ? createBlades(material.uniforms, config.blades) : null; if (blades) group.add(blades.group);
  return {
    mesh, plastic: PLASTIC.has(home.id), stamp: (o) => wear.add(o), clean: () => wear.clear(),
    setWeather(weather) { own.uWet.value = weather === 'rain' ? 1 : weather === 'snow' ? 0.15 : 0; own.uSnow.value = weather === 'snow' ? 1 : 0; },
    /** How far the game has come, 0 to 1: the middle of the field is used up with it. */
    setAge(share) { own.uAge.value = share; },
    update(camera, height) { wear.flush(); blades?.update(camera, height); },
    dispose() { for (const t of [tile, letters, logo]) t.dispose(); wear.dispose(); blades?.dispose(); plane.dispose(); material.dispose(); },
  };
}
