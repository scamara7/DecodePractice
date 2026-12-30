// Builds assets/anim/motion.bin (and .json, the same bytes for the page): every gait, stance, pose and action in one file.
//
//   MOTION_CACHE=<folder with the downloaded clips> node tools/motion/build.mjs [output]
//
// The clips are only needed for the captured gaits (fetch.mjs gets the ones that are missing); everything else is
// written by hand in author/. Prints what went in and how large it is.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { makePose } from '../../src/anim/skeleton.js';
import { FRAME, encodeLibrary } from '../../src/anim/library.js';
import { readSkeletonGlb } from './glb.mjs';
import { retarget } from './retarget.mjs';
import { fetchClips } from './fetch.mjs';
import { buildGaits, GAIT_CLIPS } from './gaits.mjs';
import { poseToFrame, alignSigns } from './frames.mjs';
import { solve, keyed, BALL_Y } from './rig.mjs';
import { STANCES } from './author/stances.mjs';
import { ACTIONS_AUTHORED, POSES } from './author/actions.mjs';
import { CONTACT_POSES } from './author/contact.mjs';

const FPS = 30;
const here = path.dirname(fileURLToPath(import.meta.url));
const out = process.argv[2] || path.join(here, '../../assets/anim/motion.bin');

const meta = { version: 1, fps: FPS, gaits: {}, poses: {}, actions: {} }, chunks = []; let frames = 0;
const add = (data) => { const at = frames; chunks.push(data); frames += data.length / FRAME; return at; };
const pose = makePose();
/** A foot counts as planted when its ball is on the turf. */
const frameOf = (spec, data, k) => poseToFrame(solve(spec, pose), [+(spec.FL.at[1] < BALL_Y + 0.012), +(spec.FR.at[1] < BALL_Y + 0.012)], spec.curl, data, k * FRAME);

const clips = new Map();
for (const [id, file] of await fetchClips(GAIT_CLIPS)) clips.set(id, retarget(readSkeletonGlb(await readFile(file)), id.split(':')[0]));
for (const g of buildGaits(clips)) meta.gaits[g.name] = { at: add(g.data), n: g.data.length / FRAME, family: g.family, speed: +g.speed.toFixed(3), stride: +g.stride.toFixed(4), duty: +g.duty.toFixed(3), neutral: g.neutral.map((n) => n.map((v) => +v.toFixed(4))) };

for (const [name, spec] of [...Object.entries(STANCES), ...Object.entries({ ...POSES, ...CONTACT_POSES })]) { const d = new Float32Array(FRAME); frameOf(spec, d, 0); meta.poses[name] = add(d); }

const curve = (keys, t) => { let i = 0; while (i < keys.length - 2 && t > keys[i + 1][0]) i++; const [a, b] = [keys[i], keys[i + 1]]; return a[1] + (b[1] - a[1]) * Math.max(0, Math.min(1, (t - a[0]) / (b[0] - a[0]))); };
for (const [name, a] of Object.entries(ACTIONS_AUTHORED)) {
  const m = keyed(a.keys, { base: a.base }), n = Math.round(m.dur * FPS) + 1, d = new Float32Array(n * FRAME);
  for (let f = 0; f < n; f++) frameOf(m.at(f / (n - 1) * m.dur), d, f);
  alignSigns(d, n);
  meta.actions[name] = { at: add(d), n, dur: m.dur, marks: a.marks, still: a.still, move: a.move, blend: a.blend, loop: a.loop, ends: a.ends, spin: a.spin, legs: a.legs && Array.from({ length: n }, (_, f) => +curve(a.legs, f / (n - 1) * m.dur).toFixed(3)) };
}

const data = new Float32Array(frames * FRAME); let o = 0; for (const c of chunks) { data.set(c, o); o += c.length; }
const bytes = encodeLibrary(meta, data);
await mkdir(path.dirname(out), { recursive: true }); await writeFile(out, bytes);
await writeFile(out.replace(/\.bin$/, '.json'), JSON.stringify({ bytes: Buffer.from(bytes).toString('base64') })); // the page is not served .bin files
console.log(`${out}: ${(bytes.length / 1024).toFixed(0)} KB, ${frames} frames, ${Object.keys(meta.gaits).length} gaits, ${Object.keys(meta.poses).length} poses, ${Object.keys(meta.actions).length} actions`);
// The durations and key moments, for src/anim/actions.js, which must be readable without loading anything.
const table = Object.entries(ACTIONS_AUTHORED).map(([name, a]) => `  ${name}: { dur: ${a.keys.at(-1)[0]}${Object.entries(a.marks).map(([k, v]) => `, ${k}: ${v}`).join('')} },`);
await writeFile(path.join(here, '../../src/anim/action-times.js'), `// Written by tools/motion/build.mjs from tools/motion/author/actions.mjs. Seconds.\nexport const TIMES = {\n${table.join('\n')}\n};\n`);
