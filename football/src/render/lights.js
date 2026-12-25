// Light on the field: which lamps burn, how strong, and the shadows they throw.
//
// Units: a white card facing a light of strength pi reads 1 before exposure. The stands use the same scale
// (src/render/stadium.js), so field, men and crowd agree without any fudge between them.
//
// Night football has no single light source. A ring of floodlights puts a star of soft shadows under every man, and
// that star is what makes feet look planted. It is made here in two steps that need to know nothing about the men:
//   1. everything that casts shadows is drawn once from straight above into a depth map (a height map of the play);
//   2. a small square of turf around the play walks through that height map toward each bank of lamps.
// The result ("shade") is read by the turf: red = floodlight that arrives, green = open sky, blue = key light.
// On medium and up the key light also has an ordinary shadow map, so men shade themselves and each other.
import * as THREE from 'three';

const dir = (x, y, z) => new THREE.Vector3(x, y, z).normalize();
const rgb = (r, g, b) => new THREE.Color(r, g, b);

// key: the lamp with the sharp shadow. fill: the banks across. ambient: light from everywhere, on level ground.
// env: what helmets and wet jerseys reflect: sky, horizon, stands, lamps. turf: men are modelled by a weaker fill than
// the grass gets, because lamps from every side would leave white jerseys without any shape.
const HOURS = {
  night: {
    key: { dir: dir(-0.60, 0.72, -0.36), color: rgb(1.00, 0.985, 0.95), power: 2.35 }, fill: { dir: dir(0.68, 0.58, 0.44), color: rgb(0.93, 0.97, 1.0), power: 0.95 },
    hemi: { sky: rgb(0.62, 0.74, 1.0), ground: rgb(0.40, 0.56, 0.26), power: 0.30 }, envPower: 0.72,
    turf: 1.45, env: { zenith: rgb(0.012, 0.018, 0.035), horizon: rgb(0.035, 0.045, 0.075), stands: rgb(0.17, 0.15, 0.135), lamps: 34, sun: 0 }, star: 1,
  },
  dusk: {
    key: { dir: dir(-0.75, 0.30, -0.55), color: rgb(1.0, 0.66, 0.40), power: 2.7 }, fill: { dir: dir(0.68, 0.58, 0.44), color: rgb(0.95, 0.98, 1.0), power: 0.85 },
    hemi: { sky: rgb(0.60, 0.70, 1.0), ground: rgb(0.44, 0.54, 0.30), power: 0.75 }, envPower: 0.8,
    turf: 1.47, env: { zenith: rgb(0.13, 0.19, 0.36), horizon: rgb(0.75, 0.44, 0.30), stands: rgb(0.17, 0.15, 0.15), lamps: 20, sun: 14 }, star: 0.7,
  },
  day: {
    key: { dir: dir(-0.52, 0.72, -0.38), color: rgb(1.0, 0.945, 0.85), power: 3.5 }, fill: { dir: dir(0.55, 0.60, 0.50), color: rgb(0.80, 0.90, 1.0), power: 0.35 },
    hemi: { sky: rgb(0.62, 0.78, 1.0), ground: rgb(0.50, 0.60, 0.32), power: 0.85 }, envPower: 1,
    env: { zenith: rgb(0.28, 0.46, 0.86), horizon: rgb(0.70, 0.80, 0.95), stands: rgb(0.24, 0.22, 0.20), lamps: 0, sun: 40 }, star: 0,
  },
};
// How weather bends the hour: sunlight that gets through, extra soft light.
const SKIES = { clear: { sun: 1, soft: 1 }, cloudy: { sun: 0.28, soft: 1.75 }, rain: { sun: 0.10, soft: 1.45 }, snow: { sun: 0.16, soft: 1.9 } };

// Directions of the floodlight groups the soft star is made of: [azimuth, elevation], degrees. The first two stand
// where the key and the fill stand; low tiers use fewer.
const BANKS = [[238, 46], [57, 40], [128, 38], [308, 38], [180, 36], [4, 36]];
const MAX_ARMS = 6, STEPS = 6, REACH = 56, TOP = 3.4;     // metres of turf covered, height of the overhead camera's box

const ENV_FRAGMENT = /* glsl */`
varying vec3 vDir; uniform vec3 uZenith, uHorizon, uStands, uBand, uSunDir, uSunColor; uniform float uLamps, uSun;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main() {
  vec3 d = normalize(vDir); float el = degrees(asin(clamp(d.y, -1., 1.))), az = atan(d.x, d.z);
  vec3 c = mix(uHorizon, uZenith, smoothstep(0., 60., el));
  float roof = 37. - 5. * cos(az * 2.), open = smoothstep(.62, .50, abs(az));      // the +z end is open to the city
  float top = mix(roof, 9., open);
  if (el < top) c = uStands * (.55 + .9 * hash(floor(vec2(az * 60., el * 1.4)))) * mix(1., .45, smoothstep(12., 30., el));
  float band = smoothstep(.7, .3, abs(el - 13.)) + .8 * smoothstep(.6, .25, abs(el - 22.)) * (1. - open) + smoothstep(.5, .2, abs(el - 2.2));
  c += uBand * band * step(el, top);
  if (el < 0.) c = vec3(.050, .098, .028) * mix(1.25, .8, smoothstep(0., -50., el));     // lit grass
  // banks of lamps under the edge of the roof
  float n = 20., k = az / 6.2831853 * n, w = abs(fract(k) - .5) / n * 360., h = abs(el - roof - 1.6);
  c += uLamps * vec3(1., .98, .94) * smoothstep(4.6, 3.6, w) * smoothstep(1.3, .8, h) * (1. - open);
  c += uSunColor * uSun * smoothstep(.9975, .9992, dot(d, uSunDir));
  gl_FragColor = vec4(c, 1.);
}`;

const SHADE_FRAGMENT = /* glsl */`
precision highp sampler2DShadow;
varying vec2 vUv; uniform sampler2DShadow uTop; uniform vec3 uArms[${MAX_ARMS}]; uniform vec3 uKeyArm; uniform int uCount; uniform float uSpan;
/** 1 where something taller than h stands at offset o (metres) from this spot. */
float solid(vec2 o, float h) { return 1. - texture(uTop, vec3(1. - vUv.x - o.x / uSpan, 1. - vUv.y + o.y / uSpan, (${TOP.toFixed(2)} - h) / ${TOP.toFixed(2)})); }
float arm(vec2 k) {
  float hit = 0.; vec2 side = normalize(vec2(-k.y, k.x));
  for (int j = 0; j < ${STEPS}; j++) {
    float f = (float(j) + .5) / ${STEPS.toFixed(1)}, h = .05 + 1.75 * f * f; vec2 o = k * h, s = side * (.05 + .09 * h);
    hit = max(hit, (solid(o + s, h) + solid(o - s, h)) * .5 * mix(1., .62, f));             // lamps are wide: shadows soften away from the feet
  }
  return hit;
}
void main() {
  float light = 0., total = 0.;
  for (int i = 0; i < ${MAX_ARMS}; i++) { if (i >= uCount) break; light += uArms[i].z * (1. - arm(uArms[i].xy)); total += uArms[i].z; }
  float key = 1. - arm(uKeyArm.xy) * uKeyArm.z, near = 0.;
  for (int i = 0; i < 6; i++) { float a = float(i) * 1.0471976; vec2 d = vec2(cos(a), sin(a)); near += 1.5 * solid(d * .09, .035) + .8 * solid(d * .30, .34) + .4 * solid(d * .62, .75); }  // the first ring is the shoe itself
  vec2 e = abs(vUv - .5) * 2.; float fade = smoothstep(1., .88, max(e.x, e.y));             // nothing pops at the border of the square
  gl_FragColor = vec4(mix(vec3(1.), vec3(total > 0. ? pow(light / total, 2.1) : 1., 1. - min(.86, near * .125), key), fade), 1.);
}`;

export function createLights(renderer, scene, { config, group, colors }) {
  const key = new THREE.DirectionalLight(), fill = new THREE.DirectionalLight(), hemi = new THREE.HemisphereLight(), target = new THREE.Object3D();
  key.target = fill.target = target; group.add(key, fill, hemi, target);
  const mapped = config.shadow > 0;
  if (mapped) {
    key.castShadow = true; const s = key.shadow; s.mapSize.set(config.shadow, config.shadow); s.radius = config.shadowTaps > 8 ? 2.4 : 1.7; s.bias = -0.0006; s.normalBias = 0.022;
    Object.assign(s.camera, { left: -25, right: 25, top: 25, bottom: -25, near: 20, far: 130 }); s.camera.updateProjectionMatrix();
  }
  renderer.shadowMap.enabled = mapped; renderer.shadowMap.type = THREE.PCFShadowMap;

  // what the turf shader needs; the same objects are shared by reference
  const field = {
    uKeyDir: { value: new THREE.Vector3(0, 1, 0) }, uKey: { value: new THREE.Color() }, uFillDir: { value: new THREE.Vector3(0, 1, 0) }, uFill: { value: new THREE.Color() }, uAmbient: { value: new THREE.Color() },
    uShade: { value: null }, uShadeBox: { value: new THREE.Vector4(0, 0, 1 / REACH, mapped ? 1 : 0) },
  };

  // ---- the overhead height map and the soft star ----
  const size = config.shade, shade = new THREE.WebGLRenderTarget(size, size, { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  const top = new THREE.DirectionalLight(); top.layers.set(1); top.castShadow = true; top.shadow.mapSize.set(size, size); top.shadow.camera.layers.enable(2);
  Object.assign(top.shadow.camera, { left: -REACH / 2, right: REACH / 2, top: REACH / 2, bottom: -REACH / 2, near: 0, far: TOP }); top.shadow.camera.up.set(0, 0, 1); top.shadow.camera.updateProjectionMatrix();
  const shadeUniforms = { uTop: { value: null }, uArms: { value: Array.from({ length: MAX_ARMS }, () => new THREE.Vector3()) }, uKeyArm: { value: new THREE.Vector3() }, uCount: { value: 0 }, uSpan: { value: REACH } };
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: shadeUniforms, depthTest: false, depthWrite: false, toneMapped: false, vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: SHADE_FRAGMENT }));
  quad.frustumCulled = false; quad.layers.set(1);
  const stage = new THREE.Scene(), eye = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); eye.layers.set(1);
  field.uShade.value = shade.texture;

  /** Redraws the soft shadows around (x, z). casters: the objects that may throw them. */
  function drawShade(x, z, casters) {
    const step = REACH / size; x = Math.round(x / step) * step; z = Math.round(z / step) * step;       // whole texels, so shadows do not crawl
    top.position.set(x, TOP, z); top.target.position.set(x, 0, z); top.updateMatrixWorld(); top.target.updateMatrixWorld();
    field.uShadeBox.value.x = x; field.uShadeBox.value.y = z;
    // The casters stay children of the real scene; this list only lets the shadow pass find them.
    stage.children.length = 0; stage.children.push(top, quad); for (const c of casters) stage.children.push(c);
    const was = renderer.shadowMap.enabled, to = renderer.getRenderTarget();
    renderer.shadowMap.enabled = true; renderer.setRenderTarget(shade); renderer.render(stage, eye);
    renderer.setRenderTarget(to); renderer.shadowMap.enabled = was; stage.children.length = 0;
    shadeUniforms.uTop.value = top.shadow.map?.depthTexture || null;
  }

  // ---- what shiny things reflect ----
  const envScene = new THREE.Scene(), envUniforms = { uZenith: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() }, uStands: { value: new THREE.Color() }, uBand: { value: new THREE.Color(colors.primary).lerp(new THREE.Color(colors.accent), 0.4) }, uSunDir: field.uKeyDir, uSunColor: { value: new THREE.Color() }, uLamps: { value: 0 }, uSun: { value: 0 } };
  envScene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: envUniforms, toneMapped: false, vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: ENV_FRAGMENT })));
  let env = null;
  function drawEnvironment() {
    const maker = new THREE.PMREMGenerator(renderer), next = maker.fromScene(envScene, 0, 0.1, 20, { size: config.env });
    env?.dispose(); env = next; scene.environment = env.texture; maker.dispose();
  }

  const wet = { rain: 0.9, snow: 1.05 };
  const api = {
    key, fill, hemi, field,
    set(time, weather) {
      const h = HOURS[time] || HOURS.night, k = SKIES[weather] || SKIES.clear, night = time === 'night', sun = night ? wet[weather] || 1 : k.sun, soft = night ? 1 : k.soft;
      key.color.copy(h.key.color); if (!night && k.sun < 1) key.color.lerp(rgb(1, 1, 1), 0.7);
      key.intensity = h.key.power * sun; fill.color.copy(h.fill.color); fill.intensity = h.fill.power * (night ? sun : 1); hemi.color.copy(h.hemi.sky); hemi.groundColor.copy(h.hemi.ground); hemi.intensity = h.hemi.power * soft;
      field.uKeyDir.value.copy(h.key.dir); field.uFillDir.value.copy(h.fill.dir);
      field.uKey.value.copy(key.color).multiplyScalar(key.intensity); field.uFill.value.copy(fill.color).multiplyScalar(fill.intensity * (h.turf || 1));
      const e = envUniforms; e.uZenith.value.copy(h.env.zenith); e.uHorizon.value.copy(h.env.horizon); e.uStands.value.copy(h.env.stands); e.uSunColor.value.copy(h.key.color); e.uLamps.value = h.env.lamps; e.uSun.value = h.env.sun * (night ? 1 : k.sun);
      if (!night && weather !== 'clear') { const grey = rgb(0.52, 0.55, 0.60).multiplyScalar(time === 'dusk' ? 0.45 : 1); e.uZenith.value.lerp(grey, 0.85); e.uHorizon.value.lerp(grey, 0.8); }
      scene.environmentIntensity = h.envPower;
      // level ground sees the hemisphere light, the sky or dark roof, and the lamps the two directional lights leave out
      field.uAmbient.value.copy(hemi.color).multiplyScalar(hemi.intensity * (h.turf ? 0.78 : 0.55)).add(new THREE.Color().copy(e.uZenith.value).multiplyScalar(1.7)).add(rgb(0.95, 0.97, 1).multiplyScalar(h.env.lamps * 0.021));
      // the star: key arm on its own when a shadow map draws it, the others share the fill
      const skip = mapped ? 1 : 0, arms = h.star ? config.arms : 0; shadeUniforms.uCount.value = 0;
      for (let i = skip; i < Math.min(BANKS.length, arms + skip); i++) { const [az, el] = BANKS[i], r = 1 / Math.tan(el * Math.PI / 180); shadeUniforms.uArms.value[shadeUniforms.uCount.value++].set(Math.sin(az * Math.PI / 180) * r, Math.cos(az * Math.PI / 180) * r, i === 1 ? 1.5 : 1); }
      const d = h.key.dir; shadeUniforms.uKeyArm.value.set(d.x / Math.max(0.25, d.y), d.z / Math.max(0.25, d.y), Math.min(1, sun + 0.1));
      drawEnvironment();
    },
    update(focus, camera, casters) {
      // Look a little past the ball, where the camera looks: that is where feet are seen.
      const m = camera.matrixWorld.elements, l = Math.hypot(m[8], m[10]) || 1, x = Math.max(-14, Math.min(14, focus.x * 0.8)) - (m[8] / l) * 5, z = focus.z - (m[10] / l) * 5;
      const step = 50 / 1024, sx = Math.round(x / step) * step, sz = Math.round(z / step) * step;
      target.position.set(sx, 0, sz); key.position.copy(field.uKeyDir.value).multiplyScalar(75).add(target.position); fill.position.copy(field.uFillDir.value).multiplyScalar(75).add(target.position);
      drawShade(x, z, casters);
    },
    dispose() { env?.dispose(); scene.environment = null; shade.dispose(); key.shadow.map?.dispose(); top.shadow.map?.dispose(); quad.geometry.dispose(); quad.material.dispose(); envScene.children[0].geometry.dispose(); envScene.children[0].material.dispose(); key.dispose(); fill.dispose(); top.dispose(); },
  };
  return api;
}
