// Reads a bare skeleton GLB: one skin, one animation, every joint keyed at the same uniform times.
// Both source libraries are packed that way, with a T-pose whose rest rotations are all identity.

const TYPES = { SCALAR: 1, VEC3: 3, VEC4: 4, MAT4: 16 };

export function readSkeletonGlb(buf) {
  if (buf.readUInt32LE(0) !== 0x46546c67) throw new Error('not a GLB file');
  const jsonLen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
  const binStart = 20 + jsonLen + 8;

  const read = (index) => {
    const a = gltf.accessors[index], v = gltf.bufferViews[a.bufferView];
    if (a.componentType !== 5126) throw new Error('expected float data');
    const n = a.count * TYPES[a.type];
    const at = binStart + (v.byteOffset || 0) + (a.byteOffset || 0);
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++) out[i] = buf.readFloatLE(at + i * 4);
    return out;
  };

  const nodes = gltf.nodes;
  const parentOf = new Int32Array(nodes.length).fill(-1);
  nodes.forEach((n, i) => (n.children || []).forEach((c) => { parentOf[c] = i; }));
  // Parents first, so one pass over the list is a valid forward kinematics order.
  const order = [];
  const visit = (i) => { order.push(i); (nodes[i].children || []).forEach(visit); };
  gltf.scenes[gltf.scene || 0].nodes.forEach(visit);
  const slot = new Int32Array(nodes.length).fill(-1);
  order.forEach((n, i) => { slot[n] = i; });

  const n = order.length;
  const names = order.map((i) => nodes[i].name);
  const parent = Int32Array.from(order.map((i) => (parentOf[i] < 0 ? -1 : slot[parentOf[i]])));
  const offset = Float64Array.from(order.flatMap((i) => nodes[i].translation || [0, 0, 0]));

  const anim = gltf.animations[0];
  const times = read(anim.samplers[0].input);
  const frames = times.length;
  const q = new Float32Array(frames * n * 4);
  for (let i = 3; i < q.length; i += 4) q[i] = 1;
  const root = new Float32Array(frames * 3);
  for (const c of anim.channels) {
    const j = slot[c.target.node];
    const data = read(anim.samplers[c.sampler].output);
    if (c.target.path === 'rotation') {
      for (let f = 0; f < frames; f++) for (let k = 0; k < 4; k++) q[(f * n + j) * 4 + k] = data[f * 4 + k];
    } else if (c.target.path === 'translation') {
      if (parent[j] !== -1) throw new Error('only the root may translate');
      root.set(data);
    }
  }
  const fps = (frames - 1) / (times[frames - 1] - times[0]);
  return { names, parent, offset, frames, fps: Math.round(fps), q, root, n };
}

/** World rotation of every joint and world position, for one frame. */
export function sourceFk(src, f, outQ, outP) {
  const { n, parent, offset, q, root } = src;
  for (let i = 0; i < n; i++) {
    const o = (f * n + i) * 4, i4 = i * 4, i3 = i * 3, p = parent[i];
    if (p < 0) {
      for (let k = 0; k < 4; k++) outQ[i4 + k] = q[o + k];
      for (let k = 0; k < 3; k++) outP[i3 + k] = root[f * 3 + k];
      continue;
    }
    const p4 = p * 4;
    const ax = outQ[p4], ay = outQ[p4 + 1], az = outQ[p4 + 2], aw = outQ[p4 + 3];
    const bx = q[o], by = q[o + 1], bz = q[o + 2], bw = q[o + 3];
    outQ[i4] = aw * bx + ax * bw + ay * bz - az * by;
    outQ[i4 + 1] = aw * by - ax * bz + ay * bw + az * bx;
    outQ[i4 + 2] = aw * bz + ax * by - ay * bx + az * bw;
    outQ[i4 + 3] = aw * bw - ax * bx - ay * by - az * bz;
    const x = offset[i3], y = offset[i3 + 1], z = offset[i3 + 2];
    const tx = 2 * (ay * z - az * y), ty = 2 * (az * x - ax * z), tz = 2 * (ax * y - ay * x);
    outP[i3] = outP[p * 3] + x + aw * tx + ay * tz - az * ty;
    outP[i3 + 1] = outP[p * 3 + 1] + y + aw * ty + az * tx - ax * tz;
    outP[i3 + 2] = outP[p * 3 + 2] + z + aw * tz + ax * ty - ay * tx;
  }
}
