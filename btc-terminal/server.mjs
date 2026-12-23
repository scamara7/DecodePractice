// Zero-dependency static server + caching proxy for public market data.
// Kalshi sends no CORS headers and rate-limits hard, so the browser cannot call it directly.
// Read-only: there are no credentials here and no route that can place an order.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as D from './desk.mjs';

const PORT = Number(process.env.PORT || 4200);
const HOST = process.env.HOST || '127.0.0.1';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'public');
const KALSHI = 'https://api.elections.kalshi.com/trade-api/v2';
const COINBASE = 'https://api.exchange.coinbase.com/products/BTC-USD';
const TICKER = /^KXBTC[A-Z0-9]*-[A-Z0-9.-]{3,40}$/;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };

const ticker = q => {
  const t = q.get('t') || '';
  if (!TICKER.test(t)) throw Object.assign(new Error('bad ticker'), { status: 400 });
  return t;
};
// Hundreds of strikes across many expiries come back; the page only wants the next expiry.
const soonest = body => {
  const open = JSON.parse(body).markets.filter(m => Date.parse(m.close_time) > Date.now());
  const next = open.reduce((a, m) => m.close_time < a ? m.close_time : a, '9999');
  return JSON.stringify({ markets: open.filter(m => m.close_time === next) });
};
// route -> [upstream url, cache ms, optional body transform]
const routes = {
  '/api/btc/ticker': () => [`${COINBASE}/ticker`, 800],
  '/api/btc/candles': q => {
    const g = q.get('g');
    if (!['60', '300', '900', '3600'].includes(g)) throw Object.assign(new Error('bad granularity'), { status: 400 });
    // Without a range, Coinbase's CDN can hand back candles up to five minutes old.
    const end = Math.floor(Date.now() / 10000) * 10;
    return [`${COINBASE}/candles?granularity=${g}&start=${end - g * 299}&end=${end}`, 8000];
  },
  '/api/m15': () => [`${KALSHI}/markets?series_ticker=KXBTC15M&status=open&limit=5`, 1500],
  '/api/settled': () => [`${KALSHI}/markets?series_ticker=KXBTC15M&status=settled&limit=60`, 30000],
  // Stable URL on purpose: Kalshi's CDN serves repeats without spending rate limit.
  '/api/strikes': () => [`${KALSHI}/markets?series_ticker=KXBTCD&status=open&limit=1000`, 4000, soonest],
  '/api/book': q => [`${KALSHI}/markets/${ticker(q)}/orderbook`, 1000],
  '/api/trades': q => [`${KALSHI}/markets/trades?ticker=${ticker(q)}&limit=200`, 2000],
  '/api/market': q => [`${KALSHI}/markets/${ticker(q)}`, 3000],
};

const cache = new Map();
let gate = Promise.resolve(), coolUntil = 0;
const sleep = ms => new Promise(r => setTimeout(r, ms));

// Kalshi requests leave one at a time. After a 429 the whole queue pauses until the limit resets,
// then the refused request goes again, so rarely-polled routes are not starved by busy ones.
function kalshiTurn() {
  const turn = gate.then(async () => { while (Date.now() < coolUntil) await sleep(coolUntil - Date.now()); });
  gate = turn.then(() => sleep(150));
  return turn;
}
async function pull(url) {
  const kalshi = url.startsWith(KALSHI);
  for (let tries = 0; ; tries++) {
    if (kalshi) await kalshiTurn();
    const r = await fetch(url, { signal: AbortSignal.timeout(8000), headers: { 'user-agent': 'btc-terminal', accept: 'application/json' } });
    if (r.ok) return r.text();
    if (r.status !== 429 || !kalshi || tries === 2) throw new Error(`upstream ${r.status}`);
    coolUntil = Date.now() + Math.min(3, Number(r.headers.get('x-ratelimit-reset')) || 1) * 1000;
  }
}
async function cached(url, ttl, transform = x => x) {
  let e = cache.get(url);
  if (e && (e.pending || Date.now() - e.at < ttl)) return e.pending || e;
  if (cache.size > 300) for (const [k, v] of cache) if (!v.pending && Date.now() - v.at > 120000) cache.delete(k);
  const pending = pull(url).then(body => {
    const fresh = { body: transform(body), at: Date.now() };
    cache.set(url, fresh);
    return fresh;
  }, err => {
    if (e) cache.set(url, e); else cache.delete(url);
    throw err;
  });
  cache.set(url, { ...e, pending });
  return pending;
}

export const server = http.createServer(async (req, res) => {
  const send = (code, body, type = 'application/json', extra = {}) =>
    res.writeHead(code, { 'content-type': type + '; charset=utf-8', 'cache-control': 'no-store', ...extra }).end(body);
  try {
    if (!URL.canParse(req.url, 'http://x')) return send(400, '{"error":"bad address"}');
    const u = new URL(req.url, 'http://x');
    if (req.method !== 'GET') return send(405, '{"error":"read only"}');
    if (u.pathname === '/api/health') return send(200, '{"terminal":true}');
    if (u.pathname === '/api/desk') return send(200, JSON.stringify(D.desk ? D.desk.view() : { off: deskOff }));
    if (u.pathname.startsWith('/api/')) {
      const route = routes[u.pathname];
      if (!route) return send(404, '{"error":"no such route"}');
      const hit = await cached(...route(u.searchParams));
      return send(200, hit.body);
    }
    const file = path.join(ROOT, path.normalize(decodeURIComponent(u.pathname === '/' ? '/index.html' : u.pathname)));
    if (!file.startsWith(ROOT + path.sep)) return send(403, 'no', 'text/plain');
    send(200, await readFile(file), MIME[path.extname(file)] || 'application/octet-stream');
  } catch (err) {
    if (err.code === 'ENOENT' || err.code === 'EISDIR') return send(404, 'not found', 'text/plain');
    send(err.status || 502, JSON.stringify({ error: err.message }));
  }
});
server.listen(PORT, HOST, () => console.log(`BTC terminal: http://${HOST}:${PORT}`));
// The paper desk reads public prices around the clock while the server is up. DESK=0 leaves it off.
let deskOff = 'Starting…';
if (process.env.DESK === '0') deskOff = 'Switched off with DESK=0.'; else D.start().catch(e => { deskOff = 'Could not start: ' + e.message; });
