// Reads assets/models/athlete.bin (written by tools/model/export.py) into three.js geometry. Everything stays in the
// compact integer formats of the file; the GPU expands it.
import * as THREE from 'three';

const TYPES = { position: [Int16Array, 4, true], normal: [Int8Array, 4, true], bones: [Uint8Array, 4, false], weights: [Uint8Array, 4, true], paint: [Int16Array, 4, false], lean: [Int8Array, 4, true], heavy: [Int8Array, 4, true] };
const NAMES = { position: 'position', normal: 'normal', bones: 'aBones', weights: 'aWeights', paint: 'aPaint', lean: 'aLean', heavy: 'aHeavy' };

/** ArrayBuffer to { header, models: { player: [level0, level1, level2], staff: [...] } }, plain typed arrays. */
export function readAthleteFile(buffer) {
  const size = new DataView(buffer).getUint32(0, true), base = 4 + size;
  const header = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, size)));
  if (header.format !== 1) throw new Error(`athlete file format ${header.format} is not supported`);
  const models = {};
  for (const [name, levels] of Object.entries(header.models)) {
    models[name] = levels.map((l) => {
      const a = { vertices: l.vertices, triangles: l.triangles };
      for (const [k, [at, count]] of Object.entries(l.arrays)) a[k] = new (k === 'index' ? Uint16Array : TYPES[k][0])(buffer, base + at, count);
      measureSleeves(a, header);
      return a;
    });
  }
  return { header, models };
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

/** Vertex buffers of one level, shared by every mesh that draws it. */
export function levelAttributes(level) {
  const out = { index: new THREE.BufferAttribute(level.index, 1), attributes: {}, triangles: level.triangles };
  for (const [k, [, size, norm]] of Object.entries(TYPES)) out.attributes[NAMES[k]] = new THREE.BufferAttribute(level[k], size, norm);
  return out;
}

/** An instanced geometry over shared buffers: one instance per person, who = his row in the data textures and his height in pixels. */
export function crowdGeometry(shared, max) {
  const g = new THREE.InstancedBufferGeometry();
  g.setIndex(shared.index);
  for (const [k, a] of Object.entries(shared.attributes)) g.setAttribute(k, a);
  const who = new THREE.InstancedBufferAttribute(new Float32Array(max * 2), 2); who.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('aWho', who); g.instanceCount = 0;
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Infinity);
  return g;
}
