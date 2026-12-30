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
