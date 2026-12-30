// The voice in the headset: which calls fit the moment and why, what just happened, and what to learn from it.
// Everything it says comes from what the simulation really did; nothing here changes the game.
import { OFFENSE, DEFENSE, OFF, DEF } from '../football/playbook/index.js';
import { YD, toMph, toLb } from '../core/units.js';
import { speedOf } from '../sim/player.js';
import { playCard, callCard } from './cards.js';
import { routeTitle } from './hud.js';
import { lineOf } from './airtime.js';
import { rowOf } from '../football/stats.js';

const groupsOf = (list) => { const m = new Map(); for (const p of list) { if (!m.has(p.group)) m.set(p.group, []); m.get(p.group).push(p); } return [...m].map(([name, plays]) => ({ name, plays })); };
export const offenseGroups = () => groupsOf(OFFENSE).map((g) => ({ name: g.name, plays: g.plays.map(playCard) }));
export const defenseGroups = () => groupsOf(DEFENSE).map((g) => ({ name: g.name, plays: g.plays.map((c) => callCard(c)) }));

const yards = (n) => `${Math.max(1, Math.round(Math.abs(n)))} yard${Math.round(Math.abs(n)) === 1 ? '' : 's'}`;
const NTH = ['', 'first', 'second', 'third', 'fourth'];

/** What the last plays with this team on offense have shown: how the defense answered and what the offense likes. */
function habits(g, side) {
  const out = { n: 0, man: 0, two: 0, one: 0, blitz: 0, run: 0, deep: 0, short: 0, runs: 0, gain: 0, sacks: 0, last: null };
  for (const r of g.box.plays.filter((x) => x.kind !== 'special' && x.def && (x.team ?? 0) === side).slice(-12)) {
    const c = DEF[r.def]; out.n++; out.last = r; if (c) { if (c.group === 'Man' || c.id === 'zero') out.man++; if (c.shell === 2) out.two++; else out.one++; if (c.group === 'Pressure') out.blitz++; }
    if (r.kind === 'run') { out.run++; out.runs++; out.gain += r.yards; } if (r.res === 'sack') out.sacks++; if ((r.air ?? 0) > 16) out.deep++; else if (r.air !== undefined && r.air < 6) out.short++;
  }
  return out;
}

/** Up to three calls worth making now, each with its reason. What is special about the moment comes first. */
export function suggest(sim, side) {
  const g = sim.game, long = g.toGoYards(), red = g.yardsToGoal(), out = [], h = habits(g, g.possession), often = (k) => h.n > 3 && h[k] / h.n, lead = g.score[g.possession] - g.score[1 - g.possession], late = (g.quarter === 2 || g.quarter >= 4) && g.clock < 120, name = sim.teams[1 - g.possession]?.city;
  const add = (id, why) => { if ((side === 'O' ? OFF : DEF)[id] && !out.some((x) => x.id === id) && out.length < 3) out.push({ id, why }); };
  /** One of several that fit, a different one from play to play. */
  const one = (...list) => { for (let i = 0; i < list.length; i++) { const [id, why] = list[(g.playNo + i) % list.length]; if (!out.some((x) => x.id === id)) return add(id, why); } };
  if (side === 'O') {
    if (long <= 1.3) add('sneak', 'One yard. Get low behind the center and push.');
    if (red <= 3) { add('glpower', `Goal to go from the ${Math.max(1, Math.round(red))}. Three tight ends, a fullback and a guard who comes round.`); add('glflat', 'Everybody has to stop the run here. The fullback runs right past them.'); add('dive', 'Pads down, straight ahead.'); }
    else if (red <= 9) one(['spacing', 'Not much field left behind them. Three men close together, one defender in between.'], ['whip', 'He goes in with the traffic and comes back out. There is no safety to help so close to the goal line.'], ['smash', 'The corner of the end zone is the one place nobody can help.']);
    if (g.quarter >= 4 && g.clock < 240 && lead > 0) { add('duo', 'You are ahead. Every run takes forty seconds off the clock.'); add('powero', 'Follow the guard, stay in bounds, go down with the ball.'); }
    else if (late && lead <= 0 && red > 9) { add('deepouts', 'Catch it, turn, step out. The clock stops at the sideline.'); add('hitches', 'If the corners play off, take the free yards and get up to the line.'); add('verts', 'They have to cover the whole field. Four men going deep.'); }
    if (long <= 3 && red > 3) one(['duo', `${yards(long)} to get. Two double teams push the pile forward.`], ['powero', `${yards(long)} to get. Pull the guard and follow him.`], ['iso', 'The fullback takes the linebacker, you take the yards.']);
    if (g.down === 2 && long <= 4 && red > 25) one(['papost', 'Second and short is a free shot. Miss, and you still have third down.'], ['sluggo', 'Second and short is a free shot. He has seen the slant all day.'], ['leak', 'They expect a run. Somebody they forget slips out of the back door.']);
    if (g.down >= 3 && long > 7) { one(['dagger', `${yards(long)} to go: the dig breaks open right at the marker.`], ['levels', 'Two men cross in front of the same linebacker, one of them past the marker.'], ['flood', 'Three receivers at three depths on one side. One of them is past the marker.']); one(['rbscreen', 'They will rush hard. Let them, and drop the ball over their heads.'], ['mills', 'The safety has to choose: the dig in front of him or the post behind him.'], ['draw', 'Everybody expects a pass. Let the rush run past you.']); if (long > 13) add('verts', 'Send four deep and make the safety choose.'); }
    else if (g.down >= 3 && long > 1.3) one(['stick', 'Short and safe: three men open inside six yards.'], ['mesh', `${yards(long)} to go. Two men cross under everybody and run away from their defenders.`], ['choice', 'The tight end goes wherever his man is not.'], ['slantflat', 'One defender, two throws.']);
    if (often('blitz') > 0.3) one(['slantflat', 'They keep blitzing. Get it out before the rush arrives.'], ['tunnel', 'They keep blitzing. Throw it behind them and let the line run in front.'], ['rbscreen', 'They keep blitzing. The harder they come, the more grass there is behind them.']);
    if (often('man') > 0.45) one(['mesh', `${name} keeps playing man. Make them run through traffic.`], ['whip', `${name} keeps playing man. In, and out again.`], ['texas', 'Man again and again. The back against a linebacker is a match you win.']);
    if (h.runs > 2 && h.gain / h.runs > 3.4 && red > 5) one(['zread', 'Their end chases every run from behind. Leave him alone and read him.'], ['rpoglance', 'Their linebackers step up at the first sign of a run. Throw it where they were.'], ['rpobubble', 'Make the man over the slot choose: the run or the bubble.']);
    if (h.runs > 3 && h.gain / h.runs > 4.4) one(['padig', `Your runs gain ${(h.gain / h.runs).toFixed(1)} a try, so the linebackers step up. Throw it behind them.`], ['paboot', `Your runs gain ${(h.gain / h.runs).toFixed(1)} a try. Show it again and roll out the other way.`], ['pacross', 'They are looking for the run. The tight end crosses behind their backs.']);
    if (often('two') > 0.55) one(['izr', 'Two safeties deep again, so there is one man less near the line. Run at it.'], ['smash', 'Two deep leaves the corner alone. Put two men on him.'], ['dagger', 'Two deep again. The seam pulls one of them away, the dig comes in behind.']);
    if (often('one') > 0.65) one(['verts', 'One safety in the middle and two men up the seams. He cannot cover both.'], ['flood', 'One corner has the whole side deep. Send three men into it.'], ['curlflat', 'One defender between the curl and the flat. Throw the one he leaves.']);
    if (h.last && h.last.kind === 'run' && h.last.yards > 6 && OFF[h.last.off] && red > 5) add(h.last.off, `${OFF[h.last.off].name} just went for ${Math.round(h.last.yards)}. Make them stop it.`);
    const run = [['ozr', 'Stretch them sideways and look for one cut.'], ['izr', 'Keep it on schedule. Four yards here makes everything easier.'], ['counter', 'One step the wrong way moves the linebackers. Then follow the guard.'], ['split', 'The tight end comes across and hits the end. Look for the cutback behind him.'], ['stretch', 'Three receivers wide, five men left to block. Get to the edge.'], ['zread', 'Nobody blocks the end. He comes: keep it. He waits: hand it off.'], ['toss', 'Out into space at once, before they can close it.']];
    const easy = [['curlflat', 'On time and in rhythm: one defender, two throws.'], ['bubble', 'Count the men over your trips. Two blockers for two defenders is a yes.'], ['stick', 'An easy throw to get back on schedule.'], ['rpobubble', 'A run and a throw in one. The man over the slot can only stop one of them.'], ['paboot', 'Everybody runs right, you come out left with three men in front of you.'], ['drive', 'The shallow cross moves the linebackers, the dig comes in behind.'], ['dslant', 'The inside slant drags a man with it. The outside one runs into the space.']];
    if (g.down === 1 || long <= 5) { one(...run); one(...easy); one(['ycross', 'The tight end goes all the way across, over the linebackers and under the safeties.'], ['padig', 'Show the run, throw behind it.'], ['scissors', 'A post and a corner cross in front of the same safety.']); } else { one(...easy); one(...run); one(['levels', 'One man short, one behind him. Throw the one the linebacker leaves.'], ['smash', 'High and low on the same corner.'], ['mesh', 'Crossers beat man and settle against zone.']); }
    one(...easy); one(...run);
  } else {
    if (red <= 2.5) { add('goal', `${Math.max(1, Math.round(red))} to defend. Five big men up front, everybody close.`); add('zero', 'Everybody comes. He has one second to find somebody.'); add('mike', 'The middle linebacker shoots the gap before the pile forms.'); }
    if (late && g.quarter >= 4 && lead < 0 && red > 30) { if (lead < -3 || g.clock < 25) add('prevent', 'They need a touchdown. Let them have the short ones and tackle in bounds.'); add('drop8', 'Eight men in the windows. Make him wait, and the clock runs.'); }
    if (g.down >= 3 && long > 7) { one(['c4', `They need ${yards(long)}. Four deep, everything in front of you.`], ['tampa2', 'The linebacker runs deep down the middle, so nothing is open at the marker.'], ['c2man', 'Trail everybody underneath, two safeties over the top.']); one(['creep', 'It looks like a blitz and only four come. He throws hot into eight men.'], ['fire3', 'Five rush and there are still three deep. He has to throw it short.'], ['blitz1', 'Make him throw before anyone reaches the marker.'], ['drop8', 'Three rush, eight wait. He has time and nobody to throw to.']); }
    if (long <= 2.5 && red > 2.5) { add('c1', `${yards(long)} to go. Everyone up, everyone has a man.`); one(['mike', 'Straight through the middle and hit it in the backfield.'], ['blitz1', 'Bring the extra man and hit it in the backfield.'], ['c3sky', 'Eight near the line, three on top.']); }
    if (often('run') > 0.55) one(['c3sky', 'They want to run. Drop the safety into the box.'], ['mike', 'They want to run. Meet it in the backfield.'], ['c1', 'They want to run. Play man and use every body near the line.']);
    if (often('deep') > 0.25) one(['c4', 'They keep taking shots. Four men deep.'], ['c6', 'They keep taking shots. Match them on the strong side, squat on the other.'], ['tampa2', 'They keep throwing deep. Close the middle too.']);
    if (often('short') > 0.55) one(['palms', 'They live on the quick throw outside. Let the corner jump it.'], ['c2', 'They live on short throws. Corners sit on them.'], ['c1', 'They live on short throws. Tight man takes the free ones away.']);
    if (h.last && h.last.kind === 'pass' && h.last.yards > 15) add('c6', 'That was too easy. Make him find out first which half is which.');
    if (g.down === 1) { one(['c3sky', 'Sound against run and pass. Watch the seams.'], ['c4', 'Safeties read number two and carry him if he goes.'], ['c1', 'Take away the easy throw and make him beat a man.'], ['c6', 'Quarters to the strong side, Cover 2 to the other.']); one(['c3buzz', 'Show two deep, then drop one into the throwing lane.'], ['fire3', 'First down is when they expect it least.'], ['palms', 'It looks like Quarters until the slot runs outside.']); }
    if (g.down === 2) { one(['c3buzz', 'Show two deep, then drop one into the throwing lane.'], ['c2', 'Corners sit on the quick throws outside.'], ['creep', 'Four rush, but not the four he counted.']); one(['c1', 'Tight on everyone, one safety deep.'], ['c4', 'Nothing over the top.'], ['mike', 'Get there before he is ready.']); }
    add('c3sky', 'Three deep, four underneath. Hard to beat for free.'); add('c4', 'Nothing over the top.'); add('c2', 'Take the flats away.');
  }
  return out;
}

/** The call sheet for the side the user plays, or null. */
export function playSheet(sim) {
  const g = sim.game, user = sim.settings.user; if (user === null || g.phase !== 'playcall') return null;
  const side = g.possession === user ? 'O' : 'D'; if (g.call[side === 'O' ? 'off' : 'def']) return null;
  const long = g.toGoYards(), goal = Math.abs(g.first) >= 45.7;
  const groups = side === 'O' ? offenseGroups() : defenseGroups();
  const kicks = side === 'O' && g.kicks ? g.kicks() : [];
  if (kicks.length) groups.unshift({ name: g.down === 4 ? 'Kick' : 'Clock', plays: kicks.map((k) => ({ id: k.id, name: k.name, formation: k.note, personnel: '', group: 'Kick', type: 'kick', note: k.note, why: k.why, players: k.players || {} })) });
  const pick = kicks.length ? [...kicks.filter((k) => k.best).map((k) => ({ id: k.id, why: k.why })), ...suggest(sim, side)].slice(0, 3) : suggest(sim, side);
  return { side, groups, suggested: pick, flip: false, title: `${NTH[g.down][0].toUpperCase()}${NTH[g.down].slice(1)} and ${goal ? 'goal' : Math.max(1, Math.round(long))}` };
}

// ---- after the whistle --------------------------------------------------------------------------------------------
const nameOf = (e) => (e ? e.last : '');

/** The card shown between plays. facts = what the session wrote down while the play ran. */
export function resultCard(sim, facts) {
  const g = sim.game, r = g.result, play = sim.play, user = sim.settings.user; if (!r) return null;
  const by = r.by >= 0 ? sim.players[r.by] : null, off = play.offTeam, y = r.yards, mineO = user === off, neutral = user === null, th = r.thrown, to = th && th.to >= 0 ? sim.players[th.to] : null, qb = sim.players[play.qb];
  const good = (v) => (neutral ? 'info' : v === mineO ? 'good' : 'bad'), gauges = [], G = (label, value, unit, min, max) => gauges.push({ label, value, unit, min, max });
  let title = '', detail = '', tone = 'info', team = off, coach = '', yd = y;
  if (r.kick) { title = r.kick.title; detail = r.kick.detail; tone = r.kick.tone === 'big' || r.kick.tone === 'flag' ? r.kick.tone : r.kick.tone === 'good' ? good(true) : r.kick.tone === 'bad' ? good(false) : 'info'; yd = undefined; if (r.kick.gauges) gauges.push(...r.kick.gauges); return { title, detail, tone, team: r.kick.team ?? off, gauges, coach: r.kick.coach || '' }; }
  if (play.quick) return play.quick === 'kneel' ? { title: 'He takes a knee', detail: g.clock > 0 ? 'The clock keeps running' : 'That is the half', tone: 'info', team: off, gauges, coach: '' } : { title: 'Spiked', detail: 'The clock stops', tone: 'info', team: off, gauges, coach: '' };
  if (r.why === 'touchdown') { title = 'Touchdown'; tone = 'big'; team = by ? by.team : off; detail = r.turnover ? `${nameOf(by)} takes it all the way back` : th ? `${nameOf(qb)} to ${nameOf(by)}, ${yards(y)}` : `${nameOf(by)}, ${yards(y)}`; }
  else if (r.why === 'safety') { title = 'Safety'; tone = 'big'; team = 1 - off; detail = `${nameOf(by)} goes down in his own end zone`; }
  else if (r.turnover) { title = r.fumble || !th ? 'Fumble' : 'Intercepted'; tone = 'big'; team = by ? by.team : 1 - off; detail = `${nameOf(by)} has it for ${sim.teams[team].city}`; yd = undefined; }
  else if (r.why === 'incomplete') { title = th && th.away ? 'Thrown away' : facts.drop ? 'Dropped' : facts.breakup >= 0 ? 'Broken up' : 'Incomplete'; detail = th && th.away ? 'No sack, no gain' : facts.breakup >= 0 ? `${nameOf(sim.players[facts.breakup])} gets a hand in, intended for ${nameOf(to)}` : `Intended for ${nameOf(to)}`; tone = good(false); yd = undefined; }
  else if (facts.sack) { title = 'Sack'; detail = `${nameOf(sim.players[facts.sack.by])} brings down ${nameOf(qb)}`; tone = good(false); }
  else if (th) { title = r.first ? 'First down' : `Complete to ${nameOf(by)}`; detail = `${nameOf(qb)} to ${nameOf(by)} on the ${routeTitle(by?.ai.routeName).toLowerCase() || 'route'}`; tone = good(y > 0 && (r.first || y >= 4)); }
  else { title = r.first ? 'First down' : y < 0.5 ? 'Stopped' : `${nameOf(by)} for ${Math.round(y)}`; detail = `${play.off.name}${facts.tackle !== undefined && facts.tackle >= 0 ? `, tackled by ${nameOf(sim.players[facts.tackle])}` : ''}`; tone = good(r.first || y >= 4); }
  if (th && !th.away && th.sep !== undefined) G('Separation', +th.sep.toFixed(1), 'yd', 0, 6);
  if (th && !th.away && facts.mph) G('Ball speed', Math.round(facts.mph), 'mph', 0, 65);
  if (th && !th.away) G('Time to throw', +th.t.toFixed(1), 's', 0, 5);
  if (!th && facts.top > 4) G('Top speed', +facts.top.toFixed(1), 'mph', 0, 23);
  if (facts.hit > 120 && gauges.length < 3) G('Hit force', Math.round(facts.force).toLocaleString('en-US'), 'lb', 0, 2400);
  if (!th && facts.contactAt !== undefined && y > 0 && gauges.length < 3) G('After contact', +Math.max(0, y - facts.contactAt).toFixed(1), 'yd', 0, Math.max(6, y));
  if (r.note) detail += `. ${r.note}`;
  coach = explain(sim, r, facts, to);
  const star = facts.sack ? sim.players[facts.sack.by] : by || (facts.breakup >= 0 ? sim.players[facts.breakup] : null), row = star ? rowOf(g.box, star) : null, line = row ? lineOf(row, star.side === 'D' || r.turnover ? 'def' : th ? 'catch' : 'run') : '';
  return { title, detail, tone, yards: yd, team, gauges, coach, again: again(sim), who: line ? { team: star.team, num: star.num, name: star.last, line } : null, star: star ? star.id : -1 };
}

/** The same call once more, when the same men line up again: on offense that is a no-huddle, on defense it saves a look at the sheet. */
function again(sim) {
  const g = sim.game, n = g.up, P = sim.play, user = sim.settings.user; if (!n || user === null || sim.settings.practice || n.next !== 'scrimmage' || n.t !== P.offTeam || n.fresh || n.down > 3 || g.clock <= 0 || g.trying !== null || P.special || P.quick || !P.off || !P.def) return null;
  return user === P.offTeam ? { id: P.off.id, flip: !!P.flip, label: 'No huddle', side: 'O' } : { id: P.def.id, flip: false, label: 'Same call', side: 'D' };
}

/** One sentence: why it worked or did not. */
function explain(sim, r, f, to) {
  const play = sim.play, call = play.def, off = play.off, th = r.thrown; if (!call || !off) return '';
  const O = off.option, K = O && play.key >= 0 ? sim.players[play.key] : null; if (K) { // he read one man: was it the right answer?
    const came = K.ai.crash, who = `${K.num} ${nameOf(K)}`;
    if (play.kept !== undefined) return came ? `${who} ran after the back, so the way round him was free. Right read.` : `${who} had waited for that. When he stays outside, the back is the one to have it.`;
    if (play.pulled !== undefined) return came ? `${who} stepped up for the run and left the window behind him. Right read.` : `${who} had stayed where he was. Then the run is the better half of the play.`;
    return came ? `${who} went for the back. Next time ${O.keep ? 'pull it out and go where he came from' : 'throw it over his head'}.` : `${who} waited for the quarterback, so the back had one man less to beat.`;
  }
  const zone = call.group !== 'Man' && call.group !== 'Pressure';
  if (th && !th.away) {
    const open = (play.reads || []).map((id) => ({ id, o: f.openAtThrow?.get(id) })).filter((x) => x.o).sort((a, b) => b.o.open - a.o.open), best = open[0], mine = th.to >= 0 ? f.openAtThrow?.get(th.to) : null;
    if (r.turnover && th.sep > 2.4 && f.stare <= 1.3) return `${nameOf(to)} was open when the ball left. ${nameOf(sim.players[r.by])} read the throw and got there first.`;
    if (r.turnover) return f.stare > 1.3 ? `He looked at ${nameOf(to)} for ${f.stare.toFixed(1)} seconds before the throw. The defense read his eyes.` : `${call.name} had ${nameOf(to)} covered: ${th.sep !== undefined ? th.sep.toFixed(1) : 'under two'} yards of space when the ball left his hand.`;
    const won = r.why === 'touchdown' || r.first || r.yards >= 6; // it worked: then say why, not what else there was
    const C = f.cleared, under = C && (!won && mine && best && best.id !== th.to && best.id !== C.by && best.o.open - mine.open > 0.3 ? best : mine && mine.sep > 2 ? { id: th.to, o: mine } : null), U = under && sim.players[under.id]; // the deep man is never there to catch it: say what he did for the others
    if (U && C) return `${call.name}: ${nameOf(sim.players[C.by])} went deep and took ${sim.players[C.took].num} with him. The ${routeTitle(U.ai.routeName).toLowerCase() || 'man'} under it ${under.o.sep > 9 ? 'had nobody near' : `${under.id === th.to ? 'had' : 'was open:'} ${under.o.sep.toFixed(1)} yards of space`}.`;
    if (!won && mine && best && best.id !== th.to && best.o.open - mine.open > 0.3) return `${nameOf(sim.players[best.id])} was the open man: ${best.o.sep.toFixed(1)} yards of space${sim.players[best.id].ai.routeName ? ` on the ${routeTitle(sim.players[best.id].ai.routeName).toLowerCase()}` : ''}.`;
    if (!won && f.pressure > 0.75) return 'The rush got there first. Look for the quicker route or keep the back in to block.';
    if (r.why !== 'incomplete') return zone ? `Good window in ${call.name}: ${off.tip}` : `${nameOf(to)} beat his man against ${call.name}.`;
    return th.sep !== undefined && th.sep < 1.5 ? `Only ${th.sep.toFixed(1)} yards of space against ${call.name}. ${off.tip}` : `The space was there against ${call.name}. The throw has to be on time.`;
  }
  if (f.sack) return play.t > 3.4 ? `${play.t.toFixed(1)} seconds is a long time back there. The first read has to be decided by two and a half.` : call.group === 'Pressure' ? `${call.name} brought more than the line could block. Throw to where the extra man came from.` : 'Somebody lost his block early. Change the protection or get the ball out faster.';
  if (off.kind === 'run') {
    if (r.yards >= 8) return `${off.tip}`;
    if (r.yards < 1) return f.contactAt !== undefined && f.contactAt < 0 ? 'Hit behind the line. The defense had more men there than you had blockers.' : `${call.name} filled the hole. Count the box before the snap: seven or more, think pass.`;
    return f.broken ? `${f.broken} tackle${f.broken > 1 ? 's' : ''} broken. ${off.tip}` : off.tip;
  }
  return '';
}

/** Notes for the film room: when what happened, and whom to watch. */
export function filmNotes(sim, facts) {
  const n = [], play = sim.play, call = play.def, off = play.off; if (!off || !call) return n;
  n.push({ t: 0, text: `${off.name} against ${call.name}. ${call.tip}`, focus: play.reads?.[0] ?? -1 });
  for (const l of facts.looks || []) n.push({ t: l.t, text: `Eyes go to ${nameOf(sim.players[l.id])} on the ${routeTitle(sim.players[l.id].ai.routeName).toLowerCase()}.`, focus: l.id });
  if (facts.throwT !== undefined) { const id = play.thrown?.to ?? -1, o = facts.openAtThrow?.get(id); if (id >= 0) n.push({ t: facts.throwT, text: `The throw to ${nameOf(sim.players[id])}: ${o ? `${o.sep.toFixed(1)} yards of space` : 'on the move'}, ${Math.round(facts.mph || 0)} mph.`, focus: id }); }
  if (facts.breakT !== undefined && facts.breakT.length) for (const b of facts.breakT.slice(0, 3)) n.push({ t: b.t, text: `${nameOf(sim.players[b.by])} runs through ${nameOf(sim.players[b.from])}.`, focus: b.by });
  if (facts.hitT !== undefined && facts.hit > 150) n.push({ t: facts.hitT, text: `${nameOf(sim.players[facts.hitBy])} arrives: ${Math.round(facts.hit)} newton seconds, like stopping a ${Math.round(toLb(facts.hit / 4.47))} pound weight moving at 10 mph.`, focus: facts.hitBy });
  return n.sort((a, b) => a.t - b.t);
}

/** Who cleared the way: a receiver who ran deep and has a safety with him while the ball leaves the hand. { by, took } or null. */
function clearedBy(sim, to) {
  const play = sim.play, deep = (e) => (e.p.z - play.losZ) * play.dir / YD; let best = null;
  for (const id of play.reads || []) { const r = sim.players[id], R = deep(r); if (id === to || R < 11) continue; for (const d of sim.defense()) { if (d.slot !== 'FS' && d.slot !== 'SS' || deep(d) < 10) continue; const gap = Math.hypot(d.p.x - r.p.x, d.p.z - r.p.z) / YD; if (gap < 7 && (!best || gap < best.gap)) best = { by: id, took: d.id, gap, deep: R }; } }
  return best;
}

/** Collects what the cards and the film notes need while a play runs. */
export class Facts {
  constructor() { this.reset(); }
  reset() { this.drop = false; this.breakup = -1; this.sack = null; this.tackle = -1; this.hit = 0; this.force = 0; this.hitT = undefined; this.hitBy = -1; this.mph = 0; this.top = 0; this.contactAt = undefined; this.broken = 0; this.breakT = []; this.openAtThrow = null; this.stare = 0; this.pressure = 0; this.throwT = undefined; this.looks = []; this.lastFocus = -1; this.cleared = null; }
  tick(sim, openness) {
    const g = sim.game, play = sim.play; if (g.phase !== 'live') return;
    const c = sim.carrier(); if (c && c.ai.runner) { const v = toMph(speedOf(c)); if (v > this.top) this.top = v; const B = g.box.best; if (!B.speed || v > B.speed.v) B.speed = { v, who: c.last, team: c.team }; }
    this.pressure = Math.max(this.pressure * 0.97, play.pressure || 0);
    if (c && c.id === play.qb && !c.ai.runner && play.focus !== this.lastFocus && play.focus >= 0 && play.off.kind !== 'run') { this.lastFocus = play.focus; this.looks.push({ t: play.t, id: play.focus }); }
    if (c && c.id === play.qb) this.stare = play.focusT;
  }
  event(e, sim, openness) {
    const play = sim.play;
    if (e.type === 'throw') { this.mph = toMph(e.speed); this.throwT = play.t; this.cleared = clearedBy(sim, e.to); this.openAtThrow = new Map((play.reads || []).map((id) => [id, openness(sim, sim.players[id])])); if (e.to >= 0 && play.thrown) play.thrown.sep = this.openAtThrow.get(e.to)?.sep; }
    else if (e.type === 'drop') this.drop = true; else if (e.type === 'breakup') this.breakup = e.by; else if (e.type === 'sack') this.sack = e; else if (e.type === 'tackle') this.tackle = e.by;
    else if (e.type === 'hit') { const c = sim.carrier(); if (c && c.ai.runner && (e.a === c.id || e.b === c.id) && this.contactAt === undefined) this.contactAt = (c.p.z - play.losZ) * play.dir / YD; if (e.impulse > this.hit) { this.hit = e.impulse; this.force = e.force || e.impulse / 0.085 / 4.448; this.hitT = play.t; this.hitBy = e.a; } }
    else if (e.type === 'breakTackle') { this.broken++; this.breakT.push({ t: play.t, by: e.by, from: e.from }); }
  }
}
