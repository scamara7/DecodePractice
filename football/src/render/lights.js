// Light on the field: which lamps burn, how strong, and what shiny things reflect.
//
// Units: a white card facing a light of strength pi reads 1 before exposure. The stands use the same scale
// (src/render/stadium.js), so field, men and crowd agree without any fudge between them.
//
// A floodlit game has lamps on every side: no side of a man is black, white cloth is bright all round, and he throws not
// one shadow but a star of soft ones (shade.js). Two directional lights stand for the strongest banks, the rest is in the
// environment map. By day and at dusk the key light is the sun; on medium and up it has an ordinary shadow map, so men
// shade themselves and each other. At night the turf leaves that map alone: all its shadows come from the star, which
// looks the same on every tier.
import * as THREE from 'three';
import { createShade } from './shade.js';
import { instead } from './ahead.js';
import { plan, ROOF } from './stadium-shape.js';

const rgb = (r, g, b) => new THREE.Color(r, g, b);
const RAD = Math.PI / 180, toward = (az, el) => new THREE.Vector3(Math.sin(az * RAD) * Math.cos(el * RAD), Math.sin(el * RAD), Math.cos(az * RAD) * Math.cos(el * RAD));

// The floodlights: [azimuth, elevation, share], degrees. Four groups; the first two are the key and the fill at night.
const RING = [[250, 50, 1.3], [48, 46, 0.8], [158, 46, 0.95], [336, 46, 0.95]];

// Five situations. key, fill: the two directional lights, "turf" how much of them the grass gets. hemi: light from above and
// below; what comes from below is light the lit grass throws back, so it is green. ambient: what level turf gets from
// everywhere else. flood: the lamps carry the picture, so shadows are stars; without it the key is the sun. star: how
// much of the lamps' light throws shadows of its own. env: what helmets, wet cloth and the shaded side of a jersey see:
// sky, horizon, stands, turf, lamps, sun. mirror: what a wet field shows far away, glow: how strongly it shows the lamps.
// look: how the camera sees it all (post.js). rim: a light behind the men wherever the camera stands (high and ultra).
// edge: where the building ends that stands in the sun: a corner whose shadow is a line on the grass, and whether that is
// an upright (0) or the edge of a roof that runs along the field (1).
//
// Measured on photos of games, white cloth, card white = 1: at night 0.95 in front, 1.4 on the shoulders, 0.3 under the
// chest; by day 1.3 in the sun and 0.25 in the shade. The distance between those numbers is what reads as light.
// And whichever way he looks: the lamps of a stadium stand all round, a man who runs at the lens gets two thirds of the light
// a man gets who runs across. With less than half of it dark shirts and dark faces were black from the front (a dark green shirt
// read 19 in the picture where photos have 36 to 64, a dark face behind the bars 21 where they have 84).
const LAMP = rgb(1.00, 0.985, 0.95), COOL = rgb(0.98, 0.99, 1.0);
const HOURS = {
  night: {
    key: { dir: toward(...RING[0]), color: LAMP, power: 3.5 }, fill: { dir: toward(...RING[1]), color: COOL, power: 1.7 }, rim: 1.7, flood: true, star: 1, turf: [0.673, 0.47], ambient: rgb(0.56, 0.61, 0.64),
    hemi: { sky: rgb(0.94, 0.97, 1.0), ground: rgb(0.40, 0.64, 0.13), power: 0.68 }, envPower: 0.80, mirror: rgb(0.050, 0.056, 0.066), glow: 0.72,
    env: { zenith: rgb(0.010, 0.014, 0.024), horizon: rgb(0.030, 0.038, 0.058), stands: rgb(0.20, 0.180, 0.165), turf: rgb(0.135, 0.225, 0.045), lamps: 34, sun: 0 },
    look: { exposure: 1.08, glare: 0.95, vignette: 0.20, grain: 0.012, grade: { contrast: 1.15, saturation: 1.10, shadows: [0.0, 0.0, 0.001], highlights: [1.0, 0.996, 0.985] } },
  },
  dusk: { // the last sun comes in low through the open end: long shadows down the field, a burning edge on everybody, and the lamps are already on
    key: { dir: toward(-15, 15), color: rgb(1.0, 0.76, 0.50), power: 4.6 }, fill: { dir: toward(...RING[1]), color: COOL, power: 1.38 }, rim: 0.9, star: 0.5, turf: [0.83, 0.78], ambient: rgb(0.86, 1.07, 1.51),
    edge: [plan(15.5, ROOF.d0), 0],                                                       // the shadow of the upper stands ends in a line down the field
    hemi: { sky: rgb(0.62, 0.78, 1.12), ground: rgb(0.42, 0.56, 0.14), power: 1.15 }, envPower: 1.25, mirror: rgb(0.30, 0.22, 0.20), glow: 1.0,
    env: { zenith: rgb(0.13, 0.20, 0.40), horizon: rgb(0.80, 0.46, 0.28), stands: rgb(0.15, 0.125, 0.125), turf: rgb(0.120, 0.170, 0.040), lamps: 12, sun: 26 },
    look: { exposure: 1.26, glare: 1.2, vignette: 0.24, grain: 0.012, grade: { contrast: 1.13, saturation: 1.08, shadows: [0.0, 0.0, 0.004], highlights: [1.0, 0.988, 0.955] } },
  },
  day: {
    key: { dir: toward(-104, 50), color: rgb(1.0, 0.95, 0.86), power: 4.5 }, fill: { dir: toward(60, 35), color: rgb(0.88, 0.95, 1.0), power: 0.36 }, rim: 0.55, star: 0, turf: [0.96, 0.733], ambient: rgb(1.36, 1.70, 2.22),
    edge: [plan(24, ROOF.d0), 1],                                                         // the roof over the west stand
    hemi: { sky: rgb(0.62, 0.79, 1.08), ground: rgb(0.44, 0.66, 0.16), power: 1.08 }, envPower: 1.00, mirror: rgb(0.40, 0.46, 0.55), glow: 0,
    env: { zenith: rgb(0.24, 0.42, 0.86), horizon: rgb(0.62, 0.74, 0.92), stands: rgb(0.20, 0.18, 0.165), turf: rgb(0.150, 0.245, 0.050), lamps: 0, sun: 70 },
    look: { exposure: 0.98, glare: 0.7, vignette: 0.18, grain: 0.009, grade: { contrast: 1.13, saturation: 1.07, shadows: [0.0, 0.0, 0.002], highlights: [1.0, 0.996, 0.98] } },
  },
  greydusk: {
    key: { dir: toward(...RING[0]), color: LAMP, power: 2.3 }, fill: { dir: toward(...RING[1]), color: COOL, power: 0.75 }, rim: 1.2, flood: true, star: 0.9, turf: [0.78, 1.2], ambient: rgb(0.62, 0.65, 0.70),
    hemi: { sky: rgb(0.88, 0.93, 1.0), ground: rgb(0.36, 0.56, 0.14), power: 0.40 }, envPower: 0.58, mirror: rgb(0.13, 0.135, 0.15), glow: 0.75,
    env: { zenith: rgb(0.16, 0.17, 0.20), horizon: rgb(0.22, 0.22, 0.25), stands: rgb(0.16, 0.15, 0.145), turf: rgb(0.080, 0.130, 0.034), lamps: 20, sun: 0 },
    look: { exposure: 1.30, glare: 1.0, vignette: 0.24, grain: 0.012, grade: { contrast: 1.13, saturation: 1.05, tint: [1.0, 1.0, 1.0], shadows: [0.0, 0.0, 0.002], highlights: [1.0, 0.99, 0.97] } },
  },
  greyday: { // no sun: a white sky all round, and the lamps switched on to give the men some shape
    key: { dir: toward(...RING[0]), color: LAMP, power: 1.8 }, fill: { dir: toward(...RING[1]), color: COOL, power: 0.55 }, rim: 0.8, flood: true, star: 0.8, turf: [0.90, 1.4], ambient: rgb(1.36, 1.42, 1.44),
    hemi: { sky: rgb(0.92, 0.96, 1.0), ground: rgb(0.38, 0.58, 0.16), power: 0.70 }, envPower: 0.62, mirror: rgb(0.30, 0.32, 0.34), glow: 0.50,
    env: { zenith: rgb(0.48, 0.51, 0.55), horizon: rgb(0.44, 0.46, 0.50), stands: rgb(0.20, 0.19, 0.18), turf: rgb(0.105, 0.165, 0.045), lamps: 14, sun: 0 },
    look: { exposure: 0.95, glare: 0.7, vignette: 0.20, grain: 0.009, grade: { contrast: 1.12, saturation: 1.04, shadows: [0.0, 0.0, 0.001], highlights: [1.0, 0.998, 0.99] } },
  },
};
// How much of all that light a weather lets through.
const SKIES = { clear: 1, cloudy: 1, rain: 0.94, snow: 0.94 };
const situation = (time, weather) => HOURS[weather !== 'clear' && time !== 'night' ? `grey${time}` : time] || HOURS.night;
/** Where the sun stands, or null when lamps light the game: the sky and the stands have to agree with the shadows. */
export const sunOf = (time) => (time === 'day' || time === 'dusk' ? HOURS[time].key.dir : null);
// what the camera does about the weather: opens up when the sun is gone or the field is black with water, and loses a little colour
const BY_WEATHER = { clear: {}, cloudy: { exposure: 1.18, saturation: 1 }, rain: { exposure: 1.22, night: 1.20, contrast: 1.03, saturation: 0.99, glare: 1.25 }, snow: { exposure: 1.20, saturation: 0.95, glare: 1.2 } };
/** How the camera sees an hour and a weather: exposure, glare and grade for post.js. */
export function lookFor(time, weather, version = 0) {
  const { look } = situation(time, weather), k = BY_WEATHER[weather] || {};
  return { ...look, exposure: look.exposure * ((time === 'night' ? k.night : k.exposure) || 1), glare: look.glare * (k.glare || 1), grade: { ...look.grade, contrast: look.grade.contrast * (k.contrast || 1), saturation: look.grade.saturation * (k.saturation || 1) }, version };
}

const ENV_FRAGMENT = /* glsl */`
varying vec3 vDir; uniform vec3 uZenith, uHorizon, uStands, uTurfLight, uBand, uSunDir, uSunColor; uniform float uLamps, uSun;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main() {
  vec3 d = normalize(vDir); float el = degrees(asin(clamp(d.y, -1., 1.))), az = atan(d.x, d.z);
  vec3 c = mix(uHorizon, uZenith, smoothstep(0., 60., el));
  float roof = 37. - 5. * cos(az * 2.), open = smoothstep(.62, .50, abs(az));      // the +z end is open to the city
  float top = mix(roof, 9., open);
  if (el < top) c = uStands * (.55 + .9 * hash(floor(vec2(az * 60., el * 1.4)))) * mix(1., .45, smoothstep(12., 30., el));
  float band = smoothstep(.7, .3, abs(el - 13.)) + .8 * smoothstep(.6, .25, abs(el - 22.)) * (1. - open) + smoothstep(.5, .2, abs(el - 2.2));
  c += uBand * band * step(el, top);
  if (el < 0.) c = uTurfLight * mix(1.25, .8, smoothstep(0., -50., el));                   // lit grass
  // banks of lamps under the edge of the roof
  float n = 20., k = az / 6.2831853 * n, w = abs(fract(k) - .5) / n * 360., h = abs(el - roof - 1.6);
  c += uLamps * vec3(1., .98, .94) * smoothstep(3.2, 2.2, w) * smoothstep(1.1, .6, h) * (1. - open);
  c += uSunColor * uSun * smoothstep(.9975, .9992, dot(d, uSunDir));
  gl_FragColor = vec4(c, 1.);
}`;

export function createLights(renderer, scene, { config, group, colors }) {
  const key = new THREE.DirectionalLight(), fill = new THREE.DirectionalLight(), hemi = new THREE.HemisphereLight(), target = new THREE.Object3D();
  // Wherever the camera stands, a bank of lamps (or the bright sky) is behind the men: it draws the edge of light on helmets
  // and shoulders that lifts them off the field. High and ultra give it a light of its own.
  const rim = config.ao > 0 ? new THREE.DirectionalLight() : null; if (rim) { rim.target = target; group.add(rim); }
  key.target = fill.target = target; group.add(key, fill, hemi, target);
  const mapped = config.shadow > 0;
  if (mapped) {
    key.castShadow = true; const s = key.shadow; s.mapSize.set(config.shadow, config.shadow); s.radius = config.shadowTaps > 8 ? 1.5 : 1.3; s.bias = -0.0006; s.normalBias = 0.022;
    Object.assign(s.camera, { left: -25, right: 25, top: 25, bottom: -25, near: 20, far: 130 }); s.camera.updateProjectionMatrix();
    // three.js would add a colour picture nobody looks at and four bytes of depth where two hold a man's shadow to two millimetres: 18 MB on a phone, this way 7
    const depthTexture = new THREE.DepthTexture(config.shadow, config.shadow, THREE.UnsignedShortType); depthTexture.compareFunction = THREE.LessEqualCompare; depthTexture.minFilter = depthTexture.magFilter = THREE.LinearFilter;
    s.map = new THREE.WebGLRenderTarget(config.shadow, config.shadow, { format: THREE.RedFormat, generateMipmaps: false, depthTexture });
  }
  renderer.shadowMap.enabled = mapped; renderer.shadowMap.type = THREE.PCFShadowMap;

  // One side of the field lies in the shadow of the stands, with a clean edge that runs down the turf and over the men. The
  // shadow map cannot hold the building; a plate that only the sun sees stands in for it, always at the right distance.
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).translate(-0.5, 0, 0), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, depthTest: false, side: THREE.DoubleSide })), across = new THREE.Vector3(), along = new THREE.Vector3(); let reach = 0;
  plate.castShadow = true; plate.frustumCulled = plate.matrixAutoUpdate = false; plate.visible = false; group.add(plate);

  const shade = createShade(renderer, { size: config.shade, steps: config.armSteps });
  // what the turf shader needs; the same objects are shared by reference. uSunMap: 1 when the key has a shadow map of its own.
  const field = {
    uKeyDir: { value: new THREE.Vector3(0, 1, 0) }, uKey: { value: new THREE.Color() }, uFillDir: { value: new THREE.Vector3(0, 1, 0) }, uFill: { value: new THREE.Color() }, uAmbient: { value: new THREE.Color() },
    uMirror: { value: new THREE.Color() }, uGlow: { value: new THREE.Color() },
    uShade: { value: shade.texture }, uSlabs: { value: shade.slabs }, uSlabSize: { value: shade.size }, uShadeTo: { value: shade.to }, uSunMap: { value: 0 }, uEdge: { value: new THREE.Vector4() },          // the line where the shadow of the stands ends: lit where dot(xz, p) > z; w: how soft
  };

  // ---- what shiny things reflect ----
  const envScene = new THREE.Scene(), envUniforms = { uZenith: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() }, uStands: { value: new THREE.Color() }, uTurfLight: { value: new THREE.Color() }, uBand: { value: new THREE.Color(colors.primary).lerp(new THREE.Color(colors.accent), 0.4) }, uSunDir: field.uKeyDir, uSunColor: { value: new THREE.Color() }, uLamps: { value: 0 }, uSun: { value: 0 } };
  envScene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: envUniforms, toneMapped: false, vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: ENV_FRAGMENT })));
  const maker = new THREE.PMREMGenerator(renderer), make = () => maker.fromScene(envScene, 0, 0.1, 20, { size: config.env }); let env = instead(renderer, make); scene.environment = env.texture;      // empty until set(), but its shaders are on their way
  function drawEnvironment() { const next = make(); env?.dispose(); env = next; scene.environment = env.texture; }

  const FIRE = rgb(1.0, 0.46, 0.13), blaze = new THREE.Vector3(); let calm = null;
  const api = {
    key, fill, hemi, field, shade,
    /** The house puts on a show (stadium-fire.js): the lamps go down to dim, and heat of fire behind one end line lights the men from there. null: it is over. */
    play(show, focus) {
      if (!show) { if (!calm) return; show = { dim: 1, heat: 0, end: 1 }; } calm ||= { key: key.intensity, fill: fill.color.clone().multiplyScalar(fill.intensity), hemi: hemi.intensity, env: scene.environmentIntensity, uKey: field.uKey.value.clone(), uFill: field.uFill.value.clone(), dir: field.uFillDir.value.clone(), uAmbient: field.uAmbient.value.clone(), uGlow: field.uGlow.value.clone(), much: field.uFill.value.g / Math.max(1e-3, fill.color.g * fill.intensity) };
      const { dim, end } = show, heat = show.heat * 2.6 * Math.max(0, Math.min(1, (62 - Math.abs(end * 62 - focus.z)) / 40));                                     // fire reaches as far as fire does
      key.intensity = calm.key * dim; hemi.intensity = calm.hemi * dim; scene.environmentIntensity = calm.env * (0.25 + 0.75 * dim); fill.intensity = 1; fill.color.copy(calm.fill).multiplyScalar(dim); fill.color.r += FIRE.r * heat; fill.color.g += FIRE.g * heat; fill.color.b += FIRE.b * heat;
      field.uFillDir.value.copy(calm.dir).lerp(blaze.set(0, 0.42, end), heat / (heat + 0.6)).normalize(); field.uKey.value.copy(calm.uKey).multiplyScalar(dim); field.uAmbient.value.copy(calm.uAmbient).multiplyScalar(dim); field.uGlow.value.copy(calm.uGlow).multiplyScalar(dim); field.uFill.value.copy(fill.color).multiplyScalar(calm.much);
      if (dim === 1 && !heat) calm = null;
    },
    set(time, weather) {
      calm = null; const h = situation(time, weather), k = SKIES[weather] ?? 1, sunMap = mapped && !h.flood;
      key.color.copy(h.key.color); key.intensity = h.key.power * k; fill.color.copy(h.fill.color); fill.intensity = h.fill.power * k; hemi.color.copy(h.hemi.sky); hemi.groundColor.copy(h.hemi.ground); hemi.intensity = h.hemi.power * k; if (rim) { rim.color.copy(h.rimColor || h.fill.color); rim.intensity = (h.rim || 0) * k; }
      field.uKeyDir.value.copy(h.key.dir); field.uFillDir.value.copy(h.fill.dir); field.uSunMap.value = sunMap ? 1 : 0;
      field.uKey.value.copy(key.color).multiplyScalar(key.intensity * h.turf[0]); field.uFill.value.copy(fill.color).multiplyScalar(fill.intensity * h.turf[1]); field.uAmbient.value.copy(h.ambient).multiplyScalar(k);
      field.uMirror.value.copy(h.mirror); field.uGlow.value.copy(LAMP).multiplyScalar(h.glow);
      const e = envUniforms; e.uZenith.value.copy(h.env.zenith); e.uHorizon.value.copy(h.env.horizon); e.uStands.value.copy(h.env.stands); e.uTurfLight.value.copy(h.env.turf); if (weather === 'snow') e.uTurfLight.value.lerp(rgb(0.42, 0.44, 0.47), 0.7);
      e.uSunColor.value.copy(h.key.color); e.uLamps.value = h.env.lamps; e.uSun.value = h.env.sun; scene.environmentIntensity = h.envPower;
      const d = h.key.dir; plate.visible = !!h.edge && mapped;
      if (h.edge) {                                                                           // seen along the sun, the building ends in a straight line
        const [p, roof] = h.edge, q = roof ? [p.x - d.x / d.y * ROOF.y0, p.z - d.z / d.y * ROOF.y0] : [p.x, p.z]; along.set(roof ? 0 : -d.x, 0, roof ? 1 : -d.z).normalize(); across.crossVectors(along, d).normalize(); if (across.x < 0) across.negate();
        reach = across.x * q[0] + across.z * q[1]; const l = Math.hypot(across.x, across.z); field.uEdge.value.set(across.x / l, across.z / l, reach / l, roof ? 0.55 : 0.8); along.crossVectors(across, d);
      } else field.uEdge.value.set(0, 0, -1, 0);
      shade.setLamps(RING.map(([az, el, w], i) => { const r = 1 / Math.tan(el * RAD); return [Math.sin(az * RAD) * r, Math.cos(az * RAD) * r, i || h.flood ? w : 0]; }), h.flood || mapped ? null : [d.x / d.y, d.z / d.y, 1], 1 - h.star);
      drawEnvironment();
    },
    update(focus, camera, casters) {
      // Look a little past the ball, where the camera looks: that is where feet are seen.
      const m = camera.matrixWorld.elements, l = Math.hypot(m[8], m[10]) || 1, x = Math.max(-14, Math.min(14, focus.x * 0.8)) - (m[8] / l) * 5, z = focus.z - (m[10] / l) * 5;
      const step = 50 / 1024, sx = Math.round(x / step) * step, sz = Math.round(z / step) * step;
      target.position.set(sx, 0, sz); key.position.copy(field.uKeyDir.value).multiplyScalar(75).add(target.position); fill.position.copy(field.uFillDir.value).multiplyScalar(75).add(target.position);
      if (plate.visible) { const d = field.uKeyDir.value, c = target.position, k = reach - across.dot(c); plate.matrix.makeBasis(across, along, d).scale(new THREE.Vector3(150, 300, 1)).setPosition(c.x + d.x * 45 + across.x * k, d.y * 45 + across.y * k, c.z + d.z * 45 + across.z * k); }
      if (rim) { const side = (m[8] * field.uKeyDir.value.z - m[10] * field.uKeyDir.value.x) / l > 0 ? 1 : -1; rim.position.set((-m[8] + m[10] * side * 0.45) / l * 60, 46, (-m[10] - m[8] * side * 0.45) / l * 60).add(target.position); }
      shade.draw(camera, focus, casters);
    },
    dispose() { env?.dispose(); maker.dispose(); scene.environment = null; shade.dispose(); key.shadow.map?.depthTexture.dispose(); key.shadow.map?.dispose(); envScene.children[0].geometry.dispose(); envScene.children[0].material.dispose(); key.dispose(); fill.dispose(); rim?.dispose(); plate.geometry.dispose(); plate.material.dispose(); },
  };
  return api;
}
