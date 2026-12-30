// Rain and snow in the air, and what they do to the game. One draw call: a box of drops or flakes that travels with
// the camera and repeats, so it never runs out and never needs JavaScript per drop.
import * as THREE from 'three';

/** What the simulation reads: grip of the cleats, grip on the ball, wind in m/s. */
export const CONDITIONS = {
  clear: { traction: 1, ballGrip: 1, wind: { x: 0.6, z: 0.8 } },
  cloudy: { traction: 1, ballGrip: 1, wind: { x: 1.8, z: 2.2 } },
  rain: { traction: 0.86, ballGrip: 0.82, wind: { x: 2.6, z: 1.6 } },
  snow: { traction: 0.76, ballGrip: 0.88, wind: { x: 2.2, z: -1.4 } },
};
const BOX = [34, 15, 34];                                    // metres

const VERTEX = /* glsl */`
attribute vec4 aSeed; uniform float uTime, uSnow, uPixel; uniform vec3 uVelocity, uBox; varying float vAcross, vAlong, vFade;
void main() {
  vec3 p = aSeed.xyz * uBox + uVelocity * uTime * (.8 + .4 * aSeed.w);
  if (uSnow > .5) p += vec3(sin(uTime * 1.3 + aSeed.w * 40.), 0., cos(uTime * 1.1 + aSeed.w * 70.)) * .35;
  p = mod(p - cameraPosition, uBox) - uBox * .5; vec4 a = viewMatrix * vec4(p + cameraPosition, 1.);
  vec3 fall = normalize(uVelocity); vec4 b = viewMatrix * vec4(p + cameraPosition - fall * mix(.24, .0, uSnow), 1.);
  float real = mix(.0035, .006 + .013 * aSeed.w * aSeed.w, uSnow), blur = real + .022 * smoothstep(3.6, .8, -a.z) * uSnow, size = max(blur, uPixel * -a.z * .75);   // never thinner than a pixel, only fainter; right at the lens a flake is out of focus
  vec2 along = uSnow > .5 ? vec2(0., 1.) : normalize(b.xy - a.xy + vec2(1e-5)), side = vec2(along.y, -along.x);
  vec4 q = mix(a, b, position.y); q.xy += side * position.x * size; if (uSnow > .5) q.y += (position.y - .5) * 2. * size;
  vAcross = position.x; vAlong = position.y * 2. - 1.; float ground = p.y + cameraPosition.y;
  vFade = smoothstep(mix(1.2, .5, uSnow), mix(4., 1.2, uSnow), -a.z) * smoothstep(19., 11., length(p)) * step(0., ground) * mix(.0085 / size, min(1., real * real * 1.5 / (size * size)) * (.55 + .45 * aSeed.w), uSnow);
  gl_Position = projectionMatrix * q;
}`;
const FRAGMENT = /* glsl */`
varying float vAcross, vAlong, vFade; uniform vec3 uColor; uniform float uSnow;
void main() { float a = uSnow > .5 ? smoothstep(1., .35, length(vec2(vAcross, vAlong))) : (1. - vAcross * vAcross) * (1. - vAlong * vAlong); a *= vFade; if (a < .01) discard; gl_FragColor = vec4(uColor, min(1., a)); }`;

// Where a drop hits the turf: a crown of water for a tenth of a second, somewhere else the next time.
const SPLASH_VERTEX = /* glsl */`
attribute vec4 aSeed; uniform float uTime; uniform vec3 uBox; varying vec2 vQ; varying float vAge, vFade;
float hash(float n) { return fract(sin(n) * 43758.5453); }
void main() {
  float beat = uTime * (5. + 3. * aSeed.w) + aSeed.y * 40., id = floor(beat); vAge = fract(beat);
  vec2 p = (aSeed.xz + vec2(hash(id + aSeed.w * 91.), hash(id * 1.7 + aSeed.x * 57.))) * uBox.xz; p = mod(p - cameraPosition.xz, uBox.xz) - uBox.xz * .5;
  vec4 a = viewMatrix * vec4(p.x + cameraPosition.x, .026, p.y + cameraPosition.z, 1.); vQ = vec2(position.x, position.y);
  a.xy += vec2(position.x, position.y * .9) * (.012 + .040 * vAge) * (.6 + .8 * aSeed.w); vFade = smoothstep(17., 9., length(p)) * smoothstep(1., 2., -a.z); gl_Position = projectionMatrix * a;
}`;
const SPLASH_FRAGMENT = /* glsl */`
varying vec2 vQ; varying float vAge, vFade; uniform vec3 uColor;
void main() {
  float ring = length(vec2(vQ.x, (vQ.y - .28) * 2.6)), drop = length(vec2(vQ.x * 3.2 + .3, (vQ.y - .25 - .6 * vAge) * 3.2));
  float a = (.55 * smoothstep(.30, .0, abs(ring - .20 - .55 * vAge)) + .7 * smoothstep(1., .2, drop)) * (1. - vAge) * vFade * .55; if (a < .01) discard; gl_FragColor = vec4(uColor, a);
}`;

export function createWeather({ config, group }) {
  const n = Math.round(11000 * config.particles), seed = new Float32Array(n * 4); let k = 5; for (let i = 0; i < seed.length; i++) { k = (k * 48271) % 2147483647; seed[i] = k / 2147483647; }
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 4)); g.instanceCount = n;
  const uniforms = { uTime: { value: 0 }, uSnow: { value: 0 }, uPixel: { value: 0.001 }, uVelocity: { value: new THREE.Vector3(0, -9, 0) }, uBox: { value: new THREE.Vector3(...BOX) }, uColor: { value: new THREE.Color() } };
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }));
  mesh.frustumCulled = false; mesh.renderOrder = 60; mesh.visible = false; mesh.name = 'weather'; group.add(mesh);
  const hits = new THREE.InstancedBufferGeometry(); hits.setAttribute('position', g.attributes.position); hits.setIndex(g.index); hits.setAttribute('aSeed', g.attributes.aSeed); hits.instanceCount = Math.round(2600 * config.particles);
  const splash = new THREE.Mesh(hits, new THREE.ShaderMaterial({ uniforms, vertexShader: SPLASH_VERTEX, fragmentShader: SPLASH_FRAGMENT, transparent: true, depthWrite: false, toneMapped: false })); splash.frustumCulled = false; splash.renderOrder = 59; splash.visible = false; splash.name = 'splashes'; group.add(splash);
  return {
    set(time, weather) {
      const w = CONDITIONS[weather]?.wind || CONDITIONS.clear.wind, snow = weather === 'snow'; mesh.visible = snow || weather === 'rain'; splash.visible = weather === 'rain';
      uniforms.uSnow.value = snow ? 1 : 0; uniforms.uVelocity.value.set(w.x, snow ? -1.5 : -9.5, w.z); uniforms.uColor.value.set(snow ? '#eef2f8' : '#b9c6d6').multiplyScalar(time === 'night' ? 0.85 : time === 'dusk' ? 0.8 : 1);
    },
    update(dt, camera, height) { uniforms.uTime.value += dt; uniforms.uPixel.value = 2 / (camera.projectionMatrix.elements[5] * height) * 0.5; },
    dispose() { g.dispose(); hits.dispose(); mesh.material.dispose(); splash.material.dispose(); },
  };
}
