// The sky. It is a photograph (assets/look/sky, encoded by
// tools/look/make-skies.py), turned so that the sun in the picture stands where the light comes from.
import * as THREE from 'three';
import { sunOf } from './lights.js';
import { fetchJson } from '../core/bytes.js';
import { loadTexture } from './pictures.js';

const ROOT = new URL('../../assets/look/sky/', import.meta.url).href;
// picture, strength (the pictures are scaled so an overcast white card reads 1), tint, glow along the horizon, light around a low sun
const HOURS = {
  day: { picture: 'day', gain: [0.62, 0.66, 0.74], glow: [0, 0, 0], fog: '#a9bccf', density: 0.00045, city: 0.0, light: [0.62, 0.68, 0.76] },
  dusk: { picture: 'dusk', gain: [0.112, 0.118, 0.178], warm: [1.35, 0.74, 0.36], glow: [0.46, 0.155, 0.030], sun: [1.7, 0.72, 0.21], fog: '#6b5a5c', density: 0.0007, city: 0.75, light: [0.085, 0.075, 0.100], haze: [0.34, 0.185, 0.125] },
  night: { picture: 'night', gain: [0.018, 0.026, 0.050], glow: [0.046, 0.044, 0.070], fog: '#1a212b', density: 0.0019, city: 1, light: [0.016, 0.019, 0.028] },
};

const FRAGMENT = /* glsl */`
varying vec3 vDir; uniform sampler2D uA; uniform vec3 uGain, uWarm, uGlow, uSunWay, uSunGlow; uniform float uTurn, uReady, uDim, uStars;
float hash(vec3 p) { p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
void main() {
  vec3 d = normalize(vDir); float el = degrees(asin(clamp(d.y, -1., 1.)));
  vec2 uv = vec2(fract(atan(d.z, d.x) / 6.2831853 + uTurn), clamp((el + 6.) / 96., .002, .998));
  // the picture is packed small: where nothing but its blocks is to be seen, the smooth copy stands in, clouds keep their edges
  vec3 raw = textureLod(uA, uv, 0.).rgb, calm = textureLod(uA, uv, 3.).rgb, off = abs(raw - calm); raw = mix(calm, raw, smoothstep(.012, .050, max(off.r, max(off.g, off.b))));
  vec3 e = pow(raw, vec3(2.2)), c = e / max(1. - e, vec3(.02));
  c = mix(vec3(.8, .9, 1.1), c, uReady) * uGain;
  c *= mix(vec3(1.), uWarm, exp(-max(el, 0.) * .045));                                    // the lower the light comes in, the redder
  float near = max(0., dot(d, uSunWay)); c += uGlow * exp(-max(el, 0.) * .085) * (.35 + .65 * near * near) + uSunGlow * (pow(near, 26.) * .30 + pow(near, 420.));
  if (uStars > 0. && el > 8.) { vec3 q = floor(d * 240.); float s = hash(q); c += uStars * step(.9988, s) * fract(s * 7919.) * smoothstep(8., 40., el) * (1. - smoothstep(.2, .7, e.g)); }
  gl_FragColor = vec4(c * uDim, 1.);
}`;

export async function createSky(scene, { config, group }) {
  const info = await fetchJson(ROOT + 'skies.json'), cache = new Map();
  const uniforms = { uA: { value: null }, uGain: { value: new THREE.Vector3() }, uWarm: { value: new THREE.Vector3(1, 1, 1) }, uGlow: { value: new THREE.Vector3() }, uSunWay: { value: new THREE.Vector3(0, 0, 1) }, uSunGlow: { value: new THREE.Vector3() }, uTurn: { value: 0 }, uReady: { value: 0 }, uDim: { value: 1 }, uStars: { value: 0 } };
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms, toneMapped: false, fragmentShader: FRAGMENT,
    // turns with the camera but never moves, and sits exactly on the far plane
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; vec4 p = projectionMatrix * vec4(mat3(modelViewMatrix) * position, 1.); gl_Position = p.xyww; }',
  }));
  dome.frustumCulled = false; dome.renderOrder = 50; dome.name = 'sky';                    // after everything solid: only the visible part is shaded
  group.add(dome);
  scene.fog = new THREE.FogExp2('#000', 0.001);
  async function picture(name) {
    if (!cache.has(name)) {
      const t = await loadTexture(`${ROOT}${name}-${config.sky}.webp`); t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.wrapS = THREE.RepeatWrapping;
      cache.set(name, t);
    }
    return cache.get(name);
  }
  let asked = 0;
  return {
    dome,
    async set(time, weather) {
      const h = HOURS[time] || HOURS.night, grey = weather !== 'clear', name = grey ? 'overcast' : h.picture, s = info.skies[name], day = time === 'day';
      const mine = ++asked, t = await picture(name); if (mine !== asked) return;             // somebody has changed the weather again meanwhile
      uniforms.uA.value = t; uniforms.uReady.value = 1; for (const [k, old] of cache) if (k !== name) { old.dispose(); cache.delete(k); }     // one sky in memory at a time
      const sun = sunOf(time) || { x: 0.2, z: 0.6 }; uniforms.uTurn.value = s.sunU - Math.atan2(sun.z, sun.x) / (Math.PI * 2);
      const dim = grey ? (day ? 0.72 : time === 'dusk' ? 0.55 : 1.3) : 1;
      uniforms.uGain.value.fromArray(h.gain).multiplyScalar(dim); uniforms.uWarm.value.fromArray(!grey && h.warm || [1, 1, 1]); uniforms.uGlow.value.fromArray(h.glow).multiplyScalar(!grey ? 1 : time === 'dusk' ? 0.25 : 1.5); uniforms.uSunWay.value.copy(sunOf(time) || dome.up); uniforms.uSunGlow.value.fromArray(!grey && h.sun || [0, 0, 0]); uniforms.uStars.value = time === 'night' && !grey ? 0.5 : 0;
      scene.fog.color.set(h.fog); scene.fog.density = h.density * (weather === 'rain' ? 3 : weather === 'snow' ? 4.2 : weather === 'cloudy' ? 1.3 : 1);
      if (grey) scene.fog.color.lerp(new THREE.Color(day ? '#8d97a3' : time === 'dusk' ? '#4a4b58' : '#1a212c'), 0.7);
    },
    dispose() { for (const t of cache.values()) t.dispose(); dome.geometry.dispose(); dome.material.dispose(); scene.fog = null; },
  };
}
