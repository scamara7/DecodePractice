import test from 'node:test';
import assert from 'node:assert/strict';
import { open, from, SITE, MIN, PASSWORD } from './shop.mjs';
import { csv } from '../server/desk.js';

const A = 'OT12-23N-M', B = 'OT12-0-M';
async function sold(more) {
  const t = await open({ stock: { [A]: 5, [B]: null }, env: { RESEND_KEY: 'x', MAIL_FROM: 'store@example.com' }, ...more });
  const r = await t.buy({ [A]: 2, [B]: 1 });
  await t.pay.pay(await t.session(r.id));
  await t.signIn();
  t.id = r.id;
  t.do = x => t.desk('order', { id: r.id, ...x });
  return t;
}

test('nobody gets in without a session, from another site, or with the wrong kind of request', async () => {
  const t = await open();
  const gets = ['home', 'orders', 'order?id=M2222222', 'stock', 'settings', 'list', 'messages', 'orders.csv', 'list.csv'], posts = ['order', 'stock', 'piece', 'settings', 'message', 'out'];
  for (const p of gets) assert.deepEqual([(await t.desk(p)).status, (await t.desk(p)).error], [401, 'in'], p);
  for (const p of posts) assert.equal((await t.desk(p, {})).status, 401, p);
  t.cookie = '__Host-desk=' + 'a'.repeat(43);
  assert.equal((await t.desk('home')).status, 401);

  const r = await t.signIn();
  assert.equal(r.status, 200);
  assert.match(r.headers.get('set-cookie'), /^__Host-desk=[\w-]{43}; Path=\/; HttpOnly; Secure; SameSite=Strict; Max-Age=1209600$/);
  const secret = t.cookie.split('=')[1];
  assert.ok(!JSON.stringify((await t.db.prepare('SELECT * FROM sessions').all()).results).includes(secret));
  for (const p of gets) if (!/order\?|csv/.test(p)) assert.equal((await t.desk(p)).status, 200, p);

  const say = headers => t.raw('/api/desk/piece', { method: 'POST', body: JSON.stringify({ code: 'ot12', price: 100 }), headers: { cookie: t.cookie, 'content-type': 'application/json', ...headers } }).then(r => r.status);
  assert.equal(await say({ origin: 'https://evil.example' }), 403);
  assert.equal(await say({ origin: 'null' }), 403);
  assert.equal(await say({}), 403);
  assert.equal(await say({ 'sec-fetch-site': 'cross-site' }), 403);
  assert.equal(await say({ origin: SITE, 'content-type': 'text/plain' }), 415);
  assert.equal(await say({ 'sec-fetch-site': 'same-origin' }), 200);
  assert.equal(await say({ origin: SITE }), 200);

  t.ms += 14 * 86400000 + 1;
  assert.equal((await t.desk('home')).status, 401);
  await t.signIn();
  await t.desk('out', {});
  assert.equal((await t.desk('home')).status, 401);
  await t.signIn();
  t.env.DESK_PASSWORD = 'another long password';
  assert.equal((await t.desk('home')).status, 401); // a new password signs everybody out
  for (const p of ['', 'short', undefined, '123456789']) {
    t.env.DESK_PASSWORD = p;
    const x = await t.signIn(p);
    assert.deepEqual([x.status, x.error], [503, 'setup']);
    assert.match(x.message, /DESK_PASSWORD/);
  }
});

test('ten wrong passwords lock that address out for fifteen minutes, and only that one', async () => {
  const t = await open();
  for (const p of [undefined, 1, '', PASSWORD + ' ', ['x'], 'x'.repeat(1000)]) assert.equal((await t.signIn(p)).status, p === undefined ? 200 : 401);
  await t.signIn(); // a right one clears the count
  const all = await Promise.all(Array.from({ length: 30 }, (_, i) => t.signIn('guess ' + i)));
  assert.equal(all.filter(r => r.status === 401).length, 9);
  assert.equal(all.filter(r => r.error === 'locked').length, 21);
  assert.equal((await t.signIn()).status, 429); // even the right one has to wait
  assert.equal((await t.signIn(PASSWORD, from(7))).status, 200);
  t.ms += 14 * MIN;
  assert.equal((await t.signIn()).status, 429);
  t.ms += MIN;
  assert.equal((await t.signIn()).status, 200);
});

test('an order from paid to delivered, with letters', async () => {
  const t = await sold();
  let o = await t.desk('order?id=' + t.id);
  assert.deepEqual(o.lines.map(l => l.took), [2, 0]); // the desk only offers to put back what came off the shelf
  assert.deepEqual([o.state, o.lines.length, o.lines[1].made, o.address.city, o.key, o.who], ['paid', 2, true, 'Sampleton', undefined, undefined]);
  assert.equal((await t.do({ do: 'deliver' })).error, 'state');
  o = await t.do({ do: 'ship', carrier: 'usps', tracking: '9400 1000 0000' });
  assert.deepEqual([o.state, o.carrier, o.tracking, o.shipped], ['shipped', 'USPS', '9400 1000 0000', t.ms]);
  assert.equal(o.track, 'https://tools.usps.com/go/TrackConfirmAction?tLabels=9400%201000%200000');
  await t.do({ do: 'ship', carrier: 'USPS', tracking: '9400 1000 0000' }); // saved again: no second letter
  await t.do({ do: 'ship', carrier: 'DHL', tracking: '77' });
  assert.equal((await t.do({ do: 'ship', carrier: 'DHL', tracking: '<script>' })).status, 400);
  assert.equal((await t.do({ do: 'unship' })).state, 'paid');
  await t.do({ do: 'ship', carrier: 'Ada on a bicycle' });
  assert.equal((await t.do({ do: 'deliver' })).state, 'delivered');
  o = await t.do({ do: 'note', note: 'Gift.\nWrap it.' });
  assert.equal(o.note, 'Gift.\nWrap it.');
  assert.ok(o.log.some(l => l.what === 'shipped') && o.log.some(l => l.what === 'paid'));
  assert.equal((await t.do({ do: 'dance' })).status, 400);
  assert.equal((await t.desk('order', { id: 'M2222222', do: 'ship' })).status, 404);
  await t.rest();
  assert.deepEqual(t.mails.map(m => m.body.subject.replace(t.id, '#')), ['Order # is confirmed', ...Array(3).fill('Order # is on its way')]);
  assert.match(t.mails[2].body.html, /https:\/\/www\.dhl\.com\//);
  const held = await t.buy({ [A]: 1 }, from(3));
  assert.match((await t.desk('order', { id: held.id, do: 'ship' })).message, /waiting for payment/);
});

test('refunds: in parts, never too much, the same click once, stock back once', async () => {
  const t = await sold();
  const total = (await t.row(t.id)).total;
  for (const amount of [0, -5, 1.5, '100', null, undefined, total + 1]) assert.equal((await t.do({ do: 'refund', amount })).status, 400, String(amount));
  const twice = await Promise.all([1, 2, 3].map(() => t.do({ do: 'refund', amount: 1000 })));
  assert.ok(twice.some(r => r.status === 200));
  let row = await t.row(t.id);
  assert.deepEqual([row.state, row.refunded], ['paid', 1000]);
  await t.do({ do: 'refund', amount: 1000 }); // the same amount again, on purpose
  assert.equal((await t.row(t.id)).refunded, 2000);
  assert.equal(await t.left(A), 3);
  await Promise.all([1, 2].map(() => t.do({ do: 'refund', amount: total - 2000, restock: true })));
  row = await t.row(t.id);
  assert.deepEqual([row.state, row.refunded, await t.left(A), await t.left(B)], ['refunded', total, 5, null]);
  assert.equal((await t.do({ do: 'refund', amount: 1 })).error, 'state');
  await t.rest();
  assert.equal(t.mails.filter(m => /^Refund/.test(m.body.subject)).length, 3);
  assert.equal(t.pay.save().refunds && Object.keys(t.pay.save().refunds).length, 3);
});

test('putting pieces back twice puts them back once', async () => {
  const t = await sold();
  for (const amount of [100, 200, 300]) await t.do({ do: 'refund', amount, restock: true });
  assert.deepEqual([await t.left(A), (await t.row(t.id)).refunded], [5, 600]);
});

test('a refund Stripe refuses can be tried again; one with no answer is not repeated blindly', async () => {
  const t = await sold();
  t.stripe = () => new Response('{"error":{"message":"Insufficient funds in your Stripe balance.","code":"balance_insufficient"}}', { status: 400 });
  let r = await t.do({ do: 'refund', amount: 500 });
  assert.match(r.message, /Insufficient funds/);
  const keys = [];
  let cut = 2; // Stripe acts, but the first two answers get lost
  t.stripe = async (u, i) => { if (u.endsWith('/refunds')) keys.push(i.headers['idempotency-key']); const x = await t.pay.fetch(u, i); if (cut-- > 0) throw new TypeError('lost'); return x; };
  t.drop = true;
  r = await t.do({ do: 'refund', amount: 500 });
  assert.match(r.message, /did not answer/);
  assert.equal((await t.do({ do: 'refund', amount: 500 })).status, 200);
  assert.equal(new Set(keys).size, 1);
  assert.match(keys[0], /-1$/);
  assert.equal(Object.keys(t.pay.save().refunds).length, 1);
  assert.equal((await t.row(t.id)).refunded, 500);
});

test('home: sums in the owner’s own day, what is low, what needs doing', async () => {
  const t = await sold();
  await t.db.exec(`UPDATE stock SET left = 2 WHERE sku = 'BU00-0-S'; UPDATE stock SET left = 1 WHERE sku = 'BU06-0-S'; UPDATE pieces SET state = 'off' WHERE code = 'bu06'`);
  const total = (await t.row(t.id)).total;
  let h = await t.desk('home', null, { tz: 'America/New_York' });
  assert.deepEqual([h.today, h.week, h.to_ship, h.holds, h.pay, h.hook, h.mail, h.mode], [{ orders: 1, total }, { orders: 1, total }, 1, 0, 'test', true, true, 'open']);
  assert.equal(h.low.length, 12);
  assert.deepEqual(h.low[0], { sku: 'BU00-0-S', left: 2 });
  assert.ok(h.low.slice(1).every(x => x.left === 3 || x.left === 0));
  assert.equal(h.counted, true);
  t.ms = Date.parse('2027-03-21T03:59:00Z'); // still the 20th in New York, already the 21st in Paris
  assert.equal((await t.desk('home', null, { tz: 'America/New_York' })).today.orders, 1);
  assert.equal((await t.desk('home', null, { tz: 'Europe/Paris' })).today.orders, 0);
  for (const code of ['', 'ot12', 'hd12']) await t.post('/api/list', { email: 'ada@example.com', code });
  assert.equal((await t.desk('home')).list, 1); // one person, three pieces
  await t.db.exec('UPDATE stock SET left = 0');
  assert.equal((await t.desk('home')).counted, false); // a new store: nothing typed in yet
  await t.db.exec(`UPDATE stock SET left = NULL WHERE sku = 'BU00-0-S'`);
  assert.equal((await t.desk('home')).counted, true); // made to order counts
  t.env.STRIPE_KEY = 'rk_live_x';
  assert.equal((await t.desk('home')).pay, 'live');
});

test('orders: pages, search and hidden states', async () => {
  const t = await open({ stock: { [A]: null } });
  await t.signIn();
  for (let i = 0; i < 120; i++) await t.db.prepare(`INSERT INTO orders (id, key, state, created, until, site, currency, count, subtotal, total, email, name, city, paid) VALUES (?, 'k', ?, ?, 0, '', 'usd', 1, 1, 1, ?, ?, 'Sampleton', 1)`)
    .bind(`M${String(2222222 + i)}`, i < 5 ? 'lapsed' : 'paid', Math.floor(i / 3), `p${i}@example.com`, i === 50 ? '100%_Ada' : 'Bo').run();
  const ids = [];
  for (let next = '', n = 0; next !== null && n < 9; n++) { const p = await t.desk('orders?before=' + next); ids.push(...p.orders.map(o => o.id)); next = p.next; }
  assert.deepEqual([ids.length, new Set(ids).size], [115, 115]);
  assert.equal((await t.desk('orders?state=lapsed')).orders.length, 5);
  assert.equal((await t.desk('orders?q=p77@')).orders.length, 1);
  assert.equal((await t.desk('orders?q=' + encodeURIComponent('100%_a'))).orders.length, 1);
  assert.equal((await t.desk('orders?q=' + encodeURIComponent('%'))).orders.length, 1);
  assert.equal((await t.desk('orders?q=m2222222')).orders[0].state, 'lapsed'); // asked for by number
  assert.equal((await t.desk('orders?state=nonsense')).status, 400);
  assert.equal((await t.desk('orders?before=x%27--')).status, 200);
});

test('stock, pieces and settings are checked before they are stored, and logged', async () => {
  const t = await open();
  await t.signIn();
  let s = await t.desk('stock');
  assert.equal(s.pieces.length, 52);
  assert.equal(Object.keys(s.pieces.find(p => p.code === 'ot12').left).length, 30);
  assert.equal((await t.desk('stock', { set: [{ sku: A, left: 7 }, { sku: B, left: null }] })).status, 200);
  assert.deepEqual([await t.left(A), await t.left(B)], [7, null]);
  for (const set of [[], 'x', [{ sku: A }], [{ sku: A, left: -1 }], [{ sku: A, left: 1.5 }], [{ sku: A, left: '3' }], [{ sku: 'X', left: 1 }], [{ sku: A, left: 9 }, { sku: B, left: 1e9 }]]) assert.equal((await t.desk('stock', { set })).status, 400);
  assert.equal(await t.left(A), 7);
  assert.deepEqual((await t.desk('piece', { code: 'ot12', price: 12000, state: 'soon' })).piece, { code: 'ot12', price: 12000, state: 'soon' });
  for (const p of [{ code: 'xx' }, { code: 'ot12' }, { code: 'ot12', price: 0 }, { code: 'ot12', price: '5' }, { code: 'ot12', state: 'gone' }]) assert.equal((await t.desk('piece', p)).status, 400);
  assert.deepEqual((await t.get('/api/store')).pieces.ot12, { price: 12000, state: 'soon', stock: ['000000', '002000', '00m000', '000000', '000000'] });

  const bad = { mode: 'x', drop_date: '2027-02-30', currency: 'jpy', countries: ['US', 'KP'], ship: { flat: -1 }, made_days: 0, made_of: { zz: 'x' }, per_sku: 0, per_order: 1e6, tax: 1, company: 5, email: 'x', address: 'y'.repeat(301), nope: 1, __proto__x: 1 };
  for (const [k, v] of Object.entries(bad)) { const r = await t.desk('settings', { [k]: v }); assert.equal(r.status, 400, k); assert.ok(r.fields[k]); }
  assert.equal((await t.desk('settings', { mode: 'drop' })).status, 400); // no date yet
  // Nobody can buy from a shop that does not say who it is.
  s = await t.desk('settings', { mode: 'open' });
  assert.deepEqual([s.status, /street address/.test(s.message), !!s.fields.mode], [400, true, true]);
  s = await t.desk('settings', { mode: 'drop', drop_date: '2027-03-21', countries: ['US', 'CA'], ship: { flat: 500, free_over: null, min_days: 2, max_days: 4 }, made_days: 20, company: ' Meridian LLC ', address: '1 Noon St', email: 'help@example.com' });
  assert.deepEqual([s.status, s.mode, s.company, s.made_days], [200, 'drop', 'Meridian LLC', 20]);
  assert.equal((await t.desk('settings', { drop_date: null })).status, 400);
  assert.deepEqual((await t.desk('settings', { address: '' })).fields, { address: 'The shop needs this for as long as it is open.' });
  assert.equal((await t.desk('home')).made_of, 13);
  assert.deepEqual((await t.desk('settings', { made_of: { ot: ' 100% cotton. Made in Portugal. ', cs: '' } })).made_of, { ot: '100% cotton. Made in Portugal.' });
  assert.deepEqual([(await t.get('/api/store')).made_of.ot, (await t.desk('home')).made_of, (await t.desk('home')).who], ['100% cotton. Made in Portugal.', 12, true]);
  assert.deepEqual((await t.desk('settings')).ship, { flat: 500, free_over: null, min_days: 2, max_days: 4 });
  assert.equal((await t.db.prepare(`SELECT COUNT(DISTINCT what) AS n FROM log WHERE what IN ('stock', 'piece', 'settings')`).first('n')), 3);
});

test('a stock number saved over a sale that came in between is refused, whole', async () => {
  const t = await open({ stock: { [A]: 5, [B]: null } });
  await t.signIn();
  const save = async (...set) => { const r = await t.desk('stock', { set }); return [r.status, r.error, r.lines]; }, logged = () => t.db.prepare(`SELECT COUNT(*) AS n FROM log WHERE what = 'stock'`).first('n');
  await t.buy({ [A]: 2 }, from(2));
  assert.deepEqual(await save({ sku: B, left: 4, was: null }, { sku: A, left: 9, was: 5 }), [409, 'moved', [{ sku: A, left: 3 }]]);
  assert.deepEqual([await t.left(A), await t.left(B), await logged()], [3, null, 0]);
  assert.deepEqual(await save({ sku: B, left: 4, was: null }, { sku: A, left: 9, was: 3 }), [200, undefined, undefined]);
  assert.deepEqual([await t.left(A), await t.left(B), await logged()], [9, 4, 1]);
  assert.deepEqual(await save({ sku: B, left: 1, was: null }), [409, 'moved', [{ sku: B, left: 4 }]]); // no longer made to order
  assert.deepEqual((await save({ sku: A, left: null, was: 9 }, { sku: B, left: 0 }))[0], 200); // without `was`: just set it
  assert.deepEqual([await t.left(A), await t.left(B)], [null, 0]);
  await t.db.exec(`DELETE FROM stock WHERE sku = '${A}'`); // a row that is not there yet reads as 0
  assert.equal((await save({ sku: A, left: 2, was: 0 }))[0], 200);
  for (const was of [-1, 1.5, '3', {}]) assert.equal((await save({ sku: A, left: 1, was }))[0], 400);
});

test('spreadsheets cannot be tricked into running anything', async () => {
  assert.equal(csv([['=1+1', '+1', '-1', '@x', '\t=1', ' =1', -5, 'a"b', null]]), `\ufeff"'=1+1","'+1","'-1","'@x","'\t=1","' =1","-5","a""b",""\r\n`);
  const t = await sold();
  await t.db.exec(`UPDATE orders SET name = '=HYPERLINK("http://evil")'`);
  await t.post('/api/list', { email: '=cmd@example.com' });
  const read = async p => { const r = await t.raw('/api/desk/' + p, { headers: { cookie: t.cookie } }); return [r.headers.get('content-type'), await r.text()]; };
  const [type, text] = await read('orders.csv');
  assert.match(type, /^text\/csv/);
  assert.ok(text.includes(`"'=HYPERLINK(""http://evil"")"`) && text.includes('2 x OT12-23N-M; 1 x OT12-0-M'));
  assert.match((await read('list.csv'))[1], /"'=cmd@example.com"/);
});

test('the preview’s cookie jar works where headers cannot', async () => {
  let jar = '';
  const t = await open({ env: { JAR: { get: () => jar, set: c => { jar = c.split(';')[0]; } } } });
  const plain = (path, data) => t.raw('/api/desk/' + path, data ? { method: 'POST', body: JSON.stringify(data), headers: { 'content-type': 'application/json' } } : {});
  assert.equal((await plain('home')).status, 401);
  assert.equal((await plain('in', { password: PASSWORD })).status, 200);
  assert.equal((await plain('home')).status, 200);
});

test('the list: taking somebody off removes every line of theirs and does not note whom', async () => {
  const t = await open();
  await t.signIn();
  for (const code of [undefined, 'ot12']) await t.post('/api/list', { email: 'Ada@example.com', code });
  await t.post('/api/list', { email: 'bea@example.com' }, from(2));
  assert.equal((await t.desk('list', { email: 'ada@example.com' })).status, 200);
  assert.deepEqual((await t.desk('list')).list.map(x => x.email), ['bea@example.com']);
  assert.equal((await t.desk('list', { email: 'ada@example.com' })).status, 404);
  assert.ok(!JSON.stringify((await t.db.prepare('SELECT * FROM log').all()).results).includes('ada@'));
});

test('messages come a hundred at a time, those to answer first', async () => {
  const t = await open();
  await t.signIn();
  for (let i = 0; i < 230; i++) await t.db.prepare('INSERT INTO messages (at, email, text, done) VALUES (?, ?, ?, ?)').bind(i, `p${i}@example.com`, 'x', i < 5 ? 0 : 1).run();
  const pages = []; let from = 0;
  do { const d = await t.desk('messages?from=' + from); pages.push(d.messages.length); if (!from) assert.deepEqual(d.messages.slice(0, 6).map(m => m.id), [5, 4, 3, 2, 1, 230]); from = d.next; } while (from);
  assert.deepEqual(pages, [100, 100, 30]);
});

test('today says so when Stripe’s own messages stop arriving', async () => {
  const t = await open({ stock: { [A]: 9 } }), deaf = async () => (await t.desk('home')).deaf;
  await t.signIn();
  assert.equal(await deaf(), false);
  t.drop = true; // the wrong signing secret: every message is lost
  const r = await t.buy({ [A]: 1 });
  await t.pay.pay(await t.session(r.id));
  await t.get(`/api/order?id=${r.id}&key=${r.key}`); // the customer's own page settles it
  assert.equal(await deaf(), false); // it may still come
  t.ms += 11 * MIN;
  assert.equal(await deaf(), true);
  t.drop = false;
  const s = await t.buy({ [A]: 1 });
  await t.pay.pay(await t.session(s.id));
  t.ms += 11 * MIN;
  assert.equal(await deaf(), false);
});

test('finding an order by a long email address', async () => {
  const t = await open({ stock: { [A]: 9 } }), email = 'a-very-long-name-with-many-words-in-it-indeed@mail.some-company.example.com';
  await t.signIn();
  const r = await t.buy({ [A]: 1 });
  await t.pay.pay(await t.session(r.id), { email, name: 'Émile Zola', address: { line1: '1 X', city: 'Paris', postal_code: '1', country: 'US' } });
  for (const q of [email, email.toUpperCase(), 'Émile', 'zola', r.id.toLowerCase(), '#' + r.id, 'PARIS']) assert.deepEqual((await t.desk('orders?q=' + encodeURIComponent(q))).orders.map(o => o.id), [r.id], q);
  assert.equal((await t.desk('orders?q=nobody')).orders.length, 0);
});
