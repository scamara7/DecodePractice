// THE RACE: $250 on its way to $10,000, on paper, beside the desk. The same markets and the same opinions, but it asks for more value and bets more for its size.
// lab/quant/race.py says how likely each speed is to get there, lab/quant/race.json how it was picked. There is no code here that can place a real order.
import { readFile, rename } from 'node:fs/promises';
import { COINS, Order, keep, sig, clip } from './desk.mjs';
const DAY = 86400000;

export class Race {
  constructor(model, rule, file) { Object.assign(this, { M: model, R: rule, file, rule: { ...model.rule, enter: rule.enter, keep: rule.keep } }); this.S = { version: `${model.rule.name} ${rule.name}`, next: 1, runs: [] }; }
  // Goes on with the runs on disk; a new model or rule starts new ones and the old file stays.
  async load() { const v = this.S.version, S = this.file && await readFile(this.file, 'utf8').then(JSON.parse, () => null); if (S?.version === v) this.S = S; else if (S) await rename(this.file, new URL(`race-${S.version.replace(/\W+/g, '-')}.json`, this.file)); }
  save() { return keep(this).catch(() => 0); }
  get live() { return this.S.runs.filter(r => !r.result); }
  // Before the first look of a window: ends the runs that are done, starts new ones (a new try with a deadline every day, the others when the last one has ended) and gives each its orders.
  begin(w) {
    const now = w.open * 1000, { start, goal, bets, deadline_days, cap } = this.R; let news = false;
    for (const r of this.live) { if (r.open.length) continue; const end = r.cash >= goal ? 'there' : r.end && now >= r.end ? 'late' : this.want(r, cap) < 1 ? 'broke' : null; if (end) { Object.assign(r, { result: end, done: now, curve: thin(r.curve, 60) }); news = true; } }
    for (const gear of Object.keys(bets)) {
      const mine = this.S.runs.filter(r => r.gear === gear), week = gear === 'week'; if (week ? mine.some(r => Math.floor(r.since / DAY) === Math.floor(now / DAY)) : mine.some(r => !r.result)) continue;
      this.S.runs.push({ id: this.S.next++, gear, since: now, end: week ? now + deadline_days * DAY : null, cash: start, peak: start, open: [], sum: [0, 0, 0], curve: [[now, start]], result: null }); news = true;
    }
    if (this.S.runs.length > 400) this.S.runs = this.S.runs.filter((r, i, a) => !r.result || i >= a.length - 400); if (news) this.save();
    w.teams = this.live.filter(r => !r.open.length).map(r => { const want = this.want(r, cap); return { S: r, want, O: COINS.map((c, i) => i ? new Order(this.rule, this.M.depth[c], this.M.depth[c], want) : null) }; });
  }
  want(r, cap) { return Math.min(cap, this.R.bets[r.gear] * .016 * r.cash); }      // the desk asks for 16 contracts for every $1,000
  // At every look, with the values the desk has just worked out.
  look(w, ms) {
    if (!w.teams?.length) return; const { enter, rho = 0 } = this.rule, up = w.up ||= [new Set(), new Set()], over = (c, d) => sig(w.val[c][d]) - (d ? 1 - w.quote[c][1] : w.quote[c][0]);
    for (let c = 1; c < 9; c++) for (const d of [0, 1]) if (over(c, d) > enter) up[d].add(c);
    for (let c = 1; c < 9; c++) {
      const [bid, ask] = w.quote[c], share = [0, 1].map(d => { const x = over(c, d); return w.big[c][d] * (x === x ? clip(x / enter, 1, 3) ** this.R.grow : 1) / (1 + rho * Math.max(0, up[d].size - 1)); });
      for (const t of w.teams) t.O[c].decide(w.val[c], 0, { bid, ask }, ms, true, share, t.S.cash - t.O.reduce((x, O) => O && O !== t.O[c] ? x + O.paid + (O.plan.side >= 0 ? (O.full - O.got) * O.plan.price : 0) : x, 0));
    }
  }
  view() {
    const { start, goal, bets } = this.R, short = r => ({ id: r.id, gear: r.gear, since: r.since, end: r.end, cash: r.cash, low: Math.min(...r.curve.map(x => x[1])), n: r.sum[0], won: r.sum[1], open: r.open, result: r.result, done: r.done, curve: thin(r.curve, 120) });
    return { start, goal, bets, runs: this.live.map(short), last: this.S.runs.filter(r => r.result).slice(-30).reverse().map(short), tally: Object.fromEntries(Object.keys(bets).map(g => [g, this.S.runs.reduce((a, r) => { if (r.gear === g) { a.tries++; if (r.result) a[r.result]++; } return a; }, { tries: 0, there: 0, late: 0, broke: 0 })])) };
  }
}
const thin = (a, n) => a.length <= n ? a : Array.from({ length: n }, (_, i) => a[Math.round(i * (a.length - 1) / (n - 1))]);
