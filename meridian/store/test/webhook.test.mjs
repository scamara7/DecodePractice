import test from 'node:test';
import assert from 'node:assert/strict';
import { open, from, HOOK, MIN } from './shop.mjs';

const A = 'LS12-23N-M', B = 'LS12-0-M';
const state = async (t, r) => (await t.row(r.id)).state;
async function held(more) {
  const t = await open({ stock: { [A]: 3 }, ...more });
  const r = await t.buy({ [A]: 2 });
  assert.equal(await t.left(A), 1);
  return { t, r, session: await t.session(r.id) };
}
const event = (t, type, object, id = 'evt_' + Math.random()) => ({ id, type, created: 0, data: { object } });
const send = async (t, e) => { const b = JSON.stringify(e); return t.deliver(b, await t.pay.sign(b)); };

test('signatures: only an untouched, recent body signed with our secret gets in', async () => {
  const { t, r, session } = await held();
  t.drop = true;
  await t.pay.pay(session);
  const { body, signature } = t.heard[0], [ts, v1] = signature.split(',');
  const bad = [undefined, '', 'nonsense', ts, v1, `${ts},v1=`, `${ts},v1=${'0'.repeat(64)}`, `${ts},v0=${v1.slice(3)}`, `t=1,${v1}`, `${ts},${ts},${v1}`, signature.toUpperCase(), await t.pay.sign(body, undefined, 'whsec_other')];
  for (const s of bad) assert.equal((await t.raw('/api/stripe', { method: 'POST', body, headers: s === undefined ? {} : { 'stripe-signature': s } })).status, 400, s);
  assert.equal((await t.deliver(body + ' ', signature)).status, 400);
  const at = Math.floor(t.ms / 1000);
  assert.equal((await t.deliver(body, await t.pay.sign(body, at - 301))).status, 400);
  assert.equal((await t.deliver(body, await t.pay.sign(body, at + 301))).status, 400);
  assert.equal(await state(t, r), 'hold');
  // While a secret is being replaced Stripe sends several signatures; one good one is enough.
  const good = await t.pay.sign(body, at - 299);
  assert.equal((await t.deliver(body, good.replace(',v1', `,v1=${'a'.repeat(64)},v1`) + ',v0=x')).status, 200);
  assert.equal(await state(t, r), 'paid');
  t.env.STRIPE_HOOK = '';
  assert.equal((await t.deliver(body, await t.pay.sign(body, at, HOOK))).status, 503);
});

test('the same event again changes nothing and sends no second letter', async () => {
  const { t, r, session } = await held({ env: { RESEND_KEY: 'x', MAIL_FROM: 'a@example.com' } });
  t.drop = true;
  await t.pay.pay(session);
  const { body, signature } = t.heard[0];
  const all = await Promise.all(Array.from({ length: 8 }, () => t.deliver(body, signature)));
  assert.ok(all.every(x => x.status === 200));
  assert.equal((await (await t.deliver(body, signature)).json()).again, true);
  await t.rest();
  assert.deepEqual([await state(t, r), await t.left(A), t.mails.length], ['paid', 1, 1]);
});

test('an event we failed to handle is not marked as done: the next delivery works', async () => {
  const { t, r, session } = await held();
  const batch = t.db.batch;
  t.db.batch = async () => { throw new Error('D1_ERROR: database is busy: SQLITE_BUSY'); };
  await t.pay.pay(session);
  assert.equal(t.hook.status, 500);
  assert.ok(!/D1|SQL|busy/.test(await t.hook.text()));
  assert.equal(await t.db.prepare('SELECT COUNT(*) AS n FROM events').first('n'), 0);
  t.db.batch = batch;
  assert.equal((await t.deliver(t.heard[0].body, t.heard[0].signature)).status, 200);
  assert.equal(await state(t, r), 'paid');
});

test('stock comes back exactly once, whatever the order of cancel, expired, sweep and page view', async () => {
  const acts = {
    cancel: (t, r) => t.post('/api/checkout/cancel', { id: r.id, key: r.key }),
    expired: async (t, r) => send(t, event(t, 'checkout.session.expired', { ...t.pay.sessions[0], status: 'expired' })),
    sweep: t => t.sweep(),
    look: (t, r) => t.get(`/api/order?id=${r.id}&key=${r.key}`),
  };
  const mix = (a, all = []) => a.length ? a.flatMap((x, i) => mix(a.toSpliced(i, 1), [...all, x])) : [all];
  for (const order of mix(Object.keys(acts))) {
    const { t, r } = await held();
    t.ms += 40 * MIN;
    for (const a of order) await acts[a](t, r);
    assert.deepEqual([await state(t, r), await t.left(A)], ['lapsed', 3], order.join());
  }
  for (let i = 0; i < 10; i++) { // and all at the same time
    const { t, r } = await held();
    t.ms += 40 * MIN;
    await Promise.all([...Object.values(acts), ...Object.values(acts)].map(f => f(t, r)));
    assert.deepEqual([await state(t, r), await t.left(A)], ['lapsed', 3]);
  }
});

test('coming back from the payment page never undoes a payment', async () => {
  const { t, r, session } = await held();
  t.drop = true; // the webhook is late
  await t.pay.pay(session);
  const back = await t.post('/api/checkout/cancel', { id: r.id, key: r.key });
  assert.equal(back.state, 'paid');
  assert.equal(await t.left(A), 1);
  assert.equal((await t.post('/api/checkout/cancel', { id: r.id, key: 'wrong' })).status, 404);

  // Paid in the very moment between our question and our "expire".
  const q = await t.buy({ [A]: 1 });
  const s = await t.session(q.id);
  t.stripe = async (u, i) => { if (u.includes('/expire')) await t.pay.pay(s); return t.pay.fetch(u, i); };
  assert.equal((await t.post('/api/checkout/cancel', { id: q.id, key: q.key })).state, 'paid');
  assert.equal(await t.left(A), 0);
});

test('an "expired" that arrives after the payment takes nothing back', async () => {
  const { t, r, session } = await held();
  await t.pay.pay(session);
  await send(t, event(t, 'checkout.session.expired', { ...t.pay.sessions[0], status: 'expired' }));
  assert.deepEqual([await state(t, r), await t.left(A)], ['paid', 1]);
});

test('nothing lapses while Stripe is out of reach, however old it is', async () => {
  const { t, r, session } = await held();
  t.stripe = () => { throw new TypeError('network'); };
  t.ms += 60 * MIN;
  await t.sweep();
  assert.equal((await t.post('/api/checkout/cancel', { id: r.id, key: r.key })).state, 'hold');
  assert.equal(await t.left(A), 1);
  t.stripe = null;
  t.ms += 6 * MIN;
  await t.sweep();
  assert.deepEqual([await state(t, r), await t.left(A)], ['lapsed', 3]);
  assert.equal(t.pay.sessions.find(s => s.id === session).status, 'expired');
});

test('the sweep settles a payment whose webhook got lost, and lets go of an order that never reached Stripe', async () => {
  const { t, r, session } = await held();
  t.drop = true;
  await t.pay.pay(session);
  const q = await t.buy({ [A]: 1 }, from(2));
  await t.db.exec(`UPDATE orders SET session = NULL WHERE id = '${q.id}'`);
  t.ms += 33 * MIN;
  await t.sweep();
  assert.deepEqual([await state(t, r), await state(t, q), await t.left(A)], ['paid', 'lapsed', 1]);
});

test('money that arrives after the hold lapsed is never lost', async () => {
  const run = async left => {
    const { t, r, session } = await held();
    t.drop = true;
    await t.pay.pay(session);
    await send(t, event(t, 'checkout.session.expired', { ...t.pay.sessions[0], status: 'expired' })); // wrong, but suppose
    assert.deepEqual([await state(t, r), await t.left(A)], ['lapsed', 3]);
    await t.setLeft(A, left);
    assert.equal((await t.deliver(t.heard[0].body, t.heard[0].signature)).status, 200);
    const row = await t.row(r.id);
    assert.deepEqual([row.state, row.total], ['paid', 28000]);
    await t.signIn();
    return { t, r, row, left: await t.left(A), view: await t.desk('order?id=' + r.id) };
  };
  let x = await run(3);
  assert.deepEqual([x.left, x.row.flag, x.view.lines[0].short], [1, '', false]);
  x = await run(1);
  assert.deepEqual([x.left, x.view.lines[0].short], [1, true]);
  assert.match(x.row.flag, /sold/);
  assert.equal((await x.t.desk('home')).flags, 1);
  await x.t.desk('order', { id: x.r.id, do: 'refund', amount: 30000, restock: true });
  assert.equal(await x.t.left(A), 1); // it never took any, so none come back
  x = await run(null);
  assert.deepEqual([x.left, x.row.flag, x.view.lines[0].made], [null, '', true]);
});

test('slow banks: finished but unpaid keeps the stock until the bank has spoken', async () => {
  for (const ok of [true, false]) for (const lost of [false, true]) {
    const { t, r, session } = await held();
    await t.pay.pay(session, { later: true });
    let row = await t.row(r.id);
    assert.deepEqual([row.state, row.pending, row.who], ['hold', 1, null]);
    t.ms += 90 * MIN;
    await t.sweep();
    assert.equal((await t.post('/api/checkout/cancel', { id: r.id, key: r.key })).state, 'hold');
    assert.equal(await t.left(A), 1);
    t.drop = lost;
    await t.pay.clear(session, ok);
    if (lost) { t.ms += 90 * MIN; await t.sweep(); }
    assert.deepEqual([await state(t, r), await t.left(A)], ok ? ['paid', 1] : ['lapsed', 3]);
    if (!ok) { // "completed, unpaid" delivered last must not bring it back
      await t.deliver(t.heard[0].body, await t.pay.sign(t.heard[0].body));
      assert.equal(await state(t, r), 'lapsed');
    }
  }
});

test('a 100% code: paid without a payment', async () => {
  const t = await open({ stock: { [A]: 3 }, settings: { mode: 'open', ship: { flat: 0, free_over: null, min_days: 1, max_days: 2 } } });
  const r = await t.buy({ [A]: 1 });
  await t.pay.pay(await t.session(r.id), { discount: 14000 });
  const row = await t.row(r.id);
  assert.deepEqual([row.state, row.total, row.discount, row.intent], ['paid', 0, 14000, null]);
  await t.signIn();
  assert.equal((await t.desk('order', { id: r.id, do: 'refund', amount: 0, restock: true })).state, 'refunded');
  assert.equal(await t.left(A), 3);
});

test('refunds made in Stripe itself, also when they overtake the payment', async () => {
  const { t, r, session } = await held();
  t.drop = true;
  await t.pay.pay(session);
  const intent = t.pay.sessions[0].payment_intent;
  await t.pay.refund(intent, 1000);
  await t.pay.refund(intent, 2000);
  const [paid, one, two] = t.heard;
  assert.equal((await t.deliver(two.body, two.signature)).status, 200); // newest first
  await t.deliver(one.body, one.signature);
  await t.deliver(paid.body, paid.signature);
  let row = await t.row(r.id);
  assert.deepEqual([row.state, row.refunded], ['paid', 3000]);
  t.drop = false;
  await t.pay.refund(intent);
  row = await t.row(r.id);
  assert.deepEqual([row.state, row.refunded], ['refunded', row.total]);
  assert.equal(await t.left(A), 1);
});

test('events that are not ours, or that we do not know, are accepted and ignored', async () => {
  const { t, r } = await held();
  for (const e of [event(t, 'customer.created', { id: 'cus_1' }), event(t, 'checkout.session.completed', { id: 'cs_x', status: 'complete', payment_status: 'paid', metadata: {} }), event(t, 'charge.refunded', { id: 'ch_x', payment_intent: 'pi_x', amount_refunded: 5 }), { id: 'evt_1', type: 'x' }])
    assert.equal((await send(t, e)).status, 200);
  assert.equal(await state(t, r), 'hold');
  await send(t, event(t, 'checkout.session.completed', { id: 'cs_y', status: 'complete', payment_status: 'paid', metadata: { order: 'M2222222' } }));
  assert.equal(await t.db.prepare(`SELECT what FROM log WHERE ref = 'M2222222'`).first('what'), 'unknown order paid');
  assert.equal((await send(t, { nothing: 1 })).status, 400);
});

test('disputes and failed refunds raise a flag', async () => {
  const { t, r, session } = await held();
  await t.pay.pay(session);
  const { intent } = await t.row(r.id);
  await send(t, event(t, 'charge.dispute.created', { payment_intent: intent }));
  assert.match((await t.row(r.id)).flag, /dispute/);
});

test('the sweep clears old counters, sessions and events', async () => {
  const { t } = await held();
  await t.signIn();
  await t.db.exec(`INSERT INTO events VALUES ('old', 1)`);
  t.ms += 15 * 86400000;
  await t.sweep();
  for (const table of ['hits', 'sessions', `events WHERE id = 'old'`]) assert.equal(await t.db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first('n'), 0, table);
});

test('a page that keeps asking does not hammer Stripe', async () => {
  const { t, r } = await held();
  t.calls.length = 0;
  for (let i = 0; i < 80; i++) assert.equal((await t.get(`/api/order?id=${r.id}&key=${r.key}`)).state, 'hold');
  assert.equal(t.calls.length, 60);
});

test('a payment for something else on the same Stripe account cannot pay for an order', async () => {
  const { t, r } = await held();
  // What a Payment Link sends when its buyer writes our order number into the link.
  await send(t, event(t, 'checkout.session.completed', { id: 'cs_link', object: 'checkout.session', status: 'complete', payment_status: 'paid', client_reference_id: r.id, metadata: {}, amount_total: 100, currency: 'usd' }));
  assert.equal(await state(t, r), 'hold');
});

test('coming back while the bank is still working: the page learns that it is on its way', async () => {
  const { t, r, session } = await held();
  await t.pay.pay(session, { later: true });
  const back = await t.post('/api/checkout/cancel', { id: r.id, key: r.key });
  assert.deepEqual([back.state, back.pending], ['hold', true]);
});

test('withdrawing: only orders from Europe, only with the key, once, and the desk sees it', async () => {
  const { t, r, session } = await held({ settings: { mode: 'open', countries: ['US', 'FR'] }, env: { RESEND_KEY: 'x', MAIL_FROM: 'a@example.com' } });
  const off = key => t.post('/api/order/withdraw', { id: r.id, key }), look = () => t.get(`/api/order?id=${r.id}&key=${r.key}`);
  assert.equal((await off(r.key)).status, 409); // not paid yet
  await t.pay.pay(session, { email: 'pia@example.com', name: 'Pia', address: { line1: '1 Rue X', city: 'Paris', postal_code: '75001', country: 'FR' } });
  assert.deepEqual(await look().then(o => [o.state, o.can_withdraw, o.withdrawn]), ['paid', true, null]);
  assert.equal((await off('nope')).status, 404);
  const [one, two] = [await off(r.key), await off(r.key)];
  assert.deepEqual([one.status, one.withdrawn, two.withdrawn, (await look()).withdrawn], [200, t.ms, t.ms, t.ms]);
  await t.rest();
  assert.deepEqual(t.mails.map(m => m.body.subject), [`Order ${r.id} is confirmed`, `You withdrew from order ${r.id}`]);
  assert.match((await t.row(r.id)).flag, /withdrew/);
  const us = await held();
  await us.t.pay.pay(us.session);
  assert.deepEqual([(await us.t.get(`/api/order?id=${us.r.id}&key=${us.r.key}`)).can_withdraw, (await us.t.post('/api/order/withdraw', { id: us.r.id, key: us.r.key })).status], [false, 409]);
});
