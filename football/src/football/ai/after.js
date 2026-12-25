// Between the whistle and the next play: men get off the pile, the one who made the play enjoys it, his team mates
// come to him, everybody else jogs to the huddle. Nothing here decides anything about the game.
import { hold, seek, eyes, skirt } from './common.js';
import { dressEntity, resetForPlay, setState, startAct } from '../../sim/player.js';
import { part } from '../../sim/blocks.js';
import { letGo } from '../../sim/tackle.js';
import { headingOf, hypot2, clamp } from '../../core/math.js';
import { FIELD } from '../../core/units.js';

const _p = { x: 0, z: 0 };
const CELEBRATE = [1.6, 1.5, 2.2]; // the three clips, in the order findClip picks them

/** What there is to celebrate: { by, kind } or null. kind: 'td' 'turnover' 'sack' 'stop' 'first' 'big'. */
export function honour(sim) {
  const p = sim.play, r = sim.game.result; if (!r) return null; if (p.honourOf === r) return p.honour; p.honourOf = r; const by = r.by >= 0 ? r.by : -1, T = p.tackler ?? -1; let h = null;
  if (r.kick && r.why !== 'touchdown') h = p.special?.good && p.special.kind === 'fieldgoal' ? { by, kind: 'big' } : null;
  else if (r.why === 'touchdown') h = { by, kind: 'td' };
  else if (r.turnover) h = { by, kind: 'turnover' };
  else if (T >= 0 && r.why === 'down' && !p.thrown && by === p.qb && r.yards < 0 && p.off?.kind !== 'run') h = { by: T, kind: 'sack' };
  else if (T >= 0 && r.why === 'down' && !r.first && (r.yards < -1.5 || (sim.game.down > 4))) h = { by: T, kind: 'stop' };
  else if (by >= 0 && r.yards >= 15) h = { by, kind: 'big' };
  else if (by >= 0 && r.first) h = { by, kind: 'first' };
  if (h && h.by >= 0) h.team = sim.players[h.by].team; else h = null;
  return p.honour = h;
}

const clipOf = (e) => Math.abs(e.id * 7 + 1) % 3;
const cheer = (e) => { if (!e.act) startAct(e, 'celebrate', CELEBRATE[clipOf(e)]); e.ai.cheered = true; };

/** Where a man stands in the huddle: a ring behind the ball for the offense, a looser one for the defense. */
function place(sim, e, out) {
  const g = sim.game, off = e.team === g.possession, dir = g.dir, i = e.id % 11;
  if (off) { const a = i === 0 ? 0 : (0.75 + (i - 1) / 9 * 4.78), r = i === 0 ? 0.9 : 1.75 + (i % 2) * 0.2; out.x = clamp(g.ballX, -18, 18) + Math.sin(a) * r; out.z = g.los - dir * (7.5 - Math.cos(a) * r); out.yaw = headingOf(-Math.sin(a), -Math.cos(a) * dir); } else { out.x = clamp(g.ballX, -18, 18) + (i - 5) * 1.5 + ((i * 7) % 5) * 0.22; out.z = g.los + dir * (4 + ((i * 5) % 7) * 0.75); out.yaw = dir > 0 ? Math.PI : 0; }
  const lim = FIELD.END_Z - 1.5; out.z = clamp(out.z, -lim, lim); return out;
}

/** The whistle: everybody lets go of everybody. */
function loose(sim, e) { e.block = e.rush = e.tackle = null; if (e.engaged) part(e.engaged.lead || e.engaged); if (e.hold) letGo(sim, e.hold, false); }

/** Phase 'playcall'. The picture has just been cut, so whoever is a long way off may simply be there. */
export function huddleBrain(sim, e) {
  const g = sim.game, key = (g.quarter * 100 + g.box.drives.length) * 1000 + g.playNo; /* a new quarter: the other end of the field */ place(sim, e, _p);
  if (e.ai.huddle !== key) {
    loose(sim, e); if (e.holds) while (e.holds.length) letGo(sim, e.holds[0], false);
    if (e.body || e.state !== 'up' || e.act || hypot2(e.p.x - _p.x, e.p.z - _p.z) > 8) {
      if (sim.ball.holder === e.id) { sim.ball.state = 'dead'; sim.ball.holder = -1; } if (e.body) e.body.reset(); const slot = e.assign; resetForPlay(e); e.assign = slot;
      e.p.x = _p.x; e.p.z = _p.z; e.yaw = _p.yaw;
    }
    e.ai.huddle = key;
  }
  const d = hypot2(_p.x - e.p.x, _p.z - e.p.z);
  if (d > 0.25) seek(e, _p.x, _p.z, 3.2, { stop: true, yaw: d < 1.2 ? _p.yaw : null, sprint: 0 }); else hold(e, _p.yaw);
  eyes(e, g.ballX, 1.5, g.los - g.dir * 7, 0.5);
}

/** The row in the box score that decided the game: yards, scores and plays on defense on one scale, a little extra for winning. */
export function decider(g) { // of the winners, when somebody won
  const win = g.score[0] > g.score[1] ? 0 : g.score[1] > g.score[0] ? 1 : -1; let best = null, top = -1;
  for (const r of g.box.players.values()) {
    if (win >= 0 && r.team !== win) continue;
    const v = r.passYds * 0.045 + r.passTD * 4 - r.int * 3.5 - r.sacked * 0.6 + r.rushYds * 0.1 + r.rushTD * 5 + r.recYds * 0.1 + r.recTD * 5 + r.rec * 0.4 + r.tkl * 0.8 + r.sack * 3.5 + r.tfl + r.pick * 6 + r.pd * 1.5 + r.ff * 4;
    if (v > top) { top = v; best = r; }
  }
  return best;
}
/** The man the winners gather round when it is over: the one who decided it, if he is on the field. */
function finalHonour(sim) {
  const g = sim.game, p = sim.play; if (p.finalOf === g.box) return p.honour; p.finalOf = g.box; const win = g.score[0] === g.score[1] ? -1 : g.score[0] > g.score[1] ? 0 : 1, r = decider(g); if (win < 0) return p.honour = null;
  // He may have watched the last play from the sideline. He comes on while the picture is up in the stands.
  const eleven = sim.players.filter((q) => q.team === win), entry = r && sim.rosters[win].men.find((q) => q.num === r.num);
  let e = eleven.find((q) => r && q.num === r.num); if (!e) { e = eleven.find((q) => q.id !== sim.ball.carrier) || eleven[0]; if (entry) { loose(sim, e); dressEntity(e, entry); } } for (const q of sim.players) { q.ai.cheered = q.ai.joined = false; q.ai.place = undefined; }
  return p.honour = { by: e.id, kind: 'td', team: win };
}

/** Before the kick and at the half: three captains a side at midfield, everybody else along his own sideline. */
export function sidelineBrain(sim, e) {
  const i = e.id % 11, s = e.team === 0 ? -1 : 1, cap = i < 3 && sim.game.phase === 'coin'; _p.x = s * (cap ? 1.7 : FIELD.HALF_W - 1.6 - (i % 2) * 0.9); _p.z = cap ? (i - 1) * 1.05 : (i - 6.5) * 1.35; const yaw = s < 0 ? Math.PI / 2 : -Math.PI / 2, key = 'S' + sim.game.phase;
  if (e.ai.huddle !== key) { if (sim.game.phase === 'coin') { resetForPlay(e); e.p.x = _p.x; e.p.z = _p.z; e.yaw = yaw; } e.ai.huddle = key; loose(sim, e); }
  if (e.state === 'down' && !e.body) return setState(e, 'getup'); if (e.state !== 'up' || e.body) return;
  const d = hypot2(_p.x - e.p.x, _p.z - e.p.z); if (d > 0.3) seek(e, _p.x, _p.z, 3.4, { stop: true, yaw: d < 1.2 ? yaw : null }); else hold(e, yaw); eyes(e, 0, 1.6, 0, 0.6);
}

/** Phases 'dead' and 'final'. */
export function afterBrain(sim, e) {
  const g = sim.game, over = g.phase === 'final', t = over ? g.phaseT + 1 : g.phaseT, r = g.result, H = over ? finalHonour(sim) : honour(sim), hero = H ? sim.players[H.by] : null;
  if (t > 0.12 + (e.id % 5) * 0.06) loose(sim, e);
  if (e.state === 'down' && !e.body && e.stateT > 0.45) { setState(e, 'getup'); return; }     // the man with the ball gets up as well
  if (e.state !== 'up' || e.body) return;
  if (e.act) { hold(e, e.act.name === 'celebrate' ? e.yaw : null); return; }
  if (over ? !H : !r || (r.kick && !H)) return hold(e);
  if (over && e.ai.cheered && g.phaseT % 5 < 0.02) e.ai.cheered = false;                      // they keep at it

  if (hero && e === hero && !e.ai.cheered) {
    const speed = hypot2(e.v.x, e.v.z), big = H.kind === 'td' || H.kind === 'turnover';
    if (big && speed > 2.2 && t < 1.1) { slow(e, Math.max(1.5, speed - 0.14)); return; }        // run it out
    if (H.kind === 'first') { hold(e, g.dir > 0 ? 0 : Math.PI); if (speed < 1) { startAct(e, 'signalFirst', 1.5); e.ai.cheered = true; } return; }
    hold(e, big ? headingOf(-e.p.x, -e.p.z * 0.6) : null); if (speed < 1.2) cheer(e); return;
  }
  if (over && e === hero) { hold(e, headingOf(-e.p.x, -e.p.z * 0.6)); return; }
  if (hero && e.team === H.team && e !== hero) {
    // the nearest ones come to him: how many depends on how much it was worth
    const want = H.kind === 'td' || H.kind === 'turnover' ? 6 : H.kind === 'sack' || H.kind === 'big' ? 3 : 1, mine = hypot2(e.p.x - hero.p.x, e.p.z - hero.p.z); let ahead = 0;
    for (const o of sim.players) if (o !== e && o !== hero && o.team === e.team && o.onField) { const q = hypot2(o.p.x - hero.p.x, o.p.z - hero.p.z); if (q < mine || (q === mine && o.id < e.id)) ahead++; }
    if ((ahead < want || e.ai.joined) && mine < 30) {
      e.ai.joined = true; const a = e.ai.place ??= want > 3 ? headingOf(-hero.p.x, -hero.p.z * 0.6) + 1.35 + Math.min(5, ahead) / 5 * 3.58 : Math.atan2(e.p.x - hero.p.x, e.p.z - hero.p.z), /* a crowd leaves the side he faces open */ ring = 1.25 + (e.id % 3) * 0.3, x = hero.p.x + Math.sin(a) * ring, z = hero.p.z + Math.cos(a) * ring, d = hypot2(x - e.p.x, z - e.p.z), face = headingOf(hero.p.x - e.p.x, hero.p.z - e.p.z);
      eyes(e, hero.p.x, 1.7, hero.p.z);
      if (d > 0.5) { _p.x = x; _p.z = z; if (d > 2) skirt(sim, e, _p, hero.id); seek(e, _p.x, _p.z, H.kind === 'td' || H.kind === 'turnover' ? 6 : 4, { stop: true, yaw: d < 1.5 ? face : null }); return; }
      hold(e, face); if (!e.ai.cheered && mine < 2.6 && (e.id + g.playNo) % 3 !== 0) cheer(e); return;
    }
  }
  // the rest: a moment to breathe, then back to the huddle at a jog. Beaten men walk with their heads down.
  if (t < 0.5 + (e.id * 7 % 10) * 0.09) { hold(e); return; }
  if (over) { _p.x = (e.team === 0 ? -1 : 1) * (FIELD.HALF_W - 2); _p.z = clamp(e.p.z, -12, 12); _p.yaw = 0; } else place(sim, e, _p); const beaten = hero && e.team !== H.team && H.kind !== 'first', d = hypot2(_p.x - e.p.x, _p.z - e.p.z), yaw = _p.yaw;
  if (d < 0.4) { hold(e, yaw); return; } if (d > 3) skirt(sim, e, _p);
  seek(e, _p.x, _p.z, beaten ? 1.5 : 2.6 + (e.id % 4) * 0.35, { stop: true, yaw: d < 1.5 ? yaw : null, sprint: 0 });
  if (beaten) eyes(e, e.p.x + Math.sin(e.yaw) * 2.2, 0.2, e.p.z + Math.cos(e.yaw) * 2.2, 0.8); else eyes(e, sim.ball.p.x, 1.2, sim.ball.p.z, 0.4);
}
function slow(e, v) { const s = hypot2(e.v.x, e.v.z) || 1; seek(e, e.p.x + e.v.x / s * 4, clamp(e.p.z + e.v.z / s * 4, -FIELD.END_Z + 1.2, FIELD.END_Z - 1.2), v); }
