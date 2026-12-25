// Renders the sound of real plays to WAV files, to be measured or listened to.
//   node tools/audio/render.mjs out.wav '{"seed":11,"seconds":60,"until":"(s)=>s.game.down===3&&s.game.phase===\'presnap\'"}'
import fs from 'node:fs';
import { open } from '../shoot.mjs';
const [out, json = '{}'] = process.argv.slice(2), o = { seconds: 40, ...JSON.parse(json) };
const { tab, errors, close } = await open({ page: 'tests/pages/sound.html', size: '400x300', timeout: 240000 });
try {
  await tab.waitForFunction('window.READY === true'); const r = await tab.evaluate((x) => window.renderGame(x), o), pcm = Buffer.from(r.pcm, 'base64'), h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(2, 22); h.writeUInt32LE(44100, 24); h.writeUInt32LE(176400, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  fs.writeFileSync(out, Buffer.concat([h, pcm])); fs.writeFileSync(out.replace(/\.wav$/, '.json'), JSON.stringify({ log: r.log, curve: r.curve })); console.log(out, 'clipped samples', r.clip, 'most voices', r.voices, 'score', r.score.join('-'));
} catch (e) { console.error('FAILED', e.message); }
if (errors.length) console.error(errors.slice(0, 5).join('\n')); await close(); process.exit(0);
