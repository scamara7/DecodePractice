// Writes the whole site to dist/.   node tools/build.mjs [pictures folder, else ./pictures] [--url https://the-address, else SITE in wrangler.jsonc] [--out dist] [--strict]
// --strict stops when the address or a picture is missing, so a half-finished shop never goes online.
// The pictures folder holds i k s t z g b o (see tools/pictures.py, extras.py, pack3d.py). It is linked, not copied, when it can be.
import { readFileSync as read, writeFileSync as write, mkdirSync as mk, cpSync, existsSync, readdirSync, linkSync, copyFileSync, rmSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { routes, lost } from '../web/pages.js'
import { doc, LIGHT, EARLY, FIRST, FONTS } from '../web/doc.js'
import { paths } from '../web/paths.js'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..'), args = process.argv.slice(2), opt = n => { const i = args.indexOf('--' + n); return i < 0 ? '' : args.splice(i, 2)[1] }
const url = (opt('url') || /"SITE":\s*"([^"]*)"/.exec(read(join(root, 'wrangler.jsonc'), 'utf8'))?.[1] || '').replace(/\/$/, ''), out = resolve(opt('out') || join(root, 'dist')), strict = args.includes('--strict'), pics = resolve(args.find(a => !a.startsWith('--')) || join(root, 'pictures'))
if (strict && !/^https:\/\/[^/]+$/.test(url)) { console.log('Write the shop\'s address into wrangler.jsonc first, as SITE. It starts with https:// and has nothing after the name.'); process.exit(1) }
const json = f => JSON.parse(read(join(root, f), 'utf8')), cat = json('data/catalog.json'), marks = json('data/marks.json'), trims = json('data/trims.json')
mk(out, { recursive: true })                                                     // writes over an earlier build and keeps its code: a page somebody has open still needs it

// What the browser needs of the catalog. The words are already in the pages.
const slim = { hours: cat.hours, lats: cat.lats, dial: cat.dial, garments: cat.garments.map(({ code, name, sizes, price }) => ({ code, name, sizes, price })), pieces: cat.pieces.map(({ code, garment, hour, slug, name, lead, side, colors }) => ({ code, garment, hour, slug, name, lead, side, colors: colors.map(({ name, hex }) => ({ name, hex })) })), trims }
const files = { 'cat.js': `export default ${JSON.stringify(slim)}\n`, 'word.json': JSON.stringify(marks.hours), 'shop.css': FONTS() + '\n' + read(join(root, 'web/shop.css'), 'utf8') }
for (const f of ['app.js', 'dial.js', 'turn.js', 'kit.js', 'words.js', 'paths.js', 'live.js']) files[f] = read(join(root, 'web', f), 'utf8')
const v = createHash('sha256').update(Object.entries(files).join('\0')).digest('hex').slice(0, 10), dir = join(out, '_', v)
mk(dir, { recursive: true }); for (const [f, t] of Object.entries(files)) write(join(dir, f), t)
cpSync(join(root, 'web/fonts'), join(dir, 'fonts'), { recursive: true })

const x = { cat, ...paths(cat), word: marks.hours[24][0], symbol: marks.symbol, early: `<script>${EARLY}</script>`, first: `<script>${FIRST}</script>` }, pages = routes(cat).map(([name, arg, make]) => ({ path: name === 'home' ? '/' : name === 'piece' ? `/p/${arg}` : `/${name}`, page: { ...make(x), piece: name === 'piece' && cat.pieces.find(p => p.slug === arg) } }))
mk(join(out, 'p'), { recursive: true }); for (const { path, page } of pages) write(join(out, path === '/' ? 'index.html' : path.slice(1) + '.html'), doc(x, page, { path, v, url }))
for (const f of readdirSync(join(out, 'p'))) if (!pages.some(p => p.path + '.html' === '/p/' + f)) rmSync(join(out, 'p', f))      // a piece that was renamed or dropped leaves no old page behind
write(join(out, '404.html'), doc(x, lost(x), { path: '/404', v, url }))

// The desk has its own page, script and style.
if (existsSync(join(root, 'desk'))) { cpSync(join(root, 'desk'), join(out, 'desk'), { recursive: true }); cpSync(join(root, 'web/fonts'), join(out, 'desk/fonts'), { recursive: true }) }
write(join(out, 'desk', 'catalog.json'), JSON.stringify(cat))
write(join(out, 'icon.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-474 -660 948 948"><style>path{fill:#4a0714}@media(prefers-color-scheme:dark){path{fill:#ece9e4}}</style><path fill-rule="evenodd" d="${marks.symbol}"/></svg>`)
if (existsSync(join(root, 'web/touch.png'))) copyFileSync(join(root, 'web/touch.png'), join(out, 'touch.png'))
write(join(out, 'robots.txt'), `User-agent: *\nDisallow: /desk\nDisallow: /api/\n${url ? `Sitemap: ${url}/sitemap.xml\n` : ''}`)
if (url) write(join(out, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${pages.filter(p => !['/bag', '/order'].includes(p.path)).map(p => `<url><loc>${url}${p.path}</loc></url>`).join('')}</urlset>\n`)
const sha = [LIGHT, EARLY, FIRST].map(s => `'sha256-${createHash('sha256').update(s).digest('base64')}'`).join(' '), csp = script => `default-src 'none'; script-src 'self'${script}; style-src 'self'; style-src-attr 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; manifest-src 'self'; form-action 'self' https://checkout.stripe.com; frame-ancestors 'none'; base-uri 'none'`
write(join(out, '_headers'), `/*
  Content-Security-Policy: ${csp(' ' + sha)}
  X-Content-Type-Options: nosniff
  Referrer-Policy: same-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=()
  Strict-Transport-Security: max-age=31536000
/_/*
  Cache-Control: public, max-age=31536000, immutable
${[...'ikmstzgbo'].map(d => `/${d}/*\n  Cache-Control: public, max-age=604800, stale-while-revalidate=2592000`).join('\n')}
/desk/*
  X-Robots-Tag: noindex
`)
let n = 0
for (const d of 'ikmstzgbo') { if (!existsSync(join(pics, d))) continue; mk(join(out, d), { recursive: true }); for (const f of readdirSync(join(pics, d))) { n++; try { linkSync(join(pics, d, f), join(out, d, f)) } catch { copyFileSync(join(pics, d, f), join(out, d, f)) } } }
const five = [0, 1, 2, 3, 4], needed = [...cat.pieces.flatMap(({ code: c }) => [...five.flatMap(i => [`i/${c}-${i}-f.webp`, `i/${c}-${i}-b.webp`, `k/${c}-${i}.webp`, `t/${c}-${i}.webp`]), `s/${c}.webp`, `z/${c}.webp`, `o/${c}.jpg`]), ...cat.garments.flatMap(({ code: g }) => [`g/${g}.json`, `g/${g}.webp`]), ...['tag', 'label', 'box', 'nave', 'window', 'neck'].map(b => `b/${b}.webp`), 'o/meridian.jpg', ...new Set(pages.flatMap(({ page }) => [...page.html.matchAll(/"\/(m\/[\w-]+\.webp)"/g)].map(m => m[1])))], gone = needed.filter(f => !existsSync(join(out, f)))
if (gone.length) { console.log(`${gone.length} of ${needed.length} pictures are missing, the first is ${gone[0]}`); if (strict) process.exit(1) }
console.log(`${pages.length + 1} pages, ${n} pictures, version ${v}${url ? '' : ', no address given: links people share will have no picture'}`)
