// What a situation is worth: expected points and the chance to win. The numbers were fitted to NFL play by play,
// 2019 to 2024 (points) and 2015 to 2024 (wins); kicking numbers are the 2025 season, the first with the current rules.
// Coaches use this to decide on fourth down and after touchdowns, the referee's captain to accept or decline, and the
// box score to say what a play was worth.
import { clamp, clamp01, lerp, sigmoid } from '../core/math.js';

/** Read a value off a table of [x, y] pairs, straight lines between them. */
export function curve(table, x) {
  if (x <= table[0][0]) return table[0][1];
  for (let i = 1; i < table.length; i++) if (x <= table[i][0]) {
    const [x0, y0] = table[i - 1], [x1, y1] = table[i];
    return lerp(y0, y1, (x - x0) / (x1 - x0));
  }
  return table[table.length - 1][1];
}

const FIRST = [[1, 6.4], [3, 6.15], [8, 5.38], [13, 5.05], [18, 4.79], [23, 4.5], [28, 4.14], [33, 3.78], [38, 3.5], [43, 3.13], [48, 2.84], [53, 2.56], [58, 2.2], [63, 1.89], [68, 1.55], [73, 1.21], [78, 0.83], [83, 0.59], [88, 0.27], [93, 0.03], [99, -0.35]];
const LATER = { // what a second or third down costs against first and ten at the same spot, by yards to go
  1: [[5, 0.25], [10, 0], [15, -0.38], [20, -0.42]],
  2: [[1, 0.28], [2, 0.12], [3, -0.02], [5, -0.3], [7, -0.46], [10, -0.51], [12, -0.8], [15, -0.97], [20, -1.05]],
  3: [[1, -0.28], [2, -0.56], [3, -0.76], [4, -0.86], [5, -1.04], [7, -1.21], [10, -1.27], [12, -1.62], [15, -1.78], [20, -1.81]],
};
/** Chance to gain the distance on one play, from third and fourth downs. */
const CONVERT = [[0.3, 0.76], [1, 0.688], [2, 0.568], [3, 0.5], [4, 0.482], [5, 0.435], [6, 0.41], [7, 0.365], [8, 0.337], [9, 0.31], [10, 0.27], [11, 0.24], [12, 0.225], [13, 0.2], [14, 0.152], [15, 0.117], [20, 0.06], [30, 0.02]];
/** The same with the goal line as the target: there is no field left to stretch the defense over. */
const PUNCH = [[0.3, 0.68], [1, 0.571], [2, 0.476], [3, 0.415], [4, 0.385], [5, 0.35], [6, 0.312], [7, 0.29], [8, 0.27], [10, 0.21], [12, 0.15], [15, 0.1], [20, 0.05]];
/** Field goals by length of the kick, blocks included. */
const FIELDGOAL = [[18, 0.995], [25, 0.985], [30, 0.965], [35, 0.94], [40, 0.89], [45, 0.83], [50, 0.755], [54, 0.7], [57, 0.65], [60, 0.55], [63, 0.42], [66, 0.27], [70, 0.08], [74, 0]];
/** Net punt by yards to the goal line at the snap. */
const PUNTNET = [[35, 20], [40, 27], [45, 31], [50, 35], [55, 38], [60, 41], [70, 43.5], [80, 44], [99, 42.5]];

export const convertChance = (toGo, toGoal = 99) => curve(toGo >= toGoal - 0.5 ? PUNCH : CONVERT, toGo);
export const fieldGoalChance = (dist) => curve(FIELDGOAL, dist);
export const puntNet = (toGoal) => Math.min(curve(PUNTNET, toGoal), toGoal - 5);
/** What the other side can expect after we kick off: its average start is a little past its own 30. */
export const AFTER_KICKOFF = 1.42;
const KICK_YARDS = 17.5; // line of scrimmage to goal line, then ten to the posts and seven and a half to the hold

/** Expected net points for the offense. toGoal = yards to the end zone. */
export function expectedPoints(down, toGo, toGoal) {
  toGoal = clamp(toGoal, 0.5, 99.5);
  if (down >= 4) return Math.max(...Object.values(fourthDown(toGo, toGoal)).filter((v) => v !== null));
  return curve(FIRST, toGoal) + curve(LATER[down] || LATER[1], Math.min(toGo, toGoal));
}
/** Expected points of the three things a team can do on fourth down (null = out of reach). */
export function fourthDown(toGo, toGoal, { leg = 0, line = 0 } = {}) {
  const p = clamp01(convertChance(toGo, toGoal) + line), gain = Math.min(toGoal, toGo >= toGoal - 0.5 ? toGo : toGo + 3.5);
  const won = toGoal - gain <= 0 ? 6.95 - AFTER_KICKOFF : curve(FIRST, toGoal - gain);
  const dist = toGoal + KICK_YARDS, q = fieldGoalChance(dist - leg);
  return {
    go: p * won - (1 - p) * curve(FIRST, clamp(100 - toGoal, 1, 99)),
    kick: dist - leg > 68 ? null : q * (3 - AFTER_KICKOFF) - (1 - q) * curve(FIRST, clamp(100 - toGoal - 7.5, 1, 80)),
    punt: toGoal < 33 ? null : -curve(FIRST, clamp(100 - toGoal + puntNet(toGoal), 1, 99)),
  };
}

/**
 * Chance that the team with the ball wins. diff = its score minus theirs, left = seconds of the game left on a
 * sixty-minute scale, ep = expected points of the situation it is in.
 */
export function winChance(diff, left, ep) {
  if (left <= 0) return diff > 0 ? 1 : diff < 0 ? 0 : 0.5;
  // a possession is only worth its points while there is time to finish it
  const time = clamp01(left / 75);
  return sigmoid((diff + 0.88 * ep * time) / (7.87 * Math.sqrt(left / 3600) + 0.98) - 0.036 * time);
}

// ---- the end of a game is about key numbers, not averages --------------------------------------------------
// Count possessions instead of seconds: each one ends in nothing, three or a touchdown. W[k][m] is the chance to win
// for the team about to receive, m points ahead, with k possessions left in the game. Two-point tries are chosen
// inside the table, so it knows that eight down is one score and nine is two.
const TD = 0.225, FG = 0.165, SPAN = 40, DEPTH = 26, PAT = 0.957, TWO = 0.475;
const W = (() => {
  const t = [new Float64Array(2 * SPAN + 1)];
  const at = (row, m) => row[clamp(m, -SPAN, SPAN) + SPAN];
  for (let m = -SPAN; m <= SPAN; m++) t[0][m + SPAN] = m > 0 ? 1 : m < 0 ? 0 : 0.5;
  for (let k = 1; k <= DEPTH; k++) {
    const prev = t[k - 1], row = new Float64Array(2 * SPAN + 1);
    for (let m = -SPAN; m <= SPAN; m++) {
      const them = (x) => 1 - at(prev, -x);
      const td = Math.max(PAT * them(m + 7) + (1 - PAT) * them(m + 6), TWO * them(m + 8) + (1 - TWO) * them(m + 6));
      row[m + SPAN] = TD * td + FG * them(m + 3) + (1 - TD - FG) * them(m);
    }
    t.push(row);
  }
  return t;
})();
/** Chance to win for a team about to receive a kickoff, `diff` ahead with `left` seconds to play. */
export function chainChance(diff, left) {
  // the trailing team hurries, the leading one does not: about 165 seconds a possession early, less at the end
  const k = clamp(left / 165 + (left > 25 ? 0.35 : 0), 0, DEPTH), i = Math.min(DEPTH - 1, Math.floor(k)), f = k - i;
  const m = clamp(diff, -SPAN, SPAN) + SPAN;
  return lerp(W[i][m], W[i + 1][m], f);
}

/** Chance for the team that just scored and kicks off, `diff` ahead: averages early, key numbers late. */
const scored = (diff, left) => {
  const late = clamp01((left - 420) / 900);
  return 1 - lerp(chainChance(-diff, left), winChance(-diff, left, AFTER_KICKOFF), late);
};

/** One or two after a touchdown? diff = lead before the try. Returns the gain in win chance from going for two. */
export function twoPointGain(diff, left, { two = TWO, pat = PAT } = {}) {
  const after = (d) => 1 - chainChance(-d, left);
  return two * after(diff + 2) + (1 - two) * after(diff) - (pat * after(diff + 1) + (1 - pat) * after(diff));
}

/** Win chance of the team on offense for each fourth-down choice. */
export function fourthDownChances(toGo, toGoal, diff, left, opt) {
  const v = fourthDown(toGo, toGoal, opt), out = {};
  const p = clamp01(convertChance(toGo, toGoal) + (opt?.line || 0)), gain = Math.min(toGoal, toGo >= toGoal - 0.5 ? toGo : toGo + 3.5), dist = toGoal + KICK_YARDS - (opt?.leg || 0), q = fieldGoalChance(dist);
  const they = (d, ep, used) => 1 - winChance(-d, Math.max(0, left - used), ep);
  const score = toGoal - gain <= 0;
  out.go = p * (score ? scored(diff + 7, left - 6) : winChance(diff, Math.max(0, left - 8), curve(FIRST, toGoal - gain))) + (1 - p) * they(diff, curve(FIRST, clamp(100 - toGoal, 1, 99)), 6);
  out.kick = v.kick === null ? null : q * (left < 6 ? (diff + 3 > 0 ? 1 : diff + 3 < 0 ? 0 : 0.5) : scored(diff + 3, left - 5)) + (1 - q) * they(diff, curve(FIRST, clamp(100 - toGoal - 7.5, 1, 80)), 5);
  out.punt = v.punt === null ? null : they(diff, curve(FIRST, clamp(100 - toGoal + puntNet(toGoal), 1, 99)), 8);
  return out;
}
