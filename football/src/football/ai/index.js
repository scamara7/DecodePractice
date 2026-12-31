// One brain per man per tick. Brains only write intentions (cmd, look, hands, block, rush, tackle, move, throw
// requests); physics decides what comes of them. This file only decides which brain is in charge of whom.
import { lerp } from '../../core/math.js';
import { seek, eyes, intercept, remember, rememberRoutes, yawTo } from './common.js';
import { qbBrain } from './qb.js';
import { lineBrain, passBlock, runBlock, blockFor, pushPile, stalk, LINEMEN } from './line.js';
import { routeBrain, ballInAirOffense } from './receivers.js';
import { carrierBrain, handoffBrain, fakeBrain, prance } from './carrier.js';
import { rushBrain } from './rush.js';
import { convoyBrain } from './screens.js';
import { coverBrain, ballInAirDefense } from './coverage.js';
import { pursueBrain, runRecognised, pitched, escort } from './pursuit.js';
import { fitBrain, readStep, runFits, bites } from './fit.js';
import { keyBrain, fooled, decoy, keepPath } from './options.js';
import { betweenBrain } from './between.js';
import { runSpecial, runQuick } from './special.js';

export { betweenBrain };

export function runBrains(sim, dt) {
  const phase = sim.game.phase;
  if (phase !== 'live') { for (const e of sim.players) if (e.onField) betweenBrain(sim, e, dt); return; }
  if (sim.play.special) return runSpecial(sim, dt); // kicks
  if (sim.play.quick) return runQuick(sim); // a knee or a spike
  const o = sim.play.offTeam, c = sim.carrier(); if (c) prance(sim, c); remember(sim); if (sim.play.off.kind !== 'run' || sim.play.off.option) rememberRoutes(sim);
  for (const e of sim.players) {
    e.block = e.rush = e.tackle = null;
    if (!e.onField || e.state !== 'up') continue;
    if (e.team === o) offense(sim, e, dt); else defense(sim, e, dt);
  }
}

const _o = {};
function offense(sim, e, dt) {
  const play = sim.play, c = sim.carrier(), ball = sim.ball;
  if (c && c.team !== e.team) return chase(e, c);                       // it was intercepted or lost
  if (ball.state === 'loose' && ball.live) return chase(e, ball);
  if (e.hasBall && (e.slot !== 'QB' || e.ai.runner)) return e.slot === 'QB' && play.kept !== undefined && keepPath(sim, e) ? undefined : carrierBrain(sim, e, dt);
  if (e.slot === 'QB') return qbBrain(sim, e, dt);
  if (ball.state === 'air' && ball.kind === 'pitch') { if (ball.to === e.id) return handoffBrain(sim, e, dt); return LINEMEN.has(e.slot) ? lineBrain(sim, e, dt) : runBlock(sim, e, dt); }
  if (ball.state === 'air' && ball.kind === 'pass') return ballInAirOffense(sim, e, dt);
  if (c && c.ai.runner && pushPile(sim, e, c)) return;
  // on a run everybody keeps the man he was given until the back is well past the line: that is what holds the lanes open
  if (e.slot === 'RB' && e.ai.decoy !== undefined && decoy(sim, e)) return;
  const through = c && c.ai.runner && (play.off.kind !== 'run' || c.slot === 'QB' && (play.kept === undefined || (c.p.z - play.losZ) * play.dir > 1.5) || (c.p.z - play.losZ) * play.dir > 5.5);
  if (through) return e.ai.convoy && (c.p.z - play.losZ) * play.dir < 5 && convoyBrain(sim, e) ? undefined : blockFor(sim, e, c, dt);
  if (LINEMEN.has(e.slot)) return lineBrain(sim, e, dt);
  if (play.off.kind === 'run') return e.slot === 'RB' && play.kept === undefined ? handoffBrain(sim, e, dt) : e.ai.legs && play.gave === undefined && play.kept === undefined ? routeBrain(sim, e, dt) : runBlock(sim, e, dt); // a man with a route on a run waits for the ball until the back has it
  if (play.off.pa && e.slot === 'RB' && fakeBrain(sim, e)) return;
  if (e.ai.stalk) return stalk(sim, e);
  if (e.ai.scan !== undefined) { e.ai.manId = e.ai.scan; e.ai.scan = undefined; e.ai.legs = null; e.ai.pickup = true; e.ai.routeName = ''; }        // the ball is snapped and there he comes: the back stays in for him
  if (e.ai.pickup) return passBlock(sim, e, dt);
  return routeBrain(sim, e, dt);
}

function defense(sim, e, dt) {
  const play = sim.play, c = sim.carrier(), ball = sim.ball;
  if (c && c.team === e.team) return escort(sim, e, c, dt);
  if (ball.state === 'loose' && ball.live) return chase(e, ball);
  if (ball.state === 'air' && ball.kind === 'pass') return ballInAirDefense(sim, e, dt);
  const deep = c ? (c.p.z - play.losZ) * play.dir : -9, past = deep > 0.3;
  if (play.off.option && c && deep < 1) { if (keyBrain(sim, e, dt)) return; if (fooled(sim, e)) { fitBrain(sim, e, sim.slot('RB')); if (e.tackle && !sim.slot('RB').hasBall) e.tackle = null; return; } }
  if (ball.state === 'air' && ball.kind === 'pitch') { pitched(sim, e); return fitBrain(sim, e, sim.slot('RB')); }
  if (play.off.kind === 'run' && c && deep < 0.6 && (c.slot !== 'QB' || !c.ai.runner)) { // the ball is behind the line on a run: gaps first
    if (runRecognised(sim, e)) return fitBrain(sim, e, c);
  } else   if (c && (c.ai.runner || c.slot !== 'QB' || past)) return pursueBrain(sim, e, c, dt);
  if (play.off.pa && play.t < 2.4 && bites(sim, e)) { fitBrain(sim, e, sim.slot('RB')); e.tackle = null; return; }
  if (!e.assign || e.assign.do === 'rush') return rushBrain(sim, e, dt);
  if (reads(sim, e)) return readStep(sim, e);
  return coverBrain(sim, e, dt);
}

/** Linebackers and whoever else fits a gap look at the line first: high helmets are a pass, low ones a run. */
function reads(sim, e) {
  const a = e.ai; if (a.read === undefined) { const F = runFits(sim).get(e.id); a.read = F && F.role === 'fill' && e.assign.do === 'zone' ? lerp(0.62, 0.36, (e.rt.playRec ?? 70) / 100) + sim.rng.ai.range(0, 0.08) : 0; }
  return sim.play.t < a.read;
}

function chase(e, what) {
  if (what.id === undefined) { const x = what.p.x - e.p.x, z = what.p.z - e.p.z, t = Math.min(0.7, Math.hypot(x, z) / 7); seek(e, what.p.x + what.v.x * t, what.p.z + what.v.z * t, undefined, e.v.x * x + e.v.z * z < 0 ? { yaw: yawTo(e, what.p.x, what.p.z) } : undefined); eyes(e, what.p.x, what.p.y, what.p.z); return; }
  const i = intercept(e, what, _o); seek(e, i.x, i.z); eyes(e, what.p.x, 1.2, what.p.z);
  if (Math.hypot(what.p.x - e.p.x, what.p.z - e.p.z) < 1.6) e.tackle = { on: what.id, style: 'wrap' };
}
