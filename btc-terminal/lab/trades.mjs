// Every archived trade in the nine 15-minute coin markets.
//   NODE_USE_ENV_PROXY=1 node lab/trades.mjs [BTC,ETH,...] [from=2025-12-11] [to=2026-11-01] [last=0]
// `last`: only the final N seconds of each contract, saved to data/late/. Needed for days after Nov 1, which are not archived yet and
// cost five times as much per page.
// The development month (from Oct 3) comes first, then the earlier days. Both are taken in four passes (every fourth day
// first), so a stopped run still covers its span evenly.
// data/trades/<COIN>-<DAY>.bin: per contract a uint32 close time, a uint32 count, then 10-byte records:
// uint32 milliseconds since the open, uint16 YES price in tenths of a cent (+32768 if the taker bought YES), float32 contracts.
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { ticker } from './archive.mjs';
const [coins = 'BTC,ETH,SOL,XRP,DOGE,BNB,HYPE,ZEC,NEAR', from = '2025-12-11', to = '2026-11-01', last = '0'] = process.argv.slice(2), LAST = Number(last), DIR = LAST ? 'late/' : 'trades/', CUTOFF = Date.parse('2026-11-02') / 1000, K = 'https://api.elections.kalshi.com/trade-api/v2', at = p => new URL('../data/' + p, import.meta.url), sleep = ms => new Promise(r => setTimeout(r, ms)), DAY = 86400, DEV = Date.parse('2026-10-03') / 1000 / DAY;
const UNTIL = Number(process.env.UNTIL || 0); // for days after Nov 1: only the first UNTIL seconds of each contract (the desk never trades after 780)
const GAP = Number(process.env.GAP || 0); let next = 0; // at least this many ms between any two requests
const turn = () => { const now = Date.now(), at = Math.max(now, next); next = at + GAP; return sleep(at - now); };
let ok = 0, refused = 0;
async function get(path) {
  for (let k = 0; ; k++) {
    await turn();
    const r = await fetch(K + path, { signal: AbortSignal.timeout(40000), headers: { 'user-agent': 'btc-terminal' } }).then(async r => r.ok ? { body: await r.json() } : (await r.arrayBuffer(), { status: r.status })).catch(() => ({ status: 599 })); // a dropped connection is just another retry
    if (r.body) { ok++; return r.body; } if (r.status === 404) return null; if (r.status !== 429 && r.status < 500 || k > 600) throw new Error(`${path}: ${r.status}`); if (r.status === 429) refused++; await sleep(200 + Math.random() * 150);
  }
}
await mkdir(at(DIR), { recursive: true }); await mkdir(at('year/'), { recursive: true });
async function list(c) {
  const f = at(`year/${c}.markets.json`), old = await readFile(f, 'utf8').then(JSON.parse, () => null); if (old) return old;
  const out = []; let cur = ''; do { const d = await get(`/historical/markets?series_ticker=KX${c}15M&limit=1000${cur && '&cursor=' + cur}`); if (!d?.markets.length) break; for (const m of d.markets) if (m.floor_strike && ['yes', 'no'].includes(m.result)) out.push([Date.parse(m.close_time) / 1000, m.floor_strike, m.result === 'yes' ? 1 : 0, Math.round(m.volume_fp)]); cur = d.cursor; } while (cur);
  out.sort((a, b) => a[0] - b[0]); await writeFile(f, JSON.stringify(out)); return out;
}
async function trades(c, close) {
  const rows = []; let cur = ''; do { const d = await get(`/${close > CUTOFF ? 'markets' : 'historical'}/trades?ticker=${ticker(c, close)}&limit=1000${LAST ? `&min_ts=${close - LAST}&max_ts=${close}` : UNTIL && close > CUTOFF ? `&max_ts=${close - 900 + UNTIL}` : ''}${cur && '&cursor=' + cur}`); if (!d?.trades.length) break; for (const t of d.trades) if (!t.is_block_trade) rows.push([Date.parse(t.created_time) - (close - 900) * 1000, Math.round(t.yes_price_dollars * 1000) + (t.taker_outcome_side === 'yes' ? 32768 : 0), Number(t.count_fp)]); cur = d.cursor; } while (cur);
  rows.sort((a, b) => a[0] - b[0]); const b = Buffer.alloc(8 + rows.length * 10); b.writeUInt32LE(close, 0); b.writeUInt32LE(rows.length, 4); rows.forEach(([t, p, n], i) => { b.writeUInt32LE(Math.max(0, Math.min(4294967295, t)), 8 + i * 10); b.writeUInt16LE(p, 12 + i * 10); b.writeFloatLE(n, 14 + i * 10); }); return b;
}
const C = coins.split(','), M = {}; for (const c of C) { M[c] = await list(c); if (Date.parse(to) / 1000 >= CUTOFF) M[c] = [...new Map([...M[c], ...JSON.parse(await readFile(at(`${c}.json`))).markets.map(m => m.slice(0, 4))].map(m => [m[0], m])).values()]; console.log(c, M[c].length, 'contracts since', new Date(M[c][0][0] * 1000).toISOString().slice(0, 10)); }
const d0 = Date.parse(from) / 1000 / DAY, d1 = Date.parse(to) / 1000 / DAY, days = [];
for (const dev of [true, false]) for (const pass of [0, 2, 1, 3]) for (let d = d1; d >= d0; d--) if (d % 4 === pass && d >= DEV === dev) days.push(d);
const jobs = [], left = new Map(); // a contract belongs to the day it opens in
for (const d of days) for (const c of C) {
  const day = new Date(d * DAY * 1000).toISOString().slice(0, 10), m = M[c].filter(x => x[0] - 900 >= d * DAY && x[0] - 900 < (d + 1) * DAY); if (!m.length) continue;
  const f = at(`${DIR}${c}-${day}.bin`); if (existsSync(f)) continue; const parts = Array(m.length); left.set(f.href, m.length);
  m.forEach((x, i) => jobs.push(async () => { parts[i] = await trades(c, x[0]); left.set(f.href, left.get(f.href) - 1); if (!left.get(f.href)) { const tmp = new URL(f.href + '.tmp'); await writeFile(tmp, Buffer.concat(parts)); await rename(tmp, f); } }));
}
const n = jobs.length, t0 = Date.now(); let i = 0, fin = 0; console.log(n, 'contracts to fetch over', days.length, 'days');
setInterval(() => console.log(new Date().toISOString().slice(11, 19), fin, '/', n, (ok / (Date.now() - t0) * 1000).toFixed(1), 'requests/s,', refused, 'refused'), 30000).unref();
await Promise.all(Array.from({ length: 14 }, async () => { while (i < n) { await jobs[i++](); fin++; } })); console.log('done', fin);
