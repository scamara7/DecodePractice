// The voice in the headset while a play is called: which calls fit the moment, and why. It looks at down and distance, the spot,
// the clock and what the other side has shown today. The first one is also what his men line up in while he makes up his mind.
import { OFF, DEF, VERSUS } from './playbook/index.js';
import { halfLeft } from './decide.js';
import { known, film } from './callsheet.js';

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

/** The coach at halftime: what has hurt his defense and which calls take it away, and what of his own the others have on their film. */
export function halfTalk(sim, me) {
  const g = sim.game, F = film(g, 1 - me), M = film(g, me), stop = F && VERSUS[F.id] ? VERSUS[F.id][1].filter((id) => id !== 'goal').map((id) => DEF[id].name) : [], out = [];
  if (F) out.push(`${OFF[F.id].name} has cost us ${Math.round(F.yards)} yards${stop.length ? `: ${stop.join(' or ')} takes it away` : ''}.`);
  if (M) out.push(`They have your ${OFF[M.id].name} on film now, ${Math.round(M.yards)} yards of it. They will be waiting for it.`); return out.join(' ');
}

/** The first plays of somebody who has never played: a run round the end, a throw to a man who stands alone, both against a
 *  defense that sits back (game.js, autoCall). Each step { def, plays }. After four plays, or with a new set of downs far down the field, he is one like everybody. */
const FIRST = [{ def: 'c4', plays: ['stretch', 'bubble', 'stick', 'izr'] }, { def: 'c3sky', plays: ['bubble', 'slantflat', 'stretch', 'hitches'] }, { def: 'c3sky', plays: ['slantflat', 'stretch', 'bubble', 'hitches'] }, { def: 'c4', plays: ['stick', 'stretch', 'drive', 'bubble'] }];
export function firstSteps(g) {
  if (!g.sim.settings.first || !g.mine(g.possession) || g.trying !== null || g.down > 3 || g.yardsToGoal() < 12) return null;
  return FIRST[g.box.plays.filter((x) => x.kind !== 'special' && x.team === g.possession).length] || null;
}

/** Up to four calls worth making now, each with its reason. A play that nobody has on film (focus.js) lies beside the coach's pick until he has called it. */
export function suggest(sim, side) {
  const out = calls(sim, side), g = sim.game, id = side === 'O' && sim.settings.trick; if (!id || g.trying !== null || g.down > 3 || g.yardsToGoal() < 18) return out;
  const rest = out.filter((x) => x.id !== id); rest.splice(1, 0, { id, why: 'Nobody has this one on film. The first time they will all go for the fake.', fresh: true }); return rest.slice(0, HAND);
}
/** What is special about the moment comes first. */
function calls(sim, side) {
  const g = sim.game, long = g.toGoYards(), red = g.yardsToGoal(), out = [], h = habits(g, g.possession), often = (k) => h.n > 3 && h[k] / h.n, lead = g.score[g.possession] - g.score[1 - g.possession], H = halfLeft(g), late = H < 120, name = sim.teams[1 - g.possession]?.city;
  // against a beginner the headset has seen the other side's sheet: what is good against it comes first, what runs into it last. What they have seen too often comes last for everybody
  const their = sim.settings.difficulty === 'rookie' ? (side === 'O' ? g.call.def : g.call.off) : null, fit = (id) => { const V = !their ? null : side === 'O' ? VERSUS[id] : VERSUS[their.id], at = side === 'O' ? their?.id : id, good = side === 'O' ? 0 : 1; return (!V ? 0 : V[good].includes(at) ? -1 : V[1 - good].includes(at) ? 1 : 0) + (tired(id) ? 2 : 0); }, tired = (id) => side === 'O' && !sim.settings.only && known(g, id) > 0.55;
  /** Puts a call on the table. The first one is never the one that has just failed. */
  const add = (id, why) => { if (tired(id)) { if (!out.length) return false; why = `They have seen ${OFF[id].name} too often today. They are waiting for it.`; } if (!(side === 'O' ? OFF : DEF)[id] || out.length >= HAND || out.some((x) => x.id === id) || !out.length && h.last && h.last[side === 'O' ? 'off' : 'def'] === id && (side === 'O' ? h.last.yards < 5 : h.last.yards > 5)) return false; out.push({ id, why }); return true; };
  /** One of several that fit, a different one from play to play. */
  const one = (...list) => { const L = list.map((x, i) => ({ x, r: fit(x[0]) * 100 + (i - g.playNo % list.length + list.length) % list.length })).sort((a, b) => a.r - b.r); for (const { x } of L) if (add(...x)) return; };
  const only = side === 'O' && sim.settings.only; if (only) { for (let i = 0; i <= only.length; i++) { const id = only[(g.playNo + i) % only.length]; add(id, OFF[id].note); } return out; }      // a situation that gives him only these (moments.js)
  const first = side === 'O' && firstSteps(g); if (first) { for (const id of [...first.plays, first.plays[0]]) add(id, OFF[id].note); return out; }      // the one that has just failed comes last
  if (side === 'O') {
    if (long <= 1.3 && red > 3) one(['duo', 'One yard. Two double teams push the pile forward.'], ['dive', 'One yard. Pads down, straight ahead.'], ['powero', 'One yard. Pull the guard and follow him.']);
    if (red <= 3) { add('glpower', `Goal to go from the ${Math.max(1, Math.round(red))}. Three tight ends, a fullback and a guard who comes round.`); add('glflat', 'Everybody has to stop the run here. The fullback runs right past them.'); add('dive', 'Pads down, straight ahead.'); }
    else if (red <= 9) one(['spacing', 'Not much field left behind them. Three men close together, one defender in between.'], ['whip', 'He goes in with the traffic and comes back out. There is no safety to help so close to the goal line.'], ['smash', 'The corner of the end zone is the one place nobody can help.']);
    if (g.quarter >= 4 && H < 240 && lead > 0) { const w = 'You are ahead. Every run takes time off the clock.', keep = [['duo', w], ['powero', 'Follow the guard, stay in bounds, go down with the ball.'], ['izr', w]]; one(...keep); one(...keep); }
    else if (late && lead <= 0 && red > 9) { one(['ycross', 'A big piece of the field at once, over the linebackers and under the safeties.'], ['curlflat', 'One defender between the curl and the flat. Throw the one he leaves, and up to the line.'], ['levels', 'Two men cross in front of the same linebacker. One of them is always free.'], ['dagger', 'The seam pulls the safety away, the dig comes in behind him.']); one(['outs', 'Catch it, step out. The clock stops at the sideline.'], ['deepouts', 'Catch it, turn, step out. The clock stops at the sideline.'], ['flood', 'Three men at three depths, all of them near the sideline.']); one(['mills', 'The safety has to choose: the dig in front of him or the post behind him.'], ['verts', 'They have to cover the whole field. Four men going deep.']); }
    if (long <= (g.down >= 3 ? 1.8 : 3) && red > 3) one(['duo', `${yards(long)} to get. Two double teams push the pile forward.`], ['powero', `${yards(long)} to get. Pull the guard and follow him.`], ['stretch', `${yards(long)} to get. They wait in the middle, so go round them.`]);
    if (g.down === 2 && long <= 4 && red > 25) one(['papost', 'Second and short is a free shot. Miss, and you still have third down.'], ['paboot', 'Second and short: everybody runs right, you come out left with three men in front of you.'], ['leak', 'They expect a run. Somebody they forget slips out of the back door.']);
    if (g.down >= 3 && long > 7) { one(['levels', 'Two men cross in front of the same linebacker, one of them past the marker.'], ['ycross', `${yards(long)} to go: the tight end comes all the way across, past the marker.`], ['whip', 'He goes in with the traffic and comes back out, and nobody can follow both.'], ['dagger', `${yards(long)} to go: the dig breaks open right at the marker.`], ['drive', 'The shallow cross moves the linebackers, the dig comes in behind them.']); one(['texas', 'The back against a linebacker, over the middle. A match you win.'], ['slantflat', 'Quick, with room to run after it.'], ['choice', 'The tight end goes wherever his man is not.']); one(['draw', 'Everybody expects a pass. Let the rush run past you.'], ['mills', 'The safety has to choose: the dig in front of him or the post behind him.'], ['rbscreen', 'They will rush hard. Let them, and drop the ball over their heads.']); if (long > 13) add('verts', 'Send four deep and make the safety choose.'); }
    else if (g.down >= 3 && long > 1.3) { one(['choice', 'The tight end goes wherever his man is not.'], ['levels', `${yards(long)} to go. Two men cross in front of the same linebacker.`], ['outs', 'Short, on time, and out of bounds past the marker.'], ['texas', 'The back against a linebacker, over the middle. A match you win.']); one(['slantflat', 'One defender, two throws.'], ['spacing', 'Five men sit down between the defenders. One of them is alone.'], ['stick', 'Short and safe: three men open inside six yards.']); }
    if (often('blitz') > 0.3) one(['slantflat', 'They keep blitzing. Get it out before the rush arrives.'], ['bubble', 'They keep blitzing. Throw it outside at once and let him run.'], ['draw', 'They keep blitzing. Let them run past the ball.']);
    if (often('man') > 0.45) one(['texas', 'Man again and again. The back against a linebacker is a match you win.'], ['whip', `${name} keeps playing man. In, and out again.`], ['drive', `${name} keeps playing man. Make them run through traffic.`]);
    if (h.runs > 2 && h.gain / h.runs > 3.4 && red > 5) one(['rpobubble', 'Make the man over the slot choose: the run or the bubble.'], ['padig', `Your runs gain ${(h.gain / h.runs).toFixed(1)} a try, so the linebackers step up. Throw it behind them.`], ['paboot', `Your runs gain ${(h.gain / h.runs).toFixed(1)} a try. Show it again and roll out the other way.`], ['zread', 'Their end chases every run from behind. Leave him alone and read him.']);
    if (often('two') > 0.55) one(['izr', 'Two safeties deep again, so there is one man less near the line. Run at it.'], ['smash', 'Two deep leaves the corner alone. Put two men on him.'], ['dagger', 'Two deep again. The seam pulls one of them away, the dig comes in behind.']);
    if (often('one') > 0.65) one(['mills', 'One safety in the middle. The dig pulls him up, the post goes over his head.'], ['flood', 'One corner has the whole side deep. Send three men into it.'], ['curlflat', 'One defender between the curl and the flat. Throw the one he leaves.']);
    if (h.last && h.last.kind === 'run' && h.last.yards > 6 && OFF[h.last.off] && red > 5) add(h.last.off, `${OFF[h.last.off].name} just went for ${Math.round(h.last.yards)}. Make them stop it.`);
    // the plays that work most often in this game, and one that is something else: measured with every play against what the defenses call
    const run = [['stretch', 'Three receivers wide, five men left to block. Get to the edge.'], ['duo', 'Two double teams in the middle. Four yards here make everything easier.'], ['toss', 'Out into space at once, before they can close it.'], ['powero', 'Pull the guard and follow him through the hole.'], ['izr', 'Keep it on schedule. Look for one cut.']];
    const other = [['ozr', 'Stretch them sideways and look for one cut.'], ['split', 'The tight end comes across and hits the end. Look for the cutback behind him.'], ['counter', 'One step the wrong way moves the linebackers. Then follow the guard.'], ['zread', 'Nobody blocks the end. He comes: keep it. He waits: hand it off.']];
    const easy = [['slantflat', 'One defender, two throws.'], ['curlflat', 'On time and in rhythm: one defender, two throws.'], ['rpobubble', 'A run and a throw in one. The man over the slot can only stop one of them.'], ['choice', 'The tight end goes wherever his man is not.'], ['bubble', 'Count the men over your trips. Two blockers for two defenders is a yes.'], ['outs', 'An easy throw to get back on schedule.'], ['drive', 'The shallow cross moves the linebackers, the dig comes in behind.']];
    const far = [['ycross', 'The tight end goes all the way across, over the linebackers and under the safeties.'], ['padig', 'Show the run, throw behind it.'], ['paboot', 'Everybody runs right, you come out left with three men in front of you.'], ['dagger', 'The seam pulls the safety away, the dig comes in behind him.'], ['levels', 'One man short, one behind him. Throw the one the linebacker leaves.']];
    if ((g.down === 1 || long <= 5) && g.playNo % 3) { one(...run); one(...easy); } else { one(...easy); one(...run); } one(...far); one(...other); one(...easy); one(...run);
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

/** The cards on the table. On fourth down one of them is always a kick: the first when he should kick, the last when he should go for it. */
export function withKick(g, kicks, best) {
  const first = kicks.filter((k) => k.best), last = g.down === 4 && !first.length ? kicks.slice(0, 1) : [], id = (k) => ({ id: k.id, why: k.why });
  return [...first.map(id), ...best.slice(0, HAND - first.length - last.length), ...last.map(id)];
}
