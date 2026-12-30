// The playing surface: one quad and one shader. Every line, number, letter and mowing band is worked out per pixel
// from the position on the field, so paint stays sharp at any resolution and any distance, and nothing shimmers:
// lines are averaged over the pixel exactly, the blades live in a mipmapped tile.
import * as THREE from 'three';
import { FIELD, YD, IN, FT } from '../core/units.js';
import { smoothstep } from '../core/math.js';
import { WALL } from './stadium-shape.js';
import { logoSVG } from '../football/logos.js';
import { TOUCH } from './shade.js';
import { beside } from '../core/beside.js';

const FONTS = new URL('../../assets/look/fonts/', import.meta.url).href;
const HALF_X = 41, HALF_Z = 68;                              // the quad; the stands cover its corners
const TILE = 1.44;                                           // metres of turf in one tile of blades
export const SOD = 0.018;                                    // the grass stands this high over the ground: shoes sink into it
/** Homes that play on artificial turf: olive fibres of plastic, all of one length, filled with black rubber. */
const PLASTIC = new Set(['SLC', 'STL', 'COL']);
const WEAR = { x: 27, z: 57 };                               // half size of the area that remembers scuffs

// ---- blades of grass, drawn into a repeating tile ------------------------------------------------------------
/**
 * RGBA: brightness of the blades, slope x, slope z, and slow blotches for large-scale variation.
 * A mown field is quiet: thin blades stand close together, light and dark change from blade to blade and hardly at all
 * from hand to hand. What is too strong at the size of a hand reads as moss, so the bunches only carry a hint.
 * Returns the tile and its smaller copies. It is drawn on another processor core (beside), so it may use nothing from outside.
 */
export function turfTile(size, TILE, seed = 7) {
  const TUFTS = 24;                                          // bunches of grass along one side of the tile: three fingers wide each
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
  // The smaller copies, for grass farther away. Simple averages would leave a smooth carpet after three steps, while a photograph of turf
  // keeps its grain at any distance: clumps take over where blades end. So every copy gets part of its contrast back, less and less,
  // until only a tint is left where a pixel holds a square metre and grain would only crawl.
  const GRAIN = [0, 0.30, 0.27, 0.235, 0.20, 0.15, 0.09, 0.05, 0.02, 0, 0, 0];      // how much the brightness differs in each copy, as a share of it
  const copies = [{ data: new Uint8Array(out.buffer), width: size, height: size }];
  for (let level = 1, n = size, from = out; n > 1; level++) {
    const m = n >> 1, to = new Uint8Array(m * m * 4); let mean = 0, wide = 0;
    for (let y = 0; y < m; y++) for (let x = 0; x < m; x++) for (let c = 0, a = (y * 2 * n + x * 2) * 4, b = a + n * 4, o = (y * m + x) * 4; c < 4; c++) to[o + c] = (from[a + c] + from[a + 4 + c] + from[b + c] + from[b + 4 + c] + 2) >> 2;
    for (let i = 0; i < to.length; i += 4) mean += to[i]; mean /= m * m; for (let i = 0; i < to.length; i += 4) wide += (to[i] - mean) ** 2; wide = Math.sqrt(wide / m / m) / mean || 1;
    const shown = Uint8Array.from(to), gain = GRAIN[level] / wide; for (let i = 0; i < shown.length; i += 4) shown[i] = Math.max(0, Math.min(255, mean + (to[i] - mean) * gain));
    copies.push({ data: shown, width: m, height: m }); from = to; n = m;
  }
  return copies;
}

// ---- lettering as distance fields -----------------------------------------------------------------------------
/** Signed distance (inside positive) of a drawn alpha channel, 0.5 on the edge, `spread` pixels to either end. Runs beside, too. */
export function signedDistance(alpha, w, h, spread) {
  const FAR = 1e12, out = new Float64Array(w * h), inn = new Float64Array(w * h), r = new Uint8Array(w * h), n = Math.max(w, h), f = new Float64Array(n), d = new Float64Array(n), v = new Uint16Array(n), z = new Float64Array(n + 1);
  const line = (n) => {
    let k = 0; v[0] = 0; z[0] = -FAR; z[1] = FAR;
    for (let q = 1; q < n; q++) { let s; do { const r = v[k]; s = (f[q] - f[r] + q * q - r * r) / (q - r) / 2; } while (s <= z[k] && --k > -1); k++; v[k] = q; z[k] = s; z[k + 1] = FAR; }
    for (let q = 0, j = 0; q < n; q++) { while (z[j + 1] < q) j++; const r = v[j]; d[q] = f[r] + (q - r) * (q - r); }
  };
  const plane = (g) => {
    for (let x = 0; x < w; x++) { for (let y = 0; y < h; y++) f[y] = g[y * w + x]; line(h); for (let y = 0; y < h; y++) g[y * w + x] = d[y]; }
    for (let y = 0; y < h; y++) { for (let x = 0; x < w; x++) f[x] = g[y * w + x]; line(w); for (let x = 0; x < w; x++) g[y * w + x] = d[x]; }
  };
  for (let i = 0; i < w * h; i++) { const a = alpha[i] / 255; out[i] = a >= 1 ? 0 : a <= 0 ? FAR : Math.max(0, 0.5 - a) ** 2; inn[i] = a >= 1 ? FAR : a <= 0 ? 0 : Math.max(0, a - 0.5) ** 2; }
  plane(out); plane(inn);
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
  const t = new THREE.DataTexture(await beside(signedDistance, alphaOf(g, w, h), w, h, 16 * scale), w, h, THREE.RedFormat); t.minFilter = t.magFilter = THREE.LinearFilter; t.flipY = false; t.unpackAlignment = 1; t.needsUpdate = true;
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
/** What changes slowly over the field is worked out at the corners of the mesh: how far the banks reach, where the grass is walked on, the air, and the shine toward the lamps. */
const GROUND = /* glsl */`
varying vec4 vWorld, vToEye; varying vec3 vAt; varying vec2 vSheen; uniform mat3 uShadeTo; uniform float uAge, fogDensity; uniform vec3 uKeyDir, uFillDir;
void ground(vec2 p, vec3 eye) {
  vec2 a = abs(p); float far = length(eye); vec3 E = eye / far;
  vWorld = vec4(p, 1. - .16 * smoothstep(10., 60., length(p * vec2(1.3, 1.))), smoothstep(9., 1.5, a.x) * smoothstep(${f(FIELD.GOAL_Z)}, 26., a.y) * mix(.10, .86, uAge) + smoothstep(8., 2., a.x) * smoothstep(5., .5, abs(a.y - ${f(FIELD.GOAL_Z - 3)})) * mix(.04, .60, uAge));
  vToEye = vec4(eye, 1. - exp(-fogDensity * fogDensity * far * far)); vAt = uShadeTo * vec3(p, 1.);
  vSheen = vec2(pow(max(0., normalize(uKeyDir + E).y), 18.), pow(max(0., normalize(uFillDir + E).y), 18.)) * (.006 + .016 * pow(1. - E.y, 4.));
}`;
const VERTEX = /* glsl */`
#include <common>
#include <shadowmap_pars_vertex>
${GROUND}
void main() {
  vec3 transformedNormal = normalMatrix * vec3(0., 1., 0.); vec4 worldPosition = modelMatrix * vec4(position, 1.), mvPosition = viewMatrix * worldPosition;
  #define HAS_NORMAL
  ground(worldPosition.xz, cameraPosition - worldPosition.xyz); gl_Position = projectionMatrix * mvPosition;
  #include <shadowmap_vertex>
}`;
// Near the camera grass has height: single blades stand on the turf, wear its paint and its light, hide the soles of the
// shoes and lie flat where somebody stands or lies. aRoot: place in the patch, lean and length; aPatch: middle of the patch, turn, tone.
const BLADE_VERTEX = /* glsl */`
attribute vec4 aRoot; attribute vec4 aPatch; attribute float aTone; varying vec4 vBlade;
uniform float uSlabSize, uPixel, uFar, uSnow, uWet; uniform sampler2D uWear;
#include <common>
#include <shadowmap_pars_vertex>
${GROUND}
${TOUCH}
void main() {
  float c = cos(aPatch.z), s = sin(aPatch.z); vec2 root = aPatch.xy + mat2(c, -s, s, c) * aRoot.xy, lean = mat2(c, -s, s, c) * vec2(cos(aRoot.z), sin(aRoot.z));
  vec3 eye = cameraPosition - vec3(root.x, ${SOD.toFixed(3)}, root.y); float far = length(eye), pixel = far * uPixel; vec3 at = uShadeTo * vec3(root, 1.); at.xy /= at.z;
  float press = at.z > 0. && all(lessThan(abs(at.xy - .5), vec2(.495))) ? touching(at.xy, uSlabSize * .5 / at.z) : 0.; vec4 marks = textureLod(uWear, root / vec2(${(WEAR.x * 2).toFixed(1)}, ${(WEAR.z * 2).toFixed(1)}) + .5, 0.);
  float tall = mix(aRoot.w, .021, .75 * PLASTIC) * smoothstep(uFar, uFar * .55, far) * (1. - .72 * press * press) * (1. - .55 * marks.g) * (1. - .65 * uSnow) * (abs(root.x) < 41. ? 1. : 0.), t = position.y;
  vec2 side = normalize(vec2(eye.z, -eye.x)), bend = lean * (.45 + 1.3 * press + .25 * uWet) * tall * t * t; float wide = max(${(0.0012).toFixed(4)}, pixel * .55) * (1. - .75 * t * t);
  vec4 worldPosition = vec4(root.x + bend.x + side.x * position.x * wide, ${(SOD - 0.004).toFixed(3)} + tall * t * (1. - .25 * t), root.y + bend.y + side.y * position.x * wide, 1.), mvPosition = viewMatrix * worldPosition;
  vec3 transformedNormal = normalMatrix * vec3(0., 1., 0.);
  #define HAS_NORMAL
  ground(root, eye); vBlade = vec4(fract(aTone + aPatch.w), t, pixel, fract(aTone * 7.3 + aPatch.w * 3.1)); gl_Position = projectionMatrix * mvPosition; if (tall < .002) gl_Position = vec4(2., 2., 2., 1.);
  #include <shadowmap_vertex>
}`;
const FRAGMENT = /* glsl */`
#include <common>
#include <packing>
#include <lights_pars_begin>
#include <shadowmap_pars_fragment>
#include <shadowmask_pars_fragment>
varying vec4 vWorld, vToEye; varying vec3 vAt; varying vec2 vSheen;             // place, reach of the lamps, wear | to the eye, air | place in the shadow picture | shine
#ifdef BLADE
varying vec4 vBlade;                                                                // tone, height along the blade, size of a pixel, another number
#endif
uniform sampler2D uTurf, uLetters, uLogo, uWear, uShade;
uniform float uSunMap, uSlabSize, uAcross, uWet, uSnow, uAge; uniform vec3 uKeyDir, uKey, uFillDir, uFill, uAmbient, uPrimary, uSecondary, uAccent, uMirror, uGlow, fogColor; uniform vec4 uEdge;

/** Share of a pixel of width w centred on x that lies inside [a, b]. */
float span(float x, float w, float a, float b) { return clamp((min(x + w * .5, b) - max(x - w * .5, a)) / w, 0., 1.); }
float letter(vec2 uv) { return textureLod(uLetters, uv, 0.).r; }
${TOUCH}

void main() {
#ifdef BLADE
  vec2 p = vWorld.xy, w = vec2(vBlade.z), a = abs(p);
#else
  vec2 p = vWorld.xy, w = max(fwidth(p), vec2(1e-4)), a = abs(p);
#endif
  vec3 V = normalize(vToEye.xyz); float px = max(w.x, w.y), close = clamp(1.18 - px * 59., 0., 1.);           // close: the tile is only read as blades when it is near

  // ---- grass -------------------------------------------------------------------------------------------------
  // The tile once as blades, drawn as they look from behind the play and turned with a camera at the side; and once more three times
  // as large for clumps. The map of the field remembers scuffs (r), pressed grass (g), how it was mown (b) and what is large (a).
  vec4 blades = texture(uTurf, p / ${f(TILE)}); if (uAcross > 0.) blades = mix(blades, texture(uTurf, p.yx / ${f(TILE)} + .5), uAcross);
  vec4 mid = texture(uTurf, mat2(.857, .515, -.515, .857) * p / 4.37 + .37), marks = texture(uWear, p / vec2(${f(WEAR.x * 2)}, ${f(WEAR.z * 2)}) + .5);
#ifdef BLADE
  blades = vec4(.26 + .36 * vBlade.x, .2 + .6 * vBlade.w, .2 + .6 * vBlade.x, .5);
#endif
  bool field = a.x < ${f(FIELD.HALF_W)} && a.y < ${f(FIELD.END_Z)};
  float tone = .16 + blades.r * 1.95, chip = blades.a, mow = field ? (marks.b - .5) * mix(.46, .24, PLASTIC) * clamp(1.6 - w.y * .55, 0., 1.) : -.16;
  vec2 lie = (blades.gb - .5) * 1.1 + (mid.gb - .5) * .3;                       // blades, and the uneven ground under them
  // A sports camera sees turf more yellow than it feels to the eye: hardly any blue, and light that has gone through the blades.
  vec3 col = mix(mix(vec3(.062, .122, .030), vec3(.056, .104, .034), PLASTIC), mix(vec3(.174, .262, .066), vec3(.142, .212, .064), PLASTIC), clamp(.5 + mow + (marks.a - .5) * .34 + (mid.a - .5) * .42 + (mid.r - .43) * .5, 0., 1.));
  col *= tone * mix(vec3(.84, .98, 1.12), vec3(1.14, 1.02, .88), clamp(tone * .5, 0., 1.));                  // cool in the depth, warm at the tips

  // ---- wear: between the hashes and where men have been digging in: nothing at kickoff, plenty at the end ----
  // Worn grass is thin and dry, and only where men have really dug in does the soil show, with torn blades lying across it.
  float used = clamp(vWorld.w * (.35 + 1.3 * marks.a) + marks.r * .5, 0., 1.), n = mid.a * .55 + chip * .45, dry = used * smoothstep(.34, .66, n + used * .16 - (blades.r - .43) * .2);
  float dirt = (1. - PLASTIC) * clamp(smoothstep(.0, .13, n + used * .46 - (blades.r - .43) * .22 - .92) + smoothstep(.10, .50, marks.r + (chip + blades.r * .4 - .62) * .8) * marks.r * 1.3, 0., 1.);
#ifdef FIBRE
  col = mix(col, vec3(.145, .165, .085) * (.4 + 1.3 * blades.r), clamp(used * .8 + marks.g * .3, 0., 1.) * .45);          // fibres pressed flat, shining
  #ifndef BLADE
  col = mix(col, vec3(.020, .021, .021), close * smoothstep(.40, .16, blades.r) * .75);                                  // black crumbs between them
  #endif
#else
  col = mix(col, vec3(.250, .226, .088) * (.25 + 1.6 * blades.r), dry * .55); col = mix(col, vec3(.178, .118, .058) * (.34 + 1.5 * blades.r), dirt * .82);
#endif

  // ---- paint ---------------------------------------------------------------------------------------------------
  // it is sprayed on the blades, so its edge is as ragged as they are; from far away that is a clean edge again
  float white = 0.; vec4 color = vec4(0.); p += (blades.gb - .5) * .070 * close + (mid.gb - .5) * .034; a = abs(p);
  if (field) {
    float yard = p.y / ${f(YD)}, line = abs(fract(yard / 5. + .5) - .5) * ${f(5 * YD)};
    if (a.y < ${f(FIELD.GOAL_Z + 0.2)}) {
      white = max(span(line, w.y, ${f(-FIELD.LINE_W / 2)}, ${f(FIELD.LINE_W / 2)}), span(a.y, w.y, ${f(FIELD.GOAL_Z)}, ${f(FIELD.GOAL_Z + FIELD.GOAL_LINE_W)}));
      // one-yard marks at the hashes and along both sidelines, and the mark for the try
      float tick = span(abs(fract(yard + .5) - .5) * ${f(YD)}, w.y, ${f(-FIELD.LINE_W / 2)}, ${f(FIELD.LINE_W / 2)}) * step(a.y, ${f(FIELD.GOAL_Z - 0.5 * YD)});
      white = max(white, tick * max(span(a.x, w.x, ${f(FIELD.HASH_X)}, ${f(FIELD.HASH_X + 2 * FT)}), span(a.x, w.x, ${f(FIELD.HALF_W - 4 * IN - 2 * FT)}, ${f(FIELD.HALF_W - 4 * IN)})));
      white = max(white, span(a.y, w.y, ${f(FIELD.GOAL_Z - 2 * YD - FIELD.LINE_W / 2)}, ${f(FIELD.GOAL_Z - 2 * YD + FIELD.LINE_W / 2)}) * span(a.x, w.x, -1., ${f(YD / 2)}));
      // numbers: six feet tall, four feet wide, read from the nearer sideline, with an arrow toward the nearer goal
      float side = p.x < 0. ? -1. : 1., ten = floor(a.y / ${f(10 * YD)} + .5), v = ${f(FIELD.NUM_BOTTOM)} - a.x, u = -side * (p.y - sign(p.y) * ten * ${f(10 * YD)}), soft = mix(min(w.x, w.y), px, .6);
      if (ten < 4.5 && v > -.3 && v < ${f(FIELD.NUM_H + 0.3)}) {
        float which = u < 0. ? 5. - ten : 0., c = abs(u) - .92;
        if (abs(c) < .74) {
          vec2 q = vec2((u < 0. ? u + .92 : u - .92) / ${f(FIELD.NUM_W)} * .775 + .5, 1. - (v / ${f(FIELD.NUM_H)} * .85 + .075));
          white = max(white, clamp((letter(vec2((which + clamp(q.x, .02, .98)) * ${f(DIGIT.w / 1024)}, clamp(q.y, 0., 1.) * ${f(DIGIT.h / 512)})) - .5) * .50 / soft + .5, 0., 1.));
        }
        if (ten > .5) { // the arrow
          float along = abs(p.y) - (ten * ${f(10 * YD)} + 1.72), t = ${f(18 * IN / 2)} * (1. - along / ${f(36 * IN)}) - abs(v - 1.28);
          white = max(white, clamp(min(t * .97, along) / soft + .5, 0., 1.) * step(along, ${f(36 * IN)}));
        }
      }
      // midfield mark
      vec2 m = vec2(p.y, -p.x) / 11.6, wm = w.yx / 11.6;
      if (max(abs(m.x), abs(m.y)) < .5) { color = textureGrad(uLogo, vec2(m.x + .5, .5 - m.y), vec2(wm.x, 0.) * .55, vec2(0., wm.y) * .55); white *= 1. - color.a; color.a *= .93; }
    } else if (a.y > ${f(FIELD.GOAL_Z + FIELD.GOAL_LINE_W)}) {
      // end zone: team colour, the city at one end and the nickname at the other
      float far = p.y > 0. ? -1. : 1., soft = mix(min(w.x, w.y), px, .6); vec2 q = vec2(far * p.x / 46.5 + .5, 1. - (a.y - ${f(FIELD.GOAL_Z + 0.25)}) / 8.72);
      float d = (letter(vec2(clamp(q.x, .002, .998), (128. + 192. * clamp(q.y, .01, .99) + (p.y > 0. ? 0. : 192.)) / 512.)) - .5) * 32. * 46.5 / 1024.;
      color = vec4(mix(mix(uPrimary, uAccent, clamp((d + .34) / soft + .5, 0., 1.)), uSecondary, clamp((d + .05) / soft + .5, 0., 1.)), span(a.x, w.x, -1., ${f(FIELD.HALF_W - 0.42)}) * span(a.y, w.y, ${f(FIELD.GOAL_Z + FIELD.GOAL_LINE_W + 0.42)}, ${f(FIELD.END_Z - 0.42)}));
    }
  } else {
    // the restraining line in front of the benches, broken every foot, their carpet, and the track along the wall
    float bench = span(a.y, w.y, -1., ${f(32 * YD)}), wall = pow(pow(a.x / ${f(WALL.A)}, ${f(WALL.N)}) + pow(a.y / ${f(WALL.B)}, ${f(WALL.N)}), ${f(1 / WALL.N)}), track = smoothstep(-px, px, (wall - 1.) * 38. + 2.6);
    white = span(a.x, w.x, 29.2, 29.32) * bench * step(.5, fract(p.y / .61));
    color = vec4(mix(uPrimary * .55, vec3(.055), .55), span(a.x, w.x, 29.32, 33.6) * bench * .94 * (1. - track)); col = mix(col, vec3(.050, .052, .056) * (.8 + .4 * mid.a), track);
  }
  // the white border, six feet wide all round, averaged over the pixel on both of its edges
  vec2 in0 = clamp((a - vec2(${f(FIELD.HALF_W)}, ${f(FIELD.END_Z)})) / w + .5, 0., 1.), out0 = clamp((vec2(${f(FIELD.HALF_W + FIELD.BORDER)}, ${f(FIELD.END_Z + FIELD.BORDER)}) - a) / w + .5, 0., 1.); float border = max(in0.x, in0.y) * out0.x * out0.y;
  white = max(white, border);
  // paint sits on the blades: the gaps between them stay green, the coat is thicker here and thinner there, and cleats wear it off
  float coat = .54 + .52 * mid.a + .40 * (chip - .5) + .20 * (marks.a - .5), gaps = mix(coat, smoothstep(.20, .52, blades.r + (coat - .80) * .55), close * .85), keep = (1. - dirt * .8) * (1. - dry * .45) * mix(.24, .97, clamp(gaps, 0., 1.)), ground = tone * .5 + .5;
  col = mix(col, color.rgb / max(color.a, 1e-3) * ground * (1. + mow * .55), color.a * keep); col = mix(col, vec3(.67, .70, .64) * ground, white * keep);

  // ---- weather ---------------------------------------------------------------------------------------------------
  float pool = 0.;
  if (uWet > .5) { pool = smoothstep(.46, .86, marks.a * .62 + mid.a * .34 + chip * .10 + dirt * .10) * (1. - white * .5); col *= mix(vec3(.62, .70, .58), vec3(.44, .47, .44), pool) + white * .18; }      // wet blades are darker, and in the hollows water stands
  if (uSnow > 0.) {
    // the crew blows the lines and the numbers free; what they push aside lies in a ridge along the edge
    float heap = marks.a, ragged = (mid.a - .5) * .34 + (mid.r - .43) * .30 + (blades.r - .43) * .10 * close, line = abs(fract(p.y / ${f(5 * YD)} + .5) - .5) * ${f(5 * YD)} + ragged;
    vec2 q = abs(a - vec2(${f(FIELD.NUM_BOTTOM - FIELD.NUM_H / 2)}, clamp(floor(a.y / ${f(10 * YD)} + .5), 0., 4.) * ${f(10 * YD)})) - vec2(1.10, 2.05); float box = max(q.x, q.y) + ragged, rim = min(abs(a.x - ${f(FIELD.HALF_W)}), abs(a.y - ${f(FIELD.GOAL_Z)})) + ragged;
    float gap = field ? min(min(line - .46, box), rim - .50) : (border > .01 ? -.3 : 1.);
    float swept = smoothstep(.30, -.24, gap + (heap - .5) * .5), ridge = smoothstep(-.02, .10, gap) * smoothstep(.42, .14, gap);
    // it fills the grass from below: the tips stay out until it lies deep, and least is left where men have run
    float deep = .86 + .22 * smoothstep(5., 22., a.x) + (heap - .5) * .55 + (mid.a - .5) * .60 + ridge * .5 - vWorld.w * .50 - marks.r * .75 - marks.g * .35 - swept * (1.02 + .5 * heap) + (chip - .5) * .5 + (field ? 0. : .2);
    float tips = .10 + blades.r * .80 + (mid.r - .43) * .75, soft = mix(.46, .30, close), snow = smoothstep(-soft, soft, deep - tips) * uSnow;
    col = mix(col, vec3(.545, .570, .605) * (.74 + .30 * mid.r + .30 * blades.r + .10 * ridge + .22 * (chip - .5) + .16 * (heap - .5)), snow * .97); lie *= 1. - snow * .35;
  }

  // ---- light ------------------------------------------------------------------------------------------------------
  vec3 shade = vec3(1.); float open = 1.;                                             // open: no shoe, knee or ball resting here
  if (vAt.z > 0.) { vec2 at = vAt.xy / vAt.z; if (max(abs(at.x - .5), abs(at.y - .5)) < .495) { shade = texture(uShade, at).rgb; open = 1. - touching(at, uSlabSize * .5 / vAt.z); } }
  float key = shade.b, lit = 1.; if (uSunMap > .5) key = getShadowMask(); if (uEdge.w > 0.) { lit = smoothstep(-uEdge.w, uEdge.w, dot(uEdge.xy, p) - uEdge.z + (mid.a - .5) * .3); key = min(key, lit); }
  // Blades stand upright: a low light finds their sides, so turf stays bright where a floor would go dark. And they let light
  // through: against the sun the whole field glows.
  float flank = length(uKeyDir.xz), against = uSunMap * max(0., -dot(V.xz, uKeyDir.xz)) / max(flank, 1e-3) * (1. - V.y);
  float kd = max(0., .74 * (uKeyDir.y + dot(lie, uKeyDir.xz))) + .34 * flank * (1. + .8 * against), fd = max(0., .74 * (uFillDir.y + dot(lie, uFillDir.xz))) + .34 * length(uFillDir.xz);
  col *= ((uKey * kd * key + uFill * fd * shade.r) * vWorld.z + uAmbient * shade.g) * open * RECIPROCAL_PI * mix(vec3(1.), vec3(1.02, 1.10, .80), against * lit * (1. - white));
  col += (uKey * vSheen.x * key + uFill * vSheen.y * shade.r) * (1. + 1.6 * PLASTIC) * (1. - white * .6) * (.2 + .8 * tone * tone);        // grass is a forest of tiny waxy mirrors
  if (uWet > .5) {
    // a wet field shines toward the lamps. They stand in banks all round, so there is always one straight ahead: the
    // blades draw each bank out into a long soft streak, standing water shows it hard. Far away the field mirrors the stands.
    vec2 way = V.xz / max(length(V.xz), 1e-3), tilt = ((blades.gb - .5) * mix(.30, 1.3, close * close) + (mid.gb - .5) * .30) * mix(1., .14, pool);
    vec3 M = normalize(vec3(tilt.x, 1., tilt.y)), H = normalize(vec3(-way.x * .777, .629, -way.y * .777) + V);
    float bank = abs(fract((atan(-way.x, -way.y) + tilt.x * .35) * 3.1831 + .25) - .5) * 2., hard = mix(mix(52., 170., pool), 26., smoothstep(.006, .09, px));
    float g = pow(max(0., dot(M, H)), hard) * (hard + 8.) * .0398 * (.024 + .976 * pow(1. - max(0., dot(V, H)), 5.)) * (.03 + 1.25 * smoothstep(.66, .06, bank));
#ifdef BLADE
    g *= .40;                                                                       // an upright blade shows the lamps only along its edge
#endif
    col = mix(col, uMirror, min(.24, .8 * pow(1. - max(0., dot(M, V)), 5.)) * (.45 + .55 * pool)) + uGlow * g / (1. + .55 * g) * mix(shade.r, 1., .3) * (.35 + .65 * tone) * mix(.34, 2., pool);
  }
#ifdef BLADE
  col *= mix(.55, 1.22, vBlade.y);                                                 // dark at the root, light comes through the tip
#endif
  gl_FragColor = vec4(mix(col, fogColor, vToEye.w), 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// ---- blades -----------------------------------------------------------------------------------------------------
const PATCH = 0.25;                                          // metres; one patch of blades, turned and toned differently wherever it stands
/** Two draws of instanced patches around the camera: close by many bent blades, further out fewer and simple ones. */
function createBlades(uniforms, defines, { reach, near, far }) {
  let k = 11; const rnd = () => { k = (k * 48271) % 2147483647; return k / 2147483647; }, group = new THREE.Group(), most = 1400;
  const material = new THREE.ShaderMaterial({ lights: true, fog: true, side: THREE.DoubleSide, defines: { ...defines, BLADE: 1 }, vertexShader: BLADE_VERTEX, fragmentShader: FRAGMENT, uniforms });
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
/** How each home cuts its grass: light and dark where the blades lie one way or the other. x across, y along the field, in bands of five yards. */
const CUTS = {
  bands: 'square(c.y)', checks: 'square(c.x + .5) * square(c.y) * 2. - square(c.x + .5) - square(c.y) + 1.', lanes: 'square(c.x * 1.2)', slant: 'square((c.x + c.y) * .75)',
  diamonds: 'square((c.x + c.y) * .6) * square((c.x - c.y) * .6) * 2. - square((c.x + c.y) * .6) - square((c.x - c.y) * .6) + 1.', arrows: 'square(c.y + abs(c.x) * .5)',
};
const CUT = { POR: 'bands', ORL: 'checks', SAT: 'lanes', MEM: 'diamonds', SAC: 'arrows' };
/** A map of the field. Red: turf torn by cleats, green: pressed flat or swept clean; blue: the way it was mown, alpha: what is large and slow in it. */
function wearMap(renderer, width, tile, cut) {
  const target = new THREE.WebGLRenderTarget(width, width * 2, { depthBuffer: false, generateMipmaps: false, minFilter: THREE.LinearFilter });
  const g = new THREE.InstancedBufferGeometry(), place = new THREE.InstancedBufferAttribute(new Float32Array(MAX_STAMPS * 4), 4), how = new THREE.InstancedBufferAttribute(new Float32Array(MAX_STAMPS * 4), 4);
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('aPlace', place); g.setAttribute('aHow', how); g.instanceCount = 0;
  const plain = { depthTest: false, depthWrite: false, toneMapped: false };
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    ...plain, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcColorFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    vertexShader: `attribute vec4 aPlace, aHow; varying vec2 vQ; varying vec4 vHow; void main() { vQ = position.xy; vHow = aHow; float c = cos(aPlace.w), s = sin(aPlace.w); vec2 q = vec2(position.x * (aHow.w > .5 ? .35 : 1.), position.y) * aPlace.z; q = vec2(q.x * c + q.y * s, -q.x * s + q.y * c); gl_Position = vec4((aPlace.xy + q) / vec2(${f(WEAR.x)}, ${f(WEAR.z)}), 0., 1.); }`,
    fragmentShader: `varying vec2 vQ; varying vec4 vHow; float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); } void main() { float r = length(vQ), n = h(floor(vQ * 7. + vHow.z * 91.)); float k = smoothstep(1., .25, r) * mix(.45, 1., n); gl_FragColor = vec4(vHow.xy * k, 0., 1.); }`,
  })); mesh.frustumCulled = false;
  const fresh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    ...plain, blending: THREE.NoBlending, uniforms: { uTurf: { value: tile } }, vertexShader: 'varying vec2 vP; void main() { vP = position.xy; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: `varying vec2 vP; uniform sampler2D uTurf; float square(float x) { return clamp((abs(fract(x * .5 + .25) - .5) * 2. - .5) * 14. + .5, 0., 1.); }
      void main() { vec2 p = vP * vec2(${f(WEAR.x)}, ${f(WEAR.z)}), c = (p + (texture2D(uTurf, p / 3.1).a - .5) * .35) / vec2(${f(FIELD.HALF_W / 5)}, ${f(5 * YD)}); gl_FragColor = vec4(0., 0., ${CUTS[cut]}, texture2D(uTurf, p / 23.).a * .55 + texture2D(uTurf, p.yx / 71. + .2).a * .45); }`,
  })); fresh.frustumCulled = false; fresh.renderOrder = -1;
  const scene = new THREE.Scene(), eye = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); scene.add(fresh, mesh); let n = 0; fresh.visible = true;
  const draw = () => {
    const to = renderer.getRenderTarget(), was = renderer.autoClear, { render } = renderer.info, seen = render.frame; renderer.autoClear = false;
    g.instanceCount = n; mesh.visible = n > 0; place.needsUpdate = how.needsUpdate = true; renderer.setRenderTarget(target); renderer.render(scene, eye); renderer.setRenderTarget(to); renderer.autoClear = was;
    if (render.frame !== seen) { n = 0; fresh.visible = false; }                            // a test that skips pictures mutes the renderer: then the map is still to be drawn
  };
  return {
    texture: target.texture,
    add({ x, z, r = 0.3, kind = 'scuff', strength = 0.5, yaw = Math.random() * 6.283 }) {
      if (Math.abs(x) > WEAR.x || Math.abs(z) > WEAR.z || n >= MAX_STAMPS) return;
      place.setXYZW(n, x, z, r, yaw); how.setXYZW(n++, kind === 'press' ? 0 : strength, strength, Math.random(), kind === 'slide' ? 1 : 0);
    },
    flush() { if (n || fresh.visible) draw(); },
    clear() { fresh.visible = true; n = 0; },
    dispose() { target.dispose(); for (const m of [mesh, fresh]) { m.geometry.dispose(); m.material.dispose(); } },
  };
}

/** A paint is a little duller than the cloth it is named after; very dark ones are lifted so they read as paint. */
const paintOf = (hex) => { const c = new THREE.Color(hex), h = {}; c.getHSL(h); c.setHSL(h.h, h.s * 0.9, Math.max(0.10, Math.min(0.72, h.l))); return c.multiplyScalar(0.92); };

export async function createField(renderer, { home, config, light, group }) {
  const size = config.turf, tile = new THREE.DataTexture(null, size, size); tile.wrapS = tile.wrapT = THREE.RepeatWrapping; tile.generateMipmaps = false; tile.minFilter = THREE.LinearMipmapLinearFilter; tile.magFilter = THREE.LinearFilter; tile.anisotropy = Math.min(config.aniso, renderer.capabilities.getMaxAnisotropy());
  const [copies, letters, logo] = await Promise.all([beside(turfTile, size, TILE), lettering(home, config), midfield(renderer, home, config.logo)]), plastic = PLASTIC.has(home.id), wear = wearMap(renderer, config.stamp, tile, CUT[home.id] || 'bands'), defines = plastic ? { PLASTIC: '1.', FIBRE: 1 } : { PLASTIC: '0.' };
  tile.image = copies[0]; tile.mipmaps = copies; tile.needsUpdate = true;
  const own = { uTurf: { value: tile }, uLetters: { value: letters }, uLogo: { value: logo }, uWear: { value: wear.texture }, uPrimary: { value: paintOf(home.colors.primary) }, uSecondary: { value: paintOf(home.colors.secondary) }, uAccent: { value: paintOf(home.colors.accent) }, uWet: { value: 0 }, uSnow: { value: 0 }, uAge: { value: 0 }, uAcross: { value: 0 } };
  const material = new THREE.ShaderMaterial({ lights: true, fog: true, defines, vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsUtils.merge([THREE.UniformsLib.lights, THREE.UniformsLib.fog])), ...own } });
  Object.assign(material.uniforms, light, own);              // by reference: lights.js writes, the turf reads
  const plane = new THREE.PlaneGeometry(HALF_X * 2, HALF_Z * 2, 40, 66); plane.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(plane, material); mesh.position.y = SOD; mesh.receiveShadow = true; mesh.name = 'field'; mesh.renderOrder = 10; group.add(mesh);
  Object.assign(material.uniforms, { uPixel: { value: 0.001 }, uFar: { value: 1 } }); const blades = config.blades ? createBlades(material.uniforms, defines, config.blades) : null; if (blades) group.add(blades.group);
  return {
    mesh, plastic, stamp: (o) => wear.add(o), clean: () => wear.clear(),
    setWeather(weather) { own.uWet.value = weather === 'rain' ? 1 : weather === 'snow' ? 0.15 : 0; own.uSnow.value = weather === 'snow' ? 1 : 0; },
    /** How far the game has come, 0 to 1: the middle of the field is used up with it. */
    setAge(share) { own.uAge.value = share; },
    update(camera, height) {
      const e = camera.matrixWorld.elements, x = Math.abs(e[8]), z = Math.abs(e[10]); own.uAcross.value = smoothstep(0.4, 0.6, x / (x + z + 1e-6)); wear.flush(); blades?.update(camera, height);
    },
    dispose() { for (const t of [tile, letters, logo]) t.dispose(); wear.dispose(); blades?.dispose(); plane.dispose(); material.dispose(); },
  };
}
