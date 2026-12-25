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
  float size = max(mix(.0035, .015 + .014 * aSeed.w, uSnow), uPixel * -a.z * .75);           // never thinner than a pixel, only fainter
  vec2 along = uSnow > .5 ? vec2(0., 1.) : normalize(b.xy - a.xy + vec2(1e-5)), side = vec2(along.y, -along.x);
  vec4 q = mix(a, b, position.y); q.xy += side * position.x * size; if (uSnow > .5) q.y += (position.y - .5) * 2. * size;
  vAcross = position.x; vAlong = position.y * 2. - 1.; float ground = p.y + cameraPosition.y;
  vFade = smoothstep(mix(2.2, .8, uSnow), mix(6., 2.4, uSnow), -a.z) * smoothstep(19., 11., length(p)) * step(0., ground) * mix(.0060, .026, uSnow) / size;
  gl_Position = projectionMatrix * q;
}`;
const FRAGMENT = /* glsl */`
varying float vAcross, vAlong, vFade; uniform vec3 uColor; uniform float uSnow;
void main() { float a = uSnow > .5 ? smoothstep(1., .35, length(vec2(vAcross, vAlong))) : (1. - vAcross * vAcross) * (1. - vAlong * vAlong); a *= vFade; if (a < .01) discard; gl_FragColor = vec4(uColor, min(1., a)); }`;

export function createWeather({ config, group }) {
  const n = Math.round(11000 * config.particles), seed = new Float32Array(n * 4); let k = 5; for (let i = 0; i < seed.length; i++) { k = (k * 48271) % 2147483647; seed[i] = k / 2147483647; }
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 4)); g.instanceCount = n;
  const uniforms = { uTime: { value: 0 }, uSnow: { value: 0 }, uPixel: { value: 0.001 }, uVelocity: { value: new THREE.Vector3(0, -9, 0) }, uBox: { value: new THREE.Vector3(...BOX) }, uColor: { value: new THREE.Color() } };
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }));
  mesh.frustumCulled = false; mesh.renderOrder = 60; mesh.visible = false; mesh.name = 'weather'; group.add(mesh);
  return {
    set(time, weather) {
      const w = CONDITIONS[weather]?.wind || CONDITIONS.clear.wind, snow = weather === 'snow'; mesh.visible = snow || weather === 'rain';
      uniforms.uSnow.value = snow ? 1 : 0; uniforms.uVelocity.value.set(w.x, snow ? -1.5 : -9.5, w.z); uniforms.uColor.value.set(snow ? '#eef2f8' : '#b9c6d6').multiplyScalar(time === 'night' ? 0.85 : time === 'dusk' ? 0.8 : 1);
    },
    update(dt, camera, height) { uniforms.uTime.value += dt; uniforms.uPixel.value = 2 / (camera.projectionMatrix.elements[5] * height) * 0.5; },
    dispose() { g.dispose(); mesh.material.dispose(); },
  };
}
