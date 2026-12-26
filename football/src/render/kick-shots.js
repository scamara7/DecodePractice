// Cameras for the kicking game. The kicker's camera stands still and lets the ball leave; the returner's camera stands
// behind him from the start, so that the field does not turn round at the moment he makes the catch.
import { clamp, clamp01, lerp, DEG } from '../core/math.js';
import { FIELD } from '../core/units.js';

// One answer, filled again every frame (see out() in director.js): place, look-at point, lens, firmness of the rig.
const P = { x: 0, y: 0, z: 0 }, T = { x: 0, y: 0, z: 0 }, O = { p: P, t: T, fov: 45, w: 6, vx: 0, vz: 0, dof: 0, sx: 0, sy: 0 };
const shot = (px, py, pz, tx, ty, tz, fov, w, vx = 0, vz = 0) => { P.x = px; P.y = py; P.z = pz; T.x = tx; T.y = ty; T.z = tz; O.fov = fov; O.w = w; O.vx = vx; O.vz = vz; O.dof = O.sx = O.sy = 0; return O; };

export const KICK_SHOTS = {
  // c.kick = { x, z: where the ball is kicked from, yaw: where it is aimed, place, away }
  kick(c, s) {
    const tall = c.aspect < 0.85, k = c.kick, sx = Math.sin(k.yaw), sz = Math.cos(k.yaw), b = c.ball, q = c.qb, base = k.place ? (tall ? 12.5 : 9) : tall ? 12 : 9.5;
    // The kicker waits behind the ball and beside its line. The lens goes back and to his side, until he stands free: above the meter upright, beside it sideways.
    if (!c.live || s.fresh || s.back === undefined) {
      const deep = q ? Math.max(0, (k.x - q.x) * sx + (k.z - q.z) * sz) : 0, off = q ? (q.x - k.x) * sz - (q.z - k.z) * sx : 0; s.back = base + (k.place ? 0 : deep * (tall ? 0.7 : 0.6));
      s.aside = tall ? clamp(off * 0.62, -1.5, 1.5) : clamp(off + (c.left ? -0.12 : 0.12) * (s.back - deep) * Math.tan((k.place ? 19 : 21) * DEG) * c.aspect, -4, 4); // (right of the picture is -x: the sign turns)
    }
    const ax = sz * s.aside, az = -sx * s.aside, back = s.back;
    if (k.place) {
      // upright phones: the ball stays above the meter, the bar and the posts in the upper half
      const up = tall ? 4.5 : 2.7, gz = c.dir * FIELD.END_Z, far = Math.abs(gz - k.z), gx = k.x + sx / Math.abs(sz) * far, reach = far + back, f = k.away ? clamp01(Math.abs(b.z - k.z) / far) : 0;
      const low = up - (tall ? 0.15 : 0.125) * reach, see = k.away ? lerp(low, up + 0.035 * reach, clamp01(f * 2.2)) : low;
      return shot(k.x - sx * back + ax, up, k.z - sz * back + az, lerp(gx, k.away ? b.x : gx, 0.4), see, gz, lerp(tall ? 52 : 38, tall ? 40 : 28, f), k.away ? 3 : 6);
    }
    return shot(k.x - sx * back + ax, tall ? 5.6 : 3, k.z - sz * back + az, k.x + sx * 34, tall ? -4.8 : -0.4, k.z + sz * 34, tall ? 55 : 42, 4.5);
  },
  kickAir(c, s) { // a punt or a kickoff from behind the coverage, down to the man who has to catch it
    const L = c.landing || c.ball, tall = c.aspect < 0.85, k = clamp01(1 - (c.landing ? c.landing.left / Math.max(0.5, c.landing.flight) : 0));
    return shot(lerp(c.ball.x, L.x, 0.35 + 0.5 * k), lerp(8.5, 5.5, k) + c.ball.y * 0.22 * (1 - k), lerp(c.ball.z, L.z, 0.45 + 0.5 * k) - c.dir * lerp(19, 14, k), lerp(c.ball.x, L.x, 0.7), lerp(c.ball.y * 0.55, 1.2, k), lerp(c.ball.z, L.z, 0.85), tall ? 56 : 42, 4);
  },
  field(c, s) { // over the returner's shoulder, looking up at the ball
    const tall = c.aspect < 0.85, u = c.user || c.landing || c.ball, b = c.ball, left = c.landing ? clamp01(c.landing.left / 3) : 1, look = clamp(Math.abs(b.z - u.z), 6, 42), back = lerp(tall ? 10.5 : 8.8, tall ? 12.5 : 10, left);
    return shot(u.x - (b.x - u.x) * 0.06, (tall ? 5.4 : 3.9) + left * 1.2, u.z + c.dir * back, lerp(u.x, b.x, 0.35), 0.9 + Math.min(b.y, 26) * 0.22 * left, u.z - c.dir * Math.min(look, tall ? 12 : 16), tall ? 60 : 46, 5);
  },
};
