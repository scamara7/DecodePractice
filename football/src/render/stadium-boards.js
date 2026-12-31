// Everything in the building that shines by itself: the floodlights under the roof, two big screens, the ribbons on the decks,
// the LED boards along the field wall, and the printed panels on its padding. Two draw calls: lamps and screens. All screens read
// one canvas: lanes of advertising by invented companies, a lane for the team, one for the numbers of the game and one that shouts.
// Which lane a ribbon shows changes like in a real building, and it all goes to one message when something happens.
import * as THREE from 'three';
import { FASCIA, NORTH, ROOF, SOUTH_BOARD, TERRACE, TUNNEL, WALL_TOP, arc, bayAtArc, plan } from './stadium-shape.js';
import { TOWERS, ring } from './stadium-bowl.js';
import { FRAGMENT_END, stadiumMaterial } from './stadium-shaders.js';
import { HOUSE } from './house.js';
import { logoSVG } from '../football/logos.js';
import { TEAMS } from '../football/teams.js';
import { loadFont } from './field.js';
import { clamp } from '../core/math.js';
import { YD } from '../core/units.js';

const W = 2048, H = 1344, BOARD = 768, LANE = 64;             // the big screen on top, nine lanes below it
const LANES = { ads: 0, slogans: 3, numbers: 4, shout: 5, print: 6, scores: 7, more: 8 }, METRES = 64;   // how much of a ribbon one lane fills
const VIDEO = [0.012, 0.225, 0.640, 0.975];                    // where on the big screen the live picture is
// The clock has a small canvas of its own. It changes every second, everything else between two plays: a phone that sends the whole
// canvas to the graphics card again loses a picture each time. Its place on the big screen and in the lane of numbers: x, y, width, height.
const CLOCK = { board: [505, 622, 300, 131], lane: [532, 0, 128, 64] };

// ---- the companies ---------------------------------------------------------------------------------------------------
// name, small line, ground, letters, second colour, how it is lettered [weight, stretch %, slant, tracking], mark
const F = { wide: [900, 125, 0, 0], tight: [850, 62, 0, 0], slant: [900, 100, -0.22, 0], thin: [350, 115, 0, 6], round: [700, 100, 0, -1], calm: [600, 100, 0, 1], serif: 'serif', mono: [800, 75, 0, 9] };
const COMPANIES = [
  ['HALDEN MUTUAL', 'insurance since 1911', '#10264a', '#f1f3f5', '#c9a24a', F.serif, 'shield'], ['Fizzwick', 'orange soda', '#e4611d', '#fff4dc', '#ffd23e', F.slant, 'bubbles'], ['OXHAUL', 'TRUCKS', '#15171a', '#f3f4f4', '#d8232a', F.wide, 'bars'],
  ['lumafone', 'five bars. everywhere.', '#6a1fb0', '#ffffff', '#ff5ea8', F.round, 'waves'], ["GRITTLE'S", 'flame grilled burgers', '#c21f26', '#fff1d6', '#f7b52c', F.tight, 'bun'], ['Northlamp Bank', '', '#0d5c57', '#f0efe4', '#e7c35c', F.serif, 'lamp'],
  ['TREADMOOR', 'TIRES', '#f2c417', '#141414', '#141414', F.slant, 'chevrons'], ['QUENCHLINE', 'drink the fourth quarter', '#0b8bd0', '#ffffff', '#b8f03c', F.slant, 'drop'], ['Mendwell', 'HEALTH', '#f1f4f3', '#19705a', '#3fae7c', F.calm, 'cross'],
  ['BRISKETEER', 'pit sauce', '#3a1712', '#f4d9a6', '#e2582a', F.tight, 'flame'], ['FARROWBY AIR', '', '#e9eef4', '#1a3f86', '#e0403c', F.thin, 'tail'], ['Tilecrest Homes', 'come on in', '#1f3b57', '#ffffff', '#7fc4e8', F.calm, 'roof'],
  ['ZORBIX', 'cloud', '#0b0d18', '#dfe6ff', '#4de3d0', F.mono, 'dots'], ['Old Quarry', 'LAGER', '#123722', '#e8d6a2', '#c39b3f', F.serif, 'hill'], ['KILOVANE', 'power you can hear', '#eaf3ea', '#1d6b34', '#8fd14a', F.wide, 'rotor'],
  ['CRATEWAY', 'here tomorrow', '#7a4a21', '#fff3df', '#f0a02c', F.tight, 'box'], ['Cobb & Harrow', 'boots', '#d9c3a0', '#3b2414', '#8a3c1d', F.serif, 'boot'],
];
/** The little sign of a company, r in size around (x, y). */
const MARKS = {
  shield(g, x, y, r) { g.beginPath(); g.moveTo(x - r * 0.8, y - r); g.lineTo(x + r * 0.8, y - r); g.lineTo(x + r * 0.8, y); g.quadraticCurveTo(x + r * 0.7, y + r * 0.8, x, y + r); g.quadraticCurveTo(x - r * 0.7, y + r * 0.8, x - r * 0.8, y); g.fill(); },
  bubbles(g, x, y, r) { for (const [a, b, c] of [[-0.35, 0.3, 0.6], [0.5, -0.05, 0.42], [-0.1, -0.7, 0.26], [0.62, -0.8, 0.16]]) { g.beginPath(); g.arc(x + a * r, y + b * r, c * r, 0, 7); g.fill(); } },
  bars(g, x, y, r) { for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(x - r + i * r * 0.7, y + r); g.lineTo(x - r * 0.35 + i * r * 0.7, y - r); g.lineTo(x + i * r * 0.7, y - r); g.lineTo(x - r * 0.65 + i * r * 0.7, y + r); g.fill(); } },
  waves(g, x, y, r) { g.lineWidth = r * 0.26; for (const k of [0.3, 0.68, 1.06]) { g.beginPath(); g.arc(x - r * 0.4, y + r * 0.6, r * k * 1.25, -1.45, -0.1); g.stroke(); } }, bun(g, x, y, r) { g.beginPath(); g.arc(x, y - r * 0.1, r * 0.95, Math.PI, 0); g.fill(); g.fillRect(x - r, y + r * 0.08, r * 2, r * 0.22); g.fillRect(x - r * 0.92, y + r * 0.45, r * 1.84, r * 0.4); },
  lamp(g, x, y, r) { for (let i = 0; i < 8; i++) { g.save(); g.translate(x, y); g.rotate(i * Math.PI / 4); g.beginPath(); g.moveTo(0, -r); g.lineTo(r * 0.16, -r * 0.3); g.lineTo(-r * 0.16, -r * 0.3); g.fill(); g.restore(); } g.beginPath(); g.arc(x, y, r * 0.26, 0, 7); g.fill(); },
  chevrons(g, x, y, r) { g.lineWidth = r * 0.36; for (const k of [-0.6, 0.1, 0.8]) { g.beginPath(); g.moveTo(x + k * r - r * 0.4, y - r); g.lineTo(x + k * r + r * 0.25, y); g.lineTo(x + k * r - r * 0.4, y + r); g.stroke(); } }, drop(g, x, y, r) { g.beginPath(); g.moveTo(x + r * 0.2, y - r); g.quadraticCurveTo(x + r, y + r * 0.2, x + r * 0.55, y + r * 0.7); g.quadraticCurveTo(x, y + r * 1.25, x - r * 0.5, y + r * 0.65); g.quadraticCurveTo(x - r * 0.8, y + r * 0.1, x + r * 0.2, y - r); g.fill(); },
  cross(g, x, y, r) { g.fillRect(x - r * 0.32, y - r, r * 0.64, r * 2); g.fillRect(x - r, y - r * 0.32, r * 2, r * 0.64); }, flame(g, x, y, r) { g.beginPath(); g.moveTo(x, y - r * 1.1); g.bezierCurveTo(x + r * 1.1, y - r * 0.2, x + r * 0.9, y + r, x, y + r); g.bezierCurveTo(x - r, y + r, x - r * 0.95, y + r * 0.1, x - r * 0.4, y - r * 0.3); g.quadraticCurveTo(x - r * 0.1, y - r * 0.1, x, y - r * 1.1); g.fill(); },
  tail(g, x, y, r) { g.beginPath(); g.moveTo(x - r, y + r); g.lineTo(x + r * 0.1, y - r); g.lineTo(x + r * 0.9, y - r); g.lineTo(x + r * 0.6, y + r); g.fill(); }, roof(g, x, y, r) { g.lineWidth = r * 0.3; g.beginPath(); g.moveTo(x - r, y + r * 0.1); g.lineTo(x, y - r * 0.8); g.lineTo(x + r, y + r * 0.1); g.stroke(); g.fillRect(x - r * 0.6, y + r * 0.2, r * 1.2, r * 0.7); },
  dots(g, x, y, r) { for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) { g.beginPath(); g.arc(x + (i + j * 0.3) * r * 0.62, y + j * r * 0.68, r * (0.16 + 0.08 * (i + j + 2) / 2), 0, 7); g.fill(); } }, hill(g, x, y, r) { g.beginPath(); g.moveTo(x - r * 1.1, y + r * 0.8); g.lineTo(x - r * 0.2, y - r * 0.8); g.lineTo(x + r * 0.25, y); g.lineTo(x + r * 0.5, y - r * 0.35); g.lineTo(x + r * 1.1, y + r * 0.8); g.fill(); },
  rotor(g, x, y, r) { for (let i = 0; i < 3; i++) { g.save(); g.translate(x, y); g.rotate(i * 2.094 + 0.3); g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(r * 0.5, -r * 0.5, r * 0.08, -r * 1.1); g.quadraticCurveTo(-r * 0.2, -r * 0.5, 0, 0); g.fill(); g.restore(); } }, box(g, x, y, r) { g.lineWidth = r * 0.2; g.strokeRect(x - r * 0.85, y - r * 0.75, r * 1.7, r * 1.6); g.fillRect(x - r * 0.18, y - r * 0.75, r * 0.36, r * 0.75); },
  boot(g, x, y, r) { g.beginPath(); g.moveTo(x - r * 0.6, y - r); g.lineTo(x + r * 0.15, y - r); g.lineTo(x + r * 0.15, y); g.quadraticCurveTo(x + r, y + r * 0.1, x + r, y + r * 0.7); g.lineTo(x - r * 0.6, y + r * 0.7); g.fill(); g.fillRect(x - r * 0.65, y + r * 0.78, r * 1.7, r * 0.18); },
};
// what the house shouts: two lanes of five follow each other round the building
const CRIES = {
  POR: ['SAW IT DOWN', 'TIMBER!', 'RAIN OR SHINE', 'SHARP TEETH', 'LOUD AS A MILL'], ORL: ['RIDE THE STORM', 'HEAR THE THUNDER', 'NO SHELTER', 'STRIKE TWICE', 'COUNT THE SECONDS'], SAT: ['RUN WITH THE HERD', 'DUST EM', 'HOOVES DOWN', 'NO FENCES', 'MOVE EM OUT'], SLC: ['HOLD THE RIDGE', 'ALTITUDE WINS', 'THIN AIR', 'CLIMB ON', 'STONE COLD'],
  STL: ['THE RIVER RISES', 'ROLL ON', 'FULL STEAM', 'DEEP WATER', 'ALL HANDS'], COL: ['FORGED HERE', 'STRIKE WHILE HOT', 'FEEL THE HEAT', 'HARD AS IRON', 'SPARKS FLY'], MEM: ['ALL HAIL', 'LONG LIVE LOUD', 'BOW DOWN', 'RAISE THE CROWN', 'NO SMALL THRONES'], SAC: ['GOLD OR NOTHING', 'STAKE YOUR CLAIM', 'DIG DEEP', 'RICH IN NOISE', 'HANDS OFF OUR GOLD'],
};

const A = {}, B = {};

class Quads {
  constructor() { this.p = []; this.u = []; this.k = []; this.i = []; }
  add(a, b, c, d, uv, kind) { const n = this.p.length / 3; this.p.push(...a, ...b, ...c, ...d); this.u.push(uv[0], uv[1], uv[2], uv[1], uv[2], uv[3], uv[0], uv[3]); for (let j = 0; j < 4; j++) this.k.push(...kind); this.i.push(n, n + 1, n + 2, n, n + 2, n + 3); }
  build() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2)); g.setAttribute('aKind', new THREE.Float32BufferAttribute(this.k, 3)); g.setIndex(this.i); return g; }
}
/** A screen that follows the building. u in metres, so the text keeps its size on every ribbon. row: 1 field wall, 2 club deck, 3 upper deck, 4 printed on the padding. */
function strip(q, bs, d, y0, y1, row, speed) {
  const s0 = arc(bs[0], d);
  for (let j = 0; j < bs.length - 1; j++) { plan(bs[j], d, A); plan(bs[j + 1], d, B); q.add([A.x, y0, A.z], [B.x, y0, B.z], [B.x, y1, B.z], [A.x, y1, A.z], [arc(bs[j], d) - s0, 0, arc(bs[j + 1], d) - s0, 1], [row, speed, y1 - y0]); }
}
/** A flat screen facing the field at bay b. */
function flat(q, b, d, y0, y1, half) {
  plan(b, d, A); const tx = -A.nz, tz = A.nx, at = (s, y, o = 0) => [A.x + tx * s * half - A.nx * o, y, A.z + tz * s * half - A.nz * o];
  // seen from the field, left is toward smaller b
  q.add(at(-1, y0), at(1, y0), at(1, y1), at(-1, y1), [0, 0, 1, 1], [0, 0, 1]);
  q.add(at(-1.02, y0 - 0.5, -0.1), at(1.02, y0 - 0.5, -0.1), at(1.02, y1 + 0.5, -0.1), at(-1.02, y1 + 0.5, -0.1), [0, 0, 1, 1], [9, 0, 1]);
  for (const s of [-0.62, 0.62]) q.add(at(s - 0.03, y0 - 9, -0.6), at(s + 0.03, y0 - 9, -0.6), at(s + 0.03, y0, -0.6), at(s - 0.03, y0, -0.6), [0, 0, 1, 1], [9, 0, 1]);
}

export async function createBoards({ shared, home, away, quality, renderer, open = false }) {
  const group = new THREE.Group(), q = new Quads(), small = quality === 'low', fine = quality === 'high' || quality === 'ultra';
  const gap = TUNNEL.half / (arc(TUNNEL.bay + 0.5, 0) - arc(TUNNEL.bay - 0.5, 0)) + 0.01, cover = ring(NORTH.to, NORTH.from + 48, quality), wall = ring(TUNNEL.bay + gap, TUNNEL.bay - gap + 48, quality);
  strip(q, wall, -0.075, WALL_TOP.led0, WALL_TOP.led1, 1, 0); strip(q, wall, -0.175, 0.24, 1.10, 4, 0);
  strip(q, cover, FASCIA.club.d - 0.04, FASCIA.club.y0 + 0.35, FASCIA.club.y1 - 0.35, 2, 0.55);
  for (const part of [ring(NORTH.to, SOUTH_BOARD.from, quality), ring(SOUTH_BOARD.to, NORTH.from + 48, quality)]) strip(q, part, FASCIA.upper.d - 0.04, FASCIA.upper.y0 + 0.5, FASCIA.upper.y1 - 0.4, 3, -0.45);
  flat(q, 12, TERRACE.d1 + 3, 21, 36, 20); flat(q, 36, FASCIA.upper.d + 5, 34, 46, 16);

  // ---- floodlights: every bank is a frame of lamp heads, tilted toward the grass ----
  const lamps = new Quads();
  if (open) for (const b of TOWERS) { const s = arc(b, 57.7), p = (o, t) => { plan(bayAtArc(s + o, 57.7, b), 57.7 - t, A); return [A.x, 0, A.z]; }; for (let r = 0; r < 3; r++) { const y = 78.6 + r * 3.05, at = (o, h) => { const v = p(o, h ? 0 : 0.7); v[1] = y + h * 2.6; return v; }; lamps.add(at(-7, 0), at(7, 0), at(7, 1), at(-7, 1), [0, 0, 10, 2], [0, 0, 0]); } }
  else for (let k = Math.ceil(NORTH.to) + 1; k < NORTH.from + 48; k += 2) {
    const d = ROOF.d0 - 0.75, half = 5.6, s = arc(k, d); plan(bayAtArc(s - half, d, k), d, A); plan(bayAtArc(s + half, d, k), d, B);
    const y0 = ROOF.y0 - 2.0, y1 = ROOF.y0 + 0.5, t = 0.8;
    lamps.add([A.x + A.nx * t, y0, A.z + A.nz * t], [B.x + B.nx * t, y0, B.z + B.nz * t], [B.x, y1, B.z], [A.x, y1, A.z], [0, 0, 14, 3], [0, 0, 0]);
  }

  // ---- the canvas behind the screens ----
  const c = document.createElement('canvas'), scale = small ? 0.25 : fine ? 1 : 0.5; c.width = W * scale; c.height = H * scale; const g = c.getContext('2d'); g.scale(scale, scale);
  const canvasTexture = (canvas) => { const t = new THREE.CanvasTexture(canvas); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = Math.min(fine ? 8 : 4, renderer.capabilities.getMaxAnisotropy()); return t; }, texture = canvasTexture(c);
  const hand = document.createElement('canvas'); hand.width = 256; hand.height = 128; const clockTexture = canvasTexture(hand);
  const face = await loadFont('board-face', new URL('../../assets/ui/archivo.woff2', import.meta.url).href, { weight: '100 900', stretch: '62% 125%' });
  const mark = async (team) => { const i = new Image(), url = URL.createObjectURL(new Blob([logoSVG(team.id, { size: 256 })], { type: 'image/svg+xml' })); try { i.src = url; await i.decode(); return i; } catch { return null; } finally { URL.revokeObjectURL(url); } };
  const marks = await Promise.all([mark(home), mark(away)]);
  const NAMES = { 62: 'extra-condensed', 75: 'condensed', 100: 'normal', 115: 'expanded', 125: 'extra-expanded' };
  const font = (px, w = 800, stretch = 100, tracking = 0) => { g.font = `${w} ${px}px "${face}", "Arial Black", sans-serif`; if ('fontStretch' in g) g.fontStretch = NAMES[stretch] || 'normal'; if ('letterSpacing' in g) g.letterSpacing = `${tracking}px`; };
  const lane = (n) => BOARD + n * LANE;
  /** One company in a box of the canvas. ink: everything in this one colour, as printed on the padding. */
  function company([name, line, ground, ink, second, look, sign], x, y, w, h, one = null) {
    g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); if (!one) { g.fillStyle = ground; g.fillRect(x, y, w, h); if (sign === 'chevrons' || sign === 'bars' || sign === 'bubbles') { g.globalAlpha = 0.12; g.fillStyle = second; for (let i = -1; i < 12; i++) { g.beginPath(); g.moveTo(x + i * 60, y + h); g.lineTo(x + i * 60 + 26, y + h); g.lineTo(x + i * 60 + 60, y); g.lineTo(x + i * 60 + 34, y); g.fill(); } g.globalAlpha = 1; } }
    const serif = look === 'serif', px = h * (line ? 0.60 : 0.68), r = h * 0.29; if (serif) { g.font = `700 ${px}px Georgia, "Times New Roman", serif`; if ('letterSpacing' in g) g.letterSpacing = '1px'; } else font(px, look[0], look[1], look[3]);
    g.textBaseline = 'middle'; g.textAlign = 'left'; const wide = g.measureText(name).width, most = w - r * 2 - h * 0.75, k = Math.min(1, most / wide), all = wide * k + r * 2 + h * 0.28, x0 = x + (w - all) / 2, cy = y + h * (line ? 0.40 : 0.52);
    g.fillStyle = g.strokeStyle = one || second; MARKS[sign](g, x0 + r, y + h * 0.48, r); g.fillStyle = one || ink; g.save(); g.translate(x0 + r * 2 + h * 0.28, cy); if (!serif && look[2]) g.transform(1, 0, look[2], 1, 0, 0); g.scale(k, 1); g.fillText(name, 0, 0); g.restore();
    if (line) { font(h * 0.22, 600, 100, 1.5); g.fillStyle = one || second; if (!one && ['#141414', '#15171a'].includes(second)) g.fillStyle = ink; g.fillText(line, x0 + r * 2 + h * 0.30, y + h * 0.82, w * 0.8); }
    g.restore();
  }
  function lanes() {
    const wide = W / 5; for (let i = 0; i < 15; i++) company(COMPANIES[i], (i % 5) * wide, lane(LANES.ads + Math.floor(i / 5)), wide, LANE);
    const [a, b, c1, d, e] = CRIES[home.id] || ['LOUDER', 'HIGHER', 'FASTER', 'STRONGER', 'TOGETHER'], part = W / 5, k = home.colors, tint = new THREE.Color(), pale = [k.secondary, k.onPrimary, k.accent].find((h) => { tint.set(h); return tint.r * 0.3 + tint.g * 0.6 + tint.b * 0.1 > 0.25; }) || '#ffffff';      // the team
    for (const [l, words] of [[LANES.slogans, [`${home.city} ${home.nick}`, a, home.stadium, b, 'Make some noise']], [LANES.more, [c1, `${home.nick} football`, d, 'On your feet', e]]]) words.forEach((t, i) => {
      const y = lane(l), dark = (i + l) % 2 < 1; g.fillStyle = dark ? k.dark : k.primary; g.fillRect(i * part, y, part + 1, LANE); g.fillStyle = k.accent; g.fillRect(i * part, y + LANE - 5, part + 1, 5); font(42, 850, dark ? 100 : 75, 2); g.fillStyle = dark ? pale : k.onPrimary; g.textAlign = 'center'; g.textBaseline = 'middle';
      const badge = marks[0] && i === 2, text = t.toUpperCase(); g.fillText(text, (i + 0.5) * part + (badge ? 26 : 0), y + 31, part - (badge ? 110 : 44)); if (badge) g.drawImage(marks[0], i * part + 10, y + 5, 52, 52);
    });
    // printed on the padding of the wall: light letters on the colour of the pads, with air between them
    const p = lane(LANES.print), pad = new THREE.Color(home.colors.primary).multiplyScalar(0.75).getStyle(), letters = home.colors.secondary; g.fillStyle = pad; g.fillRect(0, p, W, LANE); font(46, 900, 125, 3); g.fillStyle = letters; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(home.nick.toUpperCase(), W * 0.10, p + 34, W * 0.17); company(COMPANIES[15], W * 0.24, p + 4, W * 0.18, LANE - 8, '#e9e9e4'); g.fillText(home.city.toUpperCase(), W * 0.52, p + 34, W * 0.17); company(COMPANIES[16], W * 0.66, p + 4, W * 0.18, LANE - 8, '#e9e9e4'); if (marks[0]) g.drawImage(marks[0], W * 0.93 - 28, p + 4, 56, 56);
    // what happens in the other stadiums tonight
    const y1 = lane(LANES.scores), rest = TEAMS.filter((t) => t !== home && t !== away), pairs = []; for (let i = 0; i + 1 < rest.length; i += 2) pairs.push([rest[i], rest[i + 1]]); g.fillStyle = '#0a0d12'; g.fillRect(0, y1, W, LANE); font(34, 700, 75, 3); g.textAlign = 'left'; g.fillStyle = '#8f98a4'; g.fillText('AROUND THE LEAGUE', 30, y1 + 33);
    pairs.forEach(([a, b], i) => { const x = 420 + i * 550, s = (t) => [0, 3, 7, 10, 13, 14, 17, 20, 21][(t.id.charCodeAt(0) * 5 + t.id.charCodeAt(1) * 3 + home.id.charCodeAt(1)) % 9]; [a, b].forEach((t, j) => { const u = x + j * 215; g.fillStyle = t.colors.primary; g.fillRect(u, y1 + 10, 118, 44); g.fillStyle = t.colors.onPrimary; font(34, 850, 75, 1); g.textAlign = 'center'; g.fillText(t.abbr, u + 59, y1 + 34); g.fillStyle = '#ffffff'; font(40, 850, 100, 0); g.fillText(String(s(t)), u + 162, y1 + 34); }); font(28, 700, 75, 1); g.textAlign = 'left'; g.fillStyle = '#ffd25a'; g.fillText(['2nd', '3rd', 'FINAL'][i % 3], x + 432, y1 + 33); });
  }
  const time = (s) => { s = Math.max(0, Math.ceil(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }, nth = (n) => ['1st', '2nd', '3rd', '4th'][n - 1] || 'OT';
  const hands = hand.getContext('2d'); function clockFace(seconds) { hands.fillStyle = '#06080d'; hands.fillRect(0, 0, 256, 128); hands.font = `850 104px "${face}", "Arial Black", sans-serif`; hands.textAlign = 'center'; hands.textBaseline = 'middle'; hands.fillStyle = '#ffd25a'; hands.fillText(time(seconds), 128, 70, 246); clockTexture.needsUpdate = true; }
  /** What the game says about itself, as pairs of label and the numbers of both teams. */
  const stats = (box) => { const t = box?.team; if (!t || !(t[0].plays + t[1].plays)) return [['FIRST DOWNS', 0, 0], ['RUSHING', 0, 0], ['PASSING', 0, 0], ['TURNOVERS', 0, 0]]; const f = (k) => [Math.round(t[0][k] || 0), Math.round(t[1][k] || 0)]; return [['FIRST DOWNS', ...f('first')], ['RUSHING', ...f('rushYds')], ['PASSING', ...f('passYds')], ['TURNOVERS', (t[0].ints || 0) + (t[0].fumblesLost || 0), (t[1].ints || 0) + (t[1].fumblesLost || 0)]]; };
  function numbers(s) {
    const y = lane(LANES.numbers); g.fillStyle = '#080b10'; g.fillRect(0, y, W, LANE); g.textBaseline = 'middle';
    for (const x of [0, W / 2]) { [home, away].forEach((t, i) => { const u = x + 14 + i * 205; g.fillStyle = t.colors.primary; g.fillRect(u, y + 8, 110, 48); g.fillStyle = t.colors.onPrimary; font(36, 850, 75, 1); g.textAlign = 'center'; g.fillText(t.abbr, u + 55, y + 34); g.fillStyle = '#fff'; font(46, 900); g.fillText(String(s.score[i]), u + 155, y + 34); }); g.fillStyle = '#ffd25a'; font(44, 850, 100, 1); g.textAlign = 'right'; g.fillText(nth(s.quarter), x + CLOCK.lane[0] - 6, y + 34, 100); g.textAlign = 'center'; g.fillStyle = home.colors.accent; g.fillRect(x + 670, y + 8, 5, 48); g.fillStyle = '#fff'; font(44, 850, 75, 2); g.fillText(s.down, x + 845, y + 34, 320); }
  }
  /** The lane that shouts, and the full screen that goes with it. */
  function shoutLane(text, team) {
    const y = lane(LANES.shout), k = team.colors; g.fillStyle = k.primary; g.fillRect(0, y, W, LANE); font(58, 900, 125, 4); g.textAlign = 'left'; g.textBaseline = 'middle'; const w = g.measureText(text).width + 190, n = Math.max(2, Math.round(W / w)), step = W / n;
    for (let i = 0; i < n; i++) { const x = i * step; g.fillStyle = k.secondary; for (let j = 0; j < 3; j++) { g.beginPath(); g.moveTo(x + 16 + j * 34, y + LANE); g.lineTo(x + 34 + j * 34, y + LANE); g.lineTo(x + 62 + j * 34, y); g.lineTo(x + 44 + j * 34, y); g.fill(); } g.fillStyle = k.onPrimary; g.fillText(text, x + 152, y + 34, step - 160); }
  }
  function board(s) {
    g.textBaseline = 'middle'; g.textAlign = 'center';
    if (flash?.full) {
      const k = flash.team.colors, tone = new THREE.Color(k.primary), night = new THREE.Color(k.onPrimary).getHSL({}).l < 0.45; g.fillStyle = k.primary; g.fillRect(0, 0, W, BOARD); g.fillStyle = night ? tone.multiplyScalar(0.78).getStyle() : k.dark; for (let i = -4; i < 24; i += 2) { g.beginPath(); g.moveTo(i * 100, BOARD); g.lineTo(i * 100 + 90, BOARD); g.lineTo(i * 100 + 390, 0); g.lineTo(i * 100 + 300, 0); g.fill(); }
      const m = marks[flash.team === home ? 0 : 1]; if (m) for (const x of [0.12, 0.88]) g.drawImage(m, W * x - 190, 90, 380, 380);
      g.save(); g.translate(W / 2, 400); g.transform(1, 0, -0.18, 1, 0, 0); font(330, 900, 100, 0); g.lineWidth = 26; g.strokeStyle = night ? '#ffffff' : k.dark; g.lineJoin = 'round'; g.strokeText(flash.text, 0, 0, W * 0.92); g.fillStyle = k.onPrimary; g.fillText(flash.text, 0, 0, W * 0.92); g.restore();
      font(74, 850, 125, 8); g.fillStyle = night ? k.onPrimary : k.secondary; g.fillText(`${flash.team.city} ${flash.team.nick}`.toUpperCase(), W / 2, 660, W * 0.8); return;
    }
    g.fillStyle = '#0b0e14'; g.fillRect(0, 0, W, BOARD);
    // on the left the picture from the field, or the team's mark where a device cannot afford it
    const [x0, y0, x1, y1] = VIDEO, vx = x0 * W, vy = (1 - y1) * BOARD, vw = (x1 - x0) * W, vh = (y1 - y0) * BOARD, wash = g.createLinearGradient(vx, vy, vx + vw, vy + vh); wash.addColorStop(0, home.colors.primary); wash.addColorStop(1, home.colors.dark); g.fillStyle = wash; g.fillRect(vx, vy, vw, vh);
    if (marks[0]) { const z = vh * 0.72; g.drawImage(marks[0], vx + vw * 0.5 - z / 2, vy + vh * 0.42 - z / 2, z, z); } font(64, 900, 125, 6); g.fillStyle = home.colors.onPrimary; g.fillText((CRIES[home.id]?.[0] || home.nick).toUpperCase(), vx + vw / 2, vy + vh * 0.89, vw * 0.9);
    // on the right the score and the numbers
    const rx = (x1 + 0.014) * W, rw = W - rx - 24;
    [home, away].forEach((t, i) => { const y = 20 + i * 166; const sheen = g.createLinearGradient(rx, 0, rx + rw, 0); sheen.addColorStop(0, t.colors.primary); sheen.addColorStop(1, t.colors.dark); g.fillStyle = sheen; g.fillRect(rx, y, rw, 154); if (marks[i]) g.drawImage(marks[i], rx + 14, y + 12, 130, 130); g.textAlign = 'left'; font(72, 850, 75, 1); g.fillStyle = t.colors.onPrimary; g.fillText(t.nick.toUpperCase(), rx + 160, y + 80, rw - 330); g.textAlign = 'right'; font(140, 900, 75, 0); g.fillStyle = '#fff'; g.fillText(String(s.score[i]), rx + rw - 26, y + 86); if (s.ball === i) { g.beginPath(); g.ellipse(rx + rw - 190, y + 80, 20, 12, -0.5, 0, 7); g.fillStyle = '#ffd25a'; g.fill(); } });
    s.stats.forEach(([label, a, b], i) => { const y = 392 + i * 50; g.fillStyle = i % 2 ? '#10141c' : '#161b25'; g.fillRect(rx, y - 24, rw, 47); g.textAlign = 'center'; font(32, 700, 75, 3); g.fillStyle = '#9aa4b2'; g.fillText(label, rx + rw / 2, y + 2); font(38, 850); g.fillStyle = '#fff'; g.fillText(String(a), rx + 66, y + 2); g.fillText(String(b), rx + rw - 66, y + 2); });
    // the line below: quarter, clock, down and distance
    const by = BOARD * (1 - y0) + 18, bh = BOARD - by - 14; g.fillStyle = '#04060a'; g.fillRect(vx, by, W - vx * 2, bh); g.fillStyle = home.colors.accent; g.fillRect(vx, by, W - vx * 2, 6); g.textAlign = 'center'; font(104, 850, 100, 2); font(84, 850, 75, 3); g.fillStyle = '#fff'; g.fillText(nth(s.quarter), W * 0.10, by + bh / 2 + 8); g.fillText(s.down, W * 0.66, by + bh / 2 + 8, W * 0.36); font(38, 700, 75, 2); g.fillStyle = '#9aa4b2'; g.fillText('TIMEOUTS', W * 0.90, by + 40); s.timeouts.forEach((n, i) => { for (let k = 0; k < 3; k++) { g.fillStyle = k < n ? '#ffd25a' : '#2a3038'; g.fillRect(W * 0.856 + i * 100 + k * 28, by + 76, 22, 22); } });
  }

  // ---- the live picture on the big screens. A big machine looks at the same scene once more, from the touchline; the others show
  // what the building really shows: the broadcast. That is the picture of a moment ago, cut to the man with the ball, and costs next to nothing. ----
  let live = null, cut = null, since = 1; const lens = new THREE.PerspectiveCamera(13, 2.27, 0.5, 260), aim = new THREE.Vector3(), eye = new THREE.Vector3(-21, 4.2, 0), frustum = new THREE.Frustum(), M = new THREE.Matrix4(), RATE = { ultra: 1 / 30, high: 1 / 15, medium: 1 / 24, low: 1 / 15 }[quality] || 1 / 15;
  const places = [12, 36].map((b) => { plan(b, 50, A); return new THREE.Sphere(new THREE.Vector3(A.x, b === 12 ? 28 : 40, A.z), 20); });
  /** What cuts the ball and the men around it out of the picture of the game. */
  function cutOut(small) {
    live = new THREE.WebGLRenderTarget(320, 144, { type: small.type, format: small.format, depthBuffer: false });
    const m = new THREE.ShaderMaterial({ uniforms: { tMap: { value: null }, uCut: { value: new THREE.Vector4(0.5, 0.5, 0.2, 0.2) } }, depthTest: false, depthWrite: false, toneMapped: false, vertexShader: 'varying vec2 vUv; uniform vec4 uCut; void main() { vUv = uCut.xy + position.xy * uCut.zw; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: 'varying vec2 vUv; uniform sampler2D tMap; void main() { gl_FragColor = vec4(min(texture2D(tMap, vUv).rgb, vec3(8.)), 1.); }' });
    const sheet = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m); sheet.frustumCulled = false; cut = { scene: new THREE.Scene().add(sheet), uniforms: m.uniforms, lens: new THREE.Camera(), dispose() { m.dispose(); sheet.geometry.dispose(); } };
  }
  function film(dt, scene, camera, focus) {
    if (!scene || !camera) return; since += dt; const small = scene.userData.picture; if (!fine && !small) return;
    if (fine) { aim.x += (focus.x - aim.x) * (1 - Math.exp(-5 * dt)); aim.z += (focus.z - aim.z) * (1 - Math.exp(-5 * dt)); aim.y = 1.05; eye.z += (clamp(aim.z, -46, 46) - 4 - eye.z) * (1 - Math.exp(-1.5 * dt)); eye.x = aim.x > 4 ? -20 : -24.5; }
    if (since < RATE) return; frustum.setFromProjectionMatrix(M.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)); if (!places.some((p) => frustum.intersectsSphere(p))) return;
    const u = screens.material.uniforms, back = renderer.getRenderTarget(), auto = renderer.autoClear, before = renderer.info.render.frame; renderer.autoClear = true;
    if (fine) {
      live ||= new THREE.WebGLRenderTarget(quality === 'ultra' ? 640 : 448, quality === 'ultra' ? 280 : 196, { type: THREE.HalfFloatType, samples: 2 });
      lens.layers.enable(HOUSE); lens.position.copy(eye); lens.lookAt(aim); lens.fov = clamp(2 * Math.atan(2.6 / Math.max(6, eye.distanceTo(aim))) * 57.3, 8, 26); lens.updateProjectionMatrix(); lens.updateMatrixWorld();
      const shadows = renderer.shadowMap.autoUpdate; group.visible = false; renderer.shadowMap.autoUpdate = false; renderer.setRenderTarget(live); renderer.render(scene, lens); renderer.shadowMap.autoUpdate = shadows; group.visible = true;
    } else {
      if (!cut) cutOut(small);
      const v = cut.uniforms.uCut.value, wide = camera.aspect > 1.2 ? 0.20 : 0.5, high = Math.min(0.5, wide * camera.aspect / 2.23), k = 1 - Math.exp(-5 * since); aim.set(focus.x, 1, focus.z).project(camera);
      if (aim.z < 1) { v.x += (clamp(aim.x * 0.5 + 0.5, wide, 1 - wide) - v.x) * k; v.y += (clamp(aim.y * 0.5 + 0.5, high, 1 - high) - v.y) * k; } v.z = wide; v.w = high;
      cut.uniforms.tMap.value = small; renderer.setRenderTarget(live); renderer.render(cut.scene, cut.lens);
    }
    renderer.setRenderTarget(back); renderer.autoClear = auto; if (renderer.info.render.frame === before) return; u.uLive.value = live.texture; u.uOn.value = 1; since = 0;      // (tools that step quickly switch the renderer off)
  }

  const show = { value: [new THREE.Vector4(0, 0, 0, 0), new THREE.Vector4(0, 0, 0, 0), new THREE.Vector4(0, 0, 0, 0)] };       // for wall, club and upper deck: lane now, lane next, how far it has rolled over
  const screens = new THREE.Mesh(q.build(), stadiumMaterial(shared, {
    side: THREE.DoubleSide, uniforms: { uCanvas: { value: texture }, uShow: show, uShout: { value: 0 }, uLive: { value: null }, uOn: { value: 0 }, uClock: { value: clockTexture } },
    vertex: `attribute vec3 aKind; varying vec2 vUv; varying vec3 vPos; varying vec3 vKind; void main() { vUv = uv; vKind = aKind; vPos = position; vec4 mvPosition = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
    }`,
    fragment: `varying vec2 vUv; varying vec3 vPos; varying vec3 vKind; uniform sampler2D uCanvas, uLive, uClock; uniform float uTime, uDark, uShout, uOn; uniform vec4 uShow[3]; uniform vec3 uSky, uSpill;
      /** The dots a screen is made of, seen only from close by. */
      float dots(vec2 metres, vec2 wide, float pitch) { vec2 p = metres / pitch, w = wide / pitch; float k = 1. - clamp(max(w.x, w.y) * 1.8 - .25, 0., 1.); vec2 c = abs(fract(p) - .5); return mix(1., smoothstep(.62, .20, length(c)) * 1.5, k * .8); }
      void main() {
        vec3 c; float kind = floor(vKind.x + .5); vec2 ddx = dFdx(vUv), ddy = dFdy(vUv), wide = abs(ddx) + abs(ddy); float tall = fwidth(vPos.y);   // before any branch: some machines run them all otherwise
        if (kind > 8.) c = vec3(.012);
        else if (kind < .5) {
          vec2 uv = vUv; vec3 t = textureGrad(uCanvas, vec2(uv.x, 1. - ${(BOARD / H).toFixed(4)} * (1. - uv.y)), ddx * vec2(1., ${(BOARD / H).toFixed(4)}), ddy * vec2(1., ${(BOARD / H).toFixed(4)})).rgb;
          vec2 v = (uv - vec2(${VIDEO[0]}, ${VIDEO[1]})) / vec2(${(VIDEO[2] - VIDEO[0]).toFixed(4)}, ${(VIDEO[3] - VIDEO[1]).toFixed(4)});
          if (uOn > .5 && uShout < 1.5 && v.x > 0. && v.x < 1. && v.y > 0. && v.y < 1.) { t = textureLod(uLive, v, 0.).rgb; t = t / (1. + t * .35); }
          vec2 at = (vec2(uv.x * ${W}., (1. - uv.y) * ${BOARD}.) - vec2(${CLOCK.board[0]}., ${CLOCK.board[1]}.)) / vec2(${CLOCK.board[2]}., ${CLOCK.board[3]}.), much = vec2(${(W / CLOCK.board[2]).toFixed(4)}, ${(BOARD / CLOCK.board[3]).toFixed(4)});
          if (uShout < 1.5 && at.x > 0. && at.x < 1. && at.y > 0. && at.y < 1.) t = textureGrad(uClock, vec2(at.x, 1. - at.y), ddx * much, ddy * much).rgb;
          c = t * 1.45 * dots(uv * vec2(40., 15.), wide * vec2(40., 15.), .06) + .006;
        } else {
          bool print = kind > 3.5; int which = int(kind + .5) - 1; vec4 show = print ? vec4(${LANES.print}., 0., 0., 0.) : uShow[which]; float metres = ${METRES}. * vKind.z / (print ? .86 : kind > 1.5 ? 1.45 : .62), u = vUv.x / metres, y = vUv.y;
          float lane = show.x; y += smoothstep(0., 1., show.z); if (y > 1.) { lane = show.y; y -= 1.; }
          vec2 grad = vec2(1. / metres, ${(LANE / H).toFixed(5)}), dx = ddx * grad, dy = ddy * grad;
          if (!print) u += uTime * vKind.y * (lane > 4.5 && lane < 5.5 ? 9. : 1.) / metres;
          if (lane < 2.5) lane = mod(lane + floor(u), 3.); else if (abs(lane - ${LANES.slogans}.) < .5 && mod(floor(u), 2.) > .5) lane = ${LANES.more}.;      // different lanes follow each other round the building
          float at = (fract(u * 2.) * ${W / 2}. - ${CLOCK.lane[0]}.) / ${CLOCK.lane[2]}.;
          if (abs(lane - ${LANES.numbers}.) < .5 && at > 0. && at < 1.) c = textureGrad(uClock, vec2(at, y), vec2(dx.x * ${W / CLOCK.lane[2]}., ddx.y), vec2(dy.x * ${W / CLOCK.lane[2]}., ddy.y)).rgb;
          else c = textureGrad(uCanvas, vec2(u, 1. - (${(BOARD / H).toFixed(4)} + ${(LANE / H).toFixed(5)} * (lane + 1. - clamp(y, .03, .97)))), dx, dy).rgb;
          if (print) c *= (uSky * .5 + uSpill * .62) * .3183 + .004;
          else { c = c * mix(1.35, 1.0, uDark) * dots(vec2(vUv.x, vPos.y), vec2(wide.x, tall), kind > 1.5 ? .05 : .03) + .006; if (lane > 4.5 && lane < 5.5) c *= .75 + .45 * step(.5, fract(uTime * 2.5)); }
        }
        gl_FragColor = vec4(c, 1.);
        ${FRAGMENT_END}
      }`,
  }));
  const lights = new THREE.Mesh(lamps.build(), stadiumMaterial(shared, {
    side: THREE.DoubleSide,
    vertex: `varying vec2 vUv; void main() { vUv = uv; vec4 mvPosition = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
    }`,
    fragment: `varying vec2 vUv; uniform float uDark, uLamps; void main() {
        vec2 c = fract(vUv) - .5, w = fwidth(vUv); float far = clamp(max(w.x, w.y) * 1.6 - .3, 0., 1.), r = length(c), lens = mix(smoothstep(.40, .26, r), .32, far), rim = smoothstep(.47, .44, r) * smoothstep(.38, .41, r) * (1. - far);
        gl_FragColor = vec4(mix(vec3(.05) + rim * .25 + .10 * (1. - far) * smoothstep(.40, .1, r), vec3(1., .985, .95) * 46. * uLamps * uLamps, lens * smoothstep(.1, .5, uDark)), 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  screens.frustumCulled = lights.frustumCulled = false; screens.name = 'screens'; lights.name = 'floodlights'; group.add(screens, lights);

  // ---- who shows what, and for how long ----
  const PLAN = [[[0, 14], [LANES.slogans, 8], [1, 14], [2, 14], [LANES.numbers, 8]], [[LANES.slogans, 11], [1, 9], [LANES.numbers, 12], [2, 9], [LANES.scores, 10], [0, 9]], [[LANES.numbers, 12], [LANES.slogans, 10], [LANES.scores, 11], [2, 10]]];
  const at = [0, 0, 0], left = [14, 8, 10]; let flash = null, seconds = 0, shown = '', ticked = -1, said = '', chain = null;
  function turn(i, dt) {
    const v = show.value[i], list = PLAN[i], shout = flash && (i || flash.full) ? LANES.shout : -1; left[i] -= dt;
    if (shout >= 0) { if (v.x !== shout || v.z) { v.set(shout, shout, 0, 0); left[i] = 0.2; } return; }
    if (v.z > 0) { v.z = Math.min(1, v.z + dt * 1.1); if (v.z >= 1) { v.x = v.y; v.z = 0; } return; }
    if (left[i] <= 0) { at[i] = (at[i] + 1) % list.length; v.y = list[at[i]][0]; v.z = 0.001; left[i] = list[at[i]][1]; }
  }
  show.value.forEach((v, i) => v.set(PLAN[i][0][0], 0, 0, 0)); lanes();
  const api = {
    group,
    update(dt, { clock = 0, score = [0, 0], game = null, scene = null, camera = null, focus = { x: 0, z: 0 } } = {}) {
      if (flash && (seconds -= dt) <= 0) { flash = null; shown = ''; } for (let i = 0; i < 3; i++) turn(i, dt);
      const special = game?.sim?.play?.special, goal = game && game.yardsToGoal?.() <= 10 && Math.abs(game.first) >= 45.7, need = game ? Math.max(1, Math.round(Math.abs(game.first - game.los) / YD)) : 10, down = !game || special || !game.down ? (special === 'kickoff' ? 'KICKOFF' : special ? 'KICK' : home.nick.toUpperCase()) : `${nth(game.down)} & ${goal ? 'GOAL' : need}`;
      const s = { clock, score, down, quarter: game?.quarter || 1, ball: game ? game.possession : -1, timeouts: game?.timeouts || [3, 3], stats: stats(game?.box) };
      // a new set of downs, or a third down the crowd should hear about
      if (game && !special) { const k = `${game.possession} ${game.first?.toFixed?.(1)} ${game.quarter}`; if (chain !== null && k !== chain && k[0] === chain[0] && game.down === 1 && !flash) api.shout('FIRST DOWN', game.possession ? away : home, 3.2, false); chain = k; if (game.down === 3 && game.possession === 1 && said !== `${game.playNo}` && game.phase === 'presnap' && !flash) { said = `${game.playNo}`; api.shout('NOISE', home, 5, false); } }
      const tick = Math.max(0, Math.ceil(s.clock)); if (tick !== ticked) { ticked = tick; clockFace(tick); }
      const now = JSON.stringify([s.score, s.down, s.quarter, s.ball, s.timeouts, s.stats, flash?.text]);
      if (now !== shown) { shown = now; board(s); numbers(s); if (flash) shoutLane(flash.text, flash.team); texture.needsUpdate = true; }
      film(dt, scene, camera, focus); const u = screens.material.uniforms; u.uShout.value = flash ? (flash.full ? 2 : 1) : 0;
    },
    /** Has the shader built that puts the game on the big screens, long before anybody looks up there. */
    ahead(scene) { const small = scene.userData.picture; if (fine || !small) return; if (!cut) cutOut(small); const back = renderer.getRenderTarget(); renderer.setRenderTarget(live); renderer.compile(cut.scene, cut.lens); renderer.setRenderTarget(back); },
    /** full: the big screens show nothing else either. */
    shout(text, team, time = 5, full = true) { flash = { text, team, full }; seconds = time; shown = ''; },
    dispose() { texture.dispose(); clockTexture.dispose(); live?.dispose(); cut?.dispose(); for (const m of [screens, lights]) { m.geometry.dispose(); m.material.dispose(); } },
  };
  return api;
}
