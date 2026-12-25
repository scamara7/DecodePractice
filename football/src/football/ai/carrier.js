// The man with the ball, and the back who is about to get it.
import { hypot2, headingOf, wrap } from '../../core/math.js';
import { YD } from '../../core/units.js';
import { seek, hold, eyes } from './common.js';
import { startAct, speedOf } from '../../sim/player.js';

const _q = {};

export function handoffBrain(sim, e) {
  const qb = sim.players[sim.play.qb], play = sim.play;
  if (play.t < (play.off.scheme === 'draw' ? 0.9 : 0.12)) return hold(e, play.dir > 0 ? 0 : Math.PI);
  const d = seek(e, qb.p.x + 0.35 * Math.sign(e.p.x - qb.p.x || 1), qb.p.z, 5.2);
  if (d < 0.75 && qb.hasBall) {
    sim.giveBall(e); e.ai.runner = true; e.ai.aim = play.holeU;
    startAct(e, 'takeHandoff', 0.35); startAct(qb, 'handoff', 0.45);
    sim.emit('handoff', { by: qb.id, to: e.id });
  }
}

/** The man with the ball: look at every direction he could run and take the one that lives longest. */
export function carrierBrain(sim, e, dt) {
  const play = sim.play, dir = e.team === play.offTeam ? play.dir : -play.dir, a = e.ai;
  if (a.goDown && sim.t > a.goDown) return;
  if (!a.next || sim.t > a.next) {
    a.next = sim.t + 0.09;
    const s0 = speedOf(e), face = headingOf(0, dir), cur = s0 > 1.5 ? headingOf(e.v.x, e.v.z) : face;
    const behind = (e.p.z - play.losZ) * dir < 0.5 && a.aim !== undefined;
    let best = -1e9, bh = face;
    for (let i = -7; i <= 7; i++) {
      const h = face + i * 0.2, hx = Math.sin(h), hz = Math.cos(h);
      let free = 14; // metres he can run this way before someone has him
      for (const d of sim.players) {
        if (d.team === e.team || d.state !== 'up') continue;
        const dx = d.p.x - e.p.x, dz = d.p.z - e.p.z;
        const busy = d.engaged ? 2.6 : 0;
        for (let r = 1.5; r < free; r += 1.5) {
          const px = dx - hx * r, pz = dz - hz * r, reach = 0.9 + (d.engaged ? 0.15 : 0);
          const td = Math.max(0, hypot2(px, pz) - reach) / (d.ph.vmax * 0.82) + 0.15 + busy;
          if (td < r / Math.max(4.5, s0 * 0.5 + e.ph.vmax * 0.42)) { free = r; break; }
        }
      }
      for (const o of sim.players) { // do not run up a teammate's back
        if (o === e || o.team !== e.team || o.state !== 'up') continue;
        const dx = o.p.x - e.p.x, dz = o.p.z - e.p.z, along = dx * hx + dz * hz, off = Math.abs(dx * hz - dz * hx);
        if (along > 0.2 && along < 2.2 && off < 0.6) free = Math.min(free, along + 0.8);
      }
      const gain = Math.cos(h - face), xEnd = e.p.x + hx * Math.min(free, 8);
      let score = free * (0.35 + 0.65 * gain) - 0.9 * Math.abs(wrap(h - cur));
      if (Math.abs(xEnd) > 23.4) score -= 4;
      if (behind) { const p = sim.toWorld(a.aim * YD, 1.5, _q); score -= 1.6 * Math.abs(wrap(h - headingOf(p.x - e.p.x, p.z - e.p.z))); }
      if (score > best) { best = score; bh = h; }
    }
    a.h = bh;
  }
  const v = e.ph.vmax;
  e.cmd.x = Math.sin(a.h) * v; e.cmd.z = Math.cos(a.h) * v; e.cmd.yaw = null; e.cmd.sprint = 1;
  eyes(e, e.p.x + e.cmd.x * 2, 1.5, e.p.z + e.cmd.z * 2);
}

