// The light model and helpers shared by everything in the building: bowl, crowd, roof, glass, surroundings.
//
// The stands are lit by their own cheap model instead of three's lights. Every vertex carries four baked numbers
// (how much sky, field bounce, floodlight spill and house light reaches it), the sun is added per pixel, and the
// shadow the roof throws on the stands is worked out from the plan of the building, so it is sharp at any
// resolution and costs no shadow map.
import * as THREE from 'three';
import { BAYS, FASCIA, NORTH, ROOF, wallDistance } from './stadium-shape.js';

const HALF_X = 116, HALF_Z = 142, NXQ = 72, NZQ = 88;       // a quarter of the plan map; the rest is mirrored

/** Map of the plan: r = metres from the field wall, g = metres into the covered part of the ring (negative = open end). */
function planTexture() {
  const w = NXQ * 2, h = NZQ * 2, data = new Uint16Array(w * h * 2), half = THREE.DataUtils.toHalfFloat, o = {};
  for (let j = 0; j < NZQ; j++) for (let i = 0; i < NXQ; i++) {
    const x = ((i + 0.5) / NXQ) * HALF_X, z = ((j + 0.5) / NZQ) * HALF_Z;
    wallDistance(x, z, o);
    const width = 10.6 + Math.max(-14, o.d - 22) * 0.13, mid = (NORTH.from + NORTH.to) / 2, open = (NORTH.to - NORTH.from) / 2;
    for (const sz of [1, -1]) {
      const b = sz > 0 ? o.b : BAYS - o.b;                 // the +x quarter: b runs 0..12 toward +z
      let off = Math.abs(b - mid); off = Math.min(off, BAYS - off);
      const g = (off - open) * width;
      for (const sx of [1, -1]) {
        const k = ((sz > 0 ? NZQ + j : NZQ - 1 - j) * w + (sx > 0 ? NXQ + i : NXQ - 1 - i)) * 2;
        data[k] = half(o.d); data[k + 1] = half(g);
      }
    }
  }
  const t = new THREE.DataTexture(data, w, h, THREE.RGFormat, THREE.HalfFloatType);
  t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}

/** One set of uniform objects shared by reference between all stadium materials. */
export function sharedUniforms() {
  const v = () => ({ value: new THREE.Vector3() });
  return {
    uTime: { value: 0 }, uPlan: { value: planTexture() },
    uSunDir: { value: new THREE.Vector3(0.3, 0.8, 0.2) }, uSun: v(), uSky: v(), uBounce: v(), uSpill: v(), uHouse: v(), uHaze: { value: new THREE.Vector4() },
    uRoof: { value: 1 },                                     // 0 where the bowl has no canopy
    uDark: { value: 0 },                                     // 0 full daylight .. 1 night: lamps, screens and windows follow it
    uLamps: { value: 1 },                                    // how bright the floodlights burn at this moment
  };
}

const f = (n) => n.toFixed(3);

export const PLAN_GLSL = /* glsl */`
uniform sampler2D uPlan; uniform float uRoof;
vec2 planAt(vec2 xz) { return textureLod(uPlan, xz / vec2(${f(HALF_X * 2)}, ${f(HALF_Z * 2)}) + .5, 0.).rg; }
/** 1 where the sun reaches point p, 0 in the shadow of the roof, the decks or the building itself. */
float sunReach(vec3 p, vec3 L) {
  if (L.y < .03) return 0.;
  vec2 k = L.xz / L.y;
  vec2 q = planAt(p.xz + k * (${f(ROOF.y0)} - p.y));
  float v = max(smoothstep(.4, -.4, q.x - ${f(ROOF.d0)}), smoothstep(.4, -.4, q.y)); v = max(v, 1. - uRoof);
  if (p.y < ${f(FASCIA.upper.y0 - 0.02)}) { q = planAt(p.xz + k * (${f(FASCIA.upper.y0)} - p.y)); v *= max(smoothstep(.25, -.25, q.x - ${f(FASCIA.upper.d)}), smoothstep(.4, -.4, q.y)); }
  if (p.y < ${f(FASCIA.club.y0 - 0.02)}) { q = planAt(p.xz + k * (${f(FASCIA.club.y0)} - p.y)); v *= max(smoothstep(.2, -.2, q.x - ${f(FASCIA.club.d)}), smoothstep(.4, -.4, q.y)); }
  return v;
}
`;

export const LIGHT_GLSL = /* glsl */`
uniform vec3 uSunDir, uSun, uSky, uBounce, uSpill, uHouse;
uniform float uDark, uTime;
/** The lamps are aimed at the field. After dark the first rows still get their share, and the higher a row lies the deeper it sinks into the night: the men stand out against that. */
float nightfall(float y) { return 1. - .56 * uDark * smoothstep(2.5, 13., y); }
/** Light arriving from everything but the sun at height y, from the four baked numbers. */
vec3 bakedLight(vec4 k, float y) { return uSky * k.x + (uBounce * k.y + uSpill * k.z) * nightfall(y) + uHouse * k.w; }
`;

export const NOISE_GLSL = /* glsl */`
float hash1(float n) { return fract(sin(n * 91.3458) * 47453.5453); }
float hash2(vec2 p) { p = fract(p * vec2(.1031, .1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.13); }
float vnoise(vec2 p) {
  vec2 i = floor(p), g = fract(p); g = g * g * (3. - 2. * g);
  return mix(mix(hash2(i), hash2(i + vec2(1, 0)), g.x), mix(hash2(i + vec2(0, 1)), hash2(i + vec2(1, 1)), g.x), g.y);
}
/** Anti-aliased repeating stripe: 1 inside [a, b] of every unit cell, faded to its average once it gets too fine. */
float stripe(float x, float a, float b, float w) {
  float g = fract(x), s = smoothstep(a - w, a + w, g) - smoothstep(b - w, b + w, g);
  return mix(s, b - a, clamp(w * 2.2 - .35, 0., 1.));
}
`;

/** ShaderMaterial wired to the shared uniforms, fog, tone mapping and output colour space. */
export function stadiumMaterial(shared, { vertex, fragment, uniforms = {}, defines = {}, ...rest }) {
  const m = new THREE.ShaderMaterial({
    fog: true, defines,
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...uniforms },
    vertexShader: `precision highp sampler2D;\n#include <common>\n#include <fog_pars_vertex>\n${vertex}`,
    fragmentShader: `precision highp sampler2D;\n#include <common>\n#include <fog_pars_fragment>\nuniform vec4 uHaze;\n${fragment}`,
    ...rest,
  });
  Object.assign(m.uniforms, shared);                         // by reference: one write reaches every material
  return m;
}
export const FRAGMENT_END = /* glsl */`
gl_FragColor.rgb = mix(uHaze.rgb, gl_FragColor.rgb, exp(-uHaze.w * vFogDepth));
#include <tonemapping_fragment>
#include <colorspace_fragment>
#include <fog_fragment>
`;
