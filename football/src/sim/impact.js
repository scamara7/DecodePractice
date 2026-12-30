// What a hit is called. No dice here either: the name follows from what the collision did to the two men, and that is known in the
// moment it happens. Everybody who makes something of a hit (camera, sound, crowd, words, replay) listens to this one event:
//
//   impact { name, force (pounds), mph, show 'lb' | 'mph', big 0..1, by, on, x, y, z, nx, nz }   once for every hit worth a word
//     by did it, on had it done to him, big: 0 worth a word .. 1 the hit of the season, nx nz: the way the force went. Half of big is the
//     force and half is what one sees of it: how fast the man leaves his place.
//   named { name, on, more }   the same hit has a better name now and is worth more: he has turned over in the air
import { clamp01, hypot2 } from '../core/math.js';
import { toMph } from '../core/units.js';

export const pounds = (J) => J / 0.085 / 4.448;
/** So hard has a hit to be before anybody gives it a name (newton seconds; a common tackle is 300). */
const LOUD = 500;

/** Somebody stands right behind him, on the side the force goes: however hard it was, he cannot fly. */
const boxed = (sim, c, d, H) => sim.players.some((e) => { if (e === c || e === d || !e.onField || e.body) return false; const x = e.p.x - c.p.x, z = e.p.z - c.p.z, l = hypot2(x, z); return l < 1.2 && x * H.nx + z * H.nz > 0.35 * l; });

/** The runner has lost his feet at once. H: the collision (tackle.js), up: how fast he was lifted, fly: how fast he was thrown. */
export function nameHit(sim, d, c, H, up, fly) {
  const P = sim.play, w = P.struck, view = Math.sin(c.yaw) * -H.nx + Math.cos(c.yaw) * -H.nz; // where he looks against where the man comes from
  const passer = c.id === P.qb && !c.ai.runner, k = clamp01((H.J - 260) / 440), far = !H.low && boxed(sim, c, d, H) ? 0 : clamp01(fly / 3.5); let name = '', big = 0.5 * k + 0.5 * far;
  if (w && w.on === c.id && sim.t - w.t < 0.3 && w.by !== d.id && w.J > 170 && H.J > 200 && w.nx * H.nx + w.nz * H.nz < -0.25) { name = 'Sandwich'; big = Math.max(big, 0.85 * clamp01((H.J + w.J - 320) / 480)); }
  else if ((view < -0.25 && !H.low || passer && view < 0.1) && H.J > 330) { name = 'Blindside'; big += 0.1; }
  else if (!H.low && up > 0.9 && far > 0.25 && H.edge > -0.3 && H.J > 380) { name = 'Decleater'; big += 0.1; }   // both feet off the ground, taken from the front, and backwards
  else if (H.low && H.J > 430) name = 'Upended';
  else if (H.J > LOUD || far > 0.6 && H.J > 330) name = 'Big hit';
  P.struck = { t: sim.t, on: c.id, by: d.id, nx: H.nx, nz: H.nz, J: H.J, said: name && 'Flipped' };
  if (name && P.out !== sim.t) call(sim, name, d, c, H, clamp01(big), name === 'Blindside' && !passer ? 'mph' : 'lb');
}
/** The runner went through his man: with his pads, or with his arm out in front of them. */
export function nameTruck(sim, c, d, H) { const said = H.J > 230 && (c.guard && c.guard.push > 0.4 ? 'Stiff arm' : 'Truck'); sim.play.struck = { t: sim.t, on: d.id, by: c.id, nx: -H.nx, nz: -H.nz, J: H.J, said }; if (said) call(sim, said, c, d, { ...H, nx: -H.nx, nz: -H.nz }, clamp01((H.J - 230) / 380)); }
/** Head on, and neither gives: both stand where they met. */
export function nameStop(sim, d, c, H) { if (H.J > 350 && Math.abs(H.edge) < 0.22) call(sim, 'Stood up', d, c, H, clamp01((H.J - 300) / 900)); }
/** His hand was stronger than the other man's arms. */
export function nameArm(sim, c, d, J) { call(sim, 'Stiff arm', c, d, { J, h: 1.3 }, clamp01(0.15 + J / 1200)); }
/** A blocker has put his man on the grass: said once a play, and only where the ball is. */
export function namePancake(sim, o, d, J) { const P = sim.play, b = sim.ball.p; if (P.cake || hypot2(d.p.x - b.x, d.p.z - b.z) > 4.5) return; P.cake = true; call(sim, 'Pancake', o, d, { J, h: 0.7 }, Math.min(0.3, 0.1 + J / 4000)); }
/** His hips are over his shoulders and he is off the ground: that is a flip, whoever did it and however soft it was; run over he was, all the same. (A ball that is out is the bigger news.) */
export function nameFlip(sim, e) { const w = sim.play.struck; if (!w || w.on !== e.id || sim.t - w.t > 0.8 || sim.t - (sim.play.out ?? -9) < 1) return; if (w.said) sim.emit('named', { name: w.said, on: e.id, by: w.by, more: 0.25 }); else call(sim, 'Flipped', sim.players[w.by], e, w, 0.3 + 0.5 * clamp01((w.J - 150) / 400)); }
/** The runner has put him on the grass without a hit: he fell over his own feet, or dived under him (timing.js). */
export function nameDodge(sim, c, d, move) { const name = move === 'hurdle' ? 'Hurdled' : move === 'juke' || move === 'spin' ? 'Ankles' : ''; const mph = toMph(hypot2(c.v.x, c.v.z)); if (name) call(sim, name, c, d, { mph: mph > 11 ? mph : 0 }, 0.3, 'mph'); }
/** by did something to on that has a name. */
export function call(sim, name, by, on, H, big, show = 'lb') {
  sim.emit('impact', { name, force: pounds(H.J || 0), mph: H.mph ?? toMph(H.closing || hypot2(by.v.x, by.v.z)), show, big, by: by.id, on: on.id, x: H.x ?? on.p.x, y: H.h ?? 1.1, z: H.z ?? on.p.z, nx: H.nx || 0, nz: H.nz || 0 });
}
