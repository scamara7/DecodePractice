import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { open, from, SITE } from './shop.mjs';
import { freshDb, nodeD1 } from './d1.mjs';
import { noon, firstNoon, wall, day, safeZone, realDate } from '../server/noon.js';
import { network, isEmail, same } from '../server/web.js';
import { LETTERS, trackLink } from '../server/mail.js';
import { DEFAULTS } from '../server/settings.js';
import { openD1 } from '../web/preview/sqlite.js';
import { SCHEMA, seed } from '../server/schema.js';
import { catalog } from '../server/catalog.js';
import { fakeStripe } from '../web/preview/stripe.js';

const A = 'OT12-23N-M', utc = s => Date.parse(s);

test('noon in every zone, also on the days the clocks change', () => {
  for (const [date, zone, at] of [
    ['2027-03-20', 'UTC', '2027-03-20T12:00Z'], ['2027-03-20', 'America/New_York', '2027-03-20T16:00Z'], ['2027-03-20', 'Asia/Kolkata', '2027-03-20T06:30Z'],
    ['2027-03-20', 'Pacific/Kiritimati', '2027-03-19T22:00Z'], ['2027-03-20', 'Pacific/Pago_Pago', '2027-03-20T23:00Z'], ['2027-03-20', 'America/St_Johns', '2027-03-20T14:30Z'],
    ['2027-03-20', 'Pacific/Chatham', '2027-03-19T22:15Z'], ['2027-07-20', 'Pacific/Chatham', '2027-07-19T23:15Z'], ['2027-07-20', 'Australia/Lord_Howe', '2027-07-20T01:30Z'],
    ['2027-03-13', 'America/New_York', '2027-03-13T17:00Z'], ['2027-03-14', 'America/New_York', '2027-03-14T16:00Z'], // spring forward
    ['2027-11-06', 'America/New_York', '2027-11-06T16:00Z'], ['2027-11-07', 'America/New_York', '2027-11-07T17:00Z'], // fall back
    ['2027-03-27', 'Europe/London', '2027-03-27T12:00Z'], ['2027-03-28', 'Europe/London', '2027-03-28T11:00Z'], ['2027-10-31', 'Europe/London', '2027-10-31T12:00Z'],
    ['2027-04-04', 'Pacific/Chatham', '2027-04-03T23:15Z'], ['2027-09-26', 'Pacific/Chatham', '2027-09-25T22:15Z'], ['2028-02-29', 'Asia/Tokyo', '2028-02-29T03:00Z'],
  ]) assert.equal(new Date(noon(date, zone)).toISOString(), new Date(utc(at)).toISOString(), `${zone} ${date}`);
  for (const zone of Intl.supportedValuesOf('timeZone')) for (const date of ['2027-03-14', '2027-03-28', '2027-10-31', '2027-12-31'])
    assert.equal(new Intl.DateTimeFormat('sv-SE', { timeZone: zone, dateStyle: 'short', timeStyle: 'medium' }).format(noon(date, zone)), `${date} 12:00:00`, zone);
  for (const z of ['Mars/Base', '', null, 5, '+23:59', 'x'.repeat(99), '../etc']) assert.equal(safeZone(z), 'UTC');
  assert.equal(day(utc('2027-03-01T02:00Z'), 'America/New_York'), '2027-02-28');
  assert.equal(day(utc('2027-03-01T12:00Z'), 'UTC', 6), '2027-02-23');
  assert.equal(wall('2027-03-14', 0, 'America/New_York'), utc('2027-03-14T05:00Z'));
  assert.equal(wall('2027-10-03', 0, 'Australia/Sydney'), utc('2027-10-02T14:00Z')); // the first guess is off by an hour here
  assert.deepEqual(['2027-02-29', '2028-02-29', '2027-1-1', 'x', null].map(realDate), [false, true, false, false, false]);
});

test('the drop opens at each visitor’s own noon, and checkout checks it again', async () => {
  const t = await open({ settings: { mode: 'drop', drop_date: '2027-03-20' }, stock: { [A]: 9 } });
  t.ms = utc('2027-03-20T11:59:59.999Z');
  const see = async init => { const s = await t.get('/api/store', init); return [s.open, s.tz, s.opens_at]; };
  assert.deepEqual(await see({ tz: 'Asia/Kolkata' }), [true, 'Asia/Kolkata', utc('2027-03-20T06:30Z')]);
  assert.deepEqual(await see({ tz: 'Not/AZone' }), [false, 'UTC', utc('2027-03-20T12:00Z')]);
  // On the live store the network says where the visitor is; the header cannot argue.
  assert.deepEqual(await see({ tz: 'Asia/Kolkata', cf: { timezone: 'America/New_York', city: 'Albany' } }), [false, 'America/New_York', utc('2027-03-20T16:00Z')]);
  const no = await t.buy({ [A]: 1 }, { tz: 'Europe/London' });
  assert.deepEqual([no.status, no.error, no.opens_at], [409, 'closed', utc('2027-03-20T12:00Z')]);
  assert.equal((await t.buy({ [A]: 1 }, { tz: 'Asia/Kolkata' })).status, 200);
  t.ms += 1;
  assert.equal((await t.buy({ [A]: 1 }, { tz: 'Europe/London' })).status, 200);
  await t.set({ mode: 'soon' });
  const soon = await t.buy({ [A]: 1 }, { tz: 'Asia/Kolkata' });
  assert.deepEqual([soon.error, soon.opens_at], ['closed', null]);
});

test('somebody we cannot ship to waits for noon at home', async () => {
  const t = await open({ settings: { mode: 'drop', drop_date: '2027-03-20', countries: ['US', 'CA'] }, stock: { [A]: 9 } });
  const see = async (country, timezone) => { const s = await t.get('/api/store', { cf: { country, timezone } }); return [s.away, new Date(s.opens_at).toISOString().slice(0, 16)]; };
  assert.deepEqual(await see('US', 'America/Los_Angeles'), [false, '2027-03-20T19:00']);
  assert.deepEqual(await see('CA', 'America/St_Johns'), [false, '2027-03-20T14:30']);
  assert.deepEqual(await see('NZ', 'Pacific/Auckland'), [true, '2027-03-20T16:00']); // noon in New York
  assert.deepEqual(await see('T1', 'Asia/Tokyo'), [true, '2027-03-20T16:00']); // Tor
  assert.deepEqual(await see('WS', 'Pacific/Pago_Pago'), [true, '2027-03-20T23:00']); // later than home: still their own noon
  assert.deepEqual([firstNoon('2027-03-20', 'NZ'), firstNoon('2027-07-01', 'GB'), firstNoon('2027-03-20', '??')].map(x => new Date(x).toISOString().slice(0, 16)), ['2027-03-19T22:15', '2027-07-01T11:00', '2027-03-20T16:00']);
  t.ms = utc('2027-03-20T15:59Z');
  assert.equal((await t.buy({ [A]: 1 }, { cf: { country: 'NZ', timezone: 'Pacific/Auckland' } })).status, 409);
});

test('the shelf is read once and then remembered, until something a visitor can see changes', async () => {
  const t = await open({ stock: { [A]: 30 } }), prepare = t.db.prepare.bind(t.db);
  await t.signIn();
  let n = 0;
  t.db.prepare = q => (n++, prepare(q));
  const see = async () => { n = 0; const s = await t.get('/api/store'); return [n, s.pieces.ot12?.stock[1], s.pieces.ot12?.price]; };
  assert.deepEqual(await see(), [6, '002000', 15000]);
  assert.deepEqual(await see(), [2, '002000', 15000]);
  await t.buy({ [A]: 3 });
  assert.deepEqual(await see(), [2, '002000', 15000]); // 27 left looks like 30
  await t.setLeft(A, 3);
  assert.deepEqual(await see(), [6, '001000', 15000]);
  await t.setLeft(A, null);
  assert.deepEqual(await see(), [6, '00m000', 15000]);
  await t.desk('piece', { code: 'ot12', price: 9900 });
  assert.deepEqual(await see(), [6, '00m000', 9900]);
  await t.desk('piece', { code: 'ot12', state: 'off' });
  assert.deepEqual((await see()).slice(1), [undefined, undefined]);
  await t.db.exec(`UPDATE shelf SET made = '1 1'`); // from another version of the catalog
  assert.equal((await see())[0], 6);
});

test('the store in one look: shape and stock levels', async () => {
  const t = await open({ stock: { 'OT12-66N-XS': 1, 'OT12-66N-S': 3, 'OT12-66N-M': 4, 'OT12-66N-L': null } });
  await t.db.exec(`UPDATE pieces SET state = 'off' WHERE code = 'ot06'`);
  const prepare = t.db.prepare.bind(t.db);
  let n = 0;
  t.db.prepare = q => (n++, prepare(q));
  const s = await t.get('/api/store', { tz: 'America/New_York' });
  assert.ok(n <= 6, `${n} queries`);
  assert.equal(Object.keys(s.pieces).length, 51);
  assert.deepEqual(s.pieces.ot12, { price: 15000, state: 'on', stock: ['112m00', '000000', '000000', '000000', '000000'] });
  assert.equal(s.pieces.yt12.stock[0].length, 5);
  assert.deepEqual([s.now, s.open, s.city, s.per_sku, s.currency], [t.ms, true, 'New York', 3, 'usd']);
  const plan = (await prepare('EXPLAIN QUERY PLAN SELECT sku, left FROM stock WHERE left IS NULL OR left > 0').all()).results[0].detail;
  assert.match(plan, /stock_there/);
  const fresh = await open({ settings: {} });
  assert.deepEqual([(await fresh.get('/api/store')).mode, (await fresh.get('/api/store')).open], ['soon', false]);
});

test('every answer: headers, methods, unknown paths, no insides on show', async () => {
  const t = await open();
  const ask = (path, method, more) => t.raw(path, { method, ...more });
  for (const p of ['/api', '/api/', '/api/nope', '/api/desk/nope', '/api/store/', '/api/constructor', '/api/__proto__']) assert.equal((await ask(p, 'GET')).status, 404, p);
  let r = await ask('/api/checkout', 'GET');
  assert.deepEqual([r.status, r.headers.get('allow')], [405, 'POST, OPTIONS']);
  assert.equal((await ask('/api/store', 'DELETE')).status, 405);
  r = await ask('/api/store', 'HEAD');
  assert.deepEqual([r.status, await r.text(), r.headers.get('content-type')], [200, '', 'application/json; charset=utf-8']);
  r = await ask('/api/store', 'OPTIONS');
  assert.deepEqual([r.status, r.headers.get('allow'), r.headers.get('access-control-allow-origin')], [204, 'GET, HEAD, OPTIONS', null]);
  for (const p of ['/api/store', '/api/nope', '/api/desk/home', '/api/checkout']) {
    r = await ask(p, 'GET');
    assert.deepEqual([r.headers.get('cache-control'), r.headers.get('x-content-type-options')], ['no-store', 'nosniff'], p);
  }
  t.db.batch = async () => { throw new Error('D1_ERROR: near "SELEKT": syntax error at /srv/x.js'); };
  r = await ask('/api/store', 'GET');
  const text = await r.text();
  assert.deepEqual([r.status, /D1|SELEKT|srv/.test(text)], [500, false]);
  t.env.ASSETS = { fetch: async q => new Response('page ' + new URL(q.url).pathname) };
  assert.equal(await (await ask('/apiary', 'GET')).text(), 'page /apiary');
  assert.equal((await handleEmpty(t)).error, 'setup');
});
const handleEmpty = async t => { t.env.DB = nodeD1(); return t.get('/api/store'); };

test('the list and the message box: checked, limited, and no addresses kept', async () => {
  const t = await open();
  for (const email of ['Ada@Example.com ', 'ada@example.com']) assert.deepEqual(await t.post('/api/list', { email }).then(r => [r.status, r.ok]), [200, true]);
  await t.post('/api/list', { email: 'ada@example.com', code: 'ot12' });
  for (const email of ['', 'x', 'a@b', 'a b@example.com', 'a@example.com,b@example.com', '<a@example.com>', null, 5, 'a'.repeat(250) + '@example.com']) assert.equal((await t.post('/api/list', { email })).status, 400, String(email));
  assert.equal((await t.post('/api/list', { email: 'a@example.com', code: 'zz' })).status, 400);
  await t.signIn();
  const l = await t.desk('list');
  assert.deepEqual([l.total, l.people, l.list.map(x => x.email + x.code).sort()], [2, 1, ['ada@example.com', 'ada@example.comot12']]);

  assert.equal((await t.post('/api/message', { email: 'ada@example.com', order: 'M2222222', text: 'Hello\nthere\u0000' })).status, 200);
  assert.equal((await t.post('/api/message', { email: 'ada@example.com', text: ' ' })).status, 400);
  assert.equal((await t.post('/api/message', { email: 'ada@example.com', text: 'x'.repeat(4001) })).status, 400);
  const [m] = (await t.desk('messages')).messages;
  assert.deepEqual([m.text, m.order, m.done], ['Hello\nthere', 'M2222222', false]);
  await t.desk('message', { id: m.id, done: true });
  assert.equal((await t.desk('messages')).messages[0].done, true);
  assert.equal((await t.desk('home')).messages, 0);

  const got = [];
  for (let i = 0; i < 12; i++) got.push((await t.post('/api/list', { email: `p${i}@example.com` }, from(5))).status);
  assert.deepEqual(got.slice(9), [200, 429, 429]);
  assert.equal((await t.post('/api/list', { email: 'z@example.com' }, from(6))).status, 200);
  const all = JSON.stringify((await t.db.prepare('SELECT * FROM hits').all()).results);
  assert.ok(!all.includes('198.51') && !all.includes('192.0.2'));
});

test('small things: networks, emails, comparing', () => {
  assert.equal(network('2001:db8:1:2:3:4:5:6'), network('2001:0db8:1:2::9'));
  assert.equal(network('2001:db8:1:2::1'), network('2001:db8:1:ff::1')); // one home line
  assert.notEqual(network('2001:db8:1:2::1'), network('2001:db8:1:102::1'));
  assert.equal(network('::ffff:192.0.2.1'), '192.0.2.1');
  assert.equal(network('2001:db8::1'), '2001:db8:0:0::/56');
  assert.ok(isEmail('a.b+c@mail.example.co.uk') && !isEmail('a@b@example.com') && !isEmail('a\n@example.com'));
  assert.ok(same('abc', 'abc') && !same('abc', 'abd') && !same('abc', 'ab') && !same('ab', 'abc') && !same('', 'a') && !same('a', '') && same('', ''));
});

test('letters: everything escaped, links only where we know the carrier, failures harmless', async () => {
  const o = { id: 'M2345678', key: 'k', site: SITE, currency: 'usd', shipping: 900, discount: 100, tax: 5, total: 1234, carrier: 'UPS', tracking: '1Z&9', address: JSON.stringify({ name: '<b>Ada</b>', line1: '"1" Sample St', city: 'X', country: 'US' }) };
  const lines = [{ name: 'A <i>&', qty: 2, price: 500, sku: A }], s = { ...DEFAULTS, company: 'M & Co', order_note: '<script>alert(1)</script>' };
  const paid = LETTERS.paid(o, lines, s), sent = LETTERS.shipped(o, lines, s);
  assert.ok(!/<(b|i|script)>/.test(paid.html) && paid.html.includes('&#60;b&#62;Ada') && paid.html.includes('M &#38; Co'));
  assert.ok(paid.text.includes('<b>Ada</b>') && paid.text.includes('$12.34'));
  assert.ok(sent.text.includes('https://www.ups.com/track?tracknum=1Z%269'));
  assert.ok(!LETTERS.shipped({ ...o, carrier: 'A friend' }, lines, s).text.includes('Follow the parcel'));
  assert.match(LETTERS.shipped({ ...o, carrier: '' }, lines, s).text, /\nTracking number: 1Z&9\n/);
  assert.deepEqual([trackLink('FedEx', '1').slice(0, 21), trackLink('constructor', '1'), trackLink('usps', '')], ['https://www.fedex.com', '', '']);

  const t = await open({ stock: { [A]: 3 }, env: { RESEND_KEY: 'x', MAIL_FROM: 'store@example.com' } });
  t.mailDown = true;
  const r = await t.buy({ [A]: 1 });
  await t.pay.pay(await t.session(r.id));
  await t.rest();
  assert.equal((await t.row(r.id)).state, 'paid');
  assert.equal(await t.db.prepare(`SELECT COUNT(*) AS n FROM log WHERE what = 'mail failed'`).first('n'), 1);
});

// ---- The stand-ins must behave like the real things

const need = createRequire(import.meta.url);
const maybe = name => { try { return need(name); } catch { return null; } };
const initSqlJs = maybe('sql.js');

/** Everything the server relies on, as one long answer to compare. */
async function habits(db) {
  const out = [], put = async f => { try { out.push(await f()); } catch (e) { out.push('! ' + String(e.message).replace(/^D1_ERROR: |D1_TYPE_ERROR: /, '').slice(0, 60)); } };
  const q = (sql, ...a) => db.prepare(sql).bind(...a), lean = r => ({ ok: r.success, rows: r.results, n: r.meta.changes });
  await db.exec('CREATE TABLE t (a TEXT PRIMARY KEY, n INTEGER, CONSTRAINT enough CHECK (n >= 0))');
  await put(async () => lean(await q('INSERT INTO t VALUES (?, ?), (?, ?)', 'x', 1, 'y', null).run()));
  await put(async () => lean(await q('SELECT * FROM t ORDER BY a').all()));
  await put(async () => lean(await q('UPDATE t SET n = n - 1').run()));
  await put(async () => lean(await q('UPDATE t SET n = 5 WHERE a = ?', 'nobody').run()));
  await put(async () => lean(await q(`INSERT INTO t VALUES ('x', 9) ON CONFLICT (a) DO UPDATE SET n = excluded.n RETURNING n`).all()));
  await put(() => q('SELECT * FROM t WHERE a = ?', 'zz').first());
  await put(() => q('SELECT n FROM t WHERE a = ?', 'x').first('n'));
  await put(() => q('SELECT ?1 AS a, ?2 AS b, ?1 AS c', true, 'é').first());
  await put(() => q('SELECT ?', undefined).first());
  await put(() => q('SELECT * FROM nowhere').all());
  await put(() => q(`INSERT INTO t VALUES ('x', 1)`).run());
  await put(async () => (await db.batch([q(`UPDATE t SET n = 1 WHERE a = 'x'`), q('SELECT n FROM t ORDER BY a'), q(`DELETE FROM t WHERE a = 'y'`)])).map(lean));
  await put(() => db.batch([q(`INSERT INTO t VALUES ('z', 3)`), q('UPDATE t SET n = n - 2')])); // x would fall below 0
  await put(async () => lean(await q('SELECT * FROM t ORDER BY a').all())); // and z must not be there
  await put(() => q(`SELECT value ->> 'k' AS k FROM json_each(?)`, '[{"k":1},{"k":null}]').all().then(r => r.results));
  return out;
}

test('sql.js in the browser and SQLite in Node give the same answers', { skip: !initSqlJs && 'sql.js is not installed' }, async () => {
  const SQL = await initSqlJs();
  const a = await habits(nodeD1()), b = await habits(openD1(SQL));
  assert.deepEqual(b, a);
  assert.deepEqual(a[3], { ok: true, rows: [], n: 0 });
  assert.ok(String(a[12]).startsWith('! CHECK') && a[13].rows.length === 1);

  // A whole order on the preview's database, saved to bytes and opened again.
  let db = openD1(SQL);
  await db.exec(SCHEMA); await db.exec(seed(catalog));
  const t = await open({ db, stock: { [A]: 2 } });
  const r = await t.buy({ [A]: 1 }), x = await Promise.all([1, 2, 3].map(i => t.buy({ [A]: 1 }, from(i))));
  assert.equal(x.filter(y => y.status === 200).length, 1);
  t.env.DB = db = openD1(SQL, db.export());
  await t.pay.pay(t.pay.sessions[0].id);
  assert.equal((await t.get(`/api/order?id=${r.id}&key=${r.key}`)).state, 'paid');
});

test('the seed can run again without touching what is there', async () => {
  const db = await freshDb();
  await db.exec(`UPDATE stock SET left = 5 WHERE sku = '${A}'; UPDATE pieces SET price = 1, state = 'off' WHERE code = 'ot12'; DELETE FROM stock WHERE sku = 'BU00-0-M'`);
  await freshDb(db);
  assert.deepEqual([await db.prepare(`SELECT left FROM stock WHERE sku = '${A}'`).first('left'), await db.prepare(`SELECT price FROM pieces WHERE code = 'ot12'`).first('price'), await db.prepare(`SELECT left FROM stock WHERE sku = 'BU00-0-M'`).first('left')], [5, 1, 0]);
  assert.equal(await db.prepare('SELECT COUNT(*) AS n FROM stock').first('n'), catalog.pieces.reduce((n, p) => n + 5 * catalog.garments.find(g => g.code === p.garment).sizes.length, 0));
});

test('the fake Stripe is as strict as the real one', async () => {
  let ms = utc('2027-01-01T00:00Z');
  const s = fakeStripe({ clock: () => ms });
  const ask = async (method, path, params, key, more) => { const r = await s.fetch('https://api.stripe.com/v1/' + path, { method, headers: { authorization: 'Bearer sk_test_x', 'stripe-version': '2026-12-16.endive', 'content-type': 'application/x-www-form-urlencoded', ...(key ? { 'idempotency-key': key } : {}), ...more }, body: params }); return { status: r.status, replayed: r.headers.get('idempotent-replayed'), ...(await r.json()) }; };
  const line = 'mode=payment&success_url=https://a.example&line_items[0][quantity]=1&line_items[0][price_data][currency]=usd&line_items[0][price_data][unit_amount]=100&line_items[0][price_data][product_data][name]=x';
  const code = async p => (await ask('POST', 'checkout/sessions', p)).error?.code;
  assert.equal(await code(line + '&expire_at=1'), 'parameter_unknown');
  assert.equal(await code(line + '&line_items[0][price_data][product_data][nmae]=1'), 'parameter_unknown');
  assert.equal(await code(line.replace('usd', 'USDX')), 'parameter_invalid');
  assert.equal(await code('mode=payment&success_url=https://a.example'), 'parameter_missing');
  assert.equal((await ask('POST', 'checkout/sessions', line + `&expires_at=${ms / 1000 + 60}`)).status, 400);
  assert.equal((await ask('POST', 'checkout/sessions', line, null, { authorization: 'Bearer x' })).status, 401);
  assert.equal((await ask('POST', 'checkout/sessions', line, null, { 'stripe-version': '2020-01-01' })).status, 400);
  const one = await ask('POST', 'checkout/sessions', line, 'k1'), again = await ask('POST', 'checkout/sessions', line, 'k1');
  assert.deepEqual([one.id === again.id, again.replayed, s.sessions.length], [true, 'true', 1]);
  assert.equal((await ask('POST', 'checkout/sessions', line + '&locale=en', 'k1')).error.type, 'idempotency_error');
  assert.equal((await ask('GET', 'checkout/sessions/cs_none')).error.code, 'resource_missing');
  assert.equal((await ask('POST', `checkout/sessions/${one.id}/expire`)).status, 'expired');
  assert.equal((await ask('POST', `checkout/sessions/${one.id}/expire`)).error.type, 'invalid_request_error');
  await assert.rejects(s.pay(one.id), /expired/);
  const two = await ask('POST', 'checkout/sessions', line);
  const copy = fakeStripe({ clock: () => ms });
  copy.load(s.save());
  const { session } = await copy.pay(two.id);
  assert.equal(session.payment_status, 'paid');
  assert.match((await ask('POST', 'refunds', 'payment_intent=pi_no')).error.message, /No such/);
});
