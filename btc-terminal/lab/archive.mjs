// Fills in quotes the bulk endpoint no longer serves (more than about 60 days old), one contract at a time.
//   NODE_USE_ENV_PROXY=1 node lab/archive.mjs [XRP,BTC]   (default: every coin)   after: node lab/fetch.mjs 30 old
// Newest first, all coins together. Progress is kept in data/archive.jsonl, so it can be stopped and resumed.
import { appendFile, readFile, writeFile } from 'node:fs/promises';
const K = 'https://api.elections.kalshi.com/trade-api/v2', COINS = ['BTC', 'ETH', 'SOL', 'XRP', 'DOGE', 'BNB', 'HYPE', 'ZEC', 'NEAR'], at = p => new URL('../data/' + p, import.meta.url), sleep = ms => new Promise(r => setTimeout(r, ms));
const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: '2-digit', month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
export const ticker = (coin, close) => { const p = Object.fromEntries(parts.formatToParts(new Date(close * 1000)).map(x => [x.type, x.value])); return `KX${coin}15M-${p.year}${p.month.toUpperCase()}${p.day}${p.hour}${p.minute}-${p.minute}`; };
const mils = v => v == null ? null : Math.round(Number(v) * 1000);
export function parse(candles, close) {
  const q = Array(15).fill(null), vol = Array(15).fill(0);
  for (const x of candles) { const i = Math.round((x.end_period_ts - (close - 900)) / 60) - 1; if (i < 0 || i >= 15) continue; vol[i] = Math.round(Number(x.volume) || 0); const b = mils(x.yes_bid?.close), a = mils(x.yes_ask?.close); if (a != null && b != null && a > b) q[i] = [b, a, mils(x.price?.low), mils(x.price?.high)]; }
  return [q, vol];
}
if (process.argv[1]?.endsWith('archive.mjs')) {
  const files = Object.fromEntries(await Promise.all(COINS.map(async c => [c, JSON.parse(await readFile(at(`old/${c}.json`)))]))), done = new Map((await readFile(at('archive.jsonl'), 'utf8').catch(() => '')).split('\n').filter(Boolean).map(l => { const [t, c] = JSON.parse(l); return [t, c]; }));
  const merge = async () => { for (const c of COINS) { for (const m of files[c].markets) { const x = done.get(ticker(c, m[0])); if (x) [m[4], m[5]] = x; } await writeFile(at(`old/${c}.json`), JSON.stringify(files[c])); } };
  const want = (process.argv[2] || COINS.join()).split(','), todo = want.flatMap(c => files[c].markets.filter(m => m[4].every(q => !q) && !done.has(ticker(c, m[0]))).map(m => [c, m[0]])).sort((a, b) => b[1] - a[1]), n0 = todo.length, t0 = Date.now(); let n = 0, limited = 0, pause = 0; console.log(n0, 'contracts to fetch,', done.size, 'already here');
  const worker = async () => { for (let j; (j = todo.shift());) { const [c, close] = j, t = ticker(c, close); for (let k = 0; ; k++) {
    while (Date.now() < pause) await sleep(pause - Date.now() + Math.random() * 100);
    const r = await fetch(`${K}/historical/markets/${t}/candlesticks?start_ts=${close - 900}&end_ts=${close}&period_interval=1`, { signal: AbortSignal.timeout(30000), headers: { 'user-agent': 'btc-terminal' } }).catch(() => null);
    if (r?.ok) { const x = parse((await r.json()).candlesticks || [], close); done.set(t, x); await appendFile(at('archive.jsonl'), JSON.stringify([t, x]) + '\n'); if (++n % 200 === 0) console.log(n, '/', n0, (n / (Date.now() - t0) * 1000).toFixed(2) + '/s', limited, 'refused'); break; }
    if (r && r.status !== 429 && r.status < 500 || k > 200) throw new Error(`${t}: ${r?.status}`); if (r?.status === 429) limited++; pause = Date.now() + 400;
  } } };
  await Promise.all([worker(), worker(), worker()]); await merge(); console.log('done', n);
}
