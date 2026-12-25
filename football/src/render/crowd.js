// Sixty-odd thousand people in three draw calls.
//
// Every seat is one texel in a small table (place, light, clothes). A fan is drawn one of three ways, chosen per
// block of seats by how large it is on screen: a jointed figure up close, a cut-out from a picture atlas in the
// middle distance, and far away one card for four neighbours whose shader still tells the four apart. All three run
// the same behaviour code, so a cheer rolls through the building regardless of how each person is drawn. The atlas
// is photographed from the close-up figure at load, so there is nothing to download and nothing to drift.
import * as THREE from 'three';
import { Rng } from '../core/rng.js';
import { clamp, clamp01, damp, lerp, smoothstep } from '../core/math.js';
import { BAYS, CLUB, LOWER, TERRACE, TIERS, UPPER, WALL_TOP, arc, bayAtArc, inNorth, plan, rowSpan, rowsIn, seatDepth } from './stadium-shape.js';
import { bakeLight } from './stadium-light.js';
import { FRAGMENT_END, LIGHT_GLSL, PLAN_GLSL, stadiumMaterial } from './stadium-shaders.js';
import { BODY_GLSL, FAN_GLSL, MASK, PART, fanGeometry } from './crowd-fan.js';

// near/mid/far: most figures of each kind on screen at once. size: a person this many pixels per metre or larger is
// drawn as a figure, or as his own cut-out.
const LEVELS = {
  low: { near: 0, mid: 5000, far: 14000, figure: 1e9, cutout: 17, detail: 1, cell: [48, 72], variants: 2, points: 1500 },
  medium: { near: 260, mid: 14000, far: 17000, figure: 44, cutout: 9.5, detail: 1, cell: [64, 96], variants: 3, points: 3000 },
  high: { near: 700, mid: 34000, far: 17000, figure: 46, cutout: 7, detail: 0, cell: [80, 120], variants: 4, points: 6000 },
  ultra: { near: 900, mid: 70000, far: 17000, figure: 48, cutout: 0, detail: 0, cell: [96, 144], variants: 4, points: 9000 },
};
const TABLE = 256;                       // the seat table is 256 texels wide
export const STAFF = 253, CREW = 252, STANDING = 255;   // values of the "passion" byte with a special meaning; 0 is an empty seat

// ---- the atlas: every pose the cut-outs need, seen from five sides ------------------------------------------
const VIEWS = 5;
// [window, stand, clap, up, sad, towel, idle, beat, r.z]   window 0 seated, 1 standing, 2 arms up
const FRAMES = [
  [0, 0, 0, 0, 0, 0, 0.5, 0, 0.5], [0, 0, 0, 0, 0, 0, 0.2, 0, 0.5], [0, 0, 0, 0, 0, 0, 0.9, 0, 0.5], [0, 0, 0, 0, 0, 0, 0.64, 0, 0.5],
  [0, 0, 1, 0, 0, 0, 0.5, 0, 0.5], [0, 0, 1, 0, 0, 0, 0.5, 0.5, 0.5], [0, 0, 0, 0, 1, 0, 0.5, 0, 0.9], [0, 0, 0, 0, 1, 0, 0.5, 0, 0.3],
  [1, 1, 0, 0, 0, 0, 0.5, 0, 0.5], [1, 1, 0, 0, 0, 0, 0.2, 0, 0.5], [1, 1, 0, 0, 0, 0, 0.9, 0, 0.5], [1, 1, 1, 0, 0, 0, 0.5, 0, 0.5],
  [1, 1, 1, 0, 0, 0, 0.5, 0.5, 0.5], [1, 1, 0, 0, 1, 0, 0.5, 0, 0.9], [1, 1, 0, 0, 1, 0, 0.5, 0, 0.6],
  [2, 1, 0, 1, 0, 0, 0.5, 0.15, 0.2], [2, 1, 0, 1, 0, 0, 0.5, 0.45, 0.2], [2, 1, 0, 1, 0, 0, 0.5, 0.75, 0.6], [2, 1, 0, 1, 0, 0, 0.5, 0.25, 0.6],
  [2, 1, 0, 1, 0, 0, 0.5, 0, 0.8], [2, 1, 0, 1, 0, 0, 0.5, 0.5, 0.8], [2, 1, 0, 1, 0, 0, 0.5, 0.2, 0.95], [2, 1, 0, 0, 1, 0, 0.5, 0, 0.3],
  [2, 1, 0, 0, 0, 1, 0.5, 0, 0.5], [2, 1, 0, 0, 0, 1, 0.5, 0.2793, 0.5], [2, 1, 0, 0, 0, 1, 0.5, 0.5585, 0.5],
];
const WINDOWS = [[0.30, 1.20], [0.22, 1.80], [0.22, 2.28]];              // bottom and height in metres; width is 2/3 of the height

const TRAITS = /* glsl */`
struct Traits { bool longHair, cap, number, sleeves, beard; float girth, female, tall; };
Traits traitsOf(int variant, vec4 r) {
  Traits a; float k = fract(r.w * 17.3);
  a.female = variant == 1 ? 1. : 0.; a.longHair = variant == 1; a.cap = variant == 2; a.number = variant == 0 || variant == 2; a.sleeves = variant == 3 || (variant == 1 && k < .5);
  a.beard = variant == 0; a.girth = variant == 2 ? 1.20 : variant == 1 ? .96 : 1.04; a.tall = (variant == 1 ? .945 : 1.) * (.955 + .09 * r.y); return a;
}
`;

const PICK_GLSL = /* glsl */`
/** The atlas frame that shows what a fan is doing. win is the frame's window. */
int fanFrame(Fan f, vec4 r, out int win) {
  float b = fract(f.beat); bool open = b < .25 || b > .75;
  if (f.up > .5) { win = 2; if (r.z < .46) return fract(f.beat * 1.7) < .5 ? 15 : 16; if (r.z < .68) return b < .5 ? 18 : 17; if (r.z < .88) return open ? 19 : 20; return 21; }
  if (f.stand > .5) {
    if (f.towel > .5) { win = 2; return 23 + int(fract(f.beat * 1.19366) * 2.999); }
    if (f.sad > .5) { win = r.z < .5 ? 2 : 1; return r.z < .5 ? 22 : r.z < .72 ? 14 : 13; }
    win = 1; if (f.clap > .5) return open ? 11 : 12; return f.idle < .25 ? 9 : f.idle > .86 ? 10 : 8;
  }
  win = 0; if (f.sad > .5) return r.z < .5 ? 7 : 6; if (f.clap > .5) return open ? 4 : 5;
  return f.idle < .25 ? 1 : f.idle > .86 ? 2 : f.idle > .56 && f.idle < .69 ? 3 : 0;
}
const vec2 WIN[3] = vec2[3](${WINDOWS.map((w) => `vec2(${w[0].toFixed(3)}, ${w[1].toFixed(3)})`).join(', ')});
uniform vec4 uAtlasGrid;     // columns, rows, variants, 1 / texture height
vec2 cellOf(int variant, int view, int frame) { int i = (variant * ${VIEWS} + view) * ${FRAMES.length} + frame, c = int(uAtlasGrid.x); return vec2(i % c, i / c); }
`;

const DRESS_GLSL = /* glsl */`
uniform vec3 uMean[2], uAir;            // average clothing of the two sides; rain 0..1, cold 0..1
vec3 ponchoOf(vec3 shirt, float k) { return k < .45 ? vec3(.30, .32, .34) : k < .70 ? mix(shirt, vec3(.25), .3) : k < .88 ? vec3(.05, .09, .19) : vec3(.42, .33, .06); }
`;
const FLAT_GLSL = /* glsl */`
/** A cut-out's clothes. t: weights from the atlas. q: metres across from his middle and up from the floor, as seen by the reader. */
vec3 dressed(vec4 t, vec3 shirt, vec3 trim, vec3 skin, float extra, vec4 r, vec2 q, float stand, int view, float metresPerPixel) {
  float neck = mix(1.03, 1.45, stand), low = step(q.y, neck); bool jersey = mod(extra, 128.) > 63.5;
  if (uAir.x > fract(r.z * 9.1) * 1.8 + .02) { shirt = ponchoOf(shirt, r.y); trim = mix(trim, shirt, low); skin = mix(skin, shirt, low * .85); }
  else if (!jersey) trim = mix(trim, shirt, low);
  else if ((view == 0 || view == 4) && t.r > .3) { float size = view == 0 ? .080 : .115; shirt = mix(shirt, trim, .85 * jerseyNumber((q - vec2(0., mix(.80, 1.225, stand))) / size, fract(r.x * 13.7))); }
  // far away the eye sees a crowd, not confetti: single people melt into the colour of their side
  vec3 mean = uMean[extra > 127.5 ? 1 : 0]; float far = smoothstep(.030, .17, metresPerPixel);
  return t.r * mix(shirt, mean, .62 * far) + t.g * mix(skin * mix(1., .62, far), vec3(.17, .10, .070), .6 * far) + t.b * mix(trim, mean, .70 * far);
}
`;

const SEAT_GLSL = /* glsl */`
uniform sampler2D uSeats, uSeatLight, uShirt, uExtra;
uniform vec4 uCrew;          // how far the chain crew has walked up the field: the man with the box, the men with the chain; clothing brightness
ivec2 texelOf(float seat) { int i = int(seat + .5); return ivec2(i % ${TABLE}, i / ${TABLE}); }
vec3 skinTone(float k) {     // light to dark, linear
  return k < .35 ? mix(vec3(.72, .46, .34), vec3(.56, .32, .21), k / .35) : k < .7 ? mix(vec3(.56, .32, .21), vec3(.26, .125, .07), (k - .35) / .35) : mix(vec3(.26, .125, .07), vec3(.075, .036, .022), (k - .7) / .3);
}
/** Staff ignore the game, some people never sit down. */
void applyRole(inout Fan f, inout vec3 p, float code, vec4 r) {
  if (code > 251.5 && code < 253.5) { f.up = f.clap = f.sad = f.towel = 0.; f.stand = 1.; if (code < 252.5) p.z += p.x < 0. ? uCrew.x : uCrew.y; }
  else if (code > 254.5) f.stand = 1.;
}
/** Light on a fan for a direction n: the four baked numbers bent by direction, plus the sun. */
vec3 fanLight(vec4 k, vec3 n, vec3 facing, float sun) {
  float front = .5 + .5 * dot(n, facing);
  return uSky * k.x * (.62 + .42 * n.y) + uBounce * k.y * (.75 - .35 * n.y + .4 * front) + uSpill * k.z * (.30 + .85 * front) + uHouse * k.w * (.55 + .55 * n.y)
       + uSun * sun * (max(0., dot(n, uSunDir)) * .85 + .15);
}
`;

// ---- seat table ----------------------------------------------------------------------------------------------
const hex = (h) => new THREE.Color(h);
function wardrobe(team, rng) {
  const c = team.colors, away = team.uniforms.away.jersey, home = team.uniforms.home.jersey;
  const pairs = [ // shirt, trim, weight, 1 = a jersey, which may carry a number
    [home.base, home.number, 21, 1], [home.base, c.dark, 19], [c.primary, c.secondary, 13], [c.dark, c.primary, 11], ['#17191d', c.primary, 9], ['#262b33', c.secondary, 7], [away.base, away.number, 3.5, 1], [c.secondary, c.primary, 4], [c.accent, c.dark, 3.2],
    ['#b9b8b2', c.primary, 2.6], ['#7c8087', c.primary, 4], ['#4a4e55', c.secondary, 5], ['#22304a', '#9aa2ad', 4], ['#54483a', c.dark, 2], ['#5c2526', '#a8a196', 0.6], ['#54708c', '#b9bcc0', 1.4],
  ].map(([a, b, w, jersey = 0]) => ({ shirt: hex(a), trim: hex(b), w, jersey }));
  const weights = pairs.map((p) => p.w);
  return () => rng.weighted(pairs, weights);
}

const _mix = new THREE.Color();
/** Lays out every seat, block by block, and decides who sits there. extras = staff placed by the sideline. */
function seatTable({ home, away, extras }) {
  const rng = new Rng(`crowd ${home.id} ${away.id}`), wearHome = wardrobe(home, rng), wearAway = wardrobe(away, rng);
  const seats = [], blocks = [], o = {}, tmp = new THREE.Color();
  const groupsOf = (t) => (t === LOWER ? [0, 5, 10, 19, 29, 38] : t === CLUB ? [0, 10] : [0, 9, 18, 25, 32]);
  let block = null;
  const open = () => { block = { from: seats.length, cx: 0, cy: 0, cz: 0, groups: [] }; };
  const close = () => {
    const n = seats.length - block.from; if (!n) return;
    for (let i = block.from; i < seats.length; i++) { block.cx += seats[i].x / n; block.cy += seats[i].y / n; block.cz += seats[i].z / n; }
    block.r = 0; for (let i = block.from; i < seats.length; i++) block.r = Math.max(block.r, Math.hypot(seats[i].x - block.cx, seats[i].y + 1 - block.cy, seats[i].z - block.cz));
    block.r += 1.6; block.to = seats.length; blocks.push(block);
  };
  const dress = (s, visitor, passion) => {
    const w = visitor ? wearAway() : wearHome(), fade = rng.range(0, 0.22), gain = rng.range(0.55, 0.92);
    tmp.copy(w.shirt); if (!w.team && rng.chance(0.35)) tmp.lerp(_mix.set(visitor ? away.colors.primary : home.colors.primary), 0.5); const g = (tmp.r + tmp.g + tmp.b) / 3; s.shirt = [lerp(tmp.r, g, fade) * gain, lerp(tmp.g, g, fade) * gain, lerp(tmp.b, g, fade) * gain];
    const lum = (s.shirt[0] + s.shirt[1] + s.shirt[2]) / 3, lift = 1 + 1.5 * Math.max(0, 0.16 - lum) / 0.16;      // worn cotton in stadium light: no black holes and no paper white,
    s.shirt = s.shirt.map((v) => { const x = v * lift + 0.030; return x / (1 + 1.5 * x); });                             // or the stands turn into salt and pepper
    s.trim = [w.trim.r, w.trim.g, w.trim.b].map((v) => v / (1 + 0.8 * v)); s.jersey = w.jersey; s.visitor = visitor; s.passion = passion;
    const u = rng.next(); s.skin = u < 0.56 ? rng.range(0, 0.34) : u < 0.76 ? rng.range(0.34, 0.62) : rng.range(0.62, 1);
  };
  for (const t of TIERS) {
    const cut = groupsOf(t);
    for (let bay = 0; bay < BAYS; bay++) for (let g = 0; g < cut.length - 1; g++) {
      open();
      for (let r = cut[g]; r < Math.min(cut[g + 1], rowsIn(t, bay)); r++) {
        const s = rowSpan(t, r, bay); if (!s) continue;
        const d = seatDepth(t, r), light = bakeLight(t.d[r] + 0.4, t.y[r] + 1, -0.55, 0.83, inNorth(bay)), visitors = awayBay(t, bay);
        let empties = rng.chance(0.012) ? rng.int(2, 6) : 0;
        for (let j = 0, run = null; j < s.n; j++) {
          plan(bayAtArc(s.a0 + (j + 0.5) * s.pitch, s.d, bay), d, o);
          const seat = { x: o.x + rng.range(-0.05, 0.05), y: t.y[r], z: o.z + rng.range(-0.05, 0.05), yaw: Math.atan2(-o.nx, -o.nz) + rng.range(-0.12, 0.12), light, passion: 0, shirt: [0, 0, 0], trim: [0, 0, 0], skin: 0, visitor: false };
          if (empties > 0) empties--; else if (!rng.chance(t === CLUB ? 0.10 : t === UPPER ? 0.05 : 0.025)) {
            const loud = t === LOWER && Math.abs(bay - 36) < 4 ? 0.95 : t === CLUB ? 0.32 : t === LOWER ? 0.62 : 0.55;
            dress(seat, rng.chance(visitors ? 0.86 : 0.035), clamp(loud + rng.range(-0.28, 0.28), 0.02, 0.98));
          }
          if (j % 4 === 0) { run = { seat: seats.length, n: 0 }; block.groups.push(run); }
          run.n++; seats.push(seat);
        }
      }
      close();
    }
  }
  // people standing at the rail of the terrace
  for (let bay = 9; bay <= 15; bay++) {
    open();
    for (let row = 0; row < 4; row++) {
      const d = TERRACE.d0 + 0.9 + row * 1.15, a0 = arc(bay - 0.5, d), n = Math.floor((arc(bay + 0.5, d) - a0) / 0.8), light = bakeLight(d, TERRACE.y + 1, -0.4, 0.9, true);
      let run = null, k = 0;
      for (let j = 0; j < n; j++) {
        if (rng.chance(0.1 + row * 0.17)) continue;
        plan(bayAtArc(a0 + (j + rng.range(0.2, 0.8)) * 0.8, d, bay), d + rng.range(-0.3, 0.3), o);
        const seat = { x: o.x, y: TERRACE.y, z: o.z, yaw: Math.atan2(-o.nx, -o.nz) + rng.range(-0.5, 0.5), light }; dress(seat, rng.chance(0.08), 1);
        if (k++ % 4 === 0) { run = { seat: seats.length, n: 0 }; block.groups.push(run); } run.n++; seats.push(seat);
      }
    }
    close();
  }
  // staff around the field: stewards, photographers, camera crews, the chain gang
  const near = new Map();
  for (const e of extras) { const k = `${Math.round(e.x / 25)},${Math.round(e.z / 25)},${e.role === CREW}`; (near.get(k) || near.set(k, []).get(k)).push(e); }
  for (const list of near.values()) {
    open();
    for (const e of list) {
      const c = hex(e.shirt), t = hex(e.trim || e.shirt); block.groups.push({ seat: seats.length, n: 1 });
      seats.push({ x: e.x, y: e.y || 0, z: e.z, yaw: e.yaw, light: [0.92, 0.1, 1, 0], shirt: [c.r, c.g, c.b], trim: [t.r, t.g, t.b], skin: rng.next(), visitor: false, passion: 1, code: e.role || STAFF });
    }
    close(); blocks[blocks.length - 1].walks = list[0].role === CREW;
  }
  return { seats, blocks };
}
/** The visitors get one lower corner and a wedge of the upper deck above it. */
function awayBay(t, bay) { return t === LOWER ? bay >= 17 && bay <= 19 : t === UPPER ? bay >= 17 && bay <= 18 : false; }

function pack({ seats, blocks }) {
  const h = Math.ceil(seats.length / TABLE), n = TABLE * h;
  const place = new Float32Array(n * 4), light = new Uint8Array(n * 4), shirt = new Uint8Array(n * 4), extra = new Uint8Array(n * 4);
  const enc = (v) => Math.round(Math.sqrt(clamp01(v)) * 255);
  seats.forEach((s, i) => {
    const k = i * 4; place.set([s.x, s.y, s.z, s.yaw], k);
    for (let c = 0; c < 4; c++) light[k + c] = Math.round(clamp01(s.light[c]) * 255);
    for (let c = 0; c < 3; c++) { shirt[k + c] = enc(s.shirt[c]); extra[k + c] = enc(s.trim[c]); }
    shirt[k + 3] = s.passion ? s.code || (s.passion >= 1 ? STANDING : 1 + Math.round(s.passion * 249)) : 0;
    extra[k + 3] = (s.visitor ? 128 : 0) + (s.jersey ? 64 : 0) + Math.round(s.skin * 63);
  });
  const tex = (data, type) => { const t = new THREE.DataTexture(data, TABLE, h, THREE.RGBAFormat, type); t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; return t; };
  const singles = [], fours = [];
  for (const b of blocks) {
    b.s0 = singles.length; for (let i = b.from; i < b.to; i++) if (seats[i].passion) singles.push(i); b.s1 = singles.length;
    b.g0 = fours.length; for (const g of b.groups) fours.push(g.seat * 8 + g.n); b.g1 = fours.length; delete b.groups;
  }
  const mean = [0, 1].map((v) => { const m = [0, 0, 0]; let n = 0; for (const s of seats) if (s.passion && !s.code && !!s.visitor === !!v) { n++; for (let c = 0; c < 3; c++) m[c] += s.shirt[c]; } return m.map((x) => x / Math.max(1, n)); });
  return { blocks, mean, singles: new Float32Array(singles), fours: new Float32Array(fours), count: singles.length,
    uniforms: { uSeats: { value: tex(place, THREE.FloatType) }, uSeatLight: { value: tex(light, THREE.UnsignedByteType) }, uShirt: { value: tex(shirt, THREE.UnsignedByteType) }, uExtra: { value: tex(extra, THREE.UnsignedByteType) } } };
}

// ---- atlas photography ---------------------------------------------------------------------------------------
const MASK_GLSL = /* glsl */`
/** How much of a point on the head (q in head space) is cap, hair and beard. */
vec3 headCover(vec3 q, Traits a) {
  float line = .066 - 5.5 * q.x * q.x, side = min(.006 - q.z, q.y + .040 + max(0., .5 * (q.z + .05)));   // hairline over the brow, then behind the ears
  float hair = smoothstep(-.004, .004, max(q.y - line, side)), cap = a.cap ? smoothstep(-.003, .003, q.y - .040 + min(0., q.z) * .12) : 0.;
  float jaw = a.beard ? smoothstep(-.006, .006, min(-.036 - q.y - 3.2 * q.x * q.x + .8 * max(0., abs(q.x) - .035), q.z + .015)) : 0.;
  return vec3(cap, hair * (1. - cap), jaw * (1. - hair) * .62);
}
/** Weights of shirt, skin and trim colour, plus a fourth for hair, legs and shoes, which have colours of their own. */
vec4 maskWeights(int part, int mask, Traits a, vec3 q, float number) {
  if (mask == ${MASK.shirt}) {
    bool band = a.number && (part == ${PART.armL} || part == ${PART.armR}) && abs(q.y - .47) < .055;
    return number > .5 || band ? vec4(0, 0, 1, 0) : vec4(1, 0, 0, 0);
  }
  if (mask == ${MASK.skin}) return vec4(0, 1, 0, 0);
  if (mask == ${MASK.head}) { vec3 c = headCover(q, a); return vec4(0, 1. - c.x - c.y - c.z, c.x, c.y + c.z); }
  if (mask == ${MASK.accent} || mask == ${MASK.towel}) return vec4(0, 0, 1, 0);
  if (mask == ${MASK.sleeve}) return a.sleeves ? vec4(.94, 0, 0, 0) : vec4(0, 1, 0, 0);
  return vec4(0, 0, 0, 1);
}
/** Blocky jersey number, seven-segment style. p: right and up from its middle, as seen by the one who reads it, 1 = half its height. */
float jerseyNumber(vec2 p, float seed) {
  if (abs(p.y) > 1. || abs(p.x) > 1.25) return 0.;
  float d = p.x < 0. ? floor(seed * 9.99) : floor(fract(seed * 37.7) * 9.99); p.x += p.x < 0. ? .64 : -.64; if (abs(p.x) > .52) return 0.;
  int bits = int[10](119, 36, 93, 109, 46, 107, 123, 37, 127, 111)[int(d)]; float w = .40;
  bool left = p.x < 0.;
  bool on = (p.y > 1. - w && (bits & 1) != 0) || (p.y < -1. + w && (bits & 64) != 0) || (abs(p.y) < w * .5 && (bits & 8) != 0);
  if (abs(p.x) > .52 - w * .85) on = on || (p.y > 0. ? (bits & (left ? 2 : 4)) != 0 : (bits & (left ? 16 : 32)) != 0);
  return on ? 1. : 0.;
}
`;

function photographAtlas(renderer, level, geometry) {
  const [cw, ch] = level.cell, count = level.variants * VIEWS * FRAMES.length, width = cw * Math.max(1, Math.floor((cw >= 96 ? 4032 : cw >= 80 ? 2560 : 2048) / cw));
  const cols = width / cw, rows = Math.ceil(count / cols), height = rows * ch;
  const target = new THREE.WebGLRenderTarget(width, height, { samples: 4, depthBuffer: true, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
  const g = new THREE.InstancedBufferGeometry(); g.setIndex(geometry.index); for (const k of ['position', 'normal', 'aInfo']) g.setAttribute(k, geometry.attributes[k]);
  const cell = [], f1 = [], f2 = [], who = [];
  for (let v = 0; v < level.variants; v++) for (let w = 0; w < VIEWS; w++) FRAMES.forEach((F, i) => {
    const n = (v * VIEWS + w) * FRAMES.length + i; cell.push(n % cols, Math.floor(n / cols), WINDOWS[F[0]][0], WINDOWS[F[0]][1]);
    f1.push(F[1], F[2], F[3], F[4]); f2.push(F[5], F[6], F[7], F[8]); who.push(v, (w * Math.PI) / 4);
  });
  const put = (name, a, k) => g.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(a), k));
  put('aCell', cell, 4); put('aPose', f1, 4); put('aPose2', f2, 4); put('aWho', who, 2); g.instanceCount = count;
  const material = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, toneMapped: false, blending: THREE.NoBlending,
    uniforms: { uGrid: { value: new THREE.Vector2(cols, rows) }, uMood: { value: new Float32Array(256) }, uFocus: { value: new THREE.Vector3(0, 0, 1) }, uWave: { value: new THREE.Vector4() }, uHabit: { value: new THREE.Vector4() } },
    vertexShader: `${FAN_GLSL}${BODY_GLSL}${TRAITS}
      attribute vec4 aCell, aPose, aPose2; attribute vec2 aWho; uniform vec2 uGrid;
      varying vec2 vIn; varying vec3 vQ, vN; varying float vAo; flat varying int vMask, vPart, vVariant;
      void main() {
        int v = int(aWho.x + .5); vec4 r = vec4(.5, .5, aPose2.w, .45); Traits a = traitsOf(v, r);
        Fan f; f.stand = aPose.x; f.clap = aPose.y; f.up = aPose.z; f.sad = aPose.w; f.towel = aPose2.x; f.idle = aPose2.y; f.beat = aPose2.z; f.sway = 0.;
        vec3 P, N; fanVertex(f, r, 0., vec2(0., -.05), a.longHair, a.cap, a.girth, a.female, P, N);
        vec3 c = vec3(sin(aWho.y), 0., cos(aWho.y)), right = vec3(c.z, 0., -c.x);
        vec2 q = vec2(dot(P, right) / (aCell.w * ${(2 / 3).toFixed(5)}) + .5, (P.y - aCell.z) / aCell.w);
        vIn = q; vQ = position; vN = vec3(dot(N, right), N.y, dot(N, c)); vAo = aInfo.z / 255.; vMask = int(aInfo.y + .5); vPart = int(aInfo.x + .5); vVariant = v;
        gl_Position = vec4((aCell.xy + q) / uGrid * 2. - 1., -dot(P, c) * .5, 1.);
      }`,
    fragmentShader: `struct Dummy { float x; }; ${TRAITS}${MASK_GLSL}
      varying vec2 vIn; varying vec3 vQ, vN; varying float vAo; flat varying int vMask, vPart, vVariant;
      void main() {
        if (vIn.x < .01 || vIn.x > .99 || vIn.y < .004 || vIn.y > .99) discard;
        Traits a = traitsOf(vVariant, vec4(.5));
        vec4 w = maskWeights(vPart, vMask, a, vQ, 0.); vec3 m = w.rgb + w.a * (vPart == ${PART.head} || vPart == ${PART.hair} ? vec3(0, .10, .015) : vec3(.02, .07, .055));
        vec3 n = normalize(vN); float s = vAo * (.52 + .40 * n.y + .24 * n.z) * mix(.42, 1., smoothstep(-.02, .46, vIn.y));      // lit from above, dark between the knees and the row in front
        if (vPart == ${PART.head} && vQ.z > .03) { float x = abs(vQ.x); s *= 1. - .50 * smoothstep(.030, .012, length(vec2(x - .031, (vQ.y - .012) * 1.3))) * w.g - .34 * smoothstep(.010, .003, abs(vQ.y + .068)) * smoothstep(.032, .020, x) * w.g; }
        gl_FragColor = vec4(m * clamp(s, .06, 1.), 1.);
      }`,
  });
  const scene = new THREE.Scene(), mesh = new THREE.Mesh(g, material), cam = new THREE.Camera(); mesh.frustumCulled = false; scene.add(mesh);
  const keep = { target: renderer.getRenderTarget(), color: renderer.getClearColor(new THREE.Color()), alpha: renderer.getClearAlpha(), auto: renderer.autoClear };
  renderer.setRenderTarget(target); renderer.setClearColor(0, 0); renderer.autoClear = true; renderer.clear(); renderer.render(scene, cam);
  renderer.setRenderTarget(keep.target); renderer.setClearColor(keep.color, keep.alpha); renderer.autoClear = keep.auto;
  material.dispose(); g.dispose();
  target.texture.anisotropy = 1;
  return { target, grid: new THREE.Vector4(cols, rows, level.variants, 1 / height) };
}

// ---- materials -----------------------------------------------------------------------------------------------
const COMMON_VERTEX = `${LIGHT_GLSL}${PLAN_GLSL}${FAN_GLSL}${SEAT_GLSL}${TRAITS}
  attribute float aSeat;
  /** Turn toward the ball, as far as a seat allows. */
  float gazeTurn(vec3 p, float yaw) { float g = atan(uHabit.z - p.x, uHabit.w - p.z) - yaw; g = mod(g + PI, PI2) - PI; return clamp(g, -.85, .85); }
`;

function figureMaterial(shared, u) {
  return stadiumMaterial(shared, {
    uniforms: u, side: THREE.DoubleSide,
    vertex: /* glsl */`${COMMON_VERTEX}${BODY_GLSL}
      varying vec3 vN, vQ, vShirt, vTrim, vSkin, vFacing; varying vec4 vL; varying float vAo, vSun; flat varying float vJersey; flat varying int vMask, vPart, vVariant; flat varying vec4 vR;
      uniform float uVariants;
      void main() {
        ivec2 k = texelOf(aSeat); vec4 at = texelFetch(uSeats, k, 0), A = texelFetch(uShirt, k, 0), B = texelFetch(uExtra, k, 0); vL = texelFetch(uSeatLight, k, 0);
        vec4 r = seatRandom(aSeat); float code = floor(A.a * 255. + .5), passion = clamp(code / 250., 0., 1.), extra = floor(B.a * 255. + .5), away = step(127.5, extra);
        Fan f = fanDoing(r, passion, moodAt(at.xyz, away, r.w), waveAt(at.xyz), uTime); vec3 p = at.xyz; applyRole(f, p, code, r);
        int v = int(r.w * uVariants * .9999); Traits a = traitsOf(v, r);
        float turn = gazeTurn(p, at.w), yaw = at.w + turn * mix(.25, .55, f.stand); vec2 g = vec2(turn * .7, atan(1.2 - p.y - 1.3, distance(p.xz, uHabit.zw)));
        if (code > 251.5 && code < 253.5) { yaw = at.w; g = vec2(sin(uTime * .2 + r.x * 20.) * .4, 0.); }
        vec3 P, N; fanVertex(f, r, uTime, g, a.longHair, a.cap, a.girth, a.female, P, N);
        P.y += hop(r, uTime) * f.up * uWave.w * .24; P *= a.tall;
        float c = cos(yaw), s = sin(yaw); vec3 W = p + vec3(P.x * c + P.z * s, P.y, -P.x * s + P.z * c); vN = vec3(N.x * c + N.z * s, N.y, -N.x * s + N.z * c);
        vShirt = A.rgb * A.rgb; vTrim = B.rgb * B.rgb; vSkin = skinTone(mod(extra, 64.) / 63.); vFacing = vec3(sin(at.w), 0., cos(at.w));
        vSun = uSun.x > 0. ? sunReach(p + vec3(0., 1., 0.), uSunDir) : 0.; vJersey = step(63.5, mod(extra, 128.));
        vQ = position; vAo = aInfo.z / 255.; vMask = int(aInfo.y + .5); vPart = int(aInfo.x + .5); vVariant = v; vR = r;
        vec4 mvPosition = viewMatrix * vec4(W, 1.); gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragment: /* glsl */`${LIGHT_GLSL}
      ${TRAITS}${MASK_GLSL}${DRESS_GLSL}
      vec3 fanLight(vec4 k, vec3 n, vec3 facing, float sun) {
        float front = .5 + .5 * dot(n, facing);
        return uSky * k.x * (.62 + .42 * n.y) + uBounce * k.y * (.75 - .35 * n.y + .4 * front) + uSpill * k.z * (.30 + .85 * front) + uHouse * k.w * (.55 + .55 * n.y) + uSun * sun * (max(0., dot(n, uSunDir)) * .92 + .08);
      }
      varying vec3 vN, vQ, vShirt, vTrim, vSkin, vFacing; varying vec4 vL; varying float vAo, vSun; flat varying float vJersey; flat varying int vMask, vPart, vVariant; flat varying vec4 vR;
      void main() {
        Traits a = traitsOf(vVariant, vR); vec3 n = normalize(vN) * (gl_FrontFacing ? 1. : -1.);
        vec4 m = maskWeights(vPart, vMask, a, vQ, vJersey > .5 && vPart == ${PART.torso} ? jerseyNumber(vec2(vQ.x * sign(vQ.z), vQ.y - (vQ.z > 0. ? .285 : .27)) / (vQ.z > 0. ? .096 : .135), fract(vR.x * 13.7)) : 0.);
        float k = fract(vR.x * 5.3 + vR.y); bool head = vPart == ${PART.head} || vPart == ${PART.hair};
        vec3 own = head ? (k < .45 ? vec3(.018, .013, .010) : k < .75 ? vec3(.060, .034, .020) : k < .87 ? vec3(.22, .13, .055) : k < .95 ? vec3(.20, .19, .18) : vec3(.16, .050, .020))
          : vMask == ${MASK.shoe} ? vec3(.10) + .4 * step(.6, k) : k < .5 ? vec3(.035, .060, .115) : k < .74 ? vec3(.016, .017, .020) : k < .9 ? vec3(.17, .13, .085) : vec3(.09, .095, .10);
        if (vJersey < .5 && vPart != ${PART.head} && vPart != ${PART.brim} && vPart != ${PART.towel}) { m.r += m.b; m.b = 0.; }
        vec3 col = m.r * vShirt + m.g * vSkin + m.b * vTrim + m.a * own; float ao = vAo;
        if (uAir.x > fract(vR.z * 9.1) * 1.8 + .02 && !head) col = mix(ponchoOf(vShirt, vR.y), col, m.a + m.b);
        if (vPart == ${PART.head} && vQ.z > .04) {   // eyes, brows and mouth: a few soft marks are enough at this size
          float x = abs(vQ.x), eye = smoothstep(.013, .006, length(vec2(x - .031, (vQ.y - .010) * 1.7))), brow = smoothstep(.007, .002, abs(vQ.y - .031 + .12 * abs(x - .030))) * smoothstep(.020, .012, abs(x - .031));
          float lips = smoothstep(.006, .001, abs(vQ.y + .070)) * smoothstep(.026, .018, x), socket = smoothstep(.030, .010, length(vec2(x - .030, vQ.y - .012)));
          col = mix(col * (1. - .28 * socket), vSkin * vec3(.10, .07, .06), max(eye * .85, brow * .55) * m.g); col = mix(col, vSkin * vec3(.60, .32, .30), lips * .75);
        }
        gl_FragColor = vec4(col * ao * fanLight(vL, n, vFacing, vSun) * RECIPROCAL_PI, 1.);
        ${FRAGMENT_END}
      }`,
  });
}

function cutoutMaterial(shared, u) {
  return stadiumMaterial(shared, {
    uniforms: u, side: THREE.DoubleSide,
    vertex: /* glsl */`${COMMON_VERTEX}${PICK_GLSL}
      varying vec2 vUv, vAt; varying vec3 vLit; flat varying vec3 vShirt, vTrim, vSkin; flat varying vec4 vR; flat varying vec3 vWho;
      void main() {
        ivec2 k = texelOf(aSeat); vec4 at = texelFetch(uSeats, k, 0), A = texelFetch(uShirt, k, 0), B = texelFetch(uExtra, k, 0), L = texelFetch(uSeatLight, k, 0);
        vec4 r = seatRandom(aSeat); float code = floor(A.a * 255. + .5), passion = clamp(code / 250., 0., 1.), extra = floor(B.a * 255. + .5), away = step(127.5, extra);
        Fan f = fanDoing(r, passion, moodAt(at.xyz, away, r.w), waveAt(at.xyz), uTime); vec3 p = at.xyz; applyRole(f, p, code, r);
        int v = int(r.w * uAtlasGrid.z * .9999), win; Traits a = traitsOf(v, r); int frame = fanFrame(f, r, win);
        vec3 eye = cameraPosition - p - vec3(0., 1., 0.); float flat2 = length(eye.xz); vec3 to = vec3(eye.xz / max(.01, flat2), 0.).xzy, right = vec3(to.z, 0., -to.x);
        float yaw = at.w + (code > 251.5 && code < 253.5 ? 0. : gazeTurn(p, at.w) * .8), rel = mod(atan(to.x, to.z) - yaw + PI, PI2) - PI;
        int view = int(clamp(abs(rel) * 1.27324 + .5 + (r.y - .5) * .4, 0., 4.));
        float high = clamp(eye.y / length(eye), -1., 1.), lie = high > 0. ? high * high * .8 : 0.;            // lean the card back for cameras overhead
        vec3 up = normalize(vec3(0., 1., 0.) - to * lie);
        vec2 q = position.xy, size = vec2(WIN[win].y * ${(2 / 3).toFixed(5)} * (.94 + .20 * r.x), WIN[win].y) * a.tall;
        float lift = f.stand < .5 ? f.stand * .5 : (f.stand - 1.) * .45;
        lift += hop(r, uTime) * f.up * uWave.w * .24;
        vec3 W = p + right * ((q.x - .5) * size.x + f.sway * .035 * q.y) + up * (WIN[win].x * a.tall + q.y * size.y + lift) + to * .06;
        vAt = vec2((q.x - .5) * size.x, WIN[win].x * a.tall + q.y * size.y + lift) / a.tall; vR = r; vWho = vec3(extra, f.stand, float(view));
        vec2 cell = cellOf(v, view, frame); vUv = (cell + vec2(rel < 0. ? 1. - q.x : q.x, q.y)) / uAtlasGrid.xy;
        vShirt = A.rgb * A.rgb; vTrim = B.rgb * B.rgb; vSkin = skinTone(mod(extra, 64.) / 63.);
        // a rounded body: normals fan out from the middle of the card
        vec3 n = normalize(to * .62 + right * (q.x - .5) * 1.7 + vec3(0., .15 + q.y * .55, 0.));
        vLit = fanLight(L, n, vec3(sin(at.w), 0., cos(at.w)), uSun.x > 0. ? sunReach(p + vec3(0., 1., 0.), uSunDir) : 0.);
        vec4 mvPosition = viewMatrix * vec4(W, 1.); gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragment: /* glsl */`${TRAITS}${MASK_GLSL}${DRESS_GLSL}${FLAT_GLSL}
      uniform sampler2D uAtlas; varying vec2 vUv, vAt; varying vec3 vLit; flat varying vec3 vShirt, vTrim, vSkin; flat varying vec4 vR; flat varying vec3 vWho;
      void main() {
        vec4 t = texture(uAtlas, vUv); if (t.a < .42) discard;
        t.rgb /= t.a;
        gl_FragColor = vec4(dressed(t, vShirt, vTrim, vSkin, vWho.x, vR, vAt, vWho.y, int(vWho.z + .5), fwidth(vAt.y)) * vLit * 1.55 * RECIPROCAL_PI, 1.);
        ${FRAGMENT_END}
      }`,
  });
}

function fourMaterial(shared, u) {
  return stadiumMaterial(shared, {
    uniforms: u, side: THREE.DoubleSide,
    vertex: /* glsl */`${COMMON_VERTEX}
      varying vec2 vQ; varying vec3 vLit; flat varying vec4 vMood, vMood2; flat varying vec4 vCard; flat varying float vWave;
      void main() {
        float n = mod(aSeat, 8.), s0 = floor(aSeat / 8.); ivec2 k = texelOf(s0), k2 = texelOf(s0 + n - 1.);
        vec4 a = texelFetch(uSeats, k, 0), b = texelFetch(uSeats, k2, 0), L = texelFetch(uSeatLight, k, 0); vec4 r = seatRandom(s0);
        float w = max(1., n), code = floor(texelFetch(uShirt, k, 0).a * 255. + .5); vec3 mid = (a.xyz + b.xyz) * .5, along = n > 1.5 ? (b.xyz - a.xyz) / (n - 1.) : vec3(cos(a.w), 0., -sin(a.w)) * .5;
        if (code > 251.5 && code < 252.5) mid.z += mid.x < 0. ? uCrew.x : uCrew.y;
        vMood = moodAt(mid, 0., r.w); vMood2 = moodAt(mid, 1., r.w); vWave = waveAt(mid);
        float tall = max(max(vMood.x, vMood2.x), vWave) > .02 || code > 251.5 ? 2.5 : 1.55;
        vec3 eye = cameraPosition - mid - vec3(0., 1., 0.), to = normalize(vec3(eye.x, 0., eye.z)); float pitch = length(along); vec3 dir = along / pitch;
        // turn the card toward the camera as far as the row in front and behind allow
        vec3 right = vec3(to.z, 0., -to.x); float flip = sign(dot(dir, right)); if (flip == 0.) flip = 1.; dir = normalize(mix(dir * flip, right, .30));
        float high = clamp(eye.y / length(eye), -1., 1.), lie = high > 0. ? high * high * .8 : 0.; vec3 up = normalize(vec3(0., 1., 0.) - to * lie);
        vec2 q = position.xy; float wide = w * pitch;
        vec3 W = mid + dir * (q.x - .5) * wide + up * q.y * tall + to * .06;
        float yaw = a.w + gazeTurn(mid, a.w) * .8, rel = mod(atan(to.x, to.z) - yaw + PI, PI2) - PI;
        vQ = vec2((flip > 0. ? q.x : 1. - q.x) * w, q.y * tall); vCard = vec4(s0, w, pitch, rel);
        vec3 nn = normalize(to * .7 + vec3(0., .2 + q.y * .5, 0.));
        vLit = fanLight(L, nn, vec3(sin(a.w), 0., cos(a.w)), uSun.x > 0. ? sunReach(mid + vec3(0., 1., 0.), uSunDir) : 0.);
        vec4 mvPosition = viewMatrix * vec4(W, 1.); gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragment: /* glsl */`${LIGHT_GLSL}${FAN_GLSL}${SEAT_GLSL}${TRAITS}${PICK_GLSL}${MASK_GLSL}${DRESS_GLSL}${FLAT_GLSL}
      uniform sampler2D uAtlas;
      varying vec2 vQ; varying vec3 vLit; flat varying vec4 vMood, vMood2; flat varying vec4 vCard; flat varying float vWave;
      void main() {
        float c = clamp(floor(vQ.x), 0., vCard.y - 1.), seat = vCard.x + c; vec2 dx = dFdx(vQ), dy = dFdy(vQ); ivec2 k = texelOf(seat);
        vec4 A = texelFetch(uShirt, k, 0); if (A.a < .001) discard;
        vec4 B = texelFetch(uExtra, k, 0), r = seatRandom(seat); float code = floor(A.a * 255. + .5), passion = clamp(code / 250., 0., 1.), extra = floor(B.a * 255. + .5), away = step(127.5, extra);
        Fan f = fanDoing(r, passion, mix(vMood, vMood2, away), vWave, uTime); vec3 p = vec3(0); applyRole(f, p, code, r);
        int v = int(r.w * uAtlasGrid.z * .9999), win; Traits a = traitsOf(v, r); int frame = fanFrame(f, r, win);
        int view = int(clamp(abs(vCard.w) * 1.27324 + .5 + (r.y - .5) * .4, 0., 4.));
        vec2 scale = 1. / (vec2(WIN[win].y * ${(2 / 3).toFixed(5)}, WIN[win].y) * a.tall);
        float lift = f.stand < .5 ? f.stand * .5 : (f.stand - 1.) * .45; lift += hop(r, uTime) * f.up * uWave.w * .24;
        vec2 q = vec2((vQ.x - c - .5) * vCard.z * scale.x + .5, (vQ.y - lift - WIN[win].x * a.tall) * scale.y);
        if (q.x < .02 || q.x > .98 || q.y < .01 || q.y > .98) discard;
        vec2 g = vec2(vCard.z * scale.x, scale.y) / uAtlasGrid.xy, at = vec2((vQ.x - c - .5) * vCard.z, vQ.y - lift) / a.tall; if (vCard.w < 0.) q.x = 1. - q.x;
        vec4 t = textureGrad(uAtlas, (cellOf(v, view, frame) + q) / uAtlasGrid.xy, dx * g, dy * g); if (t.a < .36) discard;
        t.rgb /= t.a;
        gl_FragColor = vec4(dressed(t, A.rgb * A.rgb, B.rgb * B.rgb, skinTone(mod(extra, 64.) / 63.), extra, r, at, f.stand, view, length(vec2(dx.y, dy.y))) * vLit * 1.55 * RECIPROCAL_PI, 1.);
        ${FRAGMENT_END}
      }`,
  });
}

// ---- the crowd -----------------------------------------------------------------------------------------------
export function createCrowd({ renderer, shared, home, away, quality, extras = [] }) {
  const level = LEVELS[quality] || LEVELS.high, group = new THREE.Group(); group.name = 'crowd';
  const table = pack(seatTable({ home, away, extras })), figure = fanGeometry(level.detail);
  const atlas = photographAtlas(renderer, level, figure);
  const mood = new Float32Array(256), U = {
    ...table.uniforms, uAtlas: { value: atlas.target.texture }, uAtlasGrid: { value: atlas.grid }, uVariants: { value: level.variants },
    uMood: { value: mood }, uFocus: { value: new THREE.Vector3(0, 0, 130) }, uWave: { value: new THREE.Vector4(0, 0, 0.05, 1) }, uHabit: { value: new THREE.Vector4(0, 2.1, 0, 0) }, uCrew: { value: new THREE.Vector4(0, 0, 1, 0) }, uMean: { value: table.mean.map((c) => new THREE.Vector3(...c)) }, uAir: { value: new THREE.Vector3() },
  };
  const card = new THREE.BufferGeometry(); card.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0], 3)); card.setIndex([0, 1, 2, 0, 2, 3]);
  const layer = (base, material, max) => {
    const g = new THREE.InstancedBufferGeometry(); g.setIndex(base.index); for (const k in base.attributes) g.setAttribute(k, base.attributes[k]);
    const a = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, max)), 1); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aSeat', a); g.instanceCount = 0;
    const m = new THREE.Mesh(g, material); m.frustumCulled = false; group.add(m); return { mesh: m, attr: a, max, n: 0 };
  };
  const near = layer(figure, figureMaterial(shared, U), level.near), mid = layer(card, cutoutMaterial(shared, U), Math.min(level.mid, table.count)), far = layer(card, fourMaterial(shared, U), Math.min(level.far, table.fours.length));
  near.mesh.name = 'fans near'; mid.mesh.name = 'fans'; far.mesh.name = 'fans far';

  // ---- which block is drawn how ----
  const frustum = new THREE.Frustum(), vp = new THREE.Matrix4(), last = new Float64Array(8).fill(1e9), size = new THREE.Vector2(), order = [], sphere = new THREE.Sphere();
  const { blocks, singles, fours } = table;
  function choose(camera, force) {
    const e = camera.matrixWorld.elements, now = [e[12], e[13], e[14], e[8], e[9], e[10], camera.projectionMatrix.elements[5], camera.projectionMatrix.elements[0]];
    const moved = Math.hypot(now[0] - last[0], now[1] - last[1], now[2] - last[2]), turned = Math.hypot(now[3] - last[3], now[4] - last[4], now[5] - last[5]);
    if (!force && moved < 1.2 && turned < 0.035 && Math.abs(now[6] / last[6] - 1) < 0.03 && Math.abs(now[7] / last[7] - 1) < 0.03) return;
    now.forEach((v, i) => { last[i] = v; });
    frustum.setFromProjectionMatrix(vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const px = renderer.getDrawingBufferSize(size).y * now[6] / 2; order.length = 0;
    for (const b of blocks) {
      const gone = b.walks ? (b.cx < 0 ? U.uCrew.value.x : U.uCrew.value.y) : 0, dist = Math.hypot(b.cx - now[0], b.cy - now[1], b.cz + gone - now[2]);
      sphere.center.set(b.cx, b.cy, b.cz); sphere.radius = b.r + 2 + dist * 0.045 + (b.walks ? 60 : 0);     // slack, so a slow pan does not rebuild every frame
      if (!frustum.intersectsSphere(sphere)) continue;
      b.px = px / Math.max(1, dist - b.r * 0.6); order.push(b);
    }
    order.sort((a, b) => b.px - a.px);
    near.n = mid.n = far.n = 0;
    for (const b of order) {
      const n = b.s1 - b.s0;
      if (b.px >= level.figure && near.n + n <= near.max) { near.attr.array.set(singles.subarray(b.s0, b.s1), near.n); near.n += n; }
      else if (b.px >= level.cutout && mid.n + n <= mid.max) { mid.attr.array.set(singles.subarray(b.s0, b.s1), mid.n); mid.n += n; }
      else if (far.n + b.g1 - b.g0 <= far.max) { far.attr.array.set(fours.subarray(b.g0, b.g1), far.n); far.n += b.g1 - b.g0; }
    }
    for (const l of [near, mid, far]) { l.mesh.geometry.instanceCount = l.n; l.mesh.visible = l.n > 0; l.attr.clearUpdateRanges(); l.attr.addUpdateRange(0, l.n); l.attr.needsUpdate = true; }
  }

  // ---- mood ----
  // [standing, clapping, cheering, dismay] for the two sides, plus towels and bounce
  const now = { home: [0.08, 0.05, 0.02, 0], away: [0.08, 0.05, 0.02, 0], towel: 0, energy: 0.3 }, goal = { home: [0, 0, 0, 0], away: [0, 0, 0, 0], towel: 0, energy: 0 };
  const burst = { home: null, away: null }; let clock = 0, tick = 0, wave = -1, quiet = 0;
  // peak mood, then how long it holds and how long it fades, seconds
  const PEAK = {
    touchdown: { m: [1, 0.05, 0.94, 0], hold: 5, fade: 6, towel: 0.35, energy: 1 }, bigplay: { m: [0.92, 0.30, 0.58, 0], hold: 1.8, fade: 3.5, towel: 0.1, energy: 0.8 },
    sack: { m: [0.95, 0.25, 0.68, 0], hold: 2, fade: 3.5, towel: 0.15, energy: 0.9 }, turnover: { m: [1, 0.1, 0.88, 0], hold: 3.5, fade: 4.5, towel: 0.25, energy: 1 },
    thirdDown: { m: [0.96, 0.42, 0.20, 0], hold: 9, fade: 3, towel: 0.42, energy: 0.5 }, kickoff: { m: [0.90, 0.45, 0.22, 0], hold: 6, fade: 4, towel: 0.30, energy: 0.6 },
    score: { m: [0.90, 0.50, 0.50, 0], hold: 2.5, fade: 4, towel: 0.2, energy: 0.8 },
    dismay: { m: [0.55, 0, 0, 0.82], hold: 2.2, fade: 4, towel: 0, energy: 0.2 }, hush: { m: [0.30, 0.02, 0, 0.35], hold: 2.5, fade: 4, towel: 0, energy: 0.2 }, applause: { m: [0.45, 0.72, 0.05, 0], hold: 2.5, fade: 3, towel: 0, energy: 0.3 },
  };
  const start = (side, kind) => { burst[side] = { ...PEAK[kind], t: 0, total: PEAK[kind].hold + PEAK[kind].fade }; };

  const api = {
    group, count: table.count,
    /** kind as in the stadium contract. good: +1 when it is the home side's moment, -1 when it is the visitors'. */
    react(kind, good = 1, at = null) {
      const winner = good >= 0 ? 'home' : 'away', loser = good >= 0 ? 'away' : 'home';
      if (at) U.uFocus.value.set(at.x, at.z, 150);
      if (kind === 'wave') { wave = 0; return; }
      if (kind === 'groan') { start(winner, 'dismay'); start(loser, 'applause'); return; }   // good says whose chance it was
      if (kind === 'thirdDown') { start('home', 'thirdDown'); return; }
      if (kind === 'kickoff') { start('home', 'kickoff'); start('away', 'applause'); return; }
      if (!PEAK[kind]) return;
      start(winner, kind); start(loser, kind === 'bigplay' || kind === 'sack' || kind === 'score' ? 'hush' : 'dismay');
    },
    update(dt, { camera, excitement = 0.2, homeBias = 0, focus = null, force = false } = {}) {
      clock += dt;
      const e = clamp01(excitement), up = smoothstep(0.35, 0.95, e), glad = clamp01(0.5 + homeBias * 0.6), sorry = clamp01(0.5 - homeBias * 0.6);
      const calm = (g, happy, sad) => { g[0] = 0.05 + 0.85 * up; g[1] = 0.03 + 0.34 * e * happy; g[2] = 0.012 + 0.45 * up * up * happy; g[3] = 0.02 + 0.22 * e * sad * (1 - happy); };
      calm(goal.home, glad, sorry); calm(goal.away, sorry, glad); goal.towel = 0.10 * up * glad; goal.energy = 0.25 + 0.6 * e;
      for (const side of ['home', 'away']) {
        const b = burst[side]; if (!b) continue;
        b.t += dt; const k = b.t < b.hold ? 1 : 1 - smoothstep(b.hold, b.total, b.t);
        for (let i = 0; i < 4; i++) goal[side][i] = lerp(goal[side][i], b.m[i], k);
        if (side === 'home') goal.towel = Math.max(goal.towel, b.towel * k); goal.energy = Math.max(goal.energy, b.energy * k);
        if (b.t > b.total) burst[side] = null;
      }
      for (const side of ['home', 'away']) for (let i = 0; i < 4; i++) now[side][i] = damp(now[side][i], goal[side][i], goal[side][i] > now[side][i] ? 5.5 : 1.8, dt);
      now.towel = damp(now.towel, goal.towel, 2.5, dt); now.energy = damp(now.energy, goal.energy, 4, dt);
      // the last two seconds of mood, newest first, 15 samples a second
      for (tick += dt; tick >= 1 / 15; tick -= 1 / 15) for (const o of [0, 128]) { mood.copyWithin(o + 4, o, o + 124); mood.set(o ? now.away : now.home, o); }
      // the wave starts by itself when nothing much has happened for a long while
      quiet = e < 0.22 && !burst.home && !burst.away ? quiet + dt : 0;
      if (wave < 0 && quiet > 75) { wave = 0; quiet = 0; }
      const W = U.uWave.value;
      if (wave >= 0) { wave += dt; W.x = (wave / 17) % 1; W.y = smoothstep(0, 2.5, wave) * (1 - smoothstep(46, 50, wave)); if (wave > 50 || e > 0.6) { wave = -1; W.y = 0; } }
      W.w = now.energy;
      const h = U.uHabit.value; h.x = now.towel; if (focus) { h.z = damp(h.z, focus.x, 1.4, dt); h.w = damp(h.w, focus.z, 1.4, dt); }
      if (camera) choose(camera, force);
    },
    /** Rain brings out the ponchos, 0..1; cold is kept for later use by the wardrobe. */
    setAir(rain) { U.uAir.value.x = rain; },
    /** Walk the chain gang, metres up the field from where they were placed: the man with the box, the two with the chain. */
    setCrew(box, chain) { U.uCrew.value.x = box; U.uCrew.value.y = chain; },
    atlas: atlas.target, seats: table, uniforms: U,
    stats: () => ({ near: near.n, mid: mid.n, far: far.n, figure: figure.index.count / 3, atlas: [atlas.target.width, atlas.target.height] }),
    dispose() { for (const l of [near, mid, far]) { l.mesh.geometry.dispose(); l.mesh.material.dispose(); } figure.dispose(); card.dispose(); atlas.target.dispose(); for (const k in table.uniforms) table.uniforms[k].value.dispose(); },
  };
  return api;
}
