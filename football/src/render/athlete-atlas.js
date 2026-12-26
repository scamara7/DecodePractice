// Pictures the uniforms need: numerals and names as distance fields (sharp at any size), helmet marks as an atlas.
import * as THREE from 'three';
import { TEAMS } from '../football/teams.js';
import { logoSVG } from '../football/logos.js';

export const DIGIT = { w: 96, h: 144, reach: 14, pad: 15, styles: 2 };   // cell size, reach of the distance field and margin around a numeral, texels
export const NAME = { w: 288, h: 48, reach: 6 };
export const LOGO = { size: 512, cols: 4, rows: 2 };
export const WORDS = TEAMS.length;                              // rows of the team names on the bumpers
const OVER = 2;                                                // supersampling of the drawings the fields are made from
// Block numerals as they are cut from tackle twill: straight strokes a fifth of the height wide, corners taken off at 45 degrees. 60 x 100.
const BLOCK = [
  'M10 0H50L60 10V90L50 100H10L0 90V10ZM24 18L20 22V78L24 82H36L40 78V22L36 18Z',
  'M22 0H41V82H55V100H7V82H21V27H7V13Z',
  'M0 31V10L10 0H50L60 10V43L53 52L25 73L20 82H60V100H0V72L7 62L36 41L40 35V22L36 18H24L20 22V31Z',
  'M0 29V10L10 0H50L60 10V42L52 50L60 58V90L50 100H10L0 90V71H20V78L24 82H36L40 78V63L36 59H21V41H36L40 37V22L36 18H24L20 22V29Z',
  'M27 0H51V61H61V79H51V100H31V79H0V62ZM31 24L17 61H31Z',
  'M3 0H57V18H22V38H50L60 48V90L50 100H10L0 90V70H20V78L24 82H36L40 78V60L36 56H3Z',
  'M10 0H50L60 10V29H40V22L36 18H24L20 22V39H50L60 49V90L50 100H10L0 90V10ZM20 57V78L24 82H36L40 78V61L36 57Z',
  'M0 0H60V21L35 100H13L38 18H20V29H0Z',
  'M10 0H50L60 10V42L52 50L60 58V90L50 100H10L0 90V58L8 50L0 42V10ZM24 18L20 22V37L24 41H36L40 37V22L36 18ZM24 59L20 63V78L24 82H36L40 78V63L36 59Z',
  'M50 100H10L0 90V71H20V78L24 82H36L40 78V61H10L0 51V10L10 0H50L60 10V90ZM40 43V22L36 18H24L20 22V39L24 43Z',
];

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

/** Fits text into a box by scaling the glyph shapes themselves, so every numeral has the same height and width. */
function stretch(ctx, text, font, x, y, w, h) {
  ctx.font = font; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  const m = ctx.measureText(text), mw = m.actualBoundingBoxLeft + m.actualBoundingBoxRight, mh = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent;
  ctx.save(); ctx.translate(x, y); ctx.scale(w / mw, h / mh); ctx.fillText(text, m.actualBoundingBoxLeft, m.actualBoundingBoxAscent); ctx.restore();
}

export class Atlas {
  constructor(people) {
    this.digits = singleChannel(DIGIT.w * 10, DIGIT.h * DIGIT.styles, true);
    this.names = singleChannel(NAME.w, NAME.h * people, true);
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
    this.drawDigits();
    TEAMS.forEach((t, i) => this.write(this.words, i, t.nick.toUpperCase(), 1.02));
    const picture = async (name) => { const t = await new THREE.TextureLoader().loadAsync(new URL(name, base).href); t.anisotropy = 4; return t; };
    [this.faces, this.hair, this.heads, this.relief, this.marks, this.arms, this.ink] = await Promise.all([picture('faces.webp'), picture('hair.webp'), picture('heads.webp'), picture('helmet-relief.webp'), picture('helmet-marks.webp'), picture('arms.webp'), picture('ink.webp'), this.drawLogos()]);
    this.faces.colorSpace = THREE.SRGBColorSpace; this.faces.flipY = this.hair.flipY = this.heads.flipY = this.arms.flipY = this.ink.flipY = false;
    this.heads.minFilter = this.heads.magFilter = THREE.NearestFilter; this.heads.generateMipmaps = false;      // numbers, not a picture
    return this;
  }

  /** Style 0: block numerals. Style 1: the upright grotesque of teams that like it plain. */
  drawDigits() {
    const { w, h, reach, styles, pad } = DIGIT, ctx = board(w * OVER, h * OVER), data = this.digits.image.data, gw = w - pad * 2, gh = h - pad * 2; ctx.fillStyle = '#fff';
    for (let s = 0; s < styles; s++) for (let d = 0; d < 10; d++) {
      ctx.clearRect(0, 0, w * OVER, h * OVER);
      if (s) { const n = d === 1 ? gw * 0.58 : gw; stretch(ctx, String(d), `900 100px ${this.font}`, (w - n) / 2 * OVER, pad * OVER, n * OVER, gh * OVER); }
      else { ctx.save(); ctx.scale(OVER, OVER); ctx.translate(pad, pad); ctx.scale(gw / 60, gh / 100); ctx.fill(new Path2D(BLOCK[d]), 'evenodd'); ctx.restore(); }
      distanceField(ctx.getImageData(0, 0, w * OVER, h * OVER).data, w, h, reach, data, s * h * w * 10 + d * w, w * 10);
    }
    this.digits.needsUpdate = true;
  }

  /** Writes a name into row i. Returns its width as a share of the row. */
  drawName(i, text) {
    const up = text.toUpperCase().slice(0, 14);
    if (this.written[i]?.text === up) return this.written[i].width;
    this.written[i] = { text: up, width: this.write(this.names, i, up, 1.02) };
    return this.written[i].width;
  }

  /** Text as a distance field in row i of a picture; returns its width as a share of the row. */
  write(to, i, up, size) {
    const { w, h, reach } = NAME, ctx = this.nameBoard ||= board(w * OVER, h * OVER), data = to.image.data;
    ctx.clearRect(0, 0, w * OVER, h * OVER); ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `condensed 800 ${h * OVER * size}px ${this.font}`; if ('letterSpacing' in ctx) ctx.letterSpacing = `${OVER * 4}px`;
    const full = ctx.measureText(up).width, fit = Math.min(1, (w * OVER * 0.95) / Math.max(1, full));
    ctx.save(); ctx.translate(w * OVER / 2, h * OVER * 0.54); ctx.scale(fit, 1); ctx.fillText(up, 0, 0); ctx.restore();
    distanceField(ctx.getImageData(0, 0, w * OVER, h * OVER).data, w, h, reach, data, i * w * h, w);
    to.needsUpdate = true;
    return Math.min(1, (full * fit) / (w * OVER) + 0.04);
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
