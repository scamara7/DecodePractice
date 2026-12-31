// Nobody stands in the lens. The cameras of the live game stand close behind one man, so somebody else is for ever about to walk
// between: the passer who has just handed the ball over, a blocker, the referee. Two answers, and the first one is a cameraman's:
// go round him (round, used by the shots). The second is for what is left over: he is taken out of the picture (veil). There or gone,
// never half: a glass man beside the runner looks like a broken picture. Only on the way from the one to the other, for five or six
// pictures, does he let the light through (a share of his pixels in a fine pattern, src/render/athlete.js).
import { clamp, clamp01, smooth, DEG } from '../core/math.js';
import { FIELD } from '../core/units.js';

const TURNS = 13, WALL = FIELD.HALF_W + 0.6;      // WALL: past the sideline stand fifty men a side, shoulder to shoulder: no place for a lens

/** How much of the line from the lens to a man's chest somebody at (x, z), h metres tall, blocks: 0..1. arm: whoever is nearer to him than that has his arms around him and is part of the picture. */
function blocks(ex, ey, ez, tx, ty, tz, x, z, h, arm) {
  const dx = tx - ex, dz = tz - ez, D = Math.hypot(dx, dz) || 1, ax = x - ex, az = z - ez, u = (ax * dx + az * dz) / (D * D); if (u <= 0.02 || u >= 1) return 0;
  return smooth(clamp01((0.68 - Math.abs(ax * dz - az * dx) / D) / 0.34)) * smooth(clamp01((h - (ey + (ty - ey) * u)) / 0.3)) * smooth(clamp01(((1 - u) * D - arm) / 0.45));
}

export class Sight {
  constructor(n) { this.veil = new Float32Array(n); this.way = new Uint8Array(n); this.long = new Float32Array(n); this.rest = new Float32Array(n); this.turn = 0; this.side = 0.5; }

  /**
   * How far to turn round `r`, and where in its room the lens stands (0..1, the shots call it hx), so that nobody is in the way: the
   * least of both that does it, and what it was before if that still does. room: metres the lens can slide; want: where it would like to be;
   * most: how far it may turn; chest: how high what has to be seen is; arm: see blocks (a blocker, or one who is held by one, will not touch that man in the next moment: half a metre).
   * wall: how far from the middle of the field the lens may stand.
   */
  round(men, r, yaw, D, up, room, want, fresh, most = 24 * DEG, chest = 1.2, arm = 0.95, wall = WALL) {
    const bx = -Math.sin(yaw), bz = -Math.cos(yaw), step = most / ((TURNS - 1) / 2), dear = Math.min(1, (0.42 / most) ** 2), was = fresh ? 0 : this.turn, stood = fresh ? want : this.side; let best = 1e9, turn = 0, side = want;
    for (let i = 0; i < TURNS; i++) {
      const a = (i - (TURNS - 1) / 2) * step, s = Math.sin(a), c = Math.cos(a), x = bx * c + bz * s, z = bz * c - bx * s; // from him back to the lens
      for (let k = 0; k <= 4; k++) {
        const h = k / 4, off = (h - 0.5) * room, ex = r.x + x * D + z * off, ez = r.z + z * D - x * off; let cost = (a * a * 2.4 + (a - was) * (a - was) * 1.2) * dear + (h - want) * (h - want) * 0.5 + (h - stood) * (h - stood) * 0.35 + Math.max(0, Math.abs(ex) - wall) * 0.8;
        for (let j = 0; j < men.length && cost < best; j++) { const m = men[j]; if (m === r || (m.x - r.x) * (m.x - r.x) + (m.z - r.z) * (m.z - r.z) < 0.04) continue; const b = m.off ? 0 : blocks(ex, up, ez, r.x, chest, r.z, m.x, m.z, m.y * 2 + 0.05, m.busy ? Math.min(arm, 0.5) : arm); if (b) cost += b * 0.9; }
        if (cost < best) { best = cost; turn = a; side = h; }
      }
    }
    this.turn = turn; this.side = side; return this;
  }

  /**
   * Once per picture, when the camera stands where it stands. see: the men who have to be seen, the first is the one the shot is about. all: everybody,
   * off: not there, busy: a blocker or held by one, foe: he wants to bring him down, crew: an official or somebody from the sideline, whom nobody misses,
   * idle: the passer whose work is done, the same. over: the whistle has gone, and a crowd around a man on the ground is what the picture shows (down:
   * the man lies, whoever stands before him goes at once). alone: nobody at all may stand in front.
   */
  update(dt, on, over, eye, yaw, see, all, fresh, alone = false, down = false) {
    const { veil, long, rest } = this, sx = Math.sin(yaw), sz = Math.cos(yaw), a = see[0], far = on && a ? clamp(Math.hypot(a.x - eye.x, a.z - eye.z), 3, 9) : 1, deepA = a ? (a.x - eye.x) * sx + (a.z - eye.z) * sz : 0;
    for (let i = 0; i < veil.length; i++) {
      const m = all[i], gone = veil[i] > 0.5; let want = 0, hides = 0; const by = down && m && m.y > 0.7;
      if (on && a && m && !m.off) {
        const x = m.x - eye.x, z = m.z - eye.z, deep = x * sx + z * sz, d = Math.hypot(x, z); let mine = false;
        for (const t of see) { if (t && (t.x - m.x) * (t.x - m.x) + (t.z - m.z) * (t.z - m.z) < 0.01) mine = true; }
        if (!mine && deep > -0.6) {
          if (!over || alone || by) for (const t of see) if (t) hides = Math.max(hides, blocks(eye.x, eye.y, eye.z, t.x, Math.max(0.35, t.y * 0.9), t.z, m.x, m.z, m.y * 2 + 0.22, alone || m.busy ? 0.25 : 0.95)); // (to his hips: a crouching blocker right before him hides him too)
          const lens = d < far * ((over ? 0.5 : 0.4) + (gone ? 0.08 : 0)); // so close to the glass that he would fill it
          if (alone || by || m.crew) want = lens || hides > (gone ? 0.03 : 0.1) ? 1 : 0;
          // Gone: until he has been out of the way for a moment, so that nobody flickers; the passer who has handed the ball over until the runner has left him behind.
          else if (gone) want = lens || hides > 0.03 || rest[i] < 0.2 || m.idle && deep < deepA + 0.3 ? 1 : 0;
          // There: until he has hidden him for a sixth of a second (most only pass by). Whoever is about to hit him stays, or the blow would come from nowhere.
          else want = lens || !(m.foe && Math.hypot(m.x - a.x, m.z - a.z) < 2.2) && (m.idle ? hides > 0.15 : hides > 0.35 && long[i] > 0.15) ? 1 : 0;
        }
      }
      long[i] = fresh ? 0 : hides > 0.1 ? long[i] + dt : Math.max(0, long[i] - 2 * dt); rest[i] = fresh || hides > 0.03 ? 0 : rest[i] + dt; const v = veil[i]; if (!fresh && v > 0 && v < 1) want = this.way[i]; this.way[i] = want; /* on his way out or in he goes all the way: turned round half-way he would be half there for twice as long */ veil[i] = fresh ? want : v + clamp(want - v, -12 * dt, dt * (over ? 18 : 12)); // within a twelfth of a second
    }
  }
}
