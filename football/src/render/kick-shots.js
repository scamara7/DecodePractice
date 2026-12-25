// Cameras for the kicking game. The kicker's camera stands still and lets the ball leave; the returner's camera stands
// behind him from the start, so that the field does not turn round at the moment he makes the catch.
import { clamp, clamp01, lerp } from '../core/math.js';
import { FIELD } from '../core/units.js';
const v3 = (x, y, z) => ({ x, y, z });

export const KICK_SHOTS = {
  // c.kick = { x, z: where the ball is kicked from, yaw: where it is aimed, place, away }
  kick(c, s) {
    const tall = c.aspect < 0.85, k = c.kick || { x: c.ball.x, z: c.ball.z, yaw: c.dir > 0 ? 0 : Math.PI, place: true }, sx = Math.sin(k.yaw), sz = Math.cos(k.yaw), b = c.ball;
    if (k.place) {
      // upright phones: the ball stays above the meter, the bar and the posts in the upper half
      const back = tall ? 12.5 : 9, up = tall ? 4.5 : 2.7, gz = c.dir * FIELD.END_Z, far = Math.abs(gz - k.z), gx = k.x + sx / Math.abs(sz) * far, reach = far + back, low = up - Math.tan(tall ? 0.215 : 0.06) * reach, f = k.away ? clamp01(Math.abs(b.z - k.z) / far) : 0;
      const see = k.away ? Math.max(low, lerp(low, up + (b.y - up) / (Math.abs(b.z - k.z) + back) * reach * 0.8, 0.6)) : low;
      return { p: v3(k.x - sx * back - sz * 0.9, up, k.z - sz * back + sx * 0.9), t: v3(lerp(gx, k.away ? b.x : gx, 0.4), see, gz), fov: lerp(tall ? 50 : 38, tall ? 38 : 29, f), tau: s.fresh ? 0 : k.away ? 0.4 : 0.2 };
    }
    const back = tall ? 11 : 9.5; return { p: v3(k.x - sx * back, tall ? 5.6 : 4.3, k.z - sz * back), t: v3(k.x + sx * 34, tall ? -0.5 : 0.2, k.z + sz * 34), fov: tall ? 55 : 42, tau: s.fresh ? 0 : 0.3 };
  },
  kickAir(c, s) { // a punt or a kickoff from behind the coverage, down to the man who has to catch it
    const L = c.landing || c.ball, tall = c.aspect < 0.85, k = clamp01(1 - (c.landing ? c.landing.left / Math.max(0.5, c.landing.flight) : 0));
    return { p: v3(lerp(c.ball.x, L.x, 0.35 + 0.5 * k), lerp(8.5, 5.5, k) + c.ball.y * 0.22 * (1 - k), lerp(c.ball.z, L.z, 0.45 + 0.5 * k) - c.dir * lerp(19, 14, k)), t: v3(lerp(c.ball.x, L.x, 0.7), lerp(c.ball.y * 0.55, 1.2, k), lerp(c.ball.z, L.z, 0.85)), fov: tall ? 56 : 42, tau: 0.28 };
  },
  cover(c, s) { // the kicking team runs down on him: the field stays the way round it was
    const tall = c.aspect < 0.85, r = c.carrier || c.ball, u = c.user || r, gap = clamp((r.z - u.z) * c.dir, 0, 26);
    return { p: v3(lerp(u.x, r.x, 0.35), (tall ? 7.4 : 5.4) * s.zoom, u.z - c.dir * (tall ? 12 : 10)), t: v3(lerp(u.x, r.x, 0.6), 0.6, u.z + c.dir * Math.max(5, gap * 0.8)), fov: tall ? 58 : 46, tau: s.fresh ? 0 : 0.3 };
  },
  field(c, s) { // over the returner's shoulder, looking up at the ball
    const tall = c.aspect < 0.85, u = c.user || c.landing || c.ball, b = c.ball, left = c.landing ? clamp01(c.landing.left / 3) : 1, look = clamp(Math.abs(b.z - u.z), 6, 42), back = lerp(tall ? 10.5 : 8.8, tall ? 12.5 : 10, left);
    return { p: v3(u.x - (b.x - u.x) * 0.06, (tall ? 5.4 : 3.9) + left * 1.2, u.z + c.dir * back), t: v3(lerp(u.x, b.x, 0.35), 0.9 + Math.min(b.y, 26) * 0.22 * left, u.z - c.dir * Math.min(look, tall ? 12 : 16)), fov: tall ? 60 : 46, tau: s.fresh ? 0 : 0.24 };
  },
};
