// What the head coach on the other sideline does: go, kick or punt; one point or two; kick deep or try to steal the ball.
// He weighs the chance to win the game after each choice (odds.js, fitted to real games). Easier levels are timid and
// round the numbers off, the best ones follow them.
import { clamp } from '../core/math.js';
import { fourthDownChances, twoPointGain, chainChance } from './odds.js';

/** Seconds left in the game on a sixty-minute scale, whatever the quarters are set to. */
export function left(g) { const Q = g.sim.settings.quarterLen; return g.quarter > 4 ? g.clock / Q * 600 : (Math.max(0, 4 - g.quarter) * Q + g.clock) / Q * 900; }
const NERVE = { rookie: 0.045, easy: 0.045, pro: 0.022, hard: 0.012, allpro: 0.012, legend: 0.004 };

/** Fourth down: 'go' 'fg' or 'punt'. */
export function fourth(g) {
  const t = g.possession, togoal = g.yardsToGoal(), need = Math.max(0.3, g.toGoYards()), diff = g.score[t] - g.score[1 - t], T = left(g), half = g.quarter === 2 ? g.clock / g.sim.settings.quarterLen * 900 : 999;
  const leg = ((g.sim.rosters[t].by.K[0]?.rt.kickPower ?? 84) - 86) * 0.25, c = fourthDownChances(need, togoal, diff, T, { leg });
  if (half < 14 && togoal + 17.5 < 60 + leg) return 'fg';
  if (g.trying === null && g.quarter >= 5) { // a possession that has to answer
    if (diff < -3 || (diff < 0 && togoal + 17.5 > 60)) return 'go';
  }
  const timid = (NERVE[g.sim.settings.difficulty] ?? 0.022) * (need > 1.5 ? 1 : 0.4) * (T < 300 && diff < 0 ? 0.2 : 1); let best = 'go', v = c.go - timid;
  if (c.kick !== null && c.kick > v) { best = 'fg'; v = c.kick; }
  if (c.punt !== null && c.punt > v) best = 'punt';
  return best;
}
/** After a touchdown, with the six already on the board. */
export function wantsTwo(g) {
  const t = g.possession, diff = g.score[t] - g.score[1 - t], T = left(g), gain = twoPointGain(diff, T); return T < 1500 && gain > ({ rookie: 0.03, easy: 0.03, pro: 0.012, legend: 0.002 }[g.sim.settings.difficulty] ?? 0.012);
}
/** The other side gets the ball back on a kickoff unless we take it: worth it only when there is no time for anything else. */
export function wantsOnside(g) {
  const t = g.possession, diff = g.score[t] - g.score[1 - t], T = left(g); if (diff >= 0 || g.quarter !== 4 || g.lastFree === 'safety') return false; const stops = g.timeouts[t];
  return T < 60 + 38 * stops + (diff < -8 ? 130 : 0) || diff < -16 && T < 420;
}
export const mayOnside = (g) => g.quarter >= 4 && g.score[g.possession] < g.score[1 - g.possession];
void clamp; void chainChance;
