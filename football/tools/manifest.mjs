// Lists what the page downloads: sizes for the loading bar, and module preloads so a phone does not fetch a hundred
// small files one level at a time. Run after adding files:  node tools/manifest.mjs
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, dirname, normalize } from 'node:path';
import { deflateSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { register } from 'node:module';
const ROOT = new URL('..', import.meta.url).pathname;
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(s, c, n) { return s === 'three' ? { url: ${JSON.stringify(new URL('../vendor/three/three.module.min.js', import.meta.url).href)}, shortCircuit: true } : n(s, c); }`));       // an import map entry in the page
const { prepareAthleteFile, readAthleteFile } = await import('../src/render/athlete-mesh.js');
const walk = (d) => (existsSync(join(ROOT, d)) ? readdirSync(join(ROOT, d), { recursive: true }).map((f) => join(d, f)).filter((f) => statSync(join(ROOT, f)).isFile()) : []);
// follow the imports from the entry point: only what is really used counts
const seen = new Set(), todo = ['src/main.js'];
while (todo.length) {
  const f = todo.pop(); if (seen.has(f) || !existsSync(join(ROOT, f))) continue; seen.add(f);
  const s = readFileSync(join(ROOT, f), 'utf8');
  for (const m of s.matchAll(/(?:from\s*|import\s*\(?\s*)['"]([^'"]+)['"]/g)) {
    const p = m[1]; if (p === 'three') todo.push('vendor/three/three.module.min.js'); else if (p.startsWith('three/addons/')) todo.push('vendor/three/addons/' + p.slice(13)); else if (p.startsWith('.')) todo.push(normalize(join(dirname(f), p)));
  }
}
const mods = [...seen].filter((f) => f !== 'src/app/manifest.js').sort();
// what the page loads instead of a .bin file, see src/core/bytes.js: every list of numbers is sorted by column, as differences from row to row, if that packs tighter
const small = (b) => deflateSync(b, { level: 9 });
function lists(b) {
  if (b.readUInt32LE(0) === 0x4d4c4450) return [[12 + b.readUInt32LE(4), b.readUInt32LE(8) * 71, 2, 71]];                                  // src/anim/library.js
  const base = 4 + b.readUInt32LE(0), { models } = JSON.parse(b.subarray(4, base)), WIDE = { position: [2, 4], paint: [2, 4], index: [2, 3] };   // src/render/athlete-mesh.js
  return Object.values(models).flat().flatMap((l) => Object.entries(l.arrays).map(([k, [at, count]]) => [base + at, count, ...(WIDE[k] || [1, 4])]));
}
function packed(b) {
  const to = Buffer.from(b), parts = lists(b).filter(([at, count, wide, step]) => {
    const n = count / step, out = Buffer.alloc(count * wide);
    for (let c = 0, p = 0; c < step; c++) for (let i = 0, was = 0; i < n; i++, p++) { const o = at + (i * step + c) * wide, v = wide === 2 ? b.readUInt16LE(o) : b[o], d = wide === 2 ? (v - was) << 16 >> 16 : (v - was) << 24 >> 24, z = (d << 1 ^ d >> 31) & (wide === 2 ? 0xffff : 0xff); was = v; if (wide === 2) { out[p] = z >> 8; out[p + count] = z & 255; } else out[p] = z; }
    if (small(out).length >= small(b.subarray(at, at + out.length)).length) return false; out.copy(to, at); return true;
  });
  return JSON.stringify({ size: b.length, parts, bytes: small(to).toString('base64') });
}
const copyOf = (f) => new Uint8Array(readFileSync(join(ROOT, f))).buffer, men = readAthleteFile(copyOf('assets/models/athlete.bin')).header;
for (const f of walk('assets')) if (f.endsWith('.bin')) writeFileSync(join(ROOT, f.replace(/bin$/, 'json')), packed(f.includes('models/athlete') ? Buffer.from(prepareAthleteFile(copyOf(f), men)) : readFileSync(join(ROOT, f))));
// the small copies of the big pictures belong to the pictures of today
const HALVES = join(ROOT, 'assets/models/halves.txt'), stale = !existsSync(HALVES) || readFileSync(HALVES, 'utf8').trim().split('\n').some((l) => { const [sum, name] = l.split(' '); return createHash('sha256').update(readFileSync(join(ROOT, 'assets/models', name))).digest('hex').slice(0, 16) !== sum; });
if (stale && spawnSync('python3', [join(ROOT, 'tools/model/halves.py')], { stdio: 'inherit' }).status) { console.log('tools/model/halves.py needs Python with Pillow: the phones would get old faces, arms and folds'); process.exit(1); }
const data = [...walk('assets'), ...walk('css')].filter((f) => !/\.(md|txt|json5|bin)$|audio.voice/.test(f)).sort(); // the recorded voices come late, not while the bar runs
// What the title waits for: the code, and what its picture shows on a phone. Sounds, other skies, bigger stands and the finest cloth come behind it.
const LATER = /-fine|models\/(faces|arms|folds)\.|^assets\/audio|start-|sky\/(?!night-2048|skies)|people-L|fonts\/(?!numerals|POR)/, size = (f) => statSync(join(ROOT, f)).size, files = [...mods, ...data], start = files.filter((f) => !LATER.test(f));
writeFileSync(join(ROOT, 'src/app/manifest.js'), `// Written by tools/manifest.mjs. Do not edit. What the start waits for, with its size in bytes, and everything there is.\nexport const START = ${JSON.stringify(Object.fromEntries(start.map((f) => [f, size(f)])), null, 1)};\nexport const ALL = ${JSON.stringify(files, null, 1)};\n`);
const html = readFileSync(join(ROOT, 'index.html'), 'utf8'), links = mods.map((f) => `<link rel="modulepreload" href="./${f}">`).join('\n');
writeFileSync(join(ROOT, 'index.html'), html.replace(/<!-- modules:begin -->[\s\S]*<!-- modules:end -->/, `<!-- modules:begin -->\n${links}\n<!-- modules:end -->`));
const mb = (list) => (list.reduce((a, f) => a + size(f), 0) / 1048576).toFixed(2); console.log(`${mods.length} modules, ${data.length} assets, ${mb(files)} MB, the start waits for ${mb(start)} MB`);
const missing = [...mods, 'assets/anim/motion.json'].filter((f) => !existsSync(join(ROOT, f))); if (missing.length) console.log('missing', missing);
