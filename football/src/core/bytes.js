// Everything the page downloads comes through here: every file once, asked for early (main.js) and handed over when somebody
// needs it, and asked for again when the line breaks. Numbers travel as text inside a small JSON file, sorted and compressed
// (tools/manifest.mjs packs, unpack() below opens): some hosts only hand out types they can read.
const soon = (ms) => new Promise((done) => setTimeout(done, ms)), coming = new Map(), SILENCE = 20000;

/** One try. A line that says nothing for twenty seconds counts as broken. */
async function once(url, priority) {
  const stop = new AbortController(), parts = []; let clock = 0;
  const listen = () => { clearTimeout(clock); clock = setTimeout(() => stop.abort(), SILENCE); };
  try {
    listen(); const r = await fetch(url, { signal: stop.signal, priority }); if (!r.ok) throw Object.assign(new Error(`${url.split('/').pop()}: ${r.status}`), { final: r.status === 404 || r.status === 410 });
    const type = r.headers.get('content-type') || '', reader = r.body?.getReader(); if (!reader) return await r.blob();
    for (;;) { listen(); const { done, value } = await reader.read(); if (done) return new Blob(parts, { type }); parts.push(value); }
  } finally { clearTimeout(clock); }
}
/** Tries again, a little later each time, before anybody is told: a phone in a tunnel comes out at the other end. */
export async function again(load, waits = [500, 2000, 5000]) { for (const wait of waits) { try { return await load(); } catch (e) { if (e.final) throw e; await soon(wait); } } return load(); }

/** Asks for files before somebody needs them. */
export function ahead(urls) { for (const u of urls) { const url = String(u); if (coming.has(url)) continue; const p = again(() => once(url, 'low')); p.catch(() => coming.delete(url)); coming.set(url, p); } }
/** A file as a Blob: the one that is on its way, or a new one. It is not kept, the browser has its own store. */
export function fetchFile(url) { url = String(url); const p = coming.get(url) || again(() => once(url)); coming.delete(url); return p; }
export const fetchJson = async (url) => JSON.parse(await (await fetchFile(url)).text());

/** The bytes of a data file. */
export async function fetchBytes(url) {
  const file = await fetchFile(url); if (!String(url).endsWith('.json')) return file.arrayBuffer();
  return unpack(JSON.parse(await file.text()));
}

/** { size, parts, bytes } to an ArrayBuffer. parts: [start, count, bytes of a number, numbers in a row] of every list that was sorted before it was compressed. */
export async function unpack({ size, parts, bytes }) {
  const raw = fromBase64(bytes); let from;
  try { from = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer()); } catch { from = inflate(raw.subarray(2), size); }
  if (from.length !== size) throw new Error('a data file is damaged');
  const to = from.slice();
  for (const [at, count, wide, step] of parts) { // columns, differences from row to row, the sign in the lowest bit, high bytes before low ones
    const n = count / step, out = wide === 2 ? new Uint16Array(to.buffer, at, count) : to.subarray(at, at + count);
    for (let c = 0, p = at; c < step; c++) for (let i = 0, v = 0; i < n; i++, p++) { const z = wide === 2 ? from[p] << 8 | from[p + count] : from[p]; v += z >>> 1 ^ -(z & 1); out[i * step + c] = v; }
  }
  return to.buffer;
}
function fromBase64(text) {
  if (Uint8Array.fromBase64) return Uint8Array.fromBase64(text);
  const raw = atob(text), out = new Uint8Array(raw.length); for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i); return out;
}

// ---- for browsers that cannot decompress by themselves (iPhones before 16.4) ----------------------------------
const LENGTH = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258], FAR = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
const ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];
/** RFC 1951. */
export function inflate(from, size) {
  const out = new Uint8Array(size); let at = 0, o = 0, held = 0, have = 0;
  const bits = (n) => { while (have < n) { held |= from[at++] << have; have += 8; } const v = held & ((1 << n) - 1); held >>>= n; have -= n; return v; };
  const tree = (lengths) => { const count = new Uint16Array(16), start = new Uint16Array(16), symbols = new Uint16Array(lengths.length); for (const l of lengths) count[l]++; count[0] = 0; for (let i = 1; i < 16; i++) start[i] = start[i - 1] + count[i - 1]; lengths.forEach((l, s) => { if (l) symbols[start[l]++] = s; }); return { count, symbols }; };
  const next = ({ count, symbols }) => { let code = 0, first = 0, index = 0; for (let l = 1; l < 16; l++) { code |= bits(1); const c = count[l]; if (code - c < first) return symbols[index + code - first]; index += c; first = (first + c) << 1; code <<= 1; } throw new Error('a data file is damaged'); };
  for (let last = 0; !last;) {
    last = bits(1); const type = bits(2);
    if (type === 0) { held = have = 0; const n = from[at] | from[at + 1] << 8; at += 4; out.set(from.subarray(at, at + n), o); at += n; o += n; continue; }
    let long, far;
    if (type === 1) { long = tree(Array.from({ length: 288 }, (_, i) => (i < 144 ? 8 : i < 256 ? 9 : i < 280 ? 7 : 8))); far = tree(new Array(30).fill(5)); } else {
      const a = bits(5) + 257, b = bits(5) + 1, c = bits(4) + 4, l = new Array(19).fill(0); for (let i = 0; i < c; i++) l[ORDER[i]] = bits(3);
      const code = tree(l), all = []; while (all.length < a + b) { const s = next(code); if (s < 16) all.push(s); else { const v = s === 16 ? all[all.length - 1] : 0; for (let n = s === 16 ? 3 + bits(2) : s === 17 ? 3 + bits(3) : 11 + bits(7); n > 0; n--) all.push(v); } }
      long = tree(all.slice(0, a)); far = tree(all.slice(a, a + b));
    }
    for (;;) {
      const s = next(long); if (s < 256) { out[o++] = s; continue; } if (s === 256) break;
      const i = s - 257, n = LENGTH[i] + bits(i < 8 || i > 27 ? 0 : (i >> 2) - 1), j = next(far), d = FAR[j] + bits(j < 4 ? 0 : (j >> 1) - 1); for (let k = 0; k < n; k++, o++) out[o] = out[o - d];
    }
  }
  return out;
}
