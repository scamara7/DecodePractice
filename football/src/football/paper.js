// The part of a game nobody has to play, told in three seconds: the other team's drive, a punt, a kickoff, an extra point.
// quick-game.js plays it with both rosters and the score and the clock as they stand. Here it becomes a few lines for the
// screen, the box score gets its numbers, and both teams are put where each play starts, one quick picture after the other.
//
// g.paper = { rows, i, t, end, team, plays, yards, out }
//   row   { how, by, from, off, def, down, togo, ytg, q, clock, y, td, first, good, text, at, points }
//         a kick at the posts is seen: wait = seconds until the ball is there, until then it says before, then known is set and the points count
//   out   what it all came to, for the last line      end   where it stands then; end.stopped: he plays the next down himself
import { quickGame } from './quick-game.js';
import { OFF, DEF } from './playbook/index.js';
import { alignSpecial } from './playbook/special.js';
import { rowOf, addScore } from './stats.js';
import { FIELD, YD } from '../core/units.js';
import { swing, launch, atPlane, powerFor } from '../sim/kick.js';
import { startAct } from '../sim/player.js';
import { clamp } from '../core/math.js';

/** How good the drives are that he does not play, by his level. 0: the real league (quick-game.js), the best offense of ours scores 2.5 points a drive then. */
const LIFT = { first: -2, rookie: -1.3, pro: -0.35, allpro: 0.1, real: 0.5 }; // (first: somebody's very first game)
/** Seconds one line stays: a short list is told calmly, a long one still ends in about three. The last one, where it all led, stays longest. */
const each = (rows) => clamp((rows[rows.length - 1].before ? 1.7 : 2.4) / rows.length, 0.21, 0.7), LAST = 1.3, STOP = 0.75, SEEN = { fg: 0.8, try: 0.6 };

/**
 * Go on without the field, from the situation of the game.
 * what: null for the plays of whoever has the ball, or 'punt' 'fg' 'try' 'kickoff'. stop(x): this snap is played for real again.
 */
export function tell(g, what = null, stop = null) {
  const sim = g.sim, s = sim.settings, rows = [], t = g.possession, side = (i) => ({ id: sim.teams[i].id, roster: sim.rosters[i] });
  const r = quickGame({
    home: side(0), away: side(1), seed: sim.rng.game.int(1, 1e9), minutes: s.quarterLen / 60, weather: sim.weather, lift: LIFT[s.first && s.difficulty === 'rookie' ? 'first' : s.difficulty] ?? LIFT.pro, flags: 0.5, what, stop, each: (x) => rows.push(x),
    from: { score: g.score, quarter: Math.min(4, g.quarter), clock: g.quarter > 4 ? 999 : Math.max(0.5, g.clock), possession: t, timeouts: g.timeouts, ytg: g.yardsToGoal(), down: Math.max(1, g.down), togo: Math.max(0.5, g.toGoYards()), second: g.receiving2 },
  });
  credit(g, r); const end = r.end, D = r.drives[0], last = rows[rows.length - 1], P = { rows, i: -1, t: 0, end, team: t, from: g.quarter, plays: D.plays, yards: D.yards, out: '' };
  if (last) last.points = [r.score[0] - g.score[0], r.score[1] - g.score[1]];
  for (const x of rows) { if (x.how === 'fg') x.before = `Field goal from ${x.y}`; else if (x.how === 'try' && !x.two && g.mine(t)) x.before = 'Extra point'; /* (theirs is told, he waits for his ball) */ x.text = words(sim, x, g.mine(t)); x.at = x.how === 'try' ? '' : `${NTH[x.down]} & ${x.togo >= x.ytg - 0.5 ? 'goal' : x.togo}, ${spot(sim, t, x.ytg)}`; }
  if (g.drive && t === g.drive.team && !what) { g.drive.plays += D.plays; g.drive.yards += D.yards; if (!end.stopped) g.drive.result = D.result; }
  P.over = !end.stopped && g.quarter <= 4 && (end.done || end.q > 4 || g.quarter <= 2 && end.q > 2); // time ran out on them
  P.out = end.stopped ? '' : P.over ? (g.quarter <= 2 ? 'That is the half' : 'Time runs out') : g.quarter > 4 ? '' : `${g.mine(end.poss) ? 'Your' : `${sim.teams[end.poss].abbr}`} ball at ${spot(sim, end.poss, end.ytg, 'the ')}`;
  g.paper = P; g.choice = null; g.up = null; g.setPhase('paper'); if (last) step(g); else finish(g);
}
/** The next line. Both teams stand where that play begins. */
function step(g) {
  const P = g.paper, x = P.rows[++P.i]; P.t = 0;
  if (x.q > g.quarter && x.q <= 4 && g.quarter !== 2) { g.quarter = x.q; g.attack = -g.attack; } if (g.quarter <= 4) g.clock = Math.max(0, x.clock);
  P.kick = null; if (!x.before) pay(g, x);
  const own = x.how === 'try' ? (x.two ? 98 : 85) : 100 - x.ytg; g.los = g.dir * (own - 50) * YD; g.ballX = 0; if (x.how !== 'try') { g.down = x.down; g.first = g.dir * Math.min(FIELD.GOAL_Z, (own + x.togo - 50) * YD); }
  if (x.off || x.two) { g.call.off = OFF[x.off || 'glflat']; g.call.def = DEF[x.def || 'goal']; g.call.flip = P.i % 2 === 1; g.deploy(); }
  else if (KICK[x.how]) { // the kicking teams on their places; where that is, the play has to know first
    const b = g.sim.ball, L = alignSpecial(KICK[x.how], { roomL: FIELD.HALF_W / YD, roomR: FIELD.HALF_W / YD, toGoal: 100 - own }); Object.assign(g.sim.play, { dir: g.dir, losZ: g.los, ballX: 0, offTeam: g.possession });
    g.place(g.possession, L.A, g.dir); g.place(1 - g.possession, L.D, -g.dir); b.p.x = 0; b.p.z = g.los; g.placed++; if (!x.two) runUp(g, P, x, L.spot);
  }
  g.sim.emit('paper', { how: x.how, y: x.y, td: x.td, team: P.team, last: P.i === P.rows.length - 1 });
}
export function stepPaper(g, dt) {
  const P = g.paper, n = P.rows.length, last = P.i >= n - 1, x = P.rows[P.i]; P.t += dt; if (P.kick && P.t >= FOOT) away(g, P, x); if (x.before && !x.known && P.t >= x.wait) pay(g, x);
  if (P.t < (x.before ? x.wait + SEEN[x.how] : last ? (P.end.stopped ? STOP : g.mine(P.team) ? 1 : LAST) : each(P.rows))) return; if (last) finish(g); else step(g);
}
/** He has seen enough: straight to the end of the story, and once more: on. */
export function hurryPaper(g) { const P = g.paper; if (P.i >= P.rows.length - 1) { if (P.t > 0.15) finish(g); return; } while (P.i < P.rows.length - 1) step(g); P.t = 0.5; }
/** What a row was worth goes on the board, once. */
function pay(g, x) { if (x.known) return; x.known = true; if (x.points) for (const i of [0, 1]) if (x.points[i]) addScore(g, i, x.points[i]); if (x.before) g.sim.emit('paper', { how: x.how, good: !!x.good, team: g.paper.team }); }

// The kicker is already on his way: his foot is there after FOOT seconds. The ball flies as every kicked ball flies, only the aim of
// one at the posts is chosen so that it comes out as it has to: between them, or just past one of them.
const FOOT = 0.2, _p = { x: 0, z: 0 }, _a = {};
function runUp(g, P, x, [u, d]) {
  const sim = g.sim, b = sim.ball, punt = x.how === 'punt', k = sim.players.find((e) => e.slot === (punt ? 'P' : 'K')); x.wait = 0; if (!k) return;
  sim.toWorld((u - (punt ? 0.1 : 0.5)) * YD, (d - 0.6) * YD, _p); k.p.x = _p.x; k.p.z = _p.z; k.stance = null; startAct(k, punt ? 'punt' : 'kick', punt ? 1.1 : 0.95); if (k.act) k.act.t = (punt ? 0.54 : 0.42) - FOOT; // (when the foot meets the ball in these two: src/football/special.js)
  sim.toWorld(u * YD, d * YD, _p); b.state = 'tee'; b.holder = -1; b.p.x = _p.x; b.p.z = _p.z; b.p.y = punt ? 0.8 : 0.1; b.v.x = b.v.y = b.v.z = 0; b.axis.x = b.axis.z = 0; b.axis.y = 1; P.kick = k; x.wait = 9;
  sim.play.qb = k.id; x.tee = { x: _p.x, z: _p.z, yaw: g.dir > 0 ? 0 : Math.PI, place: !punt, away: false }; // (what the camera of the kicks wants to know)
}
function away(g, P, x) {
  const sim = g.sim, k = P.kick, leg = k.rt.kickPower ?? 80; P.kick = null; x.tee.away = true;
  if (x.how === 'punt') { const s = swing('punt', { power: 0.9, leg }); launch(sim, k, 'punt', x.tee.yaw, s); sim.ball.live = false; sim.emit('punt', { by: k.id, speed: s.speed, told: true }); return; }
  const far = Math.abs(g.dir * FIELD.END_Z - sim.ball.p.z), kind = KICK[x.how], s = swing(kind, { power: clamp(powerFor(kind, far / YD + 5, leg), 0.7, 1), leg }), want = x.good ? 0 : (P.i + g.playNo) % 2 ? FIELD.POST_HALF_W + 1.3 : -FIELD.POST_HALF_W - 1.3; let turn = 0, w = null;
  for (let i = 0; i < 4; i++) { launch(sim, k, kind, x.tee.yaw, { ...s, turn }); w = atPlane(sim.ball, sim.env, g.dir * FIELD.END_Z, _a); if (!w) break; turn += (w.x - want) * g.dir / far; }
  x.wait = P.t + (w ? w.t : 0.6); sim.ball.live = false; sim.emit('kick', { by: k.id, speed: s.speed, told: true });
}

function finish(g) {
  const P = g.told = g.paper, e = P.end; for (const x of P.rows) pay(g, x); g.paper = null; g.timeouts = [...e.to]; g.trying = null; g.playClock = 40; g.sinceWhistle = 99; g.ballX = 0; g.clockRunning = false;
  if (P.over) { g.quarter = P.from <= 2 ? 2 : 4; g.clock = 0; g.setPhase('dead'); return g.endQuarter(); }
  if (g.quarter > 4 && !e.stopped) return g.shootout(P.team);
  if (g.quarter <= 4) { if (e.q !== g.quarter) { g.quarter = e.q; g.attack = -g.attack; } g.clock = Math.max(1, e.clock); }
  g.begin({ t: e.poss, next: 'scrimmage', spot: 100 - e.ytg, line: Math.min(100, 100 - e.ytg + e.togo), x: 0, down: e.down, fresh: !e.stopped });
}

/** The numbers of the drive go into the box score of the game. */
function credit(g, r) {
  for (const i of [0, 1]) { const T = g.box.team[i], x = r.team[i]; for (const k in x) if (typeof T[k] === 'number') T[k] += x[k]; }
  for (const x of r.players.values()) { const R = rowOf(g.box, { team: x.team, num: x.num, first: x.man.first, last: x.man.last, pos: x.pos }); for (const k in x) if (typeof R[k] === 'number' && k !== 'team' && k !== 'num') R[k] = k.endsWith('Long') ? Math.max(R[k], x[k]) : R[k] + x[k]; }
}

const KICK = { punt: 'punt', fg: 'fieldgoal', try: 'pat' }, NTH = ['', '1st', '2nd', '3rd', '4th'], yd = (n) => `${Math.abs(n)} yard${Math.abs(n) === 1 ? '' : 's'}`;
const spot = (sim, t, ytg, the = '') => { const own = Math.round(100 - ytg); return own === 50 ? 'midfield' : own < 50 ? `${the}${sim.teams[t].abbr} ${Math.max(1, own)}` : `${the}${sim.teams[1 - t].abbr} ${Math.max(1, 100 - own)}`; };
/** One line, as short as on a scoreboard. */
function words(sim, x, his) {
  const by = x.by?.last || '', from = x.from?.last || '';
  switch (x.how) {
    case 'run': return x.td ? `${by} runs it in` : x.y > 0 ? `${by} runs` : x.y < 0 ? `${by} is thrown back` : `${by} is stopped`;
    case 'scramble': return x.td ? `${by} runs it in himself` : `${by} keeps it`;
    case 'pass': return x.td ? `${from} to ${by} for the score` : `${from} to ${by}`;
    case 'inc': return `Incomplete to ${by}`;
    case 'sack': return `${by} sacks ${from}`;
    case 'int': return `Intercepted by ${by}`;
    case 'fumble': return `Fumble, forced by ${by}`;
    case 'flag': return `Flag on ${sim.teams[x.on].abbr}`;
    case 'punt': return his ? 'Punted away' : 'They punt';
    case 'fg': return x.good ? 'The kick is good' : 'Past the post';
    case 'try': return x.two ? (x.good ? 'Two points' : 'The try for two fails') : x.good ? 'The kick is good' : 'Past the post';
    default: return 'They take a knee';
  }
}
