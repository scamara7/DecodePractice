// The desk: the back office of the store.
// mount(root, {api, picture, catalog, onSettings}) draws it into root. Returns close(), which also carries go(tab).
// Nothing here is global, and it never opens windows, prints or uses browser dialogs.

const TABS = [['today', 'Today'], ['orders', 'Orders'], ['stock', 'Stock'], ['pieces', 'Pieces'], ['drop', 'Drop'], ['more', 'More']];
const STATES = { hold: 'Paying now', paid: 'To ship', shipped: 'Shipped', delivered: 'Delivered', refunded: 'Refunded', lapsed: 'Not paid' };
const FILTERS = [['paid', 'To ship'], ['shipped', 'Shipped'], ['delivered', 'Delivered'], ['refunded', 'Refunded'], ['', 'All'], ['hold', 'Paying now'], ['lapsed', 'Not paid']];
const CARRIERS = ['USPS', 'UPS', 'FedEx', 'DHL', 'Canada Post', 'Royal Mail', 'Other'];
const ON = { on: 'On sale', soon: 'Coming soon', off: 'Hidden' };
const MODES = { soon: 'Closed', drop: 'Drop', open: 'Open' };
const LOW = 3;
const DAY = 864e5;

/* ---------- html, escaped by default ---------- */
class Html { constructor(s) { this.s = s; } }
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const put = (v) => v instanceof Html ? v.s : Array.isArray(v) ? v.map(put).join('') : v === false || v == null ? '' : esc(v);
const h = (t, ...v) => new Html(t.reduce((a, s, i) => a + put(v[i - 1]) + s));

/* ---------- redraw without losing focus, typing or scroll: change only what differs ---------- */
const keyOf = (n) => n.nodeType === 1 ? n.id || n.getAttribute('data-key') || '' : '';
function patch(a, b) {
  if (a.nodeType !== 1) { if (a.nodeValue !== b.nodeValue) a.nodeValue = b.nodeValue; return; }
  for (const { name } of [...a.attributes]) if (!b.hasAttribute(name) && name !== 'style') a.removeAttribute(name);
  for (const { name, value } of [...b.attributes]) if (a.getAttribute(name) !== value) a.setAttribute(name, value);
  if (a.tagName === 'INPUT') {
    if (a.type === 'checkbox' || a.type === 'radio') a.checked = b.hasAttribute('checked');
    else if (a.value !== (b.getAttribute('value') ?? '')) a.value = b.getAttribute('value') ?? '';
  } else if (a.tagName === 'TEXTAREA') { if (a.value !== b.value) a.value = b.value; } else {
    patchAll(a, b);
    if (a.tagName === 'SELECT') a.value = b.value;
  }
}
function patchAll(a, b) {
  let at = a.firstChild;
  for (const n of [...b.childNodes]) {
    const key = keyOf(n);
    let m = at;
    if (key) while (m && keyOf(m) !== key) m = m.nextSibling;
    else if (m && keyOf(m)) m = null;
    if (m && m.nodeType === n.nodeType && m.nodeName === n.nodeName) {
      if (m === at) at = at.nextSibling; else a.insertBefore(m, at);
      patch(m, n);
    } else a.insertBefore(n, at);
  }
  while (at) { const next = at.nextSibling; at.remove(); at = next; }
}

/* ---------- words and numbers ---------- */
const many = (n, one, more = one + 's') => `${n.toLocaleString('en-US')} ${n === 1 ? one : more}`;
const list = (a) => a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`;
const first = (name) => String(name || '').trim().split(/\s+/)[0];
const lower = (s) => s.charAt(0).toLowerCase() + s.slice(1);
const split = (name) => name.replace(/(\w{6,})(tions?)\b/, '$1\u00AD$2'); // where a long word may break in a narrow tile
const every = (garment) => `every ${/(shorts|pants)$/i.test(garment) ? 'pair of ' : ''}${lower(garment)}`;
// "150", "$150.00", "1,150" are read; "12,50" is not guessed at.
function cents(text) {
  const s = String(text).trim().replace(/^\$\s*/, '');
  return /^(\d+|\d{1,3}(,\d{3})+)(\.\d{1,2})?$/.test(s) ? Math.round(parseFloat(s.replace(/,/g, '')) * 100) : null;
}
const plain = (c) => c % 100 ? (c / 100).toFixed(2) : String(c / 100);
const whole = (text, max = 9999) => /^\d{1,5}$/.test(String(text).trim()) && +text <= max ? +text : null;
const fmt = (o) => new Intl.DateTimeFormat('en-US', o);
const CLOCK = { hour: 'numeric', minute: '2-digit' };
let regions; // built once; old browsers show the code instead
function country(code) {
  try { regions ??= new Intl.DisplayNames(['en'], { type: 'region' }); return regions.of(code) || code; } catch { return code; }
}

export function mount(root, { api, picture, catalog, onSettings } = {}) {
  const doc = root.ownerDocument, win = doc.defaultView;
  const S = {
    ready: false, out: false, tab: 'today', data: {}, fail: {}, form: {}, busy: '', said: {}, sure: '',
    filter: null, q: '', order: null, pack: null, piece: null, cell: null, more: null, stockLow: false,
    stock: {}, pieces: {}, back: null, carrier: 'USPS',
  };
  root.classList.add('desk');
  root.innerHTML = '<div class="view"></div><p class="hide" aria-live="polite"></p>';
  const view = root.firstChild, live = root.lastChild;
  let P = {}, G = {}, cat;

  /* ---------- catalog look-ups ---------- */
  function learn(c) {
    cat = c;
    for (const g of c.garments) G[g.code] = { ...g, pieces: [] };
    for (const p of c.pieces) { P[p.code] = { ...p, g: G[p.garment], hour: c.hours.find((x) => x.id === p.hour) }; G[p.garment].pieces.push(P[p.code]); }
  }
  const sku = (p, i, size) => `${p.code}-${cat.lats[i]}-${size}`.toUpperCase();
  function read(s) {
    const [code, lat, size] = String(s).split('-');
    const p = P[code.toLowerCase()], i = cat.lats.indexOf(lat);
    if (!p || i < 0) return null;
    return { p, i, size, color: p.colors[i].name, tag: `MRD-${p.garment.toUpperCase()}-${p.hour.id}00-${lat}` };
  }
  const currency = () => (S.data.settings?.currency || S.data.home?.currency || 'usd').toUpperCase();
  const cash = (c, cur = currency()) => new Intl.NumberFormat('en-US', { style: 'currency', currency: cur.toUpperCase() }).format(c / 100);
  const sign = () => cash(0).replace(/[\d.,\s]/g, '');
  const unit = () => currency() === 'USD' ? 'dollars' : currency();
  const now = () => api.now?.() ?? Date.now();
  const dayStart = (t) => new Date(t).setHours(0, 0, 0, 0);
  function when(t) {
    if (!t) return '';
    const days = Math.round((dayStart(now()) - dayStart(t)) / DAY), at = fmt(CLOCK).format(t);
    if (days === 0) return `today, ${at}`;
    if (days === 1) return `yesterday, ${at}`;
    return fmt({ month: 'short', day: 'numeric', ...(Math.abs(days) > 300 && { year: 'numeric' }), ...CLOCK }).format(t);
  }
  function since(t) {
    const d = Math.round((dayStart(now()) - dayStart(t)) / DAY);
    return d < 1 ? 'today' : d === 1 ? 'yesterday' : `${d} days ago`;
  }
  // The last argument of picture() is the width it is drawn at, in case smaller files exist.
  const img = (code, i, side, cls = '') => h`<span class="pic ${cls}" data-key="${code}${i}${side}"><img src="${picture(code, i, side, cls ? 64 : 112)}" alt="" loading="lazy" decoding="async"></span>`;

  /* ---------- talking to the server ---------- */
  const oops = (e) => {
    if (e?.lost) return 'The store did not answer. Check your signal, then try again.';
    if (e?.status && e.message) return e.message;
    console.error(e);
    return 'Something went wrong on this page. Reload it, then check whether the change is there.';
  };
  async function call(path, body) {
    try { return await api(path, body); } catch (e) {
      if (e?.status === 401 && path !== 'in') { S.out = true; S.ready = true; }
      throw e?.status ? e : { lost: true };
    }
  }
  const changed = () => { try { onSettings?.(S.data.settings); } catch (e) { console.error(e); } }; // the page around the desk may be showing the store
  const asked = {};
  async function load(name, path = name) {
    const turn = asked[name] = (asked[name] || 0) + 1; // only the latest answer counts
    try {
      const got = await call(path);
      if (turn === asked[name]) { S.data[name] = got; delete S.fail[name]; }
    } catch (e) { if (turn === asked[name]) S.fail[name] = oops(e); }
    if (turn === asked[name]) draw();
  }
  // Runs one action: shows it is working, then says what happened, right where it was pressed.
  async function run(key, work) {
    if (S.busy) return;
    S.busy = key; S.said = {}; S.sure = ''; draw();
    let text, bad = false;
    try { text = await work(); } catch (e) { bad = true; text = e instanceof Stop ? e.message : oops(e); }
    S.busy = '';
    if (text) say(key, text, bad);
    draw();
    // The button that was pressed may be gone. Put the reader on the answer instead of nowhere.
    if (!view.contains(doc.activeElement)) (view.querySelector('.told') || view.querySelector('h1'))?.focus({ preventScroll: true });
  }
  class Stop extends Error {}
  function say(key, text, bad = false) {
    S.said = { [key]: { text, bad } };
    speak(text);
  }
  const val = (name, start = '') => S.form[name] ?? start;
  const clear = (...names) => names.forEach((n) => delete S.form[n]);

  /* ---------- small parts ---------- */
  const told = (key) => S.said[key] && h`<p tabindex="-1" class="told ${S.said[key].bad ? 'bad' : ''}">${S.said[key].text}</p>`;
  const btn = (label, act, { cls = '', key = act, data = {}, off = false, type = 'button', wait } = {}) => {
    const mine = S.busy === key && wait;
    const extra = new Html(Object.entries(data).map(([k, v]) => ` data-${k}="${esc(v)}"`).join(''));
    return h`<button type="${type}" class="btn ${cls}" ${type === 'submit' ? '' : h`data-do="${act}"`}${extra} ${off || S.busy ? h`aria-disabled="true"` : ''}>${mine ? wait : label}</button>`;
  };
  const field = (name, label, { start = '', type = 'text', mode, hint, cls = '', area, auto = 'off', max } = {}) => {
    const v = val(name, start), bad = S.said[name];
    const about = hint || bad ? h`aria-describedby="${name}-h"` : '';
    const common = h`id="${name}" name="${name}" autocomplete="${auto}" ${about} ${bad?.bad ? h`aria-invalid="true"` : ''} ${mode && h`inputmode="${mode}"`} ${max && h`maxlength="${max}"`}`;
    return h`<div class="field ${cls}"><label for="${name}">${label}</label>${area
      ? h`<textarea ${common} rows="${area}">${v}</textarea>`
      : h`<input type="${type}" ${common} value="${v}">`}${(hint || bad) && h`<p class="hint ${bad?.bad ? 'bad' : ''}" id="${name}-h">${bad?.text || hint}</p>`}</div>`;
  };
  const pick = (name, label, options, start, cls = '') => {
    const v = String(val(name, start));
    return h`<div class="field ${cls}"><label for="${name}">${label}</label><span class="sel"><select id="${name}" name="${name}">${options.map(([k, t]) => h`<option value="${k}" ${k === v && 'selected'}>${t}</option>`)}</select></span></div>`;
  };
  const tick = (name, label, start = false) => h`<label class="tick"><input type="checkbox" name="${name}" id="${name}" ${val(name, start) && 'checked'}><span>${label}</span></label>`;
  const title = (text, extra) => h`<header class="top"><h1 tabindex="-1">${text}</h1>${extra}</header>`;
  const backTo = (label) => h`<button type="button" class="back" data-do="back">Back to ${label}</button>`;
  // Shows the data, or says in words that it is on its way or why it is not here.
  function need(name, path, what, show) {
    if (S.data[name]) return h`${S.fail[name] && h`<p class="told bad">${S.fail[name]} This may be out of date.</p>`}${show(S.data[name])}`;
    if (S.fail[name]) return h`<div class="wait"><p class="bad">${S.fail[name]}</p>${btn('Try again', 'reload', { data: { name, path } })}</div>`;
    return h`<p class="wait">Loading ${what}</p>`;
  }
  // A list on the left and the open thing beside it. On a phone only one of the two shows.
  const two = (open, left, right, empty) => h`<div class="two ${open ? 'open' : ''}"><div class="left">${left}</div><div class="right" data-key="${open || 'none'}">${open ? right : h`<p class="wait">${empty}</p>`}</div></div>`;

  /* ---------- today ---------- */
  function today() {
    return h`${title('Today', h`<p class="soft">${fmt({ weekday: 'long', month: 'long', day: 'numeric' }).format(now())}</p>`)}${need('home', 'home', 'your store', (d) => h`
      ${payment(d)}
      <section class="first">
        ${d.to_ship ? h`<p class="huge">${d.to_ship}</p><div><h2>${d.to_ship === 1 ? 'order to ship' : 'orders to ship'}</h2>
          <p class="soft">Oldest first, one at a time.</p></div>${btn(S.pack && !S.pack.over ? 'Carry on packing' : 'Start packing', 'pack', { cls: 'main', wait: 'Getting the orders' })}${told('pack')}`
        : d.counted === false ? h`<div><h2>Count your stock first</h2><p class="soft">Every size starts at zero, so the shop calls it sold out. Type in what you have, or mark a piece made to order.</p></div>${btn('Go to stock', 'tab', { cls: 'main', data: { to: 'stock' } })}`
        : h`<div><h2>Nothing to ship</h2><p class="soft">New orders show up here as soon as they are paid.</p></div>`}
      </section>
      <section>
        <button type="button" class="row" data-do="more" data-to="messages"><span><b>${d.messages ? many(d.messages, 'message') + ' to answer' : 'No messages to answer'}</b></span><span class="soft">${d.messages ? 'Read' : 'See all'}</span></button>
        <button type="button" class="row" data-do="filter" data-to="hold"><span><b>${d.holds ? many(d.holds, 'customer') + ' paying now' : 'Nobody is paying right now'}</b></span><span class="soft">${d.holds ? 'See them' : ''}</span></button>
        ${d.flags > 0 && h`<button type="button" class="row" data-key="flags" data-do="filter" data-to=""><span><b>${many(d.flags, 'order needs', 'orders need')} a look</b></span><span class="soft">See them</span></button>`}
        <button type="button" class="row" data-do="tab" data-to="drop"><span><b>${modeLine(d)}</b></span><span class="soft">Change</span></button>
        ${d.who === false && h`<button type="button" class="row" data-key="who" data-do="more" data-to="settings"><span><b>Say who you are before you open</b><span class="soft"> Company, address and email</span></span><span class="soft">Fill in</span></button>`}
        ${d.made_of > 0 && h`<button type="button" class="row" data-key="madeof" data-do="more" data-to="settings"><span><b>${many(d.made_of, 'garment')} without fiber and country</b><span class="soft"> Shoppers must see them before they buy</span></span><span class="soft">Fill in</span></button>`}
      </section>
      ${d.counted !== false && h`<section><h2>${d.low.some((x) => x.left) || !d.low.length ? 'Selling out' : 'Sold out'}</h2>
        ${d.low.length ? h`<ul class="rows">${d.low.map(({ sku: s, left }) => { const r = read(s); return r && h`<li data-key="${s}"><button type="button" class="row" data-do="low" data-sku="${s}">${img(r.p.code, r.i, r.p.side, 'small')}<span class="grow"><b>${r.p.name}, ${r.size}</b><span class="soft">${r.color}</span></span><span class="num ${left ? '' : 'none'}">${left ? `${left} left` : 'Sold out'}</span></button></li>`; })}</ul>`
        : h`<p class="soft">No size is down to ${LOW} or fewer.</p>`}
      </section>`}
      <section><h2>Sales</h2>
        <table class="sales"><thead><tr><td></td><th scope="col">Orders</th><th scope="col">Total</th></tr></thead><tbody>
        <tr><th scope="row">Today</th><td>${d.today.orders}</td><td>${cash(d.today.total)}</td></tr>
        <tr><th scope="row">This week</th><td>${d.week.orders}</td><td>${cash(d.week.total)}</td></tr></tbody></table>
      </section>`)}`;
  }
  const payment = (d) => h`${d.pay === 'off' && h`<p class="notice"><b>Payments are off.</b> Customers cannot buy until the Stripe key is set on the server.</p>`}${d.pay === 'test' && h`<p class="notice"><b>Payments are in test mode.</b> Orders are practice only. No real money moves.</p>`}${d.hook === false && d.pay !== 'off' && h`<p class="notice"><b>Stripe cannot report payments yet.</b> Orders still arrive, but can take a few minutes. Set the webhook secret on the server.</p>`}${d.deaf && h`<p class="notice"><b>Stripe’s messages do not arrive.</b> Somebody paid and the store heard it late. In Stripe, check the address of the webhook, and that its signing secret comes from the same mode as your key: test or live.</p>`}${d.mail === false && h`<p class="notice"><b>Emails are off.</b> Customers do not get a message when you ship. Send tracking numbers yourself.</p>`}`;
  const dateWords = (date, o = {}) => fmt({ month: 'long', day: 'numeric', timeZone: 'UTC', ...o }).format(Date.parse(date + 'T12:00:00Z'));
  const modeLine = (d) => d.mode === 'open' ? 'The store is open' : d.mode === 'drop' && d.drop_date ? `The drop opens at noon on ${dateWords(d.drop_date)}` : 'The store is closed, people can join the list';

  /* ---------- orders ---------- */
  const ordersPath = (before) => `orders?state=${S.filter ?? ''}&q=${encodeURIComponent(S.q.trim())}${before ? `&before=${encodeURIComponent(before)}` : ''}`;
  const getOrders = () => load('orders', ordersPath());
  function orders() {
    if (S.pack) return packing();
    const left = h`${title('Orders')}
      <form class="find" data-submit="find" role="search"><label for="q">Name, email or order number</label><input id="q" name="q" type="search" enterkeyhint="search" autocomplete="off" value="${S.q}"></form>
      <div class="picks" role="group" aria-label="Show">${FILTERS.map(([k, t]) => h`<button type="button" data-do="filter" data-to="${k}" aria-pressed="${String(S.filter === k)}">${t}</button>`)}</div>
      ${need('orders', ordersPath(), 'orders', (d) => d.orders.length ? h`<ul class="rows">${d.orders.map((o) => h`<li data-key="o${o.id}"><button type="button" class="row" data-do="open" data-id="${o.id}" ${S.order === o.id && h`aria-current="true"`}>
          <span class="grow"><b>${o.name || 'No name yet'}</b><span class="soft">${o.id}, ${many(o.count, 'piece')}${o.city && `, ${o.city}`}</span></span>
          <span class="end"><b>${cash(o.total, o.currency)}</b><span class="soft">${o.state === 'paid' ? 'To ship' : STATES[o.state]}, ${since(o.created)}${o.refunded && o.state !== 'refunded' ? ', part refunded' : ''}${o.flag && h`, <b>needs a look</b>`}</span></span></button></li>`)}</ul>
          ${d.next && btn('Show older orders', 'older', { cls: 'wide', wait: 'Loading' })}${told('older')}`
        : h`<p class="wait">${S.q.trim() ? `Nothing found for “${S.q.trim()}”.` : { paid: 'Nothing to ship. Every paid order is on its way.', shipped: 'No orders are on the road.', delivered: 'No orders are marked as delivered yet.', refunded: 'No refunded orders.', hold: 'Nobody is on the payment page right now.', lapsed: 'No unpaid orders.' }[S.filter] || 'No orders yet. The first one will show up here.'}</p>`)}`;
    return two(S.order && 'o-' + S.order, left, S.order && order(S.order), 'Pick an order to see it here.');
  }
  const addressLines = (a) => {
    if (!a) return [];
    if (typeof a === 'string') return a.split('\n');
    const place = a.country === 'US' || a.country === 'CA' || a.country === 'AU'
      ? [a.city, [a.state, a.postal_code].filter(Boolean).join(' ')].filter(Boolean).join(', ')
      : [[a.postal_code, a.city].filter(Boolean).join(' '), a.state].filter(Boolean).join(', ');
    return [a.line1, a.line2, place, a.country && country(a.country)].filter(Boolean);
  };
  const label = (o) => [o.name, ...addressLines(o.address)].filter(Boolean).join('\n');
  function addressBlock(o) {
    const lines = label(o).split('\n').filter(Boolean);
    return h`<section><h2>Send to</h2>${lines.length ? h`<address>${lines.map((x) => h`<span>${x}</span>`)}</address>${btn('Copy the address', 'copy', { key: 'copy-a', data: { what: 'a', text: lines.join('\n') } })}${told('copy-a')}` : h`<p class="soft">The address comes with the payment.</p>`}</section>`;
  }
  const line = (l, extra) => {
    const r = read(l.sku);
    if (!r) return h`<div class="item"><span class="grow"><b>${l.name || l.sku}</b><span class="tag">${l.sku}</span></span>${extra}</div>`;
    return h`<div class="item">${img(r.p.code, r.i, r.p.side)}<span class="grow"><b class="name">${r.p.name}</b><span>${r.p.g.name}, ${r.color}</span><span class="tag">${r.tag}</span><span class="size">Size ${r.size}${l.qty > 1 && h`, <b class="qty">${l.qty} pieces</b>`}</span>${l.price != null && !extra && h`<span class="soft">${cash(l.price * l.qty)}</span>`}${l.short ? h`<b class="bad">Sold out before it was paid. Make one, or refund it.</b>` : l.made && h`<span>Made to order</span>`}</span>${extra}</div>`;
  };
  function order(id) {
    const name = 'order-' + id;
    return h`${backTo('orders')}${need(name, 'order?id=' + id, 'the order', (o) => h`
      <header class="top"><h1 tabindex="-1">${o.name || 'No name yet'}</h1><p class="soft"><b class="state">${STATES[o.state]}.</b> Order ${o.id}, ${when(o.created)}</p></header>
      ${o.flag && h`<div class="notice"><p><b>Look at this one.</b> ${o.flag}</p>${btn('I have seen to it', 'unflag', { cls: 'quiet', data: { id: o.id }, wait: 'Saving' })}${told('unflag')}</div>`}
      <section><h2>${many(o.lines.reduce((n, l) => n + l.qty, 0), 'piece')}</h2><ul class="items">${o.lines.map((l) => h`<li>${line(l)}</li>`)}</ul></section>
      ${addressBlock(o)}${next(o)}
      ${o.email && h`<section><h2>Customer</h2><p>${o.name}</p>${o.email && h`<p><a href="mailto:${o.email}?subject=${encodeURIComponent('Your order ' + o.id)}">${o.email}</a></p>`}${o.phone && h`<p>${o.phone}</p>`}${o.email && h`<div class="acts">${btn('Copy the email', 'copy', { key: 'copy-e', data: { what: 'e', text: o.email } })}${o.link && !api.preview && btn('Copy their order link', 'copy', { key: 'copy-l', data: { what: 'l', text: o.link } })}</div>${told('copy-e')}${told('copy-l')}`}</section>`}
      <section><h2>Totals</h2><table class="totals"><tbody>
        <tr><th scope="row">Pieces</th><td>${cash(o.subtotal, o.currency)}</td></tr><tr><th scope="row">Shipping</th><td>${o.shipping ? cash(o.shipping, o.currency) : 'Free'}</td></tr>
        ${o.tax ? h`<tr><th scope="row">Tax</th><td>${cash(o.tax, o.currency)}</td></tr>` : ''}${o.discount ? h`<tr><th scope="row">Discount</th><td>${cash(-o.discount, o.currency)}</td></tr>` : ''}<tr class="sum"><th scope="row">Total</th><td>${cash(o.total, o.currency)}</td></tr>
        ${o.refunded ? h`<tr><th scope="row">Refunded</th><td>${cash(-o.refunded, o.currency)}</td></tr><tr class="sum"><th scope="row">Kept</th><td>${cash(o.total - o.refunded, o.currency)}</td></tr>` : ''}</tbody></table></section>
      ${refund(o)}
      <section><h2><label for="note-${o.id}">Note</label></h2><p class="soft">Only you see this.</p><textarea id="note-${o.id}" name="note-${o.id}" rows="2" maxlength="2000">${val('note-' + o.id, o.note || '')}</textarea>
        ${btn('Save the note', 'note', { data: { id: o.id }, wait: 'Saving', off: val('note-' + o.id, o.note || '') === (o.note || '') })}${told('note')}</section>
      <section><h2>What happened</h2><ol class="line">${history(o).map(([t, what]) => h`<li><span>${what}</span><span class="soft">${when(t)}</span></li>`)}</ol></section>`)}`;
  }
  function history(o) {
    const words = {
      paid: (d) => `Paid ${cash(o.total, o.currency)}${d === 'late' ? ', after the hold had run out' : ''}`, shipped: (d) => `Shipped${d && ', ' + d}`, delivered: () => 'Delivered',
      'back to packing': () => 'Shipping undone', refunded: (d) => `Refunded ${cash(+d || 0, o.currency)}`, 'refund refused': (d) => `A refund was refused: ${d}`,
      lapsed: () => 'Not paid, pieces back on the shelf', note: (d) => d ? 'Note changed' : 'Note removed', 'mail failed': (d) => `An email did not go out: ${d}`, 'flag cleared': () => 'Seen to', withdrawn: () => 'The customer withdrew from the order',
    };
    return [...(o.log || []).map((x) => [x.at, words[x.what]?.(x.detail) ?? x.what]), [o.created, 'Order started']];
  }
  const shipForm = (o, lead) => h`<form data-submit="ship" data-id="${o.id}" class="ship">${lead}
      <div class="pair">${pick('carrier-' + o.id, 'Carrier', CARRIERS.map((c) => [c, c]), S.carrier)}${field('tracking-' + o.id, 'Tracking number', { max: 60 })}</div>
      ${btn('Mark as shipped', 'ship', { type: 'submit', cls: 'main wide', wait: 'Saving' })}${told('ship')}</form>`;
  // The one thing to do next with this order.
  function next(o) {
    const track = o.tracking ? h`<p>${o.carrier} <b class="tag">${o.tracking}</b></p>${o.track && !api.preview && h`<p><a href="${o.track}" target="_blank" rel="noopener noreferrer">Follow the parcel</a></p>`}` : h`<p>${o.carrier || 'No carrier'}, no tracking number</p>`;
    if (o.state === 'paid') return h`<section class="next"><h2>To ship</h2>${told('undone')}${shipForm(o)}</section>`;
    if (o.state === 'shipped') return h`<section class="next"><h2>Shipped ${when(o.shipped)}</h2>${track}<div class="acts">${btn('Mark as delivered', 'deliver', { cls: 'main', data: { id: o.id }, wait: 'Saving' })}${btn('Undo shipped', 'unship', { data: { id: o.id }, wait: 'Undoing' })}</div>${told('deliver')}${told('unship')}${told('ship')}</section>`;
    if (o.state === 'delivered') return h`<section class="next"><h2>Delivered ${when(o.delivered)}</h2>${track}${told('deliver')}<div class="acts">${btn('Back to “To ship”', 'unship', { data: { id: o.id }, wait: 'Undoing' })}</div>${told('unship')}</section>`;
    if (o.state === 'refunded') return h`<section class="next"><h2>${o.total ? 'Refunded in full' : 'Called off'}</h2>${told('refund')}</section>`;
    if (o.state === 'hold') return h`<section class="next"><h2>Paying now</h2><p class="soft">The customer is on the payment page. The pieces are held for them until they pay or run out of time.</p>${btn('Ask Stripe now', 'check', { data: { id: o.id }, wait: 'Asking' })}${told('check')}</section>`;
    return h`<section class="next"><h2>Not paid</h2><p class="soft">The customer did not finish paying. The pieces went back on the shelf by themselves.</p></section>`;
  }
  // Pieces that came off a counted shelf and are not back on it yet.
  const counted = (o) => o.lines.some((l) => l.took > 0);
  // Only with the whole order, because nobody knows which piece a part of the money stands for. Ticked from the start when the order was not sent yet.
  const toShelf = (o) => counted(o) && val(`refund-${o.id}-kind`, 'all') === 'all' && !!val(`refund-${o.id}-shelf`, o.state === 'paid');
  function refund(o) {
    const left = o.total - (o.refunded || 0), free = !o.total, cur = o.currency; // free: paid with a 100% code, so it can only be called off
    if (!['paid', 'shipped', 'delivered'].includes(o.state) || (left <= 0 && !free)) return '';
    const k = 'refund-' + o.id, kind = val(k + '-kind', 'all'), amount = kind === 'all' ? left : cents(val(k + '-amount'));
    const shelf = toShelf(o);
    if (!S.form[k]) return h`<section><h2>Refund</h2>${told('refund')}${btn(free ? 'Call off this order' : 'Refund this order', 'refund-open', { data: { id: o.id } })}</section>`;
    if (S.form[k] === 'sure') {
      return h`<section class="ask" role="group" aria-labelledby="ask"><h2 id="ask" tabindex="-1">${free ? 'Call off this order' : `Refund ${cash(amount, cur)} to ${first(o.name) || 'the customer'}`}?</h2>
        <p>${free ? 'Nothing was paid, so no money moves and no email goes out.' : 'The money goes back to the card they paid with.'} This cannot be undone. ${shelf ? 'The pieces go back on the shelf.' : 'The stock numbers stay as they are.'}</p>
        <div class="acts">${btn(free ? 'Call it off' : `Refund ${cash(amount, cur)} to ${first(o.name) || 'the customer'}`, 'refund-do', { key: 'refund', cls: 'main', data: { id: o.id, amount }, wait: free ? 'Calling it off' : 'Sending the money back' })}${btn('Go back', 'refund-open', { data: { id: o.id } })}</div>${told('refund')}</section>`;
    }
    return h`<section><form data-submit="refund" data-id="${o.id}" data-left="${left}"><fieldset><legend>${free ? 'Call off this order' : 'Refund'}</legend>
      ${!free && h`<label class="tick"><input type="radio" name="${k}-kind" value="all" ${kind === 'all' && 'checked'}><span>${o.refunded ? 'All that is left' : 'All of it'}, ${cash(left, o.currency)}</span></label>
      <label class="tick"><input type="radio" name="${k}-kind" value="part" ${kind === 'part' && 'checked'}><span>Part of it</span></label>
      ${kind === 'part' && field(k + '-amount', 'How much', { mode: 'decimal', cls: 'short', hint: `Up to ${cash(left, cur)}` })}`}
      ${counted(o) ? kind === 'all' ? tick(k + '-shelf', 'Put the pieces back on the shelf', shelf) : h`<p class="soft">If a piece came back, add it under Stock.</p>` : h`<p class="soft">No stock to put back: these pieces are made to order, or are back already.</p>`}</fieldset>
      <div class="acts">${btn('Continue', 'x', { type: 'submit' })}${btn(free ? 'Keep the order' : 'Keep the money', 'refund-close', { data: { id: o.id } })}</div></form></section>`;
  }

  /* ---------- packing: one order at a time ---------- */
  function packing() {
    const k = S.pack;
    if (k.over) return h`${title('Packing done')}<section class="first"><p class="huge">${k.shipped}</p><div><h2>${k.shipped === 1 ? 'order shipped' : 'orders shipped'}</h2>${k.ids.length > k.shipped && h`<p class="soft">${many(k.ids.length - k.shipped, 'order')} left for later.</p>`}</div>${btn('Back to today', 'pack-stop', { cls: 'main' })}</section>`;
    const id = k.ids[k.at];
    return h`<header class="top"><h1 tabindex="-1">Order ${k.at + 1} of ${k.ids.length}</h1>${btn('Stop packing', 'pack-stop', { cls: 'quiet' })}</header>${told('packed')}
      ${need('order-' + id, 'order?id=' + id, 'the order', (o) => {
        const open = o.lines.filter((l) => !k.done[id + l.sku]).length;
        return h`<div class="pack" data-key="p${id}"><div>
          <p class="who"><b>${o.name}</b> <span class="soft">${id}, ${since(o.created)}</span></p>${o.note && h`<p class="notice"><b>Note.</b> ${o.note}</p>`}${o.flag && h`<p class="notice"><b>Look at this one.</b> ${o.flag}</p>`}
          <ul class="items check">${o.lines.map((l) => h`<li><label class="${k.done[id + l.sku] ? 'done' : ''}">${line(l, h`<input type="checkbox" name="done-${l.sku}" data-pack="${id + l.sku}" ${k.done[id + l.sku] && 'checked'} aria-label="${packLabel(l)}">`)}</label></li>`)}</ul></div>
          <div>${o.state !== 'paid' ? h`<p class="notice">This order is ${lower(STATES[o.state])} already. Go on to the next one.</p>` : open ? h`<p class="wait">Tap each piece as it goes in the box. ${many(open, 'piece')} to go.</p>` : h`${addressBlock(o)}<section>${shipForm(o)}</section>`}
          ${btn(k.at + 1 < k.ids.length ? 'Leave this one for later' : 'Leave it and finish', 'pack-skip', { cls: 'wide quiet' })}</div></div>`;
      })}`;
  }
  const packLabel = (l) => { const r = read(l.sku); return r ? `${l.qty > 1 ? l.qty + ' of ' : ''}${r.p.name}, ${r.color}, size ${r.size}, tag ${r.tag}` : l.sku; };

  /* ---------- stock ---------- */
  const row = (code) => S.data.stock?.pieces.find((p) => p.code === code);
  const leftOf = (s, base) => s in S.stock ? S.stock[s].to : base[s];
  function count(p) {
    const base = row(p.code)?.left || {}, all = Object.keys(base).map((s) => leftOf(s, base)), n = all.filter((x) => x !== null);
    return { sum: n.reduce((a, b) => a + b, 0), low: n.filter((x) => x > 0 && x <= LOW).length, out: n.filter((x) => x === 0).length, made: all.length - n.length, all: all.length };
  }
  const countWords = (c) => c.made === c.all ? 'Made to order' : c.out === c.all ? 'Sold out' : [c.low && `${c.low} low`, c.out && `${c.out} sold out`, c.made && `${c.made} to order`].filter(Boolean).join(', ');
  function stock() {
    const open = S.piece && P[S.piece];
    const left = h`${title('Stock')}${need('stock', 'stock', 'the stock', () => {
      const wanted = (p) => { const c = count(p); return !S.stockLow || c.low || c.out; };
      const groups = cat.garments.map((g) => [G[g.code], G[g.code].pieces.filter(wanted)]).filter(([, ps]) => ps.length);
      return h`<div class="picks" role="group" aria-label="Show"><button type="button" data-do="stock-low" data-to="" aria-pressed="${String(!S.stockLow)}">All ${cat.pieces.length} pieces</button><button type="button" data-do="stock-low" data-to="1" aria-pressed="${String(S.stockLow)}">Low or sold out</button></div>
      ${groups.length ? groups.map(([g, ps]) => h`<section class="group" data-key="g${g.code}"><h2>${g.name}</h2><ul class="tiles">${ps.map((p) => { const c = count(p); return h`<li data-key="s${p.code}"><button type="button" data-do="piece" data-code="${p.code}" ${S.piece === p.code && h`aria-current="true"`}>${img(p.code, 0, p.side)}<b>${split(p.name)}</b><span class="soft">${c.made === c.all || c.out === c.all ? '' : `${c.sum} left`}</span><span class="${c.out || c.low ? 'warn' : 'soft'}">${countWords(c)}</span></button></li>`; })}</ul></section>`)
        : h`<p class="wait">Nothing is low and nothing is sold out.</p>`}`;
    })}`;
    return h`${two(open && 's-' + S.piece, left, open && S.data.stock && pieceStock(open), 'Pick a piece to see its colors and sizes.')}${bar('stock')}`;
  }
  const show = (n) => n === null ? h`<b class="to">to order</b>` : h`<b class="${n <= LOW ? 'low' : ''}">${n}</b>`;
  const words = (n) => n === null ? 'made to order' : n === 0 ? 'sold out' : `${n} left`;
  function pieceStock(p) {
    const base = row(p.code).left, c = count(p), all = 'all-' + p.code;
    return h`${backTo('all pieces')}<header class="top with">${img(p.code, 0, p.side)}<div><h1 tabindex="-1">${p.name}</h1><p class="soft">${p.g.name}. ${c.made === c.all ? 'All sizes are made to order.' : c.out === c.all ? 'Every size is sold out.' : `${c.sum} left in all${countWords(c) && ', ' + countWords(c)}.`}</p></div></header>
      ${p.colors.map((k, i) => {
        const on = S.cell && S.cell.startsWith(sku(p, i, '')) && S.cell;
        return h`<section class="color"><h2>${img(p.code, i, p.side, 'small')}<span>${k.name}</span></h2><div class="cells">${p.g.sizes.map((size) => {
          const s = sku(p, i, size), n = leftOf(s, base), changed = s in S.stock;
          return h`<button type="button" data-key="c${s}" class="cell ${changed ? 'new' : ''}" data-do="cell" data-sku="${s}" aria-expanded="${String(on === s)}" aria-label="${k.name}, size ${size}: ${words(n)}${changed ? `, was ${words(S.stock[s].from)}, not saved` : ''}"><span>${size}</span>${show(n)}</button>`;
        })}</div>${on && editor(p, i, on, base)}</section>`;
      })}
      <section class="every"><h2>Every color and size</h2><form data-submit="set-all" data-code="${p.code}">${field(all, 'Pieces of each', { mode: 'numeric', cls: 'short' })}${btn(`Set all ${c.all} sizes`, 'x', { type: 'submit' })}${btn('Make all to order', 'all-made', { data: { code: p.code } })}</form><p class="soft">Made to order means it never sells out. You make each one after it is bought.</p>${told('set-all')}</section>`;
  }
  function editor(p, i, s, base) {
    const n = leftOf(s, base), size = s.split('-').pop(), was = S.stock[s];
    return h`<div class="edit" role="group" aria-label="${p.colors[i].name}, size ${size}">
      <div class="step">${btn('−', 'step', { data: { by: -1 }, cls: 'sq', off: !n })}<input id="left" name="left" type="text" inputmode="numeric" autocomplete="off" aria-label="How many in size ${size}" value="${n === null ? '' : val('left', n)}" placeholder="to order">${btn('+', 'step', { data: { by: 1 }, cls: 'sq' })}
      <p class="soft">Size ${size}${was && `, was ${words(was.from)}`}</p></div>${told('left')}
      <div class="acts">${btn(n === null ? 'All sizes to order' : `All sizes to ${n}`, 'fill')}${n === null ? btn('Count this size', 'step', { data: { by: 0 } }) : btn('Made to order', 'made')}</div></div>`;
  }
  // Keeps the number the server had, so a sale made while you were typing is noticed on save.
  function setLeft(s, to) {
    const { p } = read(s), base = row(p.code).left, from = S.stock[s]?.from ?? base[s];
    const orig = s in S.stock ? S.stock[s].from : base[s];
    if (to === orig) delete S.stock[s]; else S.stock[s] = { from: orig === undefined ? from : orig, to };
    S.said = {};
  }

  /* ---------- pieces and prices ---------- */
  const draftOf = (p) => ({ price: plain(row(p.code).price), state: row(p.code).state, ...S.pieces[p.code] });
  function setPiece(code, change) {
    const r = row(code), d = { ...S.pieces[code], ...change };
    if (cents(d.price ?? plain(r.price)) === r.price) delete d.price;
    if (d.state === r.state) delete d.state;
    if (Object.keys(d).length) S.pieces[code] = d; else delete S.pieces[code];
    S.said = {};
  }
  function pieces() {
    return h`${title('Pieces and prices')}${need('stock', 'stock', 'the pieces', () => h`<p class="soft lead">On sale can be bought. Coming soon can be seen but not bought. Hidden is gone from the shop page and can be neither opened nor bought. If it is one of the twelve on the front page, its picture stays there.</p>
      ${cat.garments.map((g) => {
        const k = 'every-' + g.code;
        return h`<section class="group" data-key="g${g.code}"><header class="bulk"><h2>${g.name}</h2>${S.form[k] == null && btn(`Price of ${every(g.name)}`, 'every', { cls: 'quiet', data: { code: g.code } })}</header>
        ${S.form[k] != null && h`<form class="everyform" data-submit="every" data-code="${g.code}">${field(k, `New price of ${every(g.name)}, in ${unit()}`, { mode: 'decimal' })}${btn('Set', 'x', { type: 'submit' })}${btn('Cancel', 'every-close', { cls: 'quiet', data: { code: g.code } })}</form>`}
        <ul class="rows prices">${G[g.code].pieces.map((p) => {
          const d = draftOf(p), bad = cents(d.price) === null, ch = S.pieces[p.code];
          return h`<li class="${ch ? 'new' : ''}" data-key="p${p.code}">${img(p.code, 0, p.side, 'small')}<div class="what"><b>${p.name}</b>${ch && h`<span class="soft">Was ${[ch.price != null && cash(row(p.code).price), ch.state && lower(ON[row(p.code).state])].filter(Boolean).join(', ')}</span>`}${bad && h`<span class="bad">Type a price like 150 or 149.50</span>`}</div>
          <div class="ctl"><span class="dollar"><span aria-hidden="true">${sign()}</span><input type="text" inputmode="decimal" autocomplete="off" name="price:${p.code}" id="price-${p.code}" value="${d.price}" aria-label="Price of ${p.name} in ${unit()}" ${bad && h`aria-invalid="true"`}></span>
          <span class="sel"><select name="state:${p.code}" id="state-${p.code}" aria-label="${p.name} is">${Object.entries(ON).map(([v, t]) => h`<option value="${v}" ${v === d.state && 'selected'}>${t}</option>`)}</select></span></div></li>`;
        })}</ul></section>`;
      })}`)}${bar('pieces')}`;
  }
  // The bar with the one Save button. It stays until the changes are saved or thrown away.
  function bar(kind) {
    const n = Object.keys(S[kind]).length, key = 'save-' + kind;
    if (!n && !S.said[key] && S.busy !== key) return '';
    return h`<div class="bar" data-key="${key}">${told(key)}${n > 0 && h`<div class="acts">${S.sure === key
      ? h`${btn(`Yes, throw away ${many(n, 'change')}`, 'drop-changes', { data: { kind } })}${btn('Keep them', 'unsure')}`
      : h`${btn(`Save ${many(n, 'change')}`, 'save', { cls: 'main', key, data: { kind }, wait: 'Saving' })}${btn('Undo', 'sure', { cls: 'quiet', data: { key } })}`}</div>`}</div>`;
  }
  // On the other tabs, a line that leads back to what is not saved yet.
  function unsaved() {
    const at = [['stock', 'stock'], ['pieces', 'price']].filter(([k]) => S.tab !== k && Object.keys(S[k]).length);
    return at.length > 0 && h`<aside class="unsaved" data-key="unsaved" aria-label="Not saved yet"><span>Not saved yet:</span>${at.map(([k, w]) => h`<button type="button" data-do="tab" data-to="${k}">${many(Object.keys(S[k]).length, `${w} change`)}</button>`)}</aside>`;
  }

  /* ---------- drop ---------- */
  const place = (date, offset) => Date.parse(date + 'T12:00:00Z') - offset * 36e5;
  const mine = (t) => fmt({ weekday: 'short', month: 'short', day: 'numeric', ...CLOCK }).format(t);
  function drop() {
    return h`${title('Drop')}${need('settings', 'settings', 'the store’s mode', (d) => {
      const mode = val('mode', d.mode), date = val('drop_date', d.drop_date || ''), same = mode === d.mode && (mode !== 'drop' || date === (d.drop_date || ''));
      const choice = (k, text, more) => h`<div class="mode ${mode === k ? 'on' : ''}" data-key="m${k}"><label><input type="radio" name="mode" value="${k}" ${mode === k && 'checked'}><span><b>${MODES[k]}</b>${d.mode === k && h` <em>now</em>`}<span class="soft">${text}</span></span></label>${mode === k && h`<div class="inside">${more}${same ? (told('mode') || h`<p class="told">This is how the store is now.</p>`) : h`${btn({ soon: 'Close the store', drop: date ? `Set the drop for ${dateWords(date)}` : 'Set the drop', open: 'Open the store now' }[k], 'mode', { cls: 'main', wait: 'Saving' })}${told('mode')}`}</div>`}</div>`;
      const gaps = [['company', 'company name'], ['address', 'address'], ['email', 'support email']].filter(([k]) => !d[k]).map(([, t]) => t);
      return h`${gaps.length > 0 && h`<div class="notice"><p><b>Say who you are first.</b> The store can only open with your ${list(gaps)}. Shoppers must see them before they pay.</p>${btn('Go to Settings', 'more', { data: { to: 'settings' } })}</div>`}<fieldset class="modes"><legend class="hide">How the store is</legend>
        ${choice('soon', 'Nothing is for sale. People can join the list.', sees(['Every piece, with its price.', 'No way to buy. In its place, a line to leave an email for the list.']))}
        ${choice('drop', 'Opens at 12:00 noon wherever the customer is, on a date you pick.', h`${field('drop_date', 'Date', { type: 'date', start: d.drop_date || '', cls: 'short' })}${date && dropTimes(date, d.countries)}`)}
        ${choice('open', `Everything on sale can be bought. You ship to ${d.countries.length > 3 ? many(d.countries.length, 'country', 'countries') : list(d.countries.map(country))}.`, h`${sees(['Every piece, with its price and what is left.', 'A bag, and payment by card on Stripe’s page.'])}${S.data.home?.pay === 'off' && h`<p class="told bad">Payments are off, so nobody can pay yet. The Stripe key has to be set first.</p>`}`)}</fieldset>`;
    })}`;
  }
  const sees = (a, head = 'What a customer sees') => h`<h2>${head}</h2><ul class="sees">${a.map((x) => h`<li>${x}</li>`)}</ul>`;
  // Noon that day in every time zone you ship to, earliest first. Empty when this browser does not know which zones a country has.
  const noons = {};
  const zones = (c) => { try { const l = new Intl.Locale('und-' + c); return (l.getTimeZones?.() ?? l.timeZones ?? []).filter((z) => !z.startsWith('Antarctica/')); } catch { return []; } };
  function noonsOf(date, lands) {
    return noons[date + lands] ??= [...new Set(lands.flatMap(zones))].flatMap((zone) => {
      const at = Date.parse(date + 'T12:00:00Z'), clock = fmt({ timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' });
      const ahead = (t) => { const p = Object.fromEntries(clock.formatToParts(t).map((x) => [x.type, +x.value])); return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - t; };
      const t = at - ahead(at - ahead(at));
      return Number.isFinite(t) ? { t, city: zone.split('/').at(-1).replace(/_/g, ' ') } : [];
    }).sort((x, y) => x.t - y.t);
  }
  function dropTimes(date, lands) {
    const all = noonsOf(date, lands), first = all[0], last = all.at(-1), a = first?.t ?? place(date, 14), b = last?.t ?? place(date, -11), t = now(), own = Date.parse(date + 'T12:00:00');
    const day = dateWords(date, { weekday: 'long' });
    return h`${sees([`Before noon on ${day}, on their own clock: every piece with its price, the time it opens, and the list.`, 'From noon on their own clock: the open store.'])}
      <h2>In your time</h2><table class="times"><tbody>
      <tr><th scope="row">First customers<span class="soft">${first ? first.city : 'Kiritimati, in the Pacific'}</span></th><td>${mine(a)}</td></tr>
      <tr><th scope="row">Where you are</th><td>${mine(own)}</td></tr>
      ${b > a && h`<tr><th scope="row">Last customers<span class="soft">${last ? last.city : 'American Samoa'}</span></th><td>${mine(b)}</td></tr>`}</tbody></table>
      <p class="soft">Visitors from countries you do not ship to wait at least until noon in ${/^(US|GB|AE|NL|PH|DO|BS|MV|GM|CF)$/.test(lands[0]) && 'the '}${country(lands[0])}, so that robots far to the east cannot empty the shelves first.</p>
      ${b < t ? h`<p class="told">That noon has passed everywhere. With this date the store is open to all your customers.</p>` : a < t ? h`<p class="told">Noon has already come in some places. With this date the store is open there now.</p>` : ''}`;
  }

  /* ---------- more ---------- */
  function more() {
    const d = S.data.home, item = (k, t, side) => h`<button type="button" class="row" data-key="m${k}" data-do="more" data-to="${k}" ${S.more === k && h`aria-current="true"`}><span class="grow"><b>${t}</b></span><span class="soft">${side}</span></button>`;
    const left = h`${title('More')}${item('messages', 'Messages', d && (d.messages ? `${d.messages} to answer` : 'All answered'))}${item('list', 'The list', d && many(d.list, 'person', 'people'))}${item('settings', 'Settings', '')}
      ${api.preview ? '' : S.sure === 'out' ? h`<div class="acts end-acts">${btn('Yes, sign out', 'out', { wait: 'Signing out' })}${btn('Stay', 'unsure')}</div>${anyUnsaved() && h`<p class="told bad">You have changes that are not saved. Signing out throws them away.</p>`}` : h`<div class="acts end-acts">${btn('Sign out', anyUnsaved() ? 'sure' : 'out', { data: { key: 'out' }, wait: 'Signing out' })}</div>`}${told('out')}`;
    return two(S.more && 'm-' + S.more, left, S.more && h`${backTo('more')}${{ list: people, messages, settings }[S.more]()}`, 'Messages, the list and settings open here.');
  }
  const unsavedCount = () => Object.keys(S.stock).length + Object.keys(S.pieces).length;
  const anyUnsaved = () => unsavedCount() + (S.data.settings ? setChanged(S.data.settings).length : 0) > 0;
  // A plain link on the real site; in the preview, where nothing can be saved to disk, the text itself.
  function csv(name, text) {
    if (!api.preview) return h`<p><a class="btn" href="/api/desk/${name}.csv" download="${name}.csv">${text}</a></p>`;
    return h`<section class="csv">${S.form['csv-' + name] == null ? btn(text, 'csv', { key: 'csv-' + name, data: { name }, wait: 'Loading' }) : h`<div class="field"><label for="csv-${name}">${text}</label><textarea id="csv-${name}" name="csv-${name}" rows="6" readonly>${S.form['csv-' + name]}</textarea></div>${btn('Copy it', 'copy', { key: 'copy-csv', data: { what: 'csv', text: S.form['csv-' + name] } })}${told('copy-csv')}`}${told('csv-' + name)}</section>`;
  }
  const people = () => h`${title('The list')}${need('list', 'list', 'the list', (d) => d.list.length ? h`<p class="lead">${many(d.people, 'person asked', 'people asked')} to hear when the store opens. The store does not write to them by itself: put the addresses in your mail program before a drop.</p>${csv('list', 'The list as a spreadsheet file')}${told('take-off')}
      <ul class="rows">${d.list.map((x) => { const p = P[x.code?.toLowerCase?.()]; const k = 'off-' + x.email + x.code; return h`<li class="flat${S.sure === k && ' ask'}" data-key="${k}"><span class="grow"><b>${x.email}</b><span class="soft">${since(x.at)}${p && `, wants to know when ${p.name} can be bought`}</span></span>${S.sure === k ? h`${btn('Yes, take them off', 'take-off', { data: { email: x.email }, wait: 'Taking off' })}${btn('Keep', 'unsure')}` : btn('Take off', 'sure', { cls: 'quiet', data: { key: k } })}</li>`; })}</ul>${d.total > d.list.length && h`<p class="wait">The newest ${d.list.length} are shown. The file has all of them.</p>`}` : h`${told('take-off')}<p class="wait">Nobody is on the list yet. People can join it at the foot of every page, and on any piece that is sold out or not out yet.</p>`)}`;
  const messages = () => h`${title('Messages')}${need('messages', 'messages', 'the messages', (d) => {
    const one = (m) => h`<li data-key="g${m.id}" class="msg"><p class="who"><b>${m.email}</b> <span class="soft">${when(m.at)}</span></p><p class="text">${m.text}</p>
      <div class="acts">${m.order && btn(`See order ${m.order}`, 'open', { data: { id: m.order } })}<a class="btn" href="mailto:${m.email}?subject=${encodeURIComponent(m.order ? 'Your order ' + m.order : 'Your message to Meridian')}">Reply by email</a>${btn(m.done ? 'Not answered after all' : 'Mark as answered', 'done', { key: 'done-' + m.id, data: { id: m.id, to: m.done ? '' : 1 }, wait: 'Saving' })}</div>${told('done-' + m.id)}</li>`;
    const open = d.messages.filter((m) => !m.done), old = d.messages.filter((m) => m.done);
    return h`${open.length ? h`<ul class="msgs">${open.map(one)}</ul>` : h`<p class="wait">Nothing to answer.</p>`}${old.length > 0 && h`<h2>Answered</h2><ul class="msgs">${old.map(one)}</ul>`}${d.next && h`<div class="acts">${btn('Show older', 'older-m', { wait: 'Loading' })}</div>${told('older-m')}`}`;
  })}`;

  /* ---------- settings ---------- */
  const NAMES = { company: 'Company name', address: 'Address', email: 'Support email', flat: 'Shipping price', free_over: 'Free shipping from', min_days: 'At least', max_days: 'At most', made_days: 'Made-to-order pieces leave within', countries: 'Countries', per_sku: 'Of one size', per_order: 'In one order', tax: 'Tax', order_note: 'Note to customers' };
  const names = () => ({ ...NAMES, ...Object.fromEntries(cat.garments.map((g) => ['of-' + g.code, g.name])) }); // of-ot: what the oversized tee is made of
  const setValue = (d, k) => k.startsWith('of-') ? d.made_of?.[k.slice(3)] || '' : ({ flat: plain(d.ship.flat), free_over: d.ship.free_over === null ? '' : plain(d.ship.free_over), min_days: String(d.ship.min_days), max_days: String(d.ship.max_days), made_days: String(d.made_days), per_sku: String(d.per_sku), per_order: String(d.per_order), countries: d.countries.join(' '), tax: !!d.tax })[k] ?? d[k] ?? '';
  const setChanged = (d) => Object.keys(names()).filter((k) => 'set-' + k in S.form && S.form['set-' + k] !== setValue(d, k));
  function settings() {
    return h`${title('Settings')}${need('settings', 'settings', 'the settings', (d) => {
      const f = (k, o = {}) => field('set-' + k, names()[k], { start: setValue(d, k), ...o }), n = setChanged(d).length;
      const chosen = String(val('set-countries', setValue(d, 'countries'))).split(' ').filter(Boolean);
      return h`<form data-submit="settings"><section><h2>Who you are</h2>${f('company')}${f('address', { area: 3, hint: 'Shown on orders and in emails.' })}${f('email', { type: 'email', mode: 'email' })}</section>
        <section><h2>Shipping</h2><div class="pair">${f('flat', { mode: 'decimal', hint: `In ${unit()}` })}${f('free_over', { mode: 'decimal', hint: `In ${unit()}. Leave it empty for never.` })}</div><p class="soft">Working days a parcel travels. The shop adds two for packing.</p><div class="pair">${f('min_days', { mode: 'numeric' })}${f('max_days', { mode: 'numeric' })}</div>${f('made_days', { mode: 'numeric', hint: 'In working days, from the day it was paid.' })}</section>
        <section><h2>Countries you ship to</h2><ul class="lands">${chosen.map((c) => h`<li data-key="l${c}"><span>${country(c)}</span>${btn('Remove', 'land-off', { cls: 'quiet', data: { c } })}</li>`)}</ul>
          <div class="field"><label for="add-land">Add a country</label><span class="sel"><select id="add-land" name="add-land"><option value="">Pick one</option>${LANDS.filter((c) => !chosen.includes(c)).map((c) => [c, country(c)]).sort((a, b) => a[1].localeCompare(b[1])).map(([c, t]) => h`<option value="${c}">${t}</option>`)}</select></span></div>${told('set-countries')}${chosen.some((c) => EUROPE.includes(c)) && h`<p class="soft">Shoppers in the EU and the UK can call off an order for 14 days after it arrives. Their order page has a button for that. The EU also wants a contact inside the EU for everything sold there. Get advice before you sell to Europe.</p>`}</section>
        <section><h2>What each garment is made of</h2><p class="soft">Fiber and country, the way they stand on the sewn-in label. For example: 100% cotton. Made in Portugal. Shoppers read it on the page of every piece.</p>${cat.garments.map((g) => f('of-' + g.code, { max: 200 }))}</section>
        <section><h2>Most in one order</h2><div class="pair">${f('per_sku', { mode: 'numeric' })}${f('per_order', { mode: 'numeric' })}</div></section>
        <section><h2>Tax</h2>${tick('set-tax', 'Let Stripe work out and add tax', !!d.tax)}<p class="soft">Turn on Stripe Tax in your Stripe account first, or payments will fail.</p></section>
        <section><h2>Order note</h2>${f('order_note', { area: 3, hint: 'A line every customer sees with their order.' })}</section>
        <div class="bar inform">${told('settings')}${n > 0 && h`<div class="acts">${btn(`Save ${many(n, 'change')}`, 'settings', { type: 'submit', cls: 'main', wait: 'Saving' })}${btn('Undo', 'settings-undo', { cls: 'quiet' })}</div>`}</div></form>`;
    })}`;
  }

  /* ---------- sign in ---------- */
  const signIn = () => h`<main class="sign"><form data-submit="in"><h1 tabindex="-1">Meridian desk</h1>
    <input class="hide" type="text" name="username" autocomplete="username" value="desk" tabindex="-1" aria-hidden="true">
    ${field('password', 'Password', { type: 'password', auto: 'current-password' })}${btn('Sign in', 'in', { type: 'submit', cls: 'main wide', wait: 'Signing in' })}${told('in')}</form></main>`;

  /* ---------- drawing ---------- */
  const SCREENS = { today, orders, stock, pieces, drop, more };
  function draw() {
    let html;
    if (!S.ready) html = h`<main class="sign"><p class="wait">Opening the desk</p></main>`;
    else if (S.out) html = signIn();
    else {
      const n = S.data.home, badge = { orders: n?.to_ship, more: n?.messages };
      html = h`<nav aria-label="Desk"><p class="brand">Meridian</p>${TABS.map(([k, t]) => h`<button type="button" data-do="tab" data-to="${k}" ${S.tab === k && h`aria-current="page"`}><span>${t}</span>${badge[k] > 0 && h`<span class="badge">${badge[k]}<span class="hide"> ${k === 'orders' ? 'to ship' : 'to answer'}</span></span>`}</button>`)}</nav>
        <main class="screen ${S.tab}" data-key="${S.tab}${S.pack && S.tab === 'orders' ? 'pack' : ''}">${SCREENS[S.tab]()}</main>${unsaved()}`;
    }
    const t = doc.createElement('template');
    t.innerHTML = put(html);
    patchAll(view, t.content);
  }
  const wide = () => win.matchMedia('(min-width: 900px)').matches;
  // After moving to another screen: put the reader and the scroll at its start, or back on the row they came from.
  function arrive(backKey) {
    draw();
    const old = backKey && view.querySelector(`[data-key="${backKey}"]`);
    if (old) { old.scrollIntoView({ block: 'center' }); (old.querySelector('button') || old).focus({ preventScroll: true }); return; }
    const split = view.querySelector('.two.open'), pane = split && view.querySelector('.right');
    if (split && wide()) pane.scrollTop = 0; else root.scrollIntoView({ block: 'start' });
    (pane || view).querySelector('h1')?.focus({ preventScroll: true });
  }
  const toEdge = (sel) => { const el = view.querySelector(sel); el?.scrollIntoView({ block: 'nearest' }); return el; };

  function refresh() {
    load('home');
    if (S.tab === 'orders') { S.filter ??= S.data.home?.to_ship === 0 ? '' : 'paid'; getOrders(); if (S.order) load('order-' + S.order, 'order?id=' + S.order); }
    if ((S.tab === 'stock' || S.tab === 'pieces') && (!unsavedCount() || !S.data.stock)) load('stock');
    if (S.tab === 'drop' || (S.tab === 'more' && S.more === 'settings')) load('settings');
    if (S.tab === 'more' && (S.more === 'list' || S.more === 'messages')) load(S.more);
  }
  function go(tab, more = {}) {
    S.said = {}; S.sure = '';
    Object.assign(S, { tab }, more);
    refresh(); arrive();
  }
  async function act(id, body) { // one change to one order; the answer is the fresh order
    S.data['order-' + id] = await call('order', { id, ...body });
    delete S.data.stock;
    load('home'); if (S.data.orders) getOrders();
  }
  async function copy(text) {
    try { await win.navigator.clipboard.writeText(text); return true; } catch { /* not allowed here: the older way */ }
    const t = doc.createElement('textarea'), was = doc.activeElement;
    t.value = text; t.className = 'hide'; root.append(t); t.select();
    let ok = false; try { ok = doc.execCommand('copy'); } catch { /* said below */ }
    t.remove(); was?.focus({ preventScroll: true });
    return ok;
  }
  const saveSettings = async (body) => {
    const got = await call('settings', body);
    S.data.settings = got?.settings || (got?.ship ? got : await call('settings'));
    load('home'); changed();
  };

  const ACTS = {
    tab: ({ to }) => { const same = to === S.tab; go(to, same ? { order: null, piece: null, cell: null, more: null } : {}); },
    back() {
      const key = S.tab === 'orders' ? 'o' + S.order : S.tab === 'stock' ? 's' + S.piece : 'm' + S.more;
      Object.assign(S, { order: null, piece: null, cell: null, more: null, said: {} });
      arrive(key);
    },
    reload: ({ name, path }) => { delete S.fail[name]; draw(); load(name, path); },
    more: ({ to }) => go('more', { more: to }),
    filter({ to }) { S.filter = to; delete S.data.orders; if (S.tab === 'orders') { S.said = {}; draw(); getOrders(); } else go('orders', { order: null, pack: null, q: '' }); },
    open: ({ id }) => go('orders', { order: id, pack: null, filter: S.filter ?? '' }),
    older: () => run('older', async () => { const d = S.data.orders, more = await call(ordersPath(d.next)); S.data.orders = { orders: [...d.orders, ...more.orders], next: more.next }; }),
    'older-m': () => run('older-m', async () => { const d = S.data.messages, more = await call('messages?from=' + d.next); S.data.messages = { messages: [...d.messages, ...more.messages], next: more.next }; }),
    'take-off': ({ email }) => run('take-off', async () => { await call('list', { email }); S.data.list = await call('list'); load('home'); return `${email} is off the list.`; }),
    async copy({ what, text }) { say('copy-' + what, await copy(text) ? 'Copied.' : 'This browser does not allow copying here. Press and hold the text to copy it.'); draw(); },
    unflag: ({ id }) => run('unflag', () => act(id, { do: 'unflag' })),
    check: ({ id }) => run('check', async () => { await act(id, { do: 'check' }); return S.data['order-' + id].state === 'hold' ? 'Not paid yet.' : ''; }),
    note: ({ id }) => run('note', async () => { await act(id, { do: 'note', note: val('note-' + id) }); clear('note-' + id); return 'Note saved.'; }),
    deliver: ({ id }) => run('deliver', async () => { await act(id, { do: 'deliver' }); return 'Marked as delivered.'; }),
    async unship({ id }) { await run('unship', async () => { const o = S.data['order-' + id]; await act(id, { do: 'unship' }); S.form['tracking-' + id] = o.tracking || ''; S.form['carrier-' + id] = o.carrier || 'Other'; }); if (!S.said.unship) { say('undone', 'Undone. The order is back in “To ship”.'); draw(); } },
    'refund-open': ({ id }) => { S.form['refund-' + id] = 'open'; S.said = {}; draw(); view.querySelector(`[name="refund-${id}-kind"]:checked`)?.focus(); },
    'refund-close': ({ id }) => { const k = 'refund-' + id; clear(k, k + '-kind', k + '-amount', k + '-shelf'); draw(); view.querySelector('[data-do="refund-open"]')?.focus(); },
    'refund-do': ({ id, amount }) => run('refund', async () => {
      const k = 'refund-' + id, o = S.data['order-' + id], restock = toShelf(o), free = !o.total;
      await act(id, { do: 'refund', amount: +amount, restock });
      clear(k, k + '-kind', k + '-amount', k + '-shelf');
      return `${free ? 'The order is called off.' : `${cash(+amount, o.currency)} is on its way back to ${first(o.name)}.`}${restock ? ' The pieces are back on the shelf.' : ''}`;
    }),
    pack: async () => {
      if (S.pack && !S.pack.over) return go('orders');
      await run('pack', async () => {
        const ids = []; let before = '';
        do { const d = await call(`orders?state=paid&q=${before && `&before=${encodeURIComponent(before)}`}`); ids.push(...d.orders.map((o) => o.id)); before = d.next; } while (before);
        if (!ids.length) { load('home'); return 'Nothing is left to ship.'; }
        S.pack = { ids: ids.reverse(), at: 0, done: {}, shipped: 0 };
      });
      if (S.pack) packGo();
    },
    'pack-skip': () => { S.pack.at++; packGo(); },
    'pack-stop': () => { const over = S.pack.over; S.pack = null; S.order = null; go(over ? 'today' : 'orders'); },
    'stock-low': ({ to }) => { S.stockLow = !!to; draw(); },
    low: ({ sku: s }) => { go('stock', { piece: read(s).p.code, cell: s }); toCell(); if (!S.data.stock) load('stock').then(toCell); },
    piece: ({ code }) => { Object.assign(S, { piece: code, cell: null, said: {} }); clear('left'); arrive(); },
    cell({ sku: s }, el, e) {
      S.cell = S.cell === s ? null : s; clear('left'); S.said = {}; draw();
      if (S.cell) { toEdge('.edit'); if (e.detail === 0) view.querySelector('#left')?.select(); } // opened by keyboard: straight to typing
    },
    step({ by }) { const { p } = read(S.cell); clear('left'); setLeft(S.cell, Math.min(9999, Math.max(0, (leftOf(S.cell, row(p.code).left) ?? 0) + +by))); draw(); speak(words(S.stock[S.cell]?.to ?? row(p.code).left[S.cell])); },
    made: () => { clear('left'); setLeft(S.cell, null); draw(); },
    fill() { const { p, i } = read(S.cell), n = leftOf(S.cell, row(p.code).left); for (const z of p.g.sizes) setLeft(sku(p, i, z), n); say('left', n === null ? 'All sizes of this color are made to order.' : `All sizes of this color are set to ${n}.`); draw(); },
    'all-made': ({ code }) => setAll(code, null),
    every: ({ code }) => { S.form['every-' + code] = ''; draw(); view.querySelector(`#every-${code}`)?.focus(); },
    'every-close': ({ code }) => { clear('every-' + code); draw(); view.querySelector(`[data-do="every"][data-code="${code}"]`)?.focus(); },
    sure: ({ key }) => { S.sure = key; S.said = {}; draw(); },
    unsure: () => { S.sure = ''; draw(); },
    'drop-changes': ({ kind }) => { S[kind] = {}; S.sure = ''; clear('left'); say('save-' + kind, 'Back to how it was.'); draw(); load('stock'); },
    save: ({ kind }) => run('save-' + kind, kind === 'stock' ? () => saveStock() : savePieces),
    mode: () => run('mode', async () => {
      const d = S.data.settings, mode = val('mode', d.mode), date = val('drop_date', d.drop_date || '');
      if (mode === 'drop' && !/^\d{4}-\d\d-\d\d$/.test(date)) throw new Stop('Pick a date first.');
      await saveSettings(mode === 'drop' ? { mode, drop_date: date } : { mode });
      clear('mode', 'drop_date');
      return { soon: 'The store is closed. Nobody can buy.', drop: date && `Set. The store opens at noon on ${dateWords(date)}, everywhere in its own time.`, open: 'The store is open.' }[mode];
    }),
    'land-off': ({ c }) => { setLands((a) => a.filter((x) => x !== c)); },
    'settings-undo': () => { clear(...Object.keys(names()).map((k) => 'set-' + k)); S.said = {}; draw(); },
    done: ({ id, to }) => run('done-' + id, async () => { await call('message', { id: +id, done: !!to }); S.data.messages = await call('messages'); load('home'); return to ? 'Marked as answered.' : 'Back with the ones to answer.'; }),
    csv: ({ name }) => run('csv-' + name, async () => { const d = await call(name + '.csv'); S.form['csv-' + name] = typeof d === 'string' ? d : d.csv ?? d.text ?? ''; }),
    out: () => run('out', async () => { await call('out', {}); reset(); }),
  };
  function reset() { Object.assign(S, { out: true, data: {}, fail: {}, form: {}, stock: {}, pieces: {}, pack: null, order: null, piece: null, cell: null, more: null, tab: 'today', sure: '' }); }
  const toCell = () => { const el = view.querySelector('.cell[aria-expanded="true"]'); if (el) { el.closest('section').scrollIntoView({ block: 'center' }); el.focus({ preventScroll: true }); } };
  function packGo() {
    const k = S.pack; S.said = {};
    if (k.at >= k.ids.length) k.over = true;
    else { const id = k.ids[k.at]; load('order-' + id, 'order?id=' + id); }
    S.tab = 'orders'; arrive(); load('home');
  }
  function setAll(code, n) {
    const p = P[code], all = p.colors.flatMap((_, i) => p.g.sizes.map((z) => sku(p, i, z)));
    clear('left'); all.forEach((s) => setLeft(s, n));
    say('set-all', `All ${all.length} sizes ${n === null ? 'are made to order' : `are set to ${n}`}. Not saved yet.`); draw();
  }
  const setLands = (f) => { const d = S.data.settings, a = String(val('set-countries', setValue(d, 'countries'))).split(' ').filter(Boolean); S.form['set-countries'] = f(a).join(' '); S.said = {}; draw(); };

  async function saveStock(again) {
    const fresh = await call('stock'), base = Object.assign({}, ...fresh.pieces.map((p) => p.left));
    S.data.stock = fresh;
    const moved = Object.entries(S.stock).filter(([s, d]) => base[s] !== d.from);
    if (moved.length) {
      for (const [s, d] of moved) if (base[s] === d.to) delete S.stock[s]; else d.from = base[s];
      if (moved.some(([s]) => S.stock[s])) throw new Stop(`Not saved yet: stock moved while you were here. ${moved.slice(0, 3).map(([s]) => { const r = read(s); return `${r.p.name}, ${r.color}, ${r.size} now has ${words(base[s])}`; }).join('. ')}. Check your numbers, then save again.`);
    }
    const set = Object.entries(S.stock).map(([s, d]) => ({ sku: s, left: d.to, was: d.from })), n = set.length;
    for (let i = 0; i < n; i += 600) { // as many as the server takes at once: each part is saved whole or not at all
      const part = set.slice(i, i + 600);
      // Sold in the moment between looking and saving: look again, which says what changed.
      try { await call('stock', { set: part }); } catch (e) { if (e.error === 'moved' && !again) return saveStock(true); throw e; }
      for (const x of part) { row(read(x.sku).p.code).left[x.sku] = x.left; delete S.stock[x.sku]; }
    }
    load('home'); changed();
    return `Saved ${many(n, 'change')}.`;
  }
  async function savePieces() {
    const wrong = Object.entries(S.pieces).find(([, d]) => d.price != null && !cents(d.price));
    if (wrong) throw new Stop(`${P[wrong[0]].name} needs a price like 150 or 149.50. Nothing was saved.`);
    let n = 0;
    for (const [code, d] of Object.entries(S.pieces)) {
      await call('piece', { code, ...(d.price != null && { price: cents(d.price) }), ...(d.state && { state: d.state }) });
      const r = row(code); if (d.price != null) r.price = cents(d.price); if (d.state) r.state = d.state;
      delete S.pieces[code]; n++;
    }
    changed();
    return `Saved ${many(n, 'piece')}.`;
  }

  const SUBMITS = {
    in: () => run('in', async () => {
      const password = val('password'); if (!password) throw new Stop('Type the password.');
      await call('in', { password }); clear('password'); S.out = false; S.fail = {};
      setTimeout(() => go(S.tab), 0);
    }),
    find: () => { doc.activeElement?.blur(); getOrders(); },
    ship: ({ id }) => run('ship', async () => {
      const carrier = val('carrier-' + id, S.carrier), tracking = val('tracking-' + id).trim();
      await act(id, { do: 'ship', carrier: carrier === 'Other' ? '' : carrier, tracking }); // the customer reads this name
      S.carrier = carrier; clear('tracking-' + id, 'carrier-' + id);
      const who = first(S.data['order-' + id].name);
      if (S.pack) { S.pack.shipped++; S.pack.at++; const over = S.pack.at >= S.pack.ids.length; setTimeout(() => { packGo(); if (!over) { say('packed', `${who}’s order is shipped.`); draw(); } }, 0); return ''; }
      return tracking ? 'Marked as shipped.' : 'Marked as shipped, without a tracking number.';
    }),
    refund({ id, left }) {
      const k = 'refund-' + id, n = cents(val(k + '-amount'));
      if (val(k + '-kind', 'all') === 'part' && (!n || n > +left)) { say(k + '-amount', `Type an amount from ${cash(1)} to ${cash(+left)}.`, true); draw(); view.querySelector(`#${k}-amount`).focus(); return; }
      S.form[k] = 'sure'; S.said = {}; draw(); view.querySelector('#ask').focus({ preventScroll: true }); toEdge('.ask');
    },
    'set-all': ({ code }) => { const n = whole(val('all-' + code)); if (n === null) { say('all-' + code, 'Type a number from 0 to 9999.', true); return draw(); } setAll(code, n); clear('all-' + code); draw(); },
    every({ code }) {
      const k = 'every-' + code, n = cents(val(k));
      if (!n) { say(k, 'Type a price like 150 or 149.50.', true); return draw(); }
      for (const p of G[code].pieces) setPiece(p.code, { price: plain(n) });
      clear(k); draw(); speak(`${many(G[code].pieces.length, 'price')} set to ${cash(n)}, not saved yet`);
      view.querySelector(`[data-do="every"][data-code="${code}"]`)?.focus({ preventScroll: true });
    },
    settings: () => run('settings', async () => {
      const d = S.data.settings, ch = setChanged(d), v = (k) => val('set-' + k, setValue(d, k)), body = {};
      const bad = (k, text) => { S.wrong = k; throw new Stop(`${NAMES[k]}: ${text}`); };
      for (const k of ch) if (['company', 'address', 'email', 'order_note'].includes(k)) body[k] = v(k).trim();
      if (body.email && !/^\S+@\S+\.\S+$/.test(body.email)) bad('email', 'type an address like help@example.com.');
      if (ch.some((k) => k in d.ship)) {
        const flat = cents(v('flat') || '0'), free_over = v('free_over').trim() ? cents(v('free_over')) : null, min_days = whole(v('min_days'), 60), max_days = whole(v('max_days'), 60);
        if (flat === null) bad('flat', 'type an amount like 9 or 9.50.');
        if (free_over === null && v('free_over').trim()) bad('free_over', 'type an amount like 200, or leave it empty.');
        if (min_days === null || max_days === null || min_days > max_days) bad('min_days', 'the days have to be whole numbers, the smaller one first.');
        body.ship = { flat, free_over, min_days, max_days };
      }
      if (ch.includes('made_days')) body.made_days = whole(v('made_days'), 60) || bad('made_days', 'type a whole number from 1 to 60.');
      for (const k of ['per_sku', 'per_order']) if (ch.includes(k)) body[k] = whole(v(k), k === 'per_sku' ? 20 : 100) || bad(k, `type a whole number from 1 to ${k === 'per_sku' ? 20 : 100}.`);
      if (ch.includes('countries')) { body.countries = v('countries').split(' ').filter(Boolean); if (!body.countries.length) bad('countries', 'keep at least one.'); }
      if (ch.includes('tax')) body.tax = !!v('tax');
      if (ch.some((k) => k.startsWith('of-'))) body.made_of = Object.fromEntries(cat.garments.map((g) => [g.code, v('of-' + g.code).trim()]).filter(([, t]) => t));
      try { await saveSettings(body); } catch (e) { const [k, text] = Object.entries(e.fields || {})[0] || []; if (!k) throw e; bad(k, lower(text)); }
      clear(...Object.keys(names()).map((k) => 'set-' + k));
      return `Saved ${many(ch.length, 'change')}.`;
    }),
  };

  /* ---------- wiring: one listener of each kind ---------- */
  let typing;
  const on = (type, f, capture) => view.addEventListener(type, f, capture);
  on('click', (e) => {
    const el = e.target.closest('[data-do]');
    if (!el || el.getAttribute('aria-disabled')) return;
    ACTS[el.dataset.do]?.(el.dataset, el, e);
  });
  on('submit', (e) => { e.preventDefault(); if (!e.submitter?.getAttribute('aria-disabled')) SUBMITS[e.target.dataset.submit]?.(e.target.dataset); });
  on('input', ({ target: el }) => {
    const { name, value } = el;
    if (el.dataset.pack) { S.pack.done[el.dataset.pack] = el.checked; draw(); toEdge('.ship .btn'); return; }
    if (name === 'q') { S.q = value; if (value.trim()) S.filter = ''; clearTimeout(typing); typing = setTimeout(getOrders, 250); return draw(); }
    if (name === 'left') { S.form.left = value; const n = whole(value); if (n === null) say('left', 'Type a number from 0 to 9999.', true); else setLeft(S.cell, n); return draw(); }
    if (name === 'add-land') { if (value) setLands((a) => [...a, value]); return; }
    const [kind, code] = name.split(':');
    if (code) { setPiece(code, { [kind]: value }); return draw(); }
    S.form[name] = el.type === 'checkbox' ? el.checked : value;
    if (S.said[name]) S.said = {};
    draw();
  });
  on('keydown', (e) => {
    if (e.key === 'Escape' && S.cell) { const s = S.cell; S.cell = null; draw(); view.querySelector(`[data-key="c${s}"]`)?.focus(); }
    if (e.target.name === 'left' && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); ACTS.step({ by: e.key === 'ArrowUp' ? 1 : -1 }); }
    if (e.target.name === 'left' && e.key === 'Enter') view.querySelector(`[data-key="c${S.cell}"]`)?.focus();
  });
  on('error', (e) => { if (e.target.tagName === 'IMG') e.target.classList.add('gone'); }, true);
  const leaving = (e) => { if (anyUnsaved()) e.preventDefault(); }, looking = () => { if (!doc.hidden && S.ready && !S.out && !S.busy) refresh(); };
  win.addEventListener('beforeunload', leaving);
  doc.addEventListener('visibilitychange', looking);

  function speak(text) { live.textContent = live.textContent === text ? text + ' ' : text; }
  draw();
  (async () => {
    try {
      learn(await (catalog || fetch('/desk/catalog.json').then((r) => r.json())));
      await load('home');
      S.ready = true;
      if (S.out) return draw();
      load('settings'); draw();
    } catch { root.querySelector('.wait').textContent = 'The desk could not load. Check your signal and open it again.'; }
  })();
  // Call what mount() returned to let go of the page again, as the preview does when it goes back to the shop.
  const close = () => { win.removeEventListener('beforeunload', leaving); doc.removeEventListener('visibilitychange', looking); clearTimeout(typing); };
  return Object.assign(close, { go });
}

// Where Stripe can collect a shipping address.
const LANDS = ('AC AD AE AF AG AI AL AM AO AQ AR AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CD CF CG CH CI CK CL CM CN CO CR CV CW CY CZ ' +
  'DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HN HR HT HU ID IE IL IM IN IO IQ IS IT JE JM JO JP KE KG KH ' +
  'KI KM KN KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MK ML MM MN MO MQ MR MS MT MU MV MW MX MY MZ NA NC NE NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL ' +
  'PM PN PR PS PT PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SZ TA TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG US UY UZ VA VC VE VG ' +
  'VN VU WF WS XK YE YT ZA ZM ZW').split(' ');
const EUROPE = 'AT BE BG CY CZ DE DK EE ES FI FR GB GR HR HU IE IS IT LI LT LU LV MT NL NO PL PT RO SE SI SK'.split(' ');
