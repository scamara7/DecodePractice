// What a team cuts into its cloth: yokes, piping, stripes on sleeves, legs, socks. One picture for each cut, front and back; a point of
// it says how many metres it lies inside each of up to four colours. So the shader looks once and mixes, whatever the team wears, and
// the edges are sharp at any size. The pictures are worked out here once, beside the game, and hold no colours: those are in the LookTable.
import * as THREE from 'three';
import { beside } from '../core/beside.js';

/** Metres that a channel reaches to either side of an edge. */
export const REACH = 0.024;
/** Where a picture lies on the man: metres at its left and upper end and how many it is wide and tall. trunk: across from the middle, height (from the top down).
 *  sleeve: up from the edge; around, one repeat. leg: around from the outer seam, down from the hip joint. sock: down from the hip joint, around.
 *  knee: away from the middle of the kneecap to either side, down from the knee. */
export const FRAME = { trunk: [-0.34, 1.64, 0.68, -0.34], sleeve: [-0.0135, 0, 0.108, 1], leg: [-0.075, -0.15, 0.15, 0.72], sock: [0.600, -0.16, 0.10, 0.32], knee: [0, -0.12, 0.12, 0.24] };
/** The pictures in their order. Of a trunk the next one is its back. */
const NAMES = ['plain', 'plainBack', 'bolt', 'boltBack', 'ridge', 'ridgeBack', 'plates', 'platesBack', 'fan', 'fanBack', 'western', 'westernBack', 'check', 'checkBack', 'official', 'officialBack', 'coach', 'coachBack',
  'sleeve', 'sleeveBands', 'sleeveBlanket', 'sleeveWave', 'sleeveWestern', 'sleeveCheck', 'sleeveOfficial', 'sleeveCoach',
  'leg', 'leg1', 'leg2', 'leg3', 'legBolt', 'legBlanket', 'legWedge', 'legWave', 'legSeam', 'legPair', 'legStitched', 'legOfficial', 'sock', 'sockStep', 'sockRidge', 'sockWave', 'kneeBrace', 'kneeSleeve', 'weave', 'weave2'];
export const layer = (name) => { const i = NAMES.indexOf(name); if (i < 0) throw new Error('no cut ' + name); return i; };
/** Metres after which a pattern repeats along the sleeve's edge or down the leg; everything else is as long as its frame. */
export const REPEAT = { sleeveBlanket: 0.052, sleeveWave: 2 * Math.PI / 74, sleeveCheck: 0.108, sleeveOfficial: 2 * Math.PI * 0.085 / 9, legBlanket: 0.052 };

/** The tone woven into the cloth of a team, seen close: metres across and down of a piece that repeats. Four in a picture, each in a channel. */
const WEAVES = { grain: [0.182, 0.40], storm: [0.200, 0.1905], blanket: [0.036, 0.042], contour: [0.400, 0.400], water: [0.2166, 0.2992], forged: [0.1053, 0.0909], deco: [0.088, 0.088], denim: [0.0404, 0.03636] };
/** Its picture, one over the width, one over the height, the channel; -1 for plain cloth. */
export const weave = (name) => { const i = Object.keys(WEAVES).indexOf(name); return i < 0 ? [0, 1, 1, -1] : [layer('weave') + (i >> 2), 1 / WEAVES[name][0], 1 / WEAVES[name][1], i % 4]; };

/** All pictures, one after the other, four bytes a point. Runs beside: uses nothing from outside. */
function draw(size, reach, names, frame, repeat, weaves) {
  const NAPE = 1.464, H = 4e-4, OUT = -1, out = new Uint8Array(names.length * size * size * 4);      // on the back every second colour ends in a level line between the name and the number
  const wave = (x) => Math.abs(x - Math.floor(x) - 0.5), ramp = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const bolt = (t) => { t /= 0.115; t -= Math.floor(t); return t < 0.68 ? t / 0.68 : (1 - t) / 0.32; }, ridge = (t) => Math.max(1 - wave(t / 0.110 + 0.36) * 2, 0.78 - wave(t / 0.071 + 0.10) * 1.7);
  // metres to where g is nothing, for a g that changes steadily; and to the ends of lo < g < hi
  const slope = (g, x, y) => Math.max(1e-3, Math.hypot(g(x + H, y) - g(x - H, y), g(x, y + H) - g(x, y - H)) / (2 * H));
  const inside = (g) => (x, y) => g(x, y) / slope(g, x, y), between = (g, lo, hi) => (x, y) => { const v = g(x, y); return Math.min(v - lo, hi - v) / slope(g, x, y); };
  const both = (...l) => (x, y) => Math.min(...l.map((g) => g(x, y))), either = (...l) => (x, y) => Math.max(...l.map((g) => g(x, y))), none = () => OUT, box = (x, a, b) => Math.min(x - a, b - x);
  // steps: n of them over half a repeat, each metres high; how far a point lies above them
  const stairs = (y, t, long, high) => { const a = wave(t / long) * long; let d = OUT; for (let k = 0; k < 4; k++) d = Math.max(d, Math.min(k < 3 ? (k + 1) / 7.99 * long - a : 1, y - high * k / 3)); return d; };
  const sleeve = (x, y) => Math.min(y - 1.380, Math.abs(x) - 0.150), seam = (x, y) => (Math.abs(x) - 0.196) * 0.875 + (y - 1.385) * 0.484, armpit = (x, y) => y + Math.max(Math.abs(x) - 0.21, 0) - 1.380;
  // the yoke, the piping, a third colour, where the stripes of the sleeve belong
  const trunk = (yoke, lo, hi, third = none) => [inside(yoke), between(yoke, lo, hi), third, sleeve];
  const boltY = (x) => 1.590 - 0.62 * Math.abs(x) + 0.105 * (bolt(Math.abs(x) + 0.030) - 0.5), west = (x) => 1.476 + 0.44 * Math.abs(Math.abs(x) - 0.112);
  // the fan is measured over the shoulder, not across the picture: how far forward the chest lies there, and the way from the ridge of the shoulder down to a point of it
  const deep = (x, y) => { const z = 0.135 + 0.5 * Math.max(1.53 - y, 0) - 2.5 * Math.max(Math.abs(x) - 0.15, 0) ** 2; return z * Math.sqrt(Math.max(0, 1 - Math.max((y - 1.6) / 0.056, 0) ** 2)); }, over = (x, y) => deep(x, y) + Math.max(1.6 - y, 0);
  const ray = (x, y) => Math.hypot(Math.abs(x) - 0.050, over(x, y)), turn = (x, y) => Math.atan2(over(x, y), Math.abs(x) - 0.050) / 0.21, fan = (x, y) => 0.196 - ray(x, y);
  // officials: upright stripes; on the sleeve they run around it; a black field for the number and a pocket
  const arm = (x, y) => Math.min((Math.abs(x) - 0.2) * 0.6424 - (y - 1.515) * 0.7663 - 0.012, 0.072 + (Math.abs(x) - 0.2) * 0.766 + (y - 1.515) * 0.643), upright = (x) => (wave(x / 0.052) - 0.25) * 0.052, patch = (x, y, cx, cy, w, h) => Math.min(w - Math.abs(x - cx), h - Math.abs(y - cy));
  const legs = (g, h = none, k = none) => [g, h, k, none], around = (w) => (v) => w - Math.abs(v), band = (a, b) => (v) => box(Math.abs(v), a, b), zigzag = (v, u) => v - 0.036 * (bolt(u + 0.02) - 0.5) - 0.004, foot = (v, u) => v + 0.018 * ridge(u) * ramp(0.02, 0.10, u) * (1 - ramp(0.30, 0.46, u));
  // the woven border: stepped diamonds on a ground, a line along each side; x = metres from its middle, w = half its width
  const diamond = (x, t, w, less) => { const a = wave(t / 0.052) * 0.052; let d = OUT; for (let k = 0; k < 4; k++) d = Math.max(d, Math.min((k + 1) / 7.99 * 0.052 - a, (0.62 - 0.50 * k / 3 - less) * w - Math.abs(x))); return d; };
  const blanket = (at, w) => [(x) => w - Math.abs(x - at), (x, t) => Math.min(diamond(x - at, t, w, 0), -diamond(x - at, t, w, 0.36)), (x) => box(Math.abs(x - at), 0.80 * w, w)];
  const sock = (edge) => [0, 1].map((k) => (at, v) => Math.min(edge(at - 0.629 - k * 0.030, v), -edge(at - 0.651 - k * 0.030, v)));
  const PICTURE = {
    plain: [none, none, none, sleeve], plainBack: [none, none, none, sleeve],
    bolt: trunk((x, y) => (y - boltY(x)) * 0.62, -0.0125, 0.0060), boltBack: trunk((x, y) => (y - Math.min(boltY(x), NAPE)) * 0.9, -0.0065, 0.0036),
    ridge: trunk((x, y) => y - 1.462 - 0.060 * ridge(x), -0.0085, 0), ridgeBack: trunk((x, y) => y - NAPE + 0.004, -0.0085, 0),
    plates: [both(seam, armpit), both((x, y) => 0.0035 - Math.abs(seam(x, y)), (x, y) => y - 1.380), none, sleeve], platesBack: [both((x, y) => Math.max(seam(x, y), y - NAPE), armpit), both((x, y) => 0.0035 - Math.abs(Math.max(seam(x, y), y - NAPE)), (x, y) => y - 1.380), none, sleeve],
    fan: [fan, (x, y) => { const d = fan(x, y); return Math.max(box(d, -0.0060, 0), box(d, -0.0165, -0.0105)); }, (x, y) => Math.min((wave(turn(x, y)) - 0.25) * 0.21 * ray(x, y), ray(x, y) - 0.026, fan(x, y)), sleeve],
    fanBack: [(x, y) => y - NAPE - 0.012, (x, y) => { const d = y - NAPE - 0.012; return Math.max(box(d, -0.0060, 0), box(d, -0.0165, -0.0105)); }, none, sleeve],
    western: trunk((x, y) => (y - west(x)) * 0.90, 0.0062, 0.0092), westernBack: trunk((x, y) => y - NAPE, 0.0062, 0.0092),
    check: [none, none, none, both(seam, armpit)], checkBack: [none, none, none, both(seam, armpit)],
    official: [(x, y) => Math.max(Math.min(upright(x), -arm(x, y)), patch(x, y, 0.075, 1.385, 0.034, 0.040)), none, none, arm], officialBack: [(x, y) => Math.max(Math.min(upright(x), -arm(x, y)), patch(x, y, 0, 1.400, 0.055, 0.075)), none, none, arm], coach: [none, none, none, arm], coachBack: [none, none, none, arm],
    sleeve: [none, none, none, (h) => 0.0035 - h], sleeveBands: [(h) => box(h, -0.02, 0.026), (h) => box(h, 0.026, 0.045), (h) => box(h, 0.045, 0.064), none],
    sleeveBlanket: [...blanket(0.040, 0.032), (h) => 0.0035 - h], sleeveWave: [between((h, t) => h + 0.0070 * Math.sin(t * 74), 0.014, 0.041), between((h, t) => h + 0.0060 * Math.sin(t * 74 - 0.9), 0.050, 0.059), none, (h) => 0.0035 - h],
    sleeveWestern: [none, (h) => box(h, 0.006, 0.020), none, (h) => 0.0035 - h], sleeveOfficial: [(h, t) => (wave(t / repeat.sleeveOfficial) - 0.25) * repeat.sleeveOfficial, none, none, (h) => 0.036 - h], sleeveCoach: [none, none, none, (h) => 0.036 - h],
    // checks: where only the threads one way are dyed, where both are
    sleeveCheck: [(h, t) => Math.max(wave(h / 0.054) - 0.25, wave(t / 0.054) - 0.25) * 0.054, (h, t) => Math.min(wave(h / 0.054) - 0.25, wave(t / 0.054) - 0.25) * 0.054, none, none],
    leg: legs(none), leg1: legs(around(0.019)), leg2: legs(around(0.0255), around(0.01275)), leg3: legs(around(0.032), around(0.01152)), legOfficial: legs(around(0.014)),
    legBolt: legs((v, u) => { const w = 0.0150 - 0.012 * ramp(0.10, 0.48, u); return (w - Math.abs(zigzag(v, u))) / slope(zigzag, v, u); }), legBlanket: [...blanket(0, 0.029), none],
    legWedge: legs((v, u) => 0.046 * (1 - ramp(-0.02, 0.50, u)) + 0.002 - Math.abs(foot(v, u))),
    legWave: legs(between((v, u) => v + 0.0075 * Math.sin(u * 42), -0.020, 0.008), between((v, u) => v + 0.0065 * Math.sin(u * 42 - 0.8), 0.016, 0.0245)),
    legSeam: legs(around(0.0065), band(0.0125, 0.019)), legPair: legs(band(0.0085, 0.0165)), legStitched: legs(around(0.021), either(around(0.0085), band(0.0256, 0.0274))),
    sock: [...sock((d) => d), none, none], sockStep: [...sock((d, v) => stairs(d + 0.006, v, 0.046, 0.012)), none, none], sockRidge: [...sock(inside((d, v) => d - 0.012 * (ridge(v) - 0.5))), none, none], sockWave: [...sock(inside((d, v) => d - 0.006 * Math.sin(v * 90))), none, none],
    // a hinged brace: a black sleeve with the kneecap open, the straps above and below and the hinge darker, a bright pin in it; and a plain sleeve
    kneeBrace: [(a, d) => Math.min(0.105 - Math.abs(d), Math.hypot(a, (d + 0.008) * 0.89) - 0.049), (a, d) => Math.min(Math.max(0.018 - Math.abs(Math.abs(d) - 0.084), 0.012 - Math.hypot(a - 0.080, d)), 0.105 - Math.abs(d)), (a, d) => 0.007 - Math.hypot(a - 0.080, d), none], kneeSleeve: [(a, d) => 0.105 - Math.abs(d), none, none, none],
  };
  // random numbers on a lattice of n by m points that repeats, smooth in between, 0..1
  const noise = (x, y, n, m, seed) => { const i = Math.floor(x), j = Math.floor(y), e = (t) => t * t * (3 - 2 * t), a = e(x - i), b = e(y - j), at = (u, v) => { const k = Math.sin(((u % n + n) % n) * 127.1 + ((v % m + m) % m) * 311.7 + seed * 74.7) * 43758.5453; return k - Math.floor(k); }; return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b; };
  const frac = (x) => x - Math.floor(x), hex = (u, v) => [wave(u + 0.5 * (Math.floor(v) & 1)), v];
  const WOVEN = {
    grain: (u, v) => { const r = frac(noise(u * 2, v, 2, 1, 1) * 2.4 + noise(u * 11, v * 3, 11, 3, 3) * 1.3 + Math.sin(v * 2 * Math.PI) * 0.35 + u * 12); return ramp(0.15, 0.85, r) * ramp(1, 0.90, r) * 3.6 - 1.8; },
    storm: (u, v) => ramp(0.30, 0.42, wave(u * 14 + v * 6 + noise(u * 2, v * 2, 2, 2, 2) * 1.6)) * 2 - 1,
    blanket: (u, v) => Math.floor((wave(u) + wave(v)) * 6) % 2 * 2 - 1,
    contour: (u, v) => ramp(0.16, 0.06, wave(noise(u * 3, v * 3, 3, 3, 4) * 9)) * 2 - 0.4,
    water: (u, v) => ramp(0.18, 0.40, wave(v * 14 + Math.sin(u * 4 * Math.PI + Math.sin(v * 2 * Math.PI) * 1.7) * 0.42)) * 2 - 1,
    forged: (u, v) => { const [a] = hex(u * 4, v * 4); return ramp(0.62, 0.40, a * 1.1 + wave(v * 4)) * 2 - 1; },
    deco: (u, v) => { const [a] = hex(u * 2, v * 4); return ramp(0.28, 0.40, wave(Math.hypot(a, frac(v * 4) * 0.5) * 5) * 2) * 2 - 1; },
    denim: (u, v) => frac(u * 8 + v * 12) * 2 - 1,
  };
  names.forEach((name, i) => {
    if (name.startsWith('weave')) {      // each around its own middle: from afar the cloth keeps its colour
      weaves.slice(name === 'weave' ? 0 : 4).slice(0, 4).forEach((w, c) => { const g = WOVEN[w], at = i * size * size * 4 + c, v = []; for (let k = 0; k < size * size; k++) v.push(g((k % size + 0.5) / size, (Math.floor(k / size) + 0.5) / size)); const mean = v.reduce((a, b) => a + b, 0) / v.length; v.forEach((x, k) => { out[at + k * 4] = Math.max(0, Math.min(255, 127.5 + 127.5 * (x - mean))); }); });
      return;
    }
    const [x0, y0, w, h] = frame[/^(sleeve|leg|sock|knee)/.exec(name)?.[1] || 'trunk'], tall = repeat[name] || h; let o = i * size * size * 4;
    for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) { const x = x0 + (c + 0.5) / size * w, y = y0 + (r + 0.5) / size * tall; for (const g of PICTURE[name]) out[o++] = Math.max(0, Math.min(255, 127.5 + 127.5 * g(x, y) / reach)); }
  });
  return out;
}

/** The pictures as a texture with a layer for each. size: 128 is a point every five millimetres across the chest. */
export async function cutPictures(size) {
  const t = new THREE.DataArrayTexture(await beside(draw, size, REACH, NAMES, FRAME, REPEAT, Object.keys(WEAVES)), size, size, NAMES.length);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}
