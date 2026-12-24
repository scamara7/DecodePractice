import test from 'node:test';
import assert from 'node:assert/strict';
import { open, from, SITE, MIN } from './shop.mjs';
import { form, sessionParams } from '../server/stripe.js';
import { orderId, isOrderId, reserve, HOLDS } from '../server/orders.js';
import { context, Refusal } from '../server/web.js';
import { DEFAULTS } from '../server/settings.js';

const A = 'OT12-23N-M', B = 'OT12-0-M', KIDS = 'YT06-0-XXL';

test('a customer buys: prices, names and shipping come from the server', async () => {
  const t = await open({ stock: { [A]: 5, [B]: 5 }, env: { RESEND_KEY: 're_x', MAIL_FROM: 'Meridian <store@example.com>' } });
  const r = await t.post('/api/checkout', { lines: [{ sku: A, qty: 1, price: 1, name: 'free' }, { sku: B, qty: 1 }, { sku: A, qty: 1 }], total: 5, currency: 'xxx' });
  assert.equal(r.status, 200);
  assert.match(r.id, /^M[2-9A-HJKMNP-TV-Z]{7}$/);
  assert.equal(r.key.length, 43);
  assert.match(r.url, /^https:\/\/checkout\.stripe\.com\//);
  assert.deepEqual([await t.left(A), await t.left(B)], [3, 4]);

  const { sent } = t.pay.sessions[0];
  assert.deepEqual(sent.line_items.map(l => [l.price_data.product_data.metadata.sku, l.quantity, l.price_data.unit_amount]), [[A, '2', '15000'], [B, '1', '15000']]);
  assert.deepEqual(sent.line_items[1].price_data.product_data, {
    name: 'Grand Complication, Ruby at Noon, M', description: 'Oversized tee, MRD-OT-1200-0', images: [`${SITE}/i/ot12-2-b.webp`], metadata: { sku: B } });
  assert.equal(sent.shipping_options[0].shipping_rate_data.fixed_amount.amount, '0'); // 450.00 is over the free shipping line
  assert.equal(sent.expires_at, String(Math.floor(t.ms / 1000) + 31 * 60));
  assert.equal(sent.success_url, `${SITE}/order?id=${r.id}&key=${r.key}`);
  assert.equal(sent.cancel_url, `${SITE}/bag?back=${r.id}&key=${r.key}`);
  assert.deepEqual(sent.branding_settings, { background_color: '#DADCD8', button_color: '#4A0714', border_style: 'rectangular', display_name: 'Meridian' });
  assert.equal(sent.automatic_tax, undefined);
  assert.equal(sent.payment_intent_data.metadata.order, r.id);

  await t.pay.pay(await t.session(r.id), { email: 'ada@example.com', name: 'Ada Sample' });
  await t.rest();
  const o = await t.get(`/api/order?id=${r.id}&key=${r.key}`);
  assert.deepEqual([o.state, o.total, o.shipping, o.city, o.country, o.email, o.items.length], ['paid', 45000, 0, 'Sampleton', 'US', 'a', 2]);
  assert.ok(!JSON.stringify(o).includes('ada@') && !JSON.stringify(o).includes('Sample Street'));
  const row = await t.row(r.id);
  assert.deepEqual([row.email, row.name, row.phone, JSON.parse(row.address).line1, row.who], ['ada@example.com', 'Ada Sample', '+15555550100', '1 Sample Street', null]);
  assert.equal(t.mails.length, 1);
  assert.match(t.mails[0].body.text, /Grand Complication, Ruby at Noon, M {2}\$150\.00/);
  assert.equal((await t.get(`/api/order?id=${r.id}&key=${r.key}x`)).status, 404);
});

test('shipping is charged below the line, tax only when switched on, old address field still read', async () => {
  const t = await open({ stock: { [A]: 5 } });
  const r = await t.buy({ [A]: 1 });
  assert.equal(t.pay.sessions[0].sent.shipping_options[0].shipping_rate_data.fixed_amount.amount, '900');
  await t.pay.pay(await t.session(r.id), { discount: 1000 });
  let row = await t.row(r.id);
  assert.deepEqual([row.subtotal, row.shipping, row.discount, row.tax, row.total], [15000, 900, 1000, 0, 14900]);

  await t.set({ tax: true });
  const q = await t.buy({ [A]: 1 });
  const { sent, id } = t.pay.sessions.at(-1);
  assert.equal(sent.automatic_tax.enabled, true);
  assert.equal(sent.line_items[0].price_data.tax_behavior, 'exclusive');
  t.drop = true;
  await t.pay.pay(id);
  const e = t.heard.at(-1).event, s = e.data.object; // as an older API version would write it
  s.shipping_details = { name: 'Bo Sample', address: { ...s.collected_information.shipping_details.address, city: 'Oldtown' } };
  delete s.collected_information;
  const body = JSON.stringify(e);
  assert.equal((await t.deliver(body, await t.pay.sign(body))).status, 200);
  row = await t.row(q.id);
  assert.deepEqual([row.city, row.name, row.total], ['Oldtown', 'Bo Sample', 15000 + 900 + row.tax]);
  assert.ok(row.tax > 0);
});

test('a bag that makes no sense is refused and nothing is held', async () => {
  const t = await open({ stock: { [A]: 50, 'OT18-0-M': 9, 'OT06-0-M': 9 } });
  await t.db.exec(`UPDATE pieces SET state = 'soon' WHERE code = 'ot18'; UPDATE pieces SET state = 'off' WHERE code = 'ot06'`);
  const bags = [
    undefined, null, [], {}, 'x', [null], [{}], [{ sku: A }], [{ sku: A, qty: 0 }], [{ sku: A, qty: -1 }], [{ sku: A, qty: 1.5 }], [{ sku: A, qty: '1' }], [{ sku: A, qty: 1e9 }],
    [{ sku: A, qty: null }], [{ sku: A, qty: 4 }], [{ sku: A, qty: 2 }, { sku: A, qty: 2 }], [{ sku: 'ZZ99-0-M', qty: 1 }], [{ sku: A.toLowerCase(), qty: 1 }], [{ sku: A + ' ', qty: 1 }],
    [{ sku: ['OT12-0-M'], qty: 1 }], [{ sku: KIDS, qty: 1 }], [{ sku: 'OT12-24N-M', qty: 1 }], [{ sku: '__proto__', qty: 1 }], [{ sku: 'OT18-0-M', qty: 1 }], [{ sku: 'OT06-0-M', qty: 1 }],
    Array.from({ length: 41 }, () => ({ sku: A, qty: 1 })),
    ['ET06', 'ET12', 'ET18', 'ET00', 'WT06'].map(p => ({ sku: `${p}-0-M`, qty: 3 })), // 15 pieces, 12 allowed
  ];
  for (const [i, lines] of bags.entries()) {
    const r = await t.post('/api/checkout', { lines }, from(i + 1));
    assert.deepEqual([r.status, r.error], [400, 'bag'], JSON.stringify(lines)?.slice(0, 80));
  }
  assert.equal(await t.db.prepare('SELECT COUNT(*) AS n FROM orders').first('n'), 0);
  assert.equal(await t.left(A), 50);
  const raw = (body, headers) => t.raw('/api/checkout', { method: 'POST', body, headers: { 'content-type': 'application/json', ...headers } });
  assert.equal((await raw(JSON.stringify({ lines: [], x: 'y'.repeat(33000) }))).status, 413);
  assert.equal((await raw("{" + " ".repeat(40000))).status, 413);
  assert.equal((await raw('{oops')).status, 400);
  assert.equal((await raw('[]')).status, 400);
  assert.equal((await raw('{}', { 'content-type': 'text/plain' })).status, 415);
});

test('twenty people at once, three left: three get it', async () => {
  const t = await open({ stock: { [A]: 3 } });
  const all = await Promise.all(Array.from({ length: 20 }, (_, i) => t.buy({ [A]: 1 }, from(i + 1))));
  assert.equal(all.filter(r => r.status === 200).length, 3);
  for (const r of all.filter(r => r.status !== 200)) assert.deepEqual([r.status, r.error, r.lines], [409, 'stock', [{ sku: A, left: 0 }]]);
  assert.equal(await t.left(A), 0);
  assert.equal(await t.db.prepare('SELECT SUM(took) AS n FROM lines').first('n'), 3);
});

test('one short line holds nothing at all; the answer says what is left', async () => {
  const t = await open({ stock: { [A]: 5, [B]: 1 } });
  const r = await t.buy({ [A]: 2, [B]: 2 });
  assert.deepEqual([r.status, r.lines], [409, [{ sku: B, left: 1 }]]);
  assert.deepEqual([await t.left(A), await t.left(B)], [5, 1]);
  assert.equal(await t.db.prepare('SELECT COUNT(*) AS n FROM lines').first('n'), 0);
  await t.db.exec(`DELETE FROM stock WHERE sku = '${B}'`); // never seeded
  assert.deepEqual((await t.buy({ [A]: 1, [B]: 1 })).lines, [{ sku: B, left: 0 }]);
  assert.equal(await t.left(A), 5);
});

test('made to order never runs out and nothing is given back to it', async () => {
  const t = await open({ stock: { [A]: null } });
  for (let i = 1; i < 6; i++) assert.equal((await t.buy({ [A]: 3 }, from(i))).status, 200);
  const r = await t.buy({ [A]: 1 }, from(9));
  await t.setLeft(A, 2); // switched to counted while held
  await t.post('/api/checkout/cancel', r);
  assert.equal(await t.left(A), 2);
});

test('a piece that still has to be made says when it leaves, on the payment page and on the order', async () => {
  const t = await open({ stock: { [A]: 5, [B]: null }, settings: { mode: 'open', made_days: 12 } }), asked = [];
  t.stripe = (url, init) => { if (String(url).endsWith('/checkout/sessions')) asked.push(new URLSearchParams(init.body).get('shipping_options[0][shipping_rate_data][delivery_estimate][maximum][value]')); return t.pay.fetch(url, init); };
  assert.equal((await t.get('/api/store')).made_days, 12);
  const order = async r => { const o = await t.get(`/api/order?id=${r.id}&key=${r.key}`); return [o.made, o.made_days]; };
  assert.deepEqual(await order(await t.buy({ [A]: 1 })), [false, 12]);
  assert.deepEqual(await order(await t.buy({ [A]: 1, [B]: 1 })), [true, 12]);
  assert.deepEqual(asked, ['9', '19']); // 2 days to pack or 12 to make it, then up to 7 on the way
});

test('when Stripe is down or unwilling, the stock goes back', async () => {
  const t = await open({ stock: { [A]: 2 } });
  for (const stripe of [() => { throw new TypeError('network'); }, () => new Response('oops', { status: 502 }), () => new Response('{"error":{"message":"secret detail"}}', { status: 400 })]) {
    t.stripe = stripe;
    const r = await t.buy({ [A]: 1 });
    assert.deepEqual([r.status, r.error], [503, 'pay']);
    assert.ok(!r.message.includes('secret'));
    assert.equal(await t.left(A), 2);
  }
  t.env.STRIPE_KEY = '';
  assert.deepEqual([(await t.buy({ [A]: 1 })).error, await t.left(A)], ['pay', 2]);
});

test('a lost answer from Stripe is asked for again with the same key, and makes one session', async () => {
  const t = await open({ stock: { [A]: 2 } });
  let n = 0;
  t.stripe = async (u, i) => { const r = await t.pay.fetch(u, i); if (!n++) throw new TypeError('connection lost'); return r; };
  assert.equal((await t.buy({ [A]: 1 })).status, 200);
  assert.deepEqual([n, t.pay.sessions.length], [2, 1]);
});

test('one address holds at most forty pieces; only a hold older than ten minutes makes room for the next', async () => {
  const t = await open({ stock: { [A]: 100 } }), got = [];
  for (let i = 0; i < HOLDS; i++) { got.push(await t.buy({ [A]: 1 })); t.ms += MIN / 6; }
  assert.ok(got.every(r => r.status === 200));
  // Seven minutes in: nobody loses the payment page while typing a card number.
  assert.deepEqual(await t.buy({ [A]: 1 }).then(r => [r.status, r.error]), [429, 'slow']);
  assert.equal(await t.left(A), 100 - HOLDS);
  t.ms += 5 * MIN;
  assert.equal((await t.buy({ [A]: 1 })).status, 200);
  assert.deepEqual(await Promise.all(got.slice(0, 2).map(async r => (await t.row(r.id)).state)), ['lapsed', 'hold']);
  assert.equal(t.pay.sessions[0].status, 'expired');
  // The oldest was paid a moment ago and its webhook is lost: it must become an order, not vanish.
  t.drop = true;
  await t.pay.pay(await t.session(got[1].id));
  assert.equal((await t.buy({ [A]: 1 })).status, 200);
  assert.equal((await t.row(got[1].id)).state, 'paid');
  assert.equal(await t.left(A), 100 - HOLDS - 1);
});

test('sixty checkouts from one address in the same instant: exactly forty get a place', async () => {
  const t = await open({ stock: { [A]: 200 } });
  const all = await Promise.all(Array.from({ length: 60 }, () => t.buy({ [A]: 1 })));
  assert.deepEqual([200, 429].map(s => all.filter(r => r.status === s).length), [40, 20]);
  assert.equal(await t.left(A), 160);
  const other = await t.buy({ [A]: 1 }, from(2));
  assert.equal(other.status, 200);
  const c = context(t.env, {});
  await assert.rejects(reserve(c, { lines: [{ sku: A, qty: 1, price: 1, name: 'x' }], settings: DEFAULTS, site: SITE, name: (await t.row(all.find(r => r.id).id)).who, key: 'k' }), e => e instanceof Refusal && e.status === 429);
});

test('nobody gets to hold more than half of a size, and the last few can still be bought', async () => {
  const t = await open({ stock: { [A]: 8, [B]: 2 } });
  for (const want of [200, 200, 200, 200, 429]) assert.equal((await t.buy({ [A]: 1 })).status, want);
  assert.equal((await t.buy({ [A]: 3 }, from(2))).status, 200); // somebody else still can
  assert.deepEqual([(await t.buy({ [B]: 1 })).status, (await t.buy({ [B]: 1 })).status, await t.left(B)], [200, 200, 0]);
  // A robot that orders as much as it may, again and again.
  const four = ['S', 'M', 'L', 'XL'].map(z => `BU00-0-${z}`), r = await open({ stock: Object.fromEntries(four.map(s => [s, 30])) });
  for (let i = 0; i < 40; i++) { await r.buy(Object.fromEntries(four.map(s => [s, 3]))); r.ms += 2 * MIN; }
  for (const s of four) assert.ok(await r.left(s) >= 15, `${s}: ${await r.left(s)}`);
});

test('order numbers: right alphabet, evenly spread, no repeats', () => {
  const ids = Array.from({ length: 20000 }, orderId), seen = {};
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(ids.every(isOrderId));
  for (const x of ids.join('').replaceAll('M', '')) seen[x] = (seen[x] || 0) + 1;
  assert.equal(Object.keys(seen).length, 29);
  assert.ok(Math.max(...Object.values(seen)) / Math.min(...Object.values(seen)) < 1.2);
});

test('nested parameters are written the way Stripe reads them', () => {
  assert.equal(decodeURIComponent(form({ a: { b: [{ c: 1 }, true] }, d: undefined, e: null, f: '&=' }).toString()), 'a[b][0][c]=1&a[b][1]=true&f=&=');
  const p = sessionParams({ id: 'M2345678', key: 'k', site: SITE, now: 0, subtotal: 1, lines: [], settings: { currency: 'usd', countries: ['US'], ship: { flat: 0, free_over: null, min_days: 1, max_days: 2 } } });
  assert.equal(p.expires_at, 1860);
});
