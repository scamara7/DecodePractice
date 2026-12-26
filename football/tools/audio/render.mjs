// Writes the complete sound of a stretch of game to a WAV file: crowd, hits, voices, music and booth, mixed by the desk of the game
// itself (src/audio/desk.js), sample exact and many times faster than real time.
//
//   node tools/audio/render.mjs tape.json out.wav                 from a recorded tape
//   node tools/audio/render.mjs game out.wav '{"seed":11,"seconds":60,"until":"(s)=>s.game.down===3"}'     from a simulated game, to test
//
// How to get a tape: the game keeps one itself. When the film begins call app.audio.record() (it returns a promise: wait for it, so that
// the booth has its voices), and at the end write app.audio.tape() into the json: { seconds, cues: [{ at, k, ... }] }, alone or as
// { sound: tape, ... }. at counts seconds of game time as handed to app.audio.update(dt), so it does not matter how slowly the pictures
// are painted. Same tape, same sound. With --lufs -16 the whole is brought to that loudness (one gain, true peak kept under -1 dB).
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import { open } from '../shoot.mjs';
const [src, out, json = '{}'] = process.argv.slice(2).filter((a, i, l) => !/^--/.test(a) && l[i - 1] !== '--lufs'), aim = process.argv.includes('--lufs') ? +process.argv[process.argv.indexOf('--lufs') + 1] : null;
const ff = (...a) => spawnSync('ffmpeg', ['-hide_banner', '-nostats', ...a], { encoding: 'utf8' }).stderr, RATE = 48000;
const measure = (f) => { const s = ff('-i', f, '-af', 'ebur128=peak=true', '-f', 'null', '-').split('Summary:')[1] || '', n = (r) => +(s.match(r) || [])[1]; return { lufs: n(/I:\s+(-?[\d.]+)/), range: n(/LRA:\s+(-?[\d.]+)/), peak: n(/Peak:\s+(-?[\d.]+)/) }; };
const { tab, errors, close } = await open({ page: 'tests/pages/sound.html', size: '400x300', timeout: 240000 }); let code = 0;
try {
  await tab.waitForFunction('window.READY === true'); let tape;
  if (src === 'game') { const r = await tab.evaluate((x) => window.playGame(x), { seconds: 40, ...JSON.parse(json) }); tape = r.tape; fs.writeFileSync(out.replace(/\.wav$/, '.json'), JSON.stringify({ sound: tape, log: r.log, curve: r.curve })); }
  else { const j = JSON.parse(fs.readFileSync(src, 'utf8')); tape = j.cues ? j : j.sound; if (!tape || !tape.cues) throw new Error('no tape in it: the film has to call app.audio.record() and app.audio.tape()'); }
  const secs = tape.seconds, h = Buffer.alloc(44), data = []; await tab.evaluate((t) => window.renderTape(t), tape);
  for (let k = 0; ; k++) { const s = await tab.evaluate((i) => window.piece(i), k); if (!s) break; data.push(Buffer.from(s, 'base64')); }
  const pcm = Buffer.concat(data); h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(2, 22); h.writeUInt32LE(RATE, 24); h.writeUInt32LE(RATE * 4, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  fs.writeFileSync(out, Buffer.concat([h, pcm])); let m = measure(out);
  if (aim !== null) { const g = Math.min(aim - m.lufs, -1.1 - m.peak), tmp = out + '.tmp.wav'; ff('-y', '-i', out, '-af', `volume=${g.toFixed(2)}dB`, tmp); fs.renameSync(tmp, out); m = measure(out); }
  console.log(`${out}: ${secs.toFixed(1)} s, ${tape.cues.length} cues, ${m.lufs} LUFS, loudness range ${m.range}, true peak ${m.peak} dB`);
} catch (e) { console.error('FAILED', e.message); code = 1; }
if (errors.length) console.error(errors.slice(0, 5).join('\n')); await close(); process.exit(code);
