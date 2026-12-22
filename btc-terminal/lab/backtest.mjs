// Usage: node lab/backtest.mjs [slippage ¢=1] [delay minutes=0]
import { readFile } from 'node:fs/promises';
import * as L from '../public/strats.js';
const data = L.prepare(JSON.parse(await readFile(new URL('../public/history.json', import.meta.url)))), as = { ...L.ASSUME, slip: Number(process.argv[2] ?? 1), delay: Number(process.argv[3] ?? 0) };
const d = s => new Date(s * 1000).toISOString().slice(0, 10), $ = x => (x < 0 ? '-$' : '$') + Math.abs(x).toFixed(0);
console.log(`${data.length} contracts ${d(data[0].close)} to ${d(data.at(-1).close)}; holdout from ${d(L.split(data))}; ${as.qty} contracts a trade, ${as.slip}¢ slippage, ${as.delay} min delay\n`);
console.table(L.STRATS.map(s => L.evaluate(data, s, undefined, as)).sort((a, b) => b.all.roi - a.all.roi).map(r => ({ strategy: r.s.name, trades: r.all.n, 'win %': +(r.all.win * 100).toFixed(1), 'avg ¢': +(r.all.avg * 100).toFixed(1), 'ROI %': +(r.all.roi * 100).toFixed(2), 'train': $(r.train.pnl), 'holdout': $(r.hold.pnl), 'holdout z': +r.hold.z.toFixed(2), verdict: r.verdict[0] })));
