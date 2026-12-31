// The first voice: what happened. Short, in the present, the man before the number. Each rule is [name, weight, when, lines]; the
// heavier rule wins, and among its lines the one heard least so far. c is the context built in watch.js.
import { num, yards, long, nth, times, cap, poss, clockWords } from './words.js';

const down = (c) => (c.nd && c.nt === c.o && !c.first ? c.next : '');
const at = (c) => c.spot;
const day = (r, k, w) => `${num(r[k])} ${w}`;

export const CALLS = [
  // ---- the ones people remember ---------------------------------------------------------------------------------------
  ['td.deep', 100, (c) => c.td && !c.turn && c.pass && c.air >= 25, (c) => [
    `Touchdown, ${c.O}. ${c.Q} to ${c.R}, ${c.y} yards, and nobody laid a hand on the throw.`.replace(', and nobody laid a hand on the throw', c.sep > 2.5 ? ', and he had room' : ', and it had to be perfect'),
    `${c.R} runs under it. Touchdown, ${c.On}, from ${c.y} yards out.`,
    `One throw, ${c.y} yards. ${c.R} has the touchdown.`,
    `He let it go and never had to look again. ${c.Q} to ${c.R} for the score.`,
  ]],
  ['td.yac', 99, (c) => c.td && !c.turn && c.pass && c.yac >= 15, (c) => [
    `Touchdown, ${c.R}. ${cap(num(c.air))} yards in the air and ${c.yac} on his own.`.replace('Zero yards in the air and', 'Caught at the line, and'),
    c.air < 10 ? `A short throw and a long run. ${c.R} goes ${c.y} yards for ${c.O}.` : `The throw was good, and the run was better. ${c.R} goes ${c.y} yards for ${c.O}.`,
    c.air < 15 ? `They let him turn around with the ball, and ${c.R} took it ${c.y} yards.` : `${c.R} caught it on the run and never slowed down. ${c.y} yards.`,
  ]],
  ['td.goalpass', 98, (c) => c.td && !c.turn && c.pass && c.s.own >= 90, (c) => [
    `${c.Q} finds ${c.R}. Touchdown, ${c.O}.`,
    `Caught in the end zone. ${c.R}, on the ${c.route}, and the ${c.On} have six.`.replace('on the route, ', ''),
    `Down close they went to ${c.R}, and ${c.R} has the touchdown.`,
    `Touchdown, ${c.On}. ${c.Q} got it there before ${c.N || 'the defense'} did.`,
  ]],
  ['td.pass', 97, (c) => c.td && !c.turn && c.pass, (c) => [
    `Touchdown, ${c.O}. ${c.Q} to ${c.R} from ${c.y} yards.`,
    `${c.R} is in. ${cap(c.Y)}, and the ${c.On} have a touchdown.`,
    `${c.Q} throws it, ${c.R} finishes it. Touchdown.`,
    `That is six for ${c.O}. ${c.R}, ${c.y} yards, on the ${c.route}.`,
  ]],
  ['td.run.long', 99, (c) => c.td && !c.turn && !c.pass && c.y >= 20, (c) => [
    `${c.R}, ${c.y} yards. Touchdown, ${c.O}.`,
    `Goodbye. ${c.R} goes ${c.y} yards and the ${c.On} are on the board again.`.replace('are on the board again', c.S0[c.o] <= 6 ? 'are on the board' : 'have another one'),
    `One crease was enough. ${c.R} takes it ${c.y} yards for the touchdown.`,
    `Nobody is going to catch him. ${c.R}, from ${c.y} yards out.`,
  ]],
  ['td.run', 97, (c) => c.td && !c.turn && !c.pass, (c) => [
    `Touchdown, ${c.R}. ${c.y <= 2 ? 'He gets it over the line' : `${cap(c.Y)}, and he is in`}.`,
    `${c.R} walks it in from ${c.y <= 1 ? 'the one' : `the ${num(c.y)}`}.`.replace('walks it in', c.broke.length || c.contact !== null ? 'fights his way in' : 'walks it in'),
    `In he goes. ${c.R}, and ${c.O} has the touchdown.`,
    `${c.On} touchdown. ${c.R} behind that line, from ${num(Math.max(1, c.y))} out.`,
    `They handed it to ${c.R} and got out of the way. Touchdown.`,
  ]],
  ['td.def.int', 100, (c) => c.td && c.int, (c) => [
    `Intercepted and run back. ${c.R} scores for the defense.`,
    `${c.R} takes it from ${c.Q} and takes it all the way. ${c.D} touchdown.`,
    `The wrong team is dancing for ${c.O}. ${c.R} picks it off and scores.`.replace('The wrong team is dancing for', 'Disaster for'),
  ]],
  ['td.def.fum', 100, (c) => c.td && c.fum, (c) => [
    `Scooped up and gone. ${c.R} has a touchdown for ${c.D}.`,
    `The ball is loose, ${c.R} has it, and ${c.R} is going to score.`,
  ]],
  ['int.red', 96, (c) => c.int && c.red, (c) => [
    `Intercepted at the doorstep. ${c.R} takes the points off the board.`,
    `${c.O} had it down close, and ${c.R} has it now.`,
    `Picked off by ${c.R}. They come this far and get nothing.`,
  ]],
  ['int.deep', 95, (c) => c.int && c.air >= 18, (c) => [
    `${c.Q} threw it long for ${c.T}. ${c.R} is the one who caught it.`,
    `Intercepted, ${c.air} yards downfield. ${c.R} for ${c.D}.`,
    `${c.R} goes up and takes it away from ${c.T}.`,
  ]],
  ['int', 94, (c) => c.int, (c) => [
    `Intercepted by ${c.R}. ${c.D} ball${c.spot ? ` at ${c.spot}` : ''}.`,
    `${c.R} steps in front of it. ${c.D} has the football.`,
    `Picked off. ${c.Q} was looking for ${c.T || 'help'}, and ${c.R} got there first.`,
    `That one goes the other way. ${c.R} with the interception.`,
    `${c.R} has his hands on it, and he keeps it. Turnover, ${c.O}.`,
  ]],
  ['fumble', 94, (c) => c.fum, (c) => [
    `Fumble, and ${c.D} has it. ${c.R} comes out of there with the ball.`,
    `The ball came out. ${c.R} falls on it for the ${c.Dn}.`,
    `${c.O} gives it away. ${c.R} recovers${c.spot ? ` at ${c.spot}` : ''}.`,
  ]],
  ['fumble.kept', 80, (c) => c.w.fumble && !c.turn && !c.penalty, (c) => [
    `The ball was out for a moment, and ${c.O} got it back.`,
    `Loose ball, but the ${c.On} are on it. They were lucky there.`,
  ]],
  ['safety', 99, (c) => c.safety, (c) => [
    `Safety. ${c.K || c.D} gets him in his own end zone, two points for ${c.D}.`,
    `He never got out. Safety, ${c.D}, and they get the ball back too.`,
  ]],

  // ---- fourth and third downs -----------------------------------------------------------------------------------------
  ['fourth.stop', 93, (c) => c.stop4, (c) => [
    `Fourth down, and they stop him. ${c.D} takes over${c.spot ? ` at ${c.spot}` : ''}.`.replace('stop him', c.inc || c.away ? 'stop it' : 'stop him'),
    `Turned over on downs. ${c.O} went for it and came up ${c.pass && !c.comp ? 'empty' : c.toGo - c.y <= 1 ? 'inches short' : `${num(c.toGo - c.y)} short`}.`,
    `${c.D} holds. The offense walks off with nothing.`,
  ]],
  ['fourth.go', 90, (c) => c.first && c.down === 4 && !c.sack, (c) => [
    `They went for it, and they got it. ${c.R}, first down.`,
    `Fourth and ${num(c.toGo)}, and ${c.R} moves the chains.`,
    `They stay on the field and it pays. ${cap(c.Y)} to ${c.R}.`,
  ]],
  ['third.long', 82, (c) => c.first && c.down === 3 && c.toGo >= 8 && c.comp, (c) => [
    `Third and ${num(c.toGo)}, and ${c.Q} hits ${c.R} for ${num(c.y)}. First down.`,
    `They needed ${num(c.toGo)}. ${c.R} got ${num(c.y)}.`,
    `${c.R} at the marker and past it. First down on third and long.`,
    `That is a throw you have to make, and ${c.Q} made it. First down to ${c.R}.`,
  ]],
  ['third.pass', 78, (c) => c.first && c.down === 3 && c.comp, (c) => [
    `${c.Q} to ${c.R}, and that moves the chains.`,
    `Third down, ${c.R} is there. First down, ${c.O}.`,
    `Third and ${num(c.toGo)}, picked up. ${c.R} on the ${c.route}.`,
    `They get it. ${c.R} for ${num(c.y)}.`,
  ]],
  ['third.run', 78, (c) => c.first && c.down === 3 && c.run, (c) => [
    `Third down, on the ground, and ${c.R} has it.`,
    `${c.R} gets the ${num(c.toGo)} they needed${c.y > c.toGo + 2 ? ` and ${num(c.y - c.toGo)} more` : ''}.`.replace('the one they needed', 'the yard they needed'),
    `They trusted the line on third down. First down, ${c.R}.`,
  ]],
  ['scramble.first', 84, (c) => c.first && c.scramble, (c) => [
    `${c.Q} takes off, and he has the first down with his legs.`,
    `Nobody open, so ${c.Q} goes himself. ${cap(c.Y)} and a first down.`.replace('Nobody open, so', 'He pulls it down, and'),
    `${c.Q} out of the pocket, past the marker.`,
  ]],
  ['third.short.catch', 76, (c) => c.stop3 && c.comp && c.short > 0, (c) => [
    `Caught, but short. ${c.R} needed ${num(c.toGo)} and got ${num(Math.max(0, c.y))}.`.replace('got zero', 'got nothing'),
    `${c.K || c.D} makes the tackle ${c.short <= 1 ? 'a yard' : yards(c.short)} short of the marker.`,
    `Fourth down. ${c.R} had it, ${c.K || (c.out ? 'the sideline' : 'the defense')} had him.`,
  ]],
  ['third.stop.run', 76, (c) => c.stop3 && c.run && c.y < c.toGo, (c) => [
    `Third down, and ${c.K || c.D} closes the door. ${c.y > 0 ? `Only ${num(c.y)}` : 'Nothing'}.`,
    `They ran it on third down and did not get there.`,
    `${c.R} is met short of the line. Fourth down.`,
  ]],
  ['third.inc', 75, (c) => c.stop3 && c.inc && !c.dropped && !c.B, (c) => [
    `Incomplete, and that brings up fourth down.`,
    `${c.Q} for ${c.T || 'the sideline'}, no. ${c.D} gets the stop.`,
    `Off the mark on third down. ${c.O} has to think about a kick.`.replace('has to think about a kick', c.s.own < 58 ? 'will have to punt' : 'has a decision to make'),
  ]],

  // ---- sacks ----------------------------------------------------------------------------------------------------------
  ['sack.multi', 88, (c) => c.sack && c.rowS && c.rowS.sack >= 2, (c) => [
    `${c.S} again. That is ${num(c.rowS.sack)} sacks.`,
    `Sacked by ${c.S}, for the ${nth(c.rowS.sack)} time today.`,
    `${c.S} has been there all day. Down goes ${c.Q}.`.replace('all day', c.rowS.sack > 2 ? 'all day' : 'before'),
  ]],
  ['sack.big', 87, (c) => c.sack && c.y <= -8, (c) => [
    `Sacked. ${c.S} drops him for a loss of ${num(c.y)}.`,
    `${c.Q} kept backing up, and ${c.S} kept coming. ${cap(num(c.y))} yards lost.`,
    `Down goes ${c.Q}, ${num(c.y)} yards behind the line.`,
  ]],
  ['sack', 86, (c) => c.sack, (c) => [
    `Sacked by ${c.S}.${down(c) ? ` ${cap(down(c))}.` : ''}`,
    `${c.S} gets home. ${cap(c.Y)} lost.`.replace('Nothing lost', 'He goes down at the line'),
    `${c.Q} has nowhere to go. ${c.S} brings him down.`,
    `They get to ${c.Q}. ${c.S} with the sack.`,
    `${c.S}, and ${c.Q} is on his back.`,
  ]],

  // ---- throws ---------------------------------------------------------------------------------------------------------
  ['deep', 83, (c) => c.comp && c.air >= 25, (c) => [
    `${c.Q} went over the top. ${c.R} for ${c.y}, down to ${at(c)}.`,
    `What a throw. ${c.air} yards on the fly, and ${c.R} has it at ${at(c)}.`,
    `${c.R} ran by them. ${cap(long(c.y))} gain.`.replace('ran by them', c.sep > 2 ? 'ran by them' : 'took it in traffic'),
  ]],
  ['big.yac', 72, (c) => c.comp && c.y >= 15 && c.yac >= 10, (c) => [
    `${c.R} makes something of it. ${cap(num(c.yac))} of the ${c.y} after the catch.`,
    `Thrown for ${num(c.air)}, good for ${c.y}. ${c.R} to ${at(c)}.`.replace('Thrown for zero', 'Caught at the line'),
    `${c.R} catches it and goes. ${c.y} yards, to ${at(c)}.`,
  ]],
  ['big.pass', 71, (c) => c.comp && c.y >= 15, (c) => [
    `${c.Q} to ${c.R} for ${c.y}. First down at ${at(c)}.`.replace('First down at', c.first ? 'First down at' : 'Down to'),
    `${c.R} on the ${c.route}, ${c.y} yards.`,
    `Right there for ${c.R}. A gain of ${c.y}.`,
    `${c.y} to ${c.R}, and ${c.O} is at ${at(c)}.`,
    `${c.Q} has time, ${c.R} has room. ${c.y} yards.`.replace(`${c.Q} has time`, c.ttt > 2.7 && c.press < 0.4 ? `${c.Q} has time` : `${c.Q} lets it go`).replace(`${c.R} has room`, c.csep > 1.5 ? `${c.R} has room` : `${c.R} has it`),
  ]],
  ['contested', 73, (c) => c.comp && c.contested && c.y > 3, (c) => [
    `${c.R} takes it away from ${c.C || 'the defense'}. ${cap(c.Y)}.`,
    `Two men wanted that ball. ${c.R} came down with it.`,
    `${c.C ? `${c.C} was all over him` : 'He was covered'}, and ${c.R} caught it anyway.`,
  ]],
  ['screen', 66, (c) => c.comp && c.screen && c.y >= 5, (c) => [
    `Screen to ${c.R}, and there are blockers in front. ${cap(c.Y)}.`,
    `They let the rush come and threw it behind them. ${c.R} for ${num(c.y)}.`,
    `The ${c.play.toLowerCase().includes('screen') ? c.play.toLowerCase() : 'screen'} gets ${num(c.y)}. ${c.R} with the convoy.`,
  ]],
  ['screen.dead', 66, (c) => c.comp && c.screen && c.y < 2, (c) => [
    `The screen goes nowhere. ${c.K || c.D} was waiting for ${c.R}.`,
    `${c.K || 'The defense'} smelled the screen. ${c.y < 0 ? `A loss of ${num(c.y)}` : 'Nothing there'}.`,
  ]],
  ['first.pass', 60, (c) => c.comp && c.first, (c) => [
    `${c.R}, ${num(c.y)} yards and a first down.`,
    `${c.Q} to ${c.R}, first down.`,
    `That will move the sticks. ${c.R} for ${num(c.y)}.`,
    `First down, ${c.R}, at ${at(c)}.`,
    `${c.R} has it, and it is a first down.`,
    `On the ${c.route} to ${c.R}. First down.`,
  ]],
  ['pass.mid', 50, (c) => c.comp && c.y >= 4, (c) => [
    `${c.R} for ${num(c.y)}. ${cap(down(c) || 'first down')}.`,
    `${c.Q} to ${c.R}, ${c.Y}.`,
    `Complete to ${c.R}. ${cap(down(c) || 'first down')} coming up.`,
    `${c.R} on the ${c.route}. ${c.K ? `${c.K} makes the stop after` : 'Good for'} ${num(c.y)}.`,
    `${cap(c.Y)} to ${c.R}${c.K ? `, ${c.K} on the tackle` : ''}.`,
    `Out quickly to ${c.R}, and he gets ${num(c.y)}.`.replace('Out quickly to', c.ttt < 2.2 ? 'Out quickly to' : 'He settles on'),
    `${c.R} brings it in and goes down at ${at(c)}.`,
  ]],
  ['pass.short', 48, (c) => c.comp && c.y >= 1 && c.y < 4, (c) => [
    `${c.R} has it, and ${c.K || 'the defense'} has him. ${cap(c.Y)}.`,
    `Short to ${c.R}. Only ${num(c.y)}.`,
    `${c.K ? `${c.K} is right there` : 'They close on him'}. ${cap(c.Y)} for ${c.R}.`,
    `Caught by ${c.R}, but it does not go far. ${cap(down(c) || c.Y)}.`,
  ]],
  ['pass.loss', 55, (c) => c.comp && c.y < 1, (c) => [
    `${c.R} catches it and loses ${c.y ? num(c.y) : 'nothing but a down'}. ${c.K ? `${c.K} was on him at once.` : ''}`.trim(),
    `No gain for ${c.R}. ${c.K || 'The defense'} read it all the way.`.replace('No gain', c.y < 0 ? `A loss of ${num(c.y)}` : 'No gain'),
    `Complete, for ${c.y < 0 ? `a loss of ${num(c.y)}` : 'nothing'}.`,
  ]],
  ['drop', 79, (c) => c.inc && c.dropped, (c) => [
    `${c.T} drops it.`,
    `Right through the hands of ${c.T}.`,
    `${c.T} had it, and then he did not.`,
    `That is a drop. ${c.T} knows it.`,
  ]],
  ['breakup.deep', 77, (c) => c.inc && c.B && c.air >= 18, (c) => [
    `Deep for ${c.T}, and ${c.B} knocks it away.`,
    `${c.B} was with him every step. Broken up, ${c.air} yards downfield.`,
  ]],
  ['breakup', 70, (c) => c.inc && c.B, (c) => [
    `Broken up by ${c.B}.`,
    `${c.B} gets a hand in there. Incomplete.`,
    `For ${c.T}, and ${c.B} knocks it down.`,
    `${c.T} had a chance at it. ${c.B} took the chance away.`,
    `${c.B} says no.`,
  ]],
  ['inc.deep', 64, (c) => c.inc && c.air >= 20, (c) => [
    `Deep for ${c.T}, and it falls out of reach.`,
    `${c.Q} took his shot. Nothing there.`,
    `Long ball for ${c.T}, incomplete.`,
  ]],
  ['inc', 52, (c) => c.inc, (c) => [
    `Incomplete, looking for ${c.T || 'a friend'}.`.replace('looking for a friend', 'nobody there'),
    `${c.Q} to ${c.T || 'nobody'}, no good. ${cap(down(c) || 'fourth down')}.`,
    `On the ground. ${cap(down(c) || 'fourth down')}.`,
    `${c.Q} misses ${c.T || 'everybody'}.`,
    `Not close to ${c.T || 'anybody'}. ${cap(down(c) || 'fourth down')}.`.replace('Not close to', c.sep > 3 ? 'He was open, and the throw misses' : 'Tight window, and it falls short of'),
  ]],
  ['away', 58, (c) => c.away && !c.quick, (c) => [
    `${c.Q} throws it away.`,
    `Nothing there, and ${c.Q} puts it in the stands.`,
    `Out of bounds, on purpose. ${cap(down(c) || 'fourth down')}.`,
    `${c.Q} lives for another down.`,
  ]],

  // ---- runs -----------------------------------------------------------------------------------------------------------
  ['run.long', 81, (c) => c.run && c.y >= 20 && !c.turn, (c) => [
    `${c.R} breaks loose. ${c.y} yards, all the way to ${at(c)}.`,
    `There he goes. ${c.R}, ${c.y} yards before anybody gets him.`,
    `A big one for ${c.R}. ${c.y} on the ground.`,
  ]],
  ['run.big', 69, (c) => c.run && c.y >= 10 && !c.turn, (c) => [
    `${c.R} through the hole and gone for ${c.y}.`,
    `Room to run, and ${c.R} uses it. ${c.y} yards and a first down.`.replace(' and a first down', c.first ? ' and a first down' : ''),
    `${c.R} for ${c.y}, out to ${at(c)}.`,
    `${c.play}, and ${c.R} takes it for ${c.y}.`,
    `${c.K || 'The defense'} finally gets him after ${c.y}.`,
  ]],
  ['run.broken', 68, (c) => c.run && c.broke.length && c.y >= 4 && !c.turn, (c) => [
    `${c.R} runs right through ${c.brokeFrom}. ${cap(c.Y)}.`,
    `${c.brokeFrom} had him and could not hold him. ${c.R} for ${num(c.y)}.`,
    `${c.R} shakes off ${c.broke.length > 1 ? `${num(c.broke.length)} tackles` : c.brokeFrom} and gets ${num(c.y)}.`,
  ]],
  ['run.move', 65, (c) => c.run && c.move && c.y >= 5 && !c.turn, (c) => [
    `${{ juke: 'One cut', spin: 'He spins out of it', hurdle: 'Over the top' }[c.move]}, and ${c.R} picks up ${num(c.y)}.`,
    `${c.R} makes a man miss. ${cap(c.Y)}.`.replace('makes a man miss', { juke: 'makes a man miss', spin: 'spins away', hurdle: 'leaves his feet and keeps going' }[c.move]),
  ]],
  ['run.first', 59, (c) => c.run && c.first, (c) => [
    `${c.R}, and that is enough for the first down.`,
    `First down on the ground. ${c.R}, ${num(c.y)}.`,
    `${c.R} gets ${num(c.y)}, and the chains move.`,
  ]],
  ['run.good', 50, (c) => c.run && c.y >= 5, (c) => [
    `${c.R} for ${num(c.y)}.`,
    `Good push up front. ${c.R} gets ${num(c.y)}.`.replace('Good push up front', c.contact === null || c.contact > 2 ? 'Good push up front' : 'He had to work for it'),
    `${c.R}, ${c.Y}. ${cap(down(c) || 'first down')}.`,
    `${cap(num(c.y))} on ${/^[aeiou]/i.test(c.play) ? 'an' : 'a'} ${c.play.toLowerCase()}. ${c.R} is down at ${at(c)}.`,
    `${c.K ? `${c.K} brings him down after` : 'He slides forward for'} ${num(c.y)}.`,
  ]],
  ['run.some', 46, (c) => c.run && c.y >= 2 && c.y < 5, (c) => [
    `${c.R} for ${num(c.y)}.`,
    `${c.R} into the pile, ${c.Y}.`,
    `${c.K ? `${c.K} is there` : 'They fill the hole'}. ${cap(c.Y)} for ${c.R}.`,
    `Not much. ${c.R} gets ${num(c.y)}, ${down(c) || 'and they line up again'}.`,
    `${c.R} up the middle for ${num(c.y)}.`.replace('up the middle', c.wide > 6 ? 'to the outside' : 'up the middle'),
    `${c.R} leans on it for ${c.Y}.`,
    `A crowd at the line, and ${c.R} takes ${num(c.y)} out of it.`,
  ]],
  ['run.none', 56, (c) => c.run && c.y >= 0 && c.y < 2 && !c.turn, (c) => [
    `${c.K ? `${c.K} meets him in the hole` : 'Nowhere to go'}. ${c.y ? 'One yard' : 'No gain'}.`,
    `${c.R} runs into a wall.`,
    `They try ${c.R} inside, and ${c.y ? 'he gets a yard' : 'nothing gives'}.`.replace('inside', c.wide > 6 ? 'outside' : 'inside'),
    `${c.D} wins that one up front. ${cap(down(c) || '')}.`.replace(' .', ''),
    `${c.K ? `${c.K} and friends` : 'A crowd'} at the line. ${c.y ? 'A yard for' : 'Nothing for'} ${c.R}.`,
    `${c.play}, and it is read. ${cap(down(c) || 'no gain')}.`,
    `Stopped. ${c.K || `The ${c.Dn}`} ${c.K ? 'makes the play' : 'make the play'}.`,
    `Nothing there for ${c.R}. ${cap(down(c) || '')}.`.replace(' .', ''),
  ]],
  ['run.loss', 62, (c) => c.run && c.y < 0 && !c.turn, (c) => [
    `${c.K || c.D} gets into the backfield. ${c.R} loses ${num(c.y)}.`,
    `Hit behind the line. A loss of ${num(c.y)}.`,
    `${c.R} never got started. ${c.K ? `${c.K} saw to that` : `${cap(c.Y)} lost`}.`,
  ]],
  ['scramble', 63, (c) => c.scramble && c.y > 0, (c) => [
    `${c.Q} keeps it himself and gets ${num(c.y)}.`,
    `${c.Q} on the run. ${cap(c.Y)}.`,
    `He pulls it down and takes the ${num(c.y)} that are there.`.replace('the one that are there', 'the yard that is there'),
  ]],
  ['scramble.none', 62, (c) => c.scramble, (c) => [
    `${c.Q} tries to run and gets back to the line, no further.`,
    `${c.Q} looks for a way out and does not find one.`,
  ]],
  ['kneel', 90, (c) => c.quick === 'kneel', (c) => [`${c.Q} takes a knee.`, `Down on a knee, and the clock runs.`, `${c.Q} goes down on purpose. The clock is his friend.`]],
  ['spike', 90, (c) => c.quick === 'spike', (c) => [`Spiked. The clock stops at ${clockWords(c.clock)}.`, `${c.Q} kills the clock with ${clockWords(c.clock)} left.`]],

  // ---- tries ----------------------------------------------------------------------------------------------------------
  ['two.good', 96, (c) => c.trying && !c.special && c.kick && /Two points/.test(c.kick.title), (c) => [
    `They get the two. ${c.score}.`,
    `Two points. ${c.R || c.O} is in, and it is ${c.score}.`,
  ]],
  ['two.bad', 95, (c) => c.trying && !c.special && !c.penalty, (c) => [
    `The two-point try is no good. ${c.score}.`,
    `${c.D} keeps them out. No extra points.`,
  ]],
];

/** Kicks. k = c.kick, the card with the ruling; sp = the kick itself. */
/** "Orlando at their own 29", not "Orlando at the Orlando 29". */
const theirs = (c) => c.spot.replace(`the ${c.D} `, 'their own ');
export const KICKS = [
  ['fg.good.long', 90, (c, sp) => sp.kind === 'fieldgoal' && sp.good && sp.dist >= 50, (c, sp, K) => [
    `Good, from ${sp.dist} yards. ${K} has a big leg.`,
    `${sp.dist} yards, and it is through. ${c.score}.`,
    `${K} drills it from ${sp.dist}.`,
  ]],
  ['fg.good.post', 91, (c, sp) => sp.kind === 'fieldgoal' && sp.good && sp.post, (c, sp, K) => [`Off the post, and in. ${K} will take it.`, `It hits the upright and drops through. Three points, somehow.`]],
  ['fg.good', 80, (c, sp) => sp.kind === 'fieldgoal' && sp.good, (c, sp, K) => [
    `${K} from ${sp.dist}, and it is good. ${c.score}.`,
    `Right down the middle. Three points for ${c.O}.`.replace('Right down the middle', Math.abs(sp.strike || 0) < 0.15 ? 'Right down the middle' : 'It sneaks through'),
    `The field goal is good. ${c.score}.`,
    `${K} makes no mistake. ${sp.dist} yards.`,
  ]],
  ['fg.block', 95, (c, sp) => sp.kind === 'fieldgoal' && sp.blocked, (c, sp, K, B) => [`Blocked. ${B} got a hand on it.`, `It never cleared the line. ${B} with the block.`]],
  ['fg.post', 92, (c, sp) => sp.kind === 'fieldgoal' && !sp.good && sp.post, (c, sp, K) => [`Off the upright, no good.`, `The post keeps it out. ${K} cannot believe it.`]],
  ['fg.short', 88, (c, sp) => sp.kind === 'fieldgoal' && !sp.good && sp.short, (c, sp, K) => [`Short. ${K} did not have the distance from ${sp.dist}.`, `It dies in front of the bar. No good from ${sp.dist}.`]],
  ['fg.wide', 86, (c, sp) => sp.kind === 'fieldgoal' && !sp.good, (c, sp, K) => [`Wide ${sp.missSide || 'of it'}. ${K} misses from ${sp.dist}.`, `No good. It slides ${sp.missSide || 'away'}, and ${c.O} gets nothing.`, `${K} pushed it wide ${sp.missSide || ''}.`.replace(' .', '.')]],
  ['pat.block', 94, (c, sp) => sp.kind === 'pat' && sp.blocked, (c, sp, K, B) => [`The extra point is blocked. ${B} got up there.`]],
  ['pat.miss', 90, (c, sp) => sp.kind === 'pat' && !sp.good, (c, sp, K) => [`He missed the extra point. ${c.score}.`, `The kick is no good. That point may matter.`]],
  ['pat', 40, (c, sp) => sp.kind === 'pat', (c, sp, K) => [`The kick is good. ${c.score}.`, `${K} adds the point.`, `Extra point is good.`, `And the point after. ${c.score}.`, `Right down the middle from ${K}.`, `${K} tacks it on. ${c.score}.`]],
  ['punt.fake.td', 101, (c, sp) => sp.fake && c.td, (c, sp) => [`It was a fake, and nobody touched him until it was too late. Touchdown, ${c.O}.`, `They never kicked it. The fake goes all the way for ${c.O}.`]],
  ['punt.fake', 98, (c, sp) => sp.fake && c.nt === c.o, (c) => [`It is a fake, and it works. First down, ${c.O}.`, `They never kicked it. ${c.O} runs for the first down.`]],
  ['punt.fake.no', 98, (c, sp) => sp.fake && c.nt === c.d, (c) => [`It was a fake, and it did not work. ${c.D} ball at ${c.spot}.`, `They never kicked it, and ${c.D} stops him. Turnover on downs.`]],
  ['punt.block', 95, (c, sp) => sp.kind === 'punt' && sp.blocked, (c, sp, K, B) => [`The punt is blocked. ${B} came right through.`, `Blocked. ${B} got there before the foot did.`]],
  ['punt.muff', 94, (c, sp) => sp.kind === 'punt' && sp.muff && c.nt === c.o, (c) => [`He drops the punt, and ${c.O} has the ball back.`, `Muffed. The ${c.On} fall on it.`]],
  ['punt.pin', 82, (c, sp) => sp.kind === 'punt' && c.nt === c.d && c.nspot <= 10, (c, sp, K) => [`${K} has them pinned at the ${num(Math.max(1, c.nspot))}.`, `A beauty from ${K}. ${c.D} starts at its own ${num(Math.max(1, c.nspot))}.`]],
  ['punt.back', 84, (c, sp, K, B, back) => sp.kind === 'punt' && back >= 15, (c, sp, K, B, back, R) => [`${R} found a lane and brought it back ${back}.`, `${back} yards for ${R} on the return. ${c.D} is in business at ${c.spot}.`]],
  ['punt.fair', 45, (c, sp) => sp.kind === 'punt' && sp.fair, (c, sp, K) => [`Fair catch at ${c.spot}.`, `Fair catch. ${c.D} ball at ${c.spot}.`, `High enough that nobody runs. Fair catch, ${c.spot}.`]],
  ['punt.tb', 50, (c, sp) => sp.kind === 'punt' && c.kick && /Touchback/.test(c.kick.title), (c) => [`Into the end zone. Touchback.`, `It bounces through. ${c.D} gets it at the 20.`]],
  ['punt', 44, (c, sp) => sp.kind === 'punt', (c, sp, K) => [`${c.D} will take over at ${c.spot}.`, `Down it goes at ${c.spot}. ${c.D} ball.`, `${K} gets it away, and it is ${c.D} football at ${c.spot}.`]],
  ['ko.fum', 97, (c, sp) => /kick/.test(sp.kind) && c.w.fumble && c.nt === c.o, (c) => [`He coughed it up on the return, and ${c.O} has it back.`, `Fumble on the return. ${c.O} kicked it and ${c.O} has it.`]],
  ['ko.td', 100, (c) => c.td, (c) => [`All the way back. ${c.R} for a touchdown.`, `Nobody caught him. ${c.R} runs it all the way back.`]],
  ['ko.back', 85, (c, sp, K, B, back) => back >= 32, (c, sp, K, B, back, R) => [`${R} brings it out to ${c.spot}. A ${back}-yard return.`, `Good return by ${R}, ${back} yards.`]],
  ['onside.got', 98, (c, sp) => sp.kind === 'onside' && c.nt === c.o, (c) => [`They got it. ${c.O} has the onside kick.`, `The onside kick works, and ${c.O} is still alive.`]],
  ['onside', 90, (c, sp) => sp.kind === 'onside', (c) => [`${c.D} is on it. The onside kick fails.`, `No luck for ${c.O}. ${c.D} has the ball and the clock.`]],
  ['ko.tb', 20, (c) => c.kick && /Touchback/.test(c.kick.title), (c) => [`Touchback. ${c.D} starts at ${theirs(c)}.`, `Through the end zone. ${c.D} at ${theirs(c)}.`]],
  ['ko.foul', 60, (c) => c.kick && /bounds|short/.test(c.kick.title), (c) => [`That one is a gift. ${c.D} starts at ${theirs(c)}.`]],
  ['ko', 25, () => true, (c, sp, K, B, back, R) => [`${R ? `${R} out to` : 'Down at'} ${c.spot}.`, `${c.D} will start at ${theirs(c)}.`, `Brought out to ${c.spot}. First and ten, ${c.D}.`, `They cover the kick well enough. ${c.D} from ${theirs(c)}.`, `${R ? `${R} is wrapped up` : 'That one stops'} at ${c.spot}.`, `Here comes the ${c.Dn} offense, at ${theirs(c)}.`]],
];

/** What the referee said. f = the foul, name = its name, who = the man, taken = the yards were walked off. */
export const FLAGS = {
  falseStart: (c, who) => [`Flag before the snap. ${who} moved early.`, `False start, ${who}. That is five yards.`, `${who} jumped. They will do it again from five yards back.`],
  delay: (c, who, t) => [`Too slow. Delay of game on ${t}.`, `The play clock got them. Five yards against ${t}.`],
  encroachment: (c, who) => [`${who} jumped into the neutral zone. Five free yards.`, `${who} could not wait.`], neutralZone: (c, who) => [`${who} drew them out of their stance. Five yards.`, `Neutral zone infraction on ${who}.`],
  offside: (c, who, t) => [`${who} was offside. Five yards.`, `A flag on ${who}, who left too soon.`],
  holding: (c, who, t) => [`Holding, ${who}. That is ten yards back.`, `They got ${who} with a handful of jersey. Ten yards.`, `Holding on ${t}, and the play comes back.`],
  dpi: (c, who) => [`Pass interference on ${who}. The ball goes to the spot.`, `${who} got there early, and it costs a lot.`], opi: (c, who) => [`Offensive interference. ${who} pushed off.`],
  defHolding: (c, who) => [`${who} held his man. Five yards and a first down.`], illegalContact: (c, who) => [`Illegal contact on ${who}, and it is an automatic first down.`],
  roughPasser: (c, who) => [`Roughing the passer. ${who} hit him late, and that is 15.`, `${who} arrives after the ball is gone. Fifteen yards.`],
  faceMask: (c, who) => [`Face mask on ${who}. Fifteen yards.`, `${who} had the mask. That is 15.`], horseCollar: (c, who) => [`Horse collar on ${who}. Fifteen yards.`],
  grounding: (c, who) => [`Intentional grounding. They lose the yards and the down.`], unnecessary: (c, who) => [`Unnecessary roughness, ${who}. A foolish 15.`], blockBack: (c, who) => [`Block in the back on ${who}. The return comes back.`],
  roughKicker: (c, who) => [`Roughing the kicker. ${who} gives them a first down.`], runKicker: (c, who) => [`${who} ran into the kicker. Five yards.`],
  other: (c, who, t, name) => [`A flag on ${t}. ${name}.`],
  declined: (c, who, t, name) => [`The flag is declined.`, `${name} on ${who}, declined. The play stands.`],
};

/** While the ball is live. Three or four words, or nothing. */
export const LIVE = {
  deep: (x) => [`${x.Q} goes deep.`, `Long ball for ${x.T}.`, `${x.Q} wants ${x.T}, deep.`, `He lets it go for ${x.T}.`, `Down the field, ${x.T}.`, `He's looking for ${x.T}.`, `Here's a shot for ${x.T}.`, `Up top, ${x.T}.`],
  deepCaught: (x) => [`He's got it.`, `Caught.`, `${x.R} has it.`, `Hauled in.`, `And ${x.R} pulls it in.`],
  loose: (x) => [`Ball's out!`, `It's loose!`, `Fumble!`],
  int: (x) => [`Picked off!`, `Intercepted!`, `${x.R} has it!`],
  open: (x) => [`${x.R} has room.`, `${x.R}, into the open.`, `Look out, ${x.R}.`, `${x.R} is loose.`, `He's through.`, `There's the corner.`.replace("There's the corner", x.wide ? "There's the corner" : 'He finds a crease')],
  gone: (x) => [`${x.R}, all alone.`, `Nothing but grass ahead.`, `Nobody in front of ${x.R}.`, `He has them all behind him.`, `Everybody is chasing ${x.R}.`],
  block: (x) => [`Blocked!`],
  ret: (x) => [`${x.R} has a lane.`, `${x.R}, still going.`],
  fgUp: (x) => [`${x.dist} yards. The kick is up.`, `${x.K} from ${x.dist}.`],
};
export { day, times };
