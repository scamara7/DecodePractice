// A whole store in memory: the real server, a database, a fake Stripe and a clock the test can move.
import { handle } from '../server/index.js';
import server from '../server/index.js';
import { fakeStripe } from '../web/preview/stripe.js';
import { freshDb } from './d1.mjs';

export const SITE = 'https://shop.example', HOOK = 'whsec_test', PASSWORD = 'correct horse battery';
export const MIN = 60000;

export async function open({ db, settings = { mode: 'open' }, stock = {}, env: more } = {}) {
  const t = { ms: Date.parse('2027-03-20T15:00:00Z'), mails: [], waiting: [], drop: false, heard: [] };
  db ??= await freshDb();
  t.db = db;
  t.pay = fakeStripe({ hook: HOOK, clock: () => t.ms, onEvent: async (body, signature, event) => {
    t.heard.push({ body, signature, event });
    if (!t.drop) t.hook = await t.deliver(body, signature); // `drop` plays a lost webhook
  } });
  t.calls = [];
  const env = t.env = {
    DB: db, CLOCK: () => t.ms, STRIPE_KEY: 'sk_test_x', STRIPE_HOOK: HOOK, DESK_PASSWORD: PASSWORD,
    STRIPE_FETCH: async (url, init) => { t.calls.push(`${init.method} ${new URL(url).pathname}`); return t.stripe ? t.stripe(url, init) : t.pay.fetch(url, init); },
    MAIL_FETCH: async (url, init) => { t.mails.push({ url, ...init, body: JSON.parse(init.body) }); return new Response(t.mailDown ? 'no' : '{}', { status: t.mailDown ? 500 : 200 }); },
    ...more,
  };
  const ctx = { waitUntil: p => t.waiting.push(p) };
  t.rest = () => Promise.all(t.waiting);
  t.raw = (path, init = {}) => {
    const { cf, ip = '192.0.2.1', tz, ...rest } = init;
    const r = new Request(SITE + path, { ...rest, headers: { 'cf-connecting-ip': ip, ...(tz ? { 'x-tz': tz } : {}), ...rest.headers } });
    if (cf) Object.defineProperty(r, 'cf', { value: cf });
    return handle(r, env, ctx);
  };
  const read = async r => ({ status: r.status, headers: r.headers, ...(await r.json()) });
  t.get = async (path, init) => read(await t.raw(path, init));
  t.post = async (path, data, init = {}) => read(await t.raw(path, { method: 'POST', body: JSON.stringify(data), ...init, headers: { 'content-type': 'application/json', ...init.headers } }));
  t.deliver = (body, signature) => t.raw('/api/stripe', { method: 'POST', body, headers: { 'stripe-signature': signature } });
  t.sweep = () => server.scheduled({}, env, ctx);
  t.buy = (lines, init) => t.post('/api/checkout', { lines: Object.entries(lines).map(([sku, qty]) => ({ sku, qty })) }, init);
  t.row = id => db.prepare('SELECT * FROM orders WHERE id = ?').bind(id).first();
  t.left = sku => db.prepare('SELECT left FROM stock WHERE sku = ?').bind(sku).first('left');
  t.setLeft = (sku, left) => db.prepare('UPDATE stock SET left = ? WHERE sku = ?').bind(left, sku).run();
  t.session = async id => (await t.row(id)).session;
  t.set = async s => { for (const [k, v] of Object.entries(s)) await db.prepare('INSERT INTO settings (name, value) VALUES (?, ?) ON CONFLICT (name) DO UPDATE SET value = excluded.value').bind(k, JSON.stringify(v)).run(); };
  t.signIn = async (password = PASSWORD, init = {}) => {
    const r = await t.raw('/api/desk/in', { method: 'POST', body: JSON.stringify({ password }), ...init, headers: { 'content-type': 'application/json', origin: SITE, ...init.headers } });
    t.cookie = r.headers.get('set-cookie')?.split(';')[0];
    return { status: r.status, headers: r.headers, ...(await r.json()) };
  };
  t.desk = (path, data, init = {}) => {
    const headers = { origin: SITE, cookie: t.cookie || '', ...init.headers };
    return data ? t.post('/api/desk/' + path, data, { ...init, headers }) : t.get('/api/desk/' + path, { ...init, headers });
  };
  await t.set(settings);
  for (const [sku, left] of Object.entries(stock)) await t.setLeft(sku, left);
  return t;
}

/** Someone else's connection. */
export const from = n => ({ ip: `198.51.100.${n}` });
