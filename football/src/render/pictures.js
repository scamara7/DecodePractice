// Pictures from the disk. They are decoded beside the game: a phone takes 50 ms to open a large one, and an <img> would do that
// in the middle of a frame.
import * as THREE from 'three';
import { fetchFile } from '../core/bytes.js';

/** Safari before 17 and Firefox before 98 do not do what openPicture asks for (leave the colours alone, turn the picture over). They decode the old way. */
const OLD = (() => { const ua = globalThis.navigator?.userAgent || '', n = (re) => +(re.exec(ua)?.[1] || 99); return !globalThis.createImageBitmap || (!/Chrom(e|ium)\//.test(ua) && n(/(?:iPhone OS |CPU OS |Version\/)(\d+)/) < 17) || n(/Firefox\/(\d+)/) < 98; })();

/** The picture of a file, upside down if asked. Returns { image, flipY }: flipY says whether the graphics card still has to turn it. */
export async function openPicture(url, flip = false) {
  const file = await fetchFile(url); if (!OLD) return { image: await createImageBitmap(file, { imageOrientation: flip ? 'flipY' : 'none', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }), flipY: false };
  const image = new Image(), at = URL.createObjectURL(file); try { image.src = at; await image.decode(); } finally { URL.revokeObjectURL(at); } return { image, flipY: flip };
}
/** The same as a texture. Once it is on the graphics card the memory it took is given back. */
export async function loadTexture(url, flip = true) {
  const { image, flipY } = await openPicture(url, flip), t = new THREE.Texture(image); t.flipY = flipY; t.needsUpdate = true;
  if (image.close) t.onUpdate = () => { t.onUpdate = null; image.close(); }; return t;
}

/** Signed distance (inside positive) of a drawn alpha channel, 0.5 on the edge, `spread` pixels to either end. Runs beside, too. */
export function signedDistance(alpha, w, h, spread) {
  const FAR = 1e12, out = new Float64Array(w * h), inn = new Float64Array(w * h), r = new Uint8Array(w * h), n = Math.max(w, h), f = new Float64Array(n), d = new Float64Array(n), v = new Uint16Array(n), z = new Float64Array(n + 1);
  const line = (n) => {
    let k = 0; v[0] = 0; z[0] = -FAR; z[1] = FAR;
    for (let q = 1; q < n; q++) { let s; do { const r = v[k]; s = (f[q] - f[r] + q * q - r * r) / (q - r) / 2; } while (s <= z[k] && --k > -1); k++; v[k] = q; z[k] = s; z[k + 1] = FAR; }
    for (let q = 0, j = 0; q < n; q++) { while (z[j + 1] < q) j++; const r = v[j]; d[q] = f[r] + (q - r) * (q - r); }
  };
  const plane = (g) => {
    for (let x = 0; x < w; x++) { for (let y = 0; y < h; y++) f[y] = g[y * w + x]; line(h); for (let y = 0; y < h; y++) g[y * w + x] = d[y]; }
    for (let y = 0; y < h; y++) { for (let x = 0; x < w; x++) f[x] = g[y * w + x]; line(w); for (let x = 0; x < w; x++) g[y * w + x] = d[x]; }
  };
  for (let i = 0; i < w * h; i++) { const a = alpha[i] / 255; out[i] = a >= 1 ? 0 : a <= 0 ? FAR : Math.max(0, 0.5 - a) ** 2; inn[i] = a >= 1 ? FAR : a <= 0 ? 0 : Math.max(0, a - 0.5) ** 2; }
  plane(out); plane(inn);
  for (let i = 0; i < w * h; i++) r[i] = Math.max(0, Math.min(255, 127.5 + (Math.sqrt(inn[i]) - Math.sqrt(out[i])) / spread * 127.5));
  return r;
}
/** How much of every dot of a canvas is painted, 0..255. */
export const alphaOf = (g, w, h) => { const d = g.getImageData(0, 0, w, h).data, a = new Uint8Array(w * h); for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3]; return a; };
