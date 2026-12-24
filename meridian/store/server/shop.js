// What customers can ask for.
import { item, pieces, skusOf, EDITION } from './catalog.js';
import { readSettings, settingsFrom, settings, opening, away, EUROPE } from './settings.js';
import { body, bytes, refuse, limit, hit, who, same, token, isEmail, clean, note } from './web.js';
import { signed } from './stripe.js';
import { mail, trackLink } from './mail.js';
import { reserve, openPayment, reconcile, handleEvent, getOrder, getLines, lineView, isOrderId } from './orders.js';

const level = left => left === undefined ? '0' : left === null ? 'm' : left <= 0 ? '0' : left <= 3 ? '1' : '2';

export async function store(c) {
  const [set, kept] = await c.db.batch([readSettings(c), c.sql('SELECT version, made, pieces FROM shelf')]);
  const s = settingsFrom(set.results), shelf = kept.results[0];
  return {
    now: c.now, mode: s.mode, ...opening(c, s), tz: c.tz, city: c.cf.city || (c.tz.includes('/') ? c.tz.split('/').at(-1).replace(/_/g, ' ') : null), country: c.cf.country || null, away: away(c, s),
    europe: s.countries.some(x => EUROPE.includes(x)),
    currency: s.currency, countries: s.countries, ship: s.ship, made_days: s.made_days, made_of: s.made_of, per_sku: s.per_sku, per_order: s.per_order,
    company: s.company, address: s.address, email: s.email, pieces: shelf?.made === `${shelf?.version} ${EDITION}` ? JSON.parse(shelf.pieces) : await lookAtShelf(c),
  };
}

/** Goes through every size and keeps the answer for the visits after this one, until a trigger in schema.js says that something changed. */
async function lookAtShelf(c) {
  // The condition matches the index stock_there word for word, so sold-out rows are not even read.
  const [shelf, own, stock] = await c.db.batch([c.sql('SELECT version FROM shelf'), c.sql('SELECT code, price, state FROM pieces'), c.sql('SELECT sku, left FROM stock WHERE left IS NULL OR left > 0')]);
  const left = new Map(stock.results.map(r => [r.sku, r.left])), shown = {}, { version } = shelf.results[0];
  for (const { code, price, state } of own.results) {
    const piece = pieces.get(code);
    if (piece && state !== 'off') shown[code] = { price, state, stock: skusOf(piece).map(row => row.map(sku => level(left.get(sku))).join('')) };
  }
  // Not kept if it changed again in the meantime: then the next visit looks.
  await c.sql('UPDATE shelf SET pieces = ?, made = ? WHERE version = ?', JSON.stringify(shown), `${version} ${EDITION}`, version).run();
  return shown;
}

const bag = (message, more) => refuse(400, 'bag', message, more);

/** Turns what the browser sent into lines we stand behind. The browser says what and how many, never how much. */
async function readBag(c, lines, s) {
  if (!Array.isArray(lines) || !lines.length) bag('Your bag is empty.');
  if (lines.length > 40) bag('That is more than one order can hold.');
  const want = new Map();
  for (const l of lines) {
    const i = item(l?.sku);
    if (!i) bag('Something in your bag is not made any more. Please take it out and try again.', { sku: clean(l?.sku, 40) });
    if (!Number.isInteger(l.qty) || l.qty < 1 || l.qty > 1000) bag('Please choose a whole number of each piece.', { sku: i.sku });
    want.set(i.sku, (want.get(i.sku) || 0) + l.qty);
  }
  const { results } = await c.sql('SELECT code, price, state FROM pieces WHERE code IN (SELECT value FROM json_each(?))', JSON.stringify([...want.keys()].map(k => item(k).piece.code))).all();
  const own = new Map(results.map(p => [p.code, p]));
  let count = 0;
  const out = [...want].map(([sku, qty]) => {
    const i = item(sku), p = own.get(i.piece.code);
    if (p?.state !== 'on') bag(`${i.piece.name} is not for sale right now.`, { sku });
    if (qty > s.per_sku) bag(`You can order up to ${s.per_sku} of one piece in one size.`, { sku });
    count += qty;
    return { sku, qty, price: p.price, name: i.name, garment: i.garment.name, tag: i.tag, image: i.image };
  });
  if (count > s.per_order) bag(`One order can hold up to ${s.per_order} pieces.`);
  return out;
}

export async function checkout(c) {
  const input = await body(c.request), name = await who(c);
  await limit(c, name, 'checkout', 120, 10);
  const s = await settings(c), { open, opens_at } = opening(c, s);
  if (!open) refuse(409, 'closed', opens_at ? 'The doors open at noon, your time.' : 'Nothing is for sale yet.', { opens_at });
  const lines = await readBag(c, input.lines, s);
  if (!c.env.STRIPE_KEY) refuse(503, 'pay', 'Payments are not switched on yet.');
  const order = await reserve(c, { lines, settings: s, site: c.url.origin, name, key: token() });
  return { url: await openPayment(c, order, lines, s), id: order.id, key: order.key };
}

async function mine(c, id, key) {
  const order = isOrderId(id) && typeof key === 'string' && key.length < 100 ? await getOrder(c, id) : null;
  if (!order || !same(order.key, key)) refuse(404, 'order', 'We cannot find that order.');
  return order;
}
/** Settles with Stripe if we can. When Stripe is out of reach the page still shows what we know. */
async function fresh(c, order, close) {
  if (order.state !== 'hold' || !order.session || !c.env.STRIPE_KEY) return order;
  // A page that keeps asking gets what we know, without passing every question on to Stripe.
  if (!close && await hit(c, await who(c), 'ask', 5) > 60) return order;
  try { await reconcile(c, order, close); } catch (e) { console.error('reconcile:', order.id, e?.message); }
  return getOrder(c, order.id);
}

export async function cancel(c) {
  const { id, key } = await body(c.request);
  const order = await fresh(c, await mine(c, id, key), true);
  return { ok: true, state: order.state, pending: !!order.pending };
}

export async function order(c) {
  const q = c.url.searchParams, o = await fresh(c, await mine(c, q.get('id'), q.get('key') || ''), false);
  const lines = await getLines(c, o.id), s = await settings(c), europe = canWithdraw(o);
  return {
    id: o.id, state: o.state, pending: !!o.pending, created: o.created, paid: o.paid, shipped: o.shipped, delivered: o.delivered,
    items: lines.map(lineView), made: lines.some(l => l.made), made_days: s.made_days, count: o.count, currency: o.currency,
    subtotal: o.subtotal, shipping: o.shipping, tax: o.tax, discount: o.discount, total: o.total, refunded: o.refunded,
    city: o.city || '', country: o.country || '', email: o.email ? o.email[0] : '',
    carrier: o.carrier || '', tracking: o.tracking || '', track: trackLink(o.carrier, o.tracking), note: s.order_note,
    can_withdraw: europe, withdrawn: europe ? await withdrawn(c, o) : null,
  };
}

// In the EU and the UK an online order can be called off with a button, for 14 days after it arrives. We take it later too: the desk decides.
const canWithdraw = o => EUROPE.includes(o.country) && ['paid', 'shipped', 'delivered'].includes(o.state);
const withdrawn = (c, o) => c.sql(`SELECT at FROM log WHERE ref = ? AND what = 'withdrawn'`, o.id).first('at');
export async function withdraw(c) {
  const { id, key } = await body(c.request), o = await mine(c, id, key);
  if (!canWithdraw(o)) refuse(409, 'state', 'This order cannot be called off here. Please write to us.');
  let at = await withdrawn(c, o);
  if (!at) {
    at = c.now;
    await c.db.batch([note(c, o.id, 'withdrawn'), c.sql('UPDATE orders SET flag = ? WHERE id = ?', 'The customer withdrew from this order. Refund it within 14 days, or once the pieces are back.', o.id)]);
    c.later(mail(c, 'withdrawn', o.id));
  }
  return { ok: true, withdrawn: at };
}

const email = x => isEmail(x = clean(x, 300)) ? x.toLowerCase() : refuse(400, 'email', 'That email address does not look right.');

export async function join(c) {
  const input = await body(c.request), to = email(input.email);
  if (input.code && !pieces.has(input.code)) refuse(400, 'code', 'We do not know that piece.');
  await limit(c, await who(c), 'list', 10, 60);
  await c.sql('INSERT OR IGNORE INTO list (email, code, at) VALUES (?, ?, ?)', to, input.code || '', c.now).run();
  return { ok: true };
}

export async function message(c) {
  const input = await body(c.request), from = email(input.email), text = clean(input.text, 5000, true);
  if (text.length < 2) refuse(400, 'text', 'Please write your message first.');
  if (text.length > 4000) refuse(400, 'text', 'Please keep it under 4,000 characters.');
  await limit(c, await who(c), 'message', 5, 60);
  const about = clean(input.order, 20), id = about.toUpperCase().replace(/^#/, '');
  await c.sql('INSERT INTO messages (at, email, order_id, text) VALUES (?, ?, ?, ?)', c.now, from, isOrderId(id) ? id : about, text).run();
  return { ok: true };
}

export async function webhook(c) {
  if (!c.env.STRIPE_HOOK) refuse(503, 'pay', 'The webhook secret is not set.');
  const raw = await bytes(c.request, 512 * 1024);
  if (!await signed(c.request.headers.get('stripe-signature'), raw, c.env.STRIPE_HOOK, c.now)) refuse(400, 'signature', 'The signature does not match.');
  let event;
  try { event = JSON.parse(new TextDecoder().decode(raw)); } catch { /* refused below */ }
  if (typeof event?.id !== 'string' || typeof event.type !== 'string') refuse(400, 'json', 'That is not an event.');
  if (await c.sql('SELECT 1 AS x FROM events WHERE id = ?', event.id).first()) return { ok: true, again: true };
  await handleEvent(c, event);
  // Only now: if the work above threw, Stripe gets a 500 and sends the event again.
  await c.sql('INSERT OR IGNORE INTO events (id, at) VALUES (?, ?)', event.id, c.now).run();
  return { ok: true };
}
