// THE RACE: $250 on its way to $10,000, on paper, beside the desk. The same markets and the same opinions, but it asks for more value and bets more for its size.
// lab/quant/race.py says how likely each speed is to get there, lab/quant/race.json how it was picked. There is no code here that can place a real order.
import { rename } from 'node:fs/promises';
import { COINS, LAST, Order, keep, saved, sig, clip, now as time } from './desk.mjs';
const DAY = 86400000, WINDOW = 900000;

// How high the normal curve stands where it has the share p behind it (Acklam's approximation; race.py has the same).
export function height(p) {
  p = Math.min(p, 1 - p); if (!(p > 0)) return 0; let z;
  if (p < .02425) { const q = Math.sqrt(-2 * Math.log(p)); z = (((((-7.784894002430293e-3 * q - .3223964580411365) * q - 2.400758277161838) * q - 2.549732539343734) * q + 4.374664141464968) * q + 2.938163982698783) / ((((7.784695709041462e-3 * q + .3224671290700398) * q + 2.445134137142996) * q + 3.754408661907416) * q + 1); }
  else { const q = p - .5, r = q * q; z = (((((-39.69683028665376 * r + 220.9460984245205) * r - 275.9285104469687) * r + 138.3577518672690) * r - 30.66479806614716) * r + 2.506628277459239) * q / (((((-54.47609879822406 * r + 161.5858368580409) * r - 155.6989798598866) * r + 66.80131188771972) * r - 13.28068155288572) * r + 1); }
  return Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI);
}

export class Race {
  constructor(model, rule, file) { Object.assign(this, { M: model, R: rule, file, rule: { ...model.rule, enter: rule.enter, keep: rule.keep } }); this.S = { version: `${model.rule.name} ${rule.name}`, next: 1, runs: [] }; }
  // Goes on with the runs on disk; a new model or rule starts new ones and the old file stays.
  async load() { const v = this.S.version, S = await saved(this.file, S => Array.isArray(S.runs)); if (S?.version === v) this.S = S; else if (S) await rename(this.file, new URL(`race-${S.version.replace(/\W+/g, '-')}.json`, this.file)); }
  save() { return keep(this); }
  get live() { return this.S.runs.filter(r => !r.result); }
  // Before the first look of a window: ends the runs that are done, starts new ones (a one-week shot every day, the others when the last one has ended) and gives each its orders.
  begin(w) {
    const now = w.open * 1000, { start, goal, bets } = this.R; let news = false;
    for (const r of this.live) { if (r.open.length) continue; const end = r.cash >= goal ? 'there' : r.end && now >= r.end ? 'late' : this.want(r, now) < 1 ? 'broke' : null; if (end) { Object.assign(r, { result: end, done: now, curve: thin(r.curve, 60) }); news = true; } }
    for (const gear of Object.keys(bets)) {
      const mine = this.S.runs.filter(r => r.gear === gear), { days } = bets[gear]; if (days === 7 ? mine.some(r => Math.floor(r.since / DAY) === Math.floor(now / DAY)) : mine.some(r => !r.result)) continue;
      this.S.runs.push({ id: this.S.next++, gear, since: now, end: days ? now + days * DAY : null, cash: start, peak: start, open: [], sum: [0, 0, 0], windows: 0, curve: [[now, start]], result: null }); news = true;
    }
    if (this.S.runs.length > 400) this.S.runs = this.S.runs.filter((r, i, a) => !r.result || i >= a.length - 400); if (news) this.save();
    w.teams = this.live.filter(r => !r.open.length).map(r => { const want = this.want(r, now); return { S: r, want, O: COINS.map((c, i) => i ? new Order(this.rule, this.M.depth[c], this.M.depth[c], want) : null) }; });
  }
  // Contracts an order. A number: that many times the desk's bets, which are 16 contracts for every $1,000. Otherwise Browne's bets for a goal with a deadline: more the less time is left,
  // less near the goal; `swing` is what a contract wins or loses in a typical window. It aims a little past the goal, because just under its aim it bets almost nothing.
  want(r, now) { const b = this.R.bets[r.gear], { goal, cap } = this.R, G = b.aim * goal; return Math.min(cap, b.times ? b.times * G * height(r.cash / G) / (b.swing * Math.sqrt(Math.max(1, (r.end - now) / WINDOW))) : b * .016 * r.cash); }
  // At every look, with the values the desk has just worked out. A chance is a coin that offered enough at any look of a window; their number says what a start is worth (lab/quant/careful.py).
  look(w, ms) {
    const first = !w.up, { enter, rho = 0 } = this.rule, up = w.up ||= [new Set(), new Set()], over = (c, d) => sig(w.val[c][d]) - (d ? 1 - w.quote[c][1] : w.quote[c][0]);
    for (let c = 1; c < 9; c++) for (const d of [0, 1]) if (over(c, d) > enter) up[d].add(c);
    w.looks = (w.looks || 0) + w.val.some(v => Number.isFinite(v?.[0])); if (w.mark === LAST && w.looks > 32) { this.S.found = (this.S.found || []).concat([[w.open, new Set([...up[0], ...up[1]]).size]]).slice(-96); this.save(); }
    if (!w.teams?.length) return; if (first) for (const t of w.teams) t.S.windows = (t.S.windows || 0) + 1;
    for (let c = 1; c < 9; c++) {
      const [bid, ask] = w.quote[c], share = [0, 1].map(d => { const x = over(c, d); return w.big[c][d] * (x === x ? clip(x / enter, 1, 3) ** this.R.grow : 1) / (1 + rho * Math.max(0, up[d].size - 1)); });
      for (const t of w.teams) t.O[c].decide(w.val[c], 0, { bid, ask }, ms, true, share, t.S.cash - t.O.reduce((x, O) => O && O !== t.O[c] ? x + O.tied : x, 0));
    }
  }
  // A run with a deadline counts once its time is over, also when it got there early, and only if this computer was on for at least nine tenths of the windows it played in.
  tally(gear, now = time()) {
    const a = { tries: 0, there: 0, late: 0, broke: 0, early: 0, asleep: 0 }; for (const r of this.S.runs) { if (r.gear !== gear) continue; a.tries++; if (!r.result) continue; const over = !r.end || now >= r.end; if ((r.windows || 0) < .9 * (Math.min(r.done, r.end || r.done) - r.since) / WINDOW) a.asleep++; else if (over) a[r.result]++; else if (r.result === 'there') a.early++; } return a;
  }
  view() {
    const { start, goal, bets } = this.R, short = r => ({ id: r.id, gear: r.gear, since: r.since, end: r.end, cash: r.cash, low: Math.min(...r.curve.map(x => x[1])), n: r.sum[0], won: r.sum[1], open: r.open, result: r.result, done: r.done, curve: thin(r.curve, 120) });
    const f = this.S.found || []; return { start, goal, bets, found: { windows: f.length, day: f.reduce((x, [, n]) => x + n, 0) / (f.length || 1) * 96 }, runs: this.live.map(short), tally: Object.fromEntries(Object.keys(bets).map(g => [g, this.tally(g)])) };
  }
}
const thin = (a, n) => a.length <= n ? a : Array.from({ length: n }, (_, i) => a[Math.round(i * (a.length - 1) / (n - 1))]);
