// The life of an order. Every step is one database batch that only acts while the order is in the right state,
// so it does not matter who gets there first (customer, webhook, sweep, desk) or how often.
import { item } from './catalog.js';
import { stripe, StripeError, sessionParams, HOLD_MINUTES } from './stripe.js';
import { refuse, note } from './web.js';
import { mail } from './mail.js';

// What one address may hold at once without having paid. A campus or an office can put many customers behind one address, so this is not small.
// What keeps one robot from emptying the shelf is the rule next to it: nobody gets to hold more than half of a size.
export const HOLDS = 40, PIECES = 40;
const LETTERS = '23456789ABCDEFGHJKMNPQRSTVWXYZ';
export const isOrderId = s => typeof s === 'string' && s.length === 8 && s[0] === 'M' && [...s.slice(1)].every(x => LETTERS.includes(x));

export function orderId() {
  let id = 'M';
  while (id.length < 8) for (const b of crypto.getRandomValues(new Uint8Array(16)))
    if (b < 240 && id.length < 8) id += LETTERS[b % 30]; // 240 = 8 × 30, so every letter is equally likely
  return id;
}

export const getOrder = (c, id) => c.sql('SELECT * FROM orders WHERE id = ?', id).first();
export const getLines = async (c, id) => (await c.sql('SELECT * FROM lines WHERE order_id = ? ORDER BY rowid', id).all()).results;

// ---- Hold: take the stock and write the order, all or nothing

const failed = (e, what) => String(e?.message).includes(what);

// The new order asks for more than half of a size that its address already holds some of. ?6 address, ?12 lines, ?13 always fine up to this many
const GREEDY = `SELECT 1 FROM json_each(?12) w JOIN stock s ON s.sku = w.value ->> 'sku' AND s.left IS NOT NULL
  JOIN (SELECT l.sku, SUM(l.took) AS mine FROM orders o JOIN lines l ON l.order_id = o.id WHERE o.who = ?6 AND o.state = 'hold' GROUP BY l.sku) h ON h.sku = s.sku
  WHERE h.mine > 0 AND h.mine + (w.value ->> 'qty') > MAX(?13, (s.left + h.mine) / 2)`;

/** Reserves the lines. Returns the new order, or refuses with what is left. */
export async function reserve(c, { lines, settings, site, name, key }) {
  const wanted = JSON.stringify(lines.map(({ sku, qty, price, name }) => ({ sku, qty, price, name })));
  const subtotal = lines.reduce((n, l) => n + l.qty * l.price, 0), count = lines.reduce((n, l) => n + l.qty, 0);
  const { flat, free_over } = settings.ship;
  const shipping = free_over !== null && subtotal >= free_over ? 0 : flat;
  for (let round = 0; round < 5; round++) {
    const id = orderId(), until = c.now + (HOLD_MINUTES + 1) * 60000; // a minute after Stripe's own expiry
    try {
      const done = await c.db.batch([
        // The limits are part of this statement, so requests in the same instant cannot slip past them. When there is no room the
        // currency stays empty, NOT NULL objects, and the whole batch is undone. A first order always fits.
        c.sql(`INSERT INTO orders (id, key, state, created, until, site, who, count, subtotal, shipping, total, currency)
          SELECT ?1, ?2, 'hold', ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10,
            CASE WHEN COUNT(*) = 0 OR (COUNT(*) < ${HOLDS} AND SUM(count) + ?7 <= ${PIECES} AND NOT EXISTS (${GREEDY})) THEN ?11 END
          FROM orders WHERE who = ?6 AND state = 'hold'`,
          id, key, c.now, until, site, name, count, subtotal, shipping, subtotal + shipping, settings.currency, wanted, settings.per_sku),
        // left NULL means made to order: nothing is taken, so nothing will be given back. A SKU without a stock row trips NOT NULL.
        c.sql(`INSERT INTO lines (order_id, sku, qty, price, name, took, made)
          SELECT ?1, w.value ->> 'sku', w.value ->> 'qty', w.value ->> 'price', w.value ->> 'name',
            CASE WHEN s.sku IS NULL THEN NULL WHEN s.left IS NULL THEN 0 ELSE w.value ->> 'qty' END, s.left IS NULL
          FROM json_each(?2) w LEFT JOIN stock s ON s.sku = w.value ->> 'sku'`, id, wanted),
        c.sql(`UPDATE stock SET left = left - (SELECT took FROM lines WHERE order_id = ?1 AND sku = stock.sku)
          WHERE sku IN (SELECT sku FROM lines WHERE order_id = ?1)`, id),
        c.sql('SELECT MAX(made) AS made FROM lines WHERE order_id = ?', id),
      ]);
      return { id, key, site, until, subtotal, made: !!done.at(-1).results[0].made };
    } catch (e) {
      if (failed(e, 'orders.currency')) { if (!await makeRoom(c, name)) break; }
      else if (failed(e, 'CHECK') || failed(e, 'NOT NULL')) {
        const short = await shortages(c, lines);
        if (short.length) refuse(409, 'stock', short.some(l => l.left) ? 'Someone was faster. There are fewer left than you asked for.' : 'Someone was faster. That one is gone for now.', { lines: short });
      } else if (!failed(e, 'UNIQUE')) throw e; // very rarely two orders draw the same id: go again
    }
  }
  refuse(429, 'slow', 'Many people on your connection are paying right now. Try again in a few minutes, or switch between Wi-Fi and mobile data.');
}

export async function shortages(c, lines) {
  const { results } = await c.sql('SELECT sku, left FROM stock WHERE sku IN (SELECT value FROM json_each(?))', JSON.stringify(lines.map(l => l.sku))).all();
  const left = new Map(results.map(r => [r.sku, r.left]));
  return lines.filter(l => !left.has(l.sku) || (left.get(l.sku) !== null && left.get(l.sku) < l.qty)).map(l => ({ sku: l.sku, left: left.get(l.sku) ?? 0 }));
}

/** Lets go of this address's oldest hold, but never of one from the last ten minutes: somebody may be typing a card number. True when it is worth trying again. */
async function makeRoom(c, name) {
  const oldest = await c.sql(`SELECT * FROM orders WHERE who = ? AND state = 'hold' ORDER BY created, id LIMIT 1`, name).first();
  if (!oldest) return true;
  if (c.now - oldest.created <= 600000) return false;
  await reconcile(c, oldest, true).catch(e => { if (!(e instanceof StripeError)) throw e; });
  return (await getOrder(c, oldest.id)).who !== name;
}

/** Makes the payment page for a reserved order. If that fails the stock goes straight back. */
export async function openPayment(c, order, lines, settings) {
  let session;
  try {
    session = await stripe(c, 'POST', 'checkout/sessions', sessionParams({ ...order, now: c.now, lines, settings }), `checkout-${order.id}`);
    const saved = await c.sql(`UPDATE orders SET session = ?1 WHERE id = ?2 AND state = 'hold'`, session.id, order.id).run();
    if (!saved.meta.changes) throw new StripeError('The hold was let go while the payment page was being made.', 0, 'released', true);
    return session.url;
  } catch (e) {
    // Nobody has seen this session's address, so it cannot be paid; closing it is only tidiness.
    if (session) await expire(c, session.id).catch(() => {});
    await release(c, order.id, 'no payment page');
    console.error('checkout:', order.id, e?.message);
    refuse(503, 'pay', 'The payment page did not open. Nothing was charged. Please try again in a moment.');
  }
}

// ---- Hold → lapsed

/** Gives the stock back, once. True when this call was the one that did it. */
export async function release(c, id, why) {
  const holding = `EXISTS (SELECT 1 FROM orders WHERE id = ?1 AND state = 'hold')`;
  const out = await c.db.batch([
    c.sql(`INSERT INTO log (at, ref, what, detail) SELECT ?2, ?1, 'lapsed', ?3 WHERE ${holding}`, id, c.now, why),
    ...giveBack(c, id, holding),
    c.sql(`UPDATE orders SET state = 'lapsed', who = NULL, pending = 0 WHERE id = ?1 AND state = 'hold'`, id),
  ]);
  return out.at(-1).meta.changes > 0;
}
const giveBack = (c, id, when) => [
  c.sql(`UPDATE stock SET left = left + (SELECT took FROM lines WHERE order_id = ?1 AND sku = stock.sku)
    WHERE sku IN (SELECT sku FROM lines WHERE order_id = ?1 AND took > 0) AND ${when}`, id),
  c.sql(`UPDATE lines SET took = 0 WHERE order_id = ?1 AND ${when}`, id),
];

// ---- Hold → paid (or lapsed → paid, when the money came late)

export const isPaid = s => s.status === 'complete' && (s.payment_status === 'paid' || s.payment_status === 'no_payment_required');
const idOf = x => typeof x === 'string' ? x : x?.id ?? null;

/** Records a payment. True when this call was the one that did it. */
export async function settle(c, id, s) {
  const who = s.customer_details || {}, parcel = s.collected_information?.shipping_details || s.shipping_details || {};
  const place = parcel.address || who.address || {}, sums = s.total_details || {};
  const address = JSON.stringify({ name: parcel.name || who.name || '', ...Object.fromEntries(['line1', 'line2', 'city', 'state', 'postal_code', 'country'].map(k => [k, place[k] || ''])) });
  const lapsed = `EXISTS (SELECT 1 FROM orders WHERE id = ?1 AND state = 'lapsed')`;
  const out = await c.db.batch([
    c.sql(`INSERT INTO log (at, ref, what, detail) SELECT ?2, id, 'paid', CASE WHEN state = 'lapsed' THEN 'late' ELSE '' END FROM orders WHERE id = ?1 AND state IN ('hold', 'lapsed')`, id, c.now),
    // A late payment: its stock went back already, so take it again where it is still there.
    c.sql(`UPDATE lines SET
        short = COALESCE((SELECT left < lines.qty FROM stock WHERE sku = lines.sku), 0),
        made = COALESCE((SELECT left IS NULL FROM stock WHERE sku = lines.sku), 0),
        took = COALESCE((SELECT CASE WHEN left >= lines.qty THEN lines.qty ELSE 0 END FROM stock WHERE sku = lines.sku), 0)
      WHERE order_id = ?1 AND ${lapsed}`, id),
    c.sql(`UPDATE stock SET left = left - (SELECT took FROM lines WHERE order_id = ?1 AND sku = stock.sku)
      WHERE sku IN (SELECT sku FROM lines WHERE order_id = ?1 AND took > 0) AND ${lapsed}`, id),
    c.sql(`UPDATE orders SET
        flag = CASE WHEN state = 'lapsed' AND EXISTS (SELECT 1 FROM lines WHERE order_id = ?1 AND short = 1)
          THEN 'Paid after the hold ran out, and some of it had sold by then. Make more or refund.' ELSE flag END,
        state = 'paid', who = NULL, pending = 0, paid = ?2, session = ?3, intent = ?4,
        currency = COALESCE(?5, currency), subtotal = COALESCE(?6, subtotal), shipping = ?7, tax = ?8, discount = ?9, total = COALESCE(?10, total),
        email = ?11, name = ?12, phone = ?13, address = ?14, city = ?15, country = ?16
      WHERE id = ?1 AND state IN ('hold', 'lapsed')`, id, c.now, s.id, idOf(s.payment_intent),
      s.currency ?? null, s.amount_subtotal ?? null, s.shipping_cost?.amount_subtotal ?? sums.amount_shipping ?? 0, sums.amount_tax ?? 0, sums.amount_discount ?? 0, s.amount_total ?? null,
      who.email || s.customer_email || null, parcel.name || who.name || null, who.phone || null, address, place.city || '', place.country || ''),
  ]);
  if (!out.at(-1).meta.changes) return false;
  c.later(mail(c, 'paid', id));
  return true;
}

/** Checkout is finished but the bank is not (a delayed payment method): keep the stock, but it no longer counts for the address. */
const wait = (c, id, session) => c.sql(`UPDATE orders SET pending = 1, who = NULL, session = COALESCE(session, ?3), until = ?2 WHERE id = ?1 AND state = 'hold'`, id, c.now + 3600000, session).run();

/** Closes a session at Stripe. No idempotency key: closing twice is harmless, and a key would replay an old "not now". */
const expire = (c, session) => stripe(c, 'POST', `checkout/sessions/${session}/expire`);

/**
 * Asks Stripe what became of a held order and acts on it. With `close` an unpaid session is ended first.
 * Stock only ever goes back once Stripe has said the session can no longer be paid.
 */
export async function reconcile(c, order, close = false) {
  if (order.state !== 'hold') return;
  if (!order.session) { if (close) await release(c, order.id, 'never opened'); return; }
  const ask = () => stripe(c, 'GET', `checkout/sessions/${order.session}`, { expand: ['payment_intent'] });
  let s;
  try {
    s = await ask();
    if (s.status === 'open' && close) {
      try { s = { ...s, ...await expire(c, order.session), payment_intent: s.payment_intent }; } catch (e) {
        s = await ask(); // it may have been paid, or have run out, in this very moment
        if (s.status === 'open') throw e;
      }
    }
  } catch (e) {
    if (e.status === 404 && e.code === 'resource_missing') return void await release(c, order.id, 'unknown to Stripe');
    throw e;
  }
  await take(c, order.id, s);
}

/** Acts on a session's final word, whether it came from asking or from a webhook. */
async function take(c, id, s) {
  if (isPaid(s)) return settle(c, id, s);
  if (s.status === 'expired') return release(c, id, 'not paid');
  if (s.status !== 'complete') return;
  const dead = ['requires_payment_method', 'canceled'].includes(s.payment_intent?.status);
  return dead ? release(c, id, 'payment failed') : wait(c, id, s.id);
}

// ---- Refunds

/**
 * Records that `refunded` cents in all have gone back, wherever the refund was made. Only ever goes up,
 * so the desk's answer and Stripe's webhook can both report the same refund.
 */
export async function refundTo(c, id, refunded, restock = false) {
  const sold = `EXISTS (SELECT 1 FROM orders WHERE id = ?1 AND state IN ('paid', 'shipped', 'delivered', 'refunded'))`;
  const [before, , change] = await c.db.batch([
    c.sql('SELECT refunded FROM orders WHERE id = ?', id),
    c.sql(`INSERT INTO log (at, ref, what, detail) SELECT ?2, id, 'refunded', CAST(?3 - refunded AS TEXT) FROM orders WHERE id = ?1 AND (refunded < ?3 OR total = 0) AND state IN ('paid', 'shipped', 'delivered')`, id, c.now, refunded),
    c.sql(`UPDATE orders SET refunded = ?2, state = CASE WHEN ?2 >= total THEN 'refunded' ELSE state END
      WHERE id = ?1 AND (refunded < ?2 OR total = 0) AND state IN ('paid', 'shipped', 'delivered')`, id, refunded),
    ...(restock ? giveBack(c, id, sold) : []),
  ]);
  const old = before.results[0], amount = refunded - (old?.refunded ?? 0);
  if (change.meta.changes && amount > 0) c.later(mail(c, 'refunded', id, amount));
  return change.meta.changes > 0;
}

/** The desk's refund button. */
export async function refund(c, order, amount, restock) {
  if (!['paid', 'shipped', 'delivered'].includes(order.state)) refuse(409, 'state', 'Only a paid order can be refunded.');
  const free = order.total === 0; // paid with a 100% code: nothing to send back, but it can be called off
  if (!Number.isInteger(amount) || amount < (free ? 0 : 1) || amount > order.total - order.refunded) refuse(400, 'amount', `Choose an amount up to ${((order.total - order.refunded) / 100).toFixed(2)}.`);
  if (free) return void await refundTo(c, order.id, 0, restock);
  if (!c.env.STRIPE_KEY) refuse(503, 'pay', 'Stripe is not connected.');
  if (!order.intent) refuse(409, 'state', 'This order has no Stripe payment to refund.');
  // The same click twice gives the same key, so the money moves once. After a definite "no" the key must change,
  // because Stripe repeats its first answer for a key, refusals included.
  const { n } = await c.sql(`SELECT COUNT(*) AS n FROM log WHERE ref = ? AND what = 'refund refused'`, order.id).first();
  let r;
  try {
    r = await stripe(c, 'POST', 'refunds', { payment_intent: order.intent, amount, metadata: { order: order.id }, expand: ['charge'] }, `refund-${order.id}-${order.refunded}-${amount}-${n}`);
  } catch (e) {
    if (e.sure) await note(c, order.id, 'refund refused', e.message).run();
    refuse(502, 'pay', e.sure ? `Stripe refused the refund: ${e.message}` : 'Stripe did not answer. Check the order in a minute before trying again.');
  }
  if (r.status === 'failed' || r.status === 'canceled') {
    await note(c, order.id, 'refund refused', r.status).run();
    refuse(502, 'pay', 'The bank turned the refund down. Look at the payment in Stripe.');
  }
  await refundTo(c, order.id, Math.max(order.refunded + amount, r.charge?.amount_refunded || 0), restock);
}

// ---- Webhook

// Only what we wrote there ourselves. A buyer can choose the client_reference_id of a Payment Link on the same Stripe account.
const orderOf = x => isOrderId(x.metadata?.order) ? x.metadata.order : undefined;

/** Does what an event asks. Throws when it could not, so that Stripe sends it again. */
export async function handleEvent(c, { type, data }) {
  const x = data?.object || {};
  if (type.startsWith('checkout.session.')) {
    const id = orderOf(x), order = id && await getOrder(c, id);
    if (!order) return void (id && isPaid(x) && await note(c, id, 'unknown order paid', x.id).run());
    if (type === 'checkout.session.completed' || type === 'checkout.session.async_payment_succeeded') await take(c, id, x);
    else if (type === 'checkout.session.expired') await release(c, id, 'not paid');
    else if (type === 'checkout.session.async_payment_failed') await release(c, id, 'payment failed');
  } else if (type === 'charge.refunded') {
    const intent = idOf(x.payment_intent), id = orderOf(x);
    let order = (intent && await c.sql('SELECT * FROM orders WHERE intent = ?', intent).first()) || (id && await getOrder(c, id));
    if (!order) return;
    if (order.state === 'hold' || order.state === 'lapsed') { // the refund overtook the payment: settle that first
      const s = order.session && await stripe(c, 'GET', `checkout/sessions/${order.session}`);
      if (!s || !isPaid(s)) throw new Error('refund before payment');
      await settle(c, order.id, s);
    }
    await refundTo(c, order.id, x.amount_refunded || 0);
  } else if (FLAGS[type] && idOf(x.payment_intent)) { // nothing to do by machine, but the desk must see it
    await c.sql(`UPDATE orders SET flag = ? WHERE intent = ?`, FLAGS[type], idOf(x.payment_intent)).run();
  }
}
const FLAGS = {
  'refund.failed': 'A refund did not go through at the bank. Look at this payment in Stripe.',
  'charge.dispute.created': 'The customer asked their bank for the money back. Answer the dispute in Stripe.',
};

// ---- Every five minutes

export async function sweep(c) {
  await c.db.batch([
    c.sql('DELETE FROM hits WHERE until < ?', c.now),
    c.sql('DELETE FROM sessions WHERE until < ?', c.now),
    c.sql('DELETE FROM events WHERE at < ?', c.now - 30 * 86400000), // Stripe gives up after three days
  ]);
  if (!c.env.STRIPE_KEY) return;
  // A small bite each time: one run may make 50 calls on Cloudflare's free plan, and an order can need three. Stripe's own "expired" events do most of the work.
  const { results } = await c.sql(`SELECT * FROM orders WHERE state = 'hold' AND until < ? ORDER BY until LIMIT 15`, c.now).all();
  for (const o of results) try { await reconcile(c, o, true); } catch (e) {
    console.error('sweep:', o.id, e?.message);
    await c.sql(`UPDATE orders SET until = ? WHERE id = ? AND state = 'hold'`, c.now + 300000, o.id).run(); // to the back of the queue
  }
}

/** A stored line with what the catalog knows about it. */
export function lineView(l) {
  const i = item(l.sku);
  return { sku: l.sku, qty: l.qty, price: l.price, name: l.name, garment: i?.garment.name || '', tag: i?.tag || '', image: i?.image || '', color: i ? i.piece.colors[i.color].name : '', size: i?.size || '' };
}
