import test from 'node:test';
import assert from 'node:assert/strict';
import { open } from './shop.mjs';
import { freshDb } from './d1.mjs';
import { catalog } from '../server/catalog.js';
import { demo } from '../web/preview/demo.js';

/** The preview's sample shop behind the real server. */
async function sample() {
  const now = Date.parse('2027-03-20T15:00:00Z'), db = await freshDb(), bank = await demo(db, catalog, now), t = await open({ db });
  t.pay.load(bank);
  await t.signIn();
  t.find = async (state, sku = '') => (await db.prepare(`SELECT o.id FROM orders o JOIN lines l ON l.order_id = o.id WHERE state = ? AND sku LIKE ? ORDER BY created`).bind(state, sku + '%').first()).id;
  return t;
}

test('the sample shop is the same every time, and its times and sums make sense', async () => {
  const dump = async t => JSON.stringify([t.pay.save(), ...await Promise.all(['orders', 'lines', 'stock', 'list', 'messages', 'log', 'pieces', 'settings'].map(x => t.db.prepare(`SELECT * FROM ${x}`).all().then(r => r.results)))]);
  const t = await sample();
  assert.equal(await dump(t), await dump(await sample()));
  assert.equal(await t.db.prepare(`SELECT COUNT(*) AS n FROM orders WHERE COALESCE(delivered, shipped, paid, created) > ? OR shipped < paid OR delivered < shipped OR total <> subtotal + shipping`).bind(t.ms).first('n'), 0);
  const h = await t.desk('home');
  assert.deepEqual([h.to_ship, h.holds, h.messages, h.list, h.pay], [7, 2, 2, 14, 'test']);
});

test('the desk works on sample orders as on real ones', async () => {
  const t = await sample(), id = await t.find('paid', 'LS12-66S');
  const left = await t.left('LS12-66S-M');
  assert.equal((await t.desk('order', { id, do: 'ship', carrier: 'UPS', tracking: 'SAMPLE1' })).state, 'shipped');
  assert.equal((await t.desk('order', { id, do: 'unship' })).state, 'paid');
  let o = await t.desk('order', { id, do: 'refund', amount: 1000 });
  assert.deepEqual([o.state, o.refunded, await t.left('LS12-66S-M')], ['paid', 1000, left]);
  o = await t.desk('order', { id, do: 'refund', amount: o.total - 1000, restock: true });
  assert.deepEqual([o.state, await t.left('LS12-66S-M')], ['refunded', left + 1]);
  assert.equal(t.hook.status, 200);
  assert.equal((await t.desk('order', { id: await t.find('hold'), do: 'check' })).state, 'hold');
  t.ms += 60 * 60000; // both people on the payment page gave up
  const before = await t.left('BU00-66S-M');
  await t.sweep();
  assert.deepEqual([(await t.desk('home')).holds, await t.left('BU00-66S-M')], [0, before + 1]);
});
