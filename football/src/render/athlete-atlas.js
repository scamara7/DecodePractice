// Pictures the uniforms need: numerals, small marks and names as distance fields (sharp at any size), helmet marks as an atlas.
import * as THREE from 'three';
import { TEAMS } from '../football/teams.js';
import { logoSVG } from '../football/logos.js';
import { beside } from '../core/beside.js';
import { dotsOf, loadTexture, signedDistance } from './pictures.js';

export const DIGIT = { w: 96, h: 144, reach: 14, tall: 114, styles: 8, rows: 9 };   // cell size, reach of the distance field, height of a numeral in texels; the last row holds the marks
export const MARK = { shield: 0, crest: 1, captain: 2, star: 3, maker: 4, patch: 5, season: 6 };
export const NAME = { w: 288, h: 48, reach: 6 };                // team words on the helmet
export const PLATE = { w: 320, h: 40, rows: 100, reach: 6, tall: 34, metre: 0.0017 };   // names on the back: capitals 34 texels tall, a texel is 1.7 millimetres of cloth; room for two squads
const short = (name) => name.toUpperCase().slice(0, 16);
export const LOGO = { size: 480, cols: 4, rows: 2 };
export const WORDS = TEAMS.length;                              // rows of the team names on the bumpers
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
/** Where the two figures of a number stand, in texels from its middle: [middle of the tens, middle of the ones, the line between them]. */
export function digitPlaces(id, n) {
  if (n < 10) return [0, 0, -999];
  const w = WIDE[id] || WIDE.POR, a = w[Math.floor(n / 10)], b = w[n % 10], all = a + b + 11;
  return [(a - all) / 2, (all - b) / 2, a + (11 - all) / 2];
}

function board(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c.getContext('2d', { willReadFrequently: true }); }
function singleChannel(w, h, mips) {
  const t = new THREE.DataTexture(new Uint8Array(w * h), w, h, THREE.RedFormat, THREE.UnsignedByteType);
  t.magFilter = THREE.LinearFilter; t.minFilter = mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter; t.generateMipmaps = mips; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

const picture = async (base, name, flip = false) => { const t = await loadTexture(new URL(name, base), flip); t.anisotropy = 4; return t; };

export class Atlas {
  constructor() {
    this.names = singleChannel(PLATE.w, PLATE.h * PLATE.rows, true);
    this.sewn = new Map(); this.free = Array.from({ length: PLATE.rows }, (_, i) => i);      // name -> { row, width in metres }, the one that has rested longest first; rows nobody needs
    this.words = singleChannel(NAME.w, NAME.h * WORDS, true);
    this.logos = null;
  }

  /** What athlete-head.js reads. */
  get uniforms() { return { uFaces: { value: this.faces }, uHair: { value: this.hair }, uHeads: { value: this.heads }, uRelief: { value: this.relief }, uMarks: { value: this.marks }, uArms: { value: this.arms }, uInk: { value: this.ink }, uWords: { value: this.words }, uLogos: { value: this.logos } }; }

  async load(base) {
    const font = new FontFace('PL Archivo', `url(${new URL('../ui/archivo.woff2', base)})`, { weight: '100 900', stretch: '62% 125%' });
    const ok = await font.load().then((x) => document.fonts.add(x), () => null);
    this.font = (ok ? '"PL Archivo", ' : '') + '"Arial Narrow", Arial, sans-serif';
    [this.hair, this.heads, this.relief, this.marks, this.ink, this.digits] = await Promise.all([picture(base, 'hair.webp'), picture(base, 'heads.webp'), picture(base, 'helmet-relief.webp', true), picture(base, 'helmet-marks.webp', true), picture(base, 'ink.webp'), picture(base, '../look/digits.webp'), this.drawLogos(), this.writeWords()]);
    [this.faces, this.arms] = await this.skins(base, '-half');
    this.heads.minFilter = this.heads.magFilter = THREE.NearestFilter; this.heads.generateMipmaps = false;      // numbers, not a picture
    this.digits.format = THREE.RedFormat;                       // one grey picture for all teams: only its red channel goes to the graphics card
    return this;
  }
  /** Faces and arms: half the size at the start and on phones, whole for close pictures on a big screen. */
  async skins(base, size = '') {
    const both = await Promise.all([picture(base, `faces${size}.webp`), picture(base, `arms${size}.webp`)]); both[0].colorSpace = THREE.SRGBColorSpace; return both;
  }

  /** The plate with a name: { row, width in metres }. It keeps its row until the room is needed. */
  plate(text) {
    const up = short(text), known = this.sewn.get(up); if (known) { this.sewn.delete(up); this.sewn.set(up, known); return known; }
    if (!this.free.length) { const [longest, old] = this.sewn.entries().next().value; this.sewn.delete(longest); this.free.push(old.row); }
    const { w, h, reach } = PLATE, ctx = this.plateBoard ||= board(w, h); ctx.clearRect(0, 0, w, h); const plate = { row: this.free.pop(), width: this.letter(ctx, up, 0) };
    this.names.image.data.set(signedDistance(dotsOf(ctx, w, h), w, h, reach), plate.row * w * h); this.names.needsUpdate = true; this.sewn.set(up, plate); return plate;
  }

  /** Sews the names of everybody who may come onto the field, before the first of them does: a handful of new men between two plays
   *  would cost a phone several pictures. The long calculation runs on another core. */
  async expect(names) {
    const { w, h, reach } = PLATE, wanted = new Set(names.map(short)), fresh = [...wanted].filter((t) => !this.sewn.has(t)); if (!fresh.length) return;
    for (const [t, old] of this.sewn) { if (this.free.length >= fresh.length) break; if (!wanted.has(t)) { this.sewn.delete(t); this.free.push(old.row); } }
    fresh.length = Math.min(fresh.length, this.free.length); const all = h * fresh.length, ctx = board(w, all), plates = fresh.map((t, k) => { const plate = { row: this.free.pop(), width: this.letter(ctx, t, k * h) }; this.sewn.set(t, plate); return plate; });
    const found = await beside(signedDistance, dotsOf(ctx, w, all), w, all, reach); this.names.needsUpdate = true;
    plates.forEach((plate, k) => { if (this.sewn.get(fresh[k]) === plate) this.names.image.data.set(found.subarray(k * w * h, (k + 1) * w * h), plate.row * w * h); });
  }

  /** Writes a name on a canvas, y dots down: all capitals the same height, long names in narrower letters. Returns its width in metres. */
  letter(ctx, up, y) {
    const { w, h, tall } = PLATE, most = 0.355 / PLATE.metre;
    let track = 5, wide = 0, letters = [];
    for (const cut of ['condensed', 'extra-condensed']) {                    // set letter by letter, so that the space between them can shrink before they do
      ctx.font = `${cut} 800 100px ${this.font}`; const m = ctx.measureText('H'), size = 100 * tall / (m.actualBoundingBoxAscent || 69);
      ctx.font = `${cut} 800 ${size}px ${this.font}`; letters = [...up].map((c, k) => ctx.measureText(up.slice(k, k + 2)).width - (up[k + 1] ? ctx.measureText(up[k + 1]).width : 0));
      wide = letters.reduce((a, b) => a + b, 0); track = Math.max(1.5, Math.min(5, (most - wide) / Math.max(1, up.length - 1))); if (wide + track * (up.length - 1) <= most) break;
    }
    const full = wide + track * (up.length - 1), fit = Math.min(1, most / full); let x = 0;
    ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.save(); ctx.translate((w - full * fit) / 2, y + (h + tall) / 2); ctx.scale(fit, 1); letters.forEach((a, k) => { ctx.fillText(up[k], x, 0); x += a + track; }); ctx.restore();
    return full * fit * PLATE.metre;
  }

  /** The words of all teams, one below the other. */
  async writeWords() {
    const { w, h, reach } = NAME, all = h * WORDS, ctx = board(w, all); ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `condensed 800 ${h * 1.02}px ${this.font}`; if ('letterSpacing' in ctx) ctx.letterSpacing = '4px';
    TEAMS.forEach((t, i) => { const up = t.nick.toUpperCase(), fit = Math.min(1, (w * 0.95) / Math.max(1, ctx.measureText(up).width)); ctx.save(); ctx.translate(w / 2, h * (i + 0.54)); ctx.scale(fit, 1); ctx.fillText(up, 0, 0); ctx.restore(); });
    this.words.image.data.set(await beside(signedDistance, dotsOf(ctx, w, all), w, all, reach)); this.words.needsUpdate = true;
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
