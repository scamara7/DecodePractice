// What a person wears, as numbers: one row of colours and settings per person in a float texture that the athlete
// shader reads. The slot list below is the contract between this file and athlete-shader.js.
import * as THREE from 'three';
import { TEAMS } from '../football/teams.js';
import { practiceKit } from '../football/uniforms.js';
import { LOGO, digitPlaces } from './athlete-atlas.js';

/** Slot: rgb + one number. */
export const SLOT = {
  shell: 0,      // helmet colour, finish roughness
  shellA: 1,     // middle stripe, half width in metres
  shellB: 2,     // stripe outside it, width
  mask: 3,       // face mask, metalness of the shell
  jersey: 4,     // base colour, 1 = has a yoke
  yoke: 5,       // yoke colour, number style
  number: 6,     // numeral colour, tens digit (-1 = none)
  outline: 7,    // numeral outline, ones digit (-1 = no number)
  sleeve0: 8, sleeve1: 9, sleeve2: 10,    // stripes top to bottom; how many (in the first)
  collar: 11,    // collar, name width as a share of its atlas row
  pants: 12,     // base, how many side stripes
  pants0: 13, pants1: 14, pants2: 15,     // outer to inner
  sock: 16,      // base, how many bands
  sock0: 17, sock1: 18,
  shoe: 19,      // shoe, sole brightness
  glove: 20,     // glove, 1 = wears them
  under: 21,     // undershirt sleeve colour, sleeve style 0 none 1 long 2 elbow 3 wrist tape
  skin: 22,      // skin, dirt 0..1
  hair: 23,      // hair, sweat 0..1
  figure: 24,    // lean weight, heavy weight, part switches, kind (0 player 1 official 2 coach)
  logo: 25,      // atlas cell u v w h, w = 0 without a mark
  extra: 26,     // name row v, seed 0..1, 1 eye black + 2 plaster on the nose, tint of the visor
  build: 27,     // belly, thick limbs, neck, hair that stands off the head in metres
  face: 28,      // jaw, nose, chin, cheeks: -1..1, moved in the vertex shader
  gear: 29,      // left arm, right arm (ARM below), knees (0 none 1 brace 2 sleeve), socks (0 as designed 1 white below 2 worn low 3 taped shoes)
  wear: 30,      // grass 0..1, mud 0..1, ink on the arms 0..1, beard + 8 * hair + 64 * shirt under the pads
  plate: 31,     // bumpers of the helmet, row of the team's word
  word: 32,      // colour of that word and of the number on the back of the helmet (-1 = none)
  head: 33,      // which of the men in faces.webp, cage (one bit), hair that falls out of the helmet, marks of hits on the shell 0..1
  mouth: 34,     // mouth guard, 1 = between his teeth
  cut: 35,       // edge that repeats in all his stripes (EDGE), shoulders (CUT), cloth (WEAVE), outer seam of the pants (LEG)
  place: 36,     // where the tens and the ones stand, in cell heights; how the numbers are trimmed (TRIM); stripes on the sleeve
  shade: 37,     // third colour of the numbers, stars of the captain's patch (-1 = none, -2 = a practice shirt without any patch)
  sewn: 38,     // colour of the name, 1 = patch of the season
};
export const SLOTS = 39;
export const CUT = { bands: 0, bolt: 1, blanket: 2, ridge: 3, wave: 4, plates: 5, fan: 6, western: 7, check: 8 };
export const TRIM = { plain: 0, outline: 1, double: 2, shade: 3, inline: 4 };
export const WEAVE = { none: 0, grain: 1, storm: 2, blanket: 3, contour: 4, water: 5, forged: 6, deco: 7, denim: 8 };
export const LEG = { stripe: 0, bolt: 1, blanket: 2, wedge: 3, wave: 4, seam: 5, pair: 6, stitched: 7 };
export const EDGE = { straight: 0, saw: 1, bolt: 2, step: 3, ridge: 4, wave: 5 };
const EDGE_OF = { bolt: 'bolt', blanket: 'step', ridge: 'ridge', wave: 'wave' };

/** Men of tools/model/face.py by tone of skin, from light to dark, and which of them look right on a heavy body. */
const MEN = [[6, 7, 8, 9, 10, 11], [8, 10, 5], [5, 4, 0], [0, 1, 2, 3, 4]], BROAD = [2, 3, 5, 7, 11];

/** Face masks by position, as bits: 1 two bars and an open view, 2 three bars, 4 a closed mouth, 8 full cage. */
const CAGE = { QB: 1, K: 1, P: 1, WR: 2, CB: 2, FS: 2, SS: 4, HB: 4, FB: 4, TE: 4, OLB: 4, MLB: 4, LS: 4, T: 8, G: 8, C: 8, DT: 8, DE: 8 };

/** What a man wears on an arm. */
export const ARM = { bare: 0, sleeve: 1, elbow: 2, wrist: 3, fore: 4, biceps: 5, tape: 6, card: 7 };
// Beards by number: 0 none, 1 stubble, 2 full, 3 around the mouth, 4 moustache.
const HAIR = { shaved: 0, short: 1, fade: 2, afro: 3, thin: 4, locks: 5, rows: 6 }, VOLUME = [0, 0.011, 0.009, 0.030, 0.006, 0.007, 0.003];      // how far it stands off, metres

/** Switches for whole parts, packed into figure.z as bits. */
export const PARTS = { helmet: 1, visor: 2, towel: 4, cap: 8, headset: 16, open: 32 };

const SKIN = ['#DDB195', '#C99A78', '#B08260', '#93694A', '#7A553E', '#5F4231', '#4A3227'].map((c) => new THREE.Color(c));
const FINISH = { gloss: [0.13, 0.0], satin: [0.34, 0.0], matte: [0.58, 0.0], metallic: [0.24, 0.55] };
const KIND = { player: 0, official: 1, coach: 2 };

const _c = new THREE.Color();
const pick = (x, table) => { let k = x; for (let i = 0; i < table.length; i += 2) { k -= table[i + 1]; if (k < 0) return table[i]; } return table[0]; };
const wide = (x) => (x - 0.5) * 2, clamp01 = (x) => Math.max(0, Math.min(1, x));
const hash = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

export class LookTable {
  constructor(people, atlas) {
    this.data = new Float32Array(people * SLOTS * 4); this.atlas = atlas; this.hair = new Uint8Array(people); this.marks = new Float32Array(people);      // hair: 1 = stands on a bare head, 2 = locks
    this.texture = new THREE.DataTexture(this.data, SLOTS, people, THREE.RGBAFormat, THREE.FloatType);
    this.texture.needsUpdate = true;
  }

  set(i, look) {
    const d = this.data, row = i * SLOTS * 4;
    const put = (slot, color, a = 0) => { _c.set(color); const o = row + slot * 4; d[o] = _c.r; d[o + 1] = _c.g; d[o + 2] = _c.b; d[o + 3] = a; };
    const raw = (slot, x, y, z, w) => d.set([x, y, z, w], row + slot * 4);
    const kind = KIND[look.kind] ?? 0, team = look.team || TEAMS[0], u = look.kit?.startsWith?.('practice') ? practiceKit(team, look.kit === 'practice1', look.pos) : team.uniforms[look.kit] || team.uniforms.home;
    let key = (look.number ?? i) * 1.7 + (kind ? i * 7.3 : 0); const who = String(look.name || ''); for (let k = 0; k < who.length; k++) key = (key * 1.31 + who.charCodeAt(k)) % 997;
    const seed = hash(key), rnd = (n) => hash(key * 0.37 + n * 5.13), hat = look.helmet === false;
    const H = u.helmet, J = u.jersey, [rough, metal] = FINISH[H.finish] || FINISH.gloss;

    raw(SLOT.cut, 0, 0, 0, 0); raw(SLOT.place, 0, 0, 1, 0); put(SLOT.shade, H.shell, -1); put(SLOT.sewn, H.shell, 0);
    put(SLOT.shell, H.shell, rough);
    const s = H.stripes || [];
    put(SLOT.shellA, s[0]?.[0] || H.shell, (s[0]?.[1] || 0) * 0.030);
    put(SLOT.shellB, s[1]?.[0] || H.shell, (s[1]?.[1] || 0) * 0.030);
    put(SLOT.mask, H.mask, metal);
    // bumpers in the colour of the shell or, on some teams, of the mask; the word stands out against them
    const bright = (c) => { _c.set(c); return 0.3 * _c.r + 0.6 * _c.g + 0.1 * _c.b; }, cell = TEAMS.findIndex((t) => t.id === team.id), base = cell % 3 === 1 ? H.mask : H.shell, light = bright(base) > 0.25;
    put(SLOT.plate, base, Math.max(0, cell));
    put(SLOT.word, [H.mask, s[0]?.[0], s[1]?.[0], light ? '#101113' : '#F2F2EF'].filter(Boolean).sort((x, y) => Math.abs(bright(y) - bright(base)) - Math.abs(bright(x) - bright(base)))[0], look.number == null ? -1 : 0);
    const men = MEN[Math.min(3, Math.floor(Math.max(0, Math.min(0.999, look.skin ?? seed)) * 4))], broad = men.filter((m) => BROAD.includes(m)), few = look.bulk > 0.62 && broad.length > 1 ? broad : men;
    raw(SLOT.head, look.face ?? few[Math.floor(rnd(23) * few.length)], CAGE[look.pos] || (look.bulk > 0.62 ? 8 : [1, 2, 4][Math.floor(rnd(21) * 2.99)]), 0, this.marks[i] = 0.06 + 0.30 * rnd(22) + (look.bulk > 0.62 ? 0.12 : 0));

    if (kind === 0) {
      put(SLOT.jersey, J.base, J.yoke ? 1 : 0); put(SLOT.yoke, J.yoke || J.base, Math.max(0, cell)); put(SLOT.collar, J.collar || J.base);
      const n = look.number == null ? -1 : Math.max(0, Math.min(99, look.number | 0));
      put(SLOT.number, J.number, n >= 10 ? Math.floor(n / 10) : -1); put(SLOT.outline, J.outline || J.number, n < 0 ? -1 : n % 10);
      const sl = J.sleeve || [];
      for (let k = 0; k < 3; k++) put(SLOT.sleeve0 + k, sl[k] || J.base, k ? 0 : Math.min(3, sl.length));
      raw(SLOT.cut, EDGE[EDGE_OF[J.cut]] || 0, CUT[J.cut] || 0, WEAVE[J.weave] || 0, LEG[u.pants.cut] || 0);
      raw(SLOT.place, ...digitPlaces(team.id, Math.max(0, n)), TRIM[J.trim] ?? TRIM.outline, 0);
      put(SLOT.shade, J.shade || J.outline || J.number, u.practice ? -2 : look.pos === 'QB' || rnd(30) < 0.09 ? 1 + Math.floor(rnd(31) * 3.99) : -1);
      // the name in the colour of the number, unless the shoulders behind it swallow that
      const behind = J.yoke && J.cut !== 'check' ? J.yoke : J.base; put(SLOT.sewn, [J.number, J.outline, bright(behind) > 0.25 ? '#101113' : '#F2F2EF'].find((c) => Math.abs(Math.cbrt(bright(c)) - Math.cbrt(bright(behind))) > 0.24), 1);
      const ps = u.pants.stripe || [];
      put(SLOT.pants, u.pants.base, Math.min(3, ps.length));
      for (let k = 0; k < 3; k++) put(SLOT.pants0 + k, ps[k] || u.pants.base);
      const b = u.socks.bands || [];
      put(SLOT.sock, u.socks.base, Math.min(2, b.length)); put(SLOT.sock0, b[0] || u.socks.base); put(SLOT.sock1, b[1] || u.socks.base);
      put(SLOT.shoe, pick(rnd(33), [u.shoes || '#F4F4F2', 0.42, '#F1F1EE', 0.24, '#141518', 0.26, u.gloves || '#F4F4F2', 0.08]), 1);
    } else if (kind === 1) {   // officials: black and white, white side stripe on black trousers
      put(SLOT.jersey, '#F1F1EE'); put(SLOT.yoke, '#101113'); put(SLOT.collar, '#101113'); put(SLOT.number, '#101113', 1 + (i * 5) % 9); put(SLOT.outline, '#F1F1EE', (i * 3) % 10); raw(SLOT.place, -0.30, 0.30, 1, 0);
      put(SLOT.pants, '#121316', 1); put(SLOT.pants0, '#F1F1EE'); put(SLOT.sleeve0, '#101113', 0); put(SLOT.shoe, '#0C0C0E', 0.1);
      put(SLOT.shell, '#0E0F11', 0.8); put(SLOT.shellA, '#F1F1EE');
    } else {                   // coaches: team polo or grey top, plain trousers, team cap
      const top = seed < 0.55 ? team.colors.primary : seed < 0.8 ? '#D9DBDD' : team.colors.dark;
      put(SLOT.jersey, top); put(SLOT.yoke, team.colors.secondary); put(SLOT.collar, seed < 0.55 ? team.colors.secondary : team.colors.primary); put(SLOT.number, top, -1); put(SLOT.outline, top, -1);
      put(SLOT.pants, ['#B49A74', '#1D2026', '#3A3E45'][Math.floor(seed * 2.99)], 0); put(SLOT.pants0, top); put(SLOT.sleeve0, top, 0); put(SLOT.shoe, '#E9E9E6', 1);
      put(SLOT.shell, team.colors.primary, 0.8); put(SLOT.shellA, team.colors.secondary);
    }

    // one man in seven dresses with care, and people know him by it: one colour on shoes, gloves, bands and mouth, a single long sleeve
    const vain = kind === 0 && look.bulk < 0.62 && rnd(35) < 0.16, accent = pick(rnd(36), ['#F2F2F0', 0.30, '#141518', 0.20, [J.outline, J.number, u.gloves].find((c) => bright(c || '#000000') > 0.12) || '#F2F2F0', 0.50]);
    if (vain) put(SLOT.shoe, accent, 1);
    const gloves = kind === 0 && (look.gloves ?? true);
    put(SLOT.glove, vain ? accent : pick(rnd(34), [u.gloves || '#F2F2F0', 0.56, '#F2F2F0', 0.22, '#17181B', 0.22]), gloves ? 1 : 0);
    const sleeves = { long: 1, elbow: 2, wrist: 3 }[look.sleeves] ?? (look.sleeves === true ? 1 : Number(look.sleeves) || 0);
    put(SLOT.under, vain ? accent : rnd(9) < 0.3 ? '#F0F0EE' : rnd(9) < 0.55 ? '#121316' : u.under || '#111111');

    put(SLOT.mouth, pick(rnd(24), ['#F2F2EE', 0.35, u.gloves || '#F2F2F0', 0.25, '#B7E23A', 0.15, '#17181A', 0.25]), kind === 0 && !hat && look.pos !== 'QB' && rnd(25) < 0.42 ? 1 : 0);

    const tone = Math.max(0, Math.min(1, look.skin ?? seed)) * (SKIN.length - 1), k = Math.min(SKIN.length - 2, Math.floor(tone)), o = row + SLOT.skin * 4;
    _c.copy(SKIN[k]).lerp(SKIN[k + 1], tone - k); d[o] = _c.r; d[o + 1] = _c.g; d[o + 2] = _c.b; d[o + 3] = 1;
    const grey = kind && seed > 0.45;
    put(SLOT.hair, grey ? '#8E8B88' : tone < 1.4 ? ['#5A3A20', '#2A1B12', '#8A5F31', '#6E3218'][Math.floor(rnd(1) * 3.99)] : '#0F0C0B', look.sweat ?? 0.35);

    // bulk 0 lean, 0.4 athletic, 1 lineman: the mesh is the athletic man plus a share of one of two differences
    const bulk = Math.max(0, Math.min(1, kind === 2 ? 0.35 + 0.6 * rnd(27) : look.bulk ?? 0.4)), lean = Math.max(0, 1 - bulk / 0.4), heavy = Math.max(0, (bulk - 0.4) / 0.6);
    const parts = (kind === 0 && !hat ? PARTS.helmet : 0) | (kind === 0 && !hat && look.visor && rnd(32) < 0.55 ? PARTS.visor : 0) | (kind === 0 && look.towel ? PARTS.towel : 0) | (kind && look.cap !== false && (kind === 1 || seed < 0.75) ? PARTS.cap : 0) | (kind === 2 && look.cap !== false && (look.headset ?? rnd(29) < 0.65) ? PARTS.headset : 0) | (look.strap === 'open' ? PARTS.open : 0);
    raw(SLOT.figure, lean, heavy, parts, kind);
    const hair = this.style(raw, look, { kind, bulk, sleeves, vain, rnd, tone: tone / (SKIN.length - 1) }), bare = !(parts & (PARTS.helmet | PARTS.cap));
    this.hair[i] = hair === HAIR.locks ? 2 : bare && VOLUME[hair] > 0.004 ? 1 : 0;

    if (kind === 1 || cell < 0) raw(SLOT.logo, 0, 0, 0, 0);
    else raw(SLOT.logo, (cell % LOGO.cols) / LOGO.cols, Math.floor(cell / LOGO.cols) / LOGO.rows, 1 / LOGO.cols, 1 / LOGO.rows);
    const plate = kind === 0 && look.name && !u.practice ? this.atlas.drawName(String(look.name)) : null;
    d[row + SLOT.collar * 4 + 3] = plate ? plate.width : 0;
    raw(SLOT.extra, plate ? plate.row : 0, seed, kind ? 0 : (seed > 0.62 ? 1 : 0) + (look.nose ?? rnd(28) < 0.10 ? 2 : 0), typeof look.visor === 'number' ? look.visor : 1);
    this.texture.needsUpdate = true;
  }

  /** Everything about a man that is his own and not his team's: build, face, beard, tape, sleeves, braces. */
  style(raw, look, { kind, bulk, sleeves, vain, rnd, tone }) {
    const pos = look.pos || '', line = bulk > 0.62 && kind === 0, qb = pos === 'QB', age = kind ? 0.5 : 0;
    const hair = HAIR[look.hair] ?? pick(rnd(17), tone > 0.4 ? [HAIR.shaved, 0.13 + age * 0.2, HAIR.short, 0.22, HAIR.fade, 0.27 - age * 0.3, HAIR.afro, kind ? 0 : 0.12, HAIR.locks, kind ? 0 : line ? 0.10 : 0.20, HAIR.rows, kind ? 0 : 0.10, HAIR.thin, age * 0.4] : [HAIR.shaved, 0.08 + age * 0.2, HAIR.short, 0.54, HAIR.fade, 0.30 - age * 0.4, HAIR.thin, 0.08 + age * 0.3]);
    // a hundred and forty kilos sit on the belly of one lineman and in the legs of the next
    const fat = clamp01((bulk - 0.42) / 0.5) * (kind || 'TGCDT'.includes(pos) ? 1 : 0.25);
    raw(SLOT.build, kind ? clamp01(rnd(2) * 1.3 - 0.35) * 0.7 : fat * (0.45 + 0.75 * rnd(2)), fat * (0.6 + 0.5 * rnd(3)), kind ? 0.2 * rnd(4) : 0.25 + 0.75 * fat * (0.6 + 0.5 * rnd(4)), VOLUME[hair] * (0.7 + 0.6 * rnd(26)));
    raw(SLOT.face, wide(rnd(5)) * 0.8 + fat * 0.7, wide(rnd(6)) * 0.7 + (tone - 0.45) * 0.7, wide(rnd(7)), wide(rnd(8)) * 0.6 + fat * 0.9);
    let L = ARM.bare, R = ARM.bare, knee = 0, sock = 0;
    if (kind === 0) {
      const one = (x) => (line ? pick(x, [ARM.bare, 0.22, ARM.elbow, 0.30, ARM.tape, 0.34, ARM.wrist, 0.14]) : pick(x, [ARM.bare, 0.30, ARM.sleeve, 0.16, ARM.fore, 0.16, ARM.wrist, 0.16, ARM.biceps, 0.12, ARM.tape, 0.10]));
      L = R = sleeves; if (!sleeves || rnd(12) < 0.35) { L = one(rnd(10)); R = rnd(13) < 0.45 ? L : one(rnd(11)); }
      if (sleeves === 1 && rnd(12) >= 0.35) L = R = 1;
      if (vain) { const left = rnd(37) < 0.5; L = left ? ARM.sleeve : ARM.wrist; R = left ? ARM.wrist : ARM.sleeve; }
      if (qb && L !== 1) { L = ARM.card; if (R === ARM.tape || R === ARM.elbow || R === ARM.fore) R = ARM.wrist; }
      knee = line ? (rnd(14) < ('TGC'.includes(pos) ? 0.80 : 0.30) ? 1 : 0) : rnd(14) < 0.12 && !vain ? 2 : 0;
      sock = pick(rnd(15), line ? [0, 0.6, 1, 0.25, 3, 0.15] : [0, 0.46, 1, 0.24, 2, 0.12, 3, 0.18]);
    }
    raw(SLOT.gear, L, R, knee, sock);
    const beard = pick(rnd(16), kind === 1 ? [0, 0.8, 1, 0.2] : tone > 0.4 ? [0, 0.18, 1, 0.24, 2, 0.32, 3, 0.18, 4, 0.08] : [0, 0.28, 1, 0.30, 2, 0.30, 3, 0.07, 4, 0.05]);
    const tee = kind ? 0 : rnd(18) < 0.62 ? 1 : 0, ink = kind || rnd(19) > 0.5 ? 0 : 0.5 + rnd(20) * 0.5;
    raw(SLOT.wear, look.grass || 0, look.mud || 0, ink, beard + 8 * hair + 64 * tee);
    return hair;
  }

  /** Stains of one man, 0..1 each; his helmet collects marks with them, and he sweats. */
  soil(i, grass, mud) { const o = (i * SLOTS + SLOT.wear) * 4, d = this.data; if (Math.abs(d[o] - grass) + Math.abs(d[o + 1] - mud) < 0.004) return; d[o] = grass; d[o + 1] = mud; const h = (i * SLOTS + SLOT.head) * 4; d[h + 3] = Math.min(0.80, this.marks[i] + 0.5 * grass); const s = (i * SLOTS + SLOT.hair) * 4 + 3; d[s] = Math.max(d[s], Math.min(0.95, 0.35 + 1.4 * grass)); this.texture.needsUpdate = true; }

  dispose() { this.texture.dispose(); }
}

