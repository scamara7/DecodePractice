// The rest of both teams. A club travels with fifty-three men, and whoever does not play stands in a thick line behind the white
// border. The front of that line are bodies (sideline-people.js); behind them stand pictures of the same bodies: a dozen men a
// team pose for a camera on five sides, once, in the light of this game, and everybody in the line is one of those pictures on
// a card that turns to the lens. One draw call for the lot, and nothing to work out while the game runs.
import * as THREE from 'three';
import { FIELD, LANE } from '../core/units.js';
import { hdrFormat } from './post.js';

const RAD = Math.PI / 180, VIEWS = [-66, -24, 24, 66, 180], AWAY = 40, UP = 8 * RAD, WIDE = 1.25, TALL = 2.5, LOW = 0.12;      // from where they are photographed: degrees from a man's nose, metres; and how much of the world one picture shows
// job, posture, clothes, helmet on. The last three are for good news.
const SITTERS = [['idle', 'hips', 'kit'], ['idle', 'folded+wide', 'kit', 1], ['idle', 'slouch', 'kit'], ['idle', 'folded', 'kit'], ['idle', 'hips+slouch', 'kit', 1], ['idle', 'under+wide', 'kit'], ['coach', 'folded+wide', 'coach'], ['coach', 'sheet', 'coach'], ['trainer', 'behind', 'staff'], ['idle', 'up', 'kit'], ['idle', 'fist+wide', 'kit', 1], ['coach', 'up+wide', 'coach']];
const COLS = SITTERS.length, CALM = 9, KITS = 6;
const SIZE = { low: 48, medium: 96, high: 112, ultra: 128 }, EACH = { low: 26, medium: 40, high: 46, ultra: 50 };

const VERTEX = /* glsl */`
#include <common>
#include <fog_pars_vertex>
attribute vec4 aSpot, aMan; uniform vec4 uBall, uEdge; uniform vec3 uShade; uniform vec2 uGlad, uDim; uniform float uTime; varying vec2 vUv; varying float vFlat, vNear; varying vec3 vTone;
void main() {
  vec2 p = aSpot.xy, off = p - uBall.xy; float side = aMan.x * 2. - 1., seed = aSpot.w, near = 1. - smoothstep(1.5, 5., length(off)), open = side * uBall.x > 0. ? smoothstep(${(FIELD.HALF_W + LANE.from).toFixed(3)}, ${(FIELD.HALF_W + LANE.to).toFixed(3)}, abs(uBall.x)) : 0.;
  p += (off / max(length(off), .1) * .5 + vec2(side, 0.)) * near * 1.7 * (1. - open); p.y += (off.y < 0. ? -1. : 1.) * ${LANE.near.toFixed(2)} * max(0., 1. - abs(off.y) / ${LANE.far.toFixed(2)}) * open;   // (units.js: lane)
                                      // here comes the ball carrier: back!
  vec2 to = cameraPosition.xz - p; vNear = smoothstep(4.3, 5.1, length(to)); to /= max(length(to), .01);                 // (a picture of a man is no man: whoever comes too close to the lens steps out of it)
  vec2 right = vec2(to.y, -to.x);
  float rel = mod(atan(to.x, to.y) - aSpot.z + PI, PI2) - PI, view = abs(rel) > 2. ? 4. : clamp(floor((rel + 1.5708) / .7854), 0., 3.);
  float glad = step(seed, aMan.x < .5 ? uGlad.x : uGlad.y), col = glad > .5 ? ${CALM}. + floor(fract(seed * 17.3) * ${COLS - CALM}.) : aMan.y;
  vec3 W; vFlat = position.z;
  if (position.z > .5) { W = vec3(p.x, .035, p.y) + vec3(right.x, 0., right.y) * (position.x - .5) * 1.25 + vec3(to.x, 0., to.y) * (position.y - .5) * .9; vUv = position.xy; }
  else {
    float y = position.y * ${TALL} - ${LOW};
    W = vec3(p.x, y * aMan.z, p.y) + vec3(right.x, 0., right.y) * ((position.x - .5) * ${WIDE} + sin(uTime * .6 + seed * 50.) * .016 * max(0., y)); W.y += glad * abs(sin(uTime * 6.5 + seed * 40.)) * .16;
    vUv = (vec2(col, aMan.x * ${VIEWS.length}. + view) + position.xy) / vec2(${COLS}., ${VIEWS.length * 2}.);
  }
  float shade = uEdge.w > 0. && dot(uEdge.xy, p) < uEdge.z ? 1. : 0., taken = aMan.x < .5 ? uDim.x : uDim.y;           // where he stands, and where he was photographed
  vTone = vec3(aMan.w) * (shade == taken ? vec3(1.) : shade > .5 ? uShade : 1. / uShade);
  vec4 mvPosition = viewMatrix * vec4(W, 1.); gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const FRAGMENT = /* glsl */`
#include <common>
#include <fog_pars_fragment>
uniform sampler2D uMen; varying vec2 vUv; varying float vFlat, vNear; varying vec3 vTone;
void main() {
  vec4 t = texture2D(uMen, vUv, -.4); float edge = max(fwidth(t.a), .04);
  if (vFlat > .5) { vec2 q = vUv * 2. - 1.; gl_FragColor = vec4(0., 0., 0., .55 * vNear * smoothstep(1., .1, length(q))); return; }      // where he stands
  float a = clamp((t.a - .45) / edge + .5, 0., 1.); if (a < .04) discard;
  vec3 c = t.rgb / max(t.a, .02); c *= c; gl_FragColor = vec4(c / (1.02 - c) * vTone, 1.);
  #include <fog_fragment>
  a *= vNear; gl_FragColor = vec4(gl_FragColor.rgb * a, a);
}`;

/** people: createSidelinePeople() with COLS rows to spare. taken: [{ x, z }] where somebody stands already. */
export function createSquads({ renderer, scene, group, people, taken, quality }) {
  const w = SIZE[quality] || 64, h = w * 2, rows = VIEWS.length, format = hdrFormat(renderer, false), each = EACH[quality] || 40;
  const men = new THREE.WebGLRenderTarget(COLS * w, rows * 2 * h, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const uniforms = { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uMen: { value: men.texture }, uBall: { value: new THREE.Vector4(0, 0, 0, 0) }, uEdge: { value: new THREE.Vector4(0, 0, -1, 0) }, uShade: { value: new THREE.Vector3(1, 1, 1) }, uGlad: { value: new THREE.Vector2() }, uDim: { value: new THREE.Vector2() }, uTime: { value: 0 } };

  // ---- where they stand ----
  let k = 9176; const rnd = () => { k = (k * 48271) % 2147483647; return k / 2147483647; }, crowd = taken.map((t) => [t.x, t.z]), spots = [];
  for (const side of [0, 1]) for (let i = 0; i < each; i++) for (let tries = 0; tries < 14; tries++) {
    const s = side ? 1 : -1, off = 3.7 + rnd() ** 1.5 * 3.0, z = (rnd() + rnd() - 1) * 14 + (rnd() * 2 - 1) * 17, x = s * (FIELD.HALF_W + off);        // thickest around midfield, nobody past the benches
    if (Math.abs(z) > 29 || crowd.some((c) => Math.hypot(c[0] - x, c[1] - z) < 0.62)) continue;
    const kit = rnd() < 0.74, k0 = kit ? 0 : KITS, many = kit ? KITS : CALM - KITS, first = Math.floor(rnd() * many), alone = (c) => { let d = 99; for (const o of spots) if (o.man[0] === side && o.man[1] === c) d = Math.min(d, Math.hypot(o.x - x, o.z - z)); return d; };
    let col = k0 + first, best = -1; for (let q = 0; q < many; q++) { const c = k0 + (first + q) % many, d = Math.min(6, alone(c)); if (d > best) { best = d; col = c; } }                    // no twins next to each other
    crowd.push([x, z]); spots.push({ x, z, spot: [x, z, -s * Math.PI / 2 + (rnd() - 0.5) * 0.5, rnd()], man: [side, col, 0.95 + rnd() * 0.10, 0.82 + rnd() * 0.24] }); break;
  }
  const card = new THREE.InstancedBufferGeometry(), aSpot = new THREE.InstancedBufferAttribute(new Float32Array(spots.length * 4), 4), aMan = new THREE.InstancedBufferAttribute(new Float32Array(spots.length * 4), 4);
  card.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0], 3)); card.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]); card.setAttribute('aSpot', aSpot); card.setAttribute('aMan', aMan); card.instanceCount = spots.length;
  const material = new THREE.ShaderMaterial({ uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, premultipliedAlpha: true, fog: true, side: THREE.DoubleSide, toneMapped: false }), mesh = new THREE.Mesh(card, material);
  mesh.frustumCulled = false; mesh.name = 'squads'; mesh.visible = false; group.add(mesh);
  const last = new THREE.Vector3(1e9, 0, 0);
  /** Far ones first, so that soft edges lie on what is behind them. */
  function sort(eye) {
    if (last.distanceToSquared(eye) < 2) return; last.copy(eye); for (const s of spots) s.d = (s.x - eye.x) ** 2 + (s.z - eye.z) ** 2; spots.sort((a, b) => b.d - a.d);
    spots.forEach((s, i) => { aSpot.array.set(s.spot, i * 4); aMan.array.set(s.man, i * 4); }); aSpot.needsUpdate = aMan.needsUpdate = true;
  }

  // ---- the photographs: one at a time, because no picture of the game waits for all of them ----
  const seeds = SITTERS.map(() => [rnd(), rnd(), rnd(), rnd(), rnd()]), lens = new THREE.PerspectiveCamera(2 * Math.atan(TALL / 2 / AWAY) / RAD, COLS * WIDE / TALL, 10, 80), to = new THREE.Vector3(); let shot = 0, desk = null, rough = null;
  function layOut() {
    const print = new THREE.ShaderMaterial({ uniforms: { tMap: { value: null } }, depthTest: false, depthWrite: false, blending: THREE.NoBlending, toneMapped: false,
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: 'uniform sampler2D tMap; varying vec2 vUv; void main() { vec4 t = texture2D(tMap, vUv); vec3 c = t.rgb / max(t.a, .01); gl_FragColor = vec4(sqrt(c / (1. + c)) * t.a, t.a); }' });
    const sheet = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), print), table = new THREE.Scene(); sheet.frustumCulled = false; table.add(sheet); return { print, table, flat: new THREE.Camera(), clear() { print.dispose(); sheet.geometry.dispose(); } };
  }
  /** Takes the next one. True when it was the last, false when more are to come or nothing was drawn: a tool that steps through a game quickly switches the renderer off. */
  function photograph(lights) {
    desk ||= layOut(); rough ||= new THREE.WebGLRenderTarget(COLS * w * 2, h * 2, { type: format.type, format: format.format }); const { print, table, flat } = desk; print.uniforms.tMap.value = rough.texture; const side = shot < rows ? 0 : 1, v = shot % rows, before = renderer.info.render.frame;
    // everybody and everything else leaves the picture; only the lamps stay
    const gone = [], hide = (o) => { if (o.visible && !o.isLight && o !== people.group && o !== group) { o.visible = false; gone.push(o); } }; scene.children.forEach(hide); group.children.forEach(hide);
    const was = renderer.getClearColor(new THREE.Color()), alpha = renderer.getClearAlpha(), tone = renderer.toneMapping, target = renderer.getRenderTarget(), auto = renderer.autoClear, sun = lights.key.intensity; renderer.toneMapping = THREE.NoToneMapping; renderer.autoClear = true; renderer.setClearColor(0, 0);
    const s = side ? 1 : -1, x = s * (FIELD.HALF_W + 4), yaw = -s * Math.PI / 2, edge = uniforms.uEdge.value, line = spots.filter((o) => o.man[0] === side), dim = edge.w > 0 && line.filter((o) => edge.x * o.x + edge.y * o.z < edge.z).length > line.length / 2, deg = VIEWS[v];
    uniforms.uDim.value.setComponent(side, dim ? 1 : 0); lights.key.intensity = dim ? 0 : sun;                        // a side that lies in the shadow of the stands is photographed there
    to.set(Math.sin(yaw + deg * RAD), 0, Math.cos(yaw + deg * RAD));
    SITTERS.forEach(([job, posture, wears, helmet], c) => {
      const [a, b, d, e, f] = seeds[c], big = wears === 'kit' && b < 0.45, at = (c - (COLS - 1) / 2) * WIDE;
      people.sit(c, { job, wears, side, helmet: !!helmet, x: x + to.z * at, z: -to.x * at, yaw: yaw + (a - 0.5) * 0.5, seed: d, skin: e, number: 10 + Math.floor(((f + side * 0.37) % 1) * 88), height: big ? 1.92 : 1.78 + a * 0.1, bulk: big ? 0.72 + f * 0.28 : 0.25 + f * 0.25 }, posture, v === 0);
    });
    lens.position.set(x + to.x * AWAY * Math.cos(UP), TALL / 2 - LOW + AWAY * Math.sin(UP), to.z * AWAY * Math.cos(UP)); lens.lookAt(x, TALL / 2 - LOW, 0); lens.updateMatrixWorld();
    lights.update({ x: s * 18, z: 0 }, lens, []); people.pose(lens); renderer.setRenderTarget(rough); renderer.render(scene, lens);
    men.texture.generateMipmaps = side === 1 && v === rows - 1; men.viewport.set(0, (side * rows + v) * h, COLS * w, h); men.scissor.copy(men.viewport); men.scissorTest = true; renderer.setRenderTarget(men); renderer.render(table, flat);
    lights.key.intensity = sun; for (const o of gone) o.visible = true; people.leave(); renderer.setRenderTarget(target); renderer.setClearColor(was, alpha); renderer.toneMapping = tone; renderer.autoClear = auto;
    if (renderer.info.render.frame !== before) shot++; if (shot < rows * 2) return false; rough.dispose(); rough = null; shot = 0; return mesh.visible = true;
  }
  let glad = 0, side = 0;
  return {
    mesh,
    /** The next photograph, or all that are left; true when none is. */
    develop(lights, all = false) { for (;;) { const n = shot; if (photograph(lights)) return true; if (!all || shot === n) return false; } },
    /** Other clothes, other light: from the first one on. */
    again() { shot = 0; },
    /** light: what the turf knows about it (lights.js): who stands in the shadow of the building gets the light of the sky only. */
    lit({ uEdge, uAmbient, uKey, uSunMap }) { uniforms.uEdge.value.copy(uEdge.value); const a = uAmbient.value, b = uKey.value; uniforms.uShade.value.set(a.r / (a.r + b.r * 0.45), a.g / (a.g + b.g * 0.45), a.b / (a.b + b.b * 0.45)); },
    react(kind, good) { const long = { touchdown: 6, turnover: 4, sack: 2.6, score: 3 }[kind]; if (!long) return; glad = long; side = good > 0 ? 0 : 1; },
    update(dt, { camera, focus }) {
      uniforms.uTime.value += dt; glad = Math.max(0, glad - dt); uniforms.uGlad.value.setComponent(side, 0.85 * Math.min(1, glad)); uniforms.uGlad.value.setComponent(1 - side, 0); uniforms.uBall.value.set(focus.x, focus.z, 0, 0); sort(camera.position);
    },
    dispose() { men.dispose(); rough?.dispose(); desk?.clear(); card.dispose(); material.dispose(); },
  };
}
export const SPARE = COLS;
