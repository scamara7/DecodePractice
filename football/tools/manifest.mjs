// Lists what the page downloads: sizes for the loading bar, and module preloads so a phone does not fetch a hundred
// small files one level at a time. Run after adding files:  node tools/manifest.mjs
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, dirname, normalize } from 'node:path';
const ROOT = new URL('..', import.meta.url).pathname;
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
for (const f of walk('assets')) if (f.endsWith('.bin')) writeFileSync(join(ROOT, f.replace(/bin$/, 'json')), JSON.stringify({ bytes: readFileSync(join(ROOT, f)).toString('base64') })); // what the page loads, see src/core/bytes.js
const data = [...walk('assets'), ...walk('css')].filter((f) => !/\.(md|txt|json5|bin)$|audio.voice/.test(f)).sort(); // the recorded voices come late, not while the bar runs
// What the title waits for: the code, and what its picture shows on a phone. Sounds, other skies, bigger stands and the finest cloth come behind it.
const LATER = /-fine|^assets\/audio|start-|sky\/(?!night-2048|skies)|people-L|fonts\/(?!numerals|POR)/, size = (f) => statSync(join(ROOT, f)).size, files = [...mods, ...data], start = files.filter((f) => !LATER.test(f));
writeFileSync(join(ROOT, 'src/app/manifest.js'), `// Written by tools/manifest.mjs. Do not edit. What the start waits for, with its size in bytes, and everything there is.\nexport const START = ${JSON.stringify(Object.fromEntries(start.map((f) => [f, size(f)])), null, 1)};\nexport const ALL = ${JSON.stringify(files, null, 1)};\n`);
const html = readFileSync(join(ROOT, 'index.html'), 'utf8'), links = mods.map((f) => `<link rel="modulepreload" href="./${f}">`).join('\n');
writeFileSync(join(ROOT, 'index.html'), html.replace(/<!-- modules:begin -->[\s\S]*<!-- modules:end -->/, `<!-- modules:begin -->\n${links}\n<!-- modules:end -->`));
const mb = (list) => (list.reduce((a, f) => a + size(f), 0) / 1048576).toFixed(2); console.log(`${mods.length} modules, ${data.length} assets, ${mb(files)} MB, the start waits for ${mb(start)} MB`);
const missing = [...mods, 'assets/anim/motion.json'].filter((f) => !existsSync(join(ROOT, f))); if (missing.length) console.log('missing', missing);
