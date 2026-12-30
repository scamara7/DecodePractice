// The people of the stands as photographs. Offline (tools/stadium) some dozens of invented fans were built, dressed, posed
// and photographed from all sides in soft stadium light. Here their pictures come off the disk and are put together on the
// graphics card as two mipmapped atlases: one with skin, hair and trousers in their own colours, one with the light that falls
// on whatever cloth the game wants to dye, plus the direction every point faces so that the sun can pick a side.
import * as THREE from 'three';
import { fetchJson } from '../core/bytes.js';
import { loadTexture } from './pictures.js';

const ROOT = new URL('../../assets/stadium/', import.meta.url).href;
export const SLOTS = 14, VIEWS = 5;                                   // poses per person; seen from 0, 42, 86, 138 and 180 degrees
const ANGLES = [0, 42, 86, 138, 180];
// which files, and how much smaller than the file the pictures are kept
const SIZES = { low: ['S', 0.75], medium: ['S', 1], high: ['L', 0.75], ultra: ['L', 1] };

async function picture(name) {
  const t = await loadTexture(ROOT + name); t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = false; t.minFilter = t.magFilter = THREE.LinearFilter; return t;
}

/** Loads and develops the pictures. Returns { uniforms, people: [{ top, side }], width, height, dispose } */
export async function loadPeople(renderer, tier) {
  const [file, scale] = SIZES[tier] || SIZES.high, [info, color, masks] = await Promise.all([fetchJson(`${ROOT}people.json`), picture(`people-${file}.webp`), picture(`people-${file}-m.webp`)]);
  const [W, H] = info.size, k = scale * (file === 'S' ? 0.5 : 1), width = Math.round(W * k / 4) * 4, height = Math.round(H * k / 4) * 4;
  const options = { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter };
  const own = new THREE.WebGLRenderTarget(width, height, { ...options, colorSpace: THREE.SRGBColorSpace }), dye = new THREE.WebGLRenderTarget(width, height, options);
  const material = new THREE.ShaderMaterial({
    uniforms: { tColor: { value: color }, tMask: { value: masks }, uPart: { value: 0 } }, depthTest: false, depthWrite: false, blending: THREE.NoBlending, toneMapped: false,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: /* glsl */`
      uniform sampler2D tColor, tMask; uniform float uPart; varying vec2 vUv;
      float panel(float n) { return texture2D(tMask, vec2(vUv.x, 1. - (n + 1. - vUv.y) / 3.5)).r; }
      float bend(float side) { return texture2D(tMask, vec2((vUv.x + side) * .5, vUv.y / 7.)).r; }
      void main() {
        float a = smoothstep(.04, .96, panel(0.));
        if (uPart < .5) { vec3 c = texture2D(tColor, vUv).rgb; gl_FragColor = vec4(c * c * a, a); }          // colours are stored as square roots
        else { float m = panel(1.), t = panel(2.); gl_FragColor = vec4(m * m * a, t * t * a, (bend(0.) - .5) * a + .5, (bend(1.) - .5) * a + .5); }
      }`,
  });
  const scene = new THREE.Scene(), sheet = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material), camera = new THREE.Camera(), before = renderer.getRenderTarget(), clear = renderer.autoClear; sheet.frustumCulled = false; scene.add(sheet);
  renderer.setRenderTarget(own); const built = renderer.compileAsync(scene, camera); renderer.setRenderTarget(before); await built;      // nobody stands still while the driver builds this one
  renderer.autoClear = true;
  for (const [i, target] of [own, dye].entries()) { material.uniforms.uPart.value = i; renderer.setRenderTarget(target); renderer.render(scene, camera); }
  renderer.setRenderTarget(before); renderer.autoClear = clear; material.dispose(); sheet.geometry.dispose(); color.dispose(); masks.dispose();

  // where every picture is, and how large it is in metres. A side nobody photographed borrows the nearest one.
  const table = new Float32Array(info.people.length * SLOTS * VIEWS * 8), known = new Map();
  for (const [p, s, a, x, y, w, h, mx, my, mw, mh] of info.cells) known.set(`${p},${s},${a}`, [x / W, 1 - (y + h) / H, (x + w) / W, 1 - y / H, mx, my, mw, mh]);
  info.people.forEach((_, p) => {
    for (let s = 0; s < SLOTS; s++) for (let v = 0; v < VIEWS; v++) {
      const cell = [ANGLES[v], ...[...ANGLES].sort((a, b) => Math.abs(a - ANGLES[v] + 1) - Math.abs(b - ANGLES[v] + 1))].map((a) => known.get(`${p},${s},${a}`) || known.get(`${p},${s % 2},${a}`)).find(Boolean);
      if (cell) table.set(cell, ((p * SLOTS + s) * VIEWS + v) * 8);
    }
  });
  const map = new THREE.DataTexture(table, SLOTS * VIEWS * 2, info.people.length, THREE.RGBAFormat, THREE.FloatType); map.minFilter = map.magFilter = THREE.NearestFilter; map.needsUpdate = true;
  return {
    people: info.people, target: own, width, height,
    uniforms: { uOwn: { value: own.texture }, uDyeLight: { value: dye.texture }, uTable: { value: map } },
    dispose() { own.dispose(); dye.dispose(); map.dispose(); },
  };
}

export const PEOPLE_GLSL = /* glsl */`
uniform sampler2D uTable;
/** One picture: its place in the atlas (left, bottom, right, top) and in the world (left, bottom, width, height; metres from the person's feet). */
void pictureOf(int who, int slot, int view, out vec4 place, out vec4 box) { ivec2 c = ivec2((slot * ${VIEWS} + view) * 2, who); place = texelFetch(uTable, c, 0); box = texelFetch(uTable, c + ivec2(1, 0), 0); }
/** Which side of a person who is turned by rel (radians, seen from the lens) the lens sees. */
int viewOf(float rel, float wobble) { float a = abs(rel) * 57.2958 + wobble; return a < 21. ? 0 : a < 64. ? 1 : a < 112. ? 2 : a < 160. ? 3 : 4; }
`;
