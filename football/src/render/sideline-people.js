// The people beside the field, as people: the same bodies, faces, cloth and light as the players (athlete.js), each with a
// job. Coaches with headset and call sheet pace and point, trainers carry water, men on the bench follow the ball with their
// eyes, photographers kneel behind long lenses. Nobody here is simulated: a job is a list of postures, a posture is a handful
// of numbers (where hips, hands and feet go), and the bones are worked out from them.
import * as THREE from 'three';
import { B, N, OFFSET, PARENT, REST, REF_HEIGHT, makeWorldPose } from '../anim/skeleton.js';
import { ARM, LEG, solveLimb } from '../anim/ik.js';
import { angleDiff, clamp, damp, qAxis, qCopy, qMul, qRot, smoothstep } from '../core/math.js';
import { FIELD, YD, lane } from '../core/units.js';
import { AthleteRenderer } from './athlete.js';
import { SLOT } from './athlete-look.js';
import { PROPS, propGeometry } from './sideline-props.js';

const HALF_PI = Math.PI / 2, X = FIELD.HALF_W, TEN = 10 * YD;
const HOW_MANY = { low: 10, medium: 22, high: 46, ultra: 52 };

// ---- postures ---------------------------------------------------------------------------------------------------
// Metres for a man of 1.88 m in his own frame: x to his left, y up, z ahead. Hands hang from the chest: they are given for a
// man who stands straight and move with the trunk (knee: true keeps them where they are). Elbows point along e.
const HANGL = [0.27, 0.79, 0.04], HANGR = [-0.27, 0.79, 0.04], DOWN = [0, -1, -0.5];
const BASE = { hip: [0, 0.985, 0], pitch: 0, lean: 0.03, twist: 0, side: 0, L: HANGL, R: HANGR, eL: [0.6, -0.2, -1], eR: [-0.6, -0.2, -1], rL: 1.2, rR: 1.2, cL: 0.45, cR: 0.45, fL: [0.13, 0, 0.03], fR: [-0.13, 0, -0.02], tL: 0.22, tR: -0.22, pL: 0, pR: 0, knee: 0, nod: 0 };
const P = {
  stand: {}, slouch: { hip: [0.045, 0.972, 0], side: 0.05, lean: 0.05, fR: [-0.17, 0, 0.09], tR: -0.5 }, wide: { hip: [0, 0.960, 0], fL: [0.20, 0, 0], fR: [-0.20, 0, 0.02], tL: 0.35, tR: -0.35 },
  hips: { L: [0.215, 1.03, 0.03], R: [-0.215, 1.03, 0.03], eL: [1, 0.1, -0.55], eR: [-1, 0.1, -0.55], rL: 2.3, rR: 2.3, cL: 0.7, cR: 0.7 },
  folded: { L: [-0.13, 1.235, 0.225], R: [0.12, 1.20, 0.255], eL: [0.7, -1, 0.1], eR: [-0.7, -1, 0.1], rL: 0.5, rR: 0.3, cL: 0.5, cR: 0.8, lean: -0.01 },
  sheet: { R: [-0.075, 1.24, 0.30], eR: [-0.8, -1, 0], rR: -0.9, cR: 0.8, nod: 0.32 }, mouth: { R: [-0.03, 1.57, 0.20], eR: [-0.7, -1, 0.2], rR: -0.6, cR: 0.8, L: [0.105, 1.62, 0.02], eL: [1, -0.6, 0.2], rL: -0.8, cL: 0.9 },
  talk: { L: [0.105, 1.62, 0.02], eL: [1, -0.6, 0.2], rL: -0.8, cL: 0.9, R: [-0.22, 0.95, 0.16], cR: 0.8 },
  point: { L: [0.13, 1.47, 0.62], eL: [0.6, -1, 0], rL: 0.2, cL: 0.75, lean: 0.10, twist: -0.18, fL: [0.12, 0, 0.20] }, wave: { L: [0.42, 1.78, 0.20], eL: [1, -0.4, 0], rL: -0.4, cL: 0.05, R: [-0.36, 1.45, 0.34], eR: [-1, -0.4, 0], rR: 0, cR: 0.05 },
  clap: { L: [0.03, 1.28, 0.33], R: [-0.03, 1.28, 0.33], eL: [1, -0.8, 0], eR: [-1, -0.8, 0], rL: 1.4, rR: 1.4, cL: 0.12, cR: 0.12 },
  drink: { R: [-0.035, 1.60, 0.155], eR: [-1, -0.35, 0.3], rR: 0.2, cR: 0.9, lean: -0.05, nod: -0.42 }, bottle: { R: [-0.17, 1.10, 0.27], cR: 0.9, rR: 1.2 }, pass: { R: [-0.08, 1.36, 0.50], eR: [-0.6, -1, 0], rR: 1.2, cR: 0.9, lean: 0.10 },
  towel: { L: [0.095, 1.30, 0.185], R: [-0.095, 1.30, 0.185], eL: [0.8, -1, -0.1], eR: [-0.8, -1, -0.1], rL: 0.3, rR: 0.3, cL: 0.95, cR: 0.95 }, helmet: { R: [-0.31, 0.80, 0.06], cR: 0.95 }, hugs: { R: [-0.10, 1.02, 0.24], eR: [-1, -0.6, 0], rR: 0.6, cR: 0.3 },
  knees: { hip: [0, 0.885, -0.15], pitch: 0.42, lean: 0.46, knee: 1, L: [0.17, 0.60, 0.13], R: [-0.17, 0.60, 0.13], eL: [1, 0, -0.4], eR: [-1, 0, -0.4], rL: 0.4, rR: 0.4, fL: [0.19, 0, 0.02], fR: [-0.19, 0, 0.02], cL: 0.3, cR: 0.3, nod: -0.5 },
  kneel: { hip: [0, 0.545, -0.02], lean: 0.10, fL: [0.13, 0, 0.36], fR: [-0.14, 0.02, -0.43], pR: 1.05, tR: 0, knee: 1, L: [0.12, 0.62, 0.36], R: [-0.10, 0.60, 0.30], eL: [1, 0, -0.5], eR: [-1, 0, -0.5], cL: 0.3, cR: 0.3, rL: 0.4, rR: 0.6 },
  squat: { hip: [0, 0.42, -0.16], pitch: 0.25, lean: 0.35, fL: [0.17, 0, 0.12], fR: [-0.17, 0.03, 0.02], pR: 0.35, tL: 0.4, tR: -0.4, L: [0.10, 1.12, 0.40], R: [-0.10, 1.14, 0.38], eL: [1, -0.6, 0], eR: [-1, -0.6, 0], rL: -0.7, rR: -0.7, cL: 0.7, cR: 0.7, nod: 0.2 },
  sit: { hip: [0, 0.555, 0], pitch: -0.04, lean: 0.14, fL: [0.17, 0, 0.46], fR: [-0.17, 0, 0.44], knee: 1, L: [0.17, 0.63, 0.36], R: [-0.17, 0.63, 0.36], eL: [1, 0, -0.6], eR: [-1, 0, -0.6], rL: 0.4, rR: 0.4 },
  sitLow: { hip: [0, 0.555, 0], pitch: 0.18, lean: 0.52, fL: [0.21, 0, 0.42], fR: [-0.21, 0, 0.40], knee: 1, L: [0.04, 0.62, 0.52], R: [-0.04, 0.60, 0.53], eL: [1, -0.1, -0.2], eR: [-1, -0.1, -0.2], rL: 0.9, rR: 0.9, cL: 0.7, cR: 0.7, nod: -0.30 },
  sitBack: { hip: [0, 0.555, 0.04], pitch: -0.18, lean: -0.05, fL: [0.24, 0, 0.60], fR: [-0.18, 0, 0.42], L: [0.40, 1.02, -0.16], eL: [1, 0, -0.6], rL: 1, knee: 1, R: [-0.18, 0.64, 0.30], eR: [-1, 0, -0.6] },
  lens: { hip: [0, 0.545, -0.02], lean: 0.12, fL: [0.13, 0, 0.36], fR: [-0.14, 0.02, -0.43], pR: 1.05, tR: 0, cam: 1, eL: [0.3, -1, 0], eR: [-1, -0.8, 0], cL: 0.6, cR: 0.7, rL: -1.2, rR: 0.8 },
  lensUp: { hip: [0, 0.93, 0], lean: 0.10, fL: [0.18, 0, 0.14], fR: [-0.18, 0, -0.08], cam: 1, eL: [0.3, -1, 0], eR: [-1, -0.8, 0], cL: 0.6, cR: 0.7, rL: -1.2, rR: 0.8 },
  lensDown: { hip: [0, 0.545, -0.02], lean: 0.16, fL: [0.13, 0, 0.36], fR: [-0.14, 0.02, -0.43], pR: 1.05, tR: 0, L: [0.06, 1.05, 0.30], R: [-0.10, 1.07, 0.27], eL: [0.6, -1, 0], eR: [-0.6, -1, 0], cL: 0.6, cR: 0.7, nod: 0.45 },
  tv: { hip: [0, 0.93, 0], fL: [0.17, 0, 0.16], fR: [-0.18, 0, -0.12], R: [-0.17, 1.58, 0.34], eR: [-1, -1, 0], rR: 0.6, cR: 0.9, L: [0.02, 1.52, 0.42], eL: [0.6, -1, 0], rL: -1, cL: 0.6 }, dish: { L: [0.21, 1.22, 0.33], R: [-0.21, 1.22, 0.33], eL: [0.8, -1, 0], eR: [-0.8, -1, 0], rL: 1.2, rR: 1.2, cL: 0.9, cR: 0.9 },
  pole: { R: [-0.06, 1.18, 0.30], eR: [-0.7, -1, 0], rR: 1.5, cR: 0.9, L: [0.05, 0.98, 0.31], eL: [0.7, -1, 0], rL: 1.5, cL: 0.9 }, behind: { L: [0.06, 0.93, -0.17], R: [-0.06, 0.95, -0.18], eL: [1, 0, -0.4], eR: [-1, 0, -0.4], rL: 0.4, rR: 0.4, hip: [0, 0.95, 0], fL: [0.17, 0, 0], fR: [-0.17, 0, 0] },
  under: { L: [-0.07, 1.06, 0.13], R: [0.05, 1.12, 0.13], eL: [0.5, -1, -0.3], eR: [-0.5, -1, -0.3], cL: 0.8, cR: 0.8 },
  crate: { R: [-0.30, 0.79, 0.04], cR: 0.95, side: 0.06 }, up: { L: [0.24, 2.05, 0.10], R: [-0.24, 2.05, 0.10], eL: [1, 0, 0.2], eR: [-1, 0, 0.2], rL: 0.4, rR: 0.4, cL: 0.5, cR: 0.5, lean: -0.08, nod: -0.1 }, fist: { R: [-0.30, 1.95, 0.22], eR: [-1, 0, 0.3], rR: 0.4, cR: 1, lean: 0.05 },
  head: { L: [0.10, 1.77, 0.02], R: [-0.10, 1.77, 0.02], eL: [1, 0.2, 0.2], eR: [-1, 0.2, 0.2], rL: 0.2, rR: 0.2, cL: 0.3, cR: 0.3, lean: -0.03 }, flagL: { R: [-0.16, 1.42, 0.30], L: [-0.03, 1.02, 0.28], eR: [-0.8, -1, 0], eL: [0.8, -1, 0], rR: 1.0, rL: 0.8, cL: 1, cR: 1, side: 0.10, twist: 0.35 }, flagR: { R: [-0.40, 1.46, 0.26], L: [-0.20, 1.04, 0.28], eR: [-0.8, -1, 0], eL: [0.8, -1, 0], rR: 1.0, rL: 0.8, cL: 1, cR: 1, side: -0.14, twist: -0.35 },
};
const KEYS = Object.keys(BASE), WIDE = KEYS.map((k) => (Array.isArray(BASE[k]) ? 3 : 1)), SIZE = WIDE.reduce((a, b) => a + b, 0), AT = {}; KEYS.reduce((o, k, i) => { AT[k] = o; return o + WIDE[i]; }, 0);
const flat = (...parts) => { const q = Object.assign({ cam: 0 }, BASE, ...parts), a = new Float32Array(SIZE + 1); KEYS.forEach((k, i) => { if (WIDE[i] === 3) a.set(q[k], AT[k]); else a[AT[k]] = q[k]; }); a[SIZE] = q.cam || 0; return a; };
const mix = {}; const posture = (name) => (mix[name] ||= flat(...name.split('+').map((n) => P[n])));

// ---- jobs ---------------------------------------------------------------------------------------------------------
// does: postures he changes between; every: how long he keeps one, seconds; walk: how far he paces along the line, metres
const JOBS = {
  head: { does: ['sheet', 'folded', 'mouth+wide', 'hips', 'point', 'sheet+slouch', 'wave'], every: 5, walk: 6, sheet: 1, headset: 1, gear: ['sheet'] },
  coach: { does: ['folded', 'mouth', 'sheet', 'hips+slouch', 'point', 'clap', 'folded+wide'], every: 7, walk: 2.5, headset: 1 },
  tablet: { does: ['squat'], every: 9, headset: 1, gear: ['tablet'] },
  trainer: { does: ['crate', 'crate+slouch', 'crate+wide'], every: 7, walk: 5, gear: ['crate', 'towel'] }, water: { does: ['bottle', 'pass', 'bottle+slouch'], every: 6, walk: 3, gear: ['bottle'] },
  idle: { does: ['hips', 'slouch', 'folded', 'hips+slouch', 'knees', 'clap'], every: 8 }, helmet: { does: ['helmet', 'helmet+slouch', 'helmet+wide'], every: 8, gear: ['helmet'] }, towel: { does: ['towel', 'towel+slouch', 'hips'], every: 7, gear: ['towel'] }, drink: { does: ['bottle', 'drink', 'bottle+slouch', 'drink+wide'], every: 4, gear: ['bottle'] }, cape: { does: ['under', 'under+slouch', 'under+wide'], every: 9, gear: ['cape'] }, knee: { does: ['kneel'], every: 9 },
  sit: { does: ['sit', 'sitLow', 'sitBack', 'sitLow'], every: 8, seat: 1 }, sitTowel: { does: ['sitLow', 'sit'], every: 9, seat: 1, gear: ['towel'] },
  photo: { does: ['lens', 'lens', 'lensDown', 'lens'], every: 5, gear: ['camera'] }, photoUp: { does: ['lensUp'], every: 9, gear: ['camera'] }, tv: { does: ['tv', 'tv+wide'], every: 9, gear: ['tv'] }, dish: { does: ['dish', 'dish+wide'], every: 9, gear: ['dish'], follow: 1 },
  guard: { does: ['behind', 'folded+wide', 'behind+slouch', 'hips'], every: 14, watch: 'stands' }, police: { does: ['hips', 'folded+wide', 'behind'], every: 15, watch: 'stands', gear: ['belt'] }, ball: { does: ['hugs', 'hugs+slouch'], every: 9, gear: ['ball'] }, chain: { does: ['pole', 'pole+slouch'], every: 9 },
  flag: { does: ['flagL', 'flagR'], every: 1.1, gear: ['flag'], beat: 1 }, mascot: { does: ['wave', 'hips+wide', 'clap', 'fist', 'up+wide'], every: 3, walk: 5, gear: ['mascot', 'face'] },
};
const GLAD = ['up', 'fist', 'clap', 'up+wide'], SORRY = ['head', 'hips+slouch', 'knees', 'head+wide'];
const KEEPS = new Set(['photo', 'photoUp', 'tv', 'dish', 'guard', 'police', 'chain', 'tablet', 'flag', 'cape']);

// who stands where: [importance, job, metres outside the sideline, along the field, what he wears]. Both teams get these.
const TEAM_SIDE = [
  [0, 'head', 3.1, 2.4], [0, 'coach', 3.7, -8.2], [1, 'sitTowel', 8.72, -6.5, 'kit'], [1, 'trainer', 5.7, 6.2, 'staff'], [1, 'helmet', 5.9, -3.4, 'kit'], [2, 'coach', 5.2, 9.7], [2, 'sit', 8.72, -4.9, 'kit'], [2, 'cape', 6.4, 0.6, 'kit'],
  [2, 'towel', 6.1, -12.0, 'kit'], [3, 'tablet', 7.45, -5.7], [3, 'drink', 6.6, 3.9, 'kit'], [3, 'sitTowel', 8.72, 8.2, 'kit'], [3, 'knee', 4.0, 12.9, 'kit'], [3, 'sit', 8.72, 10.1, 'kit'], [3, 'idle', 5.8, 13.8, 'kit'], [4, 'water', 5.2, -15.4, 'staff'], [4, 'idle', 6.6, -9.4, 'kit'], [4, 'sitTowel', 8.72, 17.0, 'kit'], [4, 'helmet', 6.3, 17.6, 'kit'], [4, 'cape', 6.9, -17.2, 'kit'], [4, 'sit', 8.72, -14.8, 'kit'],
];

/** Whoever sits down sits on a bench (sideline.js puts one every 8.6 metres). */
const place = (job, z) => { if (!JOBS[job].seat) return z; const b = Math.round((z - 0.4) / 8.6) * 8.6 + 0.4; return b + clamp(z - b, -2.8, 2.8); };
export function sidelinePeople(home, away) {
  const out = []; let k = 77; const rnd = () => { k = (k * 48271) % 2147483647; return k / 2147483647; };
  const add = (o) => out.push({ team: null, wears: 'staff', height: 1.72 + rnd() * 0.18, bulk: 0.22 + rnd() * 0.42, skin: rnd(), seed: rnd(), ...o });
  for (const [i, team] of [home, away].entries()) { const s = i ? 1 : -1; for (const [rank, job, off, z, wears = 'coach'] of TEAM_SIDE) { const kit = wears === 'kit', big = kit && rnd() < 0.45; add({ rank, job, team, side: i, x: s * (X + off), z: place(job, (i ? -0.93 : 1) * z + (rnd() - 0.5) * 0.5), yaw: -s * HALF_PI + (JOBS[job].seat ? 0 : (rnd() - 0.5) * 0.5), wears, ...(job === 'tablet' && { yaw: s * HALF_PI }), ...(kit && { height: big ? 1.92 + rnd() * 0.08 : 1.80 + rnd() * 0.1, bulk: big ? 0.72 + rnd() * 0.28 : 0.3 + rnd() * 0.2, number: 10 + Math.floor(rnd() * 88) }) }); } }
  for (const e of [1, -1]) for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) add({ rank: i + 1, job: i === 1 && s > 0 ? 'tv' : i === 2 ? 'photoUp' : 'photo', x: s * (5.6 + i * 3.1 + rnd()), z: e * (FIELD.END_Z + 3.3 + rnd() * 0.7), yaw: e > 0 ? Math.PI : 0, wears: 'press' });
    add({ rank: 2, job: s * e > 0 ? 'guard' : 'police', x: s * 17, z: e * 61.6, yaw: e > 0 ? 0 : Math.PI, wears: s * e > 0 ? 'guard' : 'police' });
    add({ rank: 3, job: 'photo', x: s * (X + 2.7), z: e * 24.5 + s * 1.3, yaw: -s * HALF_PI, wears: 'press' });
  }
  for (let i = 0; i < 4; i++) add({ rank: 3, job: 'flag', x: (i - 1.5) * 3.4 + (i > 1 ? 14 : -14), z: FIELD.END_Z + 5.4, yaw: Math.PI, wears: 'flag', team: home, bulk: 0.25 + rnd() * 0.15 });   // they run the length of the end line with it after a score
  add({ rank: 3, job: 'mascot', x: -19.5, z: FIELD.END_Z + 3.4, yaw: Math.PI * 0.9, wears: 'mascot', height: 1.86, bulk: 0.8, team: home });
  for (const s of [-1, 1]) { add({ rank: 2, job: 'ball', x: s * (X + 2.55), z: s * 6.9, yaw: -s * HALF_PI, wears: 'ball', height: 1.70, bulk: 0.15, chain: s < 0 ? 'box' : 'line' }); add({ rank: 3, job: 'dish', x: s * (X + 2.9), z: -s * 15.5, yaw: -s * HALF_PI, wears: 'press', follow: true }); }
  const post = X + FIELD.BORDER + 0.5;
  for (const [x, z, chain] of [[-post, 0, 'box'], [post, -TEN / 2, 'line'], [post, TEN / 2, 'line']]) add({ rank: 0, job: 'chain', x: x + Math.sign(x) * 0.33, z, yaw: x > 0 ? -HALF_PI : HALF_PI, wears: 'chain', chain });
  return out.sort((a, b) => a.rank - b.rank);
}

// ---- clothes --------------------------------------------------------------------------------------------------------
const col = new THREE.Color();
/** The athlete look of a coach, repainted: what the look table does not know is written into its rows directly. */
function dress(people, i, m, home, kits) {
  const t = m.team || home, c = t.colors, s = m.seed;
  if (m.wears === 'kit') { people.setLook(i, { kind: 'player', team: t, kit: kits[m.side], number: m.number, pos: m.bulk > 0.6 ? 'G' : 'WR', height: m.height, bulk: m.bulk, skin: m.skin, helmet: !!m.helmet, sleeves: s < 0.3 ? 1 : 0, towel: s > 0.7 }); return; }
  people.setLook(i, { kind: 'coach', team: t, height: m.height, bulk: m.bulk, skin: m.skin, cap: m.wears !== 'mascot' && !(m.wears === 'press' && s < 0.25), headset: !!JOBS[m.job].headset });
  const d = people.looks.data, at = (slot) => (i * SLOTS_ROW + slot) * 4, put = (slot, h) => { col.set(h); d[at(slot)] = col.r; d[at(slot) + 1] = col.g; d[at(slot) + 2] = col.b; };
  const suit = (top, trousers, cap, trim, long, mark = false, shoe = '#17181a') => {
    put(SLOT.jersey, top); put(SLOT.yoke, trim); put(SLOT.collar, trim); put(SLOT.number, top); put(SLOT.outline, top); put(SLOT.sleeve0, top); put(SLOT.pants, trousers); put(SLOT.pants0, trim); put(SLOT.shell, cap); put(SLOT.shellA, trim); put(SLOT.shoe, shoe);
    put(SLOT.under, top); d[at(SLOT.gear)] = d[at(SLOT.gear) + 1] = long ? 1 : 0; if (!mark) d.fill(0, at(SLOT.logo), at(SLOT.logo) + 4);
  };
  if (m.wears === 'coach') suit([c.primary, c.dark, '#b9bcc0', c.primary, '#24272c'][Math.floor(s * 5)], ['#1d2026', '#8f7a5c', '#2b2e34'][Math.floor(s * 17) % 3], s < 0.5 ? c.primary : c.dark, c.secondary, s > 0.35, true, s < 0.5 ? '#c9cac8' : '#222427');
  else if (m.wears === 'staff') suit(s < 0.5 ? '#2a2d33' : c.primary, '#8f7a5c', c.dark, c.secondary, false, true, '#b9bab8');
  else if (m.wears === 'press') suit(['#24272d', '#3c4756', '#4b4437', '#5b5e62'][Math.floor(s * 4)], ['#262a31', '#5d5544', '#2b3a52'][Math.floor(s * 11) % 3], '#1b1d21', '#33373d', s > 0.4);
  else if (m.wears === 'guard') suit('#8d981f', '#1c1f24', '#1c1f24', '#8b9096', true); else if (m.wears === 'police') suit('#141b2c', '#10131b', '#0d111b', '#39435c', true);
  else if (m.wears === 'chain') suit('#c9cbcb', '#14161a', '#15171a', '#d2571f', false); else if (m.wears === 'ball') suit(c.primary, '#1b1e23', c.dark, c.secondary, false, true, '#c9cac8');
  else if (m.wears === 'flag') suit(c.primary, '#1d2026', c.dark, c.secondary, true, true, '#c9cac8'); else suit(c.accent, c.accent, c.accent, c.secondary, true, false, c.secondary);
  people.looks.texture.needsUpdate = true;
}
let SLOTS_ROW = 0;

// ---- bones ---------------------------------------------------------------------------------------------------------
const q = new Float64Array(24), v = new Float64Array(12), SPINE = [B.spine1, B.spine2, B.chest], side = [{ clav: B.clavicleL, arm: B.upperArmL, fore: B.forearmL, hand: B.handL, fingers: [B.fingersL, B.fingers2L], thumb: B.thumbL, hip: B.thighL, shin: B.shinL, foot: B.footL, toe: B.toeL }, { clav: B.clavicleR, arm: B.upperArmR, fore: B.forearmR, hand: B.handR, fingers: [B.fingersR, B.fingers2R], thumb: B.thumbR, hip: B.thighR, shin: B.shinR, foot: B.footR, toe: B.toeR }];
function hang(W, i) { const p = PARENT[i] * 3, s = W.scale; qRot(W.p, i * 3, W.q, PARENT[i] * 4, OFFSET[i * 3] * s, OFFSET[i * 3 + 1] * s, OFFSET[i * 3 + 2] * s); W.p[i * 3] += W.p[p]; W.p[i * 3 + 1] += W.p[p + 1]; W.p[i * 3 + 2] += W.p[p + 2]; }
function turn(W, i, yaw, pitch, roll) { qAxis(q, 0, 0, 1, 0, yaw); qAxis(q, 4, 1, 0, 0, pitch); qMul(q, 8, q, 0, q, 4); qAxis(q, 4, 0, 0, 1, roll); qMul(q, 0, q, 8, q, 4); if (PARENT[i] < 0) qCopy(W.q, 0, q, 0); else qMul(W.q, i * 4, W.q, PARENT[i] * 4, q, 0); }

/** From his numbers to his bones, in the world. */
function bend(m) {
  const { W, now: a, scale: s } = m, cy = Math.cos(m.yaw), sy = Math.sin(m.yaw), at = (k) => a[AT[k]], p = W.p, breath = Math.sin(m.t * 1.7 + m.seed * 9) * 0.012, sway = m.job.seat ? 0 : Math.sin(m.t * 0.55 + m.seed * 20) * 0.018 + Math.sin(m.t * 1.13 + m.seed * 7) * 0.008;
  const world = (o, x, y, z) => { v[o] = m.x + (x * cy + z * sy) * s; v[o + 1] = y * s; v[o + 2] = m.z + (z * cy - x * sy) * s; }, h = AT.hip;
  const stride = m.pace, walk = Math.min(1, stride / 0.5), run = clamp((stride - 1.6) / 3, 0, 1), ph = m.phase; W.scale = s;
  world(0, a[h] + sway, a[h + 1] - walk * (0.02 + 0.012 * Math.cos(ph * 2)) + m.hop, a[h + 2]); p[0] = v[0]; p[1] = v[1]; p[2] = v[2];
  turn(W, 0, m.yaw, at('pitch') + walk * 0.03 + run * 0.14, at('side') * -0.4 + Math.sin(ph) * walk * 0.04);
  for (const i of SPINE) { turn(W, i, at('twist') / 3 - Math.sin(ph) * walk * 0.04, at('lean') / 3 + breath / 3, at('side') / 3); hang(W, i); }
  // the head goes to what he watches, as far as a neck allows, and never quite in one piece
  const hx = m.see[0] - p[0], hy = m.see[1] - p[1] - 0.65 * s, hz = m.see[2] - p[2], look = clamp(angleDiff(Math.atan2(hx, hz), m.yaw + at('twist')), -1.25, 1.25), level = clamp(-Math.atan2(hy, Math.hypot(hx, hz)), -0.5, 0.6), nod = at('nod'), free = 1 - Math.min(1, Math.max(0, nod) * 2.4) * 0.75;
  m.gaze = damp(m.gaze, look * free, 5, m.dt); m.tip = damp(m.tip, level * free * 0.6 + nod - (at('pitch') + at('lean')) * 0.75, 5, m.dt);
  turn(W, B.neck, m.gaze * 0.4, m.tip * 0.4, 0); hang(W, B.neck); turn(W, B.head, m.gaze * 0.6, m.tip * 0.6, m.gaze * -0.06); hang(W, B.head);
  const chest = B.chest * 3, onKnees = at('knee'), lens = a[SIZE];
  for (let k = 0; k < 2; k++) {
    const S = side[k], w = k ? -1 : 1, hand = AT[k ? 'R' : 'L'], pole = AT[k ? 'eR' : 'eL'], swing = Math.sin(ph) * walk * w * (0.16 + 0.12 * run);
    // shoulders come up with the arms
    turn(W, S.clav, 0, 0, w * smoothstep(1.4, 2.0, a[hand + 1]) * 0.45); hang(W, S.clav); hang(W, S.arm);
    let tx, ty, tz;
    if (onKnees > 0.001) { world(3, a[hand], a[hand + 1], a[hand + 2]); }
    qRot(v, 6, W.q, B.chest * 4, (a[hand] - REST[chest]) * s, (a[hand + 1] - REST[chest + 1]) * s, (a[hand + 2] + swing - REST[chest + 2]) * s); tx = p[chest] + v[6]; ty = p[chest + 1] + v[7]; tz = p[chest + 2] + v[8];
    if (onKnees > 0.001) { tx += (v[3] - tx) * onKnees; ty += (v[4] - ty) * onKnees; tz += (v[5] - tz) * onKnees; }
    if (lens > 0.001) { const H = B.head * 3; qRot(v, 6, W.q, B.head * 4, (k ? -0.075 : 0.015) * s, (k ? 0.05 : 0.02) * s, (k ? 0.20 : 0.40) * s); tx += (p[H] + v[6] - tx) * lens; ty += (p[H + 1] + v[7] - ty) * lens; tz += (p[H + 2] + v[8] - tz) * lens; }
    if (m.holds) { tx = m.holds[k * 3]; ty = m.holds[k * 3 + 1]; tz = m.holds[k * 3 + 2]; }
    qRot(v, 6, W.q, B.chest * 4, a[pole], a[pole + 1], a[pole + 2]); solveLimb(W, ARM[k], tx, ty, tz, v[6], v[7], v[8], 0.97);
    qAxis(q, 0, 1, 0, 0, a[AT[k ? 'rR' : 'rL']] - 0.6); qMul(W.q, S.hand * 4, W.q, S.fore * 4, q, 0);
    const curl = a[AT[k ? 'cR' : 'cL']]; for (const [n, i] of S.fingers.entries()) { hang(W, i); qAxis(q, 0, 0, 0, 1, -w * curl * (n ? 1.7 : 1.25)); qMul(W.q, i * 4, W.q, PARENT[i] * 4, q, 0); }
    hang(W, S.thumb); qAxis(q, 0, 0, 1, 0, w * curl * 0.5); qMul(W.q, S.thumb * 4, W.q, S.hand * 4, q, 0);
    // legs: planted, or in turn when he walks
    const f = AT[k ? 'fR' : 'fL'], c = ph + (k ? Math.PI : 0), step = Math.sin(c) * walk, lift = Math.max(0, Math.cos(c)) * walk, reach = 0.17 + 0.10 * Math.min(1, stride) + 0.22 * run, out = a[AT[k ? 'tR' : 'tL']], roll = a[AT[k ? 'pR' : 'pL']] + walk * (Math.max(0, -Math.sin(c)) * 0.45 - Math.max(0, Math.sin(c)) * 0.22);
    hang(W, S.hip); const fx = a[f] * (1 - walk * 0.35), fz = a[f + 2] * (1 - walk) + step * reach; world(3, fx, 0.083 + a[f + 1] + lift * (0.07 + 0.22 * run) + Math.max(0, roll) * 0.10 + m.hop, fz);
    qAxis(q, 0, 0, 1, 0, out * 0.8); qRot(v, 6, W.q, 0, Math.sin(out * 0.8) + w * ((a[h + 1] < 0.7 ? 0.25 : 0)), a[h + 1] < 0.7 ? 0.5 : 0, Math.cos(out * 0.8)); solveLimb(W, LEG[k], v[3], v[4], v[5], v[6], v[7], v[8], 0.985);
    qAxis(q, 0, 0, 1, 0, m.yaw + out); qAxis(q, 4, 1, 0, 0, roll); qMul(W.q, S.foot * 4, q, 0, q, 4); hang(W, S.toe); qAxis(q, 4, 1, 0, 0, Math.max(0, roll) * -0.8); qMul(W.q, S.toe * 4, W.q, S.foot * 4, q, 4);
  }
}

// ---- everybody together ----------------------------------------------------------------------------------------------
/** athletes: the renderer of the players, whose bodies and pictures are shared. kits: what both teams wear today. spare: rows for men who sit for a photograph. */
export function createSidelinePeople({ athletes, home, away, quality, scene, kits = ['home', 'away'], spare = 0 }) {
  const list = sidelinePeople(home, away).slice(0, HOW_MANY[quality] ?? 50), people = new AthleteRenderer(athletes.assets, { max: list.length + spare, quality: quality === 'ultra' ? 'high' : quality }); people.group.name = 'sideline people'; SLOTS_ROW = people.looks.data.length / people.looks.texture.image.height / 4;
  const rnd = (() => { let k = 4211; return () => { k = (k * 48271) % 2147483647; return k / 2147483647; }; })();
  const props = new THREE.BatchedMesh(list.reduce((n, m) => n + (JOBS[m.job].gear?.length || 0), 0) + 1, ...propGeometry.size(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, side: THREE.DoubleSide })); props.name = 'sideline gear'; props.frustumCulled = false; props.castShadow = props.receiveShadow = true;
  const shapes = Object.fromEntries(Object.entries(PROPS).map(([k]) => [k, props.addGeometry(propGeometry(k))])), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  const men = list.map((m, i) => {
    const job = JOBS[m.job], first = posture(job.does[Math.floor(m.seed * job.does.length)]); dress(people, i, m, home, kits);
    const o = { ...m, i, name: m.job, job, scale: m.height / REF_HEIGHT, W: makeWorldPose(), now: first.slice(), aim: first, t: m.seed * 50, until: m.seed * job.every, home: { x: m.x, z: m.z, yaw: m.yaw }, goal: 0, along: 0, pace: 0, phase: m.seed * 6, hop: 0, gaze: 0, tip: 0, dt: 0, see: [0, 1, 0], mood: 0, moodT: 0, gear: [] };
    for (const g of job.gear || []) { const id = props.addInstance(shapes[g]), p = PROPS[g], c = m.team?.colors; props.setColorAt(id, col.set(p.color?.(c || home.colors, m) || '#ffffff')); o.gear.push({ id, bone: B[p.bone], at: new THREE.Matrix4().compose(new THREE.Vector3(...(p.at || [0, 0, 0])), new THREE.Quaternion().setFromEuler(new THREE.Euler(...(p.turn || [0, 0, 0]))), p.pads && m.wears === 'kit' ? new THREE.Vector3(...p.pads) : one).premultiply(new THREE.Matrix4().makeTranslation(...(p.pads && m.wears === 'kit' ? p.over : [0, 0, 0]))) }); }
    people.setVisible(i, true); return o;
  });
  scene.add(people.group); scene.add(props);
  const frustum = new THREE.Frustum(), ball = new THREE.Vector3(), sphere = new THREE.Sphere(new THREE.Vector3(), 3); const chain = { box: 0, line: 0 };

  function think(m, dt, focus) {
    const { job } = m; m.t += dt; m.dt = dt; m.until -= dt; m.moodT -= dt;
    const glad = m.moodT > 0 && !KEEPS.has(m.name) ? m.mood : 0;
    if (glad) { if (!m.felt) { m.felt = true; const l = glad > 0 ? GLAD : SORRY; m.aim = m.job.seat && glad < 0 ? posture('sitLow') : posture(l[Math.floor(rnd() * l.length)]); } } else if (m.felt) { m.felt = false; m.until = 0; }
    if (!glad && m.until <= 0) { const l = job.does; m.turn = (m.turn || 0) + 1; m.aim = posture(l[job.beat ? m.turn % l.length : Math.floor(rnd() * l.length)]); m.until = job.beat ? job.every * (0.9 + m.seed * 0.2) * (m.moodT > 0 ? 0.6 : 1) : job.every * (0.6 + rnd() * 0.9); if (job.walk && rnd() < 0.6) m.goal = (rnd() * 2 - 1) * job.walk; }
    const k = 1 - Math.exp(-(glad ? 9 : job.beat ? 5 : 4.5) * dt); for (let i = 0; i <= SIZE; i++) m.now[i] += (m.aim[i] - m.now[i]) * k;
    m.hop = glad > 0 && !job.seat ? Math.abs(Math.sin(m.t * 6.5 + m.seed * 5)) * 0.16 * Math.min(1, m.moodT) : 0;
    // where he is going, and what he looks at
    // (beside the field he goes along the sideline, behind the end line along that)
    const ends = Math.abs(m.home.z) > FIELD.END_Z, goal = m.chain ? chain[m.chain] : job.follow ? clamp(focus.z + m.home.z * 0.35, -40, 40) - m.home.z : job.beat && m.moodT > 0 && m.mood > 0 ? -m.home.x * 2 : m.goal, way = goal - m.along, want = Math.abs(way) < (job.walk && m.pace < 0.05 ? 0.5 : 0.06) ? 0 : Math.sign(way) * Math.min(Math.abs(way) * 1.6 + 0.2, m.chain || job.beat ? 5.5 : job.follow ? 3.4 : 1.15);
    const going = damp(m.going || 0, want, 6, dt); m.going = going; m.along += going * dt; m[ends ? 'x' : 'z'] = m.home[ends ? 'x' : 'z'] + m.along; m.pace = Math.abs(going); if (!ends && !m.chain) { m.back = damp(m.back || 0, 1 - smoothstep(1.4, 4.6, Math.hypot(focus.x - m.home.x, focus.z - m.z)), 5, dt); m.aside = damp(m.aside || 0, lane(focus.x, focus.z, m.home.x, m.home.z + m.along), 7, dt); m.z += m.aside; m.x = m.home.x + Math.sign(m.home.x) * m.back * 1.6 * (1 - Math.min(1, Math.abs(m.aside))); }      // here comes the ball carrier: back!
    m.phase += dt * (m.pace > 0.03 ? 3.4 + m.pace * 2.2 : 0);
    const ballYaw = Math.atan2(focus.x - m.x, focus.z - m.z), rest = m.home.yaw, facing = m.pace > 0.45 ? (going > 0 ? 0 : Math.PI) + (ends ? HALF_PI : 0) : job.watch || job.seat || m.name === 'tablet' || job.beat ? rest : rest + clamp(angleDiff(ballYaw, rest), -1.2, 1.2) * (m.name.startsWith('photo') || m.name === 'tv' || m.name === 'dish' ? 1 : 0.7);
    m.yaw += angleDiff(facing, m.yaw) * (1 - Math.exp(-4 * dt));
    if (job.watch || m.name === 'tablet') { m.see[0] = m.x + Math.sin(rest + Math.sin(m.t * 0.21 + m.seed * 9) * 0.8) * 8; m.see[1] = job.watch ? 4 : 1; m.see[2] = m.z + Math.cos(rest + Math.sin(m.t * 0.21 + m.seed * 9) * 0.8) * 8; } else { m.see[0] = focus.x; m.see[1] = 1.2; m.see[2] = focus.z; }
  }
  return {
    group: people.group, props, count: list.length, men,
    /** The chain crew carries what the sideline draws: metres up the field for the down box and for the chain. */
    walk(box, line) { chain.box = box; chain.line = line; },
    /** What both teams wear from now on. */
    dress(next) { kits = next; for (const m of men) if (m.wears === 'kit') dress(people, m.i, m, home, kits); },
    /** For photographs (sideline-squad.js): man k of the spare rows stands still in a posture. fresh: he puts his clothes on. */
    sit(k, m, name, fresh) {
      const i = list.length + k, team = m.side ? away : home; if (fresh) dress(people, i, { ...m, team }, home, kits); people.setVisible(i, true);
      const o = { ...m, job: JOBS[m.job], scale: m.height / REF_HEIGHT, W: makeWorldPose(), now: posture(name), t: m.seed * 50, pace: 0, phase: 0, hop: 0, gaze: 0, tip: 0, dt: 9, see: [m.x * 0.4, 1.2, m.z + (m.seed - 0.5) * 16] }; bend(o); people.setPose(i, o.W);
    },
    pose(lens) { for (const m of men) people.setVisible(m.i, false); people.update(lens); },
    leave() { for (let i = list.length; i < people.max; i++) people.setVisible(i, false); },
    /** good: +1 for a moment of the home team, -1 for the visitors. */
    react(kind, good = 1) {
      const long = { touchdown: 6, turnover: 4.5, sack: 2.8, bigplay: 2.6, score: 3.5 }[kind] || (kind === 'groan' ? 2 : 0); if (!long) return; if (kind === 'groan') good = -good;
      for (const m of men) if (m.team && rnd() < (kind === 'touchdown' ? 0.95 : 0.7)) { m.mood = (m.side ? -good : good); m.moodT = long * (0.6 + rnd() * 0.5); m.felt = false; }
    },
    update(dt, { camera, focus }) {
      frustum.setFromProjectionMatrix(M.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)); ball.set(focus.x, 1.2, focus.z);
      for (const m of men) {
        think(m, dt, focus); sphere.center.set(m.x, 1, m.z); const seen = m.fresh !== true || frustum.intersectsSphere(sphere); people.setVisible(m.i, seen); for (const g of m.gear) props.setVisibleAt(g.id, seen); if (!seen) continue; m.fresh = true;
        if (m.name === 'chain') { const x = m.home.x - Math.sign(m.home.x) * 0.33, z = m.z; m.holds ||= new Float32Array(6); m.holds.set([x, 1.02, z, x, 1.26, z]); }
        bend(m); people.setPose(m.i, m.W);
        for (const g of m.gear) { const p = m.W.p, r = m.W.q, b = g.bone; M.compose(V.set(p[b * 3], p[b * 3 + 1], p[b * 3 + 2]), Q.set(r[b * 4], r[b * 4 + 1], r[b * 4 + 2], r[b * 4 + 3]), one).multiply(g.at); props.setMatrixAt(g.id, M.scale(V.setScalar(m.scale))); }
      }
      people.update(camera, ball);
    },
    dispose() { people.dispose(); props.removeFromParent(); props.geometry.dispose(); props.material.dispose(); props.dispose(); },
  };
}
