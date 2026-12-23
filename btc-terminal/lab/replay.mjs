// Did the live paper desk trade the way the simulator says it should? Takes the windows in data/desk.json, replays each one with the complete tape
// and the simulator's reaction of half a second, at the size the desk used, and prints both side by side.   NODE_USE_ENV_PROXY=1 node lab/replay.mjs [windows=8]
import { readFile } from 'node:fs/promises';
import { Desk, COINS, ticker, get } from '../desk.mjs';
const KAL = 'https://api.elections.kalshi.com/trade-api/v2', at = p => new URL(p, import.meta.url), cents = (paid, n) => (100 * paid / n).toFixed(0) + 'c', show = p => p ? `${p.side ? 'NO ' : 'YES'} ${String(Math.round(p.n)).padStart(4)} at ${cents(p.paid, p.n)}` : 'nothing        ';
class Replay extends Desk {
  arrival(w, sec) { return sec * 1000 + 500; }
  async before(open) { for (;;) { try { return await super.before(open); } catch { await new Promise(r => setTimeout(r, 2000)); } } }      // Kalshi answers few requests a second, and the desk asks too
  async prices() {} lag() { return 0; } async fresh() { this.polled = Infinity; } async depth() { return {}; } save() {}
  async tapeOf(c, open) { const out = []; let cur = ''; do { const d = await get(`${KAL}/markets/trades?ticker=${ticker(COINS[c], open + 900)}&limit=1000${cur && '&cursor=' + cur}`, 60); for (const t of d.trades) if (!t.is_block_trade) out.push([Date.parse(t.created_time) - open * 1000, +t.yes_price_dollars, t.taker_outcome_side === 'yes', +t.count_fp]); cur = d.trades.length === 1000 ? d.cursor : ''; } while (cur); return out.sort((a, b) => a[0] - b[0]); }
  async play(open, want) {
    const w = this.window(open, want); w.prev = await this.before(open); w.tr = await Promise.all(COINS.map((_, c) => this.tapeOf(c, open)));
    for (this.sec = 240; this.sec < 900; this.sec++) { COINS.forEach((_, c) => this.advance(c, w, this.sec * 1000)); await this.tickAt(this.sec, w); } return w;
  }
}
const S = JSON.parse(await readFile(at('../data/desk.json'))), model = JSON.parse(await readFile(at('../public/desk-model.json'))), last = Number(process.argv[2] || 8), seen = [...new Set([...S.trades, ...S.open].map(t => t.close))].sort((a, b) => a - b).slice(-last), R = new Replay(model, null); await R.history(seen[0] - 900 - 90000);      // a day of prices before the first of these windows
let live = 0, sim = 0, same = 0, both = 0, only = [0, 0];
for (const close of seen) {
  const w = await R.play(close - 900, [...S.trades, ...S.open].find(t => t.close === close).want || model.rule.size), d = await get(`${KAL}/markets?tickers=${COINS.map(c => ticker(c, close)).join()}`); console.log(new Date(close * 1000 - 900000).toISOString().slice(5, 16));
  for (let c = 1; c < 9; c++) {
    const O = w.O[c], a = S.trades.concat(S.open).find(t => t.close === close && t.coin === COINS[c]), b = O.got > 0 ? { side: O.held, n: O.got, paid: O.paid } : null; if (!a && !b) continue; const res = d.markets.find(m => m.ticker === ticker(COINS[c], close))?.result, pnl = p => p && (res === 'yes' || res === 'no') ? ((res === 'yes') === (p.side === 0) ? p.n : 0) - p.paid : 0; live += pnl(a); sim += pnl(b); if (a && b) { both++; same += a.side === b.side; } else only[a ? 0 : 1]++;
    console.log(' ', COINS[c].padEnd(5), 'live', show(a), ' replay', show(b), ` ${res}  live ${pnl(a).toFixed(0)}  replay ${pnl(b).toFixed(0)}`);
  }
}
console.log(`${seen.length} windows: live $${live.toFixed(0)}, replay $${sim.toFixed(0)}. Both traded ${both} times, ${same} on the same side; only live ${only[0]}, only replay ${only[1]}.`);
