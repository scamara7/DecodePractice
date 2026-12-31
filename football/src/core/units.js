// Units and field geometry. Everything in the simulation is SI: metres, seconds, kilograms, radians.
// Football words (yards, mph, pounds) only exist at the edges: data entry and the UI.

export const YD = 0.9144;
export const FT = 0.3048;
export const IN = 0.0254;
export const MPH = 0.44704;
export const LB = 0.45359237;
export const G = 9.81;

export const TICK = 1 / 60;

export const toYd = (m) => m / YD;
export const toMph = (ms) => ms / MPH;
export const toLb = (kg) => kg / LB;
/** 1234 as 1,234. The browser's own way of writing numbers takes ten milliseconds the first time, and that was the whistle after the first big hit. */
export const thousands = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g, ',');

// World axes: x = across the field, y = up, z = along the field. Right handed, same as three.js.
// Midfield is the origin. Goal lines sit at z = +-GOAL_Z, end lines at z = +-END_Z.
export const FIELD = {
  HALF_W: (53 + 1 / 3) * YD / 2,      // 24.384 sideline
  GOAL_Z: 50 * YD,                    // 45.72
  END_Z: 60 * YD,                     // 54.864
  HASH_X: 9.25 * FT,                  // 2.8194 NFL hashes are 18 ft 6 in apart
  NUM_BOTTOM: (53 + 1 / 3) * YD / 2 - 12 * YD, // |x| of the bottom of the yard numbers
  NUM_H: 2 * YD,
  NUM_W: 4 * FT,
  BORDER: 6 * FT,                     // white border around the field
  LINE_W: 4 * IN,
  GOAL_LINE_W: 8 * IN,
  POST_HALF_W: 9.25 * FT,             // uprights are 18 ft 6 in apart
  CROSSBAR_Y: 10 * FT,
  UPRIGHT_TOP: 45 * FT,               // 35 ft above the crossbar
};

// The ball: a prolate spheroid, 11 in long, 6.7 in across, 14.5 oz.
export const BALL = { A: 0.1405, B: 0.0855, MASS: 0.411 };

/** yard line label 0..50 and which half, from a world z. */
export function yardLabel(z) {
  const yd = z / YD;
  const from = 50 - Math.abs(yd);
  return { yard: Math.max(0, Math.min(50, Math.round(from))), half: yd >= 0 ? 1 : -1 };
}

/**
 * Play space to world. u = metres to the offense's right of the ball, d = metres downfield of the
 * line of scrimmage, dir = +1 when the offense attacks +z, -1 when it attacks -z.
 */
export function playToWorld(u, d, ballX, losZ, dir, out = {}) {
  out.x = ballX - dir * u;
  out.z = losZ + dir * d;
  return out;
}
export function worldToPlay(x, z, ballX, losZ, dir, out = {}) {
  out.u = (ballX - x) * dir;
  out.d = (z - losZ) * dir;
  return out;
}

/** Somebody comes flying over the sideline: the men who stand there jump apart and leave him a lane, and a lens on the field sees him in it. How far to step along the line, metres: x, z where he is, home where a man stands. */
export const LANE = { near: 2.7, far: 4.8, from: -0.6, to: 2.2 };
export function lane(x, z, homeX, homeZ) {
  const s = homeX < 0 ? -1 : 1, d = homeZ - z, a = Math.abs(d), k = Math.min(1, Math.max(0, (x * s - FIELD.HALF_W - LANE.from) / (LANE.to - LANE.from)));
  return k === 0 || a >= LANE.far ? 0 : (d < 0 ? -1 : 1) * LANE.near * (1 - a / LANE.far) * k * k * (3 - 2 * k);
}
