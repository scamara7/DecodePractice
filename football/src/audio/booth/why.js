// The second voice: why it happened. A former player who has watched the film. He speaks only when there is a reason,
// and every reason here is something the simulation measured. Same shape as calls.js: [name, weight, when, lines].
import { num, yards, long, nth, times, cap, poss } from './words.js';

/** How far he was from the next man, as one would say it: nobody up there has a tape measure. */
const free = (d) => (d > 5 ? 'wide open' : d > 3 ? 'open' : 'a step ahead');
const sec = (t) => (Math.round(t * 10) / 10).toFixed(1);
const SCHEME = { insideZone: 'inside zone', outsideZone: 'outside zone', split: 'split zone', duo: 'duo', power: 'power', counter: 'counter', iso: 'iso', toss: 'toss', draw: 'draw', sneak: 'sneak' };
const PULL = new Set(['power', 'counter']);

export const WHY = [
  // ---- quarterback and receiver ---------------------------------------------------------------------------------------
  ['int.press', 90, (c) => c.int && c.press > 0.6, (c) => [
    `${c.Q} threw that with somebody in his face. You eat the ball there.`,
    `The rush made that interception. ${c.Q} never got to step into it.`,
  ]],
  ['int.open', 92, (c) => c.int && c.X, (c) => [
    `The sad part is ${c.X} was wide open on the other side of the read.`.replace(' on the other side of the read', ''),
    `${c.X} was ${free(c.xsep)}. ${c.Q} never got to him.`,
  ]],
  ['int.tight', 88, (c) => c.int && c.sep < 1.5 && c.T, (c) => [
    `There was no window. ${c.T} was covered from the moment he broke.`.replace('from the moment he broke', 'when the ball left his hand'),
    `You cannot throw it to ${c.T} there. ${c.N || 'The defender'} was close enough to shake his hand.`,
  ]],
  ['int.second', 89, (c) => c.int && c.rowQ.int >= 2, (c) => [
    `That is ${num(c.rowQ.int)} now for ${c.Q}. At some point you help him with the run.`,
    `${cap(num(c.rowQ.int))} interceptions. ${c.D} has stopped being surprised by what it sees.`.replace('has stopped being surprised by what it sees', 'is sitting on his throws'),
  ]],
  ['int.cov', 70, (c) => c.int && c.cov, (c) => [
    `That was ${c.cov}, and I do not think ${c.Q} saw it.`,
    `${c.D} showed him ${c.cov}, and ${c.R} read his eyes.`.replace('and ' + c.R + ' read his eyes', `and ${c.R} played it by the book`),
  ]],
  ['fum.hit', 88, (c) => c.fum && c.H && c.hitOnBall !== undefined, (c) => [
    `Two hands on the ball in traffic. They teach you that when you are nine.`,
    `Watch the ball carrier's elbow. Once it comes off the ribs, that ball is anybody's.`,
  ]],
  ['matchup.owns', 78, (c) => c.comp && c.pair && c.pair.n >= 3, (c) => [
    `That is ${num(c.pair.n)} catches with ${c.C} on him. I would keep going there until somebody stops it.`,
    `${c.R} against ${c.C}, ${num(c.pair.n)} catches, ${Math.round(c.pair.y)} yards. That is the game inside the game.`,
    `${c.C} needs help over there. ${c.R} has had him ${times(c.pair.n)} now.`,
  ]],
  ['matchup.db', 78, (c) => c.B && c.pd && c.pd.n >= 2, (c) => [
    `${cap(nth(c.pd.n))} time ${c.B} has got a hand on one. Stop throwing at him.`,
    `${c.B} has broken up ${num(c.pd.n)} today. He knows what is coming.`,
  ]],
  ['td.beat', 80, (c) => c.td && c.comp && c.csep > 2.2 && c.air >= 8, (c) => [
    `${cap(free(c.csep))}. On a ${c.route} against ${c.cov}, that should never happen.`.replace('A step ahead', 'A step of room'),
    `${c.C || 'The corner'} lost him. When ${c.R} caught it, there was nobody near him.`.replace('nobody near him', c.csep > 4 ? 'nobody near him' : 'a step between them'),
  ]],
  ['td.air', 74, (c) => c.td && c.comp && c.csep < 1 && c.C, (c) => [
    `${c.C} was right there. You can cover him and still lose, and that is what a good throw does.`,
    `I have no complaint with ${c.C}. The ball was only where ${c.R} could get it.`,
  ]],
  ['td.man', 66, (c) => c.td && c.comp && c.man, (c) => [
    `Man coverage, no help. You win one route and you win six points.`,
    `They played ${c.cov} down there, one on one, and ${c.R} won his one.`.replace(' down there', ''),
  ]],
  ['third.sticks', 76, (c) => c.stop3 && c.comp && c.air < c.toGo - 1 && c.short > 0, (c) => [
    `Third and ${num(c.toGo)}, and the ball is caught at ${num(c.air)}. He has to run the route past the marker.`.replace('caught at zero', 'caught at the line'),
    `The throw was short of the sticks, and the defense was happy to let it go.`,
    `${c.D} gave him that one. They kept everything in front and tackled.`,
  ]],
  ['missed.open', 77, (c) => (c.inc || c.stop3) && c.pass && !c.comp && c.X && !c.dropped, (c) => [
    `Look for ${c.X} on the film. He was ${free(c.xsep)}.`,
    `${c.Q} will want that back. ${c.X} was open.`,
    `Wrong man. ${c.X} had come free.`,
  ]],
  ['drop.cost', 75, (c) => c.dropped && c.down === 3, (c) => [
    `That is a first down in his hands, and now it is fourth.`.replace('a first down', c.air >= c.toGo ? 'a first down' : 'a chance'),
    `The throw was good. The defense did nothing to deserve that stop.`,
  ]],
  ['drop.again', 82, (c) => c.dropped && c.drops >= 2, (c) => [
    `${cap(num(c.drops))} drops for ${c.T}. He is running before he has the ball.`.replace('He is running before he has the ball', 'That gets in your head'),
  ]],
  ['drop', 50, (c) => c.dropped, (c) => [
    `The throw was fine. He took his eyes off it.`.replace('He took his eyes off it', 'You have to finish it'),
    `Quarterbacks remember those. So do coaches.`,
  ]],
  ['pressure.throw', 62, (c) => c.pass && !c.comp && !c.int && c.press > 0.6 && c.beat.length, (c) => [
    `The rush did that. He had to let it go before he wanted to.`,
    `${c.beatBy ? `${c.beatBy} beat ${c.beatOn}` : 'Somebody got loose up front'}, and the throw had no chance.`,
    `You can cover for two seconds if your front gets there, and it got there.`,
  ]],
  ['pressure.stood', 68, (c) => c.comp && c.y >= 10 && c.press > 0.6, (c) => [
    `Give ${c.Q} credit. He had a man on top of him and threw it anyway.`,
    `He stood in there. That throw does not happen if ${c.Q} is worried about getting hit.`,
  ]],
  ['blitz.beat', 72, (c) => c.comp && c.blitz && c.y >= 10, (c) => [
    `They sent ${num(c.rush)}, and ${c.Q} threw it where they came from.`.replace('where they came from', 'before they got there'),
    `Bring ${num(c.rush)} and you leave ${c.C || 'your corners'} alone. That is the price.`,
    `${c.D} gambled with ${c.cov}, and lost.`,
  ]],
  ['blitz.works', 66, (c) => c.pass && !c.comp && c.blitz && c.press > 0.4, (c) => [
    `${cap(num(c.rush))} men came. The ball had to go before anybody was open.`,
    `That is what ${c.cov} is for. Speed him up and live with the rest.`,
  ]],
  ['pa.bite', 70, (c) => c.comp && c.pa && c.y >= 12, (c) => [
    `The fake did it. The linebackers took a step up, and the ball went over their heads.`,
    `You run it enough, they believe it. ${c.tO.rushes >= 8 ? `${c.tO.rushes} runs today bought that throw.` : 'That fake was worth ten yards by itself.'}`,
  ]],
  ['quick', 48, (c) => c.comp && c.ttt < 2 && c.y >= 5 && !c.screen, (c) => [
    `${sec(c.ttt)} seconds and it is gone. No rush in the world gets there.`,
    `${c.Q} knew before the snap. Catch, throw, done.`, `That ball was out before the rush had taken two steps.`,
  ]],
  ['long.pocket', 64, (c) => c.comp && c.ttt > 3.4 && !c.moving && c.y >= 8, (c) => [
    `${sec(c.ttt)} seconds to throw. Nobody can cover that long.`,
    `Send the line a dinner. ${c.Q} had ${sec(c.ttt)} seconds back there.`,
  ]],
  ['offscript', 67, (c) => c.comp && c.outside && c.moving && c.y >= 7, (c) => [
    `The play was dead. ${c.Q} kept it alive with his feet, and ${c.R} worked back to him.`.replace('worked back to him', 'stayed with him'),
    `That is not in the playbook. He got outside, and the coverage came apart.`,
  ]],
  ['zone.sit', 58, (c) => c.comp && c.zone && c.csep > 2.5 && c.y >= 6 && !c.screen, (c) => [
    `${c.cov}, and ${c.R} found the soft spot between two of them.`,
    `Zone gives you space if you know where to stop. ${c.R} knew.`,
    `Nobody passed him along. He was ${free(c.csep)} when he caught it.`,
  ]],
  ['man.win', 58, (c) => c.comp && c.man && c.csep > 1.8 && c.y >= 6 && !c.screen, (c) => [
    `Man coverage, and ${c.R} left ${c.C || 'his man'} at the break.`,
    `That is a route. ${c.C || 'The defender'} was ${c.csep > 4 ? 'nowhere near him' : 'a step behind'} when it got there.`,
    `${c.play} is built to beat man, and it did.`.replace(/^.* is built to beat man, and it did\.$/, c.group === 'Man beaters' ? `${c.play} is built to beat man coverage, and they called it at the right time.` : `One on one, ${c.R} is a problem.`),
  ]],
  ['yac', 60, (c) => c.comp && c.yac >= 9 && c.y >= 10, (c) => [
    `${c.missed ? `${cap(num(c.missed))} ${c.missed === 1 ? 'man' : 'men'} missed him` : `${c.R} had blockers after the catch`}. That is where the yards came from.`,
    `The throw was ${num(c.air)} yards. The other ${num(c.yac)} are on the tackling.`.replace('zero yards', 'behind the line'),
  ]],
  ['pd.tight', 52, (c) => c.B && c.sep < 1.4, (c) => [
    `Tight all the way. That is how you play a ${c.route}.`,
    `${c.B} was ${c.sep < 0.9 ? 'under a yard' : 'a step'} away when it came out. You need a perfect ball there.`,
  ]],
  ['cov.all', 54, (c) => c.away && c.ttt > 2.6, (c) => [
    `Smart. Nobody was open, and ${c.toGo > 0 ? 'an incompletion' : 'that'} costs you nothing but the down.`,
    `Good coverage. ${sec(c.ttt)} seconds and he had nobody.`.replace(' and he had nobody', c.X ? '' : ' and he had nobody'),
    `${c.cov} took everything away. Throw it out, line up again.`,
  ]],
  // ---- sacks ----------------------------------------------------------------------------------------------------------
  ['sack.beat', 76, (c) => c.sack && c.BO, (c) => [
    `${c.S} beat ${c.BO} ${{ swim: 'with a swim move', rip: 'with the rip', bull: 'with nothing but power', spin: 'with a spin', club: 'with one good club', long: 'with a long arm' }[c.sackBeat.move] || 'off the ball'}. ${c.BO} never got his hands back.`.replace(/\. .* never got his hands back/, `. That is a bad matchup for ${c.O}`),
    `One on one with ${c.BO}, and ${c.S} won it.`,
    `Somebody has to help ${c.BO}. He is out there alone with ${c.S}.`,
  ]],
  ['sack.hold', 72, (c) => c.sack && c.s.dur > 3.6, (c) => [
    `${sec(c.s.dur)} seconds. That one is on ${c.Q}, the ball has to be gone.`,
    `Do not blame the line. They gave him ${sec(c.s.dur)} seconds.`,
  ]],
  ['sack.blitz', 74, (c) => c.sack && c.blitz, (c) => [
    `They brought ${num(c.rush)}, and there were not enough hands to block them.`,
    `That is ${c.cov}. It leaves the back end naked, but not if you get home.`,
  ]],
  ['sack.count', 70, (c) => c.sack && c.tO.sacks >= 3, (c) => [
    `${cap(num(c.tO.sacks))} sacks allowed. ${c.O} cannot run a normal offense like this.`,
    `That is ${num(c.tO.sacks)} for ${c.D}. Go quick, go screen, do something.`,
  ]],
  // ---- runs -----------------------------------------------------------------------------------------------------------
  ['run.pull', 66, (c) => c.run && c.y >= 7 && PULL.has(c.off.scheme), (c) => [
    `Watch the guard. He pulls, he hits somebody, and ${c.R} runs right behind him.`,
    `Two men pulled across the formation there, and ${c.R} let them go first.`.replace('Two men pulled across the formation there', c.off.scheme === 'counter' ? 'Two men came across the formation there' : 'The guard came around the corner there').replace('let them', c.off.scheme === 'counter' ? 'let them' : 'let him'),
    `${cap(SCHEME[c.off.scheme])} football. Bodies at the point of attack, and they had one more than ${c.D}.`,
  ]],
  ['run.zone', 60, (c) => c.run && c.y >= 7 && /zone/i.test(SCHEME[c.off.scheme] || ''), (c) => [
    `One cut and go. ${c.R} did not dance back there.`.replace('did not dance back there', c.move ? 'made his man miss and got north' : 'did not dance back there'),
    `${cap(SCHEME[c.off.scheme])}. The line all moves one way, and ${c.R} waits for the crack.`,
  ]],
  ['run.light', 68, (c) => c.run && c.y >= 6 && c.box <= 6 && !c.goal, (c) => [
    `${cap(num(c.box))} in the box. You have to run it when they give you that.`,
    `They took a man out of the box to cover, and ${c.O} noticed.`.replace('They took a man out of the box to cover', `Only ${num(c.box)} up front for ${c.D}`),
  ]],
  ['run.heavy', 62, (c) => c.run && !c.td && c.y <= 1 && c.box >= 8, (c) => [
    `${cap(num(c.box))} in the box. There was no room for anybody.`,
    `You cannot block ${num(c.box)} with seven. Throw it over their heads.`.replace('Throw it over their heads', c.toGo <= 2 ? 'They were ready for that' : 'Throw it over their heads'), `${c.D} put everybody up front and dared them to throw.`,
  ]],
  ['run.after', 67, (c) => c.run && c.after >= 5, (c) => [
    `Hit at ${num(Math.max(0, c.contact))}, down at ${num(c.y)}. The rest is ${c.R}.`.replace('Hit at zero', 'Hit at the line'),
    `${cap(num(c.after))} of those came after the first hit.`,
  ]],
  ['run.stuffed', 56, (c) => c.run && c.y <= 0 && c.K, (c) => [
    `${c.K} saw it at the snap. He was in the hole before ${c.R} was.`.replace('He was in the hole before ' + c.R + ' was', 'He beat his block and finished'),
    `Nobody got to ${c.K}. That is the whole story.`,
    `You lose the line of scrimmage, it does not matter who carries it.`,
  ]],
  ['run.tired', 64, (c) => c.run && c.q >= 3 && c.row && c.row.car >= 14 && c.y >= 4, (c) => [
    `${cap(nth(c.row.car))} carry. He is getting stronger and they are getting tired.`.replace('He is getting stronger and they are getting tired', 'Those hits add up, and not on him'),
    `${c.row.car} carries, ${Math.round(c.row.rushYds)} yards. This is a day's work.`,
  ]],
  ['run.hundred', 85, (c) => c.run && c.row && c.row.rushYds >= 100 && c.row.rushYds - c.y < 100, (c) => [
    `That puts ${c.R} over a hundred yards.`, `A hundred yards and counting for ${c.R}, on ${c.row.car} carries.`,
  ]],
  ['rec.hundred', 85, (c) => c.comp && c.row && c.row.recYds >= 100 && c.row.recYds - c.y < 100, (c) => [
    `${c.R} is over a hundred now, on ${num(c.row.rec)} catches.`, `That makes a hundred for ${c.R}. Somebody might want to cover him.`,
  ]],
  ['screen.why', 55, (c) => c.comp && c.screen && c.y >= 8, (c) => [
    `You let ${num(c.rush)} men run past you on purpose, and then there is nobody left to tackle.`,
    `Best answer there is to a hard rush. Let them come.`,
  ]],
  ['scramble.why', 55, (c) => c.scramble && c.y >= 5, (c) => [
    `${c.man ? 'In man coverage everybody has his back to the quarterback. That is when you run.' : 'Everybody dropped, nobody watched the quarterback.'}`,
    `Nobody had ${c.Q}. ${cap(num(c.y))} free yards.`,
  ]],
  // ---- the shape of the game ------------------------------------------------------------------------------------------
  ['hit', 63, (c) => c.hitV > 620 && c.H && !c.td, (c) => [
    `They will feel that one tomorrow. ${c.H} came to hit somebody.`, `${c.H} brought everything he had.`, `You could hear that from up here. ${c.H}.`,
  ]],
  ['streak', 61, (c) => c.comp && c.row_ >= 6, (c) => [
    `${cap(num(c.row_))} in a row for ${c.Q}. He is seeing it slowly now.`, `${c.Q} has not missed in ${num(c.row_)} throws.`, `${cap(num(c.row_))} straight completions. You have to change the picture on him.`,
  ]],
  ['cold', 61, (c) => c.inc && c.cold >= 4, (c) => [
    `${cap(num(c.cold))} straight misses for ${c.Q}. Get him an easy one.`, `He has cooled off. ${cap(num(c.cold))} in a row on the ground.`,
  ]],
  ['same', 57, (c) => c.again >= 3 && c.y >= 5 && !c.turn, (c) => [
    `Same play, ${nth(c.again)} time. They will stop calling it when somebody stops it.`, `That is ${c.play} again. ${c.D} has now seen it ${times(c.again)}.`,
  ]],
  ['third.team', 53, (c) => c.stop3 && c.tO.third >= 5 && c.tO.thirdConv / c.tO.third <= 0.25, (c) => [
    `${c.O} is ${c.tO.thirdConv ? num(c.tO.thirdConv) : 'nothing'} for ${num(c.tO.third)} on third down. You do not win like that.`, `Third down has been the problem all day. ${cap(num(c.tO.third))} tries, ${c.tO.thirdConv ? num(c.tO.thirdConv) : 'none'} made.`,
  ]],
  ['third.hot', 53, (c) => c.conv && c.tO.third >= 5 && c.tO.thirdConv / c.tO.third >= 0.6, (c) => [
    `${cap(num(c.tO.thirdConv))} of ${num(c.tO.third)} on third down. ${c.D} is playing well for two downs and then it stops.`, `If you cannot get ${c.O} off the field on third down, you never get the ball.`,
  ]],
  ['drive.long', 51, (c) => c.first && c.drive && c.drive.plays >= 9 && !c.td, (c) => [
    `${cap(num(c.drive.plays))} plays on this drive. That front has its hands on its hips.`.replace('That front has its hands on its hips', 'A defense gets tired out there'), `${c.O} has taken its time. ${cap(num(c.drive.plays))} plays, ${Math.round(c.drive.yards)} yards.`,
  ]],
  ['drive.td', 65, (c) => c.td && !c.turn && c.drive && c.drive.plays >= 8, (c) => [
    `${cap(num(c.drive.plays))} plays, ${Math.round(c.drive.yards)} yards. That is a drive you show the young ones.`, `They earned every bit of it. ${cap(num(c.drive.plays))} plays.`,
  ]],
  ['td.quick', 60, (c) => c.td && !c.turn && c.drive && c.drive.plays <= 3 && c.drive.yards >= 40, (c) => [
    `${c.drive.plays === 1 ? 'One play' : `${cap(num(c.drive.plays))} plays`}. The defense had barely sat down.`.replace('The defense had barely sat down', `${c.D} never got set`),
  ]],
  ['redzone', 56, (c) => c.stop && c.red && c.down === 3 && !c.trying, (c) => [
    `The field is short down here, and the windows close. Three points at best.`.replace('Three points at best', 'That is a win for the defense'), `${c.D} bent and bent, and then it stopped bending.`,
  ]],
  ['td.run.why', 50, (c) => c.td && c.run && c.y <= 5, (c) => [
    `Low man wins down there, and ${c.O} was lower.`, `Everybody in the building knew it was a run, and it did not matter.`.replace('Everybody in the building knew it was a run', c.box >= 8 ? `${cap(num(c.box))} men in the box` : 'They had to know it was coming'),
  ]],
  ['fourth.why', 64, (c) => c.stop4 && !c.late, (c) => [
    `I liked the decision. I did not like the play.`, `You go for it, you live with it. ${c.D} was ready.`,
  ]],
  ['loss.behind', 40, (c) => c.stop && c.y < 0 && c.down < 3, (c) => [`Now they are behind the chains, and the defense can sit on the pass.`, `${cap(c.next)}. That is not where you want to be.`]],
  ['tight.catch', 47, (c) => c.comp && c.csep < 0.8 && c.y >= 8 && c.C, (c) => [`${c.C} did nearly everything right. ${c.R} did everything right.`, `That is trust. ${c.Q} threw it before there was any room.`]],
];

/** Between plays and between quarters. x carries what is needed; each is a list of [who, text]. */
export const SCENES = {
  open: (x) => [
    [['A', `${x.hello} ${x.stadium}. ${x.away} is here to play ${x.home}.`], ['B', x.styleH]],
    [['A', `${x.lights} ${x.home}. The ${x.An} against the ${x.Hn}.`], ['B', `Keep an eye on ${x.star}. This crowd did not come to be quiet.`]],
    [['A', `${x.stadium}, a full house, and football. ${x.away} at ${x.home}.`], ['B', `It gets loud in here on third down. ${x.away} will have to live with that.`]],
  ],
  quarter: (x) => [
    [['A', `End of the ${nth(x.q)} quarter. ${x.score}.`]],
    [['A', `That is the ${nth(x.q)}. ${x.score}.`], ['B', x.note]],
  ],
  half: (x) => [[['A', `Halftime at ${x.stadium}. ${x.score}.`], ['B', x.note]], [['A', `They go to the locker room, ${x.score}.`], ['B', x.note]]],
  final: (x) => [
    [['A', `That is the end of it. ${x.score}.`], ['B', x.note]],
    [['A', `Final from ${x.stadium}: ${x.score}.`], ['B', x.note]],
  ],
  finalClose: (x) => [[['A', `It is over, and it was that close. ${x.score}.`], ['B', x.note]], [['A', `${x.W} hangs on. ${x.score}.`], ['B', x.note]]],
  two: (x) => [[['A', `Two minutes. ${x.score}.`]], [['A', `Two-minute warning. ${x.score}.`], ['B', x.note2]]],
  ot: (x) => [[['A', `Even after four quarters. ${x.score}, and we keep playing.`]]],
  thirdHome: (x) => [[['A', `${cap(x.next)}. Listen to this place.`]], [['A', `${cap(x.next)}, and everybody is standing.`]]],
  fourth: (x) => [[['A', `Fourth and ${x.tg}, and the offense is staying out there.`]], [['A', `They are going for it. Fourth and ${x.tg}.`]]],
  // a new drive: what this offense did before, the score, the man with the ball
  drive: (x) => [
    [['A', `${x.O} from ${x.spot}. ${x.sit}`]],
    [['A', `The ${x.On} take over at ${x.spot}. ${x.sit}`]],
    [['A', `First and ten, ${x.O}, at ${x.spot}.`]],
    x.n >= 3 ? [['A', `Drive number ${num(x.n)} for ${x.O}, from ${x.spot}.`]] : null,
    x.last ? [['A', `Here comes the ${x.O} offense again. ${x.last}`]] : null,
    x.last ? [['A', `${x.O} at ${x.spot}. ${x.last}`]] : null,
    x.half ? [['A', `First look at ${x.O} since the break. They start at ${x.spot}.`]] : null,
    x.half ? [['B', `This is where you find out what ${x.O} changed at halftime.`]] : null,
    x.tied && x.n >= 3 ? [['B', `Nobody has blinked yet. The next mistake might decide it.`]] : null,
    x.qb ? [['A', `${x.Q} is ${x.qb}. They start at ${x.spot}.`]] : null,
    x.turnovers >= 2 ? [['B', `${x.O} has given it away ${times(x.turnovers)}. The first job on this drive is to keep the ball.`]] : null,
    x.back ? [['B', `I would hand it to ${x.back.name}. ${x.back.car} carries, ${x.back.yds} yards, and nobody has had an answer.`]] : null,
    x.short ? [['B', `A short field. They start at ${x.spot}, and that is a gift you have to open.`]] : null,
    x.need ? [['B', x.need]] : null,
  ].filter(Boolean),
  goal: (x) => [[['A', `First and goal, ${x.O}.`]], [['A', `${x.O} is knocking. First and goal.`]], [['A', `Inside the ten now, first and goal.`.replace('Inside the ten now', x.ten ? 'Inside the ten now' : 'They are close')]], [['B', `Down here you find out who wants it. Four tries for ${x.O}.`]]],
  lead: (x) => [[['A', `And ${x.L} takes the lead, ${x.score}.`]], [['A', `New score, new leader. ${x.score}.`]]],
  tie: (x) => [[['A', `That ties it. ${x.score}.`]], [['A', `All square, ${x.score}.`]]],
  ice: (x) => [[['A', `Timeout, ${x.T}.`], ['B', 'They want him to stand there and think about it.']], [['A', `${x.T} takes a timeout before the kick.`], ['B', 'A long minute for a kicker.']]],
  timeout: (x) => [[['A', `Timeout, ${x.T}. ${x.clock} to go.`]], [['A', `${x.T} stops the clock at ${x.clock}.`]]],
};
void long; void yards; void poss;
