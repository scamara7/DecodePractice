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

/** Cost of a lens at (cx, cy, cz) for a man at h among men. 0 is a clean look. skip: ids that may be in the picture; of two the second (who hit him) may be
 *  beside the first, but not in front of him, and not lie at the feet of the camera. gone: whoever stands nearer to the lens than this share of the way is not shown (Sight). */
export function lensCost(cx, cy, cz, h, men, skip, tanHalf = 0.35, gone = 0) {
  const up = (h.y ?? 1) > 0.62, head = up ? 1.72 : 0.45; let cost = 0; const vx = h.x - cx, vz = h.z - cz, L = Math.hypot(vx, vz) || 1;
  for (let i = 0; i < men.length; i++) {
    const m = men[i]; if (!m || skip === i || skip?.[0] === i || skip?.[1] === i || m.off) continue;
    const mx = m.x - cx, mz = m.z - cz, d = Math.hypot(mx, mz), low = (m.y ?? 1) < 0.62; if (d > L + 1 || d < L * gone) continue;
    if (d < 1.5 && cy < 2.4 && !(low && cy > 1.4)) cost += 6;                                                        // inside or against a body
    else { const along = (mx * vx + mz * vz) / L, side = Math.abs(mx * vz - mz * vx) / L; if (!low && cy < 2.3 && along > 0 && along < Math.min(3.4, L - 0.8) && side - 0.45 < along * tanHalf) cost += 1.6 * (1 - along / 4); } // a back that fills the edge of the picture
    cost += inTheWay(cx, cy, cz, h.x, head, h.z, m) * 3 + inTheWay(cx, cy, cz, h.x, head * 0.68, h.z, m) * 2 + inTheWay(cx, cy, cz, h.x, 0.25, h.z, m) * 0.6;
  }
  const own = skip?.length > 1 ? men[skip[0]] : null, two = own && men[skip[1]]; if (two) cost += inTheWay(cx, cy, cz, own.x, head * 0.68, own.z, two) * 1.5 + 3 * clamp(1.4 - Math.hypot(two.x - cx, two.z - cz) / 2.2, 0, 1);
  return cost;
}

/** Who is left out of the picture so that a lens at az sees the man in a crowd: the backs in between, and whoever wrestles with them, as long as they do not touch him. */
function inFront(moments, az, r, skip) {
  const out = new Set(), far = (m, q) => Math.hypot(q.x - m.h.x, q.z - m.h.z), may = (m, q, i) => q && !q.off && !skip?.includes?.(i) && i !== skip && far(m, q) > 1.5;
  for (const m of moments) if ((m.w ?? 1) > 0.2) m.men.forEach((q, i) => { if (may(m, q, i) && far(m, q) < r + 1 && Math.abs(wrapPi(Math.atan2(q.x - m.h.x, q.z - m.h.z) - az)) < 0.5) out.add(i); });
  for (const m of moments) if ((m.w ?? 1) > 0.2) for (const j of [...out]) m.men.forEach((q, i) => { if (may(m, q, i) && Math.hypot(q.x - m.men[j].x, q.z - m.men[j].z) < 1) out.add(i); });
  return [...out];
}

/**
 * The best angle on a man. moments: [{ h: {x,y,z}, yaw or null, men: [{x,y,z}] , w }], one for each time that matters.
 * prefer: the side to stand on relative to the way he faces (0 in front, PI behind); fan: how much that counts. stand: the lens stays
 * round this point while the man moves; bias(az): what else counts for or against a side; climb: what each step up costs;
 * cut: what it costs to leave a man out of the picture (0 = nobody is left out); gone: see lensCost.
 * Returns { az, r, h, fov, cost, hide }: a place on a circle around him, or null when every angle is bad.
 */
export function findAngle(moments, { skip = null, radii = [5.2, 6.6], heights = [1.15, 1.7, 2.7], prefer = 0.5, fan = 0.5, fov = 34, avoid = null, limit = 2.2, tanHalf = 0.3, stand = null, bias = null, climb = 0.1, cut = 0, gone = 0 } = {}) {
  let best = null, bc = 1e9;
  for (let i = 0; i < 20; i++) for (let a = 0; a < radii.length; a++) for (let c = 0; c < (cut ? 2 : 1); c++) {
    const az = i / 20 * Math.PI * 2, r = radii[a], hide = c ? inFront(moments, az, r, skip) : null; if (c && !hide.length) continue; const M = c ? moments.map((m) => ({ ...m, men: m.men.map((q, j) => (hide.includes(j) ? null : q)) })) : moments;
    for (let b = 0; b < heights.length; b++) {
      const y = heights[b]; let cost = b * climb + a * 0.05 + (c ? hide.length * cut : 0);
      if (bias) cost += bias(az); if (avoid !== null) cost += 0.9 * Math.max(0, Math.cos(az - avoid)) ** 4;
      for (let k = 0; k < M.length && cost < bc; k++) {
        const m = M[k], x = (stand || m.h).x + Math.sin(az) * r, z = (stand || m.h).z + Math.cos(az) * r, w = m.w ?? 1 / M.length;
        if (Math.abs(x) > SAFE_X) cost += (Math.abs(x) - SAFE_X) * 1.5 * w + 0.6 * w; if (Math.abs(z) > SAFE_Z) cost += (Math.abs(z) - SAFE_Z) * w + 0.6 * w;
        cost += lensCost(x, y, z, m.h, m.men, skip, tanHalf, gone) * w; if (m.yaw !== null && m.yaw !== undefined) cost += fan * w * (1 - Math.cos(Math.abs(wrapPi(az - m.yaw)) - prefer));
      }
      if (cost < bc) { bc = cost; best = { az, r, h: y, fov, cost, hide, drift: i % 2 ? 1 : -1 }; }
    }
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
