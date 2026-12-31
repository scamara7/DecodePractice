// What the head coach on the other sideline does: go, kick or punt; one point or two; kick deep or try to steal the ball.
// He weighs the chance to win the game after each choice (odds.js, fitted to real games). Easier levels are timid and
// round the numbers off, the best ones follow them.
import { fourthDownChances, twoPointGain } from './odds.js';
import { tendencyOf } from './tendencies.js';

/** What c seconds on the clock are in a sixty-minute game: time for as many plays. A short quarter takes less off between two plays, but a play lasts as long as ever. */
const real = (g, c) => (c <= 5 ? c : 5 + (c - 5) * 38 / (33 * g.sim.settings.quarterLen / 900 + 5));
/** Seconds left in the game on a sixty-minute scale, whatever the quarters are set to. */
export function left(g) { const Q = g.sim.settings.quarterLen; return g.quarter > 4 ? g.clock / Q * 600 : Math.max(0, 4 - g.quarter) * real(g, Q) + real(g, g.clock); }
const NERVE = { rookie: 0.045, pro: 0.022, allpro: 0.012, real: 0.004 };

/** Fourth down: 'go' 'fg' or 'punt'. */
export function fourth(g) {
  const t = g.possession, togoal = g.yardsToGoal(), need = Math.max(0.3, g.toGoYards()), diff = g.score[t] - g.score[1 - t], T = left(g), half = g.quarter === 2 ? halfLeft(g) : 999;
  const leg = ((g.sim.rosters[t].by.K[0]?.rt.kickPower ?? 84) - 86) * 0.25, c = fourthDownChances(need, togoal, diff, T, { leg });
  if (half < 14 && togoal + 17.5 < 60 + leg) return 'fg';
  if (g.quarter >= 4 && T < 150 && diff < -3 || g.quarter >= 4 && T < 60 && diff < 0 && togoal + 17.5 > 62) return 'go'; // a punt would be the end of it
  if (g.trying === null && g.quarter >= 5) { // a possession that has to answer
    if (diff < -3 || (diff < 0 && togoal + 17.5 > 60)) return 'go';
  }
  const timid = (NERVE[g.sim.settings.difficulty] ?? 0.022) * (need > 1.5 ? 1 : 0.4) * (T < 300 && diff < 0 ? 0.2 : 1); let best = 'go', v = c.go - timid + tendencyOf(g.sim.teams[t].id).go * 0.15;  // some coaches go for it, some never do
  if (c.kick !== null && c.kick > v) { best = 'fg'; v = c.kick; }
  if (c.punt !== null && c.punt > v) best = 'punt';
  return best;
}
/** After a touchdown, with the six already on the board. */
export function wantsTwo(g) {
  const t = g.possession, diff = g.score[t] - g.score[1 - t], T = left(g), gain = twoPointGain(diff, T); return T < 1500 && gain > ({ rookie: 0.03, pro: 0.012, allpro: 0.006, real: 0.002 }[g.sim.settings.difficulty] ?? 0.012);
}
/** The other side gets the ball back on a kickoff unless we take it: worth it only when there is no time for anything else. */
export function wantsOnside(g) {
  const t = g.possession, diff = g.score[t] - g.score[1 - t], T = left(g); if (diff >= 0 || g.quarter !== 4 || g.lastFree === 'safety') return false; const stops = g.timeouts[t];
  return T < 60 + 38 * stops + (diff < -8 ? 130 : 0) || diff < -16 && T < 420;
}
export const mayOnside = (g) => g.quarter >= 4 && g.score[g.possession] < g.score[1 - g.possession];

// ---- the clock ----------------------------------------------------------------------------------------------------
/** Seconds left in this half on a sixty-minute scale; a large number in the first and third quarter. */
export const halfLeft = (g) => (g.quarter === 2 || g.quarter >= 4 && !g.untimed() ? real(g, g.clock) : 999);
/** How much of the clock a coach understands: rookies forget about it, the best ones start to think earlier. */
const WISE = { rookie: 0.55, pro: 1, allpro: 1.15, real: 1.3 };
const wise = (g) => WISE[g.sim.settings.difficulty] ?? 1;

/** The pace of the offense between plays: 'hurry' 'milk' or 'normal'. */
export function pace(g) {
  const t = g.possession, d = g.score[t] - g.score[1 - t], H = halfLeft(g), w = g.mine(t) ? 1 : wise(g);
  if (g.quarter === 2) return H < 118 * w && g.yardsToGoal() < 78 ? 'hurry' : 'normal';
  if (g.quarter < 4) return d < -20 ? 'hurry' : 'normal';
  if (d < 0) return H < (d < -16 ? 800 : d < -8 ? 520 : 250) * w ? 'hurry' : 'normal';
  if (d === 0) return H < 115 * w ? 'hurry' : 'normal';
  return H < 390 * w ? 'milk' : 'normal';
}
/** Seconds between the whistle and the next snap when the clock runs, on a sixty-minute scale. In an ordinary moment a team goes at its own speed. */
export const PACE = { hurry: 14, normal: 35.5, milk: 39, kneel: 39, spike: 6 };
export const between = (g, how) => PACE[how] + (how === 'normal' && !g.mine(g.possession) ? tendencyOf(g.sim.teams[g.possession].id).tempo : 0);

/** Who stops the clock now that the play is over and it runs: a team, or null. */
export function stops(g) {
  const o = g.possession, d = g.score[o] - g.score[1 - o], H = halfLeft(g), T = g.timeouts; if (H > 170 || !g.clockRunning) return null;
  if (T[o] && !g.mine(o) && H < 62 * wise(g) && pace(g) === 'hurry' && (g.quarter >= 4 || g.yardsToGoal() < 66) && !(g.down <= 2 && H > 40)) return o;
  const q = 1 - o; if (!T[q] || g.mine(q) || H < 6) return null;
  if (g.quarter >= 4 && d > 0 && d <= 16 && H < 165 * wise(g)) return q;
  if (g.quarter === 2 && H < 85 * wise(g) && H > 25 && g.down >= 3 && g.yardsToGoal() > 72 && wise(g) >= 1) return q;
  return null;
}
/** The kick that decides it, and the others still have a timeout: he has to stand there and think about it once more. */
export function ices(g) { const q = 1 - g.possession, d = g.score[1 - q] - g.score[q]; return g.sim.play.special.kind === 'fieldgoal' && !g.sim.play.special.iced && g.quarter >= 4 && d <= 0 && d >= -3 && halfLeft(g) < 12 && g.timeouts[q] > 0 && !g.mine(q) && wise(g) >= 1; }
/** Ways to end a half that are not ordinary plays: 'kneel' 'spike' 'fg' or null. */
export function endgame(g) {
  const o = g.possession, d = g.score[o] - g.score[1 - o], H = halfLeft(g); if (g.trying !== null || g.down < 1 || H > 170) return null;
  const left = 5 - g.down, waits = Math.max(0, left - 1 - g.timeouts[1 - o]); // the last one needs no wait
  if (g.quarter >= 4 && d > 0 && g.clock / g.sim.settings.quarterLen * 900 <= left * 2 + waits * 39 + 0.5 && g.yardsToGoal() < 97) return 'kneel'; // (nothing but waiting: all of it is shorter in a short quarter)
  if (g.quarter === 2 && H < 22 && g.yardsToGoal() > 72) return 'kneel';
  const dist = g.yardsToGoal() + 17.5, need = g.quarter === 2 || (d <= 0 && d >= -3), stop = g.timeouts[o] > 0 || !g.clockRunning;
  if (need && dist < 58 && H < (stop ? 9 : 18)) return 'fg';
  if (g.clockRunning && !g.timeouts[o] && g.down < 4 && H < 32 && H > 2 && pace(g) === 'hurry' && wise(g) >= 1) return 'spike';
  return null;
}
