// The shadows of men where the sun has no shadow map (tier low). Walking through the picture from above in steps, as shade.js
// does, tears the shadow of a leg into beads when the sun is low. So a man is taken as thirteen rods between his joints:
// the shadow of a rod is one flat shape on the grass, a band with round ends drawn out away from the sun, and a few hundred
// of them go straight into the finished picture of shadows. Whichever is darker counts.
import * as THREE from 'three';
import { B, REST } from '../anim/skeleton.js';

const at = (bone, x = 0, y = 0, z = 0) => ({ row: B[bone] * 3, p: [x, y, z].map((v, k) => v + REST[B[bone] * 3 + k]) });
const pair = (a, b, thick, thin) => ['L', 'R'].map((side) => [at(a + side), at(b + side), thick, thin]);
const RODS = [                                               // from, to, half as thick at each end: metres, in the pose the model was made in
  [at('head', 0, 0.09, 0.02), at('head', 0, 0.12, 0.02), 0.150, 0.150], [at('clavicleL', 0.16, 0.02), at('clavicleR', -0.16, 0.02), 0.120, 0.120], [at('chest'), at('hips', 0, 0.02), 0.190, 0.170],
  ...pair('upperArm', 'forearm', 0.085, 0.060), ...pair('forearm', 'hand', 0.060, 0.050), ...pair('thigh', 'shin', 0.110, 0.075), ...pair('shin', 'foot', 0.070, 0.050), ...pair('foot', 'toe', 0.050, 0.045),
];

const VERTEX = /* glsl */`
uniform highp sampler2D uBones; uniform mat3 uTo; uniform vec3 uSunArm; uniform float uSize;
attribute vec3 aTo; attribute vec4 aRod; attribute vec2 aCorner; attribute float aMan; varying vec4 vAt; varying vec3 vRod;
vec3 joint(vec3 rest, float row) {
  int r = int(row + .5), who = int(aMan + .5); vec4 p = vec4(rest, 1.);
  return vec3(dot(texelFetch(uBones, ivec2(r, who), 0), p), dot(texelFetch(uBones, ivec2(r + 1, who), 0), p), dot(texelFetch(uBones, ivec2(r + 2, who), 0), p));
}
void main() {
  vec3 a = joint(position, aRod.x), b = joint(aTo, aRod.y); float far = max(length(uSunArm.xy), 1e-3), press = inversesqrt(1. + far * far);
  vec2 away = -uSunArm.xy / far, side = vec2(-away.y, away.x), ga = a.xz - uSunArm.xy * a.y, gb = b.xz - uSunArm.xy * b.y;
  // seen in a frame pressed together along the sun the shadow of a ball is round again
  vec2 sa = vec2(dot(ga, away) * press, dot(ga, side)), way = vec2(dot(gb, away) * press, dot(gb, side)) - sa; float l = max(length(way), 1e-3); way /= l;
  float z = max(1e-3, max((uTo * vec3(ga, 1.)).z, (uTo * vec3(gb, 1.)).z)), room = max(aRod.z, aRod.w) + .055 + 2.4 * z / uSize;
  vec2 s = sa + way * mix(-room, l + room, aCorner.x) + vec2(-way.y, way.x) * aCorner.y * room;
  vec3 q = uTo * vec3(away * (s.x / press) + side * s.y, 1.);
  vAt = vec4(dot(s - sa, way), aCorner.y * room, l, mix(a.y, b.y, aCorner.x)); vRod = vec3(aRod.zw, q.z); gl_Position = vec4(q.xy * 2. - q.z, 0., q.z);
}`;
const FRAGMENT = /* glsl */`
uniform vec3 uSunArm; uniform float uSize; varying vec4 vAt; varying vec3 vRod;
void main() {
  float t = clamp(vAt.x / vAt.z, 0., 1.), off = length(vec2(vAt.x - t * vAt.z, vAt.y)) - mix(vRod.x, vRod.y, t), soft = .012 + .02 * clamp(vAt.w, 0., 2.) + 2.4 * vRod.z / uSize;      // what stands high throws a softer edge
  vec2 e = abs(gl_FragCoord.xy * 4. / uSize - 1.); float dark = (1. - smoothstep(-soft, soft, off)) * (1. - smoothstep(.96, 1., max(e.x, e.y)));
  gl_FragColor = vec4(1., 1., 1. - dark * uSunArm.z, 1.);
}`;

/** One set of rods for every picture of bones. of: the uniforms of shade.js. follow(shoes): the men who have shoes there. */
export function createRods(max, of) {
  const g = new THREE.InstancedBufferGeometry(), from = [], to = [], rod = [], corner = [], index = [];
  RODS.forEach(([a, b, thick, thin], i) => { for (const [u, v] of [[0, -1], [0, 1], [1, -1], [1, 1]]) { from.push(...a.p); to.push(...b.p); rod.push(a.row, b.row, thick, thin); corner.push(u, v); } index.push(...[0, 1, 2, 2, 1, 3].map((k) => k + i * 4)); });
  for (const [name, list, size] of [['position', from, 3], ['aTo', to, 3], ['aRod', rod, 4], ['aCorner', corner, 2]]) g.setAttribute(name, new THREE.Float32BufferAttribute(list, size));
  const men = new THREE.InstancedBufferAttribute(new Float32Array(max), 1).setUsage(THREE.DynamicDrawUsage); g.setAttribute('aMan', men); g.setIndex(index); g.instanceCount = 0;
  const material = new THREE.ShaderMaterial({ uniforms: { uBones: { value: null }, uTo: of.uTo, uSunArm: of.uSunArm, uSize: of.uSize }, vertexShader: VERTEX, fragmentShader: FRAGMENT, side: THREE.DoubleSide, depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.CustomBlending, blendEquation: THREE.MinEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
  const mesh = new THREE.Mesh(g, material); mesh.frustumCulled = false;
  mesh.follow = (shoes) => { const n = shoes.geometry.instanceCount / 2, feet = shoes.geometry.attributes.aFoot.array; for (let i = 0; i < n; i++) men.array[i] = feet[i * 4]; men.needsUpdate = true; g.instanceCount = n; material.uniforms.uBones.value = shoes.material.uniforms.uBones.value; };
  return mesh;
}
