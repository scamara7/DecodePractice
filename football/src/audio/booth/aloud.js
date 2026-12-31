// The booth out of recordings. Two men once said a few hundred short things (tools/audio/voices.json); here stands when which of them is
// true. The first man shouts what happens while it happens and says little afterwards, the second says why. A line is a list of clips
// and a clip is called by its words: with "!" it is shouted, with "." it is said. Nothing is said twice in a game, except names, yards,
// downs and the marks a runner passes. What the booth writes when nobody can hear it (calls.js, why.js) is richer, because reading is quick.
import { YD } from '../../core/units.js';
import { num, cap } from './words.js';

/** What may be said again and again. */
const OFTEN = /^((First|Second|Third|Fourth) and \w+|A (gain|loss) of \w+|\w[\w. ]* takes over|He's at the thirty|(To the|The) (five|ten|twenty|thirty|forty)|Touchback|Fair catch)[.!]$/;
/** The breath between two clips of a sentence, after a shout, a statement and a question. */
export const GAP = { '!': 0.09, '.': 0.2, '?': 0.16 };
const NTH = ['', 'First', 'Second', 'Third', 'Fourth'];

/** While the ball is live. [how much it matters 0..9: the louder moment cuts into the smaller one, lines] */
const SHOUT = {
  deep: [5, ["He's going deep!", 'Here comes the long ball!']], open: [5, ["He's wide open!", "He's got a man!"]], hurried: [4, ["He's hit as he throws!"]], rid: [3, ['He gets rid of it!']],
  rush: [3, ['Here comes the rush!', 'He is in trouble!']], escapes: [4, ['He escapes!']], runs: [4, ["He's going to run for it!"]],
  caught: [6, ["It's caught!", 'Caught! What a catch!', 'What a throw! What a catch!']], fought: [6, ['Reaches out, and he has it!', 'He goes up and gets it!', 'Caught! What a catch!']], dropped: [6, ['Oh, he dropped it!', 'Right through his hands!']], broken: [6, ['Broken up!', 'Knocked away! Great defense!']],
  hole: [4, ['A big hole!']], corner: [3, ["He's to the outside!", 'Turns the corner!']], side: [4, ['Down the sideline!']], loose: [5, ["He's got room!", "He's got a lane!", 'There he goes!', 'He is loose!', 'Look out!', 'He breaks it open!']], one: [5, ['One man to beat!']],
  gone: [7, ["He's gone! Nobody's going to catch him!", "He's got nothing but green grass in front of him!"]], chase: [7, ['He could go all the way!', 'Somebody has to catch him!']], back: [7, ["He's going to take it all the way back!"]],
  through: [6, ['He ran right over him!', 'He ran through him like he was not even there!']], arm: [6, ['What a stiff arm!', 'He threw him aside!', 'Get off me!']], breaks: [5, ['Breaks a tackle!', 'Shakes him off!', 'Still on his feet!']], again: [6, ['Breaks another one!', 'Still going!', 'He will not go down!', 'Look at him go!', 'He will not be denied!']],
  move: [6, ['Oh, what a move!', 'He left him standing there!']], fell: [7, ['He broke his ankles!']], spin: [5, ['Spins away!']], misses: [5, ['He makes a man miss!']], hurdle: [7, ['He hurdled him! Are you kidding me?', 'He jumped right over him!']],
  hit: [6, ['Oh! What a hit!', 'He got hammered!', 'Boom! He got leveled!', 'He got lit up!', 'Flattened!', 'What a collision!', 'Oh, my goodness!', 'He dropped him!', 'Oh, that one hurt!', 'Oh, he crushed him!']],
  Blindside: [7, ['He never saw him coming! Blindsided!']], Sandwich: [7, ['He got hit from both sides!']], Flipped: [7, ['He flipped him! Upside down!']], Upended: [6, ['He took his legs right out!']], wall: [5, ['He ran into a wall!']], chest: [6, ['Right in the chest!']],
  sack: [8, ['Sacked! Down he goes!', 'They got him! What a rush!', "He's buried! Nowhere to go!", 'They bring him down!']], sackBig: [8, ['Sack! A huge loss!']], sackMore: [8, ['Another sack!', 'Down he goes again!']], sackMan: [8, ['They cannot block him!']],
  out: [9, ['Fumble! The ball is out!', 'The ball is loose!']], scramble: [7, ["It's a scramble for the football!"]], theirs: [8, ['The defense has it!', "They've got it! Turnover!"]], change: [8, ["They've got it! Turnover!"]], ours: [8, ['The offense falls on it! Wow, were they lucky!']],
  int: [9, ['Intercepted!', 'Interception! What a play by the defense!']], intEasy: [9, ['Picked off! He threw it right to him!']], intRun: [6, ["It's picked off! He's coming back the other way!"]],
  up: [5, ["It's up!"]], good: [8, ['And it is good!']], far: [8, ['He got all of it! That is good!']], no: [8, ['It is no good!', 'No good! He missed it!', 'Wide of it! No good!']], post: [8, ['Off the upright!']], block: [9, ['Blocked! They blocked it!', 'They got a hand on it!']],
  safety: [9, ['Safety! Tackled in the end zone!']], fake: [8, ["They're going for it! Fourth down!", 'Unbelievable!']],
  tdCatch: [9.5, ['Caught in the end zone! Touchdown!']], tdFree: [9.5, ['Nobody near him! Touchdown!']], tdPush: [9.5, ['He punches it in! Touchdown!', 'He gets in! Touchdown!']], tdOver: [9.5, ['He goes over the top! Touchdown!']], tdWalk: [9.5, ['He walks in! Touchdown!', 'Nobody touched him! Touchdown!']], tdRun: [9.5, ['Touchdown! What a run!']], tdAny: [9.5, ["He's in! Touchdown!", 'Touchdown!']], tdPick: [9.5, ['Pick six! Touchdown, defense!', 'They take it all the way back! Touchdown!']], tdBack: [9.5, ['They take it all the way back! Touchdown!']], tdMore: [9.5, ['Another touchdown!']],
};
/** Only true as long as the play goes on. */
const RUNNING = /^(deep|open|hurried|rid|rush|escapes|runs|hole|corner|side|loose|one|gone|chase|back|breaks|again|scramble|intRun|up)$/;
const MARKS = [[40, ['To the forty!']], [30, ["He's at the thirty!", 'To the thirty!']], [20, ['The twenty!', 'To the twenty!']], [10, ['The ten!', 'To the ten!']], [5, ['The five!']]];

/** After the whistle, the first man: the first rule that fits and has something new to say. n: the name of the man with the ball, G: the yards, both only if there is a clip. */
const CALLS = [
  [(c) => c.trying && !c.special, (c) => [/Two/.test(c.kick?.title) ? ['Two points! They got the two!'] : ['They stopped him short! No two points!']]],
  [(c, t) => c.td && t.state, (c, t) => [[t.state]]],
  [(c) => c.td && (c.y >= 15 || c.broke.length > 1), () => [['What a play!'], ['Unbelievable!'], ['How about that!']]],
  [(c) => c.td || c.trying || c.safety, () => []],
  [(c, t) => t.big >= 0.5 && !c.turn, () => [['Did you hear that?']]],
  [(c) => c.turn, (c, t) => { t.over = true; return [[`${c.D} takes over.`]]; }],
  [(c) => c.stop && !c.inc && !c.away && !c.sack && c.own + c.y >= 97.5, () => [['Stopped at the goal line!'], ['They keep him out!']]],
  [(c) => c.stop4, () => [['They stop him! Turnover on downs!'], ['What a stop!']]],
  [(c, t) => c.sack && !t.sacked, (c, t) => [['They get to him behind the line.', ...(t.G || [])], ['He goes down.', ...(t.G || [])]]],
  [(c, t) => c.sack && c.s.dur > 3.4 && t.roll < 0.5, () => [['He had nowhere to throw it.'], ['The pocket falls apart.']]],
  [(c) => c.sack, (c, t) => (t.G ? [t.G] : [])],
  [(c) => c.conv && (c.down === 4 || c.late || c.y >= 10), (c, t) => [['They got it! First down!'], ['And he has the first down!'], ['He moves the chains!'], ['First down!']].map((l) => (t.name && !t.named ? [t.name + '!', ...l] : l))],
  [(c) => c.first && c.y >= 23, (c, t) => [["That's a big gain."], ['Better than twenty yards on that one.'], ['A nice chunk of yards.']].map((l) => (t.name && !t.named ? [t.name + '.', ...l] : l))],
  [(c) => c.first && c.y >= 12, (c, t) => [t.G, ["That's a big gain."], ['A nice chunk of yards.', 'Another first down.'], ['Good yardage on that one.']].filter(Boolean).map((l) => (t.name && !t.named ? [t.name + '.', ...l] : l))],
  [(c) => c.first, (c, t) => [["That's a first down."], ['Enough for the first down.'], ['And that moves the chains.'], ['They move the sticks.'], c.y >= c.toGo + 3 && ['Plenty for the first down.'], ['They keep moving.'], t.name && [t.name + '.', 'Another first down.'], t.name && [t.name + '.', ...(t.G || [])], ['First down!']].filter(Boolean)],
  [(c) => c.away, () => [['Throws it away.'], ['He had nowhere to throw it.']]],
  [(c, t) => c.stop3 && c.y <= 3 && t.roll < 0.4, (c, t) => [t.dropped || t.broken ? null : [c.inc ? 'Incomplete.' : c.y <= 0 ? 'No gain on the play.' : 'Not much there.', "That'll bring up fourth down."], ["That'll bring up fourth down."]]],
  [(c, t) => c.inc && (t.dropped || t.broken), () => []],
  [(c) => c.inc, (c, t) => [t.miss === 'long' && ['Overthrown.'], t.miss === 'long' && ['A little too far.'], t.miss === 'long' && ['He could not get to it.'], t.miss === 'behind' && ['Thrown behind him.'], t.miss === 'near' && ['Off his fingertips.'], t.miss === 'wide' && ['Nobody there.'], c.press > 0.6 && ['He had to hurry that one.'], ['Incomplete.'], ['The pass is incomplete.'], ['And it is incomplete.'], ['It falls to the ground.'], ['It hits the turf.'], ['That one gets away from him.']].filter(Boolean)],
  [(c) => c.out && c.y >= 2, (c, t) => [['Pushed out of bounds.', ...(t.G || [])], ['Out of bounds.', ...(t.G || [])]]],
  [(c) => c.comp && c.y <= 3, (c, t) => [["Caught, and he's brought down."], ['Brought down right away.'], ['They close on him quickly.'], ['Not much there.'], c.y > 1 && ['Just a couple.'], c.y > 0 && ['A short gain.'], c.y > 0 && t.name && t.G && [t.name + '.', ...t.G]].filter(Boolean)],
  [(c) => c.comp, (c, t) => { const g = t.G || []; return [t.name && !t.named && [t.name + '.', ...g], ['Finds his man.', ...g], ['Right on target.', ...g], ['He makes the catch.', ...g], ['Got it to him.', ...g], ['Complete.', ...g], c.ttt < 2.1 && ['A quick throw, complete.', ...g], c.y >= 8 && ['Good yardage on that one.'], c.y >= 10 && ['A nice chunk of yards.'], ["That's a nice pickup."], t.name && [t.name + '.', ...g]].filter(Boolean); }],
  [(c) => c.scramble && c.y >= 1, (c, t) => [['He tucks it and runs.', ...(t.G || [])], ['He keeps it himself.', ...(t.G || [])]]],
  [(c, t) => c.y <= -1, (c, t) => [c.contact < -0.5 && ['They met him in the backfield!'], c.y <= -2 && ['Dropped behind the line!'], ['A loss on the play.'], ['He goes backwards on that one.'], c.contact < 0 && ['They get to him behind the line.'], t.G].filter(Boolean)],
  [(c) => c.y <= 1, (c) => [c.y <= 0 && ['No gain on the play.'], c.K && ['Stuffed! Nothing there!'], ['Stopped at the line.'], ['The defense was ready for it.'], ['Met at the line.'], ['Nowhere to run.'], c.y > 0 && ['A yard, maybe two.'], ['Wrapped up right there.']].filter(Boolean)],
  [(c) => c.y <= 4, (c, t) => [t.name && t.G && [t.name + '.', ...t.G], ['A short gain.'], c.y > 2 && ['He picks up a few.'], c.y > 2 && ['He falls forward for a few.'], c.y < 3 && ['Just a couple.'], c.y < 3 && ['Not much there.'], ['He gets what is there.'], ['Brought down right away.'], t.name && t.G && [t.name + '.', ...t.G]].filter(Boolean)],
  [() => true, (c, t) => { const g = t.G || []; return [t.name && !t.named && [t.name + '.', ...g], ['A good gain.'], ['He finds a little room.', ...g], ['A solid gain.'], ["That's a nice pickup."], c.y >= 8 && ['Good yardage on that one.'], c.y >= 10 && ['A nice chunk of yards.'], t.name && [t.name + '.', ...g]].filter(Boolean); }],
];

/** The second man: [weight, when, lines]. The heaviest that fits and that has something new to say. */
const REASONS = [
  [90, (c, t) => t.big >= 0.45 && !c.td && !c.turn, ['Oh, you could hear that one from up here!', 'He is going to feel that one tomorrow.', 'I felt that one all the way up here.', "That's a football play right there.", 'Welcome to the big leagues.']],
  [86, (c, t) => t.big >= 0.45 && t.solid && !c.td, ['That is how you tackle. Head up, and run your feet.']],
  [92, (c) => c.int && c.press > 0.6, ['The pressure made that happen.', 'He threw that one with a man in his face.']],
  [91, (c) => c.int && c.sep < 1.3, ["That's a bad decision, and he knows it."]],
  [89, (c) => c.int && c.press < 0.35 && c.ttt < 2.6, ['He stared his man down the whole way.']],
  [88, (c) => c.int, ['He was sitting on that route.', 'You just cannot give the ball away like that.', 'He wants that one back.']],
  [90, (c) => c.fum, ['Two hands on the ball in traffic. Two hands.', 'You just cannot give the ball away like that.']],
  [88, (c) => c.td && !c.turn && c.y >= 15 && (c.broke.length || c.missed > 0), ["One missed tackle, and that's six points."]],
  [87, (c) => c.td && c.comp && c.csep > 4, ['You cannot leave a man that open.']],
  [85, (c) => c.td && c.run && c.y <= 12, ['That touchdown belongs to the big guys up front.']],
  [84, (c) => c.td && !c.turn && c.drive && c.drive.plays >= 6, ['That is how you finish a drive.', 'They had no answer for that.']],
  [83, (c) => c.td && !c.turn && c.y >= 20, ['I could watch that again right now.', 'They had no answer for that.']],
  [82, (c) => c.td && c.q >= 3 && c.by_ <= 7, ["We've got a ball game."]],
  [70, (c) => c.td && !c.turn, ['They had no answer for that.', 'That is how you finish a drive.', 'I could watch that again right now.']],
  [84, (c, t) => t.trick, ['Are you kidding me? That is special.', 'That poor defender is still looking for him.']],
  [83, (c, t) => t.arm, ['Now that is a stiff arm.', 'Tackling is about heart, and he did not have it there.']],
  [80, (c) => c.broke.length > 0 && c.y >= 4, ["You've got to bring more than an arm to tackle that man.", 'He just wanted it more.']],
  [82, (c) => c.contested && c.comp && c.y >= 8, ['Great throw. Even better catch.']],
  [78, (c) => c.comp && c.air >= 10 && c.csep < 1.6, ['He put that right on the money.', 'Great throw. Even better catch.']],
  [79, (c) => c.comp && c.pa && c.y >= 11, ['The fake did it. Everybody bit on it.', 'What a play call. They never saw it coming.']],
  [77, (c) => c.comp && c.screen && c.y >= 9, ['What a play call. They never saw it coming.']],
  [76, (c) => c.comp && c.ttt > 3.8 && c.y >= 8, ['You cannot give him that much time back there.']],
  [81, (c) => c.sack && c.s.dur > 3.3, ['He held on to it too long.', 'That ball has to come out quicker.']],
  [80, (c) => c.sack && c.blitz, ['They brought the house, and it worked.', 'Nobody picked him up.']],
  [79, (c) => c.sack && c.s.dur < 2.8, ['The protection broke down right away.', 'Nobody picked him up.']],
  [78, (c) => c.sack && c.tO.sacks >= 3, ['They are tired up front. You can see it.']],
  [83, (c) => c.down === 4 && c.conv, ["That's a gamble, and it paid off.", 'Here is where you find out who wants it.']],
  [83, (c) => c.stop4 && !c.special, ["That's a gamble, and they lost it.", 'You go for it, you live with it.']],
  [77, (c) => c.dropped, ['You have to catch that. It was right in his hands.', 'The throw was there. The catch was not.']],
  [75, (c) => c.stop3 && c.comp && c.short > 0 && c.air < c.toGo, ['Short of the sticks. You have to know where the marker is.']],
  [72, (c) => c.stop3, ["That's a win for the defense."]],
  [74, (c) => c.conv && c.comp, ['Third down, and he trusted his man.', "That's the down you have to have."]],
  [73, (c) => c.conv && (c.after >= 3 || c.broke.length), ['They earned every bit of that one.']],
  [71, (c) => c.conv, ["That's the down you have to have."]],
  [74, (c) => (c.inc || c.away) && c.X && c.xsep > 3.5, ['He had a man open on the other side.']],
  [73, (c, t) => c.inc && c.sep > 2.5 && !c.dropped, ['They were just a little off on that one.', 'He wants that one back.']],
  [70, (c) => c.away && c.press > 0.4, ['Smart play. Live to fight another down.']],
  [69, (c) => (c.inc || c.away) && (c.sep < 1.2 || c.away) && !c.dropped, ['Good coverage. There was nothing there.']],
  [76, (c) => c.run && c.y >= 8 && c.contact > 2.5, ['The line opened that one up. I could have run through there.']],
  [72, (c) => c.run && c.y >= 5 && c.toGo <= 3, ["That's power football.", 'Look at the push up front.']],
  [71, (c) => c.run && c.y >= 7, ['He waited for the block, and then he hit it.', 'Look at the push up front.', "That's power football."]],
  [75, (c) => c.run && c.row && c.row.rushYds >= 60 && c.y >= 5, ['They have not been able to stop him.']],
  [70, (c) => c.run && c.y >= 5 && c.row && c.row.car >= 8, ['You run it enough, and they start to believe it.']],
  [68, (c) => c.run && c.y < 0, ['Somebody missed a block.', 'There was nowhere to go.']],
  [66, (c) => c.run && c.y <= 1, ['There was nowhere to go.', 'You are not going to run on that front.', 'The defense won that one up front.']],
  [65, (c) => c.stop && c.red && c.y < 3 && c.down < 4, ['Down here, the field gets awfully small.']],
  [64, (c) => c.stop && c.red && c.late && c.diff <= -4 && c.diff >= -8, ['They need seven here, not three.']],
  [63, (c) => c.late && c.diff < 0 && c.diff > -17 && c.stop, ['The clock is their enemy now.', 'One play. That is all it takes.']],
  [62, (c) => c.late && c.diff > 0 && c.diff < 17 && c.run, ['Protect the football. That is all you have to do.']],
];

export class Aloud {
  /** voice.seconds(clip): how long it is, 0 when it was never recorded. */
  constructor(booth, voice) { this.b = booth; this.voice = voice; this.reset(); }
  reset() { this.used = new Set(); this.names = new Map(); this.tds = [0, 0]; this.sacks = [0, 0]; this.sackBy = new Map(); this.kicks = 0; this.play(); }
  /** A new play: nothing of it has been said. saw: which kinds of shout this play has had (the keys of SHOUT), and what else he noticed. */
  play() { this.saw = { big: 0 }; this.broke = 0; this.mark = -1; this.was = 99; this.later = null; }
  /** The last name of a man as a clip, if somebody has said it and it was not heard too often in this game already. */
  name(e, end = '', most = 5) { const n = e && e.last, k = this.names.get(n) || 0; if (!n || !this.voice.seconds(n + (end || '.'))) return ''; this.names.set(n, k); return end && k >= most ? '' : n + end; }
  seconds(line) { let s = 0; for (const c of line) { const d = this.voice.seconds(c); if (!d) return 0; s += d + GAP[c.at(-1)]; } return s; }
  fresh(line) { return line.every((c) => !this.used.has(c) || OFTEN.test(c) || this.names.has(c.slice(0, -1))); }
  /** One of these lines that is recorded and new in this game; what was heard least in the games before comes first. within: only what takes no longer. */
  pick(lines, within = 99) { let best = null, low = 1e9; for (const l of lines) { if (!l || !l.length || !this.fresh(l)) continue; const s = this.seconds(l); if (!s || s > within) continue; const n = (this.b.said.get(l[0]) || 0) + this.b.rnd() * 0.95; if (n < low) { low = n; best = l; } } return best; }
  say(who, line, pri, delay = 0, life = 3, running = false) { if (!line) return 0; for (const c of line) { const n = c.slice(0, -1); if (this.names.has(n)) this.names.set(n, this.names.get(n) + 1); this.used.add(c); this.b.said.set(c, (this.b.said.get(c) || 0) + 1); } this.b.say(who, line.join(' '), pri, delay, life, line, running); return this.seconds(line) + delay; }
  /** Shout something of the live play. more: clips behind it. */
  shout(kind, delay = 0.08, life = 0.45, more = []) { const [heat, lines] = SHOUT[kind]; if (this.saw[kind]) return 0; const l = this.pick(lines.map((c) => [c])); if (!l) return 0; this.saw[kind] = true; return this.say('A', [...l, ...more.filter(Boolean)], 3 + heat / 10, delay, life, RUNNING.test(kind)); }

  // ---- while the ball is live ---------------------------------------------------------------------------------------------
  event(e, sim) {
    const P = sim.players, p = sim.play, g = sim.game, w = this.b.watch, S = this.saw, live = g.phase === 'live' || this.b.phase === 'live' /* (what happens with the whistle itself counts too: he picks it off and is down) */ || e.type === 'touchdown' || e.type === 'sack' || e.type === 'fieldgoal' || e.type === 'safety', rnd = () => this.b.rnd();
    if (e.type === 'snap') { this.play(); return; } if (e.type === 'paper') return this.told(e, sim); if (e.type === 'flag') { if (!this.saw.flag) this.saw.flag = this.say('A', this.pick([['There is a flag on the play.'], ['Flag down.'], ['We have a flag on the field.'], ["And there's a flag."]]), 3.05, 0.5, 3); return; } if (!live) return;
    switch (e.type) {
      case 'throw': {
        const t = w.throwing; if (e.to < 0 || !t) { if (w.press > 0.6) this.shout('rid'); break; } const deep = (e.dist || 0) / YD > 24 && t.depth > 12; this.deep = deep; if (this.qbHit > sim.t - 0.3) this.shout('hurried'); else if (deep) t.sep > 4 ? this.shout('open') || this.shout('deep') : this.shout('deep'); else if (t.press > 0.75 && rnd() < 0.6) this.shout('rid'); break;
      }
      case 'catch': { const c = P[e.by], air = w.caught ? w.caught.depth : 0, n = this.name(c, '!'); if (p.special) break; const inside = 50 - c.p.z * p.dir / YD < 1; if (inside) break; if (e.contested && air > 6) this.shout('fought', 0.1, 0.5, [n]); else if (this.deep && air > 18) this.shout('caught', 0.05, 0.5, [n]); else if (n && air > 9) this.say('A', [n], 3.4, 0.05, 0.3); S.named = !!n && air > 9; break; }
      case 'drop': this.shout('dropped', 0.1, 0.8); break;
      case 'breakup': this.shout('broken', 0.1, 0.8); break;
      case 'intercept': { const t = w.throwing; this.shout(t && t.sep < 1.2 && !e.contested ? 'intEasy' : 'int', 0.05, 1) || this.shout('int', 0.05, 1); S.int = sim.t; break; }
      case 'muff': S.lost = P[e.by].team; break;
      case 'fumble': S.lost = P[e.by].team; this.shout('out', 0.05, 1) || this.shout('scramble', 0.05, 1); this.later = { at: sim.t + 1.4, f: () => sim.ball.state === 'loose' && this.shout('scramble') }; break;
      case 'recover': { const t = P[e.by].team, o = !p.special && S.lost === p.offTeam; if (S.lost === undefined) break; if (t !== S.lost) this.shout(o ? 'theirs' : 'change', 0.15, 1.6); else if (o) this.shout('ours', 0.15, 1.6); break; } // (a kick or an interception that is dropped: neither the offense nor the defense, and only a turnover if the others get it)
      case 'miss': { const c = sim.carrier(); if (c && c.id === p.qb && !c.ai.runner && !p.thrown) this.shout('escapes', 0.25, 0.4); break; }
      case 'stiffarm': this.armAt = sim.t; break;
      case 'breakTackle': { const c = P[e.by]; if (c.id === p.qb && !c.ai.runner) { S.blow = ''; this.shout('escapes'); break; } this.broke++; if (e.how === 'truck' && !(c.guard?.push > 0.4)) this.shout('through', 0.12, 0.6) || this.shout('again', 0.12); else if (e.how === 'truck' || sim.t - (this.armAt ?? -9) < 0.7) { S.armed = true; this.shout('arm', 0.12, 0.6) || this.shout('breaks', 0.12); } else if (this.broke === 1) this.shout('breaks', 0.12); else { S.again = false; this.shout('again', 0.12); } break; }
      case 'beat': { if (!e.runner) break; S.trick = e.fell || e.sweet || e.move === 'hurdle'; if (e.move === 'hurdle') this.shout('hurdle', 0.15, 0.7); else if (e.fell) this.shout('fell', 0.15, 0.7) || this.shout('move', 0.15); else if (e.sweet) this.shout('move', 0.15) || this.shout('misses', 0.15); else if (e.move === 'spin') this.shout('spin', 0.15) || this.shout('misses', 0.15); else this.shout('misses', 0.15); break; }
      case 'hit': if (P[e.b]?.id === p.qb && !P[e.b].ai.runner) this.qbHit = sim.t; break;
      case 'impact': case 'named': this.blow(e, sim); break;
      case 'sack': { const o = p.offTeam, n = this.sacks[o]++, by = P[e.by], m = (this.sackBy.get(e.by) || 0) + 1; this.sackBy.set(e.by, m); for (const k of [m >= 2 && 'sackMan', e.yards <= -8 && 'sackBig', n && 'sackMore', 'sack']) if (k && (S.sacked = this.shout(k, 0.05, 1.4))) break; S.till = this.b.t + (S.sacked || 0); if (S.blow) this.shout(SHOUT[S.blow] ? S.blow : 'hit', (S.sacked || 0) + 0.1, 1.2); break; }
      case 'touchdown': this.touchdown(e, sim); break;
      case 'safety': this.shout('safety', 0.1, 1.5); break;
      case 'fake': if (p.special?.fake) this.shout('fake', 0.3, 1); break; // a punt that nobody kicks
      case 'blocked': this.shout('block', 0.05, 1); break;
      case 'kick': if (p.special?.kind === 'fieldgoal') this.shout('up', 0.3); break;
      case 'kickoff': if (!this.kicks++) this.say('A', this.pick([["Here's the kickoff. We are under way."]]), 3.1, 0.1, 1); break;
      case 'punt': if (rnd() < 0.7) this.say('A', this.pick([["Here's the punt."], ['He gets it away.']]), 3.1, 0.05, 0.5); break;
      case 'fielded': if (e.fair) this.say('A', this.pick([['Fair catch.']]), 3.1, 0.1, 0.8); else if (/kickoff/.test(p.special?.kind) && rnd() < 0.6) this.say('A', this.pick([['He brings it out.']]), 3.1, 0.2, 0.5); break;
      case 'post': S.upright = true; break;
      case 'fieldgoal': if (e.pat) { if (e.good) this.say('A', this.pick([['The extra point is good.'], ['The kick is good.']]), 3.3, 0.15, 1.5); else this.shout('no', 0.1, 1); } else if (e.good) (S.long = e.dist >= 45) && this.shout('far', 0.05, 1) || this.shout('good', 0.05, 1) || this.say('A', this.pick([['And the field goal is good.']]), 3.3, 0.1, 1.5); else if (S.upright) this.shout('post', 0.05, 1); else this.shout('no', 0.05, 1); break;
    }
  }
  /** Somebody was hit so that it has a name. */
  blow(e, sim) {
    const S = this.saw, on = sim.players[e.on], ball = on.hasBall || on.id === sim.play.qb; if (on.id === sim.play.qb && on.hasBall && !on.ai.runner && !S.sacked) { if (e.type === 'named' || e.big >= 0.35 && !/Truck|Stiff arm|Stood up/.test(e.name)) S.blow = e.name; return; } // (the passer goes down: the sack is the news, and how he was hit comes behind it)
    if (e.type === 'impact') { if (!/Truck|Stiff arm|Hurdled|Ankles|Pancake/.test(e.name) && e.big > S.big) { S.big = e.big; S.solid = /Big hit|Decleater/.test(e.name); } if (!ball && e.big < 0.5) return; }
    if (e.name === 'Stood up') { this.shout('wall', 0.15); return; } if (/Truck|Stiff arm|Hurdled|Ankles|Pancake/.test(e.name) || e.type === 'impact' && (e.big < 0.3 || e.big < 0.45 && this.b.rnd() < 0.5)) return;
    if (S.till && e.type !== 'named') return; const wait = Math.max(0.16, (S.till || 0) - this.b.t + 0.05), end = this.shout(SHOUT[e.name] ? e.name : 'hit', wait, 0.9) || this.shout(S.solid && this.b.rnd() < 0.3 ? 'chest' : 'hit', wait, 0.9); if (end) S.till = this.b.t + end; // (a hit that gets a better name in the air: he finishes the first sentence)
  }
  touchdown(e, sim) {
    const p = sim.play, g = sim.game, w = this.b.watch, T = sim.teams[e.team], me = sim.players[e.by], S = this.saw; if (S.td) return; S.td = true;
    const own = e.team === p.offTeam, n = ++this.tds[e.team], y = Math.abs(me.p.z - p.losZ) / YD, city = [`Touchdown, ${T.city}!`], nick = [`Touchdown, ${T.nick}!`], L = (k) => SHOUT[k][1].map((c) => [c]), run = this.mark >= 0 && this.mark < 30;
    const kind = !own ? (w.picked ? 'tdPick' : 'tdBack') : w.caught && p.t - w.caught.t < 0.6 ? (w.caught.sep > 4 ? 'tdFree' : 'tdCatch') : y < 4 ? (me.act?.name === 'dive' ? 'tdOver' : 'tdPush') : w.contact === null && y < 15 ? 'tdWalk' : run && !p.thrown ? 'tdRun' : 'tdAny';
    const line = this.pick(own && this.b.rnd() < 0.5 ? L(kind) : [city, nick]) || this.pick([...L(kind), city, nick]) || (n > 1 && this.pick(L('tdMore'))) || this.pick(L('tdAny')); this.say('A', line, 3.95, 0.02, 2);
    const d = g.score[e.team] + 6 - g.score[1 - e.team]; S.state = d === 0 ? 'And that ties the game!' : d > 0 && d <= 6 && g.score[1 - e.team] > 0 ? 'And they take the lead!' : d >= 21 ? 'They are running away with it!' : ''; // (the points are written down a moment later)
    const who = this.name(me, '!', 99); if (who && line && !S.named) { this.say('A', [who], 3.9, this.seconds(line) + 0.1, 1.5); S.named = true; }
  }
  /** Every tick of a live play: a man in the open, and the marks he passes. */
  runs(sim) {
    if (this.later && sim.t >= this.later.at) { const f = this.later.f; this.later = null; f(); }
    const p = sim.play, S = this.saw, c = sim.carrier(), w = this.b.watch; if (!c) return; if (!c.ai.runner) { if (!p.special && !p.thrown && p.t > 1.6 && (p.pressure || 0) > 0.6 && !S.rushed) { S.rushed = true; if (this.b.rnd() < 0.5) this.shout('rush'); } return; }
    const own = c.team === p.offTeam, d = own ? p.dir : -p.dir, gain = own ? (c.p.z - p.losZ) * d / YD : p.special ? 0 : 99, left = 50 - c.p.z * d / YD, v = c.v.z * d / YD, wide = Math.abs(c.p.x);
    if (c.id === p.qb && !p.thrown && p.off?.kind === 'pass' && v > 3 && !p.special) this.shout('runs', 0.1);
    let ahead = 0, close = 99; for (const q of sim.players) { if (q.team === c.team || q.state !== 'up') continue; const z = (q.p.z - c.p.z) * d; close = Math.min(close, Math.hypot(q.p.x - c.p.x, z)); if (z > -1.6) ahead++; }
    if (own && !p.thrown && !p.special && c.id !== p.qb) { if (!S.holed && gain > 0.5 && gain < 4 && v > 5) { S.holed = true; if (close > 3.2) this.shout('hole'); } if (!S.wide && gain > 1 && gain < 9 && w.wide > 13 && close > 2) { S.wide = true; if (this.b.rnd() < 0.6) this.shout('corner'); } }
    const last = ahead === 0 && close > 1.5 && v > 5.5, free = last && close > 3.2 && left < close * (own ? 9 : 6), open = (gain >= 8 || p.special && w.top > 14) && ahead <= 3 && close > 2 && v > 5; if (!S.openAt && (open || last)) { S.openAt = sim.t; this.mark = this.was = left; }
    if (!own && S.int && !S.turned && sim.t - S.int > 1.3 && v > 4) { S.turned = true; if (left > 25) this.shout('intRun'); }
    if (left > 8 && left < 62 && last && !S.gone && (free || gain >= 8)) { !own && !p.special && this.shout('back') || free && this.shout('gone') || this.shout('chase') || this.shout('loose'); S.gone = true; } else if (left > 14 && open && !S.loose && !S.gone) { if (ahead === 1 && this.shout('one')) S.loose = true; else if (wide > 20 && this.shout('side')) S.loose = true; else this.shout('loose'); }
    if (S.openAt && v > 4) for (const [m, lines] of MARKS) if (this.was > m && left - v * 0.1 <= m) { this.was = m; if (S.gone || S.loose || S.one || S.side) this.say('A', this.pick([...lines, m === 10 && S.gone && "He's going to score!"].filter(Boolean).map((l) => [l])), 3.35, 0, 0.16, true); break; }
  }
  /** A drive that is only told: how it came out, in the seconds it takes to read. */
  told(e, sim) {
    const T = sim.teams[e.team], x = (l, d = 0.1) => this.say('A', this.pick(l.map((c) => [c])), 3.8, d, 1.2); if (e.td) { this.tds[e.team]++; x([`Touchdown, ${T.city}!`, `Touchdown, ${T.nick}!`]) || x(["He's in! Touchdown!", 'Another touchdown!']); }
    else if (e.good !== undefined) e.how === 'try' ? e.good && this.b.rnd() < 0.5 && x(['The extra point is good.', 'The kick is good.']) : e.good ? x(['And the field goal is good.']) || x(['And it is good!']) : x(['No good! He missed it!', 'It is no good!']);
    else if (e.how === 'int') x(['Intercepted!', 'Interception! What a play by the defense!']); else if (e.how === 'fumble') x(['Fumble! The ball is out!', 'The ball is loose!']); else if (e.how === 'punt') { this.b.queue = this.b.queue.filter((q) => q.who !== 'A' || q.pri > 3); this.say('A', this.pick([['They will kick it away.'], ["Here's the punt."]]), 3.2, 0.1, 1.2); } // (why the play failed is of no interest once he kicks)
  }

  // ---- when the ball is dead ------------------------------------------------------------------------------------------------
  after(sim, c) {
    const b = this.b, S = this.saw, r = c.r, y = c.y, by = c.by; if (c.quick === 'kneel' || c.quick === 'spike' || c.penalty) return; S.name = by && !c.sack ? this.name(by) : '';
    const G = y >= 2 && y <= 12 ? `A gain of ${num(y)}.` : y >= 13 && y <= 17 ? 'About fifteen on the play.' : y >= 18 && y <= 22 ? 'About twenty on the play.' : y > 22 && y < 40 ? 'Better than twenty yards on that one.' : y < 0 ? `A loss of ${num(-y)}.` : ''; S.G = G && this.voice.seconds(G) ? [G] : null; S.arm = S.armed; S.miss = this.missed(sim, c); S.roll = b.rnd();
    let d = 0.35; const had = b.queue.some((q) => q.pri > 3) || b.busy > 3; for (const q of b.queue) if (q.pri > 3) d = Math.max(d, q.at - b.t + this.seconds(q.clips)); // he is still shouting: the rest comes behind it
    if (sim.play.special?.fake) { if (c.td) return; const won = c.nt === c.o, t = this.say('A', this.pick(won ? [['They got it! First down!'], ['And he has the first down!'], ['First down!']] : [['They stop him! Turnover on downs!'], ['What a stop!']]), 3.2, Math.max(0.15, d - 0.2), 3); this.say('B', this.pick([[won ? "That's a gamble, and it paid off." : "That's a gamble, and they lost it."]]), 1, (t || d) + 0.3, 3); return; }
    if (c.special) { if (c.special !== 'pat' && sim.play.special.retBy !== undefined && !sim.play.special.fair && sim.play.special.retFrom !== undefined) { const back = sim.play.special.retFrom - sim.play.special.endA; if (Math.abs(back) >= 25) this.say('A', this.pick([['What a return!'], ['Nice return.']]), 2, d, 2); } else if (sim.game.up?.touchback) this.say('A', this.pick([['Touchback.']]), 2, d, 2); else if (S.long) this.say('A', this.pick([['What a kick!']]), 2, d, 3); return; }
    const big = c.td || c.turn || c.sack || c.conv || c.stop4 || Math.abs(y) >= 10; if (big || b.rnd() < (c.inc || c.first ? 0.93 : 0.8)) for (const [when, lines] of CALLS) { if (!when(c, S)) continue; const l = this.pick(lines(c, S)); if (l) { d = this.say('A', l, 2, d, had ? 4 : 2.5) + 0.2; break; } if (!lines(c, S).length) break; }
    let why = null, top = 0; for (const [weight, when, lines] of REASONS) { let ok = false; try { ok = when(c, S); } catch { ok = false; } if (!ok) continue; const l = this.pick(lines.map((s) => [s])), W = weight + b.rnd() * 5; if (l && W > top) { top = W; why = l; } }
    const p = top >= 84 ? 0.95 : top >= 76 ? 0.7 : 0.45; if (why && b.rnd() < p * (b.talked ? 0.6 : 1.15) && d + this.seconds(why) < b.pace + b.room[c.o] + 1) { this.say('B', why, 1, d + 0.1, c.td ? 6 : 3.5); b.talked = true; } else b.talked = false;
  }
  /** Where a pass that nobody caught came down, for the man it was meant for. */
  missed(sim, c) { const e = c.to, b = sim.ball.p; if (!c.inc || !e) return ''; const x = b.x - e.p.x, z = b.z - e.p.z, D = Math.hypot(x, z), v = Math.hypot(e.v.x, e.v.z) || 1, along = (x * e.v.x + z * e.v.z) / v; return D < 1.3 ? 'near' : D > 5.5 ? 'wide' : along > 1.2 ? 'long' : along < -1 ? 'behind' : ''; }
  /** They line up: down and distance, when it says something, in the time there is. */
  lineUp(sim, room) {
    const g = sim.game, p = sim.play, b = this.b, k = p.special?.kind; if (!g.box.plays.length) { b.driveSeen = g.drive; return; } if (g.trying === null && (k === 'fieldgoal' || k === 'punt')) this.say('A', this.pick([[k === 'punt' ? 'They will kick it away.' : 'They will try the field goal.']], room), 1, 0.05, 1.5); if (k || p.quick || g.trying !== null) return; const n = Math.max(1, Math.round(g.toGoYards())), goal = Math.abs(g.first) >= 45.7, late = g.quarter >= 4 && Math.abs(g.score[0] - g.score[1]) <= 8 && g.clock < sim.settings.quarterLen * 0.4;
    if (g.drive && g.drive !== b.driveSeen) { b.driveSeen = g.drive; const T = sim.teams[p.offTeam], d = g.score[p.offTeam] - g.score[1 - p.offTeam]; if (!this.saw.over && b.rnd() < 0.75) this.say('A', this.pick([[`${T.city} takes over.`], [`${T.city} football.`], ['The offense takes the field.'], ['Back to work.'], g.box.plays.length > 1 && ['Here we go.'], d === 0 && g.score[0] > 0 && ['We are all tied up.'], d && Math.abs(d) <= 8 && g.quarter >= 3 && ['It is a one-score game.'], d <= -10 && ['They have some work to do.']], room), 1, 0.1, 1.5); return; }
    if (g.down === 4) { const s = this.say('A', this.pick([["They're going for it! Fourth down!"], ['They are going to go for it.'], goal && ['Fourth and goal.']], room), 1, 0.05, 1.5); if (s && b.rnd() < 0.5) this.say('B', this.pick([['I love the call. Go get it.']], room - s), 1, s + 0.15, 1); return; }
    if (late && b.rnd() < 0.3 && this.say('B', this.pick([['Here is where you find out who wants it.'], ['One play. That is all it takes.']], room), 1, 0.05, 1.5)) return;
    if (g.down === 3 && p.offTeam === 1 && g.quarter >= 2 && b.rnd() < 0.35 && this.say('A', this.pick([['Listen to this crowd!'], ['This place is going crazy!'], ['They need a stop here.']], room), 1, 0.05, 1.5)) return; if (g.down === 3 && p.offTeam === 1 && this.used.has('Listen to this crowd!') && b.rnd() < 0.3 && this.say('B', this.pick([['This crowd is into it now.']], room), 1, 0.05, 1.5)) return;
    if (b.rnd() > [0, goal ? 0.95 : 0.12, 0.5, 0.95][g.down]) return; this.say('A', this.pick([[`${NTH[g.down]} and ${goal ? 'goal' : num(n)}.`]], room) || this.pick([g.down === 3 && n > 7 && ['Third and long.'], g.down === 3 && n < 3 && ['Third and short.'], g.down === 3 && late && g.score[p.offTeam] < g.score[1 - p.offTeam] && ['They need this one.'], g.down === 3 && ['A big down coming up.'], g.down === 3 && ['Third down coming up.']], room), 1, 0.05, 1.2);
  }
  /** The greeting, sentence by sentence: an early snap falls between two of them and not into one. */
  open(sim) {
    const g = sim.game, d = g.score[g.possession] - g.score[1 - g.possession], some = g.score[0] + g.score[1] > 0; if (g.quarter > 1 || some || g.box.plays.length) { // a story that begins in the middle, or goes on where he left it: how it stands, and what it is about
      const t = this.say('A', this.pick([some && !d && ['We are all tied up.'], d && Math.abs(d) <= 8 && ['It is a one-score game.']]) || this.pick([['Back to work.']]), 2, 0.6, 5);
      if (t) this.say('B', this.pick([g.quarter > 3 && d > 0 && ['Protect the football. That is all you have to do.'], g.quarter > 3 && d < 0 && g.clock < 100 && ['The clock is their enemy now.']]) || g.quarter > 3 && this.pick([['Here is where you find out who wants it.'], d <= 0 && d >= -8 && ['One play. That is all it takes.']]), 1, t + 0.3, 3); return;
    }
    const { time = 'night', weather } = this.b.sky, night = time !== 'day', a = this.say('A', this.pick([[`Welcome to ${sim.teams[0].city}, everybody.`], this.b.said.size && ['Hello again, everybody, and welcome to the game.']]), 2, 0.6, 5); if (!a) return;
    const b = this.say('A', this.pick(weather === 'rain' ? [['The rain is coming down, and we are playing football.']] : weather === 'snow' ? [['Snow is falling, and nobody here wants to go home.']] : [[night ? 'What a night for football.' : 'What a day for football.'], night && ['It is a beautiful night for football.']]), 1.5, a + 0.2, 3);
    this.say('B', this.pick([['I have been looking forward to this one all week.'], night && ['Whoever hits harder tonight is going to win this game.']]), 1, (b || a) + 0.3, 3);
  }
  /** Beginnings and ends. */
  scene(name, sim) {
    const g = sim.game, [h, a] = g.score, close = Math.abs(h - a) <= 8; if (name === 'open') return this.open(sim); const all = {
      half: [["That's halftime."]], two: [['Two minutes to go.']], timeout: [['Timeout on the field.']], ot: [['Overtime! We are going to overtime!']],
      quarter: [[g.quarter >= 3 ? "That's the end of the third quarter." : "That's the end of the first quarter."]],
      final: [close && g.quarter > 4 && h !== a ? ['And they win it! They win it!'] : ["That's it! It's all over!", ...(close ? ['What a football game!'] : [])], close ? ['What a finish.', "That's the ball game."] : ["That's the ball game.", 'And that will do it.']],
    }[name]; if (!all) return; if (name === 'final') this.b.queue = this.b.queue.filter((q) => q.pri > 3); const s = this.say('A', this.pick(all), 2, 0.5, 5); if (name === 'final' && s) this.say('B', this.pick([h > a && !close && ["That's going to be a long ride home."], h !== a && ['The better team won today.']]), 1, s + 0.3, 5);
  }
}
export { SHOUT, CALLS, REASONS, MARKS };
