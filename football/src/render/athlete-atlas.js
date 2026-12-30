// Pictures the uniforms need: numerals, small marks and names as distance fields (sharp at any size), helmet marks as an atlas.
import * as THREE from 'three';
import { TEAMS } from '../football/teams.js';
import { logoSVG } from '../football/logos.js';

export const DIGIT = { w: 96, h: 144, reach: 14, tall: 114, styles: 8, rows: 9 };   // cell size, reach of the distance field, height of a numeral in texels; the last row holds the marks
export const MARK = { shield: 0, crest: 1, captain: 2, star: 3, maker: 4, patch: 5, season: 6 };
export const NAME = { w: 288, h: 48, reach: 6 };                // team words on the helmet
export const PLATE = { w: 320, h: 40, reach: 6, tall: 34, metre: 0.0017 };   // names on the back: capitals 34 texels tall, a texel is 1.7 millimetres of cloth
export const LOGO = { size: 480, cols: 4, rows: 2 };
export const WORDS = TEAMS.length;                              // rows of the team names on the bumpers
const OVER = 2;                                                // supersampling of the drawings the fields are made from
// How wide each numeral is, in texels, so that two of them stand as close as a tailor would sew them: printed by tools/look/make-digits.py
const WIDE = {
  POR: [68, 54, 68, 68, 68, 68, 68, 68, 68, 68],
  ORL: [72, 30, 70, 72, 72, 72, 72, 65, 72, 72],
  SAT: [72, 48, 62, 61, 67, 63, 68, 64, 69, 68],
  SLC: [70, 64, 65, 68, 77, 67, 66, 73, 67, 66],
  STL: [72, 48, 65, 63, 77, 63, 67, 64, 69, 66],
  COL: [72, 41, 66, 66, 76, 66, 72, 66, 74, 72],
  MEM: [72, 30, 64, 64, 72, 65, 70, 64, 71, 70],
  SAC: [66, 41, 66, 65, 69, 66, 66, 63, 65, 66],
};
/** Where the two figures of a number stand, measured from its middle in cell heights: [tens, ones]. */
export function digitPlaces(id, n) {
  if (n < 10) return [0, 0];
  const w = WIDE[id] || WIDE.POR, a = w[Math.floor(n / 10)], b = w[n % 10], all = a + b + 11;
  return [(a - all) / 2 / DIGIT.h, (all - b) / 2 / DIGIT.h];
}

/** Distance to the nearest set cell, squared, in place along both axes (Felzenszwalb and Huttenlocher). */
function transform(f, w, h) {
  const n = Math.max(w, h), v = new Int32Array(n), z = new Float64Array(n + 1), g = new Float64Array(n);
  const line = (at, step, len) => {
    for (let i = 0; i < len; i++) g[i] = f[at + i * step];
    let k = 0; v[0] = 0; z[0] = -1e20; z[1] = 1e20;
    for (let q = 1; q < len; q++) {
      let s = (g[q] + q * q - g[v[k]] - v[k] * v[k]) / (2 * q - 2 * v[k]);
      while (s <= z[k]) { k--; s = (g[q] + q * q - g[v[k]] - v[k] * v[k]) / (2 * q - 2 * v[k]); }
      v[++k] = q; z[k] = s; z[k + 1] = 1e20;
    }
    for (let q = 0, j = 0; q < len; q++) { while (z[j + 1] < q) j++; f[at + q * step] = (q - v[j]) ** 2 + g[v[j]]; }
  };
  for (let x = 0; x < w; x++) line(x, w, h);
  for (let y = 0; y < h; y++) line(y * w, 1, w);
}

/** Coverage (0..255 in the alpha channel of a canvas) to a distance field of w x h texels, 128 on the edge. */
export function distanceField(rgba, w, h, reach, out, at, stride) {
  const W = w * OVER, H = h * OVER, inn = new Float64Array(W * H), outs = new Float64Array(W * H);
  for (let i = 0; i < W * H; i++) { const on = rgba[i * 4 + 3] > 127; inn[i] = on ? 1e12 : 0; outs[i] = on ? 0 : 1e12; }
  transform(inn, W, H); transform(outs, W, H);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let d = 0;
    for (let j = 0; j < OVER; j++) for (let i = 0; i < OVER; i++) { const k = (y * OVER + j) * W + x * OVER + i; d += Math.sqrt(inn[k]) - Math.sqrt(outs[k]); }
    out[at + y * stride + x] = Math.max(0, Math.min(255, Math.round(128 + d / (OVER * OVER) / OVER / reach * 127)));
  }
}

function board(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c.getContext('2d', { willReadFrequently: true }); }
function singleChannel(w, h, mips) {
  const t = new THREE.DataTexture(new Uint8Array(w * h), w, h, THREE.RedFormat, THREE.UnsignedByteType);
  t.magFilter = THREE.LinearFilter; t.minFilter = mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter; t.generateMipmaps = mips; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

export class Atlas {
  constructor(people) {
    this.digits = singleChannel(DIGIT.w * 10, DIGIT.h * DIGIT.rows, true);
    this.names = singleChannel(PLATE.w, PLATE.h * people, true);
    this.written = new Array(people).fill(null);
    this.words = singleChannel(NAME.w, NAME.h * WORDS, true);
    this.logos = null;
  }

  /** What athlete-head.js reads. */
  get uniforms() { return { uFaces: { value: this.faces }, uHair: { value: this.hair }, uHeads: { value: this.heads }, uRelief: { value: this.relief }, uMarks: { value: this.marks }, uArms: { value: this.arms }, uInk: { value: this.ink }, uWords: { value: this.words }, uLogos: { value: this.logos } }; }

  async load(base) {
    const font = new FontFace('PL Archivo', `url(${new URL('../ui/archivo.woff2', base)})`, { weight: '100 900', stretch: '62% 125%' });
    const ok = await font.load().then((x) => document.fonts.add(x), () => null);
    this.font = (ok ? '"PL Archivo", ' : '') + '"Arial Narrow", Arial, sans-serif';
    TEAMS.forEach((t, i) => this.write(this.words, i, t.nick.toUpperCase()));
    const picture = async (name) => { const t = await new THREE.TextureLoader().loadAsync(new URL(name, base).href); t.anisotropy = 4; return t; };
    [this.faces, this.hair, this.heads, this.relief, this.marks, this.arms, this.ink] = await Promise.all([picture('faces.webp'), picture('hair.webp'), picture('heads.webp'), picture('helmet-relief.webp'), picture('helmet-marks.webp'), picture('arms.webp'), picture('ink.webp'), this.drawLogos(), this.loadDigits(new URL('../look/digits.webp', base))]);
    this.faces.colorSpace = THREE.SRGBColorSpace; this.faces.flipY = this.hair.flipY = this.heads.flipY = this.arms.flipY = this.ink.flipY = false;
    this.heads.minFilter = this.heads.magFilter = THREE.NearestFilter; this.heads.generateMipmaps = false;      // numbers, not a picture
    return this;
  }

  /** One grey picture for all teams: only its red channel goes to the GPU. */
  async loadDigits(url) {
    const img = new Image(); img.src = url.href; await img.decode();
    const w = DIGIT.w * 10, h = DIGIT.h * DIGIT.rows, ctx = board(w, h), to = this.digits.image.data; ctx.drawImage(img, 0, 0);
    const from = ctx.getImageData(0, 0, w, h).data; for (let i = 0; i < to.length; i++) to[i] = from[i * 4];
    this.digits.needsUpdate = true;
  }

  /** Sews a name into row i: all capitals the same height, long names in narrower letters. Returns its width in metres. */
  drawName(i, text) {
    const up = text.toUpperCase().slice(0, 16); if (this.written[i]?.text === up) return this.written[i].width;
    const { w, h, reach, tall } = PLATE, ctx = this.plateBoard ||= board(w * OVER, h * OVER), most = 0.355 / PLATE.metre * OVER;
    let track = 5 * OVER, wide = 0, letters = [];
    for (const cut of ['condensed', 'extra-condensed']) {                    // set letter by letter, so that the space between them can shrink before they do
      ctx.font = `${cut} 800 100px ${this.font}`; const m = ctx.measureText('H'), size = 100 * tall * OVER / (m.actualBoundingBoxAscent || 69);
      ctx.font = `${cut} 800 ${size}px ${this.font}`; letters = [...up].map((c, k) => ctx.measureText(up.slice(k, k + 2)).width - (up[k + 1] ? ctx.measureText(up[k + 1]).width : 0));
      wide = letters.reduce((a, b) => a + b, 0); track = Math.max(1.5 * OVER, Math.min(5 * OVER, (most - wide) / Math.max(1, up.length - 1))); if (wide + track * (up.length - 1) <= most) break;
    }
    const full = wide + track * (up.length - 1), fit = Math.min(1, most / full); let x = 0;
    ctx.clearRect(0, 0, w * OVER, h * OVER); ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.save(); ctx.translate((w * OVER - full * fit) / 2, (h + tall) / 2 * OVER); ctx.scale(fit, 1); letters.forEach((a, k) => { ctx.fillText(up[k], x, 0); x += a + track; }); ctx.restore();
    distanceField(ctx.getImageData(0, 0, w * OVER, h * OVER).data, w, h, reach, this.names.image.data, i * w * h, w); this.names.needsUpdate = true;
    this.written[i] = { text: up, width: full * fit / OVER * PLATE.metre }; return this.written[i].width;
  }

  /** The word of a team as a distance field in row i of a picture. */
  write(to, i, up) {
    const { w, h, reach } = NAME, ctx = this.nameBoard ||= board(w * OVER, h * OVER), data = to.image.data;
    ctx.clearRect(0, 0, w * OVER, h * OVER); ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `condensed 800 ${h * OVER * 1.02}px ${this.font}`; if ('letterSpacing' in ctx) ctx.letterSpacing = `${OVER * 4}px`;
    const fit = Math.min(1, (w * OVER * 0.95) / Math.max(1, ctx.measureText(up).width));
    ctx.save(); ctx.translate(w * OVER / 2, h * OVER * 0.54); ctx.scale(fit, 1); ctx.fillText(up, 0, 0); ctx.restore();
    distanceField(ctx.getImageData(0, 0, w * OVER, h * OVER).data, w, h, reach, data, i * w * h, w);
    to.needsUpdate = true;
  }

  async drawLogos() {
    const { size, cols, rows } = LOGO, ctx = board(size * cols, size * rows);
    await Promise.all(TEAMS.map((t, i) => new Promise((done) => {
      const img = new Image();
      img.onload = () => { const p = 8; ctx.drawImage(img, (i % cols) * size + p, Math.floor(i / cols) * size + p, size - 2 * p, size - 2 * p); done(); };
      img.onerror = done;                                      // a team without a mark plays in a plain helmet
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(logoSVG(t.id, { size: size - 16 }));
    })));
    const t = this.logos = new THREE.CanvasTexture(ctx.canvas);
    t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.anisotropy = 4; t.premultiplyAlpha = true;
  }

  dispose() { for (const t of [this.digits, this.names, this.words, this.logos, this.faces, this.hair, this.heads, this.relief, this.marks, this.arms, this.ink]) t?.dispose(); }
}
