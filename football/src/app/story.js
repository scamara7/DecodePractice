// The page after a game, as a newspaper would put it: one headline, the man who decided it, three numbers and the play worth
// seeing again. Everything in it comes from the books of this one game (src/football/stats.js).
import { playerOfGame } from './airtime.js';
import { thousands } from '../core/units.js';

const R = Math.round, left = (s) => (s < 1 ? 'on the last play' : `with ${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')} left`);

/** How the score came about, seen by a team: how far it was behind at worst, and the score that put it ahead for good. */
function course(scores, t) {
  let down = 0, ahead = null, was = 0;
  for (const x of scores) { const d = x.score[t] - x.score[1 - t]; down = Math.max(down, -d); if (d > 0 && was <= 0) ahead = x; was = d; }
  return { down, ahead };
}
/** In as few words as there are. */
export function headline(g, city) {
  const [h, a] = g.score; if (h === a) return `${h} all. Nobody wins it.`;
  const W = h > a ? 0 : 1, by = Math.abs(h - a), all = g.box.scores || [], { down, ahead } = course(all, W), last = all[all.length - 1];
  if (g.quarter > 4) return `${city(W)} wins it in overtime`;
  if (ahead && ahead.q === 4 && ahead.clock < 60) return `${city(W)} wins it ${left(ahead.clock)}`;
  if (down >= 8) return `Down ${down}, ${city(W)} comes back`;
  if (!g.score[1 - W]) return `${city(1 - W)} never scores`;
  if (by >= 17) return `${city(W)} runs away with it`;
  return by <= 8 && last && last.q === 4 && last.team !== W ? `${city(W)} holds on` : `${city(W)} wins by ${by}`;
}

/** Three numbers a person tells his friends: how much ground, the longest run or catch, the hardest hit. [value, what, whose] */
function figures(sim, t) {
  const g = sim.game, b = g.box, city = (i) => sim.teams[i].city, yards = (i) => R(b.team[i].passYds + b.team[i].rushYds - b.team[i].sackYds), name = (s) => s.slice(s.indexOf('. ') + 2), out = [[yards(t), 'yards', `${city(1 - t)} ${yards(1 - t)}`]]; let far = null;
  for (const r of b.players.values()) if (r.team === t) for (const [k, what] of [['rushLong', 'yard run'], ['recLong', 'yard catch']]) if (r[k] >= 1 && r[k] > (far ? far.v : 0)) far = { v: r[k], what, who: name(r.name) };
  if (far) out.push([R(far.v), far.what, far.who]);
  if (b.best.hit?.lb) out.push([thousands(b.best.hit.lb), 'pound hit', b.best.hit.who]);
  return out;
}

/** { over, title, won: true | false | null, star: { team, num, last, line, ball }, figures, film: its id or null } */
export function storyOf(sim, films = []) {
  const g = sim.game, u = sim.settings.user, d = u === null ? 0 : g.score[u] - g.score[1 - u], won = u === null || !d ? null : d > 0, man = playerOfGame(sim, won === false ? u : undefined); // whoever lost sees his own best man
  let best = null; for (const f of films) if (!best || f.worth > best.worth) best = f;
  return {
    quick: !!sim.settings.quick, over: g.quarter > 4 ? 'Final, overtime' : 'Final', title: headline(g, (t) => sim.teams[t].city), won, figures: figures(sim, u ?? (g.score[0] >= g.score[1] ? 0 : 1)),
    star: man && man.line ? { team: man.team, num: man.num, last: man.last, line: man.line, ball: !/tackle|sack|broken|^\d+ interception/.test(man.line) } : null,
    film: best ? best.id : null, // the play worth seeing again
  };
}
