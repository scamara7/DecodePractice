// What the house sets off when its team comes out, scores or wins: jets of flame behind the end line, fountains of sparks,
// smoke, rockets over the open end and paper from the roof. Every flame and every spark is worked out by the graphics card
// from the time since the show began; the program of a show is a list of cards with a moment for each. A show that is not
// running costs nothing. The lamps play along: play() tells how bright they are and how much fire lights the men.
import * as THREE from 'three';
import { FIELD } from '../core/units.js';
import { NOISE_GLSL } from './stadium-shaders.js';

const KIND = { flame: 0, smoke: 1, spark: 2, rocket: 3, paper: 4 }, FLAME_Z = FIELD.END_Z + 6.8, FLAME_X = [-21.5, -16.5, -6.2, 6.2, 16.5, 21.5];

const VERTEX = /* glsl */`
#include <common>
#include <fog_pars_vertex>
attribute vec4 aCue, aDice; uniform float uT, uEnd; uniform vec3 uFocus; varying vec2 vP; varying vec4 vHow; varying vec3 vTint; uniform vec3 uTints[3];
void main() {
  float kind = aCue.x, t = uT - aCue.z, seed = aDice.w; vec4 r = aDice; vec2 q = position.xy; vec3 at = vec3(0.); vec2 grow = vec2(0.), along = vec2(0., 1.); float on = step(0., t), life = 0.;
  vTint = uTints[int(floor(r.x * 2.999))];
  if (kind < .5) { life = t; on *= step(t, 1.2); at = vec3(aCue.y, 3.9, uEnd * ${FLAME_Z.toFixed(1)}); grow = vec2(2.5, 3.9); }
  else if (kind < 1.5) {                                                            // smoke: it goes on rising and spreading for some seconds
    float L = 3.4 + r.x * 1.4; life = t / L; on *= step(life, 1.); float rise = 1. - exp(-t * .9); at = vec3(aCue.y + (r.y - .5) * (1.6 + t) + t * .35, aCue.w * (.6 + rise * (1. + r.z)) + t * .5, uEnd * ${FLAME_Z.toFixed(1)} + (r.w - .5) * (1.5 + t)); grow = vec2(1.1 + 2.6 * sqrt(max(0., life))) * (.7 + .6 * r.y);
  } else if (kind < 2.5) {                                                          // sparks: each flies again and again while its fountain burns
    float period = .75 + r.x * .45, turn = floor(t / period), a = t - turn * period, h = fract(r.y + turn * .618), k = fract(r.z + turn * .377); on *= step(turn * period, aCue.w); life = a / period;
    vec3 v = vec3((h - .5) * 3.4, 9.5 + 4.5 * k, (fract(r.w + turn * .73) - .5) * 3.4); at = vec3(aCue.y, .3, uEnd * ${(FLAME_Z - 1.2).toFixed(1)}) + v * a - vec3(0., 4.9 * a * a, 0.); vec3 w = v - vec3(0., 9.8 * a, 0.); along = (viewMatrix * vec4(w, 0.)).xy; grow = vec2(.020, .035 * length(w));
  } else if (kind < 3.5) {                                                          // a rocket has burst: a ball of sparks that brakes in the air and falls
    life = t / 2.1; on *= step(life, 1.); float z = r.x * 2. - 1., a = r.y * PI2, s = sqrt(1. - z * z), k = 1. - exp(-2.7 * t), far = 15. + 9. * fract(aCue.w * 7.7); vec3 way = vec3(s * cos(a), z, s * sin(a)) * (.86 + .28 * r.z);
    at = vec3(aCue.y, 50. + 24. * fract(aCue.w * 3.3), uEnd * (150. + 40. * fract(aCue.w * 5.1))) + way * far * k - vec3(0., 1.9 * t * t, 0.); vec3 w = way * far * 2.7 * exp(-2.7 * t) - vec3(0., 3.8 * t, 0.); along = (viewMatrix * vec4(w, 0.)).xy; grow = vec2(.20, .34 + .075 * length(w)); vTint = uTints[int(floor(fract(aCue.w * 11.3) * 2.999))];
  } else {                                                                          // paper falls and turns; the lens always stands in the middle of it, every piece keeps its place in the world
    float drop = 1.2 + r.x * 1.1, way = t * drop + r.y * 22., n = floor(way / 22.); on *= step(r.z * 1.4, t) * step((n * 22. - r.y * 22.) / drop, aCue.w); at.y = 22. - (way - n * 22.);
    vec2 base = vec2(fract(r.z * 7.3 + n * .37), fract(r.w * 9.1 + n * .61)) * 32. + vec2(sin(t * .8 + r.w * 40.), cos(t * .7 + r.z * 40.)) * 1.2; at.xz = uFocus.xz + mod(base - uFocus.xz, 32.) - 16.;
    float turn = t * (3. + 4. * r.x) + r.w * 40.; along = vec2(sin(turn * .37), cos(turn * .37)); grow = vec2(.045, .075 * abs(cos(turn)) + .008); life = cos(turn);
  }
  vP = q; vHow = vec4(kind, life, seed, 1.);
  vec4 mvPosition = viewMatrix * vec4(at, 1.);
  if (kind < .5) { vec2 up = (viewMatrix * vec4(0., 1., 0., 0.)).xy; mvPosition.xyz += (viewMatrix * vec4(0., q.y * grow.y, 0., 0.)).xyz; mvPosition.x += q.x * grow.x; }
  else { along = length(along) > 1e-4 ? normalize(along) : vec2(0., 1.); if (kind > 1.5 && kind < 3.5) grow.x = max(grow.x, -mvPosition.z * (kind < 2.5 ? .0009 : .0017)); mvPosition.xy += vec2(along.y, -along.x) * q.x * grow.x + along * q.y * grow.y; }
  gl_Position = on > .5 ? projectionMatrix * mvPosition : vec4(0., 0., -9., 1.);
  #include <fog_vertex>
}`;
const FRAGMENT = /* glsl */`
#include <common>
#include <fog_pars_fragment>
uniform vec3 uAir; uniform float uHeat; varying vec2 vP; varying vec4 vHow; varying vec3 vTint;
${NOISE_GLSL}
void main() {
  float kind = vHow.x, t = vHow.y, seed = vHow.z; vec4 c;
  if (kind < .5) {                                                                  // gas under pressure: it shoots up, rolls over at the top, and when the valve shuts the fire climbs away and is gone
    float h = vP.y * .5 + .5, n = vnoise(vec2(vP.x * 1.7, h * 3.6 - t * 6.) + seed * 37.) * .60 + vnoise(vec2(vP.x * 3.9, h * 8. - t * 9.5) + seed * 71.) * .30 + vnoise(vec2(vP.x * 8., h * 17. - t * 13.)) * .14;
    float top = (1. - exp(-t * 8.)) * .96 + (n - .5) * .26, low = smoothstep(.52, 1.15, t) * 1.1, w = mix(.075, .52, smoothstep(.02, .80, h)) * (.75 + .5 * n), x = abs(vP.x + (n - .5) * .7 * h);
    float f = smoothstep(w, w * .30, x) * smoothstep(top, top - .20, h) * smoothstep(low - .12, low + .10, h + .02) * (.45 + 1.05 * n) * (1. - smoothstep(.95, 1.2, t));
    vec3 k = mix(vec3(.9, .07, .006), vec3(3.4, .82, .06), smoothstep(.06, .40, f)); k = mix(k, vec3(7.5, 3.9, .85), smoothstep(.42, .95, f)); f = min(1., f * 2.2); c = vec4(k * f, f * .8);
  } else if (kind < 1.5) {
    float r = length(vP), n = vnoise(vP * 1.6 + seed * 31. + t * 1.5) * .65 + vnoise(vP * 3.9 + seed * 17.) * .35, a = smoothstep(1., .15, r + (n - .5) * .7) * smoothstep(0., .08, t) * pow(max(0., 1. - t), 1.3) * .42; c = vec4((uAir * (.65 + .6 * n) + vec3(.80, .36, .12) * uHeat * n) * a, a);
  } else if (kind < 3.5) {
    float a = smoothstep(1., .2, abs(vP.x)) * smoothstep(1., .3, abs(vP.y)) * (1. - smoothstep(.55, 1., t)); vec3 k = kind < 2.5 ? mix(vec3(16., 11., 5.), vec3(8., 2.6, .5), t) : mix(vec3(14.), vTint * 16. + 1.4, smoothstep(0., .22, t)); c = vec4(k * a, 0.);
  } else c = vec4(vTint * uAir * (1.5 + .9 * t) * 1.3, 1.);
  if (c.a + max(c.r, c.g) < .004) discard;
  gl_FragColor = c;
}`;

/** home: whose colours the rockets and the paper have. amount: share of the sparks a tier can afford. */
export function createFire({ home, group, quality }) {
  const amount = { low: 0.5, medium: 0.8, high: 1.2, ultra: 1.8 }[quality] || 1, tints = [0, 1, 2].map(() => new THREE.Color());
  const dress = (C) => tints.forEach((t, i) => { t.set([C.primary, C.secondary, C.accent][i]); const m = Math.max(t.r, t.g, t.b, 0.02); if (m < 0.35) t.multiplyScalar(0.35 / m); }); dress(home.colors);      // (a dark blue spark would not be seen)
  const uniforms = { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uT: { value: 0 }, uEnd: { value: 1 }, uFocus: { value: new THREE.Vector3() }, uTints: { value: tints }, uAir: { value: new THREE.Color(0.3, 0.3, 0.32) }, uHeat: { value: 0 } };
  const material = new THREE.ShaderMaterial({ uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, premultipliedAlpha: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  let seed = 31; const rnd = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
  /** cues: [kind, across, moment, extra] times how many. */
  function show(cues, seconds, beats, dips = null) {
    const list = []; for (const [kind, x, at, extra = 0, many = 1] of cues) for (let i = 0; i < Math.max(1, Math.round(many)); i++) list.push([kind, x, at, extra, rnd(), rnd(), rnd(), rnd()]);
    const g = new THREE.InstancedBufferGeometry(), a = new Float32Array(list.length * 4), b = new Float32Array(list.length * 4); list.forEach((c, i) => { a.set(c.slice(0, 4), i * 4); b.set(c.slice(4), i * 4); });
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('aCue', new THREE.InstancedBufferAttribute(a, 4)); g.setAttribute('aDice', new THREE.InstancedBufferAttribute(b, 4)); g.instanceCount = list.length;
    const mesh = new THREE.Mesh(g, material); mesh.frustumCulled = false; mesh.visible = false; mesh.renderOrder = 21; mesh.name = 'fire'; group.add(mesh); return { mesh, seconds, beats, dips };
  }
  const jets = (at, xs = FLAME_X) => xs.map((x, i) => [KIND.flame, x, at + Math.abs(i - (xs.length - 1) / 2) * 0.06]), puffs = (at, n = 2) => FLAME_X.map((x) => [KIND.smoke, x, at + 0.45, 5.5, n]), fountain = (x, at, long, n) => [KIND.spark, x, at, long, n * amount];
  const rockets = (from, n, gap) => Array.from({ length: n }, (_, i) => [KIND.rocket, (rnd() - 0.5) * 120, from + i * gap + rnd() * 0.3, rnd(), 78 * amount]);
  const SHOWS = {
    // three times all jets, sparks between them, rockets for as long as he celebrates
    touchdown: show([...jets(0.05), ...jets(1.0), ...jets(1.95), ...puffs(0.05), ...puffs(1.95), fountain(-11.5, 0.3, 3.2, 70), fountain(11.5, 0.3, 3.2, 70), ...rockets(0.5, 7, 0.75)], 8, [0.05, 1.0, 1.95], [0.1, 4]),
    // the tunnel: a wall of smoke, an alley of sparks, and fire for the names
    entrance: show([...Array.from({ length: 5 }, (_, i) => jets(0.4 + i * 1.5, i % 2 ? [-6.2, 6.2] : FLAME_X)).flat(), ...[0, 1.2, 2.4, 3.6, 4.8].flatMap((t) => [-3, 0, 3].map((x) => [KIND.smoke, x, t, 0.9, 4])), ...puffs(0.4), ...[-4.6, 4.6].map((x) => fountain(x, 0.1, 7, 60))], 10, [0.4, 1.9, 3.4, 4.9, 6.4]),
    win: show([...jets(0.1), ...jets(1.3), ...puffs(0.1), ...rockets(0.2, 14, 0.6), [KIND.paper, 0, 0, 16, 900 * amount]], 24, [0.1, 1.3]),
  };
  let now = null; const state = { heat: 0, dim: 1, end: 1 };
  const api = {
    /** Whose colours the rockets and the paper have: { primary, secondary, accent }. */
    dress,
    /** end: which end line. */
    start(name, end = 1) { api.stop(); now = SHOWS[name] || null; if (!now) return; now.mesh.visible = true; uniforms.uT.value = 0; uniforms.uEnd.value = state.end = end || 1; },
    stop() { if (now) now.mesh.visible = false; now = null; state.heat = 0; state.dim = 1; },
    /** The light smoke and paper stand in. */
    air(r, g, b) { uniforms.uAir.value.setRGB(r, g, b); },
    /** { heat: how much fire burns, dim: how bright the lamps are, end } or null when nothing happens. */
    update(dt, camera) {
      if (!now) return null; const t = uniforms.uT.value += dt, e = camera.matrixWorld.elements; uniforms.uFocus.value.set(e[12] - e[8] * 11, 0, e[14] - e[10] * 11); let heat = 0;
      for (const b of now.beats) { const k = t - b; if (k > 0 && k < 1.2) heat += (1 - Math.exp(-9 * k)) * (1 - Math.max(0, k - 0.5) / 0.7); }
      state.heat = uniforms.uHeat.value = heat * (0.88 + 0.12 * Math.sin(t * 31) * Math.sin(t * 17.3));
      const d = now.dips; state.dim = d && t > d[0] ? 1 - 0.40 * (0.5 - 0.5 * Math.cos((t - d[0]) * 10.4)) * Math.max(0, Math.min(1, (d[1] - t) * 2)) : 1;       // never faster than twice a second
      if (t > now.seconds) { api.stop(); return { heat: 0, dim: 1, end: state.end }; } return state;
    },
    dispose() { for (const s of Object.values(SHOWS)) s.mesh.geometry.dispose(); material.dispose(); },
  };
  return api;
}
