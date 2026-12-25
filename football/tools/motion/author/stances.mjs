// Pre-snap stances. The pelvis sits over the player's ground point, he faces +z.
import { extend, mirror } from '../rig.mjs';

const DOWN = [0, -1, 0], AHEAD = [0, 0, 1];
const S = {};

// Offensive lineman ready to pass set: base wider than the shoulders, hips sunk, chest up, hands loaded on the thighs.
S.two = extend(null, {
  hips: [0, 0.775, 0], turn: [30, 0, 0], spine: [16, 0, 0], look: [0, 1.25, 8], curl: [0.3, 0.3],
  L: { hand: [0.285, 0.70, 0.31], in: 'body', elbow: [1, 0.1, -0.5], fingers: [-0.1, -0.6, 1], palm: [-0.25, -1, -0.4] },
  R: { hand: [-0.285, 0.70, 0.31], in: 'body', elbow: [-1, 0.1, -0.5], fingers: [0.1, -0.6, 1], palm: [0.25, -1, -0.4] },
  FL: { at: [0.27, 0.30], yaw: 12, heel: 0, knee: [0.32, 0, 1] },
  FR: { at: [-0.28, 0.14], yaw: -14, heel: 6, knee: [-0.35, 0, 1] },
});

// Three-point: flat back, eyes up, weight on the bridge of the fingers, the free forearm across the thigh.
S.three = extend(null, {
  hips: [0, 0.755, 0], turn: [68, 0, 0], spine: [20, 6, 0], look: [0, 0.95, 8], curl: [0.55, 0.12],
  L: { hand: [0.235, 0.60, 0.36], in: 'body', elbow: [1, 0.25, -0.2], fingers: [-0.55, -0.35, 1], palm: [-0.7, -0.6, -0.4], shrug: [0, 6] },
  R: { hand: [-0.115, 0.135, 0.585], in: 'body', elbow: [-1, 0.1, -0.35], fingers: [0.1, -1, 0.30], palm: [0.35, -0.1, -1], shrug: [0, 14] },
  FL: { at: [0.23, 0.275], yaw: 8, heel: 6, knee: [0.30, 0, 1] },
  FR: { at: [-0.25, -0.075], yaw: -8, heel: 27, knee: [-0.24, 0, 1] },
});

// Four-point goal-line charge: both hands down, hips above the shoulders.
S.four = extend(null, {
  hips: [0, 0.74, 0], turn: [76, 0, 0], spine: [18, 0, 0], look: [0, 0.75, 8], curl: [0.15, 0.15],
  L: { hand: [0.20, 0.135, 0.60], in: 'body', elbow: [1, 0.1, -0.35], fingers: [-0.1, -1, 0.3], palm: [-0.3, -0.1, -1], shrug: [0, 14] },
  R: { hand: [-0.20, 0.135, 0.60], in: 'body', elbow: [-1, 0.1, -0.35], fingers: [0.1, -1, 0.3], palm: [0.3, -0.1, -1], shrug: [0, 14] },
  FL: { at: [0.23, 0.17], yaw: 6, heel: 24, knee: [0.32, 0, 1] },
  FR: { at: [-0.23, -0.06], yaw: -6, heel: 32, knee: [-0.32, 0, 1] },
});

// Center over the ball: wide square base, snapping hand on the laces, other forearm on the thigh.
S.center = extend(null, {
  hips: [0, 0.755, 0], turn: [64, 0, 0], spine: [22, 5, 0], look: [0, 1.0, 8], curl: [0.5, 0.42],
  L: { hand: [0.265, 0.60, 0.33], in: 'body', elbow: [1, 0.3, -0.2], fingers: [-0.45, -0.35, 1], palm: [-0.7, -0.6, -0.4], shrug: [0, 6] },
  R: { hand: [-0.055, 0.215, 0.555], in: 'body', elbow: [-1, 0.15, -0.2], fingers: [0.18, -0.55, 0.85], palm: [0.75, -0.75, 0], shrug: [0, 14] },
  FL: { at: [0.31, 0.16], yaw: 12, heel: 8, knee: [0.38, 0, 1] },
  FR: { at: [-0.31, 0.13], yaw: -12, heel: 10, knee: [-0.38, 0, 1] },
});

// Quarterback under center: hands married, right on top, knees soft, chest over the hands.
S.qbUnder = extend(null, {
  hips: [0, 0.865, 0], turn: [27, 0, 0], spine: [15, 0, 0], look: [0, 1.45, 9], curl: [0.12, 0.12],
  L: { hand: [0.055, 0.735, 0.43], in: 'body', elbow: [1, -0.55, -0.3], fingers: [-0.25, -0.35, 1], palm: [-0.25, 0.9, 0.3] },
  R: { hand: [-0.045, 0.80, 0.44], in: 'body', elbow: [-1, -0.5, -0.3], fingers: [0.2, 0.15, 1], palm: [0.15, -1, 0.15] },
  FL: { at: [0.19, 0.20], yaw: 6, heel: 0, knee: [0.16, 0, 1] },
  FR: { at: [-0.20, 0.13], yaw: -8, heel: 4, knee: [-0.18, 0, 1] },
});

// Shotgun: hands out as a target at the numbers, thumbs together, bouncing on soft knees.
S.qbGun = extend(null, {
  hips: [0, 0.925, 0], turn: [10, 0, 0], spine: [8, 0, 0], look: [0, 1.45, 9], curl: [0.18, 0.18],
  L: { hand: [0.115, 1.09, 0.36], in: 'body', elbow: [0.8, -1, -0.25], fingers: [-0.12, 0.45, 1], palm: [-0.45, -0.25, 1] },
  R: { hand: [-0.115, 1.09, 0.36], in: 'body', elbow: [-0.8, -1, -0.25], fingers: [0.12, 0.45, 1], palm: [0.45, -0.25, 1] },
  FL: { at: [0.19, 0.17], yaw: 8, heel: 0, knee: [0.14, 0, 1] },
  FR: { at: [-0.19, 0.06], yaw: -10, heel: 5, knee: [-0.16, 0, 1] },
});

// Running back in the offset: hands on the thigh pads, flat back, weight on the balls of the feet.
S.back = extend(null, {
  hips: [0, 0.835, 0], turn: [36, 0, 0], spine: [17, 0, 0], look: [0, 1.3, 9], curl: [0.25, 0.25],
  L: { hand: [0.215, 0.70, 0.27], in: 'body', elbow: [1, 0, -0.7], fingers: [-0.25, -1, 0.55], palm: [-0.3, -0.5, -1] },
  R: { hand: [-0.215, 0.70, 0.27], in: 'body', elbow: [-1, 0, -0.7], fingers: [0.25, -1, 0.55], palm: [0.3, -0.5, -1] },
  FL: { at: [0.185, 0.19], yaw: 5, heel: 3, knee: [0.14, 0, 1] },
  FR: { at: [-0.185, 0.13], yaw: -5, heel: 6, knee: [-0.14, 0, 1] },
});

// Receiver: inside foot up with the weight on it, back heel high, chest over the front knee, arms loose.
S.wr = extend(null, {
  hips: [0, 0.875, 0], turn: [21, -4, 0], spine: [13, 6, 0], look: [0, 1.5, 10], curl: [0.4, 0.4],
  L: { hand: [0.30, 0.985, 0.16], elbow: [0.7, -0.4, -1], fingers: [-0.1, -0.75, 0.6], palm: [-1, 0, 0] },
  R: { hand: [-0.27, 1.01, 0.23], elbow: [-0.7, -0.5, -1], fingers: [0.15, -0.55, 0.8], palm: [1, 0, 0] },
  FL: { at: [0.095, 0.33], yaw: 2, heel: 3, knee: [0.03, 0, 1] },
  FR: { at: [-0.12, -0.24], yaw: -4, heel: 32, knee: [-0.05, 0, 1] },
});
S.slot = extend(mirror(S.wr), {
  hips: [0, 0.865, 0], turn: [25, 3, 0],
  L: { hand: [0.24, 0.98, 0.27], elbow: [0.8, -0.5, -1], fingers: [-0.2, -0.5, 0.85], palm: [-1, 0, 0] },
  FR: { at: [-0.13, 0.30] }, FL: { at: [0.15, -0.16], heel: 26 },
});

// Tight end: three-point with the inside hand down, a touch higher than a tackle so he can release.
S.te = extend(mirror(S.three), { hips: [0, 0.785, 0], turn: [65, 0, 0], spine: [21, -6, 0], look: [0, 1.0, 8] });

// Linebacker: hips loaded, back flat, hands ready to strike in front of the knees.
S.lb = extend(null, {
  hips: [0, 0.815, 0], turn: [33, 0, 0], spine: [17, 0, 0], look: [0, 1.3, 9], curl: [0.3, 0.3],
  L: { hand: [0.225, 1.12, 0.335], elbow: [0.9, -0.6, -0.7], fingers: [-0.15, 0.1, 1], palm: [-0.85, -0.45, 0.2] },
  R: { hand: [-0.225, 1.12, 0.335], elbow: [-0.9, -0.6, -0.7], fingers: [0.15, 0.1, 1], palm: [0.85, -0.45, 0.2] },
  FL: { at: [0.225, 0.20], yaw: 9, heel: 3, knee: [0.24, 0, 1] },
  FR: { at: [-0.225, 0.14], yaw: -9, heel: 5, knee: [-0.24, 0, 1] },
});

// Corner in off coverage: narrow base, chest over the toes, arms hanging loose, ready to push into the pedal.
S.db = extend(null, {
  hips: [0, 0.845, 0], turn: [30, 0, 0], spine: [19, 0, 0], look: [0, 1.35, 9], curl: [0.35, 0.35],
  L: { hand: [0.225, 1.03, 0.27], elbow: [0.8, -0.3, -1], fingers: [-0.1, -0.5, 0.8], palm: [-1, -0.1, 0.1] },
  R: { hand: [-0.225, 1.03, 0.27], elbow: [-0.8, -0.3, -1], fingers: [0.1, -0.5, 0.8], palm: [1, -0.1, 0.1] },
  FL: { at: [0.125, 0.27], yaw: 3, heel: 3, knee: [0.08, 0, 1] },
  FR: { at: [-0.13, 0.05], yaw: -5, heel: 13, knee: [-0.09, 0, 1] },
});

// Deep safety: taller, reading, feet staggered.
S.safety = extend(null, {
  hips: [0, 0.905, 0], turn: [17, 4, 0], spine: [11, -4, 0], look: [0, 1.5, 12], curl: [0.35, 0.35],
  L: { hand: [0.275, 0.92, 0.16], elbow: [0.8, -0.2, -1], fingers: [-0.05, -0.9, 0.5], palm: [-1, 0, 0] },
  R: { hand: [-0.275, 0.92, 0.16], elbow: [-0.8, -0.2, -1], fingers: [0.05, -0.9, 0.5], palm: [1, 0, 0] },
  FL: { at: [0.15, 0.24], yaw: 7, heel: 0, knee: [0.1, 0, 1] },
  FR: { at: [-0.16, 0.01], yaw: -12, heel: 8, knee: [-0.12, 0, 1] },
});

// Kicker at the top of his steps: tall, plant-side foot ahead, arms hanging, eyes on the spot.
S.kicker = extend(null, {
  hips: [0, 0.965, 0], turn: [7, 0, 0], spine: [9, 0, 0], look: [0, 0.4, 3.2], curl: [0.3, 0.3],
  L: { hand: [0.30, 0.875, 0.06], elbow: [0.5, 0, -1], fingers: [0, -1, 0.25], palm: [-1, 0, 0] },
  R: { hand: [-0.30, 0.875, 0.06], elbow: [-0.5, 0, -1], fingers: [0, -1, 0.25], palm: [1, 0, 0] },
  FL: { at: [0.10, 0.25], yaw: 5, heel: 0, knee: [0.05, 0, 1] },
  FR: { at: [-0.10, 0.00], yaw: -8, heel: 10, knee: [-0.06, 0, 1] },
});

// Punter: square to the snapper, hands offered waist high.
S.punter = extend(S.qbGun, {
  hips: [0, 0.94, 0], turn: [8, 0, 0], spine: [9, 0, 0],
  L: { hand: [0.12, 1.0, 0.38], in: 'body', fingers: [-0.1, 0.1, 1], palm: [-0.55, 0.35, 0.8] },
  R: { hand: [-0.12, 1.0, 0.38], in: 'body', fingers: [0.1, 0.1, 1], palm: [0.55, 0.35, 0.8] },
  FL: { at: [0.14, 0.10], yaw: 6 }, FR: { at: [-0.14, 0.20], yaw: -6, heel: 0 },
});

// Holder: the spot is half a metre in front of him, the snapper off his right shoulder. Left knee down.
S.holder = extend(null, {
  hips: [0, 0.505, 0], turn: [16, -18, 0], spine: [26, -22, -6], look: [-4, 0.7, 0.8], curl: [0.12, 0.15],
  L: { hand: [0.03, 0.17, 0.50], in: 'body', elbow: [1, 0.3, 0.1], fingers: [-0.2, -1, 0.25], palm: [-1, 0, -0.2] },
  R: { hand: [-0.42, 0.62, 0.40], in: 'body', elbow: [-0.2, -1, -0.4], fingers: [-1, 0.25, 0.35], palm: [-0.35, 0.2, 1] },
  FL: { at: [0.13, 0.03, -0.42], yaw: 4, heel: 62, knee: [0.1, -0.4, 1] },
  FR: { at: [-0.22, 0.36], yaw: -26, heel: 0, knee: [-0.45, 0.3, 1] },
});

// Official between plays.
S.official = extend(null, {
  hips: [0, 0.985, 0], turn: [2, 0, 0], spine: [3, 0, 0], look: [0, 1.5, 10], curl: [0.35, 0.35],
  L: { hand: [0.275, 0.865, 0.045], elbow: [0.5, 0, -1], fingers: [-0.02, -1, 0.15], palm: [-1, 0, 0.1] },
  R: { hand: [-0.275, 0.865, 0.045], elbow: [-0.5, 0, -1], fingers: [0.02, -1, 0.15], palm: [1, 0, 0.1] },
  FL: { at: [0.125, 0.14], yaw: 9 }, FR: { at: [-0.125, 0.14], yaw: -9 },
});

export const STANCES = S;
export { DOWN, AHEAD };
