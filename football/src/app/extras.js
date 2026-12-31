// People who are on the field but not in the simulation: seven officials who really follow the play, and the
// substitutes and coaches on the sidelines. Looks only. Nothing here can touch the game.
import { stepMove } from '../sim/move.js';
import { YD, FIELD, lane } from '../core/units.js';
import { clamp, headingOf, hypot2 } from '../core/math.js';
import { TIMES } from '../anim/action-times.js';

const PH = { height: 1.84, mass: 88, vmax: 7.2, tau: 1.15, alat: 6.5, brake: 6, turn: 7, reach: 2.4, jump: 0.5, radius: 0.3, scale: 0.98, bulk: 0.25 };
const ENV = { traction: 1, ballGrip: 1, wind: { x: 0, z: 0 } };

function person(id, kind, x, z, ph = PH) {
  return {
    id, kind, team: -1, side: '', slot: kind, pos: kind, height: ph.height, mass: ph.mass, rt: { stamina: 90 }, ph,
    p: { x, y: 0, z }, v: { x: 0, y: 0, z: 0 }, a: { x: 0, z: 0 }, yaw: 0, yawRate: 0, cmd: { x: 0, z: 0, yaw: null, sprint: 0.6 }, look: { x: 0, y: 1.6, z: 0, w: 0.7, turn: 0 },
    hands: { L: { x: 0, y: 0, z: 0, w: 0 }, R: { x: 0, y: 0, z: 0, w: 0 } }, state: 'up', stateT: 0, act: null, stance: null, engaged: null, hasBall: false, stamina: 1, body: null, anim: null, ai: {}, onField: true,
  };
}

// name, side of the field (-1 offense's left, 0 middle, 1 right), yards downfield of the line, yards from the middle
const CREW = [
  ['R', 0.35, -14, 11], ['U', -0.3, -13, 12.5], ['DJ', -1, 0.3, 26.9], ['LJ', 1, 0.3, 26.9], ['FJ', 1, 20, 26.9], ['SJ', -1, 20, 26.9], ['BJ', 0, 25, 0],
];

export class Extras {
  constructor(motion, { officials = 7, bench = 14 } = {}, spots = null) {
    this.motion = motion; this.men = []; this.crew = [];
    for (let i = 0; i < Math.min(officials, CREW.length); i++) { const m = person(100 + i, 'official', 0, 0); m.job = CREW[i]; m.delay = 0.15 + (i * 37 % 10) * 0.03; this.crew.push(m); this.men.push(m); }
    const list = spots || defaultBench(bench);
    list.slice(0, bench).forEach((s, i) => {
      const m = person(200 + i, s.kind || (i % 4 === 0 ? 'coach' : 'player'), s.x, s.z, { ...PH, height: 1.78 + ((i * 53) % 17) * 0.01, bulk: ((i * 31) % 10) / 12, scale: (1.78 + ((i * 53) % 17) * 0.01) / 1.88 });
      m.team = s.team ?? (s.x < 0 ? 0 : 1); m.yaw = s.yaw ?? (s.x < 0 ? Math.PI / 2 : -Math.PI / 2); m.home = { x: s.x, z: s.z }; m.fixed = !!s.fixed; this.men.push(m);
    });
    if (motion) for (const m of this.men) m.anim = motion.makeAnim(m);
    this.cloth = { on: false, moved: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, spin: 0, flat: 0 }; // the flag, once it has left a hand
    this.fresh = true;
  }
  /** Put the crew in position for the next down at once (used when the picture cuts). */
  place(play) { this.clear(); for (const m of this.crew) { const t = spot(m.job, play); m.p.x = t.x; m.p.z = t.z; m.v.x = m.v.z = 0; m.yaw = headingOf(play.ballX - t.x, play.losZ - t.z); } }
  /** Somebody has picked the flag up. */
  clear() { const f = this.cloth; if (f.on) { f.on = false; f.moved = true; } }

  step(dt, sim) {
    const play = sim.play, live = sim.game.phase === 'live' || sim.game.phase === 'dead', b = sim.ball.p, gone = (b.z - play.losZ) * play.dir, f = this.cloth;
    if (f.on && !live) this.clear(); else if (f.on && !f.flat) { f.moved = true; f.vy -= 9.81 * dt; f.x += f.vx * dt; f.y += f.vy * dt; f.z += f.vz * dt; f.spin += 11 * dt; if (f.y < 0.02) { f.y = 0.02; f.flat = 1; } }
    for (const m of this.crew) {
      const [name, side, d, w] = m.job; let x, z;
      if (!live || !play.snapped) { const t = spot(m.job, play); x = t.x; z = t.z; }
      else if (side === 0 || name === 'R' || name === 'U') { // behind the play or in front of it, never in it
        const off = name === 'BJ' ? Math.max(d * YD, gone + 9) : Math.min(d * YD, gone - 13); z = play.losZ + play.dir * off; x = clamp(b.x * 0.7 + (name === 'BJ' ? 0 : -play.dir * side * 16), -20, 20);
      } else { x = -play.dir * side * (FIELD.HALF_W + 0.25); z = play.losZ + play.dir * Math.max(d * YD, gone + (d > 5 ? 5 : 0)); }
      if (sim.game.phase === 'coin' && name === 'R') { x = 0; z = -2.4; }                       // between the captains
      z = clamp(z, -FIELD.END_Z - 0.6, FIELD.END_Z + 0.6);
      const dead = sim.game.phase === 'dead' && (name === 'DJ' || name === 'LJ') && play.dir * side * b.x < 2; // the near man runs in to mark the spot
      if (dead) { x = b.x - Math.sign(b.x - x) * 2.2; z = b.z; }
      const dx = x - m.p.x, dz = z - m.p.z, r = hypot2(dx, dz), v = r < 0.35 ? 0 : live && r < 5 && !dead ? Math.min(2.3, r * 0.9) : Math.min(6.4, r * 1.6); // near his place he drifts with the play and never turns his back on it
      m.cmd.x = r > 0.01 ? dx / r * v : 0; m.cmd.z = r > 0.01 ? dz / r * v : 0; m.cmd.yaw = v < 3.2 ? headingOf(b.x - m.p.x, b.z - m.p.z) : null;
      m.look.x = b.x; m.look.y = 1; m.look.z = b.z; m.ai.calm = v < 3.2; m.stance = v === 0 && sim.game.phase === 'presnap' && (side === 0 || name === 'R' || name === 'U') ? 'umpire' : null; // hands on his thighs for the snap
      if (m.act) { m.act.t += dt; if (m.act.t >= m.act.dur) m.act = null; if (m.act && !m.act.runs) m.cmd.x = m.cmd.z = 0;
        if (m.act?.at) { const { x, z } = m.act.at, D = hypot2(x - m.p.x, z - m.p.z) || 1, far = Math.min(D, 6.5) / 1.15; m.cmd.yaw = headingOf(x - m.p.x, z - m.p.z); // the flag: high, toward the place, and it is in the air for a second
          if (m.act.t >= TIMES.throwFlag.release) { m.act.at = null; Object.assign(f, { on: true, flat: 0, x: m.p.x + Math.sin(m.yaw) * 0.5, y: 1.9, z: m.p.z + Math.cos(m.yaw) * 0.5, vx: (x - m.p.x) / D * far, vy: 4.1, vz: (z - m.p.z) / D * far }); } }
      }
      m.stateT += dt; stepMove(m, dt, ENV); if (this.motion) this.motion.stepAnim(m, dt);
    }
    let wild = null; for (const e of sim.players) if (e.onField && Math.abs(e.p.x) > FIELD.HALF_W - 0.4 && (Math.abs(e.p.x) > FIELD.HALF_W + 0.8 || e.v.x * e.p.x > 0 && Math.abs(e.v.x) > 1.2) && (!wild || Math.abs(e.p.x) > Math.abs(wild.p.x))) wild = e; // somebody comes flying over the line: they jump apart, and go back when he is gone
    for (const m of this.men) {
      if (m.kind === 'official') continue;
      const side = Math.sign(m.home.x), step = wild && wild.p.x * side > 0 ? lane(wild.p.x + wild.v.x * 0.35, wild.p.z + wild.v.z * 0.35, m.home.x, m.home.z) : 0, hx = m.home.x + side * Math.abs(step) * 0.2 - m.p.x, hz = m.home.z + step - m.p.z, H = hypot2(hx, hz), stays = m.fixed && !step && H < 0.1;
      if (!stays) { const v = H < 0.2 ? 0 : step ? Math.min(5, H * 4) : Math.min(1.3, H); m.cmd.x = v ? hx / H * v : 0; m.cmd.z = v ? hz / H * v : 0; }
      m.look.x = b.x; m.look.y = 1.2; m.look.z = b.z; m.cmd.yaw = clampYaw(m.home.x, headingOf(b.x - m.p.x, b.z - m.p.z)); m.stateT += dt;
      if (m.act) { m.act.t += dt; if (m.act.t >= m.act.dur) m.act = null; } else if (m.cheers > 0 && (m.wait -= dt) <= 0) { const clip = CHEERS[(m.id * 5 + m.cheers) % CHEERS.length]; m.act = { name: 'celebrate', clip, side: m.id % 2 ? 'R' : 'L', t: 0, dur: TIMES[clip].dur }; m.cheers--; m.wait = 0.2 + (m.id * 37 % 10) * 0.07; }
      if (!stays) stepMove(m, dt, ENV); if (this.motion) this.motion.stepAnim(m, dt);
    }
  }
  /** React to what just happened: signals from the crew, life on the bench. */
  react(ev, sim) {
    if (ev.type === 'whistle' || ev.type === 'flag') { const o = ev.type === 'flag' ? ev : sim.ball.p, m = this.crew.reduce((a, c) => hypot2(c.p.x - o.x, c.p.z - o.z) < hypot2(a.p.x - o.x, a.p.z - o.z) ? c : a, this.crew[0]); if (m && (o === ev || !m.act)) m.act = o === ev ? { name: 'throwFlag', t: 0, dur: TIMES.throwFlag.dur, runs: true, at: { x: ev.x, z: ev.z } } : { name: 'signalDead', t: 0, dur: TIMES.signalDead.dur, runs: true }; } // the arm goes up while he already runs to the spot
    const sig = { touchdown: 'signalTD', firstDown: 'signalFirst', incomplete: 'signalIncomplete', fieldgoal: ev.good ? 'signalTD' : 'signalIncomplete' }[ev.type];
    if (sig) { const near = [...this.crew].sort((a, b) => hypot2(a.p.x - sim.ball.p.x, a.p.z - sim.ball.p.z) - hypot2(b.p.x - sim.ball.p.x, b.p.z - sim.ball.p.z)); for (const m of near.slice(0, ev.type === 'firstDown' ? 1 : 2)) m.act = { name: sig, t: 0, dur: 1.9 }; }
    const joy = { touchdown: 3, intercept: 2, recover: 2, sack: 1 }[ev.type] || (ev.type === 'impact' && ev.big > 0.4 ? 1 : 0); if (joy) for (const m of this.men) if (m.kind !== 'official' && m.team === (ev.team ?? sim.players[ev.by]?.team) && (ev.type !== 'impact' || Math.abs(m.p.z - ev.z) < 22)) { m.cheers = joy; m.wait = (m.id * 37 % 10) * 0.05; }
  }
}
const CHEERS = ['joyJump', 'armsUp', 'joyPump', 'clapping', 'joyLoud'];
const spot = ([, side, d, w], play) => ({ x: Math.abs(side) === 1 ? -play.dir * side * (FIELD.HALF_W + 0.25) : play.ballX * 0.8 - play.dir * side * w * YD * 2, z: clamp(play.losZ + play.dir * d * YD, -FIELD.END_Z - 0.6, FIELD.END_Z + 0.6) });
const clampYaw = (x, y) => { const f = x < 0 ? Math.PI / 2 : -Math.PI / 2; let d = y - f; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return f + clamp(d, -1.1, 1.1); };
function defaultBench(n) { const out = []; for (let i = 0; i < n; i++) { const s = i % 2 ? 1 : -1, k = i >> 1; out.push({ x: s * (FIELD.HALF_W + 3.4 + (k * 7 % 3) * 0.55), z: -11 + k * 3.3 + (k * 5 % 4) * 0.4 }); } return out; }
