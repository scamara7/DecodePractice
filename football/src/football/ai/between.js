// What the 22 men do when the ball is not live: line up, get set, walk back after the whistle.
import { hold, seek, eyes } from './common.js';
import { hypot2, headingOf, clamp, wrap } from '../../core/math.js';
import { FIELD } from '../../core/units.js';
import { afterBrain, gently, huddleBrain, sidelineBrain, own } from './after.js';

export function betweenBrain(sim, e, dt) {
  if (!sim.settings.fast) { const ph = sim.game.phase; if (ph === 'dead' || ph === 'final') return afterBrain(sim, e, dt); if (ph === 'playcall') return sim.game.lined ? easeBrain(sim, e) : huddleBrain(sim, e, dt); if (ph === 'coin' || ph === 'halftime') return sidelineBrain(sim, e); }
  if (e.state !== 'up' || e.body) return;
  const h = e.ai.home; if (!h || sim.game.phase !== 'presnap') return hold(e);
  const at = creep(sim, e, h), d = hypot2(at.x - e.p.x, at.z - e.p.z), near = at !== h && d < 1.6;
  if (d > 0.12 && near) { seek(e, at.x, at.z, Math.min(1.3, 2.4 * d), { yaw: h.yaw, sprint: 0 }); gently(e, dt); e.stance = h.stance; return eyes(e, sim.game.ballX, 1, sim.game.los, 0.6); }
  if (d > 0.12) { e.stance = null; seek(e, at.x, at.z, h.v ?? (d > 6 ? 7 : 4.2), { stop: !h.run, yaw: d < 2 && !h.run ? h.yaw : null }); eyes(e, h.x, 1.6, h.z, 0.3); return; }
  hold(e, h.yaw); if (Math.abs(e.v.x) + Math.abs(e.v.z) < 0.35) e.stance = h.stance;
}

/** How far from their places those behind the line wander before the snap, metres: along the line, up to it, away from it. */
const CREEP = { lb: [0.45, 0.45, 0.35], db: [0.35, 0.05, 0.45], safety: [0.9, 0.5, 0.8] }, _c = { x: 0, z: 0 };
/** Nobody in the back seven stands on one spot for long: every second or two he takes a step or two up, back or along the line, his eyes on the ball. */
function creep(sim, e, h) {
  const g = sim.game, C = CREEP[h.stance]; if (!C || e.side !== 'D' || h.run || sim.settings.fast || sim.play.special || sim.play.quick) return h;
  const n = Math.floor(g.phaseT / (1.2 + 1.1 * own(e, g, 21)) + own(e, g, 22)); if (!n || own(e, g, 23 + 3 * n) < 0.3) return h;
  const up = own(e, g, 25 + 3 * n) * (C[1] + C[2]) - C[2], way = Math.cos(h.yaw); _c.x = h.x + (2 * own(e, g, 24 + 3 * n) - 1) * C[0]; _c.z = h.z + way * Math.min(up, Math.max(0, Math.abs(h.z - g.los) - 1.2)); return _c;
}

/** The picture cuts to the line while the last ones are still coming up to it: a few steps short of his place, on his way. */
export function comeUp(e, g, yaw, stance, face) {
  const r = own(e, g, 11), wide = Math.abs(e.p.x - g.ballX) > 7, line = stance === 'three' || stance === 'two' || stance === 'center' || stance === 'four' || stance === 'te', back = line ? 0.35 + 0.75 * r : wide ? 0.9 + 1.5 * r : 0.5 + 1.1 * r, side = clamp((g.ballX - e.p.x) * 0.06, -0.9, 0.9) * (0.4 + r);
  e.ai.home = { x: e.p.x, z: e.p.z, yaw, stance, v: 1.5 + 1.5 * r + (wide ? 0.8 : 0) }; e.ai.calm = 1; e.p.x += side; e.p.z -= face * back;
  const h = headingOf(-side, face * back); e.v.x = Math.sin(h) * e.ai.home.v; e.v.z = Math.cos(h) * e.ai.home.v; e.yaw = h;
}
/** How a man waits at the line who has not heard the play yet: the line on two legs with its hands on its thighs, the others at ease. */
const EASE = { three: ['two', 'two', 'knees', 'two'], two: ['two', 'two', 'knees'], four: ['two', 'knees', 'handsOnHips'], te: ['two', 'knees'], wr: ['stand', 'handsOnHips', 'stand', 'wr'], slot: ['stand', 'handsOnHips', 'slot'], back: ['knees', 'back', 'stand'], qbGun: ['stand'], qbUnder: ['stand'], safety: ['safety', 'stand', 'handsOnHips'], db: ['db', 'stand', 'db'] };
function easeBrain(sim, e) {
  if (e.state !== 'up' || e.body) return; const g = sim.game, h = e.ai.home; if (!h) return hold(e); const d = hypot2(h.x - e.p.x, h.z - e.p.z);
  if (d > 0.12) { e.stance = null; seek(e, h.x, h.z, Math.min(h.v, 0.7 + 2.2 * d), { stop: true, yaw: d < 0.5 ? h.yaw : null, sprint: 0 }); eyes(e, h.x, 1.3, h.z + Math.cos(h.yaw) * 3, 0.4); return; }
  hold(e, h.yaw); if (Math.abs(e.v.x) + Math.abs(e.v.z) > 0.35) return; const L = EASE[h.stance]; e.stance = L ? L[Math.floor(own(e, g, 12) * L.length)] : h.stance;
  if (e.slot !== 'QB') return; const t = g.phaseT % 7; e.look.w = 0; // round to his coach, a hand over the ear hole to hear the call; then the plays on his wrist; then he looks the defense over
  if (t < 2.7) { hold(e, h.yaw + clamp(wrap(headingOf((e.team ? 1 : -1) * FIELD.HALF_W - e.p.x, -e.p.z) - h.yaw), -1, 1)); e.stance = 'listen'; } else if (t < 4.1) e.stance = 'wrist';
}
