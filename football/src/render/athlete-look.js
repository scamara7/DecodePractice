// What a person wears, as numbers: one row of colours and settings per person in a float texture that the athlete
// shader reads. The slot list below is the contract between this file and athlete-shader.js.
import * as THREE from 'three';
import { TEAMS } from '../football/teams.js';
import { LOGO } from './athlete-atlas.js';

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
  extra: 26,     // name row v, seed 0..1, eye black, tint of the visor
};
export const SLOTS = 27;

/** Switches for whole parts, packed into figure.z as bits. */
export const PARTS = { helmet: 1, visor: 2, towel: 4, cap: 8, bull: 16 };

const SKIN = ['#EBC4A8', '#D6A583', '#B5825D', '#8C5F42', '#66432F', '#472D21', '#311E17'].map((c) => new THREE.Color(c));
const FINISH = { gloss: [0.13, 0.0], satin: [0.34, 0.0], matte: [0.58, 0.0], metallic: [0.24, 0.55] };
const KIND = { player: 0, official: 1, coach: 2 };

const _c = new THREE.Color();
const hash = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

export class LookTable {
  constructor(people, atlas) {
    this.data = new Float32Array(people * SLOTS * 4); this.atlas = atlas;
    this.texture = new THREE.DataTexture(this.data, SLOTS, people, THREE.RGBAFormat, THREE.FloatType);
    this.texture.needsUpdate = true;
  }

  set(i, look) {
    const d = this.data, row = i * SLOTS * 4;
    const put = (slot, color, a = 0) => { _c.set(color); const o = row + slot * 4; d[o] = _c.r; d[o + 1] = _c.g; d[o + 2] = _c.b; d[o + 3] = a; };
    const raw = (slot, x, y, z, w) => d.set([x, y, z, w], row + slot * 4);
    const kind = KIND[look.kind] ?? 0, team = look.team || TEAMS[0], u = team.uniforms[look.kit === 'away' ? 'away' : 'home'];
    const seed = hash(i * 7.3 + (look.number || 0) * 1.7), hat = look.helmet === false;
    const H = u.helmet, J = u.jersey, [rough, metal] = FINISH[H.finish] || FINISH.gloss;

    put(SLOT.shell, H.shell, rough);
    const s = H.stripes || [];
    put(SLOT.shellA, s[0]?.[0] || H.shell, (s[0]?.[1] || 0) * 0.030);
    put(SLOT.shellB, s[1]?.[0] || H.shell, (s[1]?.[1] || 0) * 0.030);
    put(SLOT.mask, H.mask, metal);

    if (kind === 0) {
      put(SLOT.jersey, J.base, J.yoke ? 1 : 0); put(SLOT.yoke, J.yoke || J.base, team.numerals === 'plain' ? 1 : 0); put(SLOT.collar, J.collar || J.base);
      const n = look.number == null ? -1 : Math.max(0, Math.min(99, look.number | 0));
      put(SLOT.number, J.number, n >= 10 ? Math.floor(n / 10) : -1); put(SLOT.outline, J.outline || J.number, n < 0 ? -1 : n % 10);
      const sl = J.sleeve || [];
      for (let k = 0; k < 3; k++) put(SLOT.sleeve0 + k, sl[k] || J.base, k ? 0 : Math.min(3, sl.length));
      const ps = u.pants.stripe || [];
      put(SLOT.pants, u.pants.base, Math.min(3, ps.length));
      for (let k = 0; k < 3; k++) put(SLOT.pants0 + k, ps[k] || u.pants.base);
      const b = u.socks.bands || [];
      put(SLOT.sock, u.socks.base, Math.min(2, b.length)); put(SLOT.sock0, b[0] || u.socks.base); put(SLOT.sock1, b[1] || u.socks.base);
      put(SLOT.shoe, u.shoes || '#F4F4F2', 1);
    } else if (kind === 1) {   // officials: black and white, white side stripe on black trousers
      put(SLOT.jersey, '#F1F1EE'); put(SLOT.yoke, '#101113'); put(SLOT.collar, '#101113'); put(SLOT.number, '#101113', -1); put(SLOT.outline, '#F1F1EE', (i * 3) % 10);
      put(SLOT.pants, '#121316', 1); put(SLOT.pants0, '#F1F1EE'); put(SLOT.sleeve0, '#101113', 0); put(SLOT.shoe, '#0C0C0E', 0.1);
      put(SLOT.shell, '#0E0F11', 0.8); put(SLOT.shellA, '#F1F1EE');
    } else {                   // coaches: team polo or grey top, plain trousers, team cap
      const top = seed < 0.55 ? team.colors.primary : seed < 0.8 ? '#D9DBDD' : team.colors.dark;
      put(SLOT.jersey, top); put(SLOT.yoke, team.colors.secondary); put(SLOT.collar, seed < 0.55 ? team.colors.secondary : team.colors.primary); put(SLOT.number, top, -1); put(SLOT.outline, top, -1);
      put(SLOT.pants, ['#B49A74', '#1D2026', '#3A3E45'][Math.floor(seed * 2.99)], 0); put(SLOT.pants0, top); put(SLOT.sleeve0, top, 0); put(SLOT.shoe, '#E9E9E6', 1);
      put(SLOT.shell, team.colors.primary, 0.8); put(SLOT.shellA, team.colors.secondary);
    }

    const gloves = kind === 0 && (look.gloves ?? true);
    put(SLOT.glove, u.gloves || '#F2F2F0', gloves ? 1 : 0);
    const sleeves = { long: 1, elbow: 2, wrist: 3 }[look.sleeves] ?? (look.sleeves === true ? 1 : Number(look.sleeves) || 0);
    put(SLOT.under, u.under || '#111111', kind === 0 ? sleeves : 0);

    const tone = Math.max(0, Math.min(1, look.skin ?? seed)) * (SKIN.length - 1), k = Math.min(SKIN.length - 2, Math.floor(tone)), o = row + SLOT.skin * 4;
    _c.copy(SKIN[k]).lerp(SKIN[k + 1], tone - k); d[o] = _c.r; d[o + 1] = _c.g; d[o + 2] = _c.b; d[o + 3] = look.dirt || 0;
    const grey = kind && seed > 0.45;
    put(SLOT.hair, grey ? '#8E8B88' : tone < 1.2 && seed < 0.5 ? '#5A3A20' : '#14100E', look.sweat ?? 0.25);

    // bulk 0 lean, 0.4 athletic, 1 lineman: the mesh is the athletic man plus a share of one of two differences
    const bulk = Math.max(0, Math.min(1, look.bulk ?? 0.4)), lean = Math.max(0, 1 - bulk / 0.4), heavy = Math.max(0, (bulk - 0.4) / 0.6);
    const parts = (kind === 0 && !hat ? PARTS.helmet : 0) | (kind === 0 && !hat && look.visor ? PARTS.visor : 0) | (kind === 0 && look.towel ? PARTS.towel : 0) | (kind && look.cap !== false && (kind === 1 || seed < 0.75) ? PARTS.cap : 0) | (bulk > 0.62 ? PARTS.bull : 0);
    raw(SLOT.figure, lean, heavy, parts, kind);

    const cell = TEAMS.findIndex((t) => t.id === team.id);
    if (kind === 1 || cell < 0) raw(SLOT.logo, 0, 0, 0, 0);
    else raw(SLOT.logo, (cell % LOGO.cols) / LOGO.cols, Math.floor(cell / LOGO.cols) / LOGO.rows, 1 / LOGO.cols, 1 / LOGO.rows);
    const name = kind === 0 && look.name ? String(look.name) : '';
    d[row + SLOT.collar * 4 + 3] = name ? this.atlas.drawName(i, name) : 0;
    raw(SLOT.extra, i, seed, kind === 0 && seed > 0.62 ? 1 : 0, typeof look.visor === 'number' ? look.visor : 1);
    this.texture.needsUpdate = true;
  }

  dispose() { this.texture.dispose(); }
}

