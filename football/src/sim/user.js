// Turns the user's stick and buttons into the controlled player's intentions. Same limits as everyone else:
// the user steers a man, the man obeys physics.
import { clamp, headingOf, hypot2 } from '../core/math.js';
import { canAct } from './player.js';
import { runnerMove } from './moves.js';

/** Which entity the user controls right now. */
export function userPlayer(sim) {
  const team = sim.settings.user; if (team === null || team === undefined) return null;
  const c = sim.carrier();
  if (sim.play.offTeam === team) {
    if (c && c.team === team) return c;
    if (sim.ball.state === 'air' && sim.ball.to >= 0) return sim.players[sim.ball.to];
    return sim.players[sim.play.qb] || null;
  }
  if (c && c.team === team) return c;
  return sim.players[sim.play.userDef] || null;
}

export function applyUser(sim, cmd, dt) {
  const e = userPlayer(sim); if (!e) return;
  const g = sim.game, play = sim.play;
  for (const a of cmd.actions || []) {
    const name = typeof a === 'string' ? a : Object.keys(a)[0];
    if (g.phase === 'presnap') { if (name === 'snap' && play.offTeam === e.team) g.snap(); continue; }
    if (g.phase !== 'live') continue;
    if (play.offTeam === e.team && e.id === play.qb && e.hasBall && !e.ai.runner) {
      if (name === 'nextRead' || name === 'prevRead') cycleRead(sim, name === 'nextRead' ? 1 : -1);
      else if (name === 'look') setFocus(sim, a.look);
      else if (name === 'chargeStart') play.charge = { t: 0 };
      else if (name === 'chargeEnd' && play.charge) { e.ai.throwTo = play.focus; e.ai.power = clamp(play.charge.t / 0.55, 0, 1); play.charge = null; }
      else if (name === 'throwAway') e.ai.throwAway = true;
      else if (name === 'tuck') e.ai.runner = true;
    } else if (e.hasBall) runnerMove(sim, e, name);
    else if (name === 'switch') switchDefender(sim);
    else if (name === 'tackle' || name === 'dive' || name === 'hitstick') e.tackle = { on: sim.ball.holder, style: name === 'hitstick' ? 'hit' : name === 'dive' ? 'dive' : 'wrap' };
  }
  if (g.phase !== 'live') return;
  if (play.charge) play.charge.t += dt;
  if (!canAct(e) || e.engaged) return;
  const m = hypot2(cmd.moveX || 0, cmd.moveY || 0);
  if (m > 0.12) {
    // stick up = away from the camera
    const cy = cmd.camYaw || 0, sx = Math.sin(cy), cz = Math.cos(cy);
    const x = sx * cmd.moveY - cz * cmd.moveX, z = cz * cmd.moveY + sx * cmd.moveX;
    const v = Math.min(1, m) * e.ph.vmax;
    e.cmd.x = (x / m) * v; e.cmd.z = (z / m) * v; e.cmd.sprint = cmd.sprint || 0;
    if (e.id === play.qb && !e.ai.runner) { const r = sim.players[play.focus]; if (r) e.cmd.yaw = headingOf(r.p.x - e.p.x, r.p.z - e.p.z); } else e.cmd.yaw = null;
  } else if (e.id !== play.qb || e.ai.runner) { e.cmd.x *= 0.8; e.cmd.z *= 0.8; }
}

export function setFocus(sim, id) {
  if (sim.play.focus !== id) { sim.play.focus = id; sim.play.focusT = 0; }
}
export function cycleRead(sim, step) {
  const r = sim.play.reads || []; if (!r.length) return;
  const i = Math.max(0, r.indexOf(sim.play.focus));
  setFocus(sim, r[(i + step + r.length) % r.length]);
}

function switchDefender(sim) {
  const c = sim.ball.p; let best = null, bd = 1e9;
  for (const d of sim.defense()) { if (d.id === sim.play.userDef || d.state !== 'up') continue; const q = Math.hypot(d.p.x - c.x, d.p.z - c.z); if (q < bd) { bd = q; best = d; } }
  if (best) sim.play.userDef = best.id;
}
