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

/** Mixes frames a and b of data into out. */
export function mixFrames(data, a, b, t, out) {
  const i = a * FRAME, j = b * FRAME, r = 1 - t;
  for (let k = 0; k < FRAME; k++) out[k] = data[i + k] * r + data[j + k] * t;
  return out;
}
