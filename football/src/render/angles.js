// Finding a place for a camera. A shot of one man is only worth showing when nobody stands in front of him and nobody's
// back fills the lens, so every candidate is measured: straight lines from the lens to his head, chest and feet against
// every other man on the field, at every moment the clip will show.
import { clamp, DEG } from '../core/math.js';
import { FIELD } from '../core/units.js';

const SAFE_X = FIELD.HALF_W + 2.6, SAFE_Z = FIELD.END_Z + 5; // past this stand the benches, the photographers and the wall

/** How badly a man at m (hips) is in the way between the lens and a point: 0 clear, 1 covered. */
function inTheWay(cx, cy, cz, tx, ty, tz, m) {
  const up = (m.y ?? 1) > 0.62, top = up ? 1.95 + Math.max(0, m.y - 1.02) : 0.62, rad = up ? 0.46 : 0.85, dx = tx - cx, dz = tz - cz, L2 = dx * dx + dz * dz || 1, u = clamp(((m.x - cx) * dx + (m.z - cz) * dz) / L2, 0, 1);
  if (u > 0.985) return 0; const ex = cx + dx * u - m.x, ez = cz + dz * u - m.z, d = Math.hypot(ex, ez), y = cy + (ty - cy) * u; if (y > top + 0.12) return 0;
  return clamp((rad + 0.22 - d) / 0.4, 0, 1);
}

/** Cost of a lens at (cx, cy, cz) for a man at h among men. 0 is a clean look. skip: ids that may be in the picture. */
export function lensCost(cx, cy, cz, h, men, skip, tanHalf = 0.35) {
  const up = (h.y ?? 1) > 0.62, head = up ? 1.72 : 0.45; let cost = 0; const vx = h.x - cx, vz = h.z - cz, L = Math.hypot(vx, vz) || 1;
  for (let i = 0; i < men.length; i++) {
    const m = men[i]; if (!m || skip === i || skip?.[0] === i || skip?.[1] === i || m.off) continue;
    const mx = m.x - cx, mz = m.z - cz, d = Math.hypot(mx, mz), low = (m.y ?? 1) < 0.62; if (d > L + 1) continue;
    if (d < 1.5 && cy < 2.4 && !(low && cy > 1.4)) cost += 6;                                                        // inside or against a body
    else { const along = (mx * vx + mz * vz) / L, side = Math.abs(mx * vz - mz * vx) / L; if (!low && cy < 2.3 && along > 0 && along < Math.min(3.4, L - 0.8) && side - 0.45 < along * tanHalf) cost += 1.6 * (1 - along / 4); } // a back that fills the edge of the picture
    cost += inTheWay(cx, cy, cz, h.x, head, h.z, m) * 3 + inTheWay(cx, cy, cz, h.x, head * 0.68, h.z, m) * 2 + inTheWay(cx, cy, cz, h.x, 0.25, h.z, m) * 0.6;
  }
  return cost;
}

/**
 * The best angle on a man. moments: [{ h: {x,y,z}, yaw or null, men: [{x,y,z}] , w }], one for each time that matters.
 * prefer: the side to stand on relative to the way he faces (0 in front, PI behind); fan: how much that counts.
 * Returns { az, r, h, fov, cost }: a place on a circle around him, or null when every angle is bad.
 */
export function findAngle(moments, { skip = null, radii = [5.2, 6.6], heights = [1.15, 1.7, 2.7], prefer = 0.5, fan = 0.5, fov = 34, avoid = null, limit = 2.2, tanHalf = 0.3, stand = null, bias = null } = {}) { // stand: the lens stays round this point while the man moves; bias(az): what else counts for or against a side
  let best = null, bc = 1e9;
  for (let i = 0; i < 20; i++) for (let a = 0; a < radii.length; a++) for (let b = 0; b < heights.length; b++) {
    const az = i / 20 * Math.PI * 2, r = radii[a], y = heights[b]; let cost = b * 0.10 + a * 0.05;
    if (bias) cost += bias(az); if (avoid !== null) cost += 0.9 * Math.max(0, Math.cos(az - avoid)) ** 4;
    for (let k = 0; k < moments.length && cost < bc; k++) {
      const m = moments[k], x = (stand || m.h).x + Math.sin(az) * r, z = (stand || m.h).z + Math.cos(az) * r, w = m.w ?? 1 / moments.length;
      if (Math.abs(x) > SAFE_X) cost += (Math.abs(x) - SAFE_X) * 1.5 * w + 0.6 * w; if (Math.abs(z) > SAFE_Z) cost += (Math.abs(z) - SAFE_Z) * w + 0.6 * w;
      cost += lensCost(x, y, z, m.h, m.men, skip, tanHalf) * w; if (m.yaw !== null && m.yaw !== undefined) cost += fan * w * (1 - Math.cos(Math.abs(wrapPi(az - m.yaw)) - prefer));
    }
    if (cost < bc) { bc = cost; best = { az, r, h: y, fov, cost, drift: i % 2 ? 1 : -1 }; }
  }
  return best && best.cost <= limit ? best : null;
}
const wrapPi = (a) => { a = (a + Math.PI) % (2 * Math.PI); return a < 0 ? a + Math.PI : a - Math.PI; };

/** The way a body faces, from the world rotation of its hips. */
export function facing(W) { const q = W.q, x = q[0], y = q[1], z = q[2], w = q[3]; return Math.atan2(2 * (x * z + w * y), 1 - 2 * (x * x + y * y)); }

/** Lens for a man who should fill this share of the picture's height from r metres. */
export const lensFor = (share, r) => clamp(2 * Math.atan(1.95 / (2 * r * share)) / DEG, 8, 70);

/** Is an angle that was good still good? L: the angle, az: where on the circle the lens is now. */
export const stillClear = (L, az, h, men, skip) => lensCost(h.x + Math.sin(az) * L.r, L.h, h.z + Math.cos(az) * L.r, h, men, skip);
