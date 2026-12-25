// What the film says about an opponent: how he calls a game (from the table the computer really calls from) and where his
// men are better or worse than the league.
import { OFFENSE, DEFENSE } from './playbook/index.js';
import { tendencyOf, shares, BASE_DEF } from './tendencies.js';
import { coverFamily, playFamily, PRACTICE } from './gameplan.js';

const seen = new Map();
/** { off: [{ id, label, share }] families of plays, def: the same for coverages, plays, calls: single ones, run: share of runs } */
export function habits(id) {
  if (seen.has(id)) return seen.get(id);
  const T = tendencyOf(id), base = Object.fromEntries(DEFENSE.map((d) => [d.id, (T.def[d.id] ?? 1) * (BASE_DEF[d.id] ?? 1)]));
  const calls = shares(DEFENSE, base), run = 0.43 + T.run, runs = shares(OFFENSE.filter((p) => p.kind === 'run'), T.off), passes = shares(OFFENSE.filter((p) => p.kind === 'pass'), T.off);
  const plays = [...runs.map((x) => ({ ...x, share: x.share * run })), ...passes.map((x) => ({ ...x, share: x.share * (1 - run) }))].sort((a, b) => b.share - a.share);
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
