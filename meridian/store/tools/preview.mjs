// Writes the private preview: one page that runs the whole shop in the browser.   node tools/preview.mjs <pictures folder> <sql.js dist folder> [out]
import { readFileSync as read, writeFileSync as write, mkdirSync as mk, cpSync, readdirSync, copyFileSync, existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { frame, home } from '../web/pages.js'
import { loose, packer } from '../web/preview/packs.js'
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..'), [pics, sql, o] = process.argv.slice(2), out = resolve(o || join(root, 'preview')), json = f => JSON.parse(read(join(root, f), 'utf8'))
mk(join(out, 'data'), { recursive: true })                                      // writes over an earlier preview and removes nothing
for (const d of ['web', 'server', 'desk']) cpSync(join(root, d), join(out, d), { recursive: true, filter: f => !/fonts|touch\.png|live\.js|doc\.js|paths\.js|start\.js|index\.html/.test(f.slice(root.length)) })
for (const f of ['catalog', 'marks']) copyFileSync(join(root, `data/${f}.json`), join(out, `data/${f}.json`))
for (const f of ['sql-wasm-inline.js', 'sql-asm.js']) copyFileSync(join(sql, f), join(out, 'web/preview', f))
const c = join(out, 'server/catalog.js'), t = read(c, 'utf8'), line = "import catalog from '../data/catalog.json' with { type: 'json' };"
if (!t.includes(line)) throw new Error('server/catalog.js changed: adjust tools/preview.mjs')
write(c, t.replace(line, "const catalog = await (await fetch(new URL('../data/catalog.json', import.meta.url))).json();"))
const cat = json('data/catalog.json'), marks = json('data/marks.json'), x = { cat, href: (p, a, n) => p === 'home' ? '#home' : p === 'piece' ? `#p-${a}` : '#' + p + (a ? '-' + a : ''), pic: (c, n, v) => `i/${c}-${n}-${v}.webp`, mid: (c, n, v) => `m/${c}-${n}-${v}.webp`, sheet: c => `s/${c}.webp`, worn: c => `w/${c}.webp`, img: n => `b/${n}`, word: marks.hours[24][0], symbol: marks.symbol }
write(join(out, 'index.html'), `<!DOCTYPE html>
<html lang="en" data-page="home" data-hour="12">
<head><meta charset="utf-8"><title>Meridian store</title>
<meta name="claude:search" content="Private preview of an online clothing store called Meridian. A dark line for men of knit polos, sweaters, hoodies, long sleeves and camp shirts. Turn the dial on the front page through twelve pieces, browse all twenty in a chart of garments by hour of the day, swipe through front, back, close-up and measurements, pick a color and size, fill the bag and place a test order. A back office shows made-up orders, stock, prices and drop settings. The light changes from dawn to noon to dusk to night.">
<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="theme-color" content="#232425">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Grenze:wght@600&family=Ysabeau+Office:wght@400..700&display=swap">
<link rel="stylesheet" href="web/shop.css" id="shopcss"><link rel="stylesheet" href="desk/desk.css" id="deskcss"><link rel="stylesheet" href="web/preview/preview.css">
</head><body>
<div id="strip"><span>Preview, no real cards</span><span><button type="button" id="again" hidden>Start over</button><a href="#desk" id="swap">Back office</a></span></div>
<div id="app">${frame(x, home(x).html, 'home')}</div>
<script type="module" src="web/preview/main.js"></script>
</body></html>
`)
// pictures: a few as files, the rest in packs
let n = 0; const files = [], put = (from, to) => { n++; files.push(to); mk(dirname(join(out, to)), { recursive: true }); copyFileSync(from, join(out, to)) }
for (const f of [...cat.pieces.map(p => `s/${p.code}.webp`), ...['box', 'label', 'nave', 'tag', 'window'].map(n => `b/${n}.webp`)]) put(join(pics, f), f)
for (const f of loose(cat)) put(join(pics, f + '.webp'), f + '.webp')
const packs = {}, packOf = packer(cat); for (const p of cat.pieces) for (const f of [0, 1, 2, 3, 4].flatMap(i => [`i/${p.code}-${i}-f`, `i/${p.code}-${i}-b`, `z/${p.code}-${i}`, `k/${p.code}-${i}`])) if (!loose(cat).has(f)) (packs[packOf(f)] ||= {})[f] = read(join(pics, f + '.webp')).toString('base64')
packs['o.json'] = Object.fromEntries(readdirSync(join(pics, 'o')).map(f => ['o/' + f, read(join(pics, 'o', f)).toString('base64')]))
for (const [f, all] of Object.entries(packs)) { n += Object.keys(all).length; files.push(f); mk(dirname(join(out, f)), { recursive: true }); write(join(out, f), JSON.stringify(all)) }
if (existsSync(join(pics, 'x'))) for (const f of readdirSync(join(pics, 'x'))) put(join(pics, 'x', f), 'x/' + f)      // the finished black photos every color is made from: kept here, not shown
console.log('preview', out, n, 'pictures in', files.length, 'files')
