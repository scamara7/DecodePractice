// Copies exactly the files the page needs into a folder, and says what changed since the last time.
//   node tools/pack.mjs <out folder> [--mark]     --mark: remember this state as the published one
import { cpSync, mkdirSync, rmSync, readFileSync, writeFileSync, existsSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';
import { FILES } from '../src/app/manifest.js';
const ROOT = new URL('..', import.meta.url).pathname, out = process.argv[2]; if (!out) { console.log('usage: node tools/pack.mjs <out folder> [--mark]'); process.exit(2); }
const files = ['index.html', 'src/app/manifest.js', 'assets/ui/OFL.txt', ...Object.keys(FILES)], note = out.replace(/\/$/, '') + '.json', was = existsSync(note) ? JSON.parse(readFileSync(note, 'utf8')) : {};
if (existsSync(out)) rmSync(out, { recursive: true });
const now = {}; let bytes = 0;
for (const f of files) { mkdirSync(dirname(join(out, f)), { recursive: true }); cpSync(join(ROOT, f), join(out, f)); const b = readFileSync(join(ROOT, f)); bytes += b.length; now[f] = createHash('sha256').update(b).digest('hex'); }
const changed = files.filter((f) => was[f] !== now[f]), gone = Object.keys(was).filter((f) => !now[f]);
console.log(`${files.length} files, ${(bytes / 1048576).toFixed(2)} MB, ${changed.length} new or changed, ${gone.length} gone`);
console.log('CHANGED ' + changed.join(' ')); if (gone.length) console.log('GONE ' + gone.join(' '));
if (process.argv.includes('--mark')) { writeFileSync(note, JSON.stringify(now, null, 1)); console.log('remembered as published'); }
