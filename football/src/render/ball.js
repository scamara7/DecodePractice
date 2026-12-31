// The football: a real shape (between an ellipse and a circular arc, like the pro ball), pebbled leather, seams, laces.
import * as THREE from 'three';
import { BALL } from '../core/units.js';

const A = BALL.A, R = BALL.B, RC = (A * A + R * R) / (2 * R);
/** Radius of the ball at distance x from its middle. */
export const ballProfile = (x) => {
  const u = Math.min(1, Math.abs(x) / A), arc = Math.sqrt(Math.max(0, RC * RC - x * x)) - (RC - R), ell = R * Math.sqrt(Math.max(0, 1 - u * u));
  return Math.max(0, 0.62 * arc + 0.38 * ell);
};

function leather() {
  const seg = 48, ring = 40, pos = [], nor = [], uv = [], idx = [];
  for (let i = 0; i <= ring; i++) {
    const t = -Math.cos((i / ring) * Math.PI), x = t * A, r = ballProfile(x), e = 0.0008;
    const dr = (ballProfile(Math.min(A, x + e)) - ballProfile(Math.max(-A, x - e))) / (2 * e), l = Math.hypot(1, dr);
    for (let j = 0; j <= seg; j++) {
      const a = (j / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      pos.push(r * s, r * c, x); nor.push(s / l, c / l, -dr / l); uv.push(j / seg, i / ring);
    }
  }
  for (let i = 0; i < ring; i++) for (let j = 0; j < seg; j++) { const a = i * (seg + 1) + j, b = a + seg + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

function laces() {
  const parts = [], add = (g, x, y, z, rx = 0, ry = 0) => { g.rotateX(rx); g.rotateY(ry); g.translate(x, y, z); parts.push(g.index ? g.toNonIndexed() : g); };
  for (let i = -3.5; i <= 3.5; i++) { // eight crossings, bent over the crown
    const z = i * 0.0122, y = ballProfile(z);
    const c = new THREE.CatmullRomCurve3([-1, -0.55, 0, 0.55, 1].map((k) => new THREE.Vector3(k * 0.0155, y + 0.0026 - k * k * 0.0034, z)));
    add(new THREE.TubeGeometry(c, 8, 0.0021, 5), 0, 0, 0);
  }
  for (const s of [-1, 1]) { // the two cords along the seam
    const c = new THREE.CatmullRomCurve3([-0.05, -0.025, 0, 0.025, 0.05].map((z) => new THREE.Vector3(s * 0.0034, ballProfile(z) + 0.0012, z)));
    add(new THREE.TubeGeometry(c, 14, 0.0016, 5), 0, 0, 0);
  }
  const n = parts.reduce((s, g) => s + g.attributes.position.count, 0), pos = new Float32Array(n * 3), nor = new Float32Array(n * 3);
  let o = 0; for (const g of parts) { pos.set(g.attributes.position.array, o); nor.set(g.attributes.normal.array, o); o += g.attributes.position.array.length; g.dispose(); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  return g;
}

// leather, laces and how it shines: the one everybody plays with, and those that are earned (src/football/goals.js)
const SKIN = { game: ['#7a3517', '#efeae0', 0.62], night: ['#1b1b1f', '#ffcc00', 0.5], old: ['#9c6636', '#5a3a1c', 0.82], white: ['#e9e7df', '#d8432a', 0.55], cup: ['#dde1e6', '#a9aeb5', 0.2, 0.85] }; // (the last: metal)
/** Returns { group, set(p, axis, roll, size), wear(which) }. */
export function createBall() {
  const group = new THREE.Group();
  const skin = new THREE.MeshPhysicalMaterial({ color: '#7a3517', roughness: 0.62, clearcoat: 0.12, clearcoatRoughness: 0.5 });
  skin.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vObj;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vObj;
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
// pebble height: rounded bumps on a jittered grid wrapped round the ball
float pebble(vec2 p){ vec2 i = floor(p), f = fract(p); float d = 1.0; for (int y=-1;y<=1;y++) for (int x=-1;x<=1;x++){ vec2 g = vec2(x,y); vec2 o = vec2(h21(i+g), h21(i+g+7.7)); d = min(d, length(g + 0.25 + 0.5*o - f)); } return smoothstep(0.55, 0.12, d); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
float ang = atan(vObj.x, vObj.y);
float px = length(fwidth(vObj.xy)) + 1e-6;
float r0 = length(vObj.xy);
float seam = min(abs(sin(ang * 2.0)) * 0.5 * r0, 1.0);
float groove = 1.0 - smoothstep(0.0006, 0.0018 + px, seam);
diffuseColor.rgb *= mix(1.0, 0.45, groove);
float worn = 0.9 + 0.2 * h21(floor(vObj.yz * 90.0));
diffuseColor.rgb *= worn;
// printed bands near the tips, half way round like a game ball
float band = smoothstep(0.0012 + px, 0.0, abs(abs(vObj.z) - 0.088) - 0.0062) * step(-0.2, cos(ang));
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.84, 0.78), band * 0.94);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{ vec2 pc = vec2(ang * r0, vObj.z) * 620.0; float fade = clamp(1.4 - fwidth(pc.x) * 1.2, 0.0, 1.0);
  float hgt = pebble(pc) * fade * 0.00045 - groove * 0.0006;
  vec3 dx = dFdx(vViewPosition), dy = dFdy(vViewPosition); float hx = dFdx(hgt), hy = dFdy(hgt);
  vec3 r1 = cross(dy, normal), r2 = cross(normal, dx); float det = dot(dx, r1);
  normal = normalize(abs(det) * normal - sign(det) * (hx * r1 + hy * r2)); }`);
  };
  const body = new THREE.Mesh(leather(), skin);
  const lace = new THREE.Mesh(laces(), new THREE.MeshStandardMaterial({ color: '#efeae0', roughness: 0.8 }));
  body.castShadow = lace.castShadow = true;
  group.add(body, lace);
  const z = new THREE.Vector3(0, 0, 1), ax = new THREE.Vector3(), q = new THREE.Quaternion(), q2 = new THREE.Quaternion();
  return {
    group, material: skin,
    wear(which) { const [color, thread, rough, metal = 0] = SKIN[which] || SKIN.game; skin.color.set(color); skin.roughness = rough; skin.metalness = metal; lace.material.color.set(thread); },
    set(p, axis, roll = 0, size = 1) {
      group.position.set(p.x, p.y, p.z); group.scale.setScalar(size);
      ax.set(axis.x, axis.y, axis.z).normalize();
      q.setFromUnitVectors(z, ax); q2.setFromAxisAngle(z, roll);
      group.quaternion.copy(q).multiply(q2);
    },
  };
}
