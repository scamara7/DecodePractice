// The motion library: one binary with every gait, stance and action, and the frame format they share.
//
// A frame is a flat run of numbers that can be mixed linearly:
//   root    pelvis position relative to the player's ground point, in his own frame (x left, y up, z ahead)
//   pelvis chest head   orientations in his own frame
//   arm     per side: clavicle, upper arm, forearm, hand rotations, each relative to its parent bone
//   curl    per hand, 0 open .. 1 fist
//   leg     per side: ball of the foot (3), foot orientation (4), knee direction (3), on the ground 0..1
// In gait cycles the ball of the foot is stored relative to the line of travel: (across, height, along).

export const F = { root: 0, pelvis: 3, chest: 7, head: 11, arm: 15, armSize: 16, curl: 47, leg: 49, legSize: 11 };
export const FRAME = 71;
const MAGIC = 0x4d4c4450; // 'PDLM'

/** Metres per unit for positions, 1/32767 for everything else. */
const POS = 1e-4, UNIT = 1 / 32767;
export const isPosition = (k) => k < 3 || (k >= F.leg && (k - F.leg) % F.legSize < 3);

/** Encodes { meta, data: Float32Array of frames * FRAME } to bytes. Used by the build only. */
export function encodeLibrary(meta, data) {
  const head = new TextEncoder().encode(JSON.stringify(meta)), pad = (4 - (head.length % 4)) % 4;
  const out = new Uint8Array(12 + head.length + pad + data.length * 2), dv = new DataView(out.buffer);
  dv.setUint32(0, MAGIC, true); dv.setUint32(4, head.length + pad, true); dv.setUint32(8, data.length / FRAME, true);
  out.set(head, 12); out.fill(32, 12 + head.length, 12 + head.length + pad);
  let o = 12 + head.length + pad;
  for (let i = 0; i < data.length; i++, o += 2) {
    const v = Math.round(data[i] / (isPosition(i % FRAME) ? POS : UNIT));
    if (v < -32768 || v > 32767) throw new Error(`frame value out of range: ${data[i]} at ${i % FRAME}`);
    dv.setInt16(o, v, true);
  }
  return out;
}

/** Bytes back to { meta, data }. */
export function decodeLibrary(buffer) {
  const dv = new DataView(buffer.buffer || buffer, buffer.byteOffset || 0, buffer.byteLength);
  if (dv.getUint32(0, true) !== MAGIC) throw new Error('not a motion library');
  const len = dv.getUint32(4, true), frames = dv.getUint32(8, true);
  const meta = JSON.parse(new TextDecoder().decode(new Uint8Array(dv.buffer, dv.byteOffset + 12, len)));
  const data = new Float32Array(frames * FRAME); let o = 12 + len;
  for (let i = 0; i < data.length; i++, o += 2) data[i] = dv.getInt16(o, true) * (isPosition(i % FRAME) ? POS : UNIT);
  return { meta, data };
}

/** Reads the file in the browser or in Node. */
export async function readLibrary(source) {
  if (source instanceof ArrayBuffer || ArrayBuffer.isView(source)) return decodeLibrary(source);
  const url = String(source);
  if (typeof window === 'undefined' && !/^https?:/.test(url)) {
    const { readFile } = await import('node:fs/promises');
    return decodeLibrary(await readFile(url.startsWith('file:') ? new URL(url) : url));
  }
  const r = await fetch(url);
  if (!r.ok) throw new Error(`motion library: ${r.status} ${url}`);
  return decodeLibrary(await r.arrayBuffer());
}

/** Where the quaternions sit inside a frame. */
export const QUATS = [F.pelvis, F.chest, F.head, ...[0, 1].flatMap((s) => [0, 1, 2, 3].map((i) => F.arm + s * F.armSize + i * 4)), F.leg + 3, F.leg + F.legSize + 3];

/** The mirror image of every frame: left and right change places, everything across flips. */
export function mirrorFrames(data) {
  const out = new Float32Array(data.length), n = data.length / FRAME;
  const quat = (a, b) => { out[a] = data[b]; out[a + 1] = -data[b + 1]; out[a + 2] = -data[b + 2]; out[a + 3] = data[b + 3]; };
  for (let f = 0; f < n; f++) {
    const o = f * FRAME;
    out[o] = -data[o]; out[o + 1] = data[o + 1]; out[o + 2] = data[o + 2];
    quat(o + F.pelvis, o + F.pelvis); quat(o + F.chest, o + F.chest); quat(o + F.head, o + F.head);
    for (let s = 0; s < 2; s++) {
      const a = o + F.arm + s * F.armSize, b = o + F.arm + (1 - s) * F.armSize, l = o + F.leg + s * F.legSize, m = o + F.leg + (1 - s) * F.legSize;
      for (let i = 0; i < 16; i += 4) quat(a + i, b + i);
      out[o + F.curl + s] = data[o + F.curl + 1 - s];
      out[l] = -data[m]; out[l + 1] = data[m + 1]; out[l + 2] = data[m + 2]; quat(l + 3, m + 3);
      out[l + 7] = -data[m + 7]; out[l + 8] = data[m + 8]; out[l + 9] = data[m + 9]; out[l + 10] = data[m + 10];
    }
  }
  return out;
}
