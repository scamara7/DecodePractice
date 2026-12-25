// Page templates. They run in Node when the site is built and in the browser in the preview, so they only make strings.
// x = { cat, href(page, arg), pic(code, color, side), mid(code, color, side) /* only what is on the front page */, small(code, color), sheet(code), worn(code), close(code, color), img(name), word /* wordmark path at noon */, symbol /* path */ }
import { LINE, HOURS, ABOUT, HELP, PRIVACY, TERMS } from './words.js'
import { esc, money, lat, tagNo, hourOf, when, shirt, piece, priceOf, inches, viewsOf, VIEW } from './kit.js'

const low = s => s[0].toLowerCase() + s.slice(1)

const mark = (x, cls = 'mark') => `<svg class="${cls}" viewBox="-298 -610 596 864" aria-hidden="true"><path fill-rule="evenodd" d="${x.symbol}"/></svg>`
export const swatch = c => `<i class="sw" style="--a:${esc(c.hex)};--b:${esc(c.swatch[0])};--c:${esc(c.swatch[1] ?? c.swatch[0])}"></i>`

// ——— the frame around every page
export function frame(x, body, current = '') {
  const nav = (page, text) => `<a href="${x.href(page)}"${current === page ? ' aria-current="page"' : ''}>${text}</a>`
  return `<a class="skip" href="#main">Skip to the page</a>
<header class="top"><nav aria-label="Shop">${nav('shop', 'Shop')}${nav('about', 'Why noon')}</nav>
<a class="home" href="${x.href('home')}" aria-label="Meridian, front page">${mark(x)}</a>
<button class="bagbtn" id="bagbtn" type="button" aria-haspopup="dialog">Bag <b id="count">0</b></button></header>
${body}
<footer class="foot"><div class="noonline" id="noonline"></div>
<form class="listform" data-list><h2>Hear it before noon</h2><p>One email before the next drop. Nothing else.</p>
<div class="field"><label for="foot-email">Email</label><input id="foot-email" name="email" type="email" autocomplete="email" required maxlength="200"><button class="btn" type="submit" disabled data-wait>Put me on the list</button></div><p class="said" role="status"></p></form>
<nav aria-label="More"><a href="${x.href('sizes')}">Sizes</a><a href="${x.href('help')}">Shipping and returns</a><a href="${x.href('help', 'contact')}">Write to us</a><a href="${x.href('privacy')}">Privacy</a><a href="${x.href('terms')}">Terms</a></nav>
<fieldset class="light" id="light"><legend>Light in the shop</legend>${[['', 'Your time'], ['06', 'Dawn'], ['12', 'Noon'], ['18', 'Dusk'], ['00', 'Night']].map(([v, t]) => `<label><input type="radio" name="light" value="${v}"${v ? '' : ' checked'}><span>${t}</span></label>`).join('')}</fieldset>
<p class="made" id="madeby">Meridian. ${LINE}</p></footer>
<dialog class="bag" id="bag" aria-label="Your bag"><div id="bagbox"></div></dialog>`
}

// ——— front page: the hand stands still at noon and the day turns under it
export function home(x) {
  const { cat } = x, day = cat.dial.map(d => ({ ...d, p: piece(cat, d.code) }))
  const ticks = Array.from({ length: 60 }, (_, i) => i % 5 ? `<path d="M0-497v13" transform="rotate(${i * 6})"/>` : '').join('')
  const marks = day.map((d, i) => `<g transform="rotate(${i * 30})"><path class="lancet" d="M0-500l5.5 17v21h-11v-21z"/><text y="-438">${i + 1}</text></g>`).join('')
  return { title: 'Meridian', desc: `${LINE} ${cat.pieces.length} pieces designed for dawn, noon, dusk and midnight.`, page: 'home', html: `<main id="main" class="front" data-page="home">
<section class="day" id="day" aria-label="The first twelve pieces">
<h1 class="name"><svg class="word" id="word" viewBox="0 -2 492 104" role="img" aria-label="Meridian"><path d="${x.word}"/></svg></h1><i class="brass"></i><img class="sun" src="${x.img('window.webp')}" alt="" width="456" height="624">
<div class="wheel" id="wheel" aria-hidden="true"><svg class="rim" viewBox="-500 -500 1000 1000"><circle r="498"/>${ticks}${marks}</svg>
${day.map((d, i) => `<span class="hang" data-i="${i}" data-h="${d.p.hour}"><img data-src="${x.mid(d.code, d.color, d.side)}" alt="" width="800" height="1000">${i ? '' : `<noscript><img src="${x.mid(d.code, d.color, d.side)}" alt=""></noscript>`}</span>`).join('')}</div>
<ol class="track" id="track">${day.map((d, i) => `<li><a href="${x.href('piece', d.p.slug, d.color)}" data-i="${i}" draggable="false">${esc(d.p.name)}, ${low(shirt(cat, d.p).name)}</a></li>`).join('')}</ol>
<button class="step back" id="back" type="button" aria-label="Earlier piece"></button><button class="step on" id="next" type="button" aria-label="Later piece"></button>
<div class="tell" id="tell">${day.map((d, i) => `<article data-i="${i}"${i ? ' hidden' : ''}><p class="when">${when(cat, d.p.hour)}</p><h2>${esc(d.p.name)}</h2><p class="line">${esc(d.p.line)}</p><a class="go" href="${x.href('piece', d.p.slug, d.color)}">${esc(shirt(cat, d.p).name)}, <span data-price="${d.code}">${money(priceOf(cat, d.p))}</span></a></article>`).join('')}</div>${x.first || ''}
</section>
<section class="gate" id="gate" hidden></section>
<section class="four" aria-label="Shop by hour">${cat.four.map(({ code, color, side }) => [piece(cat, code).hour, code, color, side]).map(([h, c, n, v]) => `<a href="${x.href('shop', h)}" data-hour="${h}"><img${v === 'w' ? ` class="full" src="${x.worn(c)}" width="1200" height="1600"` : ` src="${x.mid(c, n, v)}" width="800" height="1000"`} alt="" loading="lazy"><span><b>${hourOf(cat, h).time}</b>${HOURS[h]}</span></a>`).join('')}</section>
<section class="hold"><h2>Before it leaves, it gets a tag, a label and one silver eyelet</h2>
<figure class="a"><img src="${x.img('tag.webp')}" alt="A cream hang tag on a waxed cord, half in shadow, printed with the name, hour, latitude and cloth of one sweater." width="1040" height="1300" loading="lazy"><figcaption>The tag reads like a watch certificate: name, hour, latitude, cloth, number.</figcaption></figure>
<figure class="b"><img src="${x.img('label.webp')}" alt="A dark red woven label inside the neck of a black sweater, with a size tab and a polished silver eyelet above it." width="1380" height="920" loading="lazy"><figcaption>Woven neck label. The eyelet above it goes right through and marks noon on your back.</figcaption></figure>
<figure class="c"><img src="${x.img('box.webp')}" alt="A dark red box with a sundial for a lid. A brass hand throws its shadow across the hour lines." width="1380" height="920" loading="lazy"><figcaption>The box is a sundial. Stand the hand up, lay the line north to south, and at solar noon the shadow falls on it.</figcaption></figure></section>
<a class="all" href="${x.href('shop')}"><b>${x.cat.pieces.length}</b><span>See all of them</span></a></main>` }
}

// ——— the chart: kinds of garment down, four hours across
// On the real site a small picture holds the place, and the big one with all ten views comes when the cell is nearly on the screen.
const NUMBER = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen']
const from = (cat, g) => { const all = cat.pieces.filter(p => p.garment === g.code).map(p => priceOf(cat, p)), low = Math.min(...all); return (Math.max(...all) > low ? 'from ' : '') + money(low) }
const cell = (x, p) => { const g = shirt(x.cat, p); return `<a class="cell" href="${x.href('piece', p.slug)}" data-hour="${p.hour}" data-code="${p.code}" style="--lead:${p.lead};--side:${p.side === 'b' ? 1 : 0}"><span class="pic">${x.first ? `<img data-src="${x.sheet(p.code)}" alt="" width="2200" height="1100"><img class="pre" src="${x.small(p.code, p.lead)}" alt="${esc(p.name)}, ${low(g.name)}" width="320" height="400" loading="lazy">` : `<img src="${x.sheet(p.code)}" alt="${esc(p.name)}, ${low(g.name)}" width="2200" height="1100" loading="lazy">`}</span><span class="cap"><b>${esc(p.name)}</b><i data-state="${p.code}"></i></span></a>` }
export function shop(x) {
  const { cat } = x
  return { title: `All ${cat.pieces.length} pieces`, desc: `${NUMBER[cat.garments.length]} garments, each designed four times: for dawn, noon, dusk and midnight.`, page: 'shop', html: `<main id="main" class="chart" data-page="shop">
<header class="head"><h1>${NUMBER[cat.garments.length]} garments, four hours each</h1></header>
<nav class="jump" aria-label="Garments">${cat.garments.map(g => `<a href="#g-${g.code}" data-jump="g-${g.code}">${esc(g.name)}</a>`).join('')}</nav>
<div class="hourbar" role="group" aria-label="Hours">${cat.hours.map(h => `<button type="button" data-only="${h.id}" data-hour="${h.id}" aria-pressed="false"><b>${h.time}</b><span>${h.name}</span></button>`).join('')}</div>
<div class="rows" id="rows">${cat.garments.map(g => `<section class="row" id="g-${g.code}"><h2>${esc(g.name)}<span data-from="${g.code}">${from(cat, g)}</span></h2><p>${esc(g.fabric)}</p><div class="cells">${cat.hours.map(h => cell(x, cat.pieces.find(p => p.garment === g.code && p.hour === h.id))).join('')}</div></section>`).join('')}</div>
<fieldset class="latbar" id="latbar"><legend>Turn all ${cat.pieces.length} to</legend><label class="best"><input type="radio" name="all" value="" checked><span>Mixed<small>our pick</small></span></label>${[['66N', 'cold'], ['23N', 'coffee'], ['0', 'oxblood'], ['23S', 'pine'], ['66S', 'black']].map(([l, t], i) => `<label><input type="radio" name="all" value="${i}"><span>${lat(l)}<small>${t}</small></span></label>`).join('')}</fieldset></main>` }
}

// ——— one piece
const DIM = ['Chest', 'Length', 'Shoulder', 'Sleeve']
function slide(x, p, g, v, alt, i) {
  const src = i ? 'data-src' : 'src', first = i ? '' : ' id="shot" fetchpriority="high"'
  if (v === 'f' || v === 'b') return `<img${first} ${src}="${x.pic(p.code, p.lead, v)}" alt="${esc(alt)}, ${v === 'b' ? 'back' : 'front'}" width="1200" height="1500" draggable="false">${i ? '' : x.early || ''}`
  if (v === 'w') return `<img ${src}="${x.worn(p.code)}" alt="A man in ${esc(alt)}." width="1200" height="1600" draggable="false">`
  if (v === 'z') return `<img ${src}="${x.close(p.code, p.lead)}" alt="${esc(alt)}, close up" width="1200" height="1500" draggable="false">`
  // the front once more, dimmed, with four measuring lines laid over it. The lines come from the line file, in the photo's own 800 x 1000.
  const [nx, ny, sx, sy, px, py, hem, cx, cy, top] = p.plan, X = a => Math.round(400 + (a - 400) * .86), Y = a => Math.round(512 + (a - 500) * .86), R = a => X(800 - a), up = Y(top) - 30, short = cy < 700
  const lines = `M${X(sx)} ${up}H${R(sx)}M${X(sx)} ${up - 9}v18M${R(sx)} ${up - 9}v18M${X(px) + 5} ${Y(py) + 10}H${R(px) - 5}M${X(px) + 5} ${Y(py) + 1}v18M${R(px) - 5} ${Y(py) + 1}v18M${R(nx)} ${Y(ny)}V${Y(hem)}M${R(nx) - 9} ${Y(ny)}h18M${R(nx) - 9} ${Y(hem)}h18` + (short ? `M${X(sx) - 24} ${Y(sy) - 8}L${X(cx) - 24} ${Y(cy) - 8}` : `M${X(sx) - 22} ${Y(sy) - 12}C${X(96)} ${Y(262)} ${X(74)} ${Y(390)} ${X(48)} ${Y(500)}S${X(cx) - 24} ${Y(700)} ${X(cx) - 24} ${Y(cy)}`)
  const at = [[X(short ? 392 : 316), Y(py) + 24, 'c'], [R(nx) + 14, Y(690), ''], [400, up - 10, 'c up'], [X(cx) - 24, Y(cy) + (short ? 44 : 22), '']]
  return `<div class="plan"><img ${src}="${x.pic(p.code, p.lead, 'f')}" alt="${esc(p.name)} with four measurements: chest, length, shoulder and sleeve" width="1200" height="1500" draggable="false"><svg viewBox="0 0 800 1000" aria-hidden="true"><path class="thin" d="M${X(sx)} ${up + 9}V${Y(sy)}M${R(sx)} ${up + 9}V${Y(sy)}"/><path d="${lines}"/></svg>${at.map(([a, b, k], n) => `<p class="${k}" style="left:${(a / 8).toFixed(1)}%;top:${(b / 10).toFixed(1)}%"><b data-dim="${n}">${inches(g.chart.rows.M[n])} in</b><span>${DIM[n]}, <i data-cm="${n}">${g.chart.rows.M[n]} cm</i></span></p>`).join('')}</div>`
}
export function one(x, p) {
  const { cat } = x, g = shirt(cat, p), c = p.colors[p.lead], l = cat.lats[p.lead], kin = cat.pieces.filter(q => q.garment === p.garment && q !== p)
  const alt = `${p.name}, ${low(g.name)} in ${c.name}`, views = viewsOf(p)
  return { title: `${p.name}, ${low(g.name)}`, desc: p.line, page: 'piece', hour: p.hour, image: x.pic(p.code, p.lead, p.side), html: `<main id="main" class="piece" data-page="piece" data-code="${p.code}" data-hour="${p.hour}">
<div class="pair"><section class="stage" id="stage" aria-label="Pictures"><i class="brass"></i>
<div class="view" id="view" tabindex="0" role="group" aria-label="Pictures, swipe for the next one">${views.map((v, i) => `<figure class="slide ${v}" data-v="${v}">${slide(x, p, g, v, alt, i)}</figure>`).join('')}</div>
<div class="views" role="group" aria-label="View">${views.map((v, i) => `<button type="button" data-v="${v}" aria-pressed="${!i}">${VIEW[v]}</button>`).join('')}</div>
<p class="hint" id="hint"></p></section>
<section class="buy" aria-label="Choose and buy"><p class="when"><a href="${x.href('shop', p.hour)}">${when(cat, p.hour)}</a></p><h1>${esc(p.name)}</h1><p class="what">${esc(g.name)}<b data-price="${p.code}">${money(priceOf(cat, p))}</b></p>
<form id="pick"><fieldset class="lats"><legend>Color: <b id="colorname">${esc(c.name)}</b></legend>${p.colors.map((q, i) => `<label title="${esc(q.name)}"><input type="radio" name="color" value="${i}"${i === p.lead ? ' checked' : ''}>${swatch(q)}<span>${lat(cat.lats[i])}</span><em>${esc(q.name)}</em></label>`).join('')}</fieldset>
<fieldset class="sizes"><legend>Size <a href="${x.href('sizes', g.code)}">Size chart</a></legend>${g.sizes.map(s => `<label><input type="radio" name="size" value="${s}"><span>${s}</span></label>`).join('')}</fieldset>
<p class="note" id="note" role="status"></p><button class="btn main" id="add" type="submit" disabled data-wait>Add to bag</button><noscript><p>Buying needs JavaScript. Please switch it on for this site.</p></noscript></form>
<div class="wait" id="wait" hidden></div><p class="terms" id="shipnote">30 days to send it back.</p></section></div>
<section class="says"><p class="line">${esc(p.line)}</p><p>${esc(p.story)}</p></section>
<section class="facts"><dl><div><dt>How it’s made</dt><dd>${esc(p.technique)}</dd></div><div><dt>Where it sits</dt><dd>${esc(p.print)}</dd></div><div><dt>Cloth</dt><dd>${esc(g.fabric)}</dd></div><div id="madeof" hidden><dt>Made of</dt><dd></dd></div><div><dt>Fit</dt><dd>${esc(g.fit)}</dd></div><div><dt>Washing</dt><dd>${esc(g.care)}</dd></div></dl>
<div class="card" aria-label="The tag on this piece"><i class="eye"></i><svg viewBox="0 -2 492 104" aria-hidden="true"><path d="${x.word}"/></svg><h2>${esc(p.name)}</h2><dl><div><dt>Garment</dt><dd>${esc(g.name)}</dd></div><div><dt>Hour</dt><dd>${hourOf(cat, p.hour).name}, ${p.hour}:00</dd></div><div><dt>Latitude</dt><dd id="taglat">${lat(l)}</dd></div><div><dt>Color</dt><dd id="tagcolor">${esc(c.name)}</dd></div><div><dt>Number</dt><dd id="tagno">${tagNo(p, l)}</dd></div></dl></div></section>
<section class="kin"><h2>The same ${low(g.name)} at other hours</h2><div class="cells">${kin.map(q => cell(x, q)).join('')}</div></section>
<div class="stick" id="stick" hidden><span><b>${esc(p.name)}</b><i id="stickwhat"></i></span><button class="btn main" id="stickadd" type="button">Add to bag</button></div></main>` }
}

// ——— size charts
export function sizes(x) {
  const { cat } = x
  return { title: 'Sizes', desc: 'Every garment measured flat, in inches and centimeters.', page: 'sizes', html: `<main id="main" class="page sizesp" data-page="sizes"><header class="head"><h1>Sizes</h1><p>Every number is the garment itself, laid flat. The quickest way to be sure: measure one you already like and compare.</p>
<fieldset class="units" id="units"><legend class="sr">Units</legend><label><input type="radio" name="unit" value="in" checked><span>Inches</span></label><label><input type="radio" name="unit" value="cm"><span>Centimeters</span></label></fieldset></header>
${cat.garments.map(g => `<section id="s-${g.code}"><h2>${esc(g.name)}</h2><p>${esc(g.fit)}</p><div class="scroll" tabindex="0" role="region" aria-label="${esc(g.name)} sizes"><table><thead><tr><th scope="col">Size</th>${g.chart.cols.map(c => `<th scope="col">${esc(c)}</th>`).join('')}</tr></thead><tbody>${Object.entries(g.chart.rows).map(([s, r]) => `<tr><th scope="row">${s}</th>${r.map(v => typeof v === 'number' ? `<td data-cm="${v}">${inches(v)}</td>` : `<td>${esc(v)}</td>`).join('')}</tr>`).join('')}</tbody></table></div></section>`).join('')}</main>` }
}

// ——— words
const fill = t => esc(t).replace(/\{(\w+)\}/g, '<span data-set="$1">…</span>')
export const about = x => ({ title: 'Why noon', desc: ABOUT[0][1], page: 'about', html: `<main id="main" class="page aboutp" data-page="about"><section class="nave"><img src="${x.img('nave.webp')}" alt="A dark stone nave. One beam of sun falls from a hole in the roof onto a brass line in the floor." width="1280" height="960"><h1>${ABOUT[0][0]}</h1></section>${ABOUT.map(([t, ...ps], i) => `<section class="tellit">${i ? `<h2>${t}</h2>` : ''}${ps.map(p => `<p>${p}</p>`).join('')}</section>`).join('')}<a class="all" href="${x.href('shop')}"><b>${x.cat.pieces.length}</b><span>See all of them</span></a></main>` })
export const help = x => ({ title: 'Shipping, returns and care', desc: 'How we ship, how to send something back, how to wash it, and how to reach us.', page: 'help', html: `<main id="main" class="page" data-page="help"><header class="head"><h1>Shipping, returns and care</h1></header>${HELP.map(s => `<section class="qa" id="${s.id}"><h2>${s.title}</h2><div>${s.text.map(t => t.europe ? `<p data-europe hidden>${fill(t.europe)}</p>` : `<p>${fill(t)}</p>`).join('')}</div></section>`).join('')}
<section class="qa" id="contact"><h2>Write to us</h2><form id="write"><p class="mailto" id="mailto" hidden></p><div class="field"><label for="w-email">Your email</label><input id="w-email" name="email" type="email" autocomplete="email" required maxlength="200"></div><div class="field"><label for="w-order">Order number, if you have one</label><input id="w-order" name="order" autocomplete="off" maxlength="20"></div><div class="field"><label for="w-text">Message</label><textarea id="w-text" name="text" rows="6" required maxlength="3000"></textarea></div><button class="btn main" type="submit" disabled data-wait>Send</button><p class="said" role="status"></p></form></section></main>` })
const legal = (title, desc, page, list) => () => ({ title, desc, page, html: `<main id="main" class="page" data-page="${page}"><header class="head"><h1>${title}</h1></header>${list.map(([t, p]) => `<section class="qa"><h2>${t}</h2><div><p>${fill(p)}</p></div></section>`).join('')}</main>` })
export const privacy = legal('Privacy', 'What we keep, why, and for how long.', 'privacy', PRIVACY)
export const terms = legal('Terms', 'The rules for buying from us, in plain words.', 'terms', TERMS)
export const bag = () => ({ title: 'Your bag', desc: 'What you picked.', page: 'bag', html: '<main id="main" class="page bagpage" data-page="bag"><div id="bagpage"></div></main>' })
export const order = () => ({ title: 'Your order', desc: 'Your order and where it is.', page: 'order', html: '<main id="main" class="page orderp" data-page="order"><div id="orderbox"><p class="loading">Looking up your order…</p></div></main>' })
export const lost = x => ({ title: 'Nothing here', desc: 'This page does not exist.', page: 'lost', html: `<main id="main" class="page lostp" data-page="lost"><img src="${x.pic('ho00', 4, 'f')}" alt="Exit 12, a black hoodie whose silver zip leaves the middle and curves off to one side." width="1200" height="1500"><div><h1>That was not the exit</h1><p>There is nothing at this address. The clothes are this way.</p><a class="btn main" href="${x.href('shop')}">See all ${x.cat.pieces.length}</a></div></main>` })

// every page of the site, for the builder and the preview
export const routes = cat => [['home', '', home], ['shop', '', shop], ['sizes', '', sizes], ['about', '', about], ['help', '', help], ['privacy', '', privacy], ['terms', '', terms], ['bag', '', bag], ['order', '', order], ...cat.pieces.map(p => ['piece', p.slug, x => one(x, p)])]
