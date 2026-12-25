// What the pages do once they are open. The same file runs the live site and the private preview:
// setup = { cat, api(path, body?), href(page, arg, color), pic, close, words(), go(url, instead of this page?), here(), mark(page, arg, color) /* only the address changes */ }
import { esc, money, lat, tagNo, shirt, piece, priceOf, skuOf, readSku, inches, SKY } from './kit.js'
import { CITIES } from './words.js'
import { dial } from './dial.js'

const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)]
const keep = { get(k) { try { return JSON.parse(localStorage.getItem('meridian.' + k)) } catch { return null } }, set(k, v) { try { v == null ? localStorage.removeItem('meridian.' + k) : localStorage.setItem('meridian.' + k, JSON.stringify(v)) } catch { /* private window: the bag lives as long as the page */ } } }
const tab = { get paying() { try { return sessionStorage.getItem('meridian.paying') } catch { return null } }, set paying(id) { try { sessionStorage.setItem('meridian.paying', id) } catch { /* same */ } } }
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
let X, shop = null, lines = [], leave = [], opened = null
const low = s => s[0].toLowerCase() + s.slice(1)

// ——— stock and settings
// '0' gone, '1' nearly gone, '2' there, 'm' made to order. Until the shop has answered nothing counts as gone, and what is on hold for you is not gone for you.
const mine = sku => { const h = keep.get('hold'); return !!h?.skus?.includes(sku) && Date.now() - h.at < 1920000 }
const level = (code, color, size) => {
  const p = shop?.pieces[code]; if (!p) return shop ? '0' : '2'
  const l = p.stock[color]?.[shirt(X.cat, piece(X.cat, code)).sizes.indexOf(size)] ?? '0'
  return l === '0' && mine(skuOf(X.cat, code, color, size)) ? '1' : l
}
const price = code => shop?.pieces[code]?.price ?? priceOf(X.cat, piece(X.cat, code))
const cash = c => money(c, shop?.currency)
let retry = 0
async function refresh() {
  clearTimeout(retry)
  try { shop = await X.api('store'); shop.skew = shop.now - Date.now(); for (const sku in trouble) delete trouble[sku] } catch (e) { if (!shop) { console.warn('store', e?.error || e); retry = setTimeout(refresh, 4000) } }
  paint()
}
const nowMs = () => Date.now() + (shop?.skew || 0)
const names = new Intl.DisplayNames(['en'], { type: 'region' })
const land = c => { const n = /^[A-Z]{2}$/.test(c || '') ? names.of(c) : c; return !n || n === c ? '' : (/^(US|GB|AE|NL|PH|DO|BS|MV|GM|CF)$/.test(c) ? 'the ' : '') + n }
const away = () => shop?.away ? `We do not ship to ${land(shop.country) || 'your country'} yet.` : ''
const listing = (a, type = 'conjunction') => new Intl.ListFormat('en', { type }).format(a)
function settingText(k) {
  const s = shop.ship, m = { min_days: s.min_days, max_days: s.max_days, made_days: shop.made_days, costs: s.flat === 0 ? 'Shipping is free' : `Shipping is ${cash(s.flat)} an order${s.free_over === null ? '' : `, and free from ${cash(s.free_over)}`}`, currency: { usd: 'US dollars', eur: 'euros', gbp: 'British pounds', cad: 'Canadian dollars', aud: 'Australian dollars' }[shop.currency] || shop.currency.toUpperCase(), who: [shop.company || 'Meridian', shop.address.replace(/\s*\n\s*/g, ', '), shop.email].filter(Boolean).join(', '), countries: listing(shop.countries.slice(0, 12).map(c => land(c) || c)) + (shop.countries.length > 12 ? ` and ${shop.countries.length - 12} more countries` : '') }
  return m[k] ?? ''
}

// ——— the light: your own hour, unless a page or you say otherwise
const hourNow = (h = new Date().getHours()) => h >= 5 && h < 10 ? '06' : h >= 10 && h < 16 ? '12' : h >= 16 && h < 20 ? '18' : '00'
export const ambient = () => keep.get('light') || hourNow()
const lightUp = h => { document.documentElement.dataset.hour = h; const m = $('meta[name=theme-color]'); if (m) m.content = SKY[h] }

// ——— times
const zone = () => shop?.tz && shop.tz !== 'UTC' ? shop.tz : Intl.DateTimeFormat().resolvedOptions().timeZone
const minutes = (tz, t) => { const p = new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(t); return +p.find(q => q.type === 'hour').value * 60 + +p.find(q => q.type === 'minute').value }
const span = m => { const h = Math.floor(m / 60), r = m % 60; return [h && `${h} hour${h > 1 ? 's' : ''}`, r && `${r} minute${r > 1 ? 's' : ''}`].filter(Boolean).join(' and ') }
function noonline() {
  const el = $('#noonline'); if (!el) return
  const t = nowMs(), all = CITIES.map(([n, z]) => { try { return { n, m: minutes(z, t) - 720 } } catch { return null } }).filter(Boolean), at = all.filter(c => c.m >= 0 && c.m < 60).sort((a, b) => a.m - b.m)[0], next = all.filter(c => c.m < 0).sort((a, b) => b.m - a.m)[0]
  let here = 720 - minutes(zone(), t); if (here <= -60) here += 1440
  const there = at ? `It is 12:${String(at.m).padStart(2, '0')} pm in ${at.n}.` : next ? `Noon reaches ${next.n} in ${span(-next.m)}.` : ''
  el.textContent = here <= 0 ? 'It is noon where you are.' : `${there} Your noon is in ${span(here)}.`
}
const day = t => new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: zone() }).format(t)
const oclock = t => new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone: zone() }).format(t)
const atNoon = t => minutes(zone(), t) === 720                                   // somebody we do not ship to may have to wait longer than that
const short = t => new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(t)
const date = t => new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', year: 'numeric' }).format(t)
const count = ms => { const s = Math.max(0, Math.ceil(ms / 1000)), d = Math.floor(s / 86400), q = n => String(n).padStart(2, '0'); return (d ? `${d} day${d > 1 ? 's' : ''} ` : '') + `${q(Math.floor(s / 3600) % 24)}:${q(Math.floor(s / 60) % 60)}:${q(s % 60)}` }

// ——— forms that go to the server
function form(el, path, extra, done) {
  el?.addEventListener('submit', async e => {
    e.preventDefault(); const say = $('.said', el), b = $('button[type=submit]', el); if (b.disabled) return
    b.disabled = true; say.textContent = 'Sending…'
    try { await X.api(path, { ...Object.fromEntries(new FormData(el)), ...extra?.() }); el.reset(); say.textContent = done } catch (err) { say.textContent = err.message || 'That did not go through. Please try again.' } finally { b.disabled = false }
  })
}
const listForm = (id, button = 'Tell me') => `<form class="field" data-list><label class="sr" for="${id}">Email</label><input id="${id}" name="email" type="email" autocomplete="email" placeholder="Your email" required maxlength="200"><button class="btn" type="submit">${button}</button><p class="said" role="status"></p></form>`

// ——— the bag
const saveBag = () => { keep.set('bag', lines); const n = lines.reduce((a, l) => a + l.qty, 0), c = $('#count'); if (c && c.textContent !== String(n)) { c.textContent = n; const b = $('#bagbtn'); b.setAttribute('aria-label', `Bag, ${n} ${n === 1 ? 'piece' : 'pieces'}`); b.classList.remove('tick'); void b.offsetWidth; b.classList.add('tick') } }
const travel = s => s.min_days === s.max_days ? `${s.max_days}` : `${s.min_days} to ${s.max_days}`
function put(sku, qty = 1) { const l = lines.find(l => l.sku === sku), max = shop?.per_sku ?? 3; if (l) l.qty = Math.min(max, l.qty + qty); else lines.push({ sku, qty }); saveBag() }
const trouble = {}                                                               // sku → what the server said is left
function bagHTML(tag) {
  const rows = lines.map(l => ({ l, i: readSku(X.cat, l.sku) })).filter(r => r.i), sub = tag === 'h1' ? 'h2' : 'h3'
  if (!rows.length) return `<div class="sack"><header><${tag}>Your bag</${tag}>${tag === 'h2' ? '<button class="x" type="button" data-close aria-label="Close the bag"></button>' : ''}</header><div class="bare"><img src="${X.pic('ls00', 4, 'f')}" alt="Night Snake, a black long sleeve with a silver snake asleep on the shoulder." width="1200" height="1500"><h2>Nothing in here yet</h2><p>The snake is keeping an eye on it for you.</p><a class="btn main" href="${X.href('shop')}">See all ${X.cat.pieces.length}</a></div></div>`
  const goods = rows.reduce((a, { l, i }) => a + price(i.p.code) * l.qty, 0), s = shop?.ship, free = s && (s.flat === 0 || (s.free_over !== null && goods >= s.free_over)), post = s && !free ? s.flat : 0, bad = rows.some(({ l, i }) => l.sku in trouble || level(i.p.code, i.color, i.size) === '0'), made = rows.some(({ i }) => level(i.p.code, i.color, i.size) === 'm')
  return `<div class="sack"><header><${tag}>Your bag</${tag}>${tag === 'h2' ? '<button class="x" type="button" data-close aria-label="Close the bag"></button>' : ''}</header><div>${rows.map(({ l, i }) => {
    const out = shop && level(i.p.code, i.color, i.size) === '0', left = trouble[l.sku], msg = left === 0 || out ? 'Sold out. Take it out to go on.' : left ? `Only ${left} left.` : ''
    return `<div class="item" data-hour="${i.p.hour}" data-sku="${esc(l.sku)}"><img src="${X.small(i.p.code, i.color)}" alt="" width="1200" height="1500"><div><${sub}><a href="${X.href('piece', i.p.slug, i.color)}">${esc(i.p.name)}</a></${sub}><p>${esc(i.g.name)}, ${esc(i.name)}, ${esc(i.size)}</p>${level(i.p.code, i.color, i.size) === 'm' ? '<p>Made to order</p>' : ''}${msg ? `<p class="bad">${msg}</p>` : ''}<div class="end"><div class="qty"><button type="button" data-q="-1" aria-label="One less">−</button><b aria-label="Quantity">${l.qty}</b><button type="button" data-q="1" aria-label="One more"${l.qty >= (shop?.per_sku ?? 3) ? ' disabled' : ''}>+</button></div><b>${cash(price(i.p.code) * l.qty)}</b></div></div></div>` }).join('')}</div>
<div class="sum"><div><span>Pieces</span><span>${cash(goods)}</span></div><div><span>Shipping</span><span>${!s ? '…' : free ? 'Free' : cash(post)}</span></div>${shop?.away ? `<small>${away()} You can still order to an address in ${listing([...shop.countries.slice(0, 3).map(c => land(c) || c), ...(shop.countries.length > 3 ? [`${shop.countries.length - 3} more ${shop.countries.length > 4 ? 'countries' : 'country'}`] : [])], 'disjunction')}.</small>` : s && !free && s.free_over !== null ? `<small>${cash(s.free_over - goods)} more and shipping is free.</small>` : ''}<div class="big"><span>Total</span><span>${s ? cash(goods + post) : '…'}</span></div><p class="oops" role="alert" hidden></p><button class="btn main" type="button" data-pay${bad ? ' aria-disabled="true"' : ''}>${shop && !shop.open ? 'The shop is not open yet' : 'Go to payment'}</button><small>${made ? `We cut made-to-order pieces after you buy them, so this order leaves within ${shop.made_days} working days. ` : ''}You pay on Stripe’s page. We hold your sizes for half an hour while you do.</small></div></div>`
}
function drawBag() { const p = $('#bagpage'), d = $('#bagbox'); if (p) p.innerHTML = bagHTML('h1'); if (d && $('#bag').open) d.innerHTML = bagHTML('h2') }
function openBag() { if ($('#bagpage')) return scrollTo({ top: 0, behavior: 'smooth' }); const d = $('#bag'); $('#bagbox').innerHTML = bagHTML('h2'); if (!d.open) d.showModal() }
function bagClicks(box) {
  box.addEventListener('click', async e => {
    const b = e.target.closest('button,a'); if (!b) return
    if (b.matches('[data-close]')) return $('#bag').close()
    if (b.matches('a')) return $('#bag').open && $('#bag').close()
    if (b.dataset.q) { const sku = b.closest('.item').dataset.sku, l = lines.find(l => l.sku === sku), sel = `[data-sku="${CSS.escape(sku)}"] [data-q="${b.dataset.q}"]`; l.qty += +b.dataset.q; delete trouble[sku]; if (l.qty < 1) lines = lines.filter(q => q !== l); saveBag(); drawBag(); const q = $(sel, box); (q?.disabled ? q.parentNode.firstElementChild : q || $('[data-close],[data-pay],a', box))?.focus(); return }
    if ('pay' in b.dataset) pay(b, box)
  })
}
// Coming back from the payment page without paying leaves sizes on hold. Give them back before anything else. True: it was paid, or the bank is still at it.
async function letGo() {
  const h = keep.get('hold'); if (!h?.id || !h.key) return false
  try { const r = await X.api('checkout/cancel', { id: h.id, key: h.key }); if (r.pending || ['paid', 'shipped', 'delivered'].includes(r.state)) return true } catch { return false /* the hold ends by itself */ }
  keep.set('hold', null); return false
}
// This tab went to the payment page and is back in the shop. Another tab may still be on it, so only this one lets go.
async function back() {
  const h = keep.get('hold'); if (!h?.id || h.id !== tab.paying) return
  if (await letGo()) X.go(X.href('order', h), true); else refresh()
}
async function pay(b, box) {
  const say = t => { const o = $('.oops', box); if (o) { o.textContent = t; o.hidden = !t } }
  if (b.getAttribute('aria-disabled')) return say('Something in your bag is sold out. Take it out to go on.')
  if (b.disabled) return
  b.disabled = true; const was = b.textContent; b.textContent = 'Holding your sizes…'; say('')
  try {
    if (await letGo()) return X.go(X.href('order', keep.get('hold')))             // the last payment did go through after all
    const r = await X.api('checkout', { lines: lines.map(({ sku, qty }) => ({ sku, qty })) }); keep.set('hold', { id: r.id, key: r.key, at: Date.now(), skus: lines.map(l => l.sku) }); tab.paying = r.id; b.textContent = 'Opening the payment page…'; X.go(r.url)
    setTimeout(() => { b.disabled = false; b.textContent = was }, 8000)
  } catch (err) {
    await refresh(); if (err.error === 'stock') for (const l of err.lines || []) trouble[l.sku] = l.left
    drawBag(); const o = $('.oops', box); if (o) { o.textContent = err.message || 'We could not reach the till. Please try again.'; o.hidden = false } $('[data-pay]', box)?.focus()
  }
}

// ——— everything that depends on the answer from the server
function paint() {
  noonline()
  if (!shop) return drawBag()
  for (const el of $$('[data-price]')) el.textContent = cash(price(el.dataset.price))
  for (const el of $$('[data-from]')) { const ps = X.cat.pieces.filter(p => p.garment === el.dataset.from).map(p => price(p.code)), min = Math.min(...ps); el.textContent = (Math.max(...ps) > min ? 'from ' : '') + cash(min) }
  for (const el of $$('[data-set]')) el.textContent = settingText(el.dataset.set)
  for (const el of $$('[data-state]')) { const p = shop.pieces[el.dataset.state]; el.textContent = !p ? '' : p.state === 'soon' ? 'Coming soon' : !shop.open ? '' : /[12m]/.test(p.stock.join('')) ? '' : 'Sold out' }
  for (const el of $$('.cell[data-code]')) el.hidden = !shop.pieces[el.dataset.code]
  for (const el of $$('.go [data-price]')) el.parentNode.hidden = !shop.pieces[el.dataset.price]
  for (const el of $$('[data-europe]')) el.hidden = !shop.europe
  const m = $('#mailto'); if (m && shop.email) { m.hidden = false; m.innerHTML = `Or email <a href="mailto:${esc(shop.email)}">${esc(shop.email)}</a>.` }
  gate(); drawBag(); opened?.paint?.()
}
function gate() {
  const el = $('#gate'); if (!el) return
  if (shop.open) { el.hidden = true; $('.due')?.remove(); return }
  const t = shop.opens_at, key = shop.mode + t + shop.away; if (el.dataset.key === key) return
  const clock = t && `<span class="clock" data-until="${t}">${count(t - nowMs())}</span>`
  el.dataset.key = key; el.hidden = false; $('.due')?.remove()
  el.innerHTML = t ? `<h2>${atNoon(t) ? `Noon gets to ${esc(shop.city || 'you')}` : 'The shop opens'} in ${clock}</h2><p>${atNoon(t) ? `The shop opens at 12:00 on ${day(t)}, wherever you are. The farther east you live, the sooner that is.` : `For you it opens on ${day(t)} at ${oclock(t)}, when it is noon where we ship.`} ${esc(away())} Leave your email and we write before it opens.</p>${listForm('gate-email')}` : `<h2>The doors are still shut</h2><p>Look around, nothing is for sale yet. Leave your email and you hear the date before anyone else.</p>${listForm('gate-email')}`
  form($('[data-list]', el), 'list', null, 'You are on the list.')
  $('#day')?.insertAdjacentHTML('beforeend', `<a class="due" href="#gate">${t ? `Opens in ${clock}` : 'Not open yet. Get the date first'}</a>`)
  const due = $('.due'); if (due) due.onclick = e => { e.preventDefault(); el.scrollIntoView({ behavior: calm() }) }
}
let pulse = 0, again = 0
function beat() {
  for (const el of $$('[data-until]')) { const left = +el.dataset.until - nowMs(); el.textContent = count(left); if (left <= 0 && shop && !shop.open && Date.now() > again) { again = Date.now() + 3000 + Math.random() * 4000; refresh() } }
  if (++pulse % 20 === 0) noonline()
}

// ——— the chart's pictures: a small one holds the place, the big one with all ten views comes when its cell is nearly on the screen
function bigger(cell) {
  const [big, pre] = $$('.pic img', cell); if (!big.dataset.src) return
  big.addEventListener('load', () => { big.alt = pre.alt; pre.remove() }, { once: true })
  big.src = big.dataset.src; delete big.dataset.src
}

// ——— pages
const pages = {
  home() {
    const day = X.cat.dial.map(d => piece(X.cat, d.code)), h = ambient(), start = Math.max(0, day.findIndex(p => p.hour === h)), tell = $$('#tell article')
    leave.push(dial($('#day'), { start, words: X.words, onPiece(i) { tell.forEach((a, j) => { a.hidden = j !== i }); lightUp(day[i].hour) } }))
  },
  shop() {
    const main = $('.chart'), rows = $('#rows')
    const only = h => { h ? main.dataset.only = h : delete main.dataset.only; lightUp(h || ambient()); X.mark?.('shop', h); $$('[data-only]', $('.hourbar')).forEach(b => b.setAttribute('aria-pressed', String(b.dataset.only === h))) }
    $('.hourbar').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const on = b.getAttribute('aria-pressed') === 'true'; only(on ? '' : b.dataset.only); const y = rows.getBoundingClientRect().top + scrollY - 112; if (scrollY > y) scrollTo({ top: y }) })
    $('#latbar').addEventListener('change', e => { const v = e.target.value; v === '' ? rows.style.removeProperty('--n') : rows.style.setProperty('--n', v); $$('.cell', rows).forEach(a => { const p = piece(X.cat, a.dataset.code); a.href = X.href('piece', p.slug, v === '' ? undefined : +v); const pre = $('.pre', a); if (pre) pre.src = X.small(p.code, v === '' ? p.lead : +v) }) })
    $('.jump').addEventListener('click', e => { const a = e.target.closest('a'); if (!a) return; e.preventDefault(); $('#' + a.dataset.jump).scrollIntoView({ behavior: calm() }) })
    if (matchMedia('(hover: hover)').matches) rows.addEventListener('pointerover', e => { const a = e.target.closest('.cell'); if (!a || a.dataset.on) return; a.dataset.on = 1; const im = $('img', a), s = getComputedStyle(a).getPropertyValue('--side').trim(); im.style.setProperty('--side', s === '1' ? 0 : 1); a.addEventListener('pointerleave', () => { im.style.removeProperty('--side'); delete a.dataset.on }, { once: true }) })
    const h = X.here().arg; if (/^(06|12|18|00)$/.test(h || '')) only(h)
  },
  piece() {
    const main = $('.piece'), p = piece(X.cat, main.dataset.code), g = shirt(X.cat, p), pick = $('#pick'), shot = $('#shot'), stage = $('#stage'), add = $('#add'), note = $('#note'), first = X.here().color
    let color = p.lead, size = null, view = p.side, aim = null                    // aim: where a button sends the strip. Until it is there, or a finger stops it, passing slides do not count.
    lightUp(p.hour)
    const box = $('#view'), slides = $$('.slide', box), hint = $('#hint'), calmly = calm()
    const label = v => `${p.name}, ${low(g.name)} in ${p.colors[color].name}, ${{ f: 'front', b: 'back' }[v]}`
    // The pictures lie side by side and you swipe through them. The buttons, the arrow keys and a click move the same strip.
    const wake = () => slides.forEach(s => { const im = $('img', s); if (im.dataset.src) { im.src = im.dataset.src; im.removeAttribute('data-src') } })
    function tell() {
      $$('button[data-v]', stage).forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === view)))
      hint.textContent = view === 'm' ? `Size ${size || 'M'}, laid flat` : view === 'w' && color !== p.lead ? `Shown in ${p.colors[p.lead].name}` : ''
    }
    function show(v, how = calmly) { wake(); view = aim = v; box.scrollTo({ left: slides.findIndex(s => s.dataset.v === v) * box.clientWidth, behavior: how }); tell() }
    function paintSides() { for (const v of 'fbzm') { const im = $(`.slide.${v} img`, box), src = v === 'z' ? X.close(p.code, color) : X.pic(p.code, color, v === 'm' ? 'f' : v); if (im.dataset.src) im.dataset.src = src; else if (im.getAttribute('src') !== src) im.src = src; if ('fb'.includes(v)) im.alt = label(v) } }
    function measure() { const row = g.chart.rows[size || 'M']; $$('[data-dim]', box).forEach(b => { b.textContent = `${inches(row[+b.dataset.dim])} in` }); $$('[data-cm]', box).forEach(b => { b.textContent = `${row[+b.dataset.cm]} cm` }) }
    function dress() {                                                           // color or size changed, or stock arrived
      const c = p.colors[color]; $('#colorname').textContent = c.name; $('#tagcolor').textContent = c.name; $('#taglat').textContent = lat(X.cat.lats[color]); $('#tagno').textContent = tagNo(p, X.cat.lats[color])
      const s = shop?.pieces[p.code], sale = shop?.open && s?.state === 'on', all = g.sizes.map(z => level(p.code, color, z)).join('')
      if (shop && !s) return X.go(X.href('shop'), true)                            // hidden at the desk
      const of = shop?.made_of?.[g.code]; $('#madeof').hidden = !of; $('#madeof dd').textContent = of || ''
      $$('[name=size]', pick).forEach(i => { const l = level(p.code, color, i.value); i.disabled = !!sale && l === '0'; if (i.disabled && i.checked) { i.checked = false; size = null } })
      const l = size && level(p.code, color, size), gone = sale && !/[12m]/.test(all)
      note.textContent = !shop ? '' : gone ? `${c.name} is sold out in every size.` : l === '1' ? `Nearly gone in ${size}.` : l === 'm' ? 'Made to order: cut after you buy it.' : ''
      const made = l ? l === 'm' : sale && /^0*m[0m]*$/.test(all)
      const wait = $('#wait'), why = !shop || (sale && !gone) ? '' : gone ? 'back' : s?.state !== 'on' ? 'soon' : 'shut'
      add.hidden = !!why; wait.hidden = !why
      if (wait.dataset.why !== why + color) { wait.dataset.why = why + color; wait.innerHTML = why ? `<p>${why === 'back' ? 'Leave your email and we write if it comes back.' : why === 'soon' ? 'This one is not out yet. Leave your email and you hear first.' : shop.opens_at ? atNoon(shop.opens_at) ? `Opens at noon on ${day(shop.opens_at)}, your time.` : `For you it opens on ${day(shop.opens_at)} at ${oclock(shop.opens_at)}.` : 'Not for sale yet. Leave your email and you hear the date first.'}</p>${why === 'shut' && shop.opens_at ? `<p class="clock" data-until="${shop.opens_at}">${count(shop.opens_at - nowMs())}</p>` : ''}${listForm('wait-email')}` : ''; form($('[data-list]', wait), 'list', () => ({ code: p.code }), 'Done. We write when it happens.') }
      const what = `${c.name}${size ? ', ' + size : ''}`; $('#stickwhat').textContent = `${what}, ${cash(price(p.code))}`; $('#stickadd').textContent = size ? 'Add to bag' : 'Pick a size'; stick()
      if (shop) $('#shipnote').textContent = shop.away ? `${away()} 30 days to send it back.` : why ? '30 days to send it back.' : `${shop.ship.flat === 0 || (shop.ship.free_over !== null && price(p.code) >= shop.ship.free_over) ? 'Free shipping' : `Shipping ${cash(shop.ship.flat)}${shop.ship.free_over === null ? '' : `, free from ${cash(shop.ship.free_over)}`}`}. ${made ? `Made after you buy it, so it leaves within ${shop.made_days} working days` : 'Leaves within two working days'} and arrives ${travel(shop.ship)} after that. 30 days to send it back.`
    }
    let seen = true; const stick = () => { $('#stick').hidden = seen || add.hidden }
    // seen: the button is on the screen or still below it
    const eye = new IntersectionObserver(es => { seen = es.at(-1).isIntersecting; stick() }, { rootMargin: '0px 0px 99999px 0px' }); eye.observe(add); leave.push(() => eye.disconnect())
    pick.addEventListener('change', e => { if (e.target.name === 'color') { color = +e.target.value; paintSides(); if (view === 'w') show(p.side); else tell(); X.mark?.('piece', p.slug, color) } else { size = e.target.value; measure(); tell() } dress() })
    pick.addEventListener('submit', e => { e.preventDefault(); if (!size) { note.textContent = 'Pick a size first.'; const f = $('[name=size]:not(:disabled)', pick); f?.focus(); return } put(skuOf(X.cat, p.code, color, size)); openBag() })
    $('#stickadd').onclick = () => { if (size) return pick.requestSubmit(); $('.sizes').scrollIntoView({ block: 'center', behavior: calm() }); note.textContent = 'Pick a size first.' }
    let ticking = 0
    const settle = () => { ticking = 0; const at = box.scrollLeft / box.clientWidth, s = slides[Math.round(at)]; if (!s) return; if (aim) { if (s.dataset.v === aim && Math.abs(at - Math.round(at)) < .02) aim = null; return } if (s.dataset.v !== view) { view = s.dataset.v; tell() } }
    box.addEventListener('scroll', () => { ticking ||= requestAnimationFrame(settle) }, { passive: true })
    box.addEventListener('scrollend', () => { aim = null; settle() })
    for (const on of ['pointerdown', 'touchstart', 'wheel']) box.addEventListener(on, () => { aim = null }, { passive: true })
    const step = k => slides[slides.findIndex(s => s.dataset.v === view) + k]
    box.addEventListener('pointerdown', wake, { once: true })
    box.addEventListener('keydown', e => { const k = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (!k) return; e.preventDefault(); const s = step(k); if (s) show(s.dataset.v) })
    box.addEventListener('click', e => { if (e.pointerType === 'mouse') show((step(1) || slides[0]).dataset.v) })
    stage.addEventListener('click', e => { const b = e.target.closest('button[data-v]'); if (b) show(b.dataset.v) })
    const wide = new ResizeObserver(() => { box.scrollLeft = slides.findIndex(s => s.dataset.v === view) * box.clientWidth }); wide.observe(box); leave.push(() => wide.disconnect())
    if (!navigator.connection?.saveData) setTimeout(() => { if (document.contains(box)) wake() }, 1200)
    for (let i = 0; i < 5; i++) if (i !== color) setTimeout(() => { if (document.contains(box)) new Image().src = X.pic(p.code, i, p.side) }, 2600 + i * 400)
    opened = { paint: dress }
    if (Number.isInteger(first) && first >= 0 && first < 5) { $(`[name=color][value="${first}"]`, pick).checked = true; color = first; paintSides(); tell() }
    dress()
  },
  sizes() { $('#units').addEventListener('change', e => { const cm = e.target.value === 'cm'; $$('td[data-cm]').forEach(td => { const v = +td.dataset.cm; td.textContent = cm ? v : inches(v) }) }); const a = X.here().arg; if (a) $('#s-' + a)?.scrollIntoView() },
  help() { form($('#write'), 'message', null, 'Sent. We answer by email.'); const a = X.here().arg; if (a) document.getElementById(a)?.scrollIntoView() },
  async bag() {
    bagClicks($('#bagpage')); drawBag()
    const b = X.here(); if (!b.back || !b.key) return                              // the way back from the payment page
    keep.set('hold', { ...(keep.get('hold')?.id === b.back && keep.get('hold')), id: b.back, key: b.key })
    if (await letGo()) return X.go(X.href('order', { id: b.back, key: b.key }), true)
    refresh()
  },
  async order(tries = 0, known = null) {
    const box = $('#orderbox'), q = known || X.here(), id = q.id || keep.get('hold')?.id, key = q.key || keep.get('hold')?.key, again = n => pages.order(n, { id, key })
    if (!id || !key) { box.innerHTML = '<h1>Which order?</h1><p>Open the link in your confirmation, or write to us with your order number.</p>'; return }
    let o; try { o = await X.api(`order?id=${encodeURIComponent(id)}&key=${encodeURIComponent(key)}`) } catch (e) { box.innerHTML = `<h1>We cannot find it</h1><p>${esc(e.message || 'Please try the link again in a minute.')}</p>`; return }
    if (!document.contains(box)) return
    if ((o.pending || (o.state !== 'hold' && o.state !== 'lapsed')) && keep.get('hold')?.id === id) { lines = []; saveBag(); keep.set('hold', null) }
    const head = { hold: o.pending ? 'Payment on its way' : 'Not paid yet', lapsed: 'Not paid', paid: 'Paid in full', shipped: 'On its way', delivered: 'It is yours', refunded: 'Refunded' }[o.state] || 'Your order', m = c => money(c, o.currency)
    const text = { hold: o.pending ? 'Your bank is still working on it. This page updates by itself.' : 'We have not heard from the payment page yet. This page updates by itself.', lapsed: 'The payment did not go through and nothing was charged. Your sizes are back on the shelf.', paid: o.made ? `Thank you. We are making it now. It leaves within ${o.made_days} working days, and we write when it does.` : 'Thank you. We pack within two working days and write when it leaves.', shipped: 'It left us and it is moving.', delivered: 'Wear it at any hour.', refunded: `${m(o.refunded)} went back to the card you paid with. Banks can take a few days to show it.` }[o.state]
    const steps = [['Paid', o.paid], ['Shipped', o.shipped, o.tracking && (o.track ? `<a href="${esc(o.track)}" target="_blank" rel="noopener">${esc(o.carrier)} ${esc(o.tracking)}</a>` : esc(`${o.carrier} ${o.tracking}`))], ['Delivered', o.delivered]]
    box.innerHTML = `<h1>${head}</h1><p>${text}</p>${o.paid ? `<ol class="trip">${steps.map(([t, at, more]) => `<li${at ? ' class="done"' : ''}><b>${t}</b>${at ? short(at) : 'Not yet'}${more ? '<br>' + more : ''}</li>`).join('')}</ol>` : ''}${o.note && o.paid ? `<p>${esc(o.note)}</p>` : ''}<div class="bought">${o.items.map(i => { const r = readSku(X.cat, i.sku); return `<div class="item" data-hour="${r?.p.hour || '12'}"><img src="${r ? X.small(r.p.code, r.color) : ''}" alt="" width="1200" height="1500"><div><h2>${esc(r?.p.name || i.name)}</h2><p>${esc(i.garment)}, ${esc(i.color)}, ${esc(i.size)}</p><div class="end"><span>${i.qty} × ${m(i.price)}</span><b>${m(i.qty * i.price)}</b></div></div></div>` }).join('')}</div>
<div class="sum"><div><span>Order</span><span>${esc(o.id)}</span></div>${o.city ? `<div><span>Going to</span><span>${esc(o.city)}, ${esc(o.country)}</span></div>` : ''}<div><span>Shipping</span><span>${o.shipping ? m(o.shipping) : 'Free'}</span></div>${o.discount ? `<div><span>Discount</span><span>−${m(o.discount)}</span></div>` : ''}${o.tax ? `<div><span>Tax</span><span>${m(o.tax)}</span></div>` : ''}${o.refunded && o.state !== 'refunded' ? `<div><span>Refunded</span><span>${m(o.refunded)}</span></div>` : ''}<div class="big"><span>Total</span><span>${m(o.total)}</span></div></div>
${o.withdrawn ? `<div class="stand"><p>You withdrew from this order on ${date(o.withdrawn)}. ${o.shipped ? 'Send it back within 14 days of that day. We refund you once it is here.' : 'We refund you within 14 days of that day.'}</p></div>` : o.can_withdraw ? '<div class="stand" id="off"><button class="btn" type="button">Withdraw from this order</button></div>' : ''}`
    const off = $('#off'); if (off) off.firstElementChild.onclick = () => {
      off.innerHTML = `<h2 tabindex="-1">Withdraw from order ${esc(o.id)}?</h2><p>You need no reason. ${o.shipped ? 'You then have 14 days to send it back. Once it is here we refund the price and the standard shipping.' : 'We refund the price and the standard shipping. If the parcel has just left, send it back when it arrives.'}</p><button class="btn main" type="button">Confirm withdrawal</button><button class="btn" type="button">Keep my order</button><p class="said" role="status"></p>`
      const [yes, no] = $$('button', off), say = $('.said', off); $('h2', off).focus(); no.onclick = () => again()
      yes.onclick = async () => { yes.disabled = true; try { await X.api('order/withdraw', { id, key }); again() } catch (e) { say.textContent = e.message; yes.disabled = false } }
    }
    if (o.state === 'hold' && tries < 20) { const t = setTimeout(() => again(tries + 1), tries < 5 ? 2500 : 8000); leave.push(() => clearTimeout(t)) }
  },
}

// ——— start: once per page load; open() again whenever the preview changes page
export function start(setup) {
  X = setup; const old = keep.get('bag'); lines = Array.isArray(old) ? old.filter(l => readSku(X.cat, l?.sku) && Number.isInteger(l.qty) && l.qty > 0).slice(0, 40) : []
  addEventListener('storage', e => { if (e.key === 'meridian.bag') { lines = keep.get('bag') || []; saveBag(); drawBag() } })
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh() }); addEventListener('pageshow', async e => {
    if (!e.persisted) return picked()
    drawBag(); refresh(); back()
  })
  // name the picture that was tapped, so the browser can carry it over to the next page
  document.addEventListener('click', e => {
    const a = e.target.closest?.('.cell,.track a'); if (!a || e.metaKey || e.ctrlKey) return
    for (const el of $$('[data-fly]')) { el.style.viewTransitionName = ''; delete el.dataset.fly }
    const im = a.matches('.cell') ? $('.pic', a) : $$('.hang')[+a.dataset.i]; if (im) { im.style.viewTransitionName = 'shot'; im.dataset.fly = 1 }
  }, true)
  // While one page glides into the next, the browser gives every touch to the root and nothing under it hears of it.
  // So the first touch ends the glide, and a tap is passed on to what lies under the finger.
  const root = document.documentElement
  addEventListener('pointerdown', e => { if (e.target === root) for (const a of document.getAnimations()) if (a.effect?.pseudoElement?.startsWith('::view-transition')) a.finish() }, true)
  addEventListener('click', e => {
    if (e.target !== root || !e.isTrusted) return
    let frames = 12; const pass = () => { const at = document.elementFromPoint(e.clientX, e.clientY); if (at && at !== root) at.closest('a, button, label, summary, input')?.click(); else if (frames--) requestAnimationFrame(pass) }; pass()
  }, true)
  setInterval(beat, 1000); open(); picked(); refresh(); if ($('main')?.dataset.page !== 'order' && !X.here().back) back()
  window.awake = true; if (window.tap?.isConnected && !window.tap.disabled) window.tap.click()   // pressed before this script was there
}
// After Back the browser ticks the color, the size or the unit you had. Follow it.
const picked = () => { for (const i of $$('main input[type=radio]:checked')) if (!i.defaultChecked) i.dispatchEvent(new Event('change', { bubbles: true })) }
export function open() {
  leave.forEach(f => f?.()); leave = []; opened = null
  const page = $('main')?.dataset.page || 'lost'; document.documentElement.dataset.page = page; lightUp(ambient())
  $('#count').textContent = lines.reduce((a, l) => a + l.qty, 0)
  $('#bagbtn').onclick = openBag; bagClicks($('#bagbox')); $('#bag').addEventListener('click', e => { if (e.target === e.currentTarget) e.currentTarget.close() })
  const f = $('.foot [data-list]'); if (f) form(f, 'list', null, 'You are on the list.')
  const l = $('#light'), v = keep.get('light') || ''; $(`[value="${v}"]`, l).checked = true
  l.addEventListener('change', e => { keep.set('light', e.target.value || null); if (page !== 'piece' && page !== 'home') lightUp(ambient()) })
  const near = new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) { near.unobserve(e.target); bigger(e.target) } }, { rootMargin: '200px 0px' })
  $$('.cell').forEach(c => near.observe(c)); leave.push(() => near.disconnect())
  pages[page]?.(); paint()
  for (const b of $$('[data-wait]')) { b.disabled = false; b.removeAttribute('data-wait') }   // from here on somebody listens to these buttons
}
export { refresh }
