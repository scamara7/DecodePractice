// How a man waits for the snap. Nobody at the line is a statue: weight goes from foot to foot, heads turn to whoever matters,
// a linebacker points, a receiver pulls at his gloves, the quarterback looks the defense over and stamps a foot. And no two
// men do it at the same time or in the same way. The animator reads the numbers in w and lays them over the stance.
import { clamp01, smoothstep, toward, DEG, PI, TAU } from '../core/math.js';

/**
 * What a stance allows. free: how far he may go over from one version of his stance to the other, feet included (a set offensive
 * lineman may not). every: seconds between two changes of mind. sway: metres his hips wander. bounce: how much of his time he bounces on the balls of his feet.
 * see: where he looks, [degrees toward the ball, degrees down], drawn at random. arms: what his hands may do. How likely each time: stamp one foot, patter
 * on both, step: half a step somewhere (reach: metres from where he belongs). calls: he shouts the count.
 */
const H = (free, every, sway, see, o) => ({ free, every, sway, see, bounce: 0, arms: [], stamp: 0, patter: 0, step: 0, reach: 0, calls: 0, ...o });
const AHEAD = [0, 0], HABITS = {
  two: H(0, 2.4, 0.011, [AHEAD, AHEAD, [-20, 2], [16, 0], [-10, 0]]), three: H(0, 2.6, 0.012, [AHEAD, AHEAD, [18, 3], [-16, 2]]), te: H(0, 2.4, 0.012, [AHEAD, [22, 2], [-22, 0]]),
  center: H(0, 1.7, 0.010, [AHEAD, [30, -2], [-30, -2], [12, 10]]), four: H(0, 3, 0.010, [AHEAD, AHEAD, [14, 0]]),
  end: H(0.45, 2.1, 0.026, [[40, 6], [34, 8], AHEAD, [44, 4], [-12, 0]]),
  qbUnder: H(0, 1.25, 0.012, [AHEAD, [48, 0], [-48, 0], [62, -2], [-62, -2], [20, 0], [-20, 0]], { stamp: 0.18, calls: 1 }),
  qbGun: H(1, 1.35, 0.022, [AHEAD, [46, 0], [-46, 0], [66, -3], [-66, -3], [18, 2], [-18, 2]], { stamp: 0.30, arms: ['clap', 'point', ''], calls: 1 }),
  back: H(0.5, 2.0, 0.020, [AHEAD, [26, 0], [-26, 0], [48, 0], [-10, 4]], { stamp: 0.08, arms: ['gloves', '', '', ''] }),
  wr: H(0.8, 2.2, 0.022, [[66, 2], [62, 2], [68, 4], AHEAD, [12, 0]], { arms: ['gloves', '', ''], stamp: 0.10 }), slot: H(0.8, 2.0, 0.022, [[58, 2], [62, 4], AHEAD, [-24, 0]], { arms: ['gloves', '', ''], stamp: 0.10 }),
  lb: H(1, 1.6, 0.030, [AHEAD, AHEAD, [30, 0], [-30, 0], [56, 0], [-56, 0]], { bounce: 0.7, arms: ['point', 'point', 'gloves', '', ''], stamp: 0.08, patter: 0.30, step: 0.22, reach: 0.15 }),
  db: H(1, 1.9, 0.026, [AHEAD, AHEAD, [28, 0], [58, -2], [8, 4]], { bounce: 0.6, arms: ['gloves', '', 'point', ''], stamp: 0.05, patter: 0.26, step: 0.22, reach: 0.15 }),
  safety: H(1, 1.8, 0.030, [AHEAD, [30, 0], [-30, 0], [54, 0], [-54, 0]], { bounce: 0.35, arms: ['point', 'gloves', 'strap', ''], stamp: 0.05, patter: 0.20, step: 0.25, reach: 0.16 }),
  umpire: H(0, 2.4, 0.018, [AHEAD, AHEAD, [24, 0], [-24, 0], [40, 0], [-40, 0]]), knees: H(0, 2.6, 0.016, [AHEAD, AHEAD, [22, 2], [-22, 2]]), stand: H(0, 3.2, 0.020, [AHEAD, AHEAD, [30, 0], [-30, 0], [10, 14]], { arms: ['gloves', 'strap', 'strap', '', ''] }), handsOnHips: H(0, 3.4, 0.024, [AHEAD, [34, 0], [-34, 0], [0, 12]]), folded: H(0, 3.6, 0.020, [AHEAD, AHEAD, [30, 0], [-30, 0]]), handsOnHead: H(0, 3.2, 0.022, [AHEAD, [26, 0], [-26, 0]]), dejected: H(0, 3.4, 0.024, [AHEAD, [18, 4], [-18, 4]]), listen: H(0, 2, 0.022, [AHEAD, [5, 2], [-4, 5]]), wrist: H(0, 1.2, 0.018, [AHEAD, [4, 3], [-5, 5]]), kneel: H(0, 3.6, 0.010, [AHEAD, [20, 0], [-20, 0]]),
};
/** Seconds an arm business takes. */
const BUSINESS = { clap: 0.75, point: 1.5, gloves: 2.1, strap: 1.7 };
/** These have a right and a left side; the rest a man does the same way wherever he stands. */
const SIDED = new Set(['two', 'three', 'four', 'te', 'end', 'wr', 'slot', 'back', 'lb', 'db', 'safety']);

/** The same man and the same moment always give the same number, 0 to 1. */
function chance(id, n) { let h = Math.imul(id + 17, 374761393) + Math.imul(n + 3, 668265263) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; }

export const makeWait = () => ({ habit: null, k: 0, other: false, near: 1, mix: 0, mixTo: 0, left: 0, n: 0, x: 0, y: 0, z: 0, yaw: 0, yawTo: 0, tilt: 0, tiltTo: 0, nod: 0, arm: '', armT: 0, armK: 0, armSide: 0, clap: 0, hop: 0, hopTo: 0, heel: 0, foot: 0, footT: -1, dur: 0.42, high: 0.11, more: 0, goes: false, tx: 0, tz: 0, fx: 0, fz: 0, at: new Float64Array(4) });

/** He takes a stance (or leaves it): which way round, and how much of its second version he has in him. */
export function takeStance(e, w, still) {
  const was = w.habit; w.habit = HABITS[still] || null;
  if (SIDED.has(still)) w.other = e.flank < 0; else if (still !== 'ready') w.other = false; // out of a stance he stays the way round he was
  w.near = e.flank < 0 ? -1 : 1; const r = chance(e.id, 1), end = e.slot === 'DE1' || e.slot === 'DE2';
  w.mix = w.mixTo = still === 'end' ? (end ? 0.35 * r : 0.6 + 0.4 * r) : r; if (w.habit && w.habit !== was) { w.left = 0.3 + 1.5 * chance(e.id, 2); w.n = Math.floor(chance(e.id, 3) * 9999); const s = w.habit.see[Math.floor(chance(e.id, w.n) * w.habit.see.length)]; w.yawTo = s[0]; w.tiltTo = s[1]; }
}

/** A foot comes off the grass: so high, for so long, and so many times more after it, the other foot next. */
function lift(w, foot, high, dur, more, goes) { w.foot = foot; w.footT = 0; w.high = high; w.dur = dur; w.more = more; w.goes = goes; w.fx = w.at[foot * 2]; w.fz = w.at[foot * 2 + 1]; }
/** One tick. watching: somebody else already tells his head where to look. */
export function stepWait(e, w, time, dt, watching) {
  const h = w.habit; w.k = toward(w.k, h && !e.act && !e.body ? 1 : 0, h ? 4 : 12); if (w.k < 0.002) { w.k = 0; w.arm = ''; w.armK = 0; w.footT = -1; w.yaw = w.tilt = w.hop = w.heel = 0; w.at.fill(0); if (!h) return; }
  if (h) {
    w.left -= dt;
    if (w.left <= 0) { // the next thing comes into his head
      const n = w.n = w.n + 7 & 0xffff, s = h.see[Math.floor(chance(e.id, n) * h.see.length)]; w.left = h.every * (0.45 + 1.3 * chance(e.id, n + 1)); w.yawTo = s[0] * (0.8 + 0.4 * chance(e.id, n + 2)); w.tiltTo = s[1];
      if (h.free > 0 && chance(e.id, n + 3) < 0.45) w.mixTo = clamp01(w.mixTo + (chance(e.id, n + 4) - 0.5) * 2 * h.free);
      if (h.arms.length && !w.arm && chance(e.id, n + 5) < 0.5) { const b = h.arms[Math.floor(chance(e.id, n + 6) * h.arms.length)]; if (b && (e.side || b !== 'strap')) { w.arm = b; w.armT = 0; w.armSide = w.yawTo * w.near > 0 ? 0 : 1; } } // he points with the hand on the side he looks to
      w.hopTo = chance(e.id, n + 10) < h.bounce ? 0.75 + 0.5 * chance(e.id, n + 11) : 0;
      if (w.footT < 0) {
        let c = chance(e.id, n + 8); const foot = chance(e.id, n + 9) < 0.5 ? 0 : 1;
        if (c < h.stamp) lift(w, foot, 0.11, 0.42, 0, false); else if ((c -= h.stamp) < h.patter) lift(w, foot, 0.045, 0.16, 3 + Math.floor(5 * chance(e.id, n + 12)), false);
        else if ((c -= h.patter) < h.step) { // half a step up, back or to one side, and after a while back to where he belongs
          const x = w.at[0], z = w.at[1], a = TAU * chance(e.id, n + 13), r = Math.abs(x) + Math.abs(z) > 0.08 && chance(e.id, n + 14) < 0.55 ? 0 : h.reach * (0.7 + 0.3 * chance(e.id, n + 15)); w.tx = Math.sin(a) * r; w.tz = Math.cos(a) * r;
          const dx = w.tx - x, dz = w.tz - z; lift(w, Math.abs(dx) > 0.05 ? dx > 0 ? 0 : 1 : foot, 0.05, 0.20 + 0.35 * Math.sqrt(dx * dx + dz * dz), 1, true);
        }
      }
    }
    w.mix = toward(w.mix, w.mixTo, 2); const p = e.id * 1.7, on = h.sway * (e.engaged ? 0 : 1);
    w.x = on * (0.62 * Math.sin(time * 0.83 + p) + 0.38 * Math.sin(time * 1.91 + p * 2.3)); w.z = on * (0.60 * Math.sin(time * 0.67 + p * 1.9) + 0.40 * Math.sin(time * 1.53 + p * 0.7));
    w.hop = toward(w.hop, w.hopTo, 3); const beat = Math.sin(time * (9.4 + 3.4 * chance(e.id, 4)) + p); w.heel = w.hop * (0.10 + 0.12 * beat); w.y = -0.35 * Math.abs(w.x) + w.hop * (0.020 * beat - 0.004); // each in his own rhythm; the heels come up with him
  }
  const look = watching ? 0 : 1; w.yaw = toward(w.yaw, w.yawTo * w.near * DEG * look, 7); w.tilt = toward(w.tilt, w.tiltTo * DEG * look, 7); w.nod = h && h.calls ? 0.07 * smoothstep(0.1, 0.5, Math.sin(time * 1.3 + e.id)) * Math.sin(time * 13) : 0; // his head goes with every word
  if (w.arm) { const T = BUSINESS[w.arm]; w.armT += dt; w.armK = smoothstep(0, 0.28, w.armT) * (1 - smoothstep(T - 0.32, T, w.armT)); w.clap = w.arm === 'clap' ? Math.abs(Math.sin(clamp01((w.armT - 0.2) / 0.36) * TAU)) : Math.max(0, Math.sin(w.armT * 7)) * 0.35; if (w.armT > T) { w.arm = ''; w.armK = 0; } }
  if (w.footT >= 0) {
    w.footT += dt; const u = clamp01(w.footT / w.dur), i = w.foot * 2; if (w.goes) { const k = smoothstep(0.1, 0.9, u); w.at[i] = w.fx + (w.tx - w.fx) * k; w.at[i + 1] = w.fz + (w.tz - w.fz) * k; }
    if (u >= 1) { if (w.more > 0) lift(w, 1 - w.foot, w.high, w.dur, w.more - 1, w.goes); else w.footT = -1; }
  }
}
/** How high the foot is that is off the grass, metres. */
export const lifted = (w) => (w.footT < 0 ? 0 : w.high * Math.sin(PI * clamp01(w.footT / w.dur)) ** 2 * w.k);
