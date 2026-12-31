// The house behind the game, the way the lens of a television camera shows it: out of focus. The men are sharp, what lies
// behind them is soft, and the eye knows at once where to look. A real lens (post.js) costs more than a phone or a small
// laptop has. So whatever stands outside the wall of the field is painted into a picture of its own, half as large and
// smeared, and hangs behind the game like the painted sky in a film studio: along the wall, and beyond it. That costs less than
// painting the house in full size, and nobody but a photographer sees the difference.
import * as THREE from 'three';
import { BAYS, insideWall, plan } from './stadium-shape.js';

/** The layer of everything outside the wall. */
export const HOUSE = 1;
const TAPS = 16, HIGHEST = 14;       // HIGHEST: metres. From higher up the house is what the picture is about

/** What stands outside: seen by every camera that asks for this layer. */
export const outside = (o) => o.traverse((x) => x.layers.set(HOUSE));

const HEAD = 'precision highp float; precision highp sampler2D; in vec2 vUv; layout(location = 0) out vec4 outColor; uniform sampler2D tMap;';
// First half as large again: a camera flash is a single bright dot, and sixteen looks at a dot are sixteen dots. Where nothing was painted (the ground in front of the wall) nothing counts.
const GATHER = /* glsl */`${HEAD} uniform vec2 uTexel;
void main() {
  vec4 sum = vec4(0.);
  for (int i = 0; i < 4; i++) { vec4 c = textureLod(tMap, vUv + (vec2(i & 1, i >> 1) - .5) * uTexel, 0.); sum += vec4(min(c.rgb, 9.), 1.) * step(.004, c.a); }
  outColor = sum * .25;
}`;
const SMEAR = /* glsl */`${HEAD} uniform vec2 uReach; uniform float uDim;
void main() {
  vec4 sum = textureLod(tMap, vUv, 0.) * .6;
  for (int i = 0; i < ${TAPS}; i++) { float a = float(i) * 2.399963, r = sqrt((float(i) + .5) / ${TAPS}.); sum += textureLod(tMap, vUv + vec2(cos(a), sin(a)) * r * uReach, 0.); }
  outColor = vec4(sum.rgb / max(sum.a, 1e-3) * uDim, 1.);
}`;

/**
 * const house = createHouse(renderer, scene, { config, Pass });   config.house: how large its picture is, in shares of the whole one
 *   paint(camera, width, height, { shot, dof })     before the picture of the game: true when the house has been painted and hangs there
 *   done(camera)                                    after it
 */
export function createHouse(renderer, scene, { config, format, samples, Pass }) {
  // along the wall, from below the turf to a little above the lens: beyond the wall the ground goes on, and nobody may see that. And one sheet as far away as can be
  const n = BAYS * 6, at = new Float32Array((n * 2 + 4) * 3), index = [], o = {};
  for (let i = 0; i < n; i++) { plan(i / 6, -0.17, o); at.set([o.x, 0, o.z, o.x, 1, o.z], i * 6); const a = i * 2, b = (i + 1) % n * 2; index.push(a, b, a + 1, b, b + 1, a + 1); }
  at.set([-1, 2, -1, 1, 2, -1, 1, 2, 1, -1, 2, 1], n * 6); const s = n * 2; index.push(s, s + 1, s + 2, s, s + 2, s + 3);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(at, 3)); g.setIndex(index);
  const material = new THREE.RawShaderMaterial({
    name: 'house', glslVersion: THREE.GLSL3, side: THREE.DoubleSide, toneMapped: false, uniforms: { tHouse: { value: null }, uPixel: { value: new THREE.Vector2() } },
    vertexShader: `precision highp float; in vec3 position; uniform mat4 modelViewMatrix, projectionMatrix; uniform vec3 cameraPosition;
      void main() { gl_Position = position.y > 1.5 ? vec4(position.xz, 1., 1.) : projectionMatrix * (modelViewMatrix * vec4(position.x, position.y > .5 ? cameraPosition.y + .5 : -.3, position.z, 1.)); }`,
    fragmentShader: 'precision highp float; precision highp sampler2D; layout(location = 0) out vec4 outColor; uniform sampler2D tHouse; uniform vec2 uPixel; void main() { outColor = vec4(textureLod(tHouse, gl_FragCoord.xy * uPixel, 0.).rgb, 1.); }',
  });
  const sheet = new THREE.Mesh(g, material); sheet.frustumCulled = false; sheet.renderOrder = 49; sheet.name = 'house'; sheet.visible = false; scene.add(sheet); // after everything solid: only what is seen of it is painted
  const gather = new Pass(GATHER, { tMap: null, uTexel: new THREE.Vector2() }), smear = new Pass(SMEAR, { tMap: null, uReach: new THREE.Vector2(), uDim: 1 }), clear = new THREE.Color(); let painted = null, small = null, soft = null, hung = false, updates = true, on = false, last = NaN, early = 4;
  const target = (w, h, more) => new THREE.WebGLRenderTarget(w, h, { type: format.hdr ? THREE.HalfFloatType : THREE.UnsignedByteType, format: THREE.RGBAFormat, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, ...more });

  function size(width, height) {
    const w = Math.max(8, Math.round(width * config.house)), h = Math.max(8, Math.round(height * config.house)); if (painted && painted.width === w && painted.height === h) return;
    if (!painted) { painted = target(w, h, { depthBuffer: true, samples }); painted.texture.name = 'house'; small = target(w >> 1, h >> 1); soft = target(w, h); } else { painted.setSize(w, h); small.setSize(w >> 1, h >> 1); soft.setSize(w, h); }
  }
  function blur(reach) {
    gather.uniforms.tMap.value = painted.texture; gather.uniforms.uTexel.value.set(1 / painted.width, 1 / painted.height); gather.draw(renderer, small);
    smear.uniforms.tMap.value = small.texture; smear.uniforms.uReach.value.set(reach / painted.width, reach / painted.height); smear.draw(renderer, soft);
  }
  return {
    sheet, get bytes() { return painted ? painted.width * painted.height * (8 + 12 * samples + 2 + 8) : 0; },
    /** The lens stands on the field, and the picture is about the men. That is settled when a shot begins: within one the house never turns soft or sharp at a stroke, unless the lens leaves the field. */
    fits(camera, shot) { const p = camera.matrixWorld.elements, inside = p[13] > 0.05 && insideWall(p[12], p[14], 0.4); if (shot === undefined || shot !== last) { on = p[13] < HIGHEST; last = shot; } on &&= inside; return on; },
    paint(camera, width, height, { shot, dof = 0 } = {}) {
      hung = this.fits(camera, shot); sheet.visible = hung;
      if (!hung) { if (early > 0) { early--; size(width, height); blur(0); } camera.layers.enable(HOUSE); return false; }       // (early: a game that opens high above the field finds its shaders built all the same)
      size(width, height); const e = camera.matrixWorld.elements, { shadowMap: map } = renderer, auto = map.autoUpdate, alpha = renderer.getClearAlpha(); renderer.getClearColor(clear);
      camera.layers.set(HOUSE); map.autoUpdate = false; renderer.setClearColor(0x000000, 0); renderer.setRenderTarget(painted); renderer.autoClear = true; renderer.render(scene, camera); renderer.setClearColor(clear, alpha); map.autoUpdate = auto;
      // the farther behind the men the wall is, the softer it gets
      let d = 90; for (const k of [0.35, 0, -0.35]) { const x = -e[8] * Math.cos(k) + e[10] * Math.sin(k), z = -e[10] * Math.cos(k) - e[8] * Math.sin(k), l = Math.hypot(x, z) || 1; let t = 2; const free = (m) => insideWall(e[12] + x / l * m, e[14] + z / l * m); while (t < d && free(t)) t += 8; for (let h = 4; h > 0.4; h /= 2) t += free(t) ? h : -h; d = Math.min(d, t); }
      const reach = painted.height * 0.0066 * (0.35 + 0.65 * THREE.MathUtils.smoothstep(d, 8, 50)) * (1 - 0.7 * THREE.MathUtils.smoothstep(dof, 0, 0.3));      // (a real lens does its part of it)
      blur(reach);
      material.uniforms.tHouse.value = soft.texture; material.uniforms.uPixel.value.set(1 / width, 1 / height);
      camera.layers.set(0); updates = scene.matrixWorldAutoUpdate; scene.matrixWorldAutoUpdate = false; return true;       // everything has been put in its place just now
    },
    done(camera) { if (hung) scene.matrixWorldAutoUpdate = updates; hung = sheet.visible = false; camera.layers.enable(0); camera.layers.enable(HOUSE); },
    dispose() { scene.remove(sheet); g.dispose(); material.dispose(); gather.dispose(); smear.dispose(); painted?.dispose(); small?.dispose(); soft?.dispose(); },
  };
}
