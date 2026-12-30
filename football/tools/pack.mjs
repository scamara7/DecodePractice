// Puts the game into a folder the way it goes to the players: all modules in one file, all styles in one file, three.js and
// the assets as they are. Two hundred small files take a phone many seconds even on a fast line, fifty do not.
//   node tools/pack.mjs <out folder> [--mark]     --mark: remember this state as the published one
// Needs esbuild (npm i --no-save esbuild, or PAD_ESBUILD=<folder that holds node_modules/esbuild>). The source runs without it.
import { cpSync, mkdirSync, rmSync, readFileSync, writeFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { join, dirname } from 'node:path';
import { ALL, START } from '../src/app/manifest.js';
const ROOT = new URL('..', import.meta.url).pathname, out = process.argv[2]; if (!out) { console.log('usage: node tools/pack.mjs <out folder> [--mark]'); process.exit(2); }
const { build } = createRequire(join(process.env.PAD_ESBUILD || ROOT, 'x.js'))('esbuild');
const read = (f) => readFileSync(join(ROOT, f), 'utf8'), put = (f, s) => { mkdirSync(dirname(join(out, f)), { recursive: true }); writeFileSync(join(out, f), s); };
if (existsSync(out)) rmSync(out, { recursive: true });

// the code: one level below src, because the parts ask for their files relative to where they stand
const made = await build({ entryPoints: [join(ROOT, 'src/app/parts.js')], bundle: true, format: 'esm', target: 'es2022', charset: 'utf8', minify: true, legalComments: 'none', external: ['three', 'node:*'], write: false, logLevel: 'warning',
  plugins: [{ name: 'shared', setup(b) { b.onResolve({ filter: /core\/bytes\.js$/ }, () => ({ path: './files.js', external: true })); } }] });      // main.js fetches with it before the game is there: both must hold the same one, so it stays a file of its own, beside the game
put('src/app/game.js', made.outputFiles[0].text);
put('src/app/files.js', read('src/core/bytes.js'));
put('src/main.js', read('src/main.js').replace("'./app/parts.js'", "'./app/game.js'").replace("'./core/bytes.js'", "'./app/files.js'"));
const sheets = [...read('src/ui/ui.js').match(/const SHEETS = \[([^\]]+)\]/)[1].matchAll(/'(\w+)'/g)].map((m) => m[1]);
put('css/game.css', sheets.map((n) => read(`css/${n}.css`)).join('\n'));

// everything that is not code of ours
const kept = ALL.filter((f) => !/^(src|css)\//.test(f)); for (const f of [...kept, 'assets/ui/OFL.txt']) { mkdirSync(dirname(join(out, f)), { recursive: true }); cpSync(join(ROOT, f), join(out, f)); }
const size = (f) => statSync(join(out, f)).size, start = Object.fromEntries(['src/main.js', 'src/app/files.js', 'src/app/game.js', 'css/game.css', ...kept.filter((f) => START[f])].map((f) => [f, size(f)]));
put('src/app/manifest.js', `// Written by tools/pack.mjs.\nexport const START = ${JSON.stringify(start)};\n`);
const links = ['src/main.js', 'src/app/manifest.js', 'src/app/files.js', 'src/app/game.js', ...kept.filter((f) => f.endsWith('.js'))].map((f) => `<link rel="modulepreload" href="./${f}">`).join('\n');
put('index.html', read('index.html').replace(/<!-- modules:begin -->[\s\S]*<!-- modules:end -->/, `${links}\n<link rel="stylesheet" href="./css/game.css" data-all>`));

const all = readdirSync(out, { recursive: true }).filter((f) => statSync(join(out, f)).isFile()).sort(), note = out.replace(/\/$/, '') + '.json', was = existsSync(note) ? JSON.parse(readFileSync(note, 'utf8')) : {}, now = {}; let bytes = 0;
for (const f of all) { const b = readFileSync(join(out, f)); bytes += b.length; now[f] = createHash('sha256').update(b).digest('hex'); }
const changed = all.filter((f) => was[f] !== now[f]), gone = Object.keys(was).filter((f) => !now[f]);
console.log(`${all.length} files, ${(bytes / 1048576).toFixed(2)} MB (code ${(size('src/app/game.js') / 1048576).toFixed(2)}), ${changed.length} new or changed, ${gone.length} gone`);
console.log('CHANGED ' + changed.join(' ')); if (gone.length) console.log('GONE ' + gone.join(' '));
if (process.argv.includes('--mark')) { writeFileSync(note, JSON.stringify(now, null, 1)); console.log('remembered as published'); }
