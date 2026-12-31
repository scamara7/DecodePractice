// Brains for the kicking game. Blockers on a place kick give up nothing inside; rushers go for a spot in front of the ball,
// not for the kicker; coverage men own a lane until the ball is close and then take their shot; the wall finds a man each and
// stays between him and the returner; the returner reads the hang time and the men bearing down on him.
import { YD, FIELD } from '../../core/units.js';
import { clamp, clamp01, hypot2, lerp, headingOf, smoothstep, wrap } from '../../core/math.js';
import { seek, hold, eyes, yawTo, intercept, skirt, remember } from './common.js';
import { carrierBrain } from './carrier.js';
import { pursueBrain } from './pursuit.js';
import { timeToReach } from '../../sim/move.js';
import { startAct, speedOf } from '../../sim/player.js';
import { part } from '../../sim/blocks.js';
import { isFreeKick, isPlace } from '../special.js';

const _o = { x: 0, z: 0 }, _i = {};
const facing = (sim, e) => ((e.side === 'O') === (sim.play.dir > 0) ? 0 : Math.PI);

export function runSpecial(sim, dt) {
  const p = sim.play, sp = p.special, b = sim.ball, c = sim.carrier(), loose = sp.away && !c && (sp.blocked || sp.touched || sp.landed !== null) && !isPlace(sp.kind) || b.kind === 'fumble' && !c || sp.blocked && !c; remember(sim);
  for (const e of sim.players) {
    e.block = e.rush = e.tackle = null; if (!e.onField || e.state !== 'up') continue;
    const job = e.assign.role;
    if (sp.fake && c && e.side === 'D' && e.ai.sees === undefined) e.ai.sees = p.t + sim.rng.ai.range(0.25, 0.8) + 0.05 * hypot2(e.p.x - c.p.x, e.p.z - c.p.z); // nobody across the line expects it
    if (c && (c.ai.runner || c.team !== p.offTeam) && !(p.t < e.ai.sees)) { // somebody is running with it
      if (e === c) carrierBrain(sim, e, dt); else if (e.team === c.team) wallFor(sim, e, c); else cover(sim, e, c);
      continue;
    }
    if (loose && (b.kind === 'fumble' || sp.blocked || sp.touched || sp.kind === 'onside') && closest(sim, e, b) < 4) { if (!(sp.fairLeft === e.id)) { chase(e, b); continue; } }
    switch (job) {
      case 'snap': case 'wall': if (e.side === 'O') place(sim, sp, e); else wall(sim, sp, e); break;
      case 'push': push(sim, sp, e); break; case 'edge': edge(sim, sp, e); break;
      case 'hold': holder(sim, sp, e); break; case 'kick': kicker(sim, sp, e); break; case 'punt': punter(sim, sp, e); break;
      case 'shield': case 'gunner': coverPunt(sim, sp, e); break; case 'jam': jam(sim, sp, e); break; case 'rush': rush(sim, sp, e); break; case 'up': up(sim, sp, e); break;
      case 'cover': coverKick(sim, sp, e); break; case 'hands': case 'return': returner(sim, sp, e); break;
      default: hold(e, facing(sim, e)); watch(sim, e);
    }
  }
}
const watch = (sim, e) => { const b = sim.ball.p; eyes(e, b.x, b.y, b.z); };
/** How many men of his team are nearer to the ball than he is. */
function closest(sim, e, b) { const d = hypot2(b.p.x - e.p.x, b.p.z - e.p.z); let n = 0; for (const q of sim.players) if (q.team === e.team && q !== e && q.state === 'up' && hypot2(b.p.x - q.p.x, b.p.z - q.p.z) < d) n++; return n; }
function chase(e, b) { const t = clamp(hypot2(b.p.x - e.p.x, b.p.z - e.p.z) / 7, 0, 0.8); seek(e, b.p.x + b.v.x * t, b.p.z + b.v.z * t); eyes(e, b.p.x, b.p.y, b.p.z); }

// ---- place kicks ---------------------------------------------------------------------------------------------------
/** Shoulder to shoulder: he takes the man in front of him and does not move his inside foot. */
function place(sim, sp, e) {
  if (e.assign.role === 'snap' && sim.play.t < 0.2 || sp.good !== null) { hold(e, facing(sim, e)); return watch(sim, e); }
  if (!isPlace(sp.kind)) return coverPunt(sim, sp, e);
  const on = e.engaged ? e.engaged.d : e.ai.manId !== undefined ? sim.players[e.ai.manId] : null; let best = on && on.state === 'up' && hypot2(on.p.x - e.p.x, on.p.z - e.p.z) < 1.9 ? on : null, bd = 1.5;
  if (!best) for (const d of sim.players) if (d.side === 'D' && d.state === 'up' && !d.engaged) { const q = hypot2(d.p.x - e.p.x, d.p.z - e.p.z); if (q < bd) { bd = q; best = d; } }
  if (best) { e.block = { on: best.id, kind: 'drive', x: 0, z: sim.play.dir }; eyes(e, best.p.x, 1.3, best.p.z); if (!e.engaged) { seek(e, best.p.x, best.p.z - sim.play.dir * 0.4, 2.2, { yaw: yawTo(e, best.p.x, best.p.z) }); return; } }
  const h = e.ai.post || (e.ai.post = { x: e.p.x, z: e.p.z }); seek(e, h.x, h.z - sim.play.dir * 0.25, 1.4, { stop: true, yaw: facing(sim, e) }); e.cmd.low = 0.9;
}
/** Once in a long while a blocker steps the wrong way or misses with his hands, and one man comes clean. */
function seam(sim, sp) {
  if (sp.seam !== undefined || !sp.center && sp.center !== 0) return; const r = sim.rng.phys, men = sim.players.filter((e) => e.side === 'D' && e.assign.role === 'edge'); sp.seam = -1;
  if (!men.length || !r.chance(0.25)) return; const d = men[Math.floor(r.range(0, men.length - 0.001))]; sp.seam = d.id; d.ai.freeUntil = sim.t + 3; if (d.engaged) part(d.engaged); for (const o of sim.players) if (o.side === 'O' && o.ai.manId === d.id) o.ai.beatUntil = sim.t + 0.9;
}
/** Up the middle: get under him, get a yard, and get the hands up when the foot swings. */
function push(sim, sp, e) {
  seam(sim, sp);
  if (sp.good !== null || sp.away && !sp.blocked && sim.ball.t > 0.35) { hold(e, null); return watch(sim, e); }
  seek(e, sp.spot.x + (e.p.x - sp.spot.x) * 0.5, sp.spot.z + sim.play.dir * 1.6); e.cmd.low = 0.9; handsUp(sim, sp, e);
}
function edge(sim, sp, e) {
  seam(sim, sp);
  if (sp.good !== null || sp.away && !sp.blocked && sim.ball.t > 0.35) { hold(e, null); return watch(sim, e); }
  const dir = sim.play.dir, s = Math.sign(e.p.x - sp.spot.x) || 1, past = (sim.play.losZ - e.p.z) * dir > 1.1; e.ai.why = 'block';
  if (!past) seek(e, sp.spot.x + s * 4.4, sim.play.losZ - dir * 2.2); else seek(e, sp.spot.x + s * 0.2, sp.spot.z + dir * 1.1); handsUp(sim, sp, e);
}
function handsUp(sim, sp, e) {
  const t = sim.play.t, at = sp.contactAt; if (at === null || t < at - 0.10 || t > at + 0.2 || e.ai.leapt) return; e.ai.leapt = true; if (!e.engaged || e.engaged.t > 0.4) startAct(e, 'swat', 0.55);
}
function holder(sim, sp, e) {
  const d = sim.play.dir; e.ai.handsFor = true; if (sim.play.t > 0.30 && !e.ai.held) { e.ai.held = true; startAct(e, 'hold', 1.4); }
  hold(e, d > 0 ? Math.PI / 2 * 0.55 : Math.PI - Math.PI / 2 * -0.55); if (!e.ai.held) e.stance = 'holder'; if (sp.away && sp.good !== null) e.stance = null; watch(sim, e);
}
/** He stands a few steps off to the left, runs at the ball in a straight line and is beside it exactly when he has to be; he comes square to the posts only as the leg goes through. */
function kicker(sim, sp, e) {
  const p = sim.play, d = p.dir, b = sp.spot, h = sp.yaw, s = Math.sin(h), c = Math.cos(h), free = isFreeKick(sp.kind); watch(sim, e);
  if (sp.away) { // through the ball, a hop on the standing leg, and he looks after it; from a kickoff he goes on as the last man back
    if (e.act) { const v = lerp(2.4, 0.8, clamp01((e.act.t - 0.42) / 0.5)); e.cmd.x = e.v.x = s * v; e.cmd.z = e.v.z = c * v; e.cmd.yaw = h; return; }
    if (free) return seek(e, lerp(b.x, sim.ball.p.x, 0.3), p.losZ + d * (p.t > 3 ? 14 : 6), 5, { stop: true, yaw: d > 0 ? 0 : Math.PI }); e.ai.calm = true; return hold(e, h);
  }
  const dx = b.x - s * 0.36 + c * 0.13 - e.p.x, dz = b.z - c * 0.36 - s * 0.13 - e.p.z, D = hypot2(dx, dz) || 1e-3, left = Math.max(1 / 60, sp.contactAt !== null ? sp.contactAt - p.t : free ? Math.max(0.9, 1.75 - p.t) : 9);
  if (left > (free ? 1.45 : 0.95) && !e.ai.off) { e.stance = 'kicker'; return hold(e, h); }
  // As fast as it takes and no faster, a third slower once the standing foot is down. The ball does not move for him, so this is exact.
  e.ai.off = true; e.stance = null; const v = Math.min(hypot2(e.v.x, e.v.z) + 9.5 / 60, left > 0.13 ? D / (left - 0.045) : D / left), from = Math.atan2(dx, dz); if (left > 0.17) e.ai.from = from; const k = smoothstep(0.17, -0.06, left);
  e.cmd.x = e.v.x = dx / D * v; e.cmd.z = e.v.z = dz / D * v; e.cmd.yaw = left > 0.17 ? from : e.ai.from + wrap(h - e.ai.from) * k; e.cmd.sprint = 0;
}
function punter(sim, sp, e) {
  const p = sim.play, d = p.dir; watch(sim, e); const yaw = sp.yaw - sp.aim * sp.turnMax;
  if (sp.away) { if (e.act) { e.cmd.x = 0; e.cmd.z = d * 1.2; e.cmd.yaw = yaw; return; } return hold(e, yaw); }
  if (sp.stage === 'snap' || sp.stage === 'set') { e.stance = p.t > 0.45 ? null : 'punter'; return hold(e, d > 0 ? 0 : Math.PI); }
  const left = sp.contactAt === null ? 9 : sp.contactAt - p.t; e.cmd.yaw = yaw; e.cmd.sprint = 0; const v = left > 1.3 ? 0.5 : left > 0.5 ? 2.6 : 1.8; e.cmd.x = Math.sin(yaw) * v; e.cmd.z = Math.cos(yaw) * v;
}

// ---- punts ---------------------------------------------------------------------------------------------------------
function coverPunt(sim, sp, e) {
  const p = sim.play, d = p.dir, gun = e.assign.role === 'gunner', go = gun || sp.away && !heldUp(sim, e) || e.assign.role === 'snap' && p.t > (sp.contactAt ?? 9) - 0.2;
  if (!go) { // kick-step back and make him run round
    if (p.t < 0.15 && e.assign.role === 'snap') return hold(e, facing(sim, e));
    let best = e.engaged ? e.engaged.d : null, bd = 3.4; if (!best) for (const q of sim.players) if (q.side === 'D' && q.state === 'up' && !q.engaged) { const D = hypot2(q.p.x - e.p.x, q.p.z - e.p.z) + 0.6 * Math.abs(q.p.x - e.p.x); if (D < bd) { bd = D; best = q; } }
    if (!best) return hold(e, facing(sim, e)); e.block = { on: best.id, kind: 'pass', x: 0, z: 0 }; const P = sim.players[sp.by].p, dx = P.x - best.p.x, dz = P.z - best.p.z, l = hypot2(dx, dz) || 1, depth = clamp((best.p.z + dz / l * 0.8 - p.losZ) * d, -3.4, -0.5); if (e.slot === 'PP') return seek(e, best.p.x + dx / l * 0.8, best.p.z + dz / l * 0.8, 3, { stop: true, yaw: yawTo(e, best.p.x, best.p.z) });
    seek(e, best.p.x + dx / l * 0.7, p.losZ + d * depth, 3, { stop: true, yaw: yawTo(e, best.p.x, best.p.z) }); return eyes(e, best.p.x, 1.3, best.p.z);
  }
  lane(sim, sp, e, gun);
}
/** The return begins at the line: whoever has a man leaning on him gets away from him a second later than he would like. */
function heldUp(sim, e) { const a = e.ai; if (a.release === undefined) { const g = e.engaged, q = g && (g.o === e ? g.d : g.o); a.release = sim.t + (q && q.ai.go === false ? sim.rng.ai.range(0.3, 1.4) : 0); } return sim.t < a.release; }
/** Down the field in his lane, tighter the closer he gets, and never into the man who is catching it. */
function lane(sim, sp, e, gun) {
  const p = sim.play, d = p.dir, b = sim.ball, T = sp.away ? b.target : { x: p.ballX, z: p.losZ + d * 42 * YD }, R = sp.ret >= 0 ? sim.players[sp.ret] : null, side = -d * (e.assign.lane || 0) * YD, dz = (T.z - e.p.z) * d, k = clamp01((dz - 4) / 34), lx = sp.away ? T.x : p.ballX;
  _o.x = clamp(lx + side * (gun ? 0.12 + 0.75 * k : 0.25 + 0.75 * k), -FIELD.HALF_W + 1.2, FIELD.HALF_W - 1.2); _o.z = T.z - d * (gun ? 1.2 : 3.5 + Math.abs(e.assign.lane || 0) * 0.12); if (dz < 0) _o.z = T.z + d * 0.5;
  watch(sim, e); if (sp.landed !== null && !sp.touched) { // it is on the ground: stop it before the goal line
    if (closest(sim, e, b) < 2) return chase(e, b);
  }
  const near = hypot2(_o.x - e.p.x, _o.z - e.p.z), left = sp.away ? b.flight - b.t : 9; if (R && sp.fair && hypot2(R.p.x - e.p.x, R.p.z - e.p.z) < 3) return hold(e, yawTo(e, R.p.x, R.p.z));
  if (near > 3) skirt(sim, e, _o, -1, 0.8, 3); seek(e, _o.x, _o.z, near < 6 && left > 0.3 ? Math.max(2.5, near / Math.max(0.3, left)) : e.ai.rode > sim.t - 0.2 ? e.ph.vmax * 0.84 : 99, { stop: near < 5 });
}
function jam(sim, sp, e) {
  if (e.ai.until === undefined) e.ai.until = clamp(sim.rng.ai.normal((e.slot === 'J2' || e.slot === 'R6' ? 2.3 : 4.2) + 0.4, 0.9), 0.9, 6.5);
  const g = sim.players[e.ai.manId]; if (!g || g.state !== 'up' || sp.fair || sim.play.t > e.ai.until) { if (!sp.fair && sp.ret >= 0 && sp.away) return wallFor(sim, e, sim.players[sp.ret]); hold(e, null); return watch(sim, e); }
  const d = sim.play.dir, D = hypot2(g.p.x - e.p.x, g.p.z - e.p.z), T = sp.away ? sim.ball.target : { x: sim.play.ballX, z: sim.play.losZ + d * 40 }, dx = T.x - g.p.x, dz = T.z - g.p.z, l = hypot2(dx, dz) || 1;
  e.block = { on: g.id, kind: 'drive', x: -dx / l + Math.sign(g.p.x) * 0.5, z: -dz / l }; const i = intercept(e, g, _i), a = Math.min(1.2, D * 0.45); seek(e, i.x + dx / l * a, i.z + dz / l * a, 99, { yaw: D < 3 ? yawTo(e, g.p.x, g.p.z) : null }); eyes(e, g.p.x, 1.3, g.p.z);
}
/** Two or three go for the ball, the rest hold their man up and turn to block. */
function rush(sim, sp, e) {
  const p = sim.play, d = p.dir; if (e.ai.go === undefined) e.ai.go = sp.allOut === undefined ? ((sp.allOut = sim.rng.ai.chance(0.14)), sp.allOut || sim.rng.ai.chance(0.4)) : sp.allOut || sim.rng.ai.chance(0.4);
  if (sp.away && sim.ball.t > 0.25 && !sp.blocked) return wall(sim, sp, e);
  if (!e.ai.go && p.t > 0.3) { const m = sim.players[e.ai.manId]; if (!m || m.state !== 'up' || sp.away && !(sim.t < m.ai.release)) return wall(sim, sp, e); seek(e, m.p.x, m.p.z + d * 0.6, 3.5, { yaw: yawTo(e, m.p.x, m.p.z) }); return watch(sim, e); } // he leans on his man instead
  const P = sim.players[sp.by].p; seek(e, lerp(P.x, e.p.x, 0.12), P.z + d * 1.9); e.cmd.low = 0.5; handsUp(sim, sp, e); watch(sim, e);
}
function up(sim, sp, e) { if (!sp.away && sim.play.t < 1.2) { hold(e, facing(sim, e)); return watch(sim, e); } wall(sim, sp, e); }

// ---- the wall ------------------------------------------------------------------------------------------------------
/** Before the ball is caught. On a kickoff nobody moves until it has come down. */
function wall(sim, sp, e) {
  if (isFreeKick(sp.kind)) { if (sp.kind === 'kickoff' && !sp.free) { hold(e, facing(sim, e)); return watch(sim, e); } if (sp.kind !== 'kickoff' && sim.play.t < 2.1) { hold(e, facing(sim, e)); return watch(sim, e); } }
  const R = sp.ret >= 0 ? sim.players[sp.ret] : null; if (sp.fair || !R) { hold(e, null); return watch(sim, e); }
  wallFor(sim, e, R);
}
/** A man each, nobody twice, and stay between him and the ball. */
function wallFor(sim, e, c) {
  const p = sim.play; let m = e.engaged ? e.engaged.d : e.ai.wallId !== undefined ? sim.players[e.ai.wallId] : null, up = c.team === p.offTeam ? p.dir : -p.dir;
  if (m && (m.state !== 'up' || m.team === e.team || !e.engaged && (m.p.z - c.p.z) * up < -1.5)) m = null;
  if (!m) { let best = 1e9; for (const q of sim.players) { if (q.team === c.team || q.state !== 'up' || !q.onField || q.engaged && q.engaged.o !== e) continue; if ((q.p.z - c.p.z) * up < -1) continue; const D = hypot2(q.p.x - e.p.x, q.p.z - e.p.z), C = hypot2(q.p.x - c.p.x, q.p.z - c.p.z); let s = D + 0.25 * C + 1.6 * Math.abs(q.p.x - e.p.x); for (const f of sim.players) if (f !== e && f.team === e.team && f.ai.wallId === q.id && f.state === 'up') s += 9; if (s < best) { best = s; m = q; } } e.ai.wallId = m ? m.id : undefined; }
  if (!m) { seek(e, c.p.x + (e.p.x > c.p.x ? 2 : -2), c.p.z + up * 5, 7); return; }
  const dx = c.p.x - m.p.x, dz = c.p.z - m.p.z, l = hypot2(dx, dz) || 1, D = hypot2(m.p.x - e.p.x, m.p.z - e.p.z), out = Math.sign(m.p.x - c.p.x) || 1; e.block = { on: m.id, kind: 'drive', x: out * 0.8 - dx / l * 0.5, z: -dz / l * 0.8 };
  if (e.engaged) return; const i = intercept(e, m, _i), meets = ((m.p.x - e.p.x) * dx + (m.p.z - e.p.z) * dz) / l < 0, a = Math.min(1.1, D * 0.4); _o.x = i.x + dx / l * a; _o.z = i.z + dz / l * a;
  // The man comes at him: short steps and square to him, whoever runs at a runner at full speed hits air. The man is past him or beside him: go, and keep a hand on his hip
  if (D < 1.7 && !meets) m.ai.rode = sim.t; seek(e, _o.x, _o.z, meets && D < 5 ? 1.5 + 0.9 * D : D < 2.2 ? 4.5 : 99, { yaw: D < 4 ? yawTo(e, m.p.x, m.p.z) : null }); eyes(e, m.p.x, 1.3, m.p.z);
}

// ---- coverage ------------------------------------------------------------------------------------------------------
function coverKick(sim, sp, e) {
  if (sp.kind === 'kickoff' ? !sp.free : !sp.away) { if (sp.kind === 'kickoff' || sim.play.t < (sp.contactAt ?? 9) - 0.35) hold(e, facing(sim, e)); else seek(e, e.p.x, e.p.z + sim.play.dir * 3, 3.2); return watch(sim, e); }
  if (sp.kind === 'onside') { const b = sim.ball, D = hypot2(b.p.x - e.p.x, b.p.z - e.p.z); if (closest(sim, e, b) < 5) return chase(e, b); return seek(e, e.p.x, sim.play.losZ + sim.play.dir * 11 * YD, 99); }
  lane(sim, sp, e, false);
}
/** He has the ball: lanes first, then the tackle. */
function cover(sim, e, c) {
  const p = sim.play, D = hypot2(c.p.x - e.p.x, c.p.z - e.p.z), up = c.team === p.offTeam ? p.dir : -p.dir, ahead = (e.p.z - c.p.z) * up, L = e.assign.lane;
  if (L === undefined || D < 13 || ahead < 2) return pursueBrain(sim, e, c);
  const k = clamp01((D - 10) / 26), lx = -p.dir * L * YD; _o.x = clamp(c.p.x + c.v.x * 0.5 + (lx - c.p.x) * 0.62 * k, -FIELD.HALF_W + 1, FIELD.HALF_W - 1); _o.z = c.p.z + up * 2.5; skirt(sim, e, _o, c.id, 0.8, 3); seek(e, _o.x, _o.z); eyes(e, c.p.x, 1.1, c.p.z);
}

// ---- the returner --------------------------------------------------------------------------------------------------
function returner(sim, sp, e) {
  const p = sim.play, b = sim.ball, d = p.dir; watch(sim, e); if (!sp.away) return hold(e, facing(sim, e));
  if (sp.ret !== e.id) { // the other one leads the way
    if (sp.kind === 'onside') { const m = nearestCover(sim, e); if (m && b.t > 0.4) { e.block = { on: m.id, kind: 'drive', x: 0, z: -d }; return seek(e, m.p.x, m.p.z, 5, { yaw: yawTo(e, m.p.x, m.p.z) }); } return hold(e, facing(sim, e)); }
    const R = sim.players[sp.ret]; if (!R || !sp.free) return hold(e, facing(sim, e)); return wallFor(sim, e, R);
  }
  const T = b.target, left = b.state === 'air' ? Math.max(0.01, b.flight - b.t) : 0, a = 50 + T.z * d / YD;
  // decide once, a second before it comes down: catch it, wave them off, or get out of the way
  if (sp.kind === 'punt' && !e.ai.called && b.state === 'air' && left < 1.15 && b.bounces === 0) {
    e.ai.called = true; let first = 9; for (const q of sim.players) if (q.side === 'O' && q.state === 'up') first = Math.min(first, timeToReach(q, T.x, T.z, 1.2) + (q.engaged ? 1.4 : 0));
    e.ai.room = first - left; const brave = sim.rng.ai.range(0.3, 1.1);
    if (a > 92 && !(sp.user)) e.ai.leaveIt = true; else if (!e.ai.steered && e.ai.room < brave && timeToReach(e, T.x, T.z, 0.5) < left + 0.1) fairCatch(sim, sp, e);
    else if (timeToReach(e, T.x, T.z, 0.6) > left + 0.35) e.ai.leaveIt = true;
  }
  if (e.ai.leaveIt || b.bounces > 0 && sp.kind === 'punt') { // a bouncing punt belongs to the other team's nerves
    const near = nearestTo(sim, b.p, e), D = hypot2(b.p.x - e.p.x, b.p.z - e.p.z); if (b.bounces > 0 && near > 7 && b.p.y < 1.3 && hypot2(b.v.x, b.v.z) < 7 && 50 + b.p.z * d / YD < 95) { e.ai.leaveIt = false; return chase(e, b); }
    e.ai.leaveIt = true; if (D < 4) return seek(e, e.p.x + (e.p.x - b.p.x) * 2, e.p.z + d * 0.5, 4); return hold(e, null);
  }
  if (b.state === 'loose' || b.bounces > 0) return chase(e, b);
  // a step behind the spot, so that he comes through the catch moving forward
  const early = sp.kind === 'punt' && !sp.fair ? clamp(left - 0.45, 0, 1) * 1.1 : isFreeKick(sp.kind) ? clamp(left - 0.4, 0, 1.2) * 2.6 : 0; seek(e, T.x, T.z + d * early, 99, { stop: left > 0.35, yaw: hypot2(T.x - e.p.x, T.z - e.p.z) < 5 ? facing(sim, e) : null });
}
export function fairCatch(sim, sp, e) { if (sp.fair || isPlace(sp.kind) || sim.ball.bounces > 0 || !sp.away) return false; sp.fair = true; startAct(e, 'fairCatch', 1.25); sim.emit('fairCatch', { by: e.id }); return true; }
function nearestTo(sim, q, e) { let m = 99; for (const o of sim.players) if (o.team !== e.team && o.state === 'up') m = Math.min(m, hypot2(o.p.x - q.x, o.p.z - q.z)); return m; }
function nearestCover(sim, e) { let best = null, m = 9; for (const o of sim.players) if (o.team !== e.team && o.state === 'up' && !o.engaged) { const D = hypot2(o.p.x - e.p.x, o.p.z - e.p.z); if (D < m) { m = D; best = o; } } return best; }

/** A knee or a spike: everybody stands up out of his stance and watches. */
export function runQuick(sim) { for (const e of sim.players) { e.block = e.rush = e.tackle = null; if (e.onField && e.state === 'up') { hold(e, facing(sim, e)); watch(sim, e); } } }
