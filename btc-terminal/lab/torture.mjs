// Tunes every strategy on the old data, then checks the winner on unseen data.
// Usage: node lab/torture.mjs [tries=150] [slippage ¢=1] [taker|strict|hopeful]
import { readFile } from 'node:fs/promises';
import * as L from '../public/strats.js';
const tries = Number(process.argv[2] || 150), as = { ...L.ASSUME, slip: Number(process.argv[3] ?? 1), maker: Math.max(0, ['taker', 'strict', 'hopeful'].indexOf(process.argv[4])) }, data = L.prepare(JSON.parse(await readFile(new URL('../public/history.json', import.meta.url))));
console.table(L.STRATS.filter(s => s.params.length).map(s => { const o = L.torture(data, s, as, tries), w = o[0]; return { strategy: s.name, tried: o.length, best: Object.entries(w.params).map(([k, v]) => `${k}=${v}`).join(' '), 'old $': Math.round(w.train.pnl), 'old z': +w.train.z.toFixed(2), 'unseen $': Math.round(w.hold.pnl), 'unseen trades': w.hold.n, 'unseen z': +w.hold.z.toFixed(2) }; }));
