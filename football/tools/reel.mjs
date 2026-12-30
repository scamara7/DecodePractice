// Finds the best moments in the games tools/play.mjs has scouted, and joins filmed clips to one film with sound.
//
//   node tools/play.mjs scout --seeds 1-8 --seconds 150 --show replay,card --json out/scout-%.json
//   node tools/reel.mjs pick out/scout-*.json                       the best moments of every kind, with seed and seconds
//   node tools/play.mjs film --seed 4 --from 31.2 --to 44 --show replay,card --out out/c1.mp4      one per clip, the same --show
//   node tools/audio/render.mjs out/c1.json out/c1.wav --lufs -16
//   node tools/reel.mjs join film.mp4 out/c1.mp4 out/c2.mp4 ...      hard cuts, the sound of each clip under its picture, a short fade where a clip ends
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';

const [mode, ...rest] = process.argv.slice(2);

/** One entry per play: when the cards came, the snap, the whistle, when the next cards came, and everything that happened between. */
function plays(d) {
  const out = []; let cur = null;
  for (const m of d.marks) {
    if (m.ph === 'playcall') { if (cur) { cur.end = m.at; out.push(cur); } cur = { seed: d.seed, cards: m.at, off: m.off === d.setup.user }; }
    else if (cur && m.ph === 'live') { cur.snap ??= m.at; cur.no = m.no; } else if (cur && m.ph === 'dead') { cur.dead ??= m.at; cur.score = m.score; } else if (cur && m.ph === 'replay') cur.replay ??= m.at;
  }
  if (cur?.dead) { cur.end = d.marks.at(-1).at + 2; out.push(cur); }
  for (const p of out) { const q = d.plays.find((x) => x.n === p.no) || {}; Object.assign(p, { call: q.call, why: q.why, yards: q.yards ?? 0, did: (q.did || '').replace(/\s+/g, ' ').trim() }); p.ev = d.events.filter((e) => e.at >= (p.snap ?? 1e9) && e.at <= (p.dead ?? 0) + 0.6); p.off = d.plays.find((x) => x.n === p.no)?.off === d.setup.user; }
  return out.filter((p) => p.snap && p.dead && p.call && p.call !== 'kickoff');
}
const KINDS = {
  'long throw, touchdown': (p) => (p.off && p.why === 'touchdown' && p.ev.some((e) => e.type === 'throw') ? 100 + p.yards : 0),
  'long throw': (p) => (p.off && p.ev.some((e) => e.type === 'throw') && p.ev.some((e) => e.type === 'catch') && p.yards > 18 ? p.yards : 0),
  'quick throw': (p) => (p.off && p.ev.some((e) => e.type === 'throw') && p.yards > 5 && p.yards < 19 && p.dead - p.snap < 6 ? 20 + p.yards + 12 * beats(p) : 0),
  run: (p) => (p.off && !p.ev.some((e) => e.type === 'throw') && p.yards > 7 ? p.yards + 14 * beats(p) + 10 * broke(p) : 0),
  'his big hit': (p) => (!p.off ? Math.max(0, ...p.ev.filter((e) => e.type === 'impact' && e.by === e.me).map((e) => 100 * (e.big || 0))) : 0),
  'big hit': (p) => Math.max(0, ...p.ev.filter((e) => e.type === 'impact').map((e) => 100 * (e.big || 0))),
  'ball won': (p) => (!p.off && p.ev.some((e) => /intercept|fumble|sack/.test(e.type)) ? 50 + (p.ev.some((e) => e.type === 'intercept') ? 40 : 0) + (p.ev.some((e) => e.type === 'sack' && e.by === e.me) ? 30 : 0) : 0),
};
const beats = (p) => p.ev.filter((e) => e.type === 'beat' && e.runner && e.by === e.me).length, broke = (p) => p.ev.filter((e) => e.type === 'breakTackle').length;

if (mode === 'pick') {
  const all = rest.flatMap((f) => plays(JSON.parse(fs.readFileSync(f, 'utf8'))));
  console.log(`${all.length} plays in ${rest.length} games`);
  for (const [k, f] of Object.entries(KINDS)) {
    console.log(`\n${k}`);
    for (const p of all.map((x) => ({ x, v: f(x) })).filter((o) => o.v > 0).sort((a, b) => b.v - a.v).slice(0, 6)) console.log(`  ${p.v.toFixed(0).padStart(4)}  seed ${p.x.seed}  cards ${p.x.cards.toFixed(1)} snap ${p.x.snap.toFixed(1)} whistle ${p.x.dead.toFixed(1)}${p.x.replay ? ` replay ${p.x.replay.toFixed(1)}` : ''} end ${p.x.end.toFixed(1)}  ${p.x.call} ${p.x.why} ${p.x.yards} yd  ${p.x.ev.filter((e) => /impact|beat/.test(e.type)).map((e) => e.name || e.move).join(' ')} | ${p.x.did.slice(0, 150)}`);
  }
} else if (mode === 'join') {
  const [out, ...clips] = rest, has = clips.map((c) => fs.existsSync(c.replace(/\.\w+$/, '.wav'))), run = (a) => { const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', ...a], { stdio: 'inherit' }); if (r.status) process.exit(1); };
  const secs = (f) => +spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]).stdout.toString();
  const ins = clips.flatMap((c, i) => ['-i', c, ...(has[i] ? ['-i', c.replace(/\.\w+$/, '.wav')] : ['-f', 'lavfi', '-t', String(secs(c)), '-i', 'anullsrc=r=48000:cl=stereo'])]);
  const each = clips.map((c, i) => { const d = secs(c); return `[${2 * i + 1}:a]aresample=48000,apad,atrim=0:${d},afade=t=in:d=0.04,afade=t=out:st=${(d - 0.12).toFixed(3)}:d=0.12[a${i}];`; }).join('');
  run([...ins, '-filter_complex', `${each}${clips.map((c, i) => `[${2 * i}:v][a${i}]`).join('')}concat=n=${clips.length}:v=1:a=1[v][s];[s]loudnorm=I=-15:TP=-1.2:LRA=11[a]`, '-map', '[v]', '-map', '[a]', '-c:v', 'libx264', '-preset', 'slow', '-crf', process.env.CRF || '18', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-c:a', 'aac', '-b:a', '192k', out]);
  console.log(out, `${secs(out).toFixed(1)} s, ${(fs.statSync(out).size / 1048576).toFixed(1)} MB`);
} else console.log('pick <scout files> | join <film> <clips>');
