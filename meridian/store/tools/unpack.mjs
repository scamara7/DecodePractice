// Puts the shop's pictures back from a copy of the private preview.   node tools/unpack.mjs <folder with the preview's files> [pictures folder] [photos folder]
// They are too big for the repository. The preview holds every one of them: some as files, the rest in packs (web/preview/packs.js).
// The black photos the pictures are made from (x) go back to ../line/photos/done.
import { readFileSync as read, writeFileSync as write, mkdirSync as mk, readdirSync, existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
const here = dirname(fileURLToPath(import.meta.url)), [from, to = join(here, '../pictures'), photos = join(here, '../../line/photos')] = process.argv.slice(2)
if (!from || !existsSync(join(from, 'o.json'))) { console.error('Which folder? node tools/unpack.mjs <folder with the preview\'s files> [pictures folder] [photos folder]'); process.exit(1) }
let n = 0; const put = (name, data) => { const f = join(to, name); mk(dirname(f), { recursive: true }); write(f, data); n++ }
const pack = f => Object.entries(JSON.parse(read(join(from, f), 'utf8'))).forEach(([name, data]) => put(name.includes('.') ? name : name + '.webp', Buffer.from(data, 'base64')))
for (const d of 'imswb') for (const f of readdirSync(join(from, d))) put(`${d}/${f}`, read(join(from, d, f)))
for (const d of 'pk') for (const f of readdirSync(join(from, d))) pack(`${d}/${f}`)
pack('o.json')
console.log(n, 'files in', resolve(to))
if (existsSync(join(from, 'x'))) { const done = join(photos, 'done'), all = readdirSync(join(from, 'x')); mk(done, { recursive: true }); for (const f of all) write(join(done, f), read(join(from, 'x', f))); console.log(all.length, 'photos in', resolve(done)) }
