// The back office. Everything here needs a session, except asking for one.
import { catalog, pieces, skusOf, item } from './catalog.js';
import { settings, saveSettings } from './settings.js';
import { wall, day } from './noon.js';
import { body, refuse, json, file, hit, who, same, token, hmac, clean, note } from './web.js';
import { getOrder, getLines, lineView, refund, reconcile } from './orders.js';
import { mail, mailOn, trackLink } from './mail.js';

const COOKIE = '__Host-desk', DAYS = 14, TRIES = 10, LOCK = 15;
const SOLD = `state IN ('paid', 'shipped', 'delivered', 'refunded')`;
const STATES = ['hold', 'paid', 'shipped', 'delivered', 'lapsed', 'refunded'];

// ---- Coming in

/**
 * The browser's own Request and Response objects refuse to carry cookies, so the in-browser preview
 * passes env.JAR = { get(): 'name=value; …', set(cookieString) } instead. Nothing else may set it.
 */
const cookies = c => (c.env.JAR ? c.env.JAR.get() : c.request.headers.get('cookie')) || '';
const passport = c => cookies(c).split(/;\s*/).find(x => x.startsWith(COOKIE + '='))?.slice(COOKIE.length + 1) || '';
function withCookie(c, value, seconds) {
  const cookie = `${COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${seconds}`;
  if (c.env.JAR) c.env.JAR.set(cookie);
  return json({ ok: true }, 200, c.env.JAR ? {} : { 'set-cookie': cookie });
}
// The password is part of the hash, so changing it signs everybody out.
const stamp = (c, t) => hmac(c.env.DESK_PASSWORD, `session:${t}`);

/** Runs before every desk endpoint. */
export async function guard(c, path) {
  if (String(c.env.DESK_PASSWORD || '').length < 10) refuse(503, 'setup', 'The desk is closed: set the secret DESK_PASSWORD to at least 10 characters first.');
  if (c.request.method === 'POST' && !c.env.JAR) {
    const from = c.request.headers.get('origin'), site = c.request.headers.get('sec-fetch-site');
    if (from ? from !== c.url.origin : site !== 'same-origin') refuse(403, 'origin', 'That request came from another site.');
  }
  if (path === 'in') return;
  const t = passport(c);
  const ok = t && await c.sql('SELECT 1 AS x FROM sessions WHERE hash = ? AND until > ?', await stamp(c, t), c.now).first();
  if (!ok) refuse(401, 'in', 'Please sign in.');
}

export async function enter(c) {
  const { password } = await body(c.request), name = await who(c);
  // Counted before looking at the password, so a burst of parallel guesses cannot slip past the limit.
  const n = await hit(c, name, 'desk', LOCK);
  const locked = () => refuse(429, 'locked', `Too many wrong tries. Wait ${LOCK} minutes and try again.`);
  if (n > TRIES) locked();
  const right = typeof password === 'string' && password.length <= 500 && same(await hmac('desk', c.env.DESK_PASSWORD), await hmac('desk', password));
  if (!right) {
    if (n < TRIES) refuse(401, 'password', 'That is not the password.');
    await c.db.batch([c.sql(`UPDATE hits SET until = ? WHERE who = ? AND what = 'desk'`, c.now + LOCK * 60000, name), note(c, '', 'desk locked')]);
    locked();
  }
  const t = token();
  await c.db.batch([
    c.sql(`DELETE FROM hits WHERE who = ? AND what = 'desk'`, name),
    c.sql('INSERT INTO sessions (hash, until) VALUES (?, ?)', await stamp(c, t), c.now + DAYS * 86400000),
    note(c, '', 'signed in'),
  ]);
  return withCookie(c, t, DAYS * 86400);
}

export async function leave(c) {
  await c.sql('DELETE FROM sessions WHERE hash = ?', await stamp(c, passport(c))).run();
  return withCookie(c, '', 0);
}

// ---- Looking

export async function home(c) {
  const today = wall(day(c.now, c.tz), 0, c.tz), week = wall(day(c.now, c.tz, 6), 0, c.tz);
  const sum = from => c.sql(`SELECT COUNT(*) AS orders, COALESCE(SUM(total - refunded), 0) AS total FROM orders WHERE paid >= ? AND ${SOLD}`, from);
  const count = (table, where = '1') => c.sql(`SELECT COUNT(*) AS n FROM ${table} WHERE ${where}`);
  const [a, b, ship, holds, messages, list, flags, low, counted, last] = await c.db.batch([
    sum(today), sum(week), count('orders', `state = 'paid'`), count('orders', `state = 'hold'`), count('messages', 'done = 0'), c.sql('SELECT COUNT(DISTINCT email) AS n FROM list'), count('orders', `flag <> ''`),
    // Running out comes before already gone.
    c.sql(`SELECT s.sku, s.left FROM stock s JOIN pieces p ON p.code = lower(substr(s.sku, 1, 4)) WHERE s.left <= 3 AND p.state = 'on' ORDER BY s.left = 0, s.left, s.sku LIMIT 12`),
    c.sql('SELECT EXISTS (SELECT 1 FROM stock WHERE left IS NULL OR left > 0) AS n'),
    c.sql('SELECT (SELECT MAX(paid) FROM orders WHERE paid > ?) AS paid, (SELECT MAX(at) FROM events) AS heard', c.now - 7 * 86400000),
  ]);
  const s = await settings(c), n = r => r.results[0].n, key = c.env.STRIPE_KEY || '', { paid, heard } = last.results[0];
  return {
    today: { ...a.results[0] }, week: { ...b.results[0] }, to_ship: n(ship), holds: n(holds), messages: n(messages), list: n(list), flags: n(flags), low: low.results, counted: !!n(counted),
    mode: s.mode, drop_date: s.drop_date, currency: s.currency, pay: !key ? 'off' : /^[sr]k_live_/.test(key) ? 'live' : 'test', hook: !!c.env.STRIPE_HOOK, mail: mailOn(c.env),
    // Somebody paid and Stripe's own message about it never came: usually the signing secret of the other mode, test or live.
    deaf: !!paid && paid < c.now - 600000 && (heard || 0) < paid - 60000,
    made_of: catalog.garments.filter(g => !s.made_of[g.code]).length, who: !!(s.company && s.address && s.email),
  };
}

export async function orders(c) {
  const q = c.url.searchParams, state = q.get('state') || '', find = clean(q.get('q'), 100), where = [], args = [];
  const add = (text, ...a) => { where.push(text); args.push(...a); };
  if (state && !STATES.includes(state)) refuse(400, 'state', 'There is no such state.');
  const exact = find.toUpperCase().replace(/^#/, '');
  if (state) add('state = ?', state); else add(`(${SOLD} OR id = ?)`, exact);
  if (find) {
    const low = find.replace(/[A-Z]+/g, x => x.toLowerCase()); // SQLite's lower() knows only these letters too. No LIKE: D1 takes no pattern over 50 characters, and an email address can be longer
    add('(instr(id, ?) OR instr(lower(email), ?) OR instr(lower(name), ?) OR instr(lower(city), ?) OR instr(lower(tracking), ?))', exact, low, low, low, low);
  }
  const before = /^(\d{1,15})(?:\.(M\w{7}))?$/.exec(q.get('before') || '');
  if (before) add('(created < ? OR (created = ? AND id < ?))', +before[1], +before[1], before[2] || '');
  const { results } = await c.sql(`SELECT id, created, state, name, email, total, refunded, currency, count, city, country, flag, pending FROM orders WHERE ${where.join(' AND ')} ORDER BY created DESC, id DESC LIMIT 51`, ...args).all();
  const page = results.slice(0, 50), last = page.at(-1);
  return { orders: page, next: results.length > 50 ? `${last.created}.${last.id}` : null };
}

const find = async (c, id) => await getOrder(c, String(id)) || refuse(404, 'order', 'There is no such order.');

export async function order(c, id = c.url.searchParams.get('id')) {
  const { key, who: _, until, site, address, ...o } = await find(c, id);
  const lines = await getLines(c, o.id);
  const { results: log } = await c.sql('SELECT at, what, detail FROM log WHERE ref = ? ORDER BY id DESC LIMIT 100', o.id).all();
  return {
    ...o, address: address ? JSON.parse(address) : null, track: trackLink(o.carrier, o.tracking), link: `${site}/order?id=${o.id}&key=${key}`, log,
    lines: lines.map(l => ({ ...lineView(l), made: !!l.made, short: !!l.short, took: l.took })),
  };
}

// ---- Working on an order

const CARRIERS = new Map([['usps', 'USPS'], ['ups', 'UPS'], ['fedex', 'FedEx'], ['dhl', 'DHL']]);

export async function change(c) {
  const input = await body(c.request), o = await find(c, input.id);
  // Changes and logs in one batch; the state is checked again inside, in case someone else was faster.
  const move = async (set, from, what, detail, ...args) => {
    const when = `id = ? AND state IN (${from.map(s => `'${s}'`)})`;
    const [, done] = await c.db.batch([
      c.sql(`INSERT INTO log (at, ref, what, detail) SELECT ?, id, ?, ? FROM orders WHERE ${when}`, c.now, what, detail, o.id),
      c.sql(`UPDATE orders SET ${set} WHERE ${when}`, ...args, o.id),
    ]);
    if (!done.meta.changes) refuse(409, 'state', `This order is ${o.state === 'hold' ? 'still waiting for payment' : o.state}, so that is not possible.`);
  };
  switch (input.do) {
    case 'ship': {
      const given = clean(input.carrier, 40), carrier = CARRIERS.get(given.toLowerCase().replace(/[^a-z]/g, '')) || given, tracking = clean(input.tracking, 60);
      if (tracking && !/^[\w .\-/]+$/.test(tracking)) refuse(400, 'tracking', 'A tracking number has only letters, digits, spaces and dashes.');
      await move('state = ?, shipped = COALESCE(shipped, ?), carrier = ?, tracking = ?', ['paid', 'shipped'], 'shipped', `${carrier} ${tracking}`.trim(), 'shipped', c.now, carrier, tracking);
      // Also after a corrected number, but not when the same thing is saved again.
      if (o.state === 'paid' || (tracking && tracking !== o.tracking)) c.later(mail(c, 'shipped', o.id));
      break;
    }
    case 'deliver': await move('state = ?, delivered = ?', ['shipped'], 'delivered', '', 'delivered', c.now); break;
    case 'unship': await move(`state = ?, shipped = NULL, delivered = NULL, carrier = NULL, tracking = NULL`, ['shipped', 'delivered'], 'back to packing', `${o.carrier || ''} ${o.tracking || ''}`.trim(), 'paid'); break;
    case 'note': {
      const text = clean(input.note, 2000, true);
      await c.db.batch([c.sql('UPDATE orders SET note = ? WHERE id = ?', text, o.id), note(c, o.id, 'note', text)]);
      break;
    }
    case 'unflag': await c.db.batch([c.sql(`UPDATE orders SET flag = '' WHERE id = ?`, o.id), note(c, o.id, 'flag cleared', o.flag)]); break;
    case 'refund': await refund(c, o, input.amount, input.restock === true); break;
    case 'check': // ask Stripe now instead of waiting for the sweep
      if (!c.env.STRIPE_KEY) refuse(503, 'pay', 'Stripe is not connected.');
      await reconcile(c, o); break;
    default: refuse(400, 'do', 'There is no such action.');
  }
  return order(c, o.id);
}

// ---- Stock, pieces, settings

export async function stock(c) {
  const [own, rows] = await c.db.batch([c.sql('SELECT code, price, state FROM pieces'), c.sql('SELECT sku, left FROM stock')]);
  const left = new Map(rows.results.map(r => [r.sku, r.left])), known = new Map(own.results.map(p => [p.code, p]));
  return { pieces: [...pieces.values()].filter(p => known.has(p.code)).map(p => ({
    ...known.get(p.code), left: Object.fromEntries(skusOf(p).flat().map(sku => [sku, left.has(sku) ? left.get(sku) : 0])),
  })) };
}

export async function setStock(c) {
  const { set } = await body(c.request);
  if (!Array.isArray(set) || !set.length || set.length > 600) refuse(400, 'stock', 'Send between 1 and 600 stock numbers.');
  for (const x of set) {
    if (!item(x?.sku)) refuse(400, 'stock', 'There is no such piece, color and size.', { sku: clean(x?.sku, 40) });
    if (![x.left, x.was ?? null].every(n => n === null || (Number.isInteger(n) && n >= 0 && n <= 100000))) refuse(400, 'stock', 'Stock is a whole number from 0 up, or made to order.', { sku: x.sku });
  }
  const rows = JSON.stringify(set.map(({ sku, left, was }) => ({ sku, left, was })));
  // `was` is the number the sender saw. If a sale has changed it since, nothing at all is saved.
  const moved = `FROM json_each(?1) w LEFT JOIN stock s ON s.sku = w.value ->> 'sku'
    WHERE json_type(w.value, '$.was') IS NOT NULL AND w.value ->> 'was' IS NOT CASE WHEN s.sku IS NULL THEN 0 ELSE s.left END`;
  const [now, , done] = await c.db.batch([
    c.sql(`SELECT w.value ->> 'sku' AS sku, CASE WHEN s.sku IS NULL THEN 0 ELSE s.left END AS left ${moved}`, rows),
    c.sql(`INSERT INTO log (at, what, detail) SELECT ?2, 'stock', ?3 WHERE NOT EXISTS (SELECT 1 ${moved})`, rows, c.now, set.map(x => `${x.sku}=${x.left ?? 'made to order'}`).join(' ').slice(0, 20000)),
    c.sql(`INSERT INTO stock (sku, left) SELECT value ->> 'sku', value ->> 'left' FROM json_each(?1) WHERE NOT EXISTS (SELECT 1 ${moved}) ON CONFLICT (sku) DO UPDATE SET left = excluded.left`, rows),
  ]);
  if (!done.meta.changes) refuse(409, 'moved', 'Stock moved while you were editing. Nothing was saved.', { lines: now.results });
  return { ok: true };
}

export async function setPiece(c) {
  const { code, price, state } = await body(c.request);
  if (!pieces.has(code)) refuse(400, 'piece', 'There is no such piece.');
  if (price === undefined && state === undefined) refuse(400, 'piece', 'Send a price or a state.');
  if (price !== undefined && !(Number.isInteger(price) && price >= 100 && price <= 10000000)) refuse(400, 'price', 'A price is at least 1.00, in whole cents.');
  if (state !== undefined && !['on', 'soon', 'off'].includes(state)) refuse(400, 'state', 'Choose on, soon or off.');
  const [done] = await c.db.batch([
    c.sql('UPDATE pieces SET price = COALESCE(?, price), state = COALESCE(?, state) WHERE code = ?', price ?? null, state ?? null, code),
    note(c, code, 'piece', { price, state }),
  ]);
  if (!done.meta.changes) refuse(409, 'setup', 'This piece is not in the database yet. Run the seed step again.');
  return { ok: true, piece: await c.sql('SELECT code, price, state FROM pieces WHERE code = ?', code).first() };
}

export const getSettings = settings;
export const setSettings = async c => saveSettings(c, await body(c.request));

// ---- People

export async function list(c) {
  // One person may wait for several pieces, so there can be more rows than people.
  const [n, rows] = await c.db.batch([c.sql('SELECT COUNT(*) AS total, COUNT(DISTINCT email) AS people FROM list'), c.sql('SELECT email, code, at FROM list ORDER BY at DESC, email LIMIT 500')]);
  return { ...n.results[0], list: rows.results };
}
export async function takeOff(c) {
  const { email } = await body(c.request);
  const [r] = await c.db.batch([c.sql('DELETE FROM list WHERE email = ?', clean(email, 300)), note(c, '', 'taken off the list')]); // not whom: they asked us to forget them
  if (!r.meta.changes) refuse(404, 'list', 'That address is not on the list.');
  return { ok: true };
}
/** Those to answer come first, so that junk cannot push a customer out of sight. */
export async function messages(c) {
  const from = Math.max(0, parseInt(c.url.searchParams.get('from'), 10) || 0);
  const { results } = await c.sql('SELECT id, at, email, order_id AS "order", text, done FROM messages ORDER BY done, id DESC LIMIT 101 OFFSET ?', from).all();
  return { messages: results.slice(0, 100).map(m => ({ ...m, done: !!m.done })), next: results.length > 100 ? from + 100 : null };
}
export async function setMessage(c) {
  const { id, done } = await body(c.request);
  if (!Number.isInteger(id) || typeof done !== 'boolean') refuse(400, 'message', 'Say which message, and whether it is done.');
  const [r] = await c.db.batch([c.sql('UPDATE messages SET done = ? WHERE id = ?', done ? 1 : 0, id), note(c, '', 'message', { id, done })]);
  if (!r.meta.changes) refuse(404, 'message', 'There is no such message.');
  return { ok: true };
}

// ---- Spreadsheets

/** Quotes every cell, and defuses the ones a spreadsheet would run as a formula. */
export const csv = rows => '\ufeff' + rows.map(r => r.map(v => {
  const s = String(v ?? '');
  return `"${(typeof v !== 'number' && /^\s*[=+\-@\t\r]/.test(s) ? "'" + s : s).replace(/"/g, '""')}"`;
}).join(',')).join('\r\n') + '\r\n';
const when = ms => ms ? new Date(ms).toISOString() : '';

export async function ordersCsv(c) {
  const [os, ls] = await c.db.batch([
    c.sql(`SELECT * FROM orders WHERE ${SOLD} ORDER BY created DESC`),
    c.sql(`SELECT l.* FROM lines l JOIN orders o ON o.id = l.order_id WHERE o.${SOLD} ORDER BY l.rowid`),
  ]);
  const by = Map.groupBy ? Map.groupBy(ls.results, l => l.order_id) : ls.results.reduce((m, l) => m.set(l.order_id, [...(m.get(l.order_id) || []), l]), new Map());
  return file(csv([
    ['order', 'created', 'paid', 'state', 'name', 'email', 'phone', 'line1', 'line2', 'city', 'region', 'postal code', 'country', 'items', 'count', 'currency', 'subtotal', 'shipping', 'tax', 'discount', 'total', 'refunded', 'carrier', 'tracking', 'shipped', 'note'],
    ...os.results.map(o => {
      const a = JSON.parse(o.address || '{}'), $ = n => +(n / 100).toFixed(2);
      return [o.id, when(o.created), when(o.paid), o.state, o.name, o.email, o.phone, a.line1, a.line2, a.city, a.state, a.postal_code, a.country,
        (by.get(o.id) || []).map(l => `${l.qty} x ${l.sku}`).join('; '), o.count, o.currency.toUpperCase(), $(o.subtotal), $(o.shipping), $(o.tax), $(o.discount), $(o.total), $(o.refunded), o.carrier, o.tracking, when(o.shipped), o.note];
    }),
  ]), 'meridian-orders.csv');
}
export async function listCsv(c) {
  const { results } = await c.sql('SELECT email, code, at FROM list ORDER BY at').all();
  return file(csv([['email', 'piece', 'joined'], ...results.map(r => [r.email, r.code ? pieces.get(r.code)?.name || r.code : '', when(r.at)])]), 'meridian-list.csv');
}
