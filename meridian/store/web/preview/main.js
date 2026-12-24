// The private preview: the same pages, the same server and the same desk, all inside one browser tab.
// The database is SQLite compiled to JavaScript, Stripe is a stand-in, and addresses are #names instead of paths.
import { routes, lost, frame } from '../pages.js'
import { start, open, refresh } from '../app.js'
import { esc, money, readSku } from '../kit.js'
import { handle } from '../../server/index.js'
import { SCHEMA, seed } from '../../server/schema.js'
import { catalog } from '../../server/catalog.js'
import { mount } from '../../desk/desk.js'
import { openD1 } from './sqlite.js'
import { fakeStripe } from './stripe.js'
import { demo } from './demo.js'
import { pictures } from './packs.js'

const $ = s => document.querySelector(s), json = f => fetch(f).then(r => r.json()), SITE = 'https://preview.meridian.example', tz = Intl.DateTimeFormat().resolvedOptions().timeZone
const cat = catalog, [marks, trims] = await Promise.all([json('data/marks.json'), json('data/trims.json')]), app = $('#app')
let keys = {}; try { keys = JSON.parse(localStorage.getItem('meridian.preview.orders')) || {} } catch { /* no storage: the orders last as long as the page */ }
const know = (id, key) => { keys[id] = key; try { localStorage.setItem('meridian.preview.orders', JSON.stringify(keys)) } catch { /* same */ } }
const pix = pictures(cat), paths = {
  href(page, arg, color) {
    if (page === 'home') return '#home'
    if (page === 'piece') return `#p-${arg}${Number.isInteger(color) && color !== cat.pieces.find(p => p.slug === arg).lead ? '-c' + color : ''}`
    if (page === 'order' && arg) { know(arg.id, arg.key); return '#order-' + arg.id }
    return '#' + page + (arg ? '-' + arg : '')
  },
  pic: (c, n, v) => pix.url(`i/${c}-${n}-${v}`), mid: (c, n, v) => `m/${c}-${n}-${v}.webp`, small: (c, n) => pix.url(`k/${c}-${n}`), sheet: c => `s/${c}.webp`, close: c => pix.url(`z/${c}`), img: n => `b/${n}`, mesh: g => `g/${g}.json`, light: g => `g/${g}.webp`, cloth: (c, n) => pix.later(`t/${c}-${n}`),
}
const x = { cat, ...paths, word: marks.hours[24][0], symbol: marks.symbol }, all = routes(cat)

// ——— the back room: database, till, server
const store = {                                                                  // keeps the made-up shop between visits
  db: () => new Promise((ok, no) => { const r = indexedDB.open('meridian-preview', 1); r.onupgradeneeded = () => r.result.createObjectStore('s'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error) }),
  async get() { try { const d = await store.db(); return await new Promise(ok => { const r = d.transaction('s').objectStore('s').get('shop'); r.onsuccess = () => ok(r.result); r.onerror = () => ok(null) }) } catch { return null } },
  async set(v) { try { const d = await store.db(); await new Promise(ok => { const t = d.transaction('s', 'readwrite'); t.objectStore('s').put(v, 'shop'); t.oncomplete = t.onerror = t.onabort = ok }) } catch { /* no storage here: the shop lasts as long as the page */ } },
}
let db, jar = '', saving = 0, session = null, away = null
const env = { STRIPE_KEY: 'sk_test_preview', STRIPE_HOOK: 'whsec_preview', DESK_PASSWORD: 'the preview needs none', JAR: { get: () => jar, set: c => { jar = c.split(';')[0] } } }, ctx = { waitUntil: p => p?.catch?.(() => {}) }
const till = fakeStripe({ hook: env.STRIPE_HOOK, onEvent: (body, signature) => handle(new Request(SITE + '/api/stripe', { method: 'POST', body, headers: { 'stripe-signature': signature } }), env, ctx) })
env.STRIPE_FETCH = till.fetch
const keep = () => { clearTimeout(saving); saving = setTimeout(() => store.set({ v: 2, db: db.export(), till: till.save(), at: Date.now() }), 300) }
let sql = null
async function engine(file) {                                                      // SQLite as WebAssembly, or as plain JavaScript where that is not allowed
  await new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'web/preview/' + file; s.onload = ok; s.onerror = () => no(new Error('The preview could not load its database.')); document.head.append(s) })
  return self.initSqlJs()
}
async function setUp(fresh) {
  const SQL = sql ||= await engine('sql-wasm-inline.js').catch(() => engine('sql-asm.js')), old = fresh ? null : await store.get()
  if (old?.v === 2 && Date.now() - old.at < 20 * 86400000) { db = openD1(SQL, old.db); till.load(old.till) } else { db = openD1(SQL); await db.exec(SCHEMA); await db.exec(seed(cat)); till.load(await demo(db, cat, Date.now())); keep() }
  env.DB = db
}
let ready = null
async function call(path, body) {
  await (ready ||= setUp())
  const r = await handle(new Request(`${SITE}/api/${path}`, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', 'x-tz': tz }, ...(body && { body: JSON.stringify(body) }) }), env, ctx), j = /json/.test(r.headers.get('content-type')) ? await r.json().catch(() => ({})) : await r.text()
  if (body) keep()
  if (!r.ok) throw Object.assign(new Error(j.message || 'Something went wrong.'), j, { status: r.status })
  return j
}

// ——— addresses: #shop-06, #p-grand-complication-c3, #sizes-ot, #help-contact, #bag, #order-M…, #pay, #desk
function read() {
  const h = location.hash.slice(1); let m
  if (!h || h === 'home') return { page: 'home' }
  if ((m = /^p-(.+?)(?:-c([0-4]))?$/.exec(h))) return { page: 'piece', arg: m[1], color: m[2] === undefined ? undefined : +m[2] }
  if ((m = /^(shop|sizes|help|order|about|privacy|terms|bag|pay|desk)(?:-([A-Za-z0-9]+))?$/.exec(h))) return { page: m[1], arg: m[2], id: m[1] === 'order' ? m[2] : undefined, key: keys[m[2]] }
  return { page: 'lost' }
}
const shopCss = $('#shopcss'), deskCss = $('#deskcss'), seen = {}, still = matchMedia('(prefers-reduced-motion: reduce)').matches
let last = null, clicked = false, unmount = null
function draw() {
  const r = read(), room = r.page === 'desk'
  shopCss.disabled = room; deskCss.disabled = !room; $('#swap').textContent = room ? 'To the shop' : 'Back office'; $('#swap').href = room ? '#home' : '#desk'; $('#again').hidden = !room; app.className = room ? 'desk' : ''
  app.innerHTML = ''
  if (room) { document.title = 'Meridian desk'; app.textContent = 'Opening…'; (jar ? Promise.resolve() : call('desk/in', { password: env.DESK_PASSWORD })).then(() => { if (read().page !== 'desk') return; app.textContent = ''; unmount = mount(app, { catalog: cat, api: Object.assign((p, b) => call('desk/' + p, b), { preview: true }), picture: paths.small, onSettings: refresh }) }, e => { app.textContent = e.message }); return }
  const hit = all.find(([p, a]) => p === r.page && (p !== 'piece' || a === r.arg)), page = r.page === 'pay' ? { title: 'Payment', page: 'pay', html: '<main id="main" class="page" data-page="pay"><div class="till" id="till"></div></main>' } : hit ? hit[2](x) : lost(x)
  if (page.page === 'piece') pix.load(`p/${cat.pieces.find(p => p.slug === r.arg).code}.json`)
  app.innerHTML = frame(x, page.html, page.page); document.title = page.page === 'home' ? 'Meridian store' : `${page.title}, Meridian`; open()
  if (page.page === 'pay') drawTill()
}
function show() {
  const to = clicked ? 0 : seen[location.hash] || 0; if (last !== null) seen[last] = seen.now || 0; last = location.hash; clicked = false
  if (typeof unmount === 'function') unmount(); unmount = null
  const swap = () => { draw(); if (!['sizes', 'help', 'shop'].includes(read().page) || !read().arg || to) scrollTo({ top: to, behavior: 'instant' }) }
  document.startViewTransition && !still ? document.startViewTransition(swap) : swap()
}
addEventListener('scroll', () => { seen.now = scrollY }, { passive: true })
addEventListener('hashchange', show)
document.addEventListener('click', e => {
  const a = e.target.closest?.('a[href^="#"]'); if (!a || e.defaultPrevented) return
  if (a.classList.contains('skip')) { e.preventDefault(); const m = $('#main'); m.tabIndex = -1; m.focus(); return }
  clicked = true; if (a.getAttribute('href') === location.hash) { e.preventDefault(); clicked = false; scrollTo({ top: 0, behavior: still ? 'auto' : 'smooth' }) }
})

// ——— where Stripe's own page would open
function drawTill() {
  const box = $('#till'), s = till.sessions.find(q => q.id === session)
  if (!s || s.status !== 'open') { box.innerHTML = `<h1>Nothing to pay</h1><a class="btn main" href="#shop">See all 52</a>`; return }
  const back = new URL(s.sent.success_url), quit = new URL(s.sent.cancel_url)               // the same two addresses the real page would send you to
  box.innerHTML = `<h1>Stripe’s page opens here</h1><p>On the live store you are now on Stripe’s own payment page: address, card, Apple Pay, Google Pay. This is a preview, so there is no card and nothing is charged.</p>
<div class="stub">${s.sent.line_items.map(l => `<div><span>${esc(l.price_data.product_data.name)}${l.quantity > 1 ? ` × ${l.quantity}` : ''}</span><span>${money(l.price_data.unit_amount * l.quantity, s.currency)}</span></div>`).join('')}<div><span>Shipping</span><span>${s.total_details.amount_shipping ? money(s.total_details.amount_shipping, s.currency) : 'Free'}</span></div><div class="big"><span>Total</span><span>${money(s.amount_total, s.currency)}</span></div></div>
<button class="btn main" type="button" id="testorder">Place a test order</button><button class="btn" type="button" id="nevermind">Change my mind</button><p class="said" role="status"></p>`
  $('#testorder').onclick = async e => { e.target.disabled = true; try { await till.pay(s.id, { email: 'ada@example.com', name: 'Ada Sample', address: { line1: '12 Noon Street', city: 'Brooklyn', state: 'NY', postal_code: '11201', country: 'US' } }); keep(); clicked = true; location.hash = paths.href('order', { id: back.searchParams.get('id'), key: back.searchParams.get('key') }) } catch (err) { $('#till .said').textContent = err.message; e.target.disabled = false } }
  $('#nevermind').onclick = () => { away = { id: quit.searchParams.get('back'), key: quit.searchParams.get('key') }; clicked = true; location.hash = '#bag' }
}

// ——— start
start({
  cat, ...paths, api: call, words: async () => marks.hours, trim: c => trims[c], lined: c => trims.lined[c],
  here() { const r = read(); if (r.page === 'bag' && away) { const a = away; away = null; return { ...r, back: a.id, key: a.key } } return r },
  go(url, instead) { if (url.startsWith('https://checkout.stripe.com/')) { session = url.split('/').pop(); clicked = true; location.hash = '#pay' } else if (instead) { history.replaceState(null, '', url); show() } else location.hash = url },
  mark(...to) { last = paths.href(...to); history.replaceState(null, '', last) },
})
$('#again').onclick = async e => { e.target.disabled = true; jar = ''; ready = setUp(true); await ready; e.target.disabled = false; await refresh(); show() }
const hot = window.claude?.hot, fields = () => [...document.querySelectorAll('#app input[id]:not([type=radio],[type=checkbox],[type=password]),#app textarea[id]')]
hot?.snapshot?.(() => ({ y: scrollY, f: fields().filter(e => e.value !== e.defaultValue).map(e => [e.id, e.value]) }))
const begin = d => { if (read().page !== 'home') { seen[location.hash] = d?.y || 0; show() } else { last = location.hash; if (d?.y) scrollTo({ top: d.y, behavior: 'instant' }) } setTimeout(() => d?.f?.forEach(([id, v]) => { const e = document.getElementById(id); if (e && !e.value) { e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })) } }), 400) }
hot?.ready ? hot.ready(begin) : begin(hot?.data)
