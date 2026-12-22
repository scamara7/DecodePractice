// Usage: node lab/backtest.mjs [slippage ¢=1] [delay minutes=0] [taker|strict|hopeful] [wait minutes=3]
import { readFile } from 'node:fs/promises';
import * as L from '../public/strats.js';
const [slip = 1, delay = 0, mode = 'taker', wait = 3] = process.argv.slice(2), maker = ['taker', 'strict', 'hopeful'].indexOf(mode);
if (maker < 0) throw new Error('order type must be taker, strict or hopeful');
const data = L.prepare(JSON.parse(await readFile(new URL('../public/history.json', import.meta.url)))), as = { ...L.ASSUME, slip: +slip, delay: +delay, maker, wait: +wait };
const d = s => new Date(s * 1000).toISOString().slice(0, 10), $ = x => (x < 0 ? '-$' : '$') + Math.abs(x).toFixed(0), pc = (a, n = 1) => +(a * 100).toFixed(n), wins = a => a.length ? pc(a.filter(x => x.win).length / a.length) : null;
console.log(`${data.length} contracts ${d(data[0].close)} to ${d(data.at(-1).close)}; holdout from ${d(L.split(data))}; ${as.qty} contracts a trade; ${maker ? `limit at the bid, ${mode} fills, ${as.wait} min wait` : `${as.slip}¢ slippage`}; ${as.delay} min delay\n`);
console.table(L.STRATS.map(s => L.evaluate(data, s, undefined, as, L.STRATS.length * (maker ? 2 : 1))).sort((a, b) => b.all.roi - a.all.roi).map(r => ({ strategy: r.s.name, trades: r.all.n, ...(maker ? { 'filled %': pc(r.all.n / (r.all.n + r.missed.length)), 'missed win %': wins(r.missed) } : {}), 'win %': pc(r.all.win), 'avg ¢': pc(r.all.avg), 'ROI %': pc(r.all.roi, 2), train: $(r.train.pnl), 'train z': +r.train.z.toFixed(2), holdout: $(r.hold.pnl), 'holdout z': +r.hold.z.toFixed(2), verdict: r.verdict[0] })));
