// The voice in the headset while a play is called: which calls fit the moment, and why. It looks at down and distance, the spot,
// the clock and what the other side has shown today. The first one is also what his men line up in while he makes up his mind.
import { OFF, DEF } from './playbook/index.js';

const yards = (n) => `${Math.max(1, Math.round(Math.abs(n)))} yard${Math.round(Math.abs(n)) === 1 ? '' : 's'}`;
/** How many cards lie on the table: one for each thumb button of a controller. */
export const HAND = 4;

/** What the last plays with this team on offense have shown: how the defense answered and what the offense likes. */
function habits(g, side) {
  const out = { n: 0, man: 0, two: 0, one: 0, blitz: 0, run: 0, deep: 0, short: 0, runs: 0, gain: 0, sacks: 0, last: null };
  for (const r of g.box.plays.filter((x) => x.kind !== 'special' && x.def && (x.team ?? 0) === side).slice(-12)) {
    const c = DEF[r.def]; out.n++; out.last = r; if (c) { if (c.group === 'Man' || c.id === 'zero') out.man++; if (c.shell === 2) out.two++; else out.one++; if (c.group === 'Pressure') out.blitz++; }
    if (r.kind === 'run') { out.run++; out.runs++; out.gain += r.yards; } if (r.res === 'sack') out.sacks++; if ((r.air ?? 0) > 16) out.deep++; else if (r.air !== undefined && r.air < 6) out.short++;
  }
  return out;
}

/** The first plays of somebody who has never played: a run round the end, a throw to a man who stands alone, both against a
 *  defense that sits back (game.js, autoCall). Each step { def, plays }. After four plays, or with a new set of downs far down the field, he is one like everybody. */
const FIRST = [{ def: 'c4', plays: ['stretch', 'bubble', 'stick', 'izr'] }, { def: 'c3sky', plays: ['bubble', 'slantflat', 'stretch', 'hitches'] }, { def: 'c3sky', plays: ['slantflat', 'stretch', 'bubble', 'hitches'] }, { def: 'c4', plays: ['stick', 'stretch', 'drive', 'bubble'] }];
export function firstSteps(g) {
  if (!g.sim.settings.first || !g.mine(g.possession) || g.trying !== null || g.down > 3 || g.yardsToGoal() < 12) return null;
  return FIRST[g.box.plays.filter((x) => x.kind !== 'special' && x.team === g.possession).length] || null;
}

/** Up to four calls worth making now, each with its reason. What is special about the moment comes first. */
export function suggest(sim, side) {
  const g = sim.game, long = g.toGoYards(), red = g.yardsToGoal(), out = [], h = habits(g, g.possession), often = (k) => h.n > 3 && h[k] / h.n, lead = g.score[g.possession] - g.score[1 - g.possession], late = (g.quarter === 2 || g.quarter >= 4) && g.clock < 120 && !g.untimed(), name = sim.teams[1 - g.possession]?.city;
  const add = (id, why) => { if ((side === 'O' ? OFF : DEF)[id] && !out.some((x) => x.id === id) && out.length < HAND) out.push({ id, why }); };
  /** One of several that fit, a different one from play to play. */
  const one = (...list) => { for (let i = 0; i < list.length; i++) { const [id, why] = list[(g.playNo + i) % list.length]; if (!out.some((x) => x.id === id)) return add(id, why); } };
  const first = side === 'O' && firstSteps(g); if (first) { for (const id of first.plays) add(id, OFF[id].note); return out; }
  if (side === 'O') {
    if (long <= 1.3) add('sneak', 'One yard. Get low behind the center and push.');
    if (red <= 3) { add('glpower', `Goal to go from the ${Math.max(1, Math.round(red))}. Three tight ends, a fullback and a guard who comes round.`); add('glflat', 'Everybody has to stop the run here. The fullback runs right past them.'); add('dive', 'Pads down, straight ahead.'); }
    else if (red <= 9) one(['spacing', 'Not much field left behind them. Three men close together, one defender in between.'], ['whip', 'He goes in with the traffic and comes back out. There is no safety to help so close to the goal line.'], ['smash', 'The corner of the end zone is the one place nobody can help.']);
    if (g.quarter >= 4 && g.clock < 240 && lead > 0 && !g.untimed()) { add('duo', 'You are ahead. Every run takes forty seconds off the clock.'); add('powero', 'Follow the guard, stay in bounds, go down with the ball.'); }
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
    add('c3sky', 'Three deep, four underneath. Hard to beat for free.'); add('c4', 'Nothing over the top.'); add('c2', 'Take the flats away.'); add('c1', 'Everyone has a man, one safety deep.');
  }
  return out;
}
