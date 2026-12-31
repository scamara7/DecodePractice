// Reads assets/models/athlete.bin (written by tools/model/export.py) into three.js geometry. Everything stays in the
// compact integer formats of the file; the GPU expands it.
import * as THREE from 'three';
import { SLOT } from './athlete-look.js';
import { TEXELS } from './athlete-rig.js';
import { PAINTERS } from './athlete-parts.js';

// All of them reach the shader as fractions, also the numbers of the bones and of the paint, which it multiplies back: whole numbers that arrive as
// such are nothing Direct3D knows, and Chrome on Windows then builds every program a second time, in the middle of the first picture.
const TYPES = { position: [Int16Array, 4], normal: [Int8Array, 4], bones: [Uint8Array, 4], weights: [Uint8Array, 4], paint: [Int16Array, 4], lean: [Int8Array, 4], heavy: [Int8Array, 4], squat: [Int8Array, 4] };
const NAMES = { position: 'position', normal: 'normal', bones: 'aBones', weights: 'aWeights', paint: 'aPaint', lean: 'aLean', heavy: 'aHeavy', squat: 'aSquat' };

/** ArrayBuffer to { header, models: { player: [level0, level1, level2], staff: [...] } }, plain typed arrays. A second file with finer cloth says only what is its own: known = header of the first. */
export function readAthleteFile(buffer, known = {}) {
  const base = 4 + new DataView(buffer).getUint32(0, true), own = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, base - 4))), header = { ...known, ...own };
  if (header.format !== 1) throw new Error(`athlete file format ${header.format} is not supported`);
  const models = {};
  for (const [name, levels] of Object.entries(header.models)) {
    models[name] = levels.map((l) => {
      const a = { vertices: l.vertices, triangles: l.triangles };
      for (const [k, [at, count]] of Object.entries(l.arrays)) a[k] = new (k === 'index' ? Uint16Array : TYPES[k][0])(buffer, base + at, count);
      if (own.order === ORDER) a.ranges = l.ranges; else { measureSleeves(a, header); sortTriangles(a, header.paint); }
      return a;
    });
  }
  return { header, models };
}
const ORDER = JSON.stringify(PAINTERS);
/** What tools/manifest.mjs packs for the page: the same file with its sleeves measured and its triangles sorted, so that no phone has to do it. */
export function prepareAthleteFile(buffer, known) {
  const { models } = readAthleteFile(buffer, known), base = 4 + new DataView(buffer).getUint32(0, true), own = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, base - 4))); own.order = ORDER;
  for (const [name, levels] of Object.entries(own.models)) levels.forEach((l, k) => { const a = models[name][k]; l.ranges = a.ranges; new Uint16Array(buffer, base + l.arrays.index[0], a.index.length).set(a.index); });
  const text = new TextEncoder().encode(JSON.stringify(own)), size = text.length + 3 & ~3, out = new Uint8Array(4 + size + buffer.byteLength - base).fill(32, 0, 4 + size); new DataView(out.buffer).setUint32(0, size, true); out.set(text, 4); out.set(new Uint8Array(buffer, base), 4 + size); return out;
}

/**
 * How far every point of the jersey is from the edge of its sleeve, in tenths of a millimetre, written into the first painting
 * number: sleeve stripes are sewn parallel to that edge, whatever shape the shoulder has.
 */
function measureSleeves(a, { paint, reach, centre }) {
  const at = (i, k) => (a.position[i * 4 + k] / 32767) * reach + centre[k], mine = (i) => a.paint[i * 4] === paint.JERSEY, spot = new Map(), edges = new Map(), n = a.position.length / 4;
  const key = (i) => { const k = `${a.position[i * 4]},${a.position[i * 4 + 1]},${a.position[i * 4 + 2]}`; if (!spot.has(k)) spot.set(k, i); return spot.get(k); };
  for (let t = 0; t < a.index.length; t += 3) if (mine(a.index[t])) for (let e = 0; e < 3; e++) { const i = key(a.index[t + e]), j = key(a.index[t + ((e + 1) % 3)]), k = i < j ? i * 65536 + j : j * 65536 + i; edges.set(k, (edges.get(k) || 0) + 1); }
  const rim = [...edges].filter(([, c]) => c === 1).map(([k]) => [Math.floor(k / 65536), k % 65536].map((i) => [at(i, 0), at(i, 1), at(i, 2)])).filter(([p]) => Math.abs(p[0]) > 0.15 && p[1] > 1.25);
  for (let i = 0; i < n; i++) if (mine(i)) {
    const p = [at(i, 0), at(i, 1), at(i, 2)]; let best = 0.3;
    for (const [s, e] of rim) {
      if (s[0] * p[0] < 0) continue; let dd = 0, dp = 0; for (let k = 0; k < 3; k++) { dd += (e[k] - s[k]) ** 2; dp += (e[k] - s[k]) * (p[k] - s[k]); }
      const t = dd > 0 ? Math.max(0, Math.min(1, dp / dd)) : 0; best = Math.min(best, Math.hypot(p[0] - s[0] - (e[0] - s[0]) * t, p[1] - s[1] - (e[1] - s[1]) * t, p[2] - s[2] - (e[2] - s[2]) * t));
    }
    a.paint[i * 4 + 1] = Math.round(best * 10000);
  }
}

/** The triangles in the order they are drawn, those of one program together: a.ranges = [first number, how many] for each of PAINTERS. */
export function sortTriangles(a, paint) {
  const turn = new Uint8Array(32); PAINTERS.forEach((l, k) => { for (const n of l) turn[paint[n]] = k; });
  const { index } = a, of = (t) => turn[a.paint[index[t] * 4]], count = new Uint32Array(PAINTERS.length), out = new Uint16Array(index.length); for (let t = 0; t < index.length; t += 3) count[of(t)] += 3;
  let from = 0; a.ranges = [...count].map((n) => { const r = [from, n]; from += n; return r; }); const at = a.ranges.map((r) => r[0]);
  for (let t = 0; t < index.length; t += 3) { const k = of(t); out[at[k]++] = index[t]; out[at[k]++] = index[t + 1]; out[at[k]++] = index[t + 2]; } a.index = out;
}

/** Vertex buffers of one level, shared by every mesh that draws it. */
export function levelAttributes(level) {
  const out = { index: new THREE.BufferAttribute(level.index, 1), attributes: {}, triangles: level.triangles, ranges: level.ranges };
  for (const [k, [, size]] of Object.entries(TYPES)) out.attributes[NAMES[k]] = new THREE.BufferAttribute(level[k], size, true);
  return out;
}

/** An instanced geometry over shared buffers: one instance per person, who = his row in the data textures and how far he lets the light through.
 *  painted: a program for each kind of part (athleteMaterials in athlete-shader.js), or else one that draws everything. */
export function crowdGeometry(shared, max, painted = false) {
  const g = new THREE.InstancedBufferGeometry();
  g.setIndex(shared.index);
  for (const [k, a] of Object.entries(shared.attributes)) g.setAttribute(k, a);
  const who = new THREE.InstancedBufferAttribute(new Float32Array(max * 2), 2); who.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('aWho', who); g.instanceCount = 0;
  if (painted) PAINTERS.forEach((_, k) => { const [from, n] = shared.ranges[k]; if (n) g.addGroup(from, n, k); });
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Infinity);
  return g;
}

/** GLSL for the vertex shader: what loose cloth does to the outline of a man, worked out on the undeformed body from how he
 *  stands (stance() in athlete-folds.js). The fine folds inside the outline are painted there; here they are big enough to be seen
 *  against the grass: cloth that bellies out between the shoulder blades and rolls over the belt when he bends, sleeves that
 *  open when an arm goes up, wrinkles behind a bent knee, and a tail that has come out of the pants of some men late in the game. The passer wears a
 *  rib protector and a back plate under his shirt, linemen a hinged brace beside each knee. */
export const looseCloth = (paint) => /* glsl */`
float hump(float x, float at, float wide) { float t = (x - at) / wide; return exp(-t * t); }
void loose(inout vec3 p, inout vec3 n, int who, int part) {
  if (part != ${paint.JERSEY} && part != ${paint.PANTS}) return;
  vec4 w0 = texelFetch(uBones, ivec2(${TEXELS}, who), 0), w1 = texelFetch(uBones, ivec2(${TEXELS + 1}, who), 0);
  float seed = texelFetch(uLook, ivec2(${SLOT.extra}, who), 0).y, ax = abs(p.x); vec3 q = athBind;
  if (part == ${paint.JERSEY}) {
    float bend = w0.x, around = atan(q.x, q.z), front = smoothstep(-0.02, 0.06, q.z), back = 1.0 - front, up = q.x > 0.0 ? w0.z : w0.w, trunk = 1.0 - smoothstep(0.20, 0.25, ax);
    float roll = sin((q.y + 0.010 * sin(around * 3.0 + seed * 9.0)) * 112.0) * hump(q.y, 1.135, 0.065) * trunk;
    float off = bend * (0.026 * back * hump(q.y, 1.285, 0.075) * smoothstep(0.17, 0.05, ax) + front * (0.010 * hump(q.y, 1.10, 0.05) + 0.0085 * roll) - 0.003 * back * roll);
    off += abs(w0.y) * 0.0055 * trunk * hump(q.y, 1.17, 0.08) * sin((q.y * 1.2 + sign(w0.y) * around * 0.11) * 78.0);
    off += (0.003 + 0.007 * fract(seed * 5.1)) * trunk * hump(q.y, 1.085, 0.035) * (0.65 + 0.35 * sin(around * 5.0 + seed * 20.0));
    if (int(texelFetch(uLook, ivec2(${SLOT.head}, who), 0).y + 0.5) == 1) off += trunk * (0.0065 * smoothstep(1.150, 1.166, q.y) * (1.0 - smoothstep(1.30, 1.36, q.y)) + 0.009 * back * smoothstep(1.112, 1.126, q.y) * smoothstep(0.088, 0.074, ax) * (1.0 - smoothstep(1.24, 1.32, q.y)));
    p += n * off;
    // the end of the shirt: tucked in when the game begins, pulled out behind one hip of some men who have been on the ground
    float out_ = step(0.70, fract(seed * 11.7)) * smoothstep(0.12, 0.40, texelFetch(uLook, ivec2(${SLOT.wear}, who), 0).x) * smoothstep(0.35, 0.90, cos(around - (seed > 0.5 ? 2.3 : -2.3))), t = out_ * smoothstep(1.095, 1.035, q.y);
    p.xz += normalize(vec2(q.x, q.z + 0.01)) * min(t * 2.5, 1.0) * (0.024 + 0.005 * sin(around * 9.0 + seed * 30.0)); p.y -= t * (0.060 + 0.014 * sin(around * 4.0 + seed * 12.0));
    if (aPaint.y > 300.0) { float open = smoothstep(0.050, 0.110, aPaint.y * 1e-4) * smoothstep(0.35, 0.90, up); p += n * open * 0.012; }
  } else {
    bool left = q.x > 0.0; float hip = min(left ? w1.x : w1.y, 1.0), knee = left ? w1.z : w1.w, u = aPaint.y * 1e-4, back = smoothstep(0.02, -0.06, q.z);
    p += n * (knee * back * hump(u, 0.460, 0.085) * (0.008 + 0.0025 * sin(u * 120.0 + q.x * 25.0)) + hip * (1.0 - back) * hump(u, 0.075, 0.055) * 0.005 * sin(u * 170.0 + ax * 45.0));
    vec4 gear = texelFetch(uLook, ivec2(${SLOT.gear}, who), 0); float a = abs(floor(aPaint.z / 256.0) * 0.002 - 0.10) - 0.080, d = abs(u - 0.45);
    if (gear.z > 0.5 && gear.z < 1.5) p += n * (0.007 * smoothstep(0.024, 0.012, abs(a)) * smoothstep(0.112, 0.098, d) + 0.004 * smoothstep(0.030, 0.018, length(vec2(a, d))));
  }
}
`;
