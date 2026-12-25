// The numbers a broadcast puts on screen: a man's line so far, what the drive was, who decided the game.
import { rowOf } from '../football/stats.js';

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

/** A lower third for a man on the field. */
export function lower(sim, id, lead) {
  const e = sim.players[id]; if (!e) return null; const r = rowOf(sim.game.box, e), t = sim.teams[e.team];
  return { type: 'lower', team: e.team, num: e.num, name: `${e.first} ${e.last}`, sub: `${POS[e.pos] || e.pos}, ${t.city || t.name}`, line: lineOf(r, lead) };
}
const POS = { QB: 'Quarterback', HB: 'Running back', FB: 'Fullback', WR: 'Receiver', TE: 'Tight end', T: 'Tackle', G: 'Guard', C: 'Center', DE: 'Defensive end', DT: 'Defensive tackle', OLB: 'Linebacker', MLB: 'Linebacker', CB: 'Cornerback', FS: 'Safety', SS: 'Safety', K: 'Kicker', P: 'Punter' };

const END = { TD: 'Touchdown', 'DEF TD': 'Returned for a touchdown', FG: 'Field goal', MISS: 'Missed field goal', PUNT: 'Punt', INT: 'Intercepted', FUM: 'Fumble', DOWNS: 'Stopped on fourth down', SAFETY: 'Safety' };
/** The drive that just ended. */
export function driveSummary(sim, d) {
  if (!d || !d.plays || !END[d.result]) return null; const t = sim.teams[d.team];
  return { type: 'strip', team: d.team, title: END[d.result], line: `${t.city || t.name}: ${n(d.plays, 'play')}, ${n(R(d.yards), 'yard')}` };
}
const Q = ['', 'first quarter', 'first half', 'third quarter', 'fourth quarter'];
export function quarterBreak(sim, q) {
  const [a, b] = sim.game.score, [h, v] = sim.teams, name = (t) => t.city || t.name; if (!Q[q] || q > 3) return null;
  return { type: 'strip', team: a >= b ? 0 : 1, title: `End of the ${Q[q]}`, line: a === b ? `${a} all` : a > b ? `${name(h)} ${a}, ${name(v)} ${b}` : `${name(v)} ${b}, ${name(h)} ${a}` };
}

/** Who decided the game: yards, scores and plays on defense on one scale, a little extra for winning. */
export function playerOfGame(sim) {
  const g = sim.game, win = g.score[0] > g.score[1] ? 0 : g.score[1] > g.score[0] ? 1 : -1; let best = null, top = -1;
  for (const r of g.box.players.values()) {
    const v = r.passYds * 0.045 + r.passTD * 4 - r.int * 3.5 - r.sacked * 0.6 + r.rushYds * 0.1 + r.rushTD * 5 + r.recYds * 0.1 + r.recTD * 5 + r.rec * 0.4 + r.tkl * 0.8 + r.sack * 3.5 + r.tfl + r.pick * 6 + r.pd * 1.5 + r.ff * 4 + (r.team === win ? 4 : 0);
    if (v > top) { top = v; best = r; }
  }
  if (!best) return null; const v = { pass: best.passYds * 0.045 + best.passTD * 4, run: best.rushYds * 0.1 + best.rushTD * 5, catch: best.recYds * 0.1 + best.recTD * 5, def: best.tkl * 0.8 + best.sack * 3.5 + best.pick * 6 }, lead = Object.keys(v).sort((a, b) => v[b] - v[a])[0];
  return { type: 'lower', team: best.team, num: best.num, name: best.name, sub: 'Player of the game', line: lineOf(best, lead) };
}
