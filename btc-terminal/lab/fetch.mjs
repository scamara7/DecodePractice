// Downloads real history for the strategy lab into public/history.json:
// every settled 15-minute BTC contract, its one-minute YES bid/ask, and one-minute BTC closes.
// Usage: node lab/fetch.mjs [days=50]        BTC only, for the page
//        node lab/fetch.mjs [days=50] all    every coin, into data/<COIN>.json, for lab/arena.mjs (about 15 minutes)
//        node lab/fetch.mjs 0 add            every coin, only what is new since the last fetch, added to data/<COIN>.json (a minute or two)
//        node lab/fetch.mjs [days=30] old    every coin, the days before Kalshi's archive cutoff, into data/old/
//        node lab/fetch.mjs [days=60] more   metals, oil, gas, currencies, yields and the S&P 500, into data/more/ (no spot prices)
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
const K = 'https://api.elections.kalshi.com/trade-api/v2', CB = 'https://api.exchange.coinbase.com/products';
const old = process.argv[3] === 'old', days = Number(process.argv[2] || (old ? 30 : 50)), sleep = ms => new Promise(r => setTimeout(r, ms));
// Kalshi's allowance is per address, so requests queue one at a time and a refused one pauses the queue.
let gate = Promise.resolve();
const queued = job => { const t = gate.then(job); gate = t.then(() => {}, () => {}); return t; };
async function ask(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(30000), headers: { 'user-agent': 'btc-terminal' } });
  if (r.status === 429) await sleep(400);
  return r;
}
async function get(url) {
  for (let i = 0; i < 200; i++) {
    try {
      const kalshi = url.startsWith(K), r = await (kalshi ? queued(() => ask(url)) : ask(url));
      if (r.ok) return r.json();
      if (r.status !== 429 && r.status < 500) throw Object.assign(new Error(`${r.status} ${url} ${await r.text()}`), { fatal: true });
      if (!kalshi) await sleep(700);
    } catch (e) { if (e.fatal) throw e; await sleep(1000); }
  }
  throw new Error('gave up on ' + url);
}
const sec = s => Date.parse(s) / 1000, mils = x => x == null ? null : Math.round(Number(x) * 1000);

const more = process.argv[3] === 'more', add = process.argv[3] === 'add', every = old || more || add || process.argv[3] === 'all', until = old ? sec((await get(`${K}/historical/cutoff`)).market_settled_ts) : Date.now() / 1000, start = Math.floor(until - days * 86400), COINS = more ? ['GOLD', 'SILVER', 'WTI', 'INX', 'NATGAS', 'COPPER', 'BRENT', 'USDJPY', 'EURUSD', 'PLATINUM', 'PALLADIUM', 'GBPUSD', 'USDCAD', 'AUDUSD', '10YRRATE', '2YRRATE', '30YRRATE', '5YRRATE'] : every ? ['BTC', 'ETH', 'SOL', 'XRP', 'DOGE', 'BNB', 'HYPE', 'ZEC', 'NEAR'] : ['BTC'];
async function grab(coin) {
const file = new URL(every ? `../data/${old ? 'old/' : more ? 'more/' : ''}${coin}.json` : '../public/history.json', import.meta.url);
const have = add && JSON.parse(await readFile(file)), since = have ? have.markets.at(-1)[0] : start;
if (every && !add && Date.now() - (await stat(file).catch(() => ({ mtimeMs: 0 }))).mtimeMs < 6 * 3600e3) return console.log(coin, 'already fetched today');
const markets = []; let cursor = '';
do {
  const d = await get(`${K}/${old ? 'historical/markets?' : 'markets?status=settled&'}series_ticker=KX${coin}15M&limit=1000${cursor && '&cursor=' + cursor}`);
  if (!d.markets.length) break; markets.push(...d.markets); cursor = d.cursor;
} while (cursor && sec(markets.at(-1).close_time) > since);
const M = markets.filter(m => sec(m.close_time) > since && sec(m.close_time) <= until && m.floor_strike != null && ['yes', 'no'].includes(m.result))
  .map(m => ({ t: m.ticker, c: sec(m.close_time), k: m.floor_strike, r: m.result === 'yes' ? 1 : 0, v: Math.round(m.volume_fp) })).sort((a, b) => a.c - b.c);
console.log(coin, M.length, 'settled contracts'); if (!M.length) return;

const quotes = new Map(), groups = []; // Kalshi caps a batch at 10,000 candles = tickers x minutes.
for (const m of M) { const g = groups.at(-1); g && g.length < 25 && m.c - g[0].c <= 24 * 900 ? g.push(m) : groups.push([m]); }
for (const [i, g] of groups.entries()) {
  const part = new URL(`../data/parts/${g[0].t}-${g.length}.json`, import.meta.url); let d = every ? await readFile(part, 'utf8').then(JSON.parse, () => null) : null;
  if (!d) { d = await get(`${K}/markets/candlesticks?market_tickers=${g.map(m => m.t).join(',')}&start_ts=${g[0].c - 900}&end_ts=${g.at(-1).c}&period_interval=1`); if (every) { await mkdir(new URL('.', part), { recursive: true }); await writeFile(part, JSON.stringify(d)); } }
  for (const x of d.markets) quotes.set(x.market_ticker, x.candlesticks);
  if (i % 20 === 0) console.log(`${coin} quotes ${i}/${groups.length}`);
}
const t0 = have ? have.t0 : Math.floor((M[0].c - 900 - 3 * 3600) / 60) * 60, n = Math.floor((M.at(-1).c - t0) / 60) + 1, btc = Array.from({ length: n }, (_, i) => have?.btc?.[i] ?? null), jobs = [];
for (let a = have ? t0 + 60 * Math.max(have.btc.length - 5, 0) : t0; !more && a < M.at(-1).c; a += 290 * 60) jobs.push(a);
await Promise.all([0, 1, 2].map(async () => { while (jobs.length) { const a = jobs.shift(); for (const [t, , , , c] of await get(`${CB}/${coin}-USD/candles?granularity=60&start=${a}&end=${a + 289 * 60}`)) { const i = (t - t0) / 60; if (i >= 0 && i < n) btc[i] = c; } await sleep(200); } }));

// q[i] = [bid, ask, low, high] for minute i+1 of the contract, in tenths of a cent, or null.
// bid/ask are the closing quotes; low/high are the YES prices that actually traded (null if none did).
const out = M.map(m => {
  const q = Array(15).fill(null), vol = Array(15).fill(0);
  for (const x of quotes.get(m.t) || []) { const i = Math.round((x.end_period_ts - (m.c - 900)) / 60) - 1, b = mils(x.yes_bid?.close_dollars), a = mils(x.yes_ask?.close_dollars); if (i >= 0 && i < 15) vol[i] = Math.round(Number(x.volume_fp) || 0); if (i >= 0 && i < 15 && a != null && b != null && a > b) q[i] = [b, a, mils(x.price?.low_dollars), mils(x.price?.high_dollars)]; }
  return every ? [m.c, m.k, m.r, m.v, q, vol] : [m.c, m.k, m.r, m.v, q];
});
const body = { made: new Date().toISOString(), t0, btc, markets: [...have?.markets ?? [], ...out] };
await mkdir(new URL('.', file), { recursive: true });
await writeFile(file, JSON.stringify(body).replace('"markets":', '\n"markets":').replaceAll(']],[', ']],\n['));
console.log(coin, 'saved', out.length, 'contracts;', out.filter(m => m[4].filter(Boolean).length < 13).length, 'with thin quotes;', btc.filter(x => x == null).length, 'missing price minutes');
}
const todo = COINS.filter(c => !process.env.ONLY || process.env.ONLY.split(',').includes(c)); // ONLY=GOLD,WTI fetches just those
 await Promise.all([0, 1, 2].map(async () => { while (todo.length) await grab(todo.shift()); }));
