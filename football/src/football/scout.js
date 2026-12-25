// What the film says about an opponent: how he calls a game (from the table the computer really calls from) and where his
// men are better or worse than the league.
import { tendencyOf } from './tendencies.js';
import { rankOffense, rankDefense } from './callsheet.js';
import { coverFamily, playFamily, PRACTICE } from './gameplan.js';

const seen = new Map();
// An ordinary game in a dozen moments: down, yards to go, yards to the goal, how often it comes up.
const MOMENTS = [[1, 10, 72, 26], [1, 10, 45, 14], [1, 10, 16, 6], [2, 3, 60, 7], [2, 7, 58, 14], [2, 10, 62, 12], [3, 2, 55, 5], [3, 5, 52, 6], [3, 9, 58, 8], [1, 4, 4, 2]];
/** How often each call comes up over those moments, from the same call sheet the computer uses on the field. */
function book(id, rank, key) {
  const sum = new Map(), G = { possession: key === 'play' ? 0 : 1, score: [0, 0], quarter: 2, clock: 600, sim: { settings: { quarterLen: 900 }, teams: [{ id }, { id }] }, toGoYards() { return this.togo; }, yardsToGoal() { return this.goal; } }; let all = 0;
  for (const [down, togo, goal, n] of MOMENTS) { Object.assign(G, { down, togo, goal }); const list = rank(G), w = list.reduce((s, x) => s + x.w, 0); all += n; for (const x of list) sum.set(x[key], (sum.get(x[key]) || 0) + n * x.w / w); }
  return [...sum].map(([call, n]) => ({ call, share: n / all })).sort((a, b) => b.share - a.share);
}
/** { off: [{ id, label, share }] families of plays, def: the same for coverages, plays, calls: single ones, run: share of runs } */
export function habits(id) {
  if (seen.has(id)) return seen.get(id);
  const T = tendencyOf(id), plays = book(id, rankOffense, 'play'), calls = book(id, rankDefense, 'call'), run = plays.filter((x) => x.call.kind === 'run').reduce((s, x) => s + x.share, 0), of = (kind, all) => plays.filter((x) => (x.call.kind === 'run') === (kind === 'run')).map((x) => ({ call: x.call, share: x.share / all }));
  const runs = of('run', run), passes = of('pass', 1 - run);
  const fam = (list, f, names) => names.map((n) => ({ ...n, share: list.filter((x) => f(x.call) === n.id).reduce((s, x) => s + x.share, 0) })).sort((a, b) => b.share - a.share);
  const out = { off: fam(plays, playFamily, PRACTICE.def), def: fam(calls, coverFamily, PRACTICE.off), plays, runs, passes, calls, run, go: T.go, tempo: T.tempo }; seen.set(id, out); return out;
}

// parts of a team, the numbers of strength() behind them, and how they are said
export const PARTS = [
  ['Quarterback', (s) => s.short * 0.35 + s.mid * 0.35 + s.deep * 0.1 + s.aware * 0.2, 'O'], ['Receivers', (s) => s.rec, 'O'], ['Running game', (s) => s.rb * 0.6 + s.back * 0.4, 'O'], ['Pass protection', (s) => s.pb, 'O'],
  ['Pass rush', (s) => s.rush, 'D'], ['Run defense', (s) => s.runD, 'D'], ['Coverage', (s) => s.zone * 0.55 + s.man * 0.45, 'D'], ['Kicking', (s) => s.kick * 0.6 + s.punt * 0.4, 'K'],
];
/** Every part of every team against the league: { POR: [{ label, side, value, rank 1..8 }] } */
export function report(S) {
  const ids = Object.keys(S), out = Object.fromEntries(ids.map((i) => [i, []]));
  for (const [label, f, side] of PARTS) { const v = ids.map((id) => [id, f(S[id])]).sort((a, b) => b[1] - a[1]); v.forEach(([id, value], i) => out[id].push({ label, side, value: Math.round(value), rank: i + 1 })); }
  return out;
}
