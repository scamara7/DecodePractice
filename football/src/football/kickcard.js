// The card after a kick: what happened, in the fewest words, with the numbers a kicker would ask about.
import { YD, toMph } from '../core/units.js';
import { hypot2 } from '../core/math.js';

const yd = (n) => `${Math.round(Math.abs(n))} yard${Math.round(Math.abs(n)) === 1 ? '' : 's'}`;
/** tone is told from the kicking team's side: 'good' 'bad' 'big' 'info'. */
export function kickCard(g, sp, n, r, ev) {
  const sim = g.sim, p = sim.play, o = p.offTeam, K = sim.players[sp.by], c = r.by >= 0 ? sim.players[r.by] : null, recv = sim.teams[1 - o].city, kick = sim.teams[o].city, gauges = [], G = (label, value, unit, min, max) => gauges.push({ label, value, unit, min, max }), tackler = ev && ev.by >= 0 ? sim.players[ev.by].last : '';
  const back = sp.changed && sp.retBy !== undefined ? sp.retFrom - sp.endA : 0, R = sp.retBy !== undefined ? sim.players[sp.retBy] : null, line = 50 + p.losZ * p.dir / YD;
  const T = n.team === 'A' ? o : 1 - o, at = n.next === 'scrimmage' ? (Math.round(n.spot) === 50 ? 'at midfield' : n.spot > 50 ? `on the ${sim.teams[1 - T].abbr} ${Math.round(100 - n.spot)}` : `on the ${sim.teams[T].abbr} ${Math.round(n.spot)}`) : '';
  const card = (title, detail, tone, team, coach = '') => ({ title, detail, tone, team, gauges, coach });
  if (sp.speed) G('Ball speed', Math.round(toMph(sp.speed)), 'mph', 0, 80);
  if (r.why === 'touchdown') { if (R && back > 0) G('Return', Math.round(back), 'yd', 0, 109); return card('Touchdown', r.turnover ? `${c.last} takes ${sp.blocked ? 'the block' : 'the kick'} back ${yd(sp.blocked ? sp.endA - line : back)}` : sp.fake ? `Fake punt! ${c.last} runs ${yd(sp.endA - line)} with it` : `${c.last} lands on it in the end zone`, 'big', c.team); }
  if (sp.fake) { const F = sim.players[sp.fake].last, y = sp.endA - line; return n.team === 'A' ? card('Fake punt', `${F} takes the snap and runs for ${yd(y)}. First down`, 'big', o, 'It works about once a season. The man in front of the punter had the ball the whole time.') : card('Fake punt stopped', `${F} gets ${y < 0.5 ? 'nothing' : yd(y)}. ${recv} ball ${at}`, 'bad', 1 - o); }
  if (n.score === 'SAFETY') return card('Safety', 'The kicking team is stopped in its own end zone', 'big', 1 - o);
  if (sp.kind === 'fieldgoal' || sp.kind === 'pat') {
    const what = sp.kind === 'pat' ? 'Extra point' : 'Field goal';
    if (sp.blocked) return card('Blocked', `${sim.players[sp.blockBy].last} gets a hand on it`, 'bad', 1 - o, sp.contactAt > 1.45 ? `The kick took ${sp.contactAt.toFixed(2)} seconds. The edge needs about one and a half.` : 'Low kicks get blocked in the middle. A touch less power gives it more height.');
    G('Hang time', +(sp.hang).toFixed(1), 's', 0, 5); G('Snap to kick', +sp.contactAt.toFixed(2), 's', 0, 2.5);
    if (sp.good) return card(`${what} is good`, `${K.last}, ${yd(sp.dist)}${sp.post ? ', in off the post' : ''}`, 'good', o);
    const why = sp.post ? 'It comes back off the post' : sp.short ? 'Short' : sp.missBy !== undefined && sp.missBy > 0 ? `Wide ${sp.missSide} by ${sp.missBy < 0.95 ? 'less than a yard' : yd(sp.missBy / YD)}` : 'Under the bar';
    return card(`${what} is no good`, `${why} from ${yd(sp.dist)}`, 'bad', 1 - o, sp.short ? 'Not enough leg on it. Fill the bar past the white mark.' : Math.abs(sp.strike) > 0.3 ? `The strike was ${sp.strike > 0 ? 'late' : 'early'}, so it went ${sp.missSide || (sp.strike > 0 ? 'right' : 'left')}.` : 'The strike was clean. The wind or the aim took it.');
  }
  if (sp.kind === 'punt') {
    if (sp.blocked) return card('Punt blocked', `${sim.players[sp.blockBy].last} gets there`, 'bad', 1 - o, 'The ball has to be gone in about two seconds.');
    if (!sp.away) return card('Punter tackled', `${tackler || recv} gets to him first`, 'bad', 1 - o);
    G('Hang time', +sp.hang.toFixed(1), 's', 0, 5.5); const gross = (sp.changed ? sp.retFrom : Math.min(100, sp.endA)) - line;
    if (n.turnover === 'MUFF' || n.team === 'A') return card('Muffed', `${sim.players[sp.muffBy]?.last || recv} loses it. ${kick} ball ${at}`, 'big', o);
    if (n.touchback) return card('Touchback', `${yd(gross)} in the air and out the back. ${recv} ball on the 20`, 'bad', o, 'Inside the 45 take something off it, or aim for the sideline.');
    if (sp.fair) return card('Fair catch', `${yd(gross)} from ${K.last}. ${recv} ball ${at}`, 'info', o);
    if (sp.changed) { G('Return', Math.round(back), 'yd', 0, 40); return card(back > 14 ? `${R.last} brings it back ${Math.round(back)}` : `Punt, ${yd(gross)}`, `${R.last} returns it ${yd(back)}${tackler ? `, ${tackler} makes the stop` : ''}`, back > 14 ? 'bad' : 'info', back > 14 ? 1 - o : o); }
    return card(n.spot <= 10 ? `Down on the ${Math.max(1, Math.round(n.spot))}` : `Punt, ${yd(gross)}`, `${recv} ball ${at}`, n.spot <= 12 ? 'good' : 'info', o);
  }
  // kickoffs
  if (sp.kind === 'onside') return n.team === 'A' ? card('They got it', `${kick} recovers the onside kick ${at}`, 'big', o) : card('No luck', `${recv} ball ${at}`, 'bad', 1 - o);
  if (n.foul) return card(n.foul === 'kickShort' ? 'Kick lands short' : 'Kick out of bounds', `${recv} ball ${at}`, 'bad', 1 - o, n.foul === 'kickShort' ? 'It has to reach the 20.' : 'Keep it between the numbers.');
  G('Hang time', +sp.hang.toFixed(1), 's', 0, 5);
  if (n.team === 'A') return card('Kicking team has it', `${kick} ball ${at}`, 'big', o);
  if (n.touchback) return card('Touchback', `${recv} ball ${at}`, 'info', 1 - o);
  if (sp.changed) { if (back > 0.5) G('Return', Math.round(back), 'yd', 0, 100); return card(back >= 32 ? `${R.last} for ${Math.round(back)}` : back > 0.5 ? `Return, ${yd(back)}` : 'No return', `${R.last}${tackler ? `, stopped by ${tackler}` : ''}. ${recv} ball ${at}`, back >= 32 ? 'bad' : 'info', 1 - o); }
  void hypot2; return card('Kickoff', `${recv} ball ${at}`, 'info', 1 - o);
}
