// Turns the user's stick and buttons into the controlled player's intentions. Same limits as everyone else: the user steers
// a man, the man obeys physics. A stick that is not touched leaves the man to his own football sense, so nobody ever stands
// around waiting for a thumb.
import { inMesh, keep, pull } from '../football/ai/options.js';
import { clamp, headingOf, hypot2, lerp } from '../core/math.js';
import { FIELD, toMph } from '../core/units.js';
import { canAct, startAct } from './player.js';
import { runnerMove, canMove, carryOf } from './moves.js';
import { timeToReach } from './move.js';
import { judge, launch, takeBack, threat } from './timing.js';
import { playBall } from '../football/ai/receivers.js';
import { cutOff, eyes, seek, skirt } from '../football/ai/common.js';
import { kickInput, isPlace } from '../football/special.js';
import { fairCatch } from '../football/ai/special.js';

export const CHARGE = 0.55;       // Pro passing: seconds of holding from the softest throw to the hardest
const SOFT = 0.20, HARD = 0.36;  // on a man's own button: up to here it is a tap, the ball leaves his hand as he likes it best; from there so long to the hardest he has
const COCK = 0.15;               // seconds of the throw that happen before anybody has let go: the ball goes up to his ear and waits there

/** The ball has changed hands, or lies there for anybody: from now on the offense is the side that tackles, its user too. */
export const turned = (sim) => { const c = sim.carrier(), b = sim.ball; return !sim.play.special && (c ? c.team !== sim.play.offTeam : b.state === 'loose' && !!b.live); };
/**
 * Seconds until a man can do something about it: meets the runner where he will be by then, or is where the ball comes down.
 * What carries him the wrong way now has to be killed first, so nobody is ever offered who is on his way out of the play.
 */
function soon(sim, d) {
  const c = sim.carrier(), b = sim.ball; let t = 0.4;
  if (!c) { const T = b.state === 'air' && b.target ? b.target : b.p; t = timeToReach(d, T.x, T.z, 0.5); } else for (let i = 0; i < 3; i++) t = Math.min(5, timeToReach(d, c.p.x + c.v.x * t, c.p.z + c.v.z * t, 0.6));
  return t + (d.engaged ? 0.9 : 0) + (d.lunge || (d.ai.missUntil ?? 0) > sim.t ? 0.6 : 0);
}
const fit = (d) => d.onField && d.state === 'up' && !d.body;
/** Who should have the thumb: whoever can do something about it soon, and of two who can the one who is near it. A deep man whom the runner comes toward is there "first" as well, but far from everything one looks at. */
const FAR = 0.07;                // seconds a metre away from the ball counts for
function rank(sim, d) { const c = sim.carrier(), b = sim.ball, T = c ? c.p : b.state === 'air' && b.target ? b.target : b.p; return soon(sim, d) + FAR * hypot2(d.p.x - T.x, d.p.z - T.z); }
/** The first of them, and how he ranks. */
function chaser(sim, list, not = null) { FIRST.man = null; FIRST.t = 1e9; for (const d of list) { if (!fit(d) || d === not) continue; const t = rank(sim, d); if (t < FIRST.t) { FIRST.t = t; FIRST.man = d; } } return FIRST.man; }
const FIRST = { man: null, t: 0 };

/** Which entity the user controls right now. */
export function userPlayer(sim) {
  const team = sim.settings.user; if (team === null || team === undefined) return null;
  const c = sim.carrier(), play = sim.play;
  if (c && c.team === team) return play.offTeam === team && play.off?.kind === 'run' && !play.quick && c.id === play.qb && !c.ai.runner && !play.off.option ? sim.slot('RB') || c : c;
  if (play.special) return play.offTeam !== team ? sim.players[play.userDef] || null : sim.players[play.special.away && (play.special.blocked || !isPlace(play.special.kind)) ? play.userCover : play.qb] || null;
  if (play.offTeam === team) {
    if (turned(sim)) return sim.players[play.userCover] || chaser(sim, sim.offense()) || sim.players[play.qb];
    if (sim.ball.state === 'air' && sim.ball.to >= 0) return sim.players[sim.ball.to];
    return sim.players[play.qb] || null;
  }
  return sim.players[play.userDef] || null;
}

const PASSER = new Set(['nextRead', 'prevRead', 'look', 'chargeStart', 'chargeTo', 'chargeEnd', 'chargeCancel', 'pumpfake', 'throwAway', 'tuck']);
const SWITCH = { switch: 2, switchL: -1, switchR: 1 };
const CATCH = { catchSecure: 'secure', catchHigh: 'high', catchRun: 'run' };
const NUDGE = 0.02;              // of the stick's way past its dead zone: from here on he moves
const DIG = 0.36;                // seconds in which a new direction gets everything his feet can give
const TAKEN = 0.5;               // seconds in which a man who has just become his does not yet listen to where the thumb still points
const NEAR = 7;                  // metres: so near the man with the ball a defender whose tackle is held down stays the player's own
const AT_HIM = 2;                // metres from the man with the ball inside which nobody is taken away from the thumb any more
const GLANCE = 0.4;              // seconds: longer than that his passer never seems to stare at one man, when the men themselves are the buttons
const LET_GO = 0.45, COAST = 0.94; // seconds a runner goes on as he was told after the thumb has left the glass, and how fast, before his own head takes over
const ACROSS = 0.07;             // seconds a real stick needs from one side to the other: in the middle it does not mean stop yet

export function applyUser(sim, cmd, dt) {
  if (sim.nimble) { sim.nimble.nimble = 0; sim.nimble = null; }
  const e = userPlayer(sim); if (!e || sim.play.quick && sim.game.phase === 'live') return;
  const g = sim.game, play = sim.play, sp = play.special, lost = play.offTeam === e.team && turned(sim), off = play.offTeam === e.team && !(sp && sp.away) && !lost;
  if (!sp) { if (g.phase === 'presnap') play.userCover = -1; else if (lost && !(play.userCover >= 0)) play.userCover = e.id; } // he keeps the man he was given when the ball was lost
  for (const a of cmd.actions || []) {
    const name = typeof a === 'string' ? a : Object.keys(a)[0];
    if (sp && (kickInput(g, a) || name === 'fairCatch' && fairCatch(sim, sp, e))) continue;
    if (name === 'take') { const d = sim.players[a.take]; if (d && d.team === sim.settings.user && fit(d) && !(off && g.phase === 'live') && !sp) { if (g.phase === 'presnap') { if (!off) play.userDef = d.id; } else give(sim, d, cmd); } continue; } // this one, he says: he has pointed at him
    if (g.phase === 'presnap') {
      if (sp) continue;
      if (off) { if (name === 'snap') g.snap(); else if (name === 'nextRead' || name === 'prevRead') cycleRead(sim, name === 'nextRead' ? 1 : -1); else if (name === 'look') setFocus(sim, a.look); else if (name === 'motion') g.sendMan(play.focus); else if (name === 'motionL' || name === 'motionR') g.move(name === 'motionR' ? 1 : -1); }
      else if (name === 'switch') switchDefender(sim, cmd); else if (name === 'deepMan') { let d = null; for (const q of sim.defense()) if (!d || (q.p.z - d.p.z) * play.dir > 0) d = q; if (d) play.userDef = d.id; }
      continue;
    }
    if (g.phase !== 'live') continue; if (SWITCH[name]) { if (!off) switchDefender(sim, cmd, SWITCH[name]); continue; }
    if (off && inMesh(sim)) { // keep it, throw it, or do nothing and let him have it
      if (name === 'tuck' || name === 'keep') { if (play.off.option.keep) { if (play.ride !== undefined) keep(sim); else play.wantKeep = true; } } else if (name === 'chargeStart' || name === 'chargeTo') { if (pull(sim, name === 'chargeTo' ? sim.players[a.chargeTo] : null)) pocket(sim, e, name, a); } else if (name === 'nextRead' || name === 'prevRead' || name === 'look') pocket(sim, e, name, a);
      continue;
    }
    const passer = off && e.id === play.qb && (e.hasBall || sim.ball.kind === 'snap') && !e.ai.runner && play.off.kind === 'pass'; // the ball may still be on its way to him: what he is asked for is done when it is there
    if (passer && PASSER.has(name)) pocket(sim, e, name, a, cmd.camYaw || 0);
    else if (e.hasBall && (e.ai.runner || !off)) { play.asked = sim.t; const as = typeof a !== 'string' && a[name]; if (!move(sim, e, name, cmd, as)) play.wish = { name, as, by: e.id, till: sim.t + EARLY }; }
    else if (CATCH[name]) e.ai.catchMode = CATCH[name];
    else if (!off) defend(sim, e, name);
  }
  if (g.phase !== 'live') return;
  const w = play.wish; if (w) { if (w.by !== e.id || sim.t > w.till || !e.hasBall) play.wish = null; else move(sim, e, w.name, cmd, w.as); }
  if (cmd.easy && play.focusT > GLANCE) play.focusT = GLANCE;                          // he does not say where to look, so nobody is led anywhere by the passer's eyes
  if (play.charge && (e.id !== play.qb || e.ai.runner)) play.charge = null;            // over the line, or hit: it is too late to throw
  const c = play.charge; if (c) windUp(sim, e, c, cmd, dt); else if (e.act?.wait && e.ai.throwTo === undefined) e.act = null;
  if (!off && !e.hasBall) { const w = e.ai.way; if (cmd.chase && e.engaged?.d === e) shed(sim, e.engaged, true); relieve(sim, e, cmd, w ? w.off || 0 : 9); }
  if (!canAct(e) || e.engaged || sp && !sp.away && !(isPlace(sp.kind) && e.side === 'D' && sp.stage !== 'set')) return; // on a place kick he may come round the edge
  if (off && inMesh(sim)) return;                                                      // his feet belong to the hand-off
  let mx = cmd.moveX || 0, my = cmd.moveY || 0, m = hypot2(mx, my); const carrying = e.hasBall && e.ai.runner, cy = cmd.camYaw || 0, sx = Math.sin(cy), cz = Math.cos(cy); // stick up = away from the camera
  const W = e.ai.way || (e.ai.way = { x: 0, y: 0, m: 0, t: 0 }); if (m > NUDGE && mx * W.x + my * W.y > 0.8 * W.m * m) W.t += dt; else { W.x = mx; W.y = my; W.m = m; W.t = 0; } // how long he has been pushing that way
  if (c && !c.finger && !carrying) { // While he winds up the stick says where the ball goes: ahead of his man, behind him, high, low. The way he was already running is not meant.
    if (!c.from) c.from = W.t > 0.3 ? { x: mx, y: my, m } : { x: 0, y: 0, m: 0 }; const f = c.from, same = f.m > 0.35 && m > NUDGE && mx * f.x + my * f.y > 0.8 * f.m * m, placed = m > 0.3 && !same;
    c.lead = placed ? { x: sx * my - cz * mx, z: cz * my + sx * mx } : null; if (placed) { mx = f.x; my = f.y; m = f.m; }
  }
  if (!off && !e.hasBall && (e.ai.launch > sim.t ? launch(sim, e, true) : cmd.chase && launch(sim, e, false, 0.17))) { e.ai.launch = 0; return; }
  if (!off && e.ai.ballMode && !e.hasBall && sim.ball.state === 'air' && sim.ball.kind === 'pass' && playBall(sim, e) > -0.2) { W.off = 0; return; } // he has been told to go for the ball and can get there: he finds the way himself
  if (!off && !e.hasBall && cmd.chase) { W.off = 0; if (!sp) after(sim, e); return; }
  // The ball is on its way to him. Whoever threw it still pushes the way he ran in the pocket, or already the way he wants to run with it: both would take the man away from the ball. He goes to
  // where it comes down as long as he can get there, and does what the thumb says from the moment he has it. With "Handling: Real" he is steered, but only by a push that began after the throw.
  if (off && !e.hasBall && sim.ball.state === 'air' && sim.ball.kind === 'pass' && sim.ball.to === e.id) { const T = play.thrown; if (T && m <= NUDGE) T.off = true; if (cmd.real ? T && !T.off : reaches(sim, e)) { W.off = 0; return; } }
  const took = play.took; if (took && took.id === e.id && m > NUDGE) { if (sim.t - took.at < TAKEN && mx * took.x + my * took.y > 0.8 * m * hypot2(took.x, took.y)) return; play.took = null; }
  if (m > NUDGE) {
    if (off && !e.hasBall && sim.ball.state !== 'air') return;                      // his own man has not got the ball yet
    const x = sx * my - cz * mx, z = cz * my + sx * mx, passer = e.id === play.qb && e.hasBall && !e.ai.runner, push = lerp(0.12, 1, Math.min(1, m)); // the smallest push is a step already
    const v = push * e.ph.vmax * (cmd.sprint ? 1 : carrying ? 0.86 : passer ? lerp(0.5, 0.92, clamp((W.t - 0.25) / 0.35, 0, 1)) : 0.92); // in the pocket a short push is a step to the side with his eyes up, a long one is a run
    e.cmd.x = (x / m) * v; e.cmd.z = (z / m) * v; e.cmd.sprint = cmd.sprint || 0; e.ai.steered = true; W.off = 0; W.vx = e.cmd.x; W.vz = e.cmd.z; if (!cmd.real) quicken(sim, e, W.t);
    if (passer) { const r = sim.players[play.focus]; e.cmd.yaw = r && v < 5.4 ? headingOf(r.p.x - e.p.x, r.p.z - e.p.z) : null; if ((e.p.z - play.losZ) * play.dir > -0.2) e.ai.runner = true; } else e.cmd.yaw = null;
  } else if (!carrying) W.off = (W.off || 0) + dt;
  else if (e.ai.steered) { // He had the wheel and let go. With a stick in the hand that means stop. A thumb on glass is often only on its way back to where it is comfortable, and fingers change from one key to the next: he runs on the way he was told, and if it stays away he goes on as he thinks best.
    W.off = (W.off || 0) + dt; const on = cmd.glass || W.off < ACROSS, k = on ? COAST : 0; e.cmd.x = (W.vx || 0) * k; e.cmd.z = (W.vz || 0) * k; e.cmd.sprint = on ? 1 : 0; e.cmd.yaw = null; if (!cmd.real && !on && hypot2(e.v.x, e.v.z) > 0.5) quicken(sim, e, W.off);
    if (cmd.glass && W.off > LET_GO) e.ai.steered = false;
  }
  if (carrying) help(sim, e);
}
/** Can he still be there when it comes down? Generously: a man who dives, reaches or is late by a step has a chance as well. */
function reaches(sim, e) { const b = sim.ball, T = b.target; return !!T && timeToReach(e, T.x, T.z, 0.9) < b.flight - b.t + 0.45; }
/**
 * The button is held: he goes for the man with the ball, by a better way than a thumb could find, and gets him when he is there. Close to a
 * runner he leaves his gap and cuts him off, from further away his own head brings him there. While the passer still has it he forgets whom he was told to cover, and comes through the next gap.
 */
function after(sim, e) {
  const c = sim.carrier(); if (!c || c.team === e.team || e.assign?.do === 'rush' && !c.ai.runner) return;
  if (c.ai.runner) { const gap = hypot2(c.p.x - e.p.x, c.p.z - e.p.z); if (gap > (sim.settings.difficulty === 'rookie' ? HUNT.easy : HUNT.far) || e.engaged) return; const i = cutOff(e, c, Math.sign(c.v.z) || sim.play.dir, _i); _p.x = i.x; _p.z = i.z; skirt(sim, e, _p, c.id); seek(e, _p.x, _p.z); eyes(e, c.p.x, 1.4, c.p.z); return; } // his own head keeps the gap he was given: the thumb wants the man
  _p.x = c.p.x + c.v.x * 0.2; _p.z = c.p.z + c.v.z * 0.2; skirt(sim, e, _p, c.id); seek(e, _p.x, _p.z); eyes(e, c.p.x, 1.4, c.p.z); e.tackle = hypot2(c.p.x - e.p.x, c.p.z - e.p.z) < 1.6 ? { on: c.id, style: 'wrap' } : null;
}
const _p = { x: 0, z: 0 }, _i = { x: 0, z: 0 }; const HUNT = { far: 5.5, easy: 6 }; // metres from a runner within which the held button leaves the gap and goes for him
/** Only the man under the thumb is that quick (src/sim/move.js), and only while he is told something; most of all right after he is told something new. */
function quicken(sim, e, since) { e.nimble = 1 + (sim.t < (e.burst || 0) ? 1 : clamp(1.3 - since / DIG, 0, 1)); sim.nimble = e; }

/**
 * On the first level his man does not wait to be told: when somebody is about to have him he puts the shoulder down or the arm out, which
 * takes nothing from the way he is steered. Not every time, a little late, and not for somebody who makes his own moves.
 */
function help(sim, e) {
  const p = sim.play; if (sim.settings.difficulty !== 'rookie' || sim.t < (p.helped ?? 0) || sim.t - (p.asked ?? -9) < 3) return; const a = threat(sim, e); if (!a || a.t > 0.26 || a.ahead < -0.4) return;
  p.helped = sim.t + 1; if (sim.rng.phys.chance(0.6)) move(sim, e, a.ahead > 0.72 ? 'truck' : 'stiffarm', sim.userCmd);
}

const SURE = 0.4;                // seconds before the pads meet in which a tackle that is asked for holds better
/** A move asked for a moment too early, with his weight not yet under him again, is not lost: he makes it as soon as he can. */
const EARLY = 0.16;
const TURN = 0.28, MIND = 0.1;    // seconds: so young a move may still become a spin (a second tap, a thumb that goes on round); and so long the arm that came out may have been a slow tap
/** he: how the hand is set and what it points at (the command). as: a side as he runs, not as the picture lies (a pointer beside his way). */
function move(sim, e, name, he, as) {
  if (name === 'lower') name = lineAhead(sim, e) ? 'dive' : 'truck'; else if (name === 'spin') { const B = bestMoves(sim, e); name = B && !B.left ? 'spinL' : 'spinR'; } // round him on the side where he is not
  const young = e.mv, round = name === 'spinL' || name === 'spinR'; if (young && young.own && !e.engaged && e.p.y <= 0 && young.name !== 'spin' && young.t < (round ? TURN : young.name === 'stiffarm' && name !== 'stiffarm' ? MIND : 0)) { e.mv = e.guard = null; takeBack(sim); }
  const quick = !he.real, side = name === 'jukeL' ? 1 : name === 'jukeR' ? -1 : 0, way = side ? sideways(sim, e, side, he, as) : null; if (way) name = way.left ? 'jukeL' : 'jukeR';
  const ok = name === 'skill' ? bestMove(sim, e, quick) : runnerMove(sim, e, name, { own: true, quick, way, on: name === 'stiffarm' || name === 'truck' ? nearest(sim, e)?.id ?? -1 : -1 }); if (ok) { sim.play.wish = null; judge(sim, e); } return ok;
}
/**
 * Left is left in the picture, whichever way he runs: a swipe to the left never carries him further to the right. Straight up the field that is
 * simply the side his body has there; running across it he cuts back, half that way and half where his feet can push him. Ahead is where the thumb points, if that is not another world.
 */
function sideways(sim, e, side, he, as) {
  const s = hypot2(e.v.x, e.v.z), c = hypot2(e.cmd.x, e.cmd.z); let fx = s > 0.8 ? e.v.x / s : Math.sin(e.yaw), fz = s > 0.8 ? e.v.z / s : Math.cos(e.yaw); if (e.ai.steered && c > 1 && (e.cmd.x * fx + e.cmd.z * fz) > 0.35 * c) { fx = e.cmd.x / c; fz = e.cmd.z / c; }
  if (as) return { fx, fz, lx: fz * side, lz: -fx * side, left: side > 0 };
  const P = inPicture(-side, 0, he.camYaw || 0), d = P.x * fz - P.z * fx, up = -fx * (e.team === sim.play.offTeam ? sim.play.dir : -sim.play.dir), k = Math.abs(d) > 0.2 ? Math.sign(d) : Math.sign(up) || side, x = fz * k + P.x, z = -fx * k + P.z, l = hypot2(x, z) || 1; return { fx, fz, lx: x / l, lz: z / l, left: k > 0 };
}
/** The goal line, or the line to gain with somebody in the way: near enough to be worth laying himself out for. */
function lineAhead(sim, e) {
  const g = sim.game, p = sim.play, dir = e.team === p.offTeam ? p.dir : -p.dir, goal = (dir * FIELD.GOAL_Z - e.p.z) * dir, first = e.team === p.offTeam && !p.special ? (g.first - e.p.z) * dir : 99;
  return goal > 0 && goal < 3.2 || first > 0 && first < 2 && !!nearest(sim, e, 2.6);
}
/**
 * The arm goes back the moment he is asked, not when he is told to let go. How long the button is held is how hard; a finger that
 * pulls the badge aside says where instead, and for as long as it does the ball gets no harder.
 */
function windUp(sim, e, c, cmd, dt) {
  const max = 22.5 + 4.8 * (e.rt.throwPower ?? 80) / 100;
  if (c.finger) { const m = hypot2(cmd.leadX || 0, cmd.leadY || 0); c.lead = m > 0.15 ? inPicture(cmd.leadX, cmd.leadY, cmd.camYaw || 0) : null; }
  if (!c.finger || !c.lead) c.t += dt;
  if (c.tap) { c.hard = clamp((c.t - SOFT) / HARD, 0, 1); c.power = c.hard > 0 ? 1 + c.hard : null; } else { c.power = clamp(c.t / CHARGE, 0, 1); c.hard = c.power; }
  c.mph = c.tap && !c.hard ? 0 : toMph(lerp(c.tap ? 20 : 14.5, max, c.hard));
  if (e.hasBall && !e.act) startAct(e, 'throw', 0.85, { wait: true }); if (e.act?.wait) e.act.t = Math.min(e.act.t, COCK);
}
/** A direction as it lies in the picture (x to the right, y away from the camera), on the field. */
const inPicture = (x, y, yaw) => ({ x: Math.sin(yaw) * y - Math.cos(yaw) * x, z: Math.cos(yaw) * y + Math.sin(yaw) * x });
function pocket(sim, e, name, a, yaw = 0) {
  const play = sim.play;
  if (name === 'nextRead' || name === 'prevRead') cycleRead(sim, name === 'nextRead' ? 1 : -1);
  else if (name === 'look') setFocus(sim, a.look);
  else if (name === 'chargeStart' || name === 'chargeTo') { // straight to one man, or to whomever he looks at when he lets go. stay: he goes on looking where he looks
    if (play.throwing) return; const to = name === 'chargeTo' ? a.chargeTo : -1; if (to >= 0 && !a.stay) setFocus(sim, to); play.charge = { t: 0, power: a.tap ? null : 0, hard: 0, mph: 0, to, lead: null, from: null, tap: !!a.tap, finger: !!a.finger };
  } else if (name === 'chargeEnd') { const c = play.charge; if (c) { e.ai.throwTo = c.to >= 0 ? c.to : play.focus; e.ai.power = c.power; e.ai.lead = a.chargeEnd ? inPicture(a.chargeEnd.x, a.chargeEnd.y, yaw) : c.lead; play.charge = null; } }
  else if (name === 'chargeCancel') play.charge = null;
  else if (name === 'pumpfake') { play.charge = null; if (!e.act) { startAct(e, 'pumpfake', 0.55); play.pump = { t: play.t, to: play.focus }; sim.emit('pumpfake', { by: e.id }); } }
  else if (name === 'throwAway') { play.charge = null; e.ai.throwAway = true; }
  else if (name === 'tuck') { play.charge = null; e.ai.runner = true; }
}

/** Hands on him: the same button knocks them away, best of all just when the two have met. Not by hammering on it. And whoever keeps it held means it too: his man fights on by himself, not as well as one who presses in time. */
const SHED = { every: 0.5, first: 0.45, best: 1.5, later: 0.8, held: 0.7, wait: 0.3 };
function shed(sim, g, held = false) { if (sim.t < (g.asked ?? 0) || held && g.t < SHED.wait) return; g.asked = sim.t + SHED.every; g.next = 0; g.push = held ? SHED.held : g.t < SHED.first ? SHED.best : SHED.later; }

function defend(sim, e, name) {
  if (e.engaged?.d === e && (name === 'tackle' || name === 'hitstick' || name === 'skill')) return shed(sim, e.engaged);
  if (name === 'skill' || name === 'tackle') { e.tackle = { on: sim.ball.holder, style: 'wrap', asked: true }; e.ai.sure = sim.t + SURE; launch(sim, e, false, 0.3); }
  else if (name === 'dive' || name === 'strip') e.tackle = { on: sim.ball.holder, style: name, asked: true };
  else if (name === 'hitstick') e.ai.launch = sim.t + EARLY;
  else if (name === 'swat' || name === 'pick') { e.ai.ballMode = name; e.ai.ballAt = sim.t; e.ai.seeBall = Math.min(e.ai.seeBall ?? sim.t, sim.t); }
}

/** The nearest free defender he could run into in the next moment. */
function nearest(sim, e, reach = 5) {
  let best = null, bd = reach; const s = hypot2(e.v.x, e.v.z) || 1;
  for (const d of sim.players) { if (d.team === e.team || d.state !== 'up' || !d.onField) continue; const dx = d.p.x - e.p.x, dz = d.p.z - e.p.z, D = hypot2(dx, dz), ahead = (dx * e.v.x + dz * e.v.z) / (D * s || 1), q = D * (ahead > 0.2 ? 1 : 1.9) + (d.engaged ? 1.5 : 0); if (q < bd) { bd = q; best = d; } }
  return best;
}
/** What a good back would do about the man who will be at him first: moves in order, the best first. null when nobody is near. */
export function bestMoves(sim, e, reach = 6) {
  const a = threat(sim, e), d = a && a.D < reach ? a.on : nearest(sim, e, reach); if (!d) return null;
  const s = hypot2(e.v.x, e.v.z) || 1, fx = e.v.x / s, fz = e.v.z / s, dx = d.p.x - e.p.x, dz = d.p.z - e.p.z, D = hypot2(dx, dz) || 1, ahead = (dx * fx + dz * fz) / D, left = (dx * fz - dz * fx) / D > 0, power = (e.rt.trucking ?? 60) + (e.mass - d.mass) * 0.6, agile = e.rt.elusive ?? 65;
  // round him on the side with more grass, and rather where he is not on his way to: what carries him now carries him past
  const over = d.v.x * fz - d.v.z * fx, room = (k) => { const x = e.p.x + fx * 3 + fz * 2.2 * k, z = e.p.z + fz * 3 - fx * 2.2 * k; let q = Math.abs(x) > FIELD.HALF_W - 1 ? 0 : 4; for (const o of sim.players) if (o.team !== e.team && o !== d && o.onField && o.state === 'up' && !o.engaged) q = Math.min(q, hypot2(o.p.x + o.v.x * 0.35 - x, o.p.z + o.v.z * 0.35 - z)); return q - 0.45 * clamp(over * k, -3, 3) - (left === k > 0 ? 0.4 : 0); }, go = room(1) > room(-1) ? 'L' : 'R';
  // beside him: the arm. Square in front: go through him if you are the bigger man, round him if you are the quicker one
  const order = ahead < 0.72 ? ['stiffarm', left ? 'spinR' : 'spinL'] : power > agile + 6 ? ['truck', `juke${go}`] : [`juke${go}`, D < 1.6 ? `spin${go}` : `jumpcut${go}`];
  return { order, on: d, beside: ahead < 0.72, left };
}
/** One button, the right move. */
export function bestMove(sim, e, quick = false) {
  const B = bestMoves(sim, e); if (!B) { if (!sim.play.wish) runnerMove(sim, e, 'switchball'); return false; } // nobody there to beat: the ball goes into the other arm, which costs him nothing, and he is ready for the next man
  if (B.beside) carryOf(e).want = B.left ? 'R' : 'L';
  for (const n of B.order) if (canMove(e, n)) return runnerMove(sim, e, n, { own: true, quick, on: B.on.id });
  return false;
}

export function setFocus(sim, id) {
  if (sim.play.focus !== id) { sim.play.focus = id; sim.play.focusT = 0; }
}
export function cycleRead(sim, step) {
  const r = sim.play.reads || []; if (!r.length) return;
  const i = Math.max(0, r.indexOf(sim.play.focus));
  setFocus(sim, r[(i + step + r.length) % r.length]);
}

/** His men while the others have the ball, and where it is written down which of them he is. */
const mine = (sim) => (sim.settings.user === sim.play.offTeam ? sim.offense() : sim.defense()), slotOf = (sim) => (sim.settings.user === sim.play.offTeam ? 'userCover' : 'userDef');
/** From now on it is this one. The thumb is still where the last man needed it: until it moves he goes on as he thinks best. */
function give(sim, d, cmd) { const p = sim.play; p[slotOf(sim)] = d.id; p.took = { id: d.id, at: sim.t, x: cmd.moveX || 0, y: cmd.moveY || 0 }; }
/**
 * Another man. Whoever could do something about it first, one after the other when the button is pressed again. side -1, 1: the
 * next one to the left or right of the picture.
 */
function switchDefender(sim, cmd, side = 2) {
  const play = sim.play, now = play[slotOf(sim)], me = sim.players[now], yaw = cmd.camYaw || 0; let list = mine(sim).filter(fit);
  if (sim.game.phase === 'presnap') { // walk across the back seven from left to right
    list = list.filter((d) => !d.assign || d.assign.do !== 'rush').sort((a, b) => (b.p.x - a.p.x) * play.dir); if (list.length) play.userDef = list[(list.findIndex((d) => d.id === now) + 1) % list.length].id; return;
  }
  const S = play.swap && sim.t - play.swap.at < 1.6 ? play.swap : (play.swap = { at: 0, seen: [] }); S.at = sim.t; if (now >= 0 && !S.seen.includes(now)) S.seen.push(now); if (side === 2 && list.every((d) => S.seen.includes(d.id))) S.seen = [now];
  let best = null, bd = 1e9; for (const d of list) {
    if (d.id === now || side === 2 && S.seen.includes(d.id)) continue; let q = rank(sim, d); if (side !== 2 && me) { const r = ((d.p.z - me.p.z) * Math.sin(yaw) - (d.p.x - me.p.x) * Math.cos(yaw)) * side; if (r < 0.7) continue; q = r / 7 + q * 0.6; }
    if (q < bd) { bd = q; best = d; }
  }
  if (best) give(sim, best, cmd);
}
/**
 * Nobody should have to look for his man. When the one he has is out of it (on the ground, held by a blocker, left behind) or the
 * thumb is not on him, the one who can do something about it becomes his. A man who is being steered is only taken away from a
 * thumb when a pass is thrown that he cannot get to, or when the runner is past him and he is still running the other way.
 * The tackle held down means this one, after him: he stays the player's own as long as he is on his feet, free and near; far from
 * it another one takes over, once a play, and only one who is clearly nearer.
 */
function relieve(sim, e, cmd, idle) {
  const play = sim.play, c = sim.carrier(), b = sim.ball, no = sim.game?.playNo ?? 0, A = play.relief?.no === no ? play.relief : (play.relief = { no, next: 0, held: 0, wrong: 0, ball: '' }), flying = !c && b.state === 'air' && b.kind === 'pass', loose = !c && b.state === 'loose', at = c ? c.p : loose ? b.p : null;
  if (at && (hypot2(at.x - e.p.x, at.z - e.p.z) < AT_HIM || c && c.touchedBy === e.id && sim.t - (c.touched ?? -9) < 0.6)) { A.held = 0; return; } A.held = e.engaged || !fit(e) ? A.held + 1 : 0; // he is where the ball is: this is his tackle, or his miss
  if (c && c.ai.runner) { const dx = c.p.x - e.p.x, dz = c.p.z - e.p.z, up = c.team === play.offTeam ? play.dir : -play.dir; A.wrong = dz * up > 1 && e.v.x * dx + e.v.z * dz < -0.15 * hypot2(dx, dz) * hypot2(e.v.x, e.v.z) ? A.wrong + 1 : 0; } else A.wrong = 0;
  if (!flying && !loose && !(c && c.ai.runner) || sim.t < A.next) return; A.next = sim.t + 0.1;
  const is = c ? `c${c.id}` : b.state, fresh = is !== A.ball; A.ball = is; const told = !!cmd.chase, out = A.held > 24 || A.wrong > 12 && !told || !fit(e), free = idle > 0.35 && !told, away = at ? hypot2(at.x - e.p.x, at.z - e.p.z) : 0;
  if (!out && (told ? A.given || away < NEAR : !free && !(fresh && flying))) return;
  const d = chaser(sim, mine(sim), e); if (!d) return; const far = out ? 0.1 : told ? 0.9 : fresh ? 0.25 : 0.5, t = FIRST.t, own = fit(e) ? rank(sim, e) : 9; if (t > own - far || told && !out && hypot2(at.x - d.p.x, at.z - d.p.z) > away - 2.5 || !out && !free && !told && own < 1.9) return;
  give(sim, d, cmd); A.next = sim.t + 0.9; A.held = A.wrong = 0; if (told) A.given = true;
}
