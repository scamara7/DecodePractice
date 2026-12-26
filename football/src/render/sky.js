// The sky and the city behind the open end. The sky is a photograph (assets/look/sky, encoded by
// tools/look/make-skies.py), turned so that the sun in the picture stands where the light comes from.
import * as THREE from 'three';
import { sunOf } from './lights.js';

const ROOT = new URL('../../assets/look/sky/', import.meta.url).href;
// picture, strength (the pictures are scaled so an overcast white card reads 1), tint, glow along the horizon, light around a low sun
const HOURS = {
  day: { picture: 'day', gain: [0.62, 0.66, 0.74], glow: [0, 0, 0], fog: '#a9bccf', density: 0.00045, city: 0.0, light: [0.62, 0.68, 0.76] },
  dusk: { picture: 'dusk', gain: [0.200, 0.215, 0.290], glow: [0.44, 0.17, 0.045], sun: [1.7, 0.72, 0.21], fog: '#6b5a5c', density: 0.0007, city: 0.75, light: [0.085, 0.075, 0.100], haze: [0.34, 0.185, 0.125] },
  night: { picture: 'night', gain: [0.013, 0.019, 0.034], glow: [0.040, 0.034, 0.036], fog: '#1a212b', density: 0.0019, city: 1, light: [0.016, 0.019, 0.028] },
};

const FRAGMENT = /* glsl */`
varying vec3 vDir; uniform sampler2D uA; uniform vec3 uGain, uGlow, uSunWay, uSunGlow; uniform float uTurn, uReady, uDim, uStars;
float hash(vec3 p) { p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
void main() {
  vec3 d = normalize(vDir); float el = degrees(asin(clamp(d.y, -1., 1.)));
  vec2 uv = vec2(fract(atan(d.z, d.x) / 6.2831853 + uTurn), clamp((el + 6.) / 96., .002, .998));
  vec3 e = pow(textureLod(uA, uv, 0.).rgb, vec3(2.2)), c = e / max(1. - e, vec3(.02));
  c = mix(vec3(.8, .9, 1.1), c, uReady) * uGain;
  float near = max(0., dot(d, uSunWay)); c += uGlow * exp(-max(el, 0.) * .085) * (.35 + .65 * near * near) + uSunGlow * (pow(near, 26.) * .30 + pow(near, 420.));
  if (uStars > 0. && el > 8.) { vec3 q = floor(d * 240.); float s = hash(q); c += uStars * step(.9988, s) * fract(s * 7919.) * smoothstep(8., 40., el) * (1. - smoothstep(.2, .7, e.g)); }
  gl_FragColor = vec4(c * uDim, 1.);
}`;

const CITY_VERTEX = /* glsl */`
attribute float aSeed; varying vec3 vN, vP; varying float vSeed; varying float vDist;
void main() { vN = normal; vP = position; vSeed = aSeed; vec4 v = modelViewMatrix * vec4(position, 1.); vDist = -v.z; gl_Position = projectionMatrix * v; }`;
const CITY_FRAGMENT = /* glsl */`
varying vec3 vN, vP; varying float vSeed, vDist; uniform vec3 uLight, uHaze; uniform float uCity;
float hash(vec2 p) { p = fract(p * vec2(.1031, .1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.13); }
void main() {
  float across = abs(vN.x) > .5 ? vP.z : vP.x; float grid = 1.7 + 1.5 * fract(vSeed * 7.7); vec2 c = vec2(across / grid, vP.y / 3.6), w = fwidth(c), id = floor(c), g = abs(fract(c) - .5);
  vec3 col = uLight * (.35 + .5 * abs(vN.z) + .3 * vN.y) * mix(vec3(.75, .8, .9), vec3(1., .9, .8), fract(vSeed * 5.3));
  float busy = .66 + .26 * fract(vSeed * 3.1) - .22 * step(.86, hash(vec2(id.y, vSeed * 40.))), lit = step(busy, hash(id + floor(vSeed * 91.))), pane = smoothstep(.42, .36, g.x) * smoothstep(.36, .30, g.y);
  float far = clamp(max(w.x, w.y) * 1.4 - .4, 0., 1.);
  col *= mix(.45, 1., uCity) + (1. - uCity) * .26 * (1. - mix(pane, .55, far));
  float light = mix(lit * pane * (.15 + .85 * hash(id * 1.7) * hash(id * 2.9)), .05, far) * step(abs(vN.y), .5);
  vec3 tint = mix(vec3(1., .74, .42), vec3(.80, .90, 1.), step(.72, hash(id * 3.1 + vSeed)));
  col += tint * light * uCity * .8;
  col = mix(col, uHaze, (1. - exp(-vDist * .0018)) * mix(1., .55, smoothstep(10., 130., vP.y)));
  gl_FragColor = vec4(col, 1.);
}`;

/** A skyline of plain towers around the open end; thin toward the sides, where the stands hide it anyway. */
function cityGeometry() {
  const pos = [], nor = [], seed = [], idx = []; let k = 1;
  const rnd = () => { k = (k * 48271) % 2147483647; return k / 2147483647; };
  for (let i = 0; i < 96; i++) {
    const a = (rnd() + rnd() - 1) * 1.15, r = 330 + rnd() * 400, x = Math.sin(a) * r, z = Math.cos(a) * r, centre = Math.exp(-Math.pow((a - 0.16) / 0.34, 2));
    const h = 16 + rnd() * 26 + centre * (40 + rnd() * 120), w = 11 + rnd() * 17, l = 11 + rnd() * 17, s = rnd(), tiers = centre > 0.5 && rnd() > 0.4 ? 2 : 1;
    for (let t = 0; t < tiers; t++) {
      const hw = w * (t ? 0.62 : 1), hl = l * (t ? 0.62 : 1), y0 = t ? h : 0, y1 = t ? h * 1.22 : h;
      for (const [nx, ny, nz, ux, uz] of [[0, 0, -1, -1, 0], [1, 0, 0, 0, 1], [-1, 0, 0, 0, -1], [0, 1, 0, 1, 0]]) {
        const b = pos.length / 3;
        if (ny) pos.push(x - hw, y1, z - hl, x - hw, y1, z + hl, x + hw, y1, z + hl, x + hw, y1, z - hl);
        else for (const [u, y] of [[1, y0], [-1, y0], [-1, y1], [1, y1]]) pos.push(x + nx * hw + ux * u * -hw, y, z + nz * hl + uz * u * -hl);
        for (let j = 0; j < 4; j++) { nor.push(nx, ny, nz); seed.push(s); }
        idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
      }
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('aSeed', new THREE.Float32BufferAttribute(seed, 1)); g.setIndex(idx);
  return g;
}

export async function createSky(scene, { config, group }) {
  const info = await (await fetch(ROOT + 'skies.json')).json(), loader = new THREE.TextureLoader(), cache = new Map();
  const uniforms = { uA: { value: null }, uGain: { value: new THREE.Vector3() }, uGlow: { value: new THREE.Vector3() }, uSunWay: { value: new THREE.Vector3(0, 0, 1) }, uSunGlow: { value: new THREE.Vector3() }, uTurn: { value: 0 }, uReady: { value: 0 }, uDim: { value: 1 }, uStars: { value: 0 } };
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms, toneMapped: false, fragmentShader: FRAGMENT,
    // turns with the camera but never moves, and sits exactly on the far plane
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; vec4 p = projectionMatrix * vec4(mat3(modelViewMatrix) * position, 1.); gl_Position = p.xyww; }',
  }));
  dome.frustumCulled = false; dome.renderOrder = 50; dome.name = 'sky';                    // after everything solid: only the visible part is shaded
  const cityUniforms = { uLight: { value: new THREE.Vector3() }, uHaze: { value: new THREE.Color() }, uCity: { value: 1 } };
  const city = new THREE.Mesh(cityGeometry(), new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: cityUniforms, toneMapped: false, vertexShader: CITY_VERTEX, fragmentShader: CITY_FRAGMENT })); city.name = 'city'; city.renderOrder = 40;
  group.add(dome, city);
  scene.fog = new THREE.FogExp2('#000', 0.001);
  async function picture(name) {
    if (!cache.has(name)) {
      const t = await loader.loadAsync(`${ROOT}${name}-${config.sky}.webp`); t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; t.wrapS = THREE.RepeatWrapping;
      cache.set(name, t);
    }
    return cache.get(name);
  }
  let asked = 0;
  return {
    async set(time, weather) {
      const h = HOURS[time] || HOURS.night, grey = weather !== 'clear', name = grey ? 'overcast' : h.picture, s = info.skies[name], day = time === 'day';
      const mine = ++asked, t = await picture(name); if (mine !== asked) return;             // somebody has changed the weather again meanwhile
      uniforms.uA.value = t; uniforms.uReady.value = 1; for (const [k, old] of cache) if (k !== name) { old.dispose(); cache.delete(k); }     // one sky in memory at a time
      const sun = sunOf(time) || { x: 0.2, z: 0.6 }; uniforms.uTurn.value = s.sunU - Math.atan2(sun.z, sun.x) / (Math.PI * 2);
      const dim = grey ? (day ? 0.72 : time === 'dusk' ? 0.55 : 1.3) : 1;
      uniforms.uGain.value.fromArray(h.gain).multiplyScalar(dim); uniforms.uGlow.value.fromArray(h.glow).multiplyScalar(grey ? 1.5 : 1); uniforms.uSunWay.value.copy(sunOf(time) || dome.up); uniforms.uSunGlow.value.fromArray(!grey && h.sun || [0, 0, 0]); uniforms.uStars.value = time === 'night' && !grey ? 0.5 : 0;
      scene.fog.color.set(h.fog); scene.fog.density = h.density * (weather === 'rain' ? 3 : weather === 'snow' ? 4.2 : weather === 'cloudy' ? 1.3 : 1);
      if (grey) scene.fog.color.lerp(new THREE.Color(day ? '#8d97a3' : time === 'dusk' ? '#4a4b58' : '#1a212c'), 0.7);
      cityUniforms.uLight.value.fromArray(h.light).multiplyScalar(grey ? 0.6 : 1); cityUniforms.uHaze.value.copy(scene.fog.color).multiplyScalar(day ? 1 : 1.4); if (h.haze && !grey) cityUniforms.uHaze.value.setRGB(...h.haze); cityUniforms.uCity.value = h.city;
    },
    dispose() { for (const t of cache.values()) t.dispose(); for (const m of [dome, city]) { m.geometry.dispose(); m.material.dispose(); } scene.fog = null; },
  };
}
