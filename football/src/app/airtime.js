// The numbers a broadcast puts on screen: a man's line so far, what the drive was, who decided the game.
import { rowOf } from '../football/stats.js';
import { decider } from '../football/ai/after.js';
import { overall } from '../football/roster.js';

const n = (v, one, many = one + 's') => `${v} ${v === 1 ? one : many}`, R = Math.round;

/** One man's afternoon in one line, led by what he does. '' when he has done nothing yet. */
export function lineOf(r, lead = '') {
  const L = [];
  if (r.att) L.push(['pass', `${r.cmp} of ${r.att}, ${n(R(r.passYds), 'yard')}${r.passTD ? `, ${n(r.passTD, 'touchdown')}` : ''}${r.int ? `, ${n(r.int, 'interception')}` : ''}`]);
  if (r.car) L.push(['run', `${n(r.car, 'carry', 'carries')}, ${n(R(r.rushYds), 'yard')}${r.rushTD ? `, ${n(r.rushTD, 'touchdown')}` : ''}`]);
  if (r.rec) L.push(['catch', `${n(r.rec, 'catch', 'catches')}, ${n(R(r.recYds), 'yard')}${r.recTD ? `, ${n(r.recTD, 'touchdown')}` : ''}`]);
  if (r.tkl || r.sack || r.pick || r.pd) L.push(['def', [r.tkl && n(r.tkl, 'tackle'), r.sack && n(r.sack, 'sack'), r.pick && n(r.pick, 'interception'), !r.pick && r.pd && `${n(r.pd, 'pass', 'passes')} broken up`].filter(Boolean).slice(0, 3).join(', ')]);
  const i = L.findIndex((x) => x[0] === lead); return (L[i >= 0 ? i : 0] || ['', ''])[1];
}

/** The same as two or three large figures with a word under each. */
export function cellsOf(r, lead = '') {
  const L = [], w = (v, one, many = one + 's') => [v, v === 1 ? one : many];
  if (r.att) L.push(['pass', [`${r.cmp}/${r.att}`, 'passes'], w(R(r.passYds), 'yard'), r.passTD ? w(r.passTD, 'touchdown') : r.int ? w(r.int, 'interception') : null]);
  if (r.car) L.push(['run', w(r.car, 'carry', 'carries'), w(R(r.rushYds), 'yard'), r.rushTD && w(r.rushTD, 'touchdown')]);
  if (r.rec) L.push(['catch', w(r.rec, 'catch', 'catches'), w(R(r.recYds), 'yard'), r.recTD && w(r.recTD, 'touchdown')]);
  if (r.tkl || r.sack || r.pick || r.pd) L.push(['def', r.tkl && w(r.tkl, 'tackle'), r.sack && w(r.sack, 'sack'), r.pick ? w(r.pick, 'interception') : r.pd && [r.pd, 'broken up']]);
  const i = L.findIndex((x) => x[0] === lead); return (L[i >= 0 ? i : 0] || ['']).slice(1).filter(Boolean);
}

/** A lower third for a man on the field: what he has done today, or how good he is while there is nothing to tell yet. */
export function lower(sim, id, lead) {
  const e = sim.players[id]; if (!e) return null; const r = rowOf(sim.game.box, e), t = sim.teams[e.team], cells = cellsOf(r, lead);
  return { type: 'lower', team: e.team, num: e.num, first: e.first, last: e.last, name: `${e.first} ${e.last}`, sub: `${POS[e.pos] || e.pos}, ${t.city || t.name}`, line: lineOf(r, lead), cells: cells.length ? cells : [[R(overall(e.entry)), 'overall']] };
}
const POS = { QB: 'Quarterback', HB: 'Running back', FB: 'Fullback', WR: 'Receiver', TE: 'Tight end', T: 'Tackle', G: 'Guard', C: 'Center', DE: 'Defensive end', DT: 'Defensive tackle', OLB: 'Linebacker', MLB: 'Linebacker', CB: 'Cornerback', FS: 'Safety', SS: 'Safety', K: 'Kicker', P: 'Punter' };

const END = { TD: 'Touchdown', 'DEF TD': 'Returned for a touchdown', FG: 'Field goal', MISS: 'Missed field goal', PUNT: 'Punt', INT: 'Intercepted', FUM: 'Fumble', DOWNS: 'Stopped on fourth down', SAFETY: 'Safety' };
/** The drive that just ended. */
export function driveSummary(sim, d) {
  if (!d || !d.plays || !END[d.result]) return null; const t = sim.teams[d.team];
  return { type: 'strip', team: d.team, title: END[d.result], line: `${t.city || t.name}: ${n(d.plays, 'play')}, ${R(d.yards) < 0 ? `lost ${-R(d.yards)}` : n(R(d.yards), 'yard')}` };
}
const Q = ['', 'first quarter', 'first half', 'third quarter', 'fourth quarter'];
export function quarterBreak(sim, q) {
  const [a, b] = sim.game.score, [h, v] = sim.teams, name = (t) => t.city || t.name; if (!Q[q] || q > 3) return null;
  return { type: 'strip', team: a >= b ? 0 : 1, title: `End of the ${Q[q]}`, line: a === b ? `${a} all` : a > b ? `${name(h)} ${a}, ${name(v)} ${b}` : `${name(v)} ${b}, ${name(h)} ${a}` };
}

const full = (sim, r) => { const m = sim.rosters[r.team].men.find((q) => q.num === r.num); return m ? `${m.first} ${m.last}` : r.name; };
/** The lower third for the man who decided it, or for the best of one team. */
export function playerOfGame(sim, team) {
  const best = decider(sim.game, team); if (!best) return null;
  const v = { pass: best.passYds * 0.045 + best.passTD * 4, run: best.rushYds * 0.1 + best.rushTD * 5, catch: best.recYds * 0.1 + best.recTD * 5, def: best.tkl * 0.8 + best.sack * 3.5 + best.pick * 6 }, lead = Object.keys(v).sort((a, b) => v[b] - v[a])[0];
  const m = sim.rosters[best.team].men.find((q) => q.num === best.num); return { type: 'lower', team: best.team, num: best.num, first: m?.first, last: m?.last, name: full(sim, best), sub: 'Player of the game', line: lineOf(best, lead), cells: cellsOf(best, lead) };
}
/** The better men a team has on the field, best first: the ball carriers, the passer and the men who chase them. */
export function starsOf(sim, team, count) {
  return sim.players.filter((e) => e.team === team && e.onField && /^(QB|HB|WR|TE|CB|MLB|OLB|FS|SS|DE)$/.test(e.pos)).sort((a, b) => overall(b.entry) - overall(a.entry)).slice(0, count);
}
/** The best man of the half in one sentence, for the halftime card. */
export function leaders(sim) {
  let best = null, top = 0; for (const r of sim.game.box.players.values()) { const v = r.passYds * 0.45 + r.passTD * 15 + r.rushYds + r.rushTD * 20 + r.recYds + r.recTD * 20 + r.sack * 25 + r.pick * 30; if (v > top) { top = v; best = r; } }
  return best ? `${full(sim, best)}, ${sim.teams[best.team].city}: ${lineOf(best, best.passYds > best.rushYds ? 'pass' : best.rushYds > best.recYds ? 'run' : 'catch')}.` : '';
}
