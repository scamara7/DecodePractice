// The real thing: "wrangler dev" with a local D1, seeded with tools/seed.mjs, and a fake Stripe over HTTP.
// Skipped when wrangler is not installed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fakeStripe } from '../web/preview/stripe.js';

const ROOT = resolve(import.meta.dirname, '..'), A = 'OT12-23N-M', B = 'BU00-0-S';
const wrangler = (() => { try { return join(dirname(createRequire(import.meta.url).resolve('wrangler/package.json')), 'bin/wrangler.js'); } catch { return null; } })();
const listen = server => new Promise(ok => server.listen(0, '127.0.0.1', () => ok(server.address().port)));

test('a customer and the desk on the real runtime', { skip: !wrangler && 'wrangler is not installed', timeout: 60000 }, async t => {
  const dir = mkdtempSync(join(tmpdir(), 'meridian-')), HOOK = 'whsec_local', PASSWORD = 'a local password';
  let base, child, out = '', hooks = [];
  const pay = fakeStripe({ hook: HOOK, onEvent: async (body, signature) => { hooks.push((await fetch(base + '/api/stripe', { method: 'POST', body, headers: { 'stripe-signature': signature } })).status); } });
  const stripe = createServer(async (q, r) => {
    const chunks = []; for await (const c of q) chunks.push(c);
    const a = await pay.fetch('https://api.stripe.com' + q.url, { method: q.method, headers: q.headers, body: Buffer.concat(chunks).toString() });
    r.writeHead(a.status, Object.fromEntries(a.headers)).end(await a.text());
  });
  const spare = createServer(), port = await listen(spare); // any free port
  await new Promise(ok => spare.close(ok));
  t.after(async () => {
    if (child) { try { process.kill(-child.pid, 'SIGTERM'); } catch { /* gone */ } await new Promise(ok => child.exitCode !== null ? ok() : child.once('exit', ok)); }
    stripe.closeAllConnections(); stripe.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
  });

  // The store's own configuration, with a tiny page instead of the built site.
  const config = JSON.parse(readFileSync(join(ROOT, 'wrangler.jsonc'), 'utf8').replace(/^\s*\/\/.*$/gm, ''));
  mkdirSync(join(dir, 'dist'));
  writeFileSync(join(dir, 'dist/index.html'), '<h1>Meridian</h1>');
  writeFileSync(join(dir, 'dist/404.html'), 'lost');
  writeFileSync(join(dir, 'wrangler.json'), JSON.stringify({ ...config, main: join(ROOT, config.main) }));
  writeFileSync(join(dir, '.dev.vars'), `STRIPE_KEY=sk_test_local\nSTRIPE_HOOK=${HOOK}\nDESK_PASSWORD=${PASSWORD}\nSTRIPE_API=http://127.0.0.1:${await listen(stripe)}\n`);
  const env = { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false', NO_PROXY: '127.0.0.1,localhost', no_proxy: '127.0.0.1,localhost', FORCE_COLOR: '0' };
  const run = promisify(execFile), sql = join(dir, 'seed.sql');
  writeFileSync(sql, (await run(process.execPath, [join(ROOT, 'tools/seed.mjs')])).stdout + `
    INSERT INTO settings VALUES ('mode', '"open"'); UPDATE stock SET left = 3 WHERE sku = '${A}'; UPDATE stock SET left = NULL WHERE sku = '${B}';
    INSERT INTO orders (id, key, state, created, until, site, session, currency, count, subtotal, total) VALUES ('M7777777', 'k', 'hold', 1, 1, '', 'cs_gone', 'usd', 2, 1, 1);
    INSERT INTO lines (order_id, sku, qty, price, name, took) VALUES ('M7777777', 'BJ00-0-S', 2, 1, 'x', 2);`);
  await run(process.execPath, [wrangler, 'd1', 'execute', 'DB', '--local', '--persist-to', join(dir, 'state'), '--file', sql], { cwd: dir, env });

  child = spawn(process.execPath, [wrangler, 'dev', '--port', String(port), '--ip', '127.0.0.1', '--persist-to', join(dir, 'state'), '--inspector-port', '0', '--show-interactive-dev-session=false', '--test-scheduled'], { cwd: dir, env, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
  for (const s of [child.stdout, child.stderr]) s.on('data', d => { out += d; });
  base = `http://127.0.0.1:${port}`;
  for (let i = 0; ; i++) {
    if (child.exitCode !== null || i > 200) assert.fail('wrangler dev did not start:\n' + out.slice(-2000));
    try { if ((await fetch(base + '/api/store')).ok) break; } catch { /* not yet */ }
    await new Promise(ok => setTimeout(ok, 150));
  }

  const post = async (path, data, headers) => { const r = await fetch(base + path, { method: 'POST', body: JSON.stringify(data), headers: { 'content-type': 'application/json', ...headers } }); return { status: r.status, cookie: r.headers.get('set-cookie')?.split(';')[0], ...(await r.json()) }; };
  const get = async (path, headers) => (await fetch(base + path, { headers })).json();
  const buy = (sku, qty, n) => post('/api/checkout', { lines: [{ sku, qty }] }, { 'cf-connecting-ip': `198.51.100.${n}` });

  let s = await get('/api/store');
  assert.equal(s.open, true);
  assert.equal(Object.keys(s.pieces).length, 52);
  assert.match(s.pieces.ot12.stock[1], /^001000$/);
  assert.match(await (await fetch(base + '/')).text(), /Meridian/);
  assert.equal((await fetch(base + '/nowhere')).status, 404);
  assert.equal((await fetch(base + '/api/nowhere')).status, 404);

  // Eight at once for three: the real D1 has to say no to five.
  const all = await Promise.all(Array.from({ length: 8 }, (_, i) => buy(A, 1, i + 1))), got = all.filter(r => r.status === 200);
  assert.equal(got.length, 3, JSON.stringify(all.map(r => r.error || 'ok')) + out.slice(-1500));
  for (const r of all.filter(r => r.status !== 200)) assert.deepEqual([r.status, r.lines], [409, [{ sku: A, left: 0 }]]);

  const find = id => pay.sessions.find(x => x.client_reference_id === id).id;
  await pay.pay(find(got[0].id));
  assert.deepEqual(hooks, [200]);
  assert.equal((await get(`/api/order?id=${got[0].id}&key=${got[0].key}`)).state, 'paid');
  assert.equal((await post('/api/checkout/cancel', got[1])).state, 'lapsed');
  assert.match((await get('/api/store')).pieces.ot12.stock[1], /^001000$/);
  assert.equal((await buy(B, 3, 20)).status, 200); // made to order

  const { cookie, status } = await post('/api/desk/in', { password: PASSWORD }, { origin: base });
  assert.equal(status, 200);
  const desk = { cookie, origin: base };
  assert.equal((await get('/api/desk/home', desk)).to_ship, 1);
  assert.equal((await post('/api/desk/stock', { set: [{ sku: A, left: 9 }, { sku: B, left: null }] }, desk)).status, 200);
  assert.deepEqual((await post('/api/desk/stock', { set: [{ sku: A, left: 1, was: 8 }] }, desk)).lines, [{ sku: A, left: 9 }]);
  assert.equal((await post('/api/desk/stock', { set: [{ sku: A, left: 9, was: 9 }] }, desk)).status, 200);
  const o = await post('/api/desk/order', { id: got[0].id, do: 'refund', amount: 15900, restock: true }, desk);
  assert.deepEqual([o.state, o.refunded], ['refunded', 15900], JSON.stringify(o));
  s = await get('/api/desk/stock', desk);
  assert.equal(s.pieces.find(p => p.code === 'ot12').left[A], 10);
  assert.equal((await fetch(base + '/api/desk/orders.csv', { headers: desk })).status, 200);

  // The five-minute sweep finds an old hold that Stripe has never heard of.
  assert.equal((await fetch(base + '/cdn-cgi/handler/scheduled?cron=*/5+*+*+*+*')).status, 200, out.slice(-1500));
  assert.equal((await get('/api/order?id=M7777777&key=k')).state, 'lapsed');
  assert.match((await get('/api/store')).pieces.bj00.stock[2], /^010000$/);
  assert.ok(!/error:|sweep:/.test(out), out.slice(-2000));
});
