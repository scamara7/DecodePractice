// The server runs the paper desk around the clock, so no request may bring it down.
import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { once } from 'node:events';
Object.assign(process.env, { DESK: '0', PORT: '0' });
const { server } = await import('../server.mjs');
if (!server.listening) await once(server, 'listening');
const port = server.address().port;

// fetch tidies addresses before it sends them, so these go out as raw bytes.
const ask = line => new Promise((done, fail) => {
  let text = '';
  const s = net.connect(port, '127.0.0.1', () => s.write(`${line} HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n`));
  s.on('data', d => text += d).on('close', () => done(Number(text.split(' ')[1]))).on('error', fail);
});

test('odd addresses get an answer and the server lives on', async () => {
  for (const [line, code] of [['GET //', 400], ['GET //[', 400], ['GET /../server.mjs', 404], ['GET /..%2fserver.mjs', 404], ['GET /none', 404], ['GET /api/none', 404], ['GET /api/book?t=no', 400], ['POST /api/desk', 405], ['GET /api/health', 200], ['GET /', 200]]) assert.equal(await ask(line), code, line);
  assert.ok((await ask('GET /%E0%A4%A')) >= 400);
  assert.equal(await ask('GET /api/health'), 200);
});
test.after(() => server.close());
