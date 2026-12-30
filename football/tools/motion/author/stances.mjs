// Pre-snap stances. The pelvis sits over the player's ground point, he faces +z.
import { extend } from '../rig.mjs';

const DOWN = [0, -1, 0], AHEAD = [0, 0, 1];
const S = {};

// Every stance is written for a man who stands to the right of his own ball: right foot back, right hand down. The animator
// mirrors it for the other side, and mixes in the pose of the same name with a B, a different amount for every man.

// Offensive lineman who may have to pass set: a base much wider than the shoulders, hips sunk between the knees, forearms on the
// thighs. B: hands on the knees, a little taller.
S.two = extend(null, {
  hips: [0, 0.665, -0.02], turn: [46, 0, 0], spine: [12, 0, 0], look: [0, 1.2, 8], curl: [0.35, 0.35],
  L: { hand: [0.23, 0.60, 0.46], in: 'body', elbow: [1, 0.15, -0.45], fingers: [-0.35, -0.75, 0.75], palm: [-0.8, -0.5, -0.3] },
  R: { hand: [-0.24, 0.62, 0.42], in: 'body', elbow: [-1, 0.15, -0.45], fingers: [0.35, -0.75, 0.75], palm: [0.8, -0.5, -0.3] },
  FL: { at: [0.42, 0.32], yaw: 20, heel: 2, knee: [0.52, 0, 1] },
  FR: { at: [-0.44, 0.04], yaw: -26, heel: 10, knee: [-0.60, 0, 1] },
});
S.twoB = extend(S.two, {
  hips: [0.01, 0.72, 0], turn: [42, 3, 0], spine: [12, -3, 0],
  L: { hand: [0.30, 0.60, 0.33], elbow: [1, 0, -0.35], fingers: [-0.05, -0.75, 0.9], palm: [-0.3, -0.8, -0.6] },
  R: { hand: [-0.31, 0.60, 0.29], elbow: [-1, 0, -0.35], fingers: [0.05, -0.75, 0.9], palm: [0.3, -0.8, -0.6] },
  FL: { at: [0.38, 0.31] }, FR: { at: [-0.41, 0.10], heel: 6 },
});

// Three-point: flat back, bull neck, some weight on the bridge of the fingers, the free forearm across the thigh.
// B: a run blocker, further forward, hips over his front foot.
S.three = extend(null, {
  hips: [0, 0.715, 0], turn: [80, 0, 0], spine: [12, 9, 0], look: [0, 0.95, 8], curl: [0.55, 0.12],
  L: { hand: [0.20, 0.55, 0.40], in: 'body', elbow: [1, 0.25, -0.15], fingers: [-0.8, -0.35, 0.8], palm: [-0.6, -0.7, -0.4], shrug: [0, 4] },
  R: { hand: [-0.16, 0.14, 0.56], in: 'body', elbow: [-1, 0.1, -0.35], fingers: [0.08, -1, 0.20], palm: [0.35, -0.1, -1], shrug: [-4, 14] },
  FL: { at: [0.38, 0.24], yaw: 16, heel: 5, knee: [0.48, 0, 1] },
  FR: { at: [-0.40, -0.10], yaw: -18, heel: 30, knee: [-0.48, 0, 1] },
});
S.threeB = extend(S.three, {
  hips: [0, 0.75, 0.05], turn: [88, 0, 0], spine: [9, 7, 0], look: [0, 0.85, 8],
  L: { hand: [0.25, 0.52, 0.42], fingers: [-0.55, -0.6, 0.8] }, R: { hand: [-0.13, 0.14, 0.64] },
  FL: { at: [0.33, 0.20], heel: 12 }, FR: { at: [-0.35, -0.20], heel: 38 },
});

// Four-point goal-line charge: both hands down, hips above the shoulders.
S.four = extend(null, {
  hips: [0, 0.74, 0], turn: [88, 0, 0], spine: [8, 0, 0], look: [0, 0.75, 8], curl: [0.15, 0.15],
  L: { hand: [0.19, 0.14, 0.60], in: 'body', elbow: [1, 0.1, -0.35], fingers: [-0.1, -1, 0.2], palm: [-0.3, -0.1, -1], shrug: [0, 14] },
  R: { hand: [-0.19, 0.14, 0.60], in: 'body', elbow: [-1, 0.1, -0.35], fingers: [0.1, -1, 0.2], palm: [0.3, -0.1, -1], shrug: [0, 14] },
  FL: { at: [0.28, 0.17], yaw: 8, heel: 24, knee: [0.38, 0, 1] },
  FR: { at: [-0.28, -0.12], yaw: -8, heel: 36, knee: [-0.38, 0, 1] },
});

// Edge rusher: a sprinter in the blocks. Hips above the shoulders, back foot far behind him, hand out ahead, the other arm cocked.
// B: the man inside him, wide and square, the free hand hanging next to the one that is down.
S.end = extend(null, {
  hips: [0, 0.80, 0.02], turn: [96, 0, 0], spine: [4, 8, 0], look: [0, 0.85, 8], curl: [0.5, 0.10],
  L: { hand: [0.33, 0.62, 0.22], in: 'body', elbow: [0.7, 0.9, -0.5], fingers: [-0.3, -0.9, 0.5], palm: [-1, 0, -0.2], shrug: [0, 0] },
  R: { hand: [-0.12, 0.14, 0.62], in: 'body', elbow: [-1, 0.1, -0.35], fingers: [0.05, -1, 0.25], palm: [0.35, -0.1, -1], shrug: [-4, 16] },
  FL: { at: [0.19, 0.23], yaw: 4, heel: 14, knee: [0.20, 0, 1] },
  FR: { at: [-0.21, -0.42], yaw: -6, heel: 50, knee: [-0.18, 0, 1] },
});
S.endB = extend(S.end, {
  hips: [0, 0.745, 0.02], turn: [90, 0, 0], spine: [8, 5, 0], curl: [0.35, 0.10],
  L: { hand: [0.21, 0.30, 0.60], elbow: [1, 0.2, -0.4], fingers: [-0.15, -1, 0.35], palm: [-0.7, -0.2, -0.8], shrug: [0, 10] },
  R: { hand: [-0.17, 0.14, 0.60] },
  FL: { at: [0.33, 0.16], yaw: 14, heel: 14, knee: [0.40, 0, 1] },
  FR: { at: [-0.35, -0.20], yaw: -14, heel: 40, knee: [-0.40, 0, 1] },
});

// Center over the ball: the widest base of all, snapping hand over the laces, the other forearm hanging off the thigh.
S.center = extend(null, {
  hips: [0, 0.73, 0], turn: [80, 0, 0], spine: [12, 7, 0], look: [0, 1.0, 8], curl: [0.5, 0.45],
  L: { hand: [0.20, 0.56, 0.44], in: 'body', elbow: [1, 0.3, -0.15], fingers: [-0.7, -0.6, 0.7], palm: [-0.6, -0.7, -0.4], shrug: [0, 4] },
  R: { hand: [-0.055, 0.235, 0.45], in: 'body', elbow: [-1, 0.15, -0.2], fingers: [0.16, -0.30, 0.95], palm: [0.35, -0.95, -0.2], shrug: [-4, 10] },
  FL: { at: [0.42, 0.19], yaw: 18, heel: 5, knee: [0.52, 0, 1] },
  FR: { at: [-0.42, 0.14], yaw: -18, heel: 8, knee: [-0.52, 0, 1] },
});

// Quarterback under center: bent at the hips with a flat back, straight arms, the heels of his hands together.
S.qbUnder = extend(null, {
  hips: [0, 0.835, 0], turn: [42, 0, 0], spine: [14, 0, 0], look: [0, 1.4, 9], curl: [0.12, 0.12],
  L: { hand: [0.055, 0.65, 0.50], in: 'body', elbow: [1, -0.35, -0.3], fingers: [-0.25, -0.35, 1], palm: [-0.25, 0.9, 0.3] },
  R: { hand: [-0.04, 0.72, 0.50], in: 'body', elbow: [-1, -0.3, -0.3], fingers: [0.2, 0.05, 1], palm: [0.15, -1, 0.15] },
  FL: { at: [0.27, 0.26], yaw: 8, heel: 0, knee: [0.22, 0, 1] },
  FR: { at: [-0.29, 0.14], yaw: -12, heel: 6, knee: [-0.26, 0, 1] },
});

// Shotgun: soft knees, one foot up, hands open in front of the belt. B: taller, hands lower and further apart.
S.qbGun = extend(null, {
  hips: [0, 0.835, -0.03], turn: [28, 3, 0], spine: [13, -3, 0], look: [0, 1.35, 9], curl: [0.18, 0.18],
  L: { hand: [0.125, 1.04, 0.50], in: 'body', elbow: [0.9, -0.9, -0.3], fingers: [-0.18, 0.35, 1], palm: [-0.75, 0.05, 0.75] },
  R: { hand: [-0.13, 1.02, 0.48], in: 'body', elbow: [-0.9, -0.9, -0.3], fingers: [0.18, 0.35, 1], palm: [0.75, 0.05, 0.75] },
  FL: { at: [0.33, 0.36], yaw: 12, heel: 0, knee: [0.28, 0, 1] },
  FR: { at: [-0.35, -0.08], yaw: -22, heel: 10, knee: [-0.32, 0, 1] },
});
S.qbGunB = extend(S.qbGun, {
  hips: [0, 0.862, -0.02], turn: [22, 4, 0], spine: [11, -4, 0],
  L: { hand: [0.25, 0.91, 0.37], elbow: [1, -0.7, -0.5], fingers: [-0.25, -0.35, 1], palm: [-1, 0, 0.3] },
  R: { hand: [-0.26, 0.88, 0.33], elbow: [-1, -0.7, -0.5], fingers: [0.25, -0.35, 1], palm: [1, 0, 0.3] },
  FL: { at: [0.32, 0.28] }, FR: { at: [-0.34, -0.02], heel: 4 },
});

// Running back: feet well outside the hips, straight arms down to the thighs just above the knee, back flat, head up.
// B: hands off the knees, hanging, a foot back.
S.back = extend(null, {
  hips: [0, 0.785, -0.02], turn: [54, 0, 0], spine: [12, 0, 0], look: [0, 1.2, 9], curl: [0.3, 0.3],
  L: { hand: [0.275, 0.60, 0.285], in: 'body', elbow: [1, 0, -0.6], fingers: [-0.25, -1, 0.45], palm: [-0.45, -0.35, -1] },
  R: { hand: [-0.275, 0.60, 0.265], in: 'body', elbow: [-1, 0, -0.6], fingers: [0.25, -1, 0.45], palm: [0.45, -0.35, -1] },
  FL: { at: [0.37, 0.24], yaw: 14, heel: 0, knee: [0.32, 0, 1] },
  FR: { at: [-0.38, 0.16], yaw: -16, heel: 4, knee: [-0.34, 0, 1] },
});
S.backB = extend(S.back, {
  hips: [0, 0.825, 0], turn: [38, 0, 0], spine: [13, 0, 0],
  L: { hand: [0.27, 0.66, 0.34], elbow: [1, -0.2, -0.7], fingers: [-0.2, -0.9, 0.6], palm: [-0.95, -0.1, -0.4] },
  R: { hand: [-0.27, 0.66, 0.30], elbow: [-1, -0.2, -0.7], fingers: [0.2, -0.9, 0.6], palm: [0.95, -0.1, -0.4] },
  FL: { at: [0.27, 0.30] }, FR: { at: [-0.29, 0.04], heel: 14 },
});

// Receiver: inside foot up with nearly all his weight on it, the back foot a long stride behind on its toes, chest over the front
// knee, arms loose. B: taller, hands in front of him.
S.wr = extend(null, {
  hips: [0, 0.825, 0.02], turn: [30, -5, 0], spine: [10, 8, 0], look: [0, 1.5, 10], curl: [0.4, 0.4],
  L: { hand: [0.32, 0.70, 0.14], in: 'body', elbow: [0.6, 0.1, -1], fingers: [-0.1, -0.95, 0.4], palm: [-1, 0, -0.1] },
  R: { hand: [-0.25, 0.86, 0.44], in: 'body', elbow: [-0.8, -0.5, -0.8], fingers: [0.25, -0.5, 0.9], palm: [1, -0.1, 0] },
  FL: { at: [0.10, 0.36], yaw: 2, heel: 2, knee: [0.04, 0, 1] },
  FR: { at: [-0.13, -0.43], yaw: -6, heel: 48, knee: [-0.05, 0, 1] },
});
S.wrB = extend(S.wr, {
  hips: [0, 0.885, 0], turn: [18, -8, 0], spine: [9, 9, 0],
  L: { hand: [0.25, 0.94, 0.30], elbow: [0.9, -0.5, -0.9], fingers: [-0.35, -0.3, 0.9], palm: [-0.9, 0, 0.2] },
  R: { hand: [-0.22, 0.98, 0.36], elbow: [-0.9, -0.5, -0.9], fingers: [0.35, -0.2, 0.9], palm: [0.9, 0, 0.2] },
  FL: { at: [0.10, 0.29] }, FR: { at: [-0.13, -0.28], heel: 34 },
});
S.slot = extend(S.wr, { hips: [0, 0.835, 0], turn: [34, 0, 0], FR: { at: [-0.18, -0.24], heel: 32 } });

// Tight end: three-point, a touch higher and narrower than a tackle so that he can release.
S.te = extend(S.three, { hips: [0, 0.755, 0], turn: [82, 0, 0], FL: { at: [0.26, 0.23] }, FR: { at: [-0.28, -0.20], heel: 36 }, R: { hand: [-0.14, 0.14, 0.60] } });

// Linebacker: feet outside the shoulders, butt down, arms hanging in front of the knees, ready to go either way.
// B: hands on the thighs, reading.
S.lb = extend(null, {
  hips: [0, 0.795, 0], turn: [37, 0, 0], spine: [14, 0, 0], look: [0, 1.25, 9], curl: [0.35, 0.35],
  L: { hand: [0.30, 0.70, 0.44], in: 'body', elbow: [1, -0.25, -0.6], fingers: [-0.25, -0.6, 0.9], palm: [-0.95, -0.2, -0.1] },
  R: { hand: [-0.30, 0.72, 0.46], in: 'body', elbow: [-1, -0.25, -0.6], fingers: [0.25, -0.6, 0.9], palm: [0.95, -0.2, -0.1] },
  FL: { at: [0.35, 0.27], yaw: 12, heel: 3, knee: [0.34, 0, 1] },
  FR: { at: [-0.36, 0.17], yaw: -14, heel: 6, knee: [-0.36, 0, 1] },
});
S.lbB = extend(S.lb, {
  hips: [0, 0.835, 0], turn: [40, 0, 0], spine: [12, 0, 0],
  L: { hand: [0.255, 0.65, 0.255], elbow: [1, 0, -0.7], fingers: [-0.25, -1, 0.5], palm: [-0.4, -0.4, -1] },
  R: { hand: [-0.255, 0.65, 0.245], elbow: [-1, 0, -0.7], fingers: [0.25, -1, 0.5], palm: [0.4, -0.4, -1] },
  FL: { at: [0.28, 0.24], heel: 0 }, FR: { at: [-0.29, 0.18], heel: 0 },
});

// Corner: one foot up, butt low, chest over the toes, arms hanging, ready to push into the pedal. B: taller, hands up to jam.
S.db = extend(null, {
  hips: [0, 0.795, 0], turn: [40, 0, 0], spine: [15, 0, 0], look: [0, 1.3, 9], curl: [0.35, 0.35],
  L: { hand: [0.27, 0.66, 0.36], in: 'body', elbow: [0.9, -0.1, -1], fingers: [-0.15, -0.85, 0.6], palm: [-1, -0.1, -0.1] },
  R: { hand: [-0.27, 0.64, 0.30], in: 'body', elbow: [-0.9, -0.1, -1], fingers: [0.15, -0.85, 0.6], palm: [1, -0.1, -0.1] },
  FL: { at: [0.17, 0.36], yaw: 4, heel: 3, knee: [0.12, 0, 1] },
  FR: { at: [-0.20, -0.02], yaw: -10, heel: 20, knee: [-0.16, 0, 1] },
});
S.dbB = extend(S.db, {
  hips: [0, 0.855, 0], turn: [26, 0, 0], spine: [13, 0, 0],
  L: { hand: [0.23, 0.98, 0.40], elbow: [1, -0.7, -0.6], fingers: [-0.1, 0.2, 1], palm: [-0.7, -0.4, 0.6] },
  R: { hand: [-0.23, 0.95, 0.37], elbow: [-1, -0.7, -0.6], fingers: [0.1, 0.2, 1], palm: [0.7, -0.4, 0.6] },
  FL: { at: [0.19, 0.28] }, FR: { at: [-0.22, 0.04], heel: 12 },
});

// Deep safety: taller, reading, a foot back, arms hanging away from the pads. B: hands on the thighs.
S.safety = extend(null, {
  hips: [0, 0.91, 0], turn: [15, 5, 0], spine: [11, -5, 0], look: [0, 1.4, 12], curl: [0.35, 0.35],
  L: { hand: [0.36, 0.86, 0.13], in: 'body', elbow: [0.7, 0, -1], fingers: [-0.1, -0.9, 0.4], palm: [-1, 0, 0] },
  R: { hand: [-0.36, 0.86, 0.10], in: 'body', elbow: [-0.7, 0, -1], fingers: [0.1, -0.9, 0.4], palm: [1, 0, 0] },
  FL: { at: [0.21, 0.27], yaw: 9, heel: 0, knee: [0.15, 0, 1] },
  FR: { at: [-0.23, -0.02], yaw: -18, heel: 8, knee: [-0.2, 0, 1] },
});
S.safetyB = extend(S.safety, {
  hips: [0, 0.855, 0], turn: [36, 3, 0], spine: [12, -3, 0],
  L: { hand: [0.24, 0.68, 0.25], elbow: [1, 0, -0.7], fingers: [-0.25, -1, 0.5], palm: [-0.4, -0.4, -1] },
  R: { hand: [-0.25, 0.67, 0.20], elbow: [-1, 0, -0.7], fingers: [0.25, -1, 0.5], palm: [0.4, -0.4, -1] },
  FL: { at: [0.25, 0.27] }, FR: { at: [-0.27, 0.12], heel: 2 },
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

// The officials behind the play watch the snap with their hands on their thighs: legs wide and nearly straight, back at half past one.
S.umpire = extend(S.official, {
  hips: [0, 0.905, -0.19], turn: [43, 0, 0], spine: [12, 0, 0], look: [0, 1.25, 9], curl: [0.3, 0.3],
  L: { hand: [0.235, 0.70, 0.09], in: 'body', elbow: [1, 0.1, -0.5], fingers: [-0.45, -0.75, 0.55], palm: [-0.2, -0.45, -0.9], shrug: [5, 8] },
  R: { hand: [-0.235, 0.70, 0.03], in: 'body', elbow: [-1, 0.1, -0.5], fingers: [0.45, -0.75, 0.55], palm: [0.2, -0.45, -0.9], shrug: [5, 8] },
  FL: { at: [0.30, 0.10], yaw: 14, knee: [0.2, 0, 1] }, FR: { at: [-0.30, 0.02], yaw: -14, knee: [-0.2, 0, 1] },
});

export const STANCES = S;
export { DOWN, AHEAD };
