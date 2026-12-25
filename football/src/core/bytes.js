// Binary files travel as text inside a small JSON file ({ "bytes": base64 }): some hosts only hand out types they can
// read, and a compressed transfer costs the same.
export async function fetchBytes(url) {
  const r = await fetch(url), name = String(url).split('/').pop(); if (!r.ok) throw new Error(`${name}: ${r.status}`);
  if (!name.endsWith('.json')) return r.arrayBuffer();
  const text = (await r.json()).bytes; if (Uint8Array.fromBase64) return Uint8Array.fromBase64(text).buffer;
  const raw = atob(text), out = new Uint8Array(raw.length); for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out.buffer;
}
