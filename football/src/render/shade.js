// Soft shadows on the turf: where people stand between the lamps and the grass.
//
// Night football has no single light source. A ring of floodlights puts a star of soft shadows under every man, and that
// star is what makes feet look planted. It takes two small passes that need to know nothing about the men:
//   1. Everything that casts shadows is drawn once from straight above into a picture that keeps, for every spot, the
//      lowest and the highest thing over it (a "slab"). The lowest one matters: grass under a lifted foot or a bent back
//      is not in contact with anything, and without it every pile turns into a black hole.
//   2. One pass over the same picture walks from the turf through the slabs toward each bank of lamps.
// The picture does not cover a square of the field but the part the camera sees, stretched the way the camera stretches
// it: a texel is one to three centimetres next to the camera and grows with the distance, like the pixels do.
//
// The result is read by the turf: red = floodlight that arrives, green = open sky, blue = sun (the key light). It is soft,
// so half the size of the slab picture is enough. What has to be sharp, the dark line right under a sole, the turf reads
// from the slab picture itself (TOUCH). The sun is not soft: where no shadow map draws it (tier low), shade-rods.js puts
// the men's own shadows on top of what the walk finds.
import * as THREE from 'three';
import { B } from '../anim/skeleton.js';
import { createRods } from './shade-rods.js';

const TOP = 3.4, TALL = 1.95;                                // metres: what the map can hold, and how high a man reaches
const AROUND = 2.7;                                          // shadows reach this far, so casters this far outside count
const FIELD_X = 27, FIELD_Z = 58, LEAN = 9;                  // nobody stands outside; the most the strip may widen
export const ARMS = 4;

/**
 * The strip of turf in front of a camera: x, z the spot below it, hx, hz the way it looks, lo..hi metres ahead, and half
 * the width at both ends. A camera looking straight down gets a plain rectangle.
 */
export function fitStrip(camera, focus, out = {}) {
  const e = camera.matrixWorld.elements, p = camera.projectionMatrix.elements, x = e[12], y = Math.max(0.4, e[13]), z = e[14];
  const level = Math.hypot(e[8], e[10]), down = Math.atan2(e[9], level); let hx = -e[8], hz = -e[10];
  if (level < 0.05) { hx = e[4]; hz = e[6]; }                // straight down: the top of the picture is ahead
  const l = Math.hypot(hx, hz) || 1; hx /= l; hz /= l;
  const wide = Math.max(Math.abs(1 + p[8]), Math.abs(1 - p[8])) / p[0], near = down + Math.atan((1 - p[9]) / p[5]), far = down - Math.atan((1 + p[9]) / p[5]);
  const ground = (a) => (a > 0.02 ? y * Math.cos(a) / Math.sin(a) : 1e3), half = (t) => wide * (t * level + y * Math.sin(down)) + AROUND;
  const reach = FIELD_X * Math.abs(hx) + FIELD_Z * Math.abs(hz), centre = -(x * hx + z * hz), first = ground(near);
  let lo = Math.max(first - AROUND, centre - reach - 1), hi = Math.min(ground(far) + 0.5, centre + reach + 1), w0, w1;
  if (hi - lo > 8) { w1 = half(hi); w0 = Math.max(2.4, w1 / LEAN, half(Math.max(first, lo))); w1 = Math.max(w0, w1); }
  else { const mid = (focus.x - x) * hx + (focus.z - z) * hz; lo = mid - 10; hi = mid + 14; w0 = w1 = 12; }   // no turf in the picture
  return Object.assign(out, { x, z, hx, hz, lo, hi, w0, w1 });
}

/** Matrices between turf (x, z, 1) and map (u, v, 1), and the same as a projection for things with a height. */
export function stripMatrices(s, to, from, clip) {
  const a = (s.w1 - s.w0) / (s.hi - s.lo), b = s.w0 - a * s.lo, A = (s.w1 + s.w0) / (s.hi - s.lo), B = s.w1 - A * s.hi;
  const o = s.x * s.hx + s.z * s.hz, side = [s.hz, -s.hx, -(s.x * s.hz - s.z * s.hx)], w = [a * s.hx, a * s.hz, b - a * o], v = [A * s.hx, A * s.hz, B - A * o];
  to.set(...side.map((n, i) => (n + w[i]) / 2), ...v.map((n, i) => (n + w[i]) / 2), ...w); from.copy(to).invert();
  clip.set(side[0], 0, side[1], side[2], v[0], 0, v[1], v[2], 0, -1e-3, 0, 0, w[0], 0, w[1], w[2]);
}

/** Everything in sight under these objects that throws a shadow. */
export function castersIn(roots, out = []) { out.length = 0; for (const r of roots) r.traverseVisible((o) => { if (o.isMesh && o.castShadow) out.push(o); }); return out; }

/** For the turf shader: how firmly something rests on the grass around a spot of the map, 0 to 1. scale: texels per metre there. */
export const TOUCH = /* glsl */`
uniform sampler2D uSlabs;
float touching(vec2 uv, float scale) { float l = log2(scale); return 1. - (1. - .84 * smoothstep(0., .62, textureLod(uSlabs, uv, l - 3.84).a)) * (1. - .66 * smoothstep(0., .34, textureLod(uSlabs, uv, l - 1.74).a)); }`;

// red: highest, green: lowest (upside down), blue: something is here, alpha: it is down in the grass
const SLAB_FRAGMENT = `varying float vTall; void main() { float v = sqrt(clamp(vTall / ${TOP.toFixed(2)}, 0., 1.)); gl_FragColor = vec4(v, 1. - v, 1., smoothstep(.0, 1., (.15 - vTall) / .12)); }`;
const SLAB = { side: THREE.DoubleSide, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, toneMapped: false };
// what stripMatrices() leaves at zero is not read: a man has too many numbers for the registers of a phone anyway
const FROM_ABOVE = /* glsl */`vec4 mvPosition = vec4(transformed, 1.);
  #ifdef USE_BATCHING
  mvPosition = batchingMatrix * mvPosition;
  #endif
  #ifdef USE_INSTANCING
  mvPosition = instanceMatrix * mvPosition;
  #endif
  mvPosition = modelMatrix * mvPosition; vTall = mvPosition.y;
  gl_Position = vec4(${[0, 1, 3].map((r) => `projectionMatrix[0][${r}] * mvPosition.x + projectionMatrix[2][${r}] * mvPosition.z + projectionMatrix[3][${r}]`).join(', ').replace(/, (?=[^,]*$)/, ', 0., ')});`;
/** The caster's own shadow material (it knows how the body bends), rewritten to leave lowest and highest point behind. */
function slabMaterial(source) {
  const m = new THREE.MeshDepthMaterial(SLAB); m.defines = { OWN_CAMERA: 1 };
  m.onBeforeCompile = (s, r) => {
    source?.onBeforeCompile(s, r); if (s.uniforms.uBones) source.userData.bones = s.uniforms.uBones;
    s.vertexShader = 'varying float vTall;\n' + s.vertexShader.replace('#include <project_vertex>', FROM_ABOVE).replace(/varying vec2 vHighPrecisionZW;|vHighPrecisionZW = gl_Position.zw;/g, ''); s.fragmentShader = SLAB_FRAGMENT;
  };
  const key = `slab ${source?.customProgramCacheKey() || ''}`; m.customProgramCacheKey = () => key; return m;                    // the next stadium paints its shadows with the same shaders
}

// Shoes. The thinned body that casts shadows ends in a spike at the ankle, and a man without shoes on the ground floats.
// These are drawn into the map only, with the bones of the bodies: outline of a left shoe in the pose the model was
// made in, metres: x, z, height of the upper there.
const LAST = [[0.240, -0.072, 0.13], [0.206, -0.055, 0.13], [0.200, 0.010, 0.13], [0.186, 0.080, 0.12], [0.180, 0.150, 0.10], [0.190, 0.205, 0.08], [0.222, 0.242, 0.07], [0.256, 0.244, 0.07], [0.286, 0.205, 0.08], [0.300, 0.150, 0.10], [0.292, 0.080, 0.12], [0.280, 0.010, 0.13], [0.272, -0.055, 0.13]], SOLE = 0.027;
function shoeMesh(max) {
  const g = new THREE.InstancedBufferGeometry(), at = [], index = [], n = LAST.length;
  for (const [x, z, top] of LAST) at.push(x, SOLE, z, x, top, z);
  for (let i = 0; i < n; i++) { const a = i * 2, b = ((i + 1) % n) * 2; index.push(a, b, a + 1, b, b + 1, a + 1); if (i > 1) index.push(0, a - 2, a, 1, a - 1, a + 1); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); g.setIndex(index); g.setAttribute('aFoot', new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 2).setUsage(THREE.DynamicDrawUsage)); g.instanceCount = 0;
  const material = new THREE.ShaderMaterial({ ...SLAB, uniforms: { uBones: { value: null } }, fragmentShader: SLAB_FRAGMENT, vertexShader: /* glsl */`
    uniform highp sampler2D uBones; attribute vec2 aFoot; varying float vTall;
    void main() {
      bool toe = position.z > .155; int bone = (aFoot.y < .5 ? (toe ? ${B.toeL} : ${B.footL}) : (toe ? ${B.toeR} : ${B.footR})) * 3, who = int(aFoot.x + .5); vec4 p = vec4(aFoot.y < .5 ? position.x : -position.x, position.yz, 1.);
      vec3 w = vec3(dot(texelFetch(uBones, ivec2(bone, who), 0), p), dot(texelFetch(uBones, ivec2(bone + 1, who), 0), p), dot(texelFetch(uBones, ivec2(bone + 2, who), 0), p)); vTall = w.y; gl_Position = projectionMatrix * vec4(w, 1.);
    }` });
  const mesh = new THREE.Mesh(g, material); mesh.frustumCulled = false; mesh.renderOrder = 1; return mesh;
}

const FRAGMENT = /* glsl */`
varying vec2 vUv; uniform sampler2D uMap; uniform mat3 uTo, uFrom; uniform vec3 uArms[${ARMS}], uSunArm; uniform int uSunSteps; uniform float uOpen, uSize, uReach;
vec3 here; float fine;                                                                        // this spot in the map, homogeneous; level of detail that averages one metre
vec3 shift(vec2 metres) { return uTo[0] * metres.x + uTo[1] * metres.y; }
/** Highest and lowest thing around a spot, averaged over a circle of 2^wide metres, and how much of the circle is covered. */
vec3 slab(vec3 q, float wide) {
  vec3 v = textureLod(uMap, q.xy / q.z, fine + wide).rgb; float cover = max(v.b, 1e-3); vec2 s = vec2(v.r, cover - v.g) / cover;
  return vec3(s * s * ${TOP.toFixed(2)}, v.b);
}
/** How much of the ray's piece between the heights a and b the slab blocks. */
float blocks(vec3 s, float a, float b) { return s.z * clamp((min(s.x, b) - max(s.y, a)) / (b - a) * 1.5, 0., 1.); }
/** Share of the sky, in one direction, that a slab r metres away hides. */
float hides(vec3 s, float r) { vec2 h = s.xy * s.xy, k = h / (h + r * r); return s.z * max(0., k.x - k.y); }
float rise(float t) { return ${TALL.toFixed(2)} * t * (.25 + .75 * t); }                       // short pieces at the feet, long ones at the head
void main() {
  vec3 world = uFrom * vec3(vUv, 1.); here = uTo * vec3(world.xy / world.z, 1.); fine = log2(uSize * .5 / here.z);
  float near = 0.; for (int i = 0; i < 4; i++) near += slab(here + shift((vec2(i & 1, i >> 1) - .5) * uReach), log2(uReach)).z;
  if (near < .004) { gl_FragColor = vec4(1.); return; }                                       // most of the field: nobody stands near enough
  float light = uOpen, total = uOpen, over = 0., sun = 1.;
  for (int i = 0; i < ${ARMS}; i++) {                                                         // toward each group of lamps
    vec3 up = shift(uArms[i].xy); float through = 1., a = 0.;
    for (int j = 1; j <= STEPS; j++) {
      float b = rise(float(j) / float(STEPS)), h = (a + b) * .5;
      through *= 1. - blocks(slab(here + up * h, log2(.025 + .085 * h)), a, b); a = b;          // lamps stand in long rows: shadows soften away from the feet
    }
    light += uArms[i].z * through; total += uArms[i].z;
  }
  for (int i = 0; i < 6; i++) {                                                               // all round: the sky hidden by slabs near by
    float a = float(i) * 1.0471976 + .4; vec3 d = shift(vec2(cos(a), sin(a))); over += max(hides(slab(here + d * .22, -2.3), .22), .9 * hides(slab(here + d * .62, -1.2), .62));
  }
  over = 1. - exp(-over * .95);
  light = pow(light / total, 2.1) * (1. - .72 * over);                                        // the lamps between the groups are hidden like the sky is
  if (uSunSteps > 0) {
    vec3 up = shift(uSunArm.xy); float a = 0., stride = .5 * length(uSunArm.xy);                // every look is as wide as the way to the next one, or a low sun tears shadows into beads
    for (int j = 1; j <= uSunSteps; j++) { float b = rise(float(j) / float(uSunSteps)); float h = (a + b) * .5; sun *= 1. - blocks(slab(here + up * h, log2(max(.02 + .035 * h, stride * (b - a)))), a, b); a = b; }
    sun = 1. - (1. - sun) * uSunArm.z;
  } else sun = light;
  vec3 c = vec3(light, 1. - .88 * over, sun);                                      // never black: grass passes light on
  vec2 e = abs(vUv - .5) * 2.; gl_FragColor = vec4(mix(vec3(1.), c, smoothstep(1., .96, max(e.x, e.y))), 1.);                    // nothing pops at the border
}`;

/**
 * const shade = createShade(renderer, { size, steps });
 *   texture, slabs, to   both pictures and the matrix from the turf (x, z, 1) into them, shared by reference
 *   setLamps(arms, sun, open)      arms: four of [x, z, share], metres toward each bank per metre of height, all round;
 *                        sun: [x, z, strength] or null; open: share of the lamps' light that throws no shadow
 *   draw(camera, focus, roots)     once per frame; roots: the objects that may cast shadows
 */
export function createShade(renderer, { size, steps }) {
  const options = { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false };
  const slabs = new THREE.WebGLRenderTarget(size, size, { ...options, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true }), target = new THREE.WebGLRenderTarget(size >> 1, size >> 1, options);
  const to = new THREE.Matrix3(), from = new THREE.Matrix3(), strip = {};
  const above = new THREE.Camera(); above.matrixAutoUpdate = above.matrixWorldAutoUpdate = false;                 // its projection does everything
  const uniforms = { uMap: { value: slabs.texture }, uTo: { value: to }, uFrom: { value: from }, uArms: { value: Array.from({ length: ARMS }, () => new THREE.Vector3()) }, uSunArm: { value: new THREE.Vector3() }, uSunSteps: { value: 0 }, uOpen: { value: 1 }, uSize: { value: size }, uReach: { value: 1 } };
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms, depthTest: false, depthWrite: false, toneMapped: false, defines: { STEPS: steps }, vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: FRAGMENT }));
  quad.frustumCulled = false; const page = new THREE.Scene(), eye = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); page.add(quad);
  const stage = new THREE.Scene(), materials = new Map(), found = [], own = [], clear = new THREE.Color(), PEOPLE = 64;
  const shoes = [shoeMesh(PEOPLE)], rods = new THREE.Scene();        // one mesh for each picture of bones: the men on the field, the people at the sideline
  // a material that is lent to two kinds of mesh in turn is looked up anew at every change, by a text of a hundred words: one for each kind
  const materialOf = (o) => { const key = o.customDepthMaterial || (o.isInstancedMesh ? 'instanced' : o.isBatchedMesh ? 'batched' : 'plain'); let m = materials.get(key); if (!m) materials.set(key, m = slabMaterial(o.customDepthMaterial)); return m; };
  /** Everybody who is about to throw a shadow gets a pair of shoes: the bodies' own list says which rows of bones are in use. */
  function lace() {
    for (const s of shoes) s.geometry.instanceCount = 0;
    for (const o of found) {
      const who = o.customDepthMaterial && o.geometry.attributes.aWho, bones = who && o.customDepthMaterial.userData.bones; if (!bones) continue; let s = shoes.find((q) => q.geometry.instanceCount && q.material.uniforms.uBones.value === bones.value) || shoes.find((q) => !q.geometry.instanceCount); if (!s) shoes.push(s = shoeMesh(PEOPLE)); s.material.uniforms.uBones.value = bones.value;
      const feet = s.geometry.attributes.aFoot, m = Math.min(o.userData.count || 0, PEOPLE - s.geometry.instanceCount / 2); for (let i = 0; i < m; i++) for (let side = 0; side < 2; side++) { const n = s.geometry.instanceCount++; feet.array[n * 2] = who.array[i * 2]; feet.array[n * 2 + 1] = side; } feet.needsUpdate = true;
    }
    if (uniforms.uSunSteps.value) for (let i = 0; i < shoes.length; i++) { if (!rods.children[i]) rods.add(createRods(PEOPLE, uniforms)); rods.children[i].follow(shoes[i]); }
  }
  return {
    texture: target.texture, slabs: slabs.texture, size, to, strip, targets: { slabs, shade: target },
    setLamps(arms, sun, open = 0) {
      let total = 0; arms.forEach((v, i) => { uniforms.uArms.value[i].set(...v); total += v[2]; });
      uniforms.uReach.value = TALL * Math.max(...arms.map((v) => Math.hypot(v[0], v[1])), sun ? Math.hypot(sun[0], sun[1]) : 0);
      uniforms.uOpen.value = Math.max(1e-3, total * open / Math.max(1e-3, 1 - open));
      if (sun) uniforms.uSunArm.value.set(...sun); uniforms.uSunSteps.value = sun ? Math.min(26, Math.round(8 + 6 * Math.hypot(sun[0], sun[1]))) : 0;   // a low sun throws long shadows
    },
    draw(camera, focus, roots) {
      stripMatrices(fitStrip(camera, focus, strip), to, from, above.projectionMatrix);
      castersIn(roots, found); own.length = 0;
      // The casters stay children of the real scene; this list only lets one pass find them, in another material.
      for (const o of found) { const m = materialOf(o); own.push(o.material); o.onBeforeShadow(renderer, o, camera, above, o.geometry, m, null); o.material = m; }
      lace(); stage.children = [...found, ...shoes];
      const was = renderer.shadowMap.enabled, back = renderer.getRenderTarget(), alpha = renderer.getClearAlpha(), auto = renderer.autoClear; renderer.getClearColor(clear);
      renderer.shadowMap.enabled = false; renderer.autoClear = true; renderer.setClearColor(0x000000, 0);
      renderer.setRenderTarget(slabs); renderer.render(stage, above); renderer.setRenderTarget(target); renderer.render(page, eye);
      if (uniforms.uSunSteps.value) { renderer.autoClear = false; renderer.render(rods, eye); }                       // the men's own long shadows, drawn sharp
      renderer.setRenderTarget(back); renderer.setClearColor(clear, alpha); renderer.autoClear = auto; renderer.shadowMap.enabled = was; stage.children = [];
      found.forEach((o, i) => { o.material = own[i]; o.onAfterShadow(renderer, o, camera, above, o.geometry, null, null); });
    },
    dispose() { slabs.dispose(); target.dispose(); quad.geometry.dispose(); quad.material.dispose(); for (const s of [...shoes, ...rods.children]) { s.geometry.dispose(); s.material.dispose(); } for (const m of materials.values()) m.dispose(); materials.clear(); },
  };
}
