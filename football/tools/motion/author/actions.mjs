// Whole-body actions written from coaching technique, in the vocabulary of rig.mjs. He faces +z; metres, seconds, degrees.
//
// Each entry: { keys, base, marks, still, move, loop, legs, blend }
//   marks  named moments in seconds that the simulation and the sound can use
//   still / move  how much of the action each part of the body takes when he stands and when he runs (see WEIGHTS)
//   legs   [[time, 0..1], ...] extra weight curve for the legs, for actions that hand the feet back to the run
//   blend  seconds taken to flow into the action
import { extend, mirror } from '../rig.mjs';
import { STANCES } from './stances.mjs';

// ---- weights: root pelvis chest head armL armR legs ----
const all = { root: 1, pelvis: 1, chest: 1, head: 1, armL: 1, armR: 1, legs: 1 };
const FULL = { still: all, move: all };
const upper = (o = {}) => ({ still: { ...all, ...o }, move: { root: 0, pelvis: 0.25, chest: 0.85, head: 0.6, armL: 1, armR: 1, legs: 0, ...o } });

// ---- arms that several actions share, in the chest's own frame ----
const ARM = {
  tuckR: { hand: [-0.268, 1.335, 0.295], in: 'chest', elbow: [-0.55, -1, -0.25], fingers: [0.60, 0.77, 0.20], palm: [0.22, -0.05, -0.97], shrug: [2, 4] },
  tuckL: { hand: [0.268, 1.335, 0.295], in: 'chest', elbow: [0.55, -1, -0.25], fingers: [-0.60, 0.77, 0.20], palm: [-0.22, -0.05, -0.97], shrug: [2, 4] },
  coverL: { hand: [-0.03, 1.36, 0.30], in: 'chest', elbow: [0.9, -0.7, 0.1], fingers: [-1, 0.2, 0], palm: [-0.15, -0.15, -1], shrug: [0, 8] },
  holdL: { hand: [0.065, 1.395, 0.235], in: 'chest', elbow: [0.75, -1, -0.15], fingers: [-0.32, 0.62, 0.72], palm: [-1, -0.25, -0.1], shrug: [0, 6] },
  holdR: { hand: [-0.155, 1.41, 0.225], in: 'chest', elbow: [-0.75, -1, -0.2], fingers: [0.32, 0.62, 0.72], palm: [1, -0.25, -0.1], shrug: [0, 4] },
  swingL: { hand: [0.27, 1.22, 0.16], in: 'chest', elbow: [0.4, -0.7, -1], fingers: [-0.15, 0.2, 1], palm: [-1, 0, 0], shrug: [0, 0] },
  swingR: { hand: [-0.27, 1.22, 0.16], in: 'chest', elbow: [-0.4, -0.7, -1], fingers: [0.15, 0.2, 1], palm: [1, 0, 0], shrug: [0, 0] },
};
const READY = extend(null, {
  hips: [0, 0.90, 0], turn: [15, 0, 0], spine: [11, 0, 0], look: [0, 1.5, 9], curl: [0.35, 0.35], L: ARM.swingL, R: ARM.swingR,
  FL: { at: [0.17, 0.19], yaw: 6, heel: 0, knee: [0.14, 0, 1] }, FR: { at: [-0.17, 0.07], yaw: -8, heel: 5, knee: [-0.15, 0, 1] },
});
const CARRY = extend(READY, { hips: [0, 0.86, 0], turn: [18, 0, 0], spine: [14, 0, 0], R: ARM.tuckR, curl: [0.4, 0.45] });

const A = {};
const FLAUNT = extend(CARRY, { R: { hand: [-0.47, 1.60, 0.24], in: 'chest', elbow: [-0.75, -1, -0.1], fingers: [-0.35, 0.75, 0.55], palm: [0.15, 0.75, -0.6], shrug: [8, 10] }, curl: [0.4, 0.55] });
const def = (name, keys, o) => { A[name] = { keys, base: READY, marks: {}, ...FULL, ...o }; };

// ---------------------------------------------------------------- quarterback
const QB = extend(READY, {
  hips: [0, 0.915, 0], turn: [9, -48, 0], spine: [7, 14, 0], L: ARM.holdL, R: ARM.holdR, curl: [0.3, 0.3],
  FL: { at: [0.10, 0.27], yaw: -28, heel: 0, knee: [0.05, 0, 1] }, FR: { at: [-0.14, -0.13], yaw: -78, heel: 3, knee: [-0.1, 0, 1] },
});
// Overhand: he sinks onto the back foot with his shoulder turned away, strides long at his man, the hips open first and the shoulders come late,
// the elbow leads; at the release the front knee is a post, the chest falls over it to the left, and the back leg is dragged through after it.
def('throw', [
  [0, {}],
  [0.075, { hips: [-0.03, 0.865, -0.09], turn: [4, -74, 5], spine: [1, -16, 5], look: [0, 1.6, 9], curl: [0.3, 0.35],
    L: { hand: [0.30, 1.47, 0.30], elbow: [1, 0.1, 0.1], fingers: [-0.4, 0.1, 0.9], palm: [-0.4, -1, 0], shrug: [8, 12] },
    R: { hand: [-0.37, 1.57, -0.10], elbow: [-1, -0.45, -0.4], fingers: [0.25, 1, 0.1], palm: [0.5, 0.1, 0.9], shrug: [10, -8] },
    FL: { at: [0.10, 0.11, 0.48], yaw: -18, heel: 4 }, FR: { at: [-0.14, -0.13], yaw: -80, heel: 0 } }],
  [0.140, { hips: [0, 0.855, 0.05], turn: [3, -44, 2], spine: [-7, -46, 2],
    L: { hand: [0.44, 1.50, 0.33], elbow: [1, 0.2, -0.2], fingers: [-0.1, 0, 1], palm: [0.4, -1, 0], shrug: [6, 8] },
    R: { hand: [-0.47, 1.70, -0.21], elbow: [-1, 0.0, -0.2], fingers: [-0.05, 0.7, -0.8], palm: [0.1, 0.8, 0.7], shrug: [14, -12] },
    FL: { at: [0.10, 0.68], yaw: -4, heel: 0 }, FR: { heel: 18 } }],
  [0.190, { hips: [0.02, 0.865, 0.16], turn: [6, -2, -3], spine: [0, -30, -4],
    L: { hand: [0.33, 1.34, 0.12], elbow: [1, -0.4, -0.8], fingers: [-0.3, 0.2, 1], palm: [-0.8, -0.6, 0], shrug: [0, -6] },
    R: { hand: [-0.45, 1.765, -0.08], elbow: [-0.9, 0.05, 0.5], fingers: [-0.05, 0.9, -0.45], palm: [0.15, 0.4, 0.9], shrug: [16, 0] },
    FR: { yaw: -56, heel: 40, knee: [0.1, 0, 1] } }],
  [0.240, { hips: [0.03, 0.88, 0.24], turn: [12, 18, -7], spine: [10, 14, -10], curl: [0.4, 0.1],
    L: { hand: [0.20, 1.28, 0.08], elbow: [0.8, -0.8, -0.8], fingers: [-0.4, 0.5, 0.8], palm: [-1, -0.2, 0] },
    R: { hand: [-0.34, 1.92, 0.21], elbow: [-0.9, 0.0, 0.3], fingers: [0.05, 0.85, 0.55], palm: [0.1, -0.55, 0.85], shrug: [18, 14] },
    FR: { yaw: -34, heel: 58 } }],
  [0.310, { hips: [0.03, 0.87, 0.29], turn: [20, 32, -8], spine: [22, 26, -10], curl: [0.4, 0.05],
    R: { hand: [-0.10, 1.62, 0.55], elbow: [-1, 0.2, 0.1], fingers: [0.2, -0.35, 1], palm: [-0.5, -0.85, 0.1], shrug: [8, 18] },
    FR: { at: [-0.16, 0.09, 0.02], yaw: -14, heel: 74 } }],
  [0.420, { hips: [0.03, 0.835, 0.31], turn: [26, 38, -5], spine: [30, 28, -7], curl: [0.35, 0.2],
    R: { hand: [0.17, 1.16, 0.33], elbow: [-1, 0.0, 0.2], fingers: [0.6, -0.8, 0.2], palm: [-0.4, -0.3, -0.9], shrug: [-2, 16] },
    FR: { at: [-0.20, 0.17, 0.26], yaw: 0, heel: 58, knee: [-0.1, 0.2, 1] } }],
  [0.560, { hips: [0.01, 0.845, 0.30], turn: [24, 18, 0], spine: [20, 12, 0], R: { hand: [0.10, 1.14, 0.30] }, FR: { at: [-0.24, 0.52], yaw: 2, heel: 4 } }],
  [0.85, { hips: [0, 0.895, 0.20], turn: [16, 4, 0], spine: [12, 2, 0], L: ARM.swingL, R: ARM.swingR,
    FL: { at: [0.14, 0.40], yaw: 2, heel: 6 }, FR: { at: [-0.20, 0.36], yaw: -8, heel: 0, knee: [-0.12, 0, 1] } }],
], { base: QB, marks: { release: 0.24, strike: 0.14 }, ...upper({ chest: 1 }), blend: 0.09 });

// The same load, sold with the shoulders and eyes, then the off hand catches the ball again.
def('pumpfake', [
  [0, {}],
  [0.11, A.throw.keys[1][1]],
  [0.24, { hips: [0, 0.90, 0.04], turn: [7, -36, 1], spine: [2, -18, 3], L: { hand: [0.26, 1.40, 0.22], elbow: [1, 0, 0], fingers: [-0.4, 0.3, 1], palm: [-0.8, -0.5, 0] },
    R: { hand: [-0.40, 1.68, 0.05], elbow: [-1, 0, 0.1], fingers: [0.05, 0.95, 0.1], palm: [0.4, 0, 0.9] }, FL: { at: [0.10, 0.38], yaw: -12, heel: 0 } }],
  [0.33, { turn: [9, -28, 0], spine: [8, 6, 2], R: { hand: [-0.27, 1.60, 0.27], elbow: [-1, -0.2, 0.1], fingers: [0.15, 0.7, 0.65], palm: [0.6, -0.4, 0.7] }, L: { hand: [0.12, 1.43, 0.27], elbow: [0.9, -0.8, 0], fingers: [-0.3, 0.7, 0.6], palm: [-1, 0, 0] } }],
  [0.55, QB],
], { base: QB, marks: { sell: 0.30 }, ...upper(), blend: 0.09 });

// The ball goes back between his legs with a locked wrist, and before it has arrived he is up with both hands in front of him.
def('snap', [
  [0, STANCES.center],
  [0.07, { hips: [0, 0.735, 0.03], turn: [78, 0, 0], R: { hand: [-0.02, 0.40, 0.02], elbow: [-1, 0.5, 0.2], fingers: [0.05, -0.85, -0.55], palm: [0.3, 0.55, -0.85] } }],
  [0.13, { hips: [0, 0.75, 0.06], turn: [68, 0, 0], curl: [0.3, 0.08], R: { hand: [-0.03, 0.50, -0.16], elbow: [-1, 0.6, 0.2], fingers: [0.05, -0.35, -1], palm: [0.2, 0.9, -0.4] }, L: { hand: [0.24, 0.84, 0.74], elbow: [1, -0.4, -0.3], fingers: [-0.1, 0.6, 1], palm: [-0.4, -0.5, 1] } }],
  [0.36, { hips: [0, 0.77, 0.02], turn: [36, 0, 0], spine: [12, 0, 0], look: [0, 1.35, 8], curl: [0.25, 0.25],
    L: { hand: [0.15, 1.12, 0.84], in: 'body', elbow: [0.8, -1, -0.4], fingers: [-0.1, 0.8, 0.8], palm: [-0.4, -0.6, 1] }, R: { hand: [-0.15, 1.10, 0.84], in: 'body', elbow: [-0.8, -1, -0.4], fingers: [0.1, 0.8, 0.8], palm: [0.4, -0.6, 1] } }],
], { base: STANCES.center, marks: { release: 0.10 }, blend: 0.03, ...upper() });

// The passer in the gun watches the ball into his hands, takes it out in front of him and brings it to his chest while his feet already move.
def('take', [
  [0, { ...STANCES.qbGun, look: [0, 0.5, 4] }],
  [0.12, { hips: [0, 0.875, 0], turn: [17, 0, 0], spine: [10, 0, 0], look: [0, 0.8, 3], curl: [0.10, 0.10],
    L: { hand: [0.115, 1.22, 0.55], elbow: [0.9, -0.9, -0.2], fingers: [-0.22, 0.75, 0.75], palm: [-0.35, -0.35, 1], shrug: [2, 8] }, R: { hand: [-0.115, 1.20, 0.55], elbow: [-0.9, -0.9, -0.2], fingers: [0.22, 0.75, 0.75], palm: [0.35, -0.35, 1], shrug: [2, 8] } }],
  [0.30, { look: [0, 1.1, 1.6], L: { hand: [0.115, 1.25, 0.56] }, R: { hand: [-0.115, 1.23, 0.56] } }],
  [0.37, { look: [0, 1.0, 0.9], curl: [0.35, 0.35], L: { hand: [0.10, 1.22, 0.48], palm: [-0.9, -0.3, 0.5] }, R: { hand: [-0.10, 1.20, 0.48], palm: [0.9, -0.3, 0.5] } }],
  [0.60, { ...QB, look: [0, 1.5, 9] }],
], { base: STANCES.qbGun, marks: { contact: 0.34 }, ...upper(), blend: 0.08 });

// The ball is at the back's belly: ride along with him, then pull the empty hands to the far hip and turn away, eyes still on him.
// (He goes by on the passer's left. How the arms get there is the pose 'give', laid on while the back comes.)
const give = { hips: [0, 0.865, 0.04], turn: [19, 0, 0], spine: [17, 0, 0], look: [0, 1.1, 2.4], curl: [0.25, 0.25],
  L: { hand: [0.10, 1.13, 0.60], elbow: [0.9, -0.9, -0.2], fingers: [-0.05, 0.1, 1], palm: [-1, 0, 0], shrug: [0, 12] }, R: { hand: [-0.08, 1.11, 0.60], elbow: [-0.9, -0.9, -0.2], fingers: [0.05, 0.1, 1], palm: [1, 0, 0], shrug: [0, 12] } };
def('handoff', [
  [0, give],
  [0.12, { hips: [0.02, 0.86, 0.05], turn: [18, 20, 0], spine: [16, 22, 0], look: [2.2, 1.1, 2.4], curl: [0.15, 0.12], L: { hand: [0.26, 1.13, 0.52], fingers: [0.35, 0, 1] }, R: { hand: [0.10, 1.12, 0.60], fingers: [0.45, 0, 0.9], palm: [0.9, 0, -0.45] } }],
  [0.30, { hips: [-0.02, 0.89, 0], turn: [12, -14, 0], spine: [12, -16, 0], look: [4, 1.3, 2.5], curl: [0.4, 0.4], L: { hand: [0.02, 1.06, 0.27], in: 'body', elbow: [0.9, -0.4, 0], fingers: [-0.9, -0.3, 0.3], palm: [0, -0.3, -1], shrug: [0, 6] }, R: { hand: [-0.24, 1.01, 0.13], in: 'body', elbow: [-0.7, -0.2, -1], fingers: [0.2, -0.6, 0.8], palm: [1, 0, -0.2], shrug: [0, 0] } }],
  [0.60, { hips: [-0.02, 0.91, 0], turn: [10, -24, 0], spine: [9, -18, 0], look: [5, 1.4, 4], L: { hand: [0.05, 1.05, 0.25] }, R: { hand: [-0.25, 1.00, 0.08] } }],
  [0.90, { hips: [0, 0.915, 0], turn: [10, -8, 0], spine: [9, -6, 0], look: [2, 1.5, 8], curl: [0.35, 0.35], L: ARM.swingL, R: ARM.swingR }],
], { base: extend(READY, give), marks: { exchange: 0.01 }, ...upper(), blend: 0.08 });

// The pocket: near elbow up, far arm underneath, clamp on contact, then into one arm. (The quarterback stands on his left.)
const pocket = { hips: [0, 0.85, 0], turn: [21, 0, 0], spine: [15, 6, 0], look: [0, 1.25, 7], curl: [0.15, 0.15],
  L: { hand: [-0.09, 1.42, 0.29], in: 'chest', elbow: [1, 0.35, 0.35], fingers: [-1, 0, 0.1], palm: [0, -0.8, -0.6], shrug: [8, 10] },
  R: { hand: [0.03, 1.175, 0.27], in: 'chest', elbow: [-1, -0.7, 0], fingers: [1, 0.1, 0.1], palm: [0, 0.8, -0.6], shrug: [0, 8] } };
def('takeHandoff', [
  [0, pocket],
  [0.07, { curl: [0.5, 0.5], spine: [20, 2, 0], L: { hand: [-0.03, 1.36, 0.25] }, R: { hand: [0.0, 1.25, 0.24], fingers: [0.9, 0.5, 0.1], palm: [0.1, 0.4, -1] } }],
  [0.20, { spine: [22, 0, 0], L: { hand: [-0.02, 1.33, 0.255] }, R: { hand: [-0.05, 1.29, 0.225], fingers: [0.8, 0.6, 0.2], palm: [0.3, 0.2, -1] } }],
  [0.40, CARRY],
], { base: extend(READY, pocket), marks: { exchange: 0.02, tucked: 0.36 }, ...upper(), blend: 0.1 });

def('pitch', [
  [0, { L: ARM.holdL, R: ARM.holdR }],
  [0.14, { turn: [16, 26, 0], spine: [14, 20, 0], look: [5, 1.2, 3], L: { hand: [0.10, 1.12, 0.26], elbow: [1, -0.6, 0], fingers: [-0.2, -0.3, 1], palm: [-0.7, 0.6, 0.2] }, R: { hand: [-0.10, 1.10, 0.26], elbow: [-1, -0.6, 0], fingers: [0.2, -0.3, 1], palm: [0.7, 0.6, 0.2] } }],
  [0.24, { turn: [13, 38, 0], spine: [9, 30, 0], curl: [0.05, 0.05], L: { hand: [0.13, 1.30, 0.46], fingers: [-0.1, 0.4, 1], palm: [-0.4, 0.9, 0.2] }, R: { hand: [-0.10, 1.29, 0.46], fingers: [0.1, 0.4, 1], palm: [0.4, 0.9, 0.2] } }],
  [0.48, { turn: [14, 8, 0], spine: [11, 6, 0], look: [0, 1.5, 9], L: ARM.swingL, R: ARM.swingR }],
], { marks: { release: 0.23 }, ...upper(), blend: 0.09 });

// ---------------------------------------------------------------- catching
// Diamond hands away from the body, look it in, give with the ball, put it away.
const reach = (y, z, w = 0.075) => ({
  L: { hand: [w, y, z], in: 'chest', elbow: [1, -0.75, -0.1], fingers: [-0.35, 1, 0.25], palm: [-0.3, -0.15, 1], shrug: [6, 10] },
  R: { hand: [-w, y, z], in: 'chest', elbow: [-1, -0.75, -0.1], fingers: [0.35, 1, 0.25], palm: [0.3, -0.15, 1], shrug: [6, 10] },
});
def('catch', [
  [0, { hips: [0, 0.90, 0], turn: [10, 0, 0], spine: [6, 0, 0], look: [0, 1.75, 2.5], curl: [0.1, 0.1], ...reach(1.60, 0.40, 0.095) }],
  [0.12, { curl: [0.32, 0.32], ...reach(1.56, 0.39, 0.105), look: [0, 1.5, 0.9] }],
  [0.24, { spine: [14, -6, 0], look: [-0.2, 1.2, 0.8], ...reach(1.40, 0.24, 0.105) }],
  [0.45, { ...CARRY }],
], { marks: { contact: 0.12, tucked: 0.40 }, ...upper({ head: 0.8 }), blend: 0.12 });

def('jumpCatch', [
  [0, { hips: [0, 0.80, -0.02], turn: [22, 0, 0], spine: [12, 0, 0], look: [0, 3.0, 2.4], curl: [0.2, 0.2], L: { ...ARM.swingL, hand: [0.32, 1.20, -0.12] }, R: { ...ARM.swingR, hand: [-0.32, 1.20, -0.12] } }],
  [0.14, { hips: [0, 1.02, 0.02], turn: [2, 0, 0], spine: [-2, 0, 0], ...reach(1.88, 0.30, 0.12), FL: { heel: 48 }, FR: { heel: 52 } }],
  [0.24, { hips: [0, 1.20, 0.03], turn: [-2, 0, 0], spine: [-6, 0, 0], curl: [0.12, 0.12], ...reach(1.97, 0.20, 0.10), FL: { at: [0.13, 0.27, -0.06], heel: 58 }, FR: { at: [-0.13, 0.32, -0.16], heel: 64 } }],
  [0.36, { hips: [0, 1.285, 0.03], turn: [-3, 0, 0], spine: [-8, 0, 0], curl: [0.14, 0.14], ...reach(2.00, 0.18, 0.10), FL: { at: [0.13, 0.36, -0.10], heel: 58 }, FR: { at: [-0.13, 0.50, -0.30], heel: 70 } }],
  [0.46, { hips: [0, 1.225, 0.02], spine: [-3, 0, 0], FL: { at: [0.14, 0.27, 0.0], heel: 48 }, FR: { at: [-0.14, 0.34, -0.12], heel: 52 }, curl: [0.35, 0.35], ...reach(1.90, 0.24, 0.10), look: [0, 2.2, 0.7] }],
  [0.60, { hips: [0, 0.95, 0], turn: [8, 0, 0], spine: [14, -4, 0], look: [0, 1.4, 1.5], ...reach(1.42, 0.24, 0.105), FL: { at: [0.17, 0.12, 0.15], heel: 24 }, FR: { at: [-0.16, 0.12, 0.02], heel: 30 } }],
  [0.74, { ...CARRY, hips: [0, 0.80, 0], turn: [24, 0, 0], FL: { at: [0.18, 0.20], heel: 4 }, FR: { at: [-0.17, 0.07], heel: 8 } }],
  [0.90, CARRY],
], { marks: { launch: 0.12, contact: 0.36, land: 0.68 }, blend: 0.1, still: all, move: { ...all, legs: 0.95 }, legs: [[0, 0.5], [0.10, 1], [0.56, 1], [0.72, 0]] }); // he lands running

// ---- the other ways a ball arrives. Contact always 0.12 s in, like the plain catch.
const basket = (y, z, w = 0.075) => ({
  L: { hand: [w + 0.05, y, z], in: 'chest', elbow: [0.9, -1, -0.2], fingers: [-0.45, 0.25, 1], palm: [-0.35, 1, -0.1], shrug: [4, 10] },
  R: { hand: [-w - 0.05, y, z], in: 'chest', elbow: [-0.9, -1, -0.2], fingers: [0.45, 0.25, 1], palm: [0.35, 1, -0.1], shrug: [4, 10] },
});
// Running under it: head back, little fingers together, the ball drops in over the shoulder.
def('catchOver', [
  [0, { hips: [0, 0.90, 0], turn: [8, 0, 0], spine: [0, 6, 0], look: [0.5, 3.4, 0.7], curl: [0.12, 0.12], ...basket(1.56, 0.42) }],
  [0.12, { curl: [0.3, 0.3], look: [0.2, 2.3, 0.9], ...basket(1.53, 0.40) }],
  [0.26, { spine: [12, -4, 0], look: [-0.1, 1.3, 0.8], ...basket(1.40, 0.27) }],
  [0.50, { ...CARRY }],
], { marks: { contact: 0.12, tucked: 0.40 }, ...upper({ head: 0.9 }), blend: 0.12 });
// Off the shoe tops: bend at hip and knee, hands under the ball.
def('catchLow', [
  [0, { hips: [0, 0.74, -0.06], turn: [44, 0, 0], spine: [24, 0, 0], look: [0, 0.6, 1.2], curl: [0.1, 0.1], ...basket(1.13, 0.52, 0.05) }],
  [0.12, { hips: [0, 0.68, -0.08], turn: [50, 0, 0], spine: [27, 0, 0], curl: [0.32, 0.32], ...basket(1.08, 0.52, 0.05), look: [0, 0.4, 0.9] }],
  [0.28, { hips: [0, 0.76, -0.03], turn: [32, 0, 0], spine: [20, -4, 0], look: [0, 1.0, 1.6], ...basket(1.30, 0.27) }],
  [0.55, { ...CARRY }],
], { marks: { contact: 0.12, tucked: 0.44 }, still: all, move: { root: 0.75, pelvis: 0.7, chest: 0.95, head: 0.9, armL: 1, armR: 1, legs: 0.15 }, blend: 0.14 });
// One hand out to his left, the other arm balances; the ball sticks and is pulled in.
def('catchOne', [
  [0, { hips: [0.03, 0.90, 0], turn: [8, 8, -8], spine: [2, 14, -12], look: [2.2, 2.2, 2.2], curl: [0.05, 0.4],
    L: { hand: [0.62, 1.80, 0.22], in: 'chest', elbow: [0.8, -0.8, -0.2], fingers: [0.35, 1, 0.1], palm: [0.1, -0.2, 1], shrug: [18, 8] }, R: { hand: [-0.42, 1.22, -0.10], in: 'chest', elbow: [-0.9, 0, -0.8], fingers: [-0.3, -0.5, 0.8], palm: [0.3, -1, 0] } }],
  [0.12, { curl: [0.42, 0.4], look: [1.4, 1.8, 1.2], L: { hand: [0.61, 1.78, 0.20], fingers: [0.2, 1, 0.3] } }],
  [0.28, { hips: [0, 0.90, 0], spine: [8, 4, -4], look: [0.3, 1.3, 0.8], curl: [0.5, 0.25], L: { hand: [0.24, 1.46, 0.27], elbow: [1, -0.8, 0], fingers: [-0.5, 0.8, 0.4], palm: [-0.7, 0, -0.7], shrug: [4, 6] }, R: { hand: [-0.10, 1.32, 0.29], elbow: [-1, -0.7, 0], fingers: [0.7, 0.6, 0.2], palm: [0.4, 0.3, -1] } }],
  [0.55, { ...CARRY }],
], { marks: { contact: 0.12, tucked: 0.46 }, ...upper({ head: 0.9, pelvis: 0.4 }), blend: 0.13 });
// At the sideline, on his left: body out over the chalk, both toes dragged in the grass behind him.
def('catchToe', [
  [0, { hips: [0.10, 0.90, 0.10], turn: [20, 0, -10], spine: [8, 6, -10], look: [0.6, 1.9, 2.0], curl: [0.1, 0.1], ...reach(1.60, 0.44, 0.09), FL: { at: [0.08, 0.02], heel: 30 }, FR: { at: [-0.12, 0.10, -0.22], heel: 50 } }],
  [0.12, { hips: [0.16, 0.86, 0.20], turn: [30, 0, -14], spine: [8, 4, -12], curl: [0.32, 0.32], ...reach(1.56, 0.42, 0.10), FL: { at: [0.03, -0.18], yaw: 4, heel: 58, knee: [0.05, 0, 1] }, FR: { at: [-0.13, -0.24], yaw: -4, heel: 62, knee: [-0.05, 0, 1] } }],
  [0.34, { hips: [0.24, 0.76, 0.32], turn: [40, 0, -18], spine: [14, 0, -10], look: [0.4, 1.0, 1.6], ...reach(1.38, 0.24, 0.10), FL: { at: [0.0, -0.30], heel: 70 }, FR: { at: [-0.16, -0.34], heel: 72 } }],
  [0.50, { hips: [0.16, 0.80, 0.12], turn: [28, 0, -6], spine: [16, 0, -2], FL: { at: [0.22, 0.09, 0.24], heel: 14 }, FR: { at: [-0.10, -0.20], heel: 50 } }],
  [0.70, { ...CARRY }],
], { marks: { contact: 0.12, tucked: 0.40 }, still: all, move: { ...all, legs: 0.95 }, legs: [[0, 0.7], [0.08, 1], [0.40, 1], [0.66, 0]], blend: 0.12 });
// It went through his hands: a clap at nothing, then both hands to the helmet.
def('drop', [
  [0, { hips: [0, 0.90, 0], turn: [10, 0, 0], spine: [6, 0, 0], look: [0, 1.4, 1.2], curl: [0.4, 0.4], ...reach(1.54, 0.38, 0.06) }],
  [0.16, { spine: [16, 0, 0], look: [0, 0.6, 1.0], curl: [0.2, 0.2], ...reach(1.34, 0.34, 0.16) }],
  [0.42, { spine: [20, 0, 0], turn: [14, 0, 0], look: [0, 0.3, 1.4], L: { hand: [0.30, 1.24, 0.22], elbow: [1, -0.4, -0.4], fingers: [0, 0, 1], palm: [-0.4, 0.9, 0] }, R: { hand: [-0.30, 1.24, 0.22], elbow: [-1, -0.4, -0.4], fingers: [0, 0, 1], palm: [0.4, 0.9, 0] } }],
  [0.80, { hips: [0, 0.94, 0], turn: [6, 0, 0], spine: [2, 0, 0], look: null, head: [-16, 0, 0], curl: [0.3, 0.3], L: { hand: [0.17, 1.83, 0.10], elbow: [1, 0.3, 0.2], fingers: [-0.7, 0.8, -0.1], palm: [-0.8, -0.6, 0], shrug: [16, 0] }, R: { hand: [-0.17, 1.83, 0.10], elbow: [-1, 0.3, 0.2], fingers: [0.7, 0.8, -0.1], palm: [0.8, -0.6, 0], shrug: [16, 0] } }],
  [1.45, { spine: [8, 0, 0], head: [6, 0, 0] }],
  [1.8, READY],
], { marks: {}, ...upper({ head: 0.9 }), blend: 0.08 });

// Laid out: body stretched level, hands together under the ball, belly and thighs take the ground.
const laid = (y, pitch) => ({ hips: [0, y, 0], turn: [pitch, 0, 0], spine: [-12, 0, 0], look: null, head: [-34, 0, 0] });
const trail = (y, z = -0.96, w = 0.11) => ({ FL: { at: [w, y, z], yaw: 0, heel: 128, knee: [0.05, -1, 0.1] }, FR: { at: [-w, y + 0.03, z - 0.05], yaw: 0, heel: 132, knee: [-0.05, -1, 0.1] } });
const stretch = (z, w = 0.09) => ({
  L: { hand: [w, 1.72, z], in: 'chest', elbow: [1, 0, -0.4], fingers: [-0.15, 1, 0.35], palm: [-0.35, -0.3, 1], shrug: [16, 6] },
  R: { hand: [-w, 1.72, z], in: 'chest', elbow: [-1, 0, -0.4], fingers: [0.15, 1, 0.35], palm: [0.35, -0.3, 1], shrug: [16, 6] },
});
def('diveCatch', [
  [0, { hips: [0, 0.78, 0.04], turn: [42, 0, 0], spine: [16, 0, 0], look: [0, 1.0, 4], ...reach(1.55, 0.38, 0.1), FL: { at: [0.13, 0.12], heel: 20 }, FR: { at: [-0.13, -0.38], heel: 55 } }],
  [0.14, { ...laid(0.72, 70), curl: [0.1, 0.1], ...stretch(0.36), FL: { at: [0.12, 0.22, -0.62], heel: 96, knee: [0.05, -0.8, 0.6] }, FR: { at: [-0.12, 0.10, -0.74], heel: 88, knee: [-0.05, -0.8, 0.6] } }],
  [0.30, { ...laid(0.50, 88), curl: [0.3, 0.3], ...stretch(0.34), ...trail(0.62) }],
  [0.44, { ...laid(0.20, 94), curl: [0.4, 0.4], ...stretch(0.24), ...trail(0.24) }],
  [0.62, { ...laid(0.155, 90), spine: [-7, 0, 0], ...trail(0.055, -1.0), L: { hand: [0.12, 1.52, 0.18], elbow: [1, 0, -0.1], fingers: [-0.7, 0.8, 0], palm: [-0.4, 0, -1] }, R: { hand: [-0.11, 1.50, 0.17], elbow: [-1, 0, -0.1], fingers: [0.7, 0.8, 0], palm: [0.4, 0, -1] } }],
  [0.95, {}],
], { marks: { launch: 0.10, contact: 0.26, land: 0.46 }, blend: 0.12, ends: 'down' });

def('swat', [
  [0, { hips: [0, 0.86, 0], turn: [14, -8, 0], spine: [4, -14, 3], look: [0, 2.2, 3], R: { hand: [-0.40, 1.62, -0.05], in: 'chest', elbow: [-1, -0.2, -0.3], fingers: [0, 1, 0], palm: [0.2, 0, 1], shrug: [12, 0] }, L: { hand: [0.30, 1.40, 0.22], elbow: [1, -0.4, 0], fingers: [0, 0.6, 1], palm: [-0.6, -0.5, 0.4] } }],
  [0.13, { hips: [0, 0.98, 0.02], turn: [4, 6, 2], spine: [0, 10, 8], curl: [0.3, 0.02], R: { hand: [-0.25, 2.02, 0.16], elbow: [-1, 0, 0], fingers: [0.05, 1, 0.25], palm: [0.1, -0.25, 1], shrug: [24, 8] }, FL: { heel: 24 }, FR: { heel: 34 } }],
  [0.24, { turn: [12, 14, 0], spine: [12, 22, 3], R: { hand: [-0.10, 1.70, 0.48], fingers: [0.2, 0.1, 1], palm: [0.2, -1, 0.1], shrug: [12, 14] } }],
  [0.36, { hips: [0, 0.89, 0], spine: [18, 18, 0], R: { hand: [-0.08, 1.30, 0.38], fingers: [0.4, -0.5, 0.8], palm: [-0.1, -0.7, -0.6], shrug: [0, 8] }, FL: { heel: 0 }, FR: { heel: 6 } }],
  [0.55, READY],
], { marks: { contact: 0.16 }, ...upper(), blend: 0.09 });

def('fairCatch', [
  [0, { L: ARM.swingL }], [0.18, { hips: [0, 0.95, 0], turn: [4, 0, 0], spine: [2, 0, 0], look: [0, 4, 5], curl: [0.35, 0.05], R: { hand: [-0.26, 2.03, 0.02], in: 'chest', elbow: [-1, 0, 0.2], fingers: [0.05, 1, 0], palm: [0, 0, 1], shrug: [22, 0] } }],
  [0.38, { R: { hand: [-0.12, 2.04, 0.02] } }], [0.58, { R: { hand: [-0.38, 1.99, 0.02] } }], [0.78, { R: { hand: [-0.12, 2.04, 0.02] } }], [0.98, { R: { hand: [-0.34, 2.0, 0.02] } }], [1.25, READY],
], { marks: { signal: 0.2 }, ...upper({ armL: 0.5 }), blend: 0.12 });

// ---------------------------------------------------------------- ball carrier
// Sells the wrong way with hips, shoulders and head over a foot planted far outside, sinks into it, then the whole leg drives him the other way.
def('jukeL', [
  [0, { hips: [-0.03, 0.80, 0] }],
  [0.10, { hips: [-0.13, 0.675, -0.01], turn: [30, -16, 15], spine: [16, -12, 13], look: [-2.4, 1.1, 6], L: { hand: [0.47, 1.30, 0.16], in: 'chest', elbow: [1, -0.2, -0.6], fingers: [0.5, 0, 1], palm: [-0.2, -1, 0.1] },
    FL: { at: [0.08, 0.09, -0.02], yaw: 4, heel: 34 }, FR: { at: [-0.50, 0.20], yaw: 12, heel: 0, roll: -8, knee: [-0.30, 0, 1] } }],
  [0.19, { hips: [-0.01, 0.665, 0.03], turn: [32, 0, -4], spine: [16, 4, -8], look: [1.6, 1.1, 6], L: { hand: [0.40, 1.22, 0.05] }, FL: { at: [0.32, 0.15, 0.14], yaw: 14, heel: 12, knee: [0.40, 0.2, 1] }, FR: { at: [-0.60, 0.17], roll: -14, heel: 6 } }],
  [0.29, { hips: [0.09, 0.755, 0.05], turn: [31, 10, -17], spine: [14, 8, -9], look: [2.4, 1.2, 6], L: { hand: [0.28, 1.18, -0.06] }, FL: { at: [0.50, 0.06, 0.24], yaw: 18, heel: -4, knee: [0.35, 0.1, 1] }, FR: { at: [-0.70, 0.04], heel: 46, roll: -6, knee: [-0.2, -0.2, 1] } }],
  [0.38, { hips: [0.06, 0.76, 0.03], turn: [28, 12, -10], spine: [14, 4, -4], FL: { at: [0.42, 0.16], heel: 0 }, FR: { at: [-0.50, 0.17, -0.26], heel: 80, knee: [-0.05, 0, 1] } }],
  [0.50, CARRY],
], { base: CARRY, marks: { plant: 0.10, push: 0.22 }, still: { ...all, armR: 0, armL: 0.9 }, move: { root: 0.95, pelvis: 0.9, chest: 0.9, head: 0.8, armL: 0.9, armR: 0, legs: 0.95 }, legs: [[0, 1], [0.30, 1], [0.46, 0]], blend: 0.07 });
// Both feet slam down wide, everything sinks, one hop sideways with the knees up, and he lands ready to go up the field.
def('jumpcutL', [
  [0, { hips: [0, 0.80, -0.03] }],
  [0.11, { hips: [-0.06, 0.62, -0.05], turn: [34, -6, 6], spine: [20, -4, 4], look: [-0.5, 1.0, 6], L: { hand: [0.46, 1.28, 0.10], in: 'chest', elbow: [1, -0.2, -0.6], fingers: [0.5, 0, 1], palm: [-0.2, -1, 0.1] },
    FL: { at: [0.24, 0.16], yaw: 12, heel: 0, knee: [0.35, 0, 1] }, FR: { at: [-0.42, 0.20], yaw: 6, heel: 0, roll: -6, knee: [-0.35, 0, 1] } }],
  [0.24, { hips: [0.02, 0.72, 0.02], turn: [28, 4, -13], spine: [15, 2, -8], look: [2, 1.2, 6], L: { hand: [0.42, 1.42, 0.20] }, FL: { at: [0.34, 0.08, 0.10], heel: 34 }, FR: { at: [-0.52, 0.08], heel: 40, roll: -6 } }],
  [0.36, { hips: [0.02, 0.86, 0.02], turn: [27, 8, -8], spine: [18, 2, -4], FL: { at: [0.30, 0.26, 0.22], heel: 20, knee: [0.3, 0.6, 1] }, FR: { at: [-0.20, 0.34, 0.02], heel: 44, knee: [-0.3, 0.5, 1] } }],
  [0.48, { hips: [-0.02, 0.70, 0], turn: [34, 4, 5], spine: [16, 0, 4], look: [0.4, 1.1, 7], L: { hand: [0.36, 1.24, 0.10] }, FL: { at: [0.42, 0.18], yaw: 6, heel: 0, knee: [0.3, 0, 1] }, FR: { at: [-0.14, 0.10, -0.02], heel: 44 } }],
  [0.62, CARRY],
], { base: CARRY, marks: { plant: 0.10, push: 0.24, land: 0.48 }, still: { ...all, armR: 0, armL: 0.9 }, move: { root: 0.95, pelvis: 0.9, chest: 0.9, head: 0.8, armL: 0.9, armR: 0, legs: 0.95 }, legs: [[0, 1], [0.48, 1], [0.60, 0]], blend: 0.07 });

// One foot stamped ahead as if he meant to stop, hips down, shoulders up; the other one answers, and he is gone again.
def('deadleg', [
  [0, { hips: [0, 0.83, 0] }],
  [0.09, { hips: [0.02, 0.735, -0.07], turn: [14, -10, 4], spine: [12, -6, 3], look: [-0.8, 1.3, 7], L: { hand: [0.44, 1.32, 0.14], in: 'chest', elbow: [1, -0.2, -0.6], fingers: [0.4, 0.1, 1], palm: [-0.2, -1, 0.1] }, FL: { at: [0.17, 0.34], heel: -3, knee: [0.2, 0, 1] }, FR: { at: [-0.15, 0.17, -0.06], heel: 46, knee: [-0.2, 0, 1] } }],
  [0.19, { hips: [-0.02, 0.745, -0.03], turn: [20, 8, -4], spine: [15, 5, -3], look: [0.5, 1.3, 7], FL: { at: [0.16, 0.20, 0.02], heel: 40 }, FR: { at: [-0.18, 0.28], heel: 0 } }],
  [0.30, { hips: [0, 0.80, 0.06], turn: [34, 0, 0], spine: [16, 0, 0], L: ARM.swingL, FL: { at: [0.13, 0.12, 0.36], heel: 6, knee: [0.1, 0.4, 1] }, FR: { at: [-0.16, -0.10], heel: 42 } }],
  [0.46, CARRY],
], { base: CARRY, marks: { plant: 0.09 }, still: { ...all, armR: 0 }, move: { root: 0.95, pelvis: 0.9, chest: 0.9, head: 0.7, armL: 0.9, armR: 0, legs: 0.95 }, legs: [[0, 1], [0.22, 1], [0.38, 0]], blend: 0.07 });

// Ball covered by both arms, tight and low, his back thrown into the man; the runtime turns the whole man and keeps the feet stepping.
def('spinL', [
  [0, { L: ARM.coverL }], [0.10, { hips: [0, 0.755, 0], turn: [34, 0, 6], spine: [22, 14, 2], look: [2, 1.0, 4], L: ARM.coverL }], [0.30, { hips: [0, 0.74, -0.02], turn: [30, 0, 10], spine: [22, 22, 4], look: [4, 1.1, 3] }], [0.46, { hips: [0, 0.77, 0], turn: [34, 0, 4], spine: [18, 12, 0], look: [1, 1.2, 7] }], [0.6, CARRY],
], { base: extend(CARRY, { L: ARM.coverL }), marks: { turned: 0.32 }, still: { ...all, legs: 0, head: 0.5, armR: 0 }, move: { root: 0.9, pelvis: 0.75, chest: 1, head: 0.6, armL: 1, armR: 0, legs: 0 }, spin: 1, blend: 0.08 });

// Free arm shoots out with a locked elbow and an open palm, the whole body leans in behind it, the ball stays far away from him.
def('stiffarmL', [
  [0, { L: { hand: [0.27, 1.38, 0.14], in: 'chest', elbow: [1, -0.6, -0.6], fingers: [0, 0.9, 0.5], palm: [0.3, -0.2, 1] }, curl: [0.1, 0.45] }],
  [0.12, { hips: [0.03, 0.82, 0], turn: [24, 10, -7], spine: [14, 18, -9], look: [2.5, 1.3, 5], curl: [0, 0.45], L: { hand: [0.50, 1.66, 0.42], elbow: [0.8, -0.6, -0.3], fingers: [0.15, 1, 0.35], palm: [0.55, -0.35, 1], shrug: [6, 18] } }],
  [0.46, { L: { hand: [0.52, 1.62, 0.41] } }],
  [0.70, CARRY],
], { base: CARRY, marks: { contact: 0.14 }, still: { ...all, legs: 0.6, armR: 0 }, move: { root: 0.4, pelvis: 0.6, chest: 0.9, head: 0.7, armL: 1, armR: 0, legs: 0 }, blend: 0.08 });

// Pads down to the other man's belt, both arms over the ball, eyes up; then the legs lift all of it through his chest.
def('truck', [
  [0, { L: ARM.coverL }], [0.13, { hips: [0, 0.70, -0.02], turn: [50, 10, 0], spine: [24, -14, 5], look: [0, 0.9, 6], L: ARM.coverL, R: { ...ARM.tuckR, shrug: [6, 14] } }], [0.24, { hips: [0, 0.74, 0.06], turn: [46, 4, 0], spine: [12, -14, 4] }], [0.36, { hips: [0, 0.82, 0.05], turn: [34, 0, 0], spine: [12, -4, 0] }], [0.60, CARRY],
], { base: CARRY, marks: { contact: 0.18 }, still: { ...all, legs: 0.5, armR: 0 }, move: { root: 0.95, pelvis: 0.95, chest: 1, head: 0.8, armL: 1, armR: 0, legs: 0 }, blend: 0.09 });

// Off the left foot, lead knee to the chest, trail leg folded flat beside the hip, land running.
def('hurdle', [
  [0, { hips: [0, 0.93, 0], turn: [12, 0, 0], spine: [8, 0, 0], FL: { at: [0.09, 0.03, -0.24], heel: 52, knee: [0, 0, 1] }, FR: { at: [-0.12, 0.42, 0.20], heel: 15, knee: [-0.05, 0.5, 1] } }],
  [0.16, { hips: [0, 0.96, 0], turn: [16, 6, 0], spine: [20, -6, 0], look: [0, 0.9, 6], L: { hand: [0.36, 1.44, 0.34], in: 'chest', elbow: [1, 0.1, -0.2], fingers: [0.2, 0.2, 1], palm: [0, -1, 0] }, FR: { at: [-0.13, 0.67, 0.50], heel: 5, knee: [-0.1, 1, 1] }, FL: { at: [0.19, 0.46, -0.46], heel: 82, knee: [0.6, -0.5, 0.8] } }],
  [0.36, { hips: [0, 0.96, 0], turn: [18, 0, 0], spine: [20, 0, 0], FR: { at: [-0.13, 0.60, 0.56], heel: -6, knee: [-0.1, 0.8, 1] }, FL: { at: [0.28, 0.58, -0.26], heel: 74, roll: 0, knee: [1, 0.1, 0.8] } }],
  [0.55, { hips: [0, 0.95, 0], turn: [14, 0, 0], spine: [15, 0, 0], FR: { at: [-0.11, 0.16, 0.34], heel: -6, knee: [-0.05, 0.3, 1] }, FL: { at: [0.13, 0.50, 0.10], heel: 40, knee: [0.2, 0.5, 1] } }],
  [0.69, { hips: [0, 0.88, 0], turn: [15, 0, 0], FR: { at: [-0.09, 0.06], heel: 4, knee: [-0.05, 0, 1] }, FL: { at: [0.10, 0.44, 0.26], heel: 20 }, L: ARM.swingL }],
], { base: CARRY, marks: { launch: 0, peak: 0.35, land: 0.69 }, still: { ...all, armR: 0 }, move: { ...all, armR: 0, head: 0.6 }, blend: 0.1 });

def('dive', [
  [0, { hips: [0, 0.80, 0.02], turn: [38, 0, 0], spine: [14, 0, 0], look: [0, 0.9, 4], FL: { at: [0.12, 0.18], heel: 12 }, FR: { at: [-0.13, -0.40], heel: 52 } }],
  [0.14, { ...laid(0.74, 66), ...stretch(0.34), FL: { at: [0.12, 0.14, -0.62], heel: 92, knee: [0.05, -0.7, 0.7] }, FR: { at: [-0.12, 0.30, -0.70], heel: 100, knee: [-0.05, -0.7, 0.7] } }],
  [0.28, { ...laid(0.54, 84), ...stretch(0.28), ...trail(0.60) }],
  [0.42, { ...laid(0.20, 93), ...stretch(0.22), ...trail(0.24) }],
  [0.58, { ...laid(0.155, 90), spine: [-6, 0, 0], ...stretch(0.14, 0.12), ...trail(0.055, -1.0) }],
  [0.80, {}],
], { base: CARRY, marks: { launch: 0.10, land: 0.42 }, blend: 0.1, ends: 'down' });

// Feet first: lead leg out, other folded under, sits back onto his hip, ball high.
def('slide', [
  [0, { hips: [0, 0.80, 0], turn: [6, 0, 0], spine: [8, 0, 0], FL: { at: [0.11, 0.42], heel: -8 }, FR: { at: [-0.13, 0.05], heel: 20 } }],
  [0.20, { hips: [0, 0.45, 0], turn: [-20, -10, -8], spine: [18, 8, 0], look: [0, 1.3, 7], L: { hand: [0.40, 1.24, -0.06], in: 'chest', elbow: [1, 0, -0.8], fingers: [0.5, -0.7, 0.2], palm: [0, -0.7, -0.6] }, FL: { at: [0.12, 0.13, 0.76], heel: -38, knee: [0.1, 1, 0.5] }, FR: { at: [0.03, 0.10, 0.18], heel: 58, yaw: -50, knee: [-1, 0.5, 0.6] } }],
  [0.36, { hips: [0, 0.165, 0], turn: [-38, -14, -14], spine: [28, 8, 6], FL: { at: [0.12, 0.13, 0.86], heel: -58, knee: [0.1, 1, 0.3] }, FR: { at: [0.10, 0.09, 0.40], heel: 58, yaw: -70, knee: [-1, 0.4, 0.5] } }],
  [0.70, { turn: [-36, -10, -12], spine: [32, 6, 5] }],
], { base: CARRY, marks: { down: 0.34 }, still: { ...all, armR: 0 }, move: { ...all, armR: 0 }, blend: 0.12, ends: 'down' });

// ---------------------------------------------------------------- the trenches
const punch = (z, y = 1.43, w = 0.12) => ({ L: { hand: [w, y, z], in: 'chest', elbow: [0.8, -1, -0.3], fingers: [-0.1, 1, 0.35], palm: [-0.2, -0.2, 1], shrug: [0, 12] }, R: { hand: [-w, y, z], in: 'chest', elbow: [-0.8, -1, -0.3], fingers: [0.1, 1, 0.35], palm: [0.2, -0.2, 1], shrug: [0, 12] } });
const SET = extend(STANCES.two, { hips: [0, 0.80, 0], turn: [21, 0, 0], spine: [13, 0, 0], look: [0, 1.4, 8], curl: [0.2, 0.2], ...punch(0.24, 1.30, 0.14) });
// Kick, post, hands inside; sit into it.
def('passSet', [
  [0, {}], [0.18, { hips: [0, 0.785, 0], ...punch(0.18, 1.34, 0.15) }], [0.34, { spine: [10, 0, 0], ...punch(0.45, 1.64, 0.11), curl: [0.05, 0.05] }], [0.60, { ...punch(0.34, 1.50, 0.13), spine: [13, 0, 0] }],
], { base: SET, marks: { punch: 0.32 }, still: { ...all, legs: 0.7 }, move: { root: 0.8, pelvis: 0.8, chest: 0.9, head: 0.6, armL: 1, armR: 1, legs: 0 }, blend: 0.16 });
def('drive', [
  [0, { hips: [0, 0.75, 0], turn: [46, 0, 0], spine: [18, 0, 0], ...punch(0.12, 1.20, 0.2) }], [0.16, { hips: [0, 0.77, 0.04], turn: [40, 0, 0], spine: [6, 0, 0], ...punch(0.40, 1.76, 0.11), curl: [0.05, 0.05] }], [0.5, { hips: [0, 0.81, 0.02], turn: [35, 0, 0], ...punch(0.36, 1.66, 0.12), curl: [0.3, 0.3] }], [0.8, {}],
], { base: SET, marks: { contact: 0.14 }, still: { ...all, legs: 0 }, move: { root: 0.8, pelvis: 0.9, chest: 1, head: 0.7, armL: 1, armR: 1, legs: 0 }, blend: 0.12 });
def('cutblock', [
  [0, { hips: [0, 0.74, 0], turn: [48, 0, 0], spine: [20, 0, 0] }], [0.16, { hips: [0, 0.55, 0.04], turn: [70, 0, 12], spine: [6, 0, 8], ...stretch(0.24, 0.16), FL: { at: [0.16, -0.40], heel: 60 }, FR: { at: [-0.16, 0.10, -0.55], heel: 80 } }],
  [0.34, { ...laid(0.22, 90), ...stretch(0.18, 0.2), ...trail(0.16) }], [0.70, { ...laid(0.155, 90), ...trail(0.055, -1.0) }],
], { base: SET, marks: { contact: 0.18, down: 0.34 }, blend: 0.1, ends: 'down' });
// Club his arm across, get tall and thin, a long arm over the top like a swimmer's, that shoulder through first, hips after it.
def('swimL', [
  [0, {}],
  [0.09, { hips: [0.01, 0.82, 0], turn: [20, 8, 2], spine: [10, 14, 3], R: { hand: [-0.04, 1.40, 0.47], in: 'chest', elbow: [-1, -0.4, 0], fingers: [0.5, 0.3, 1], palm: [0.5, -0.9, 0], shrug: [0, 14] }, L: { hand: [0.42, 1.80, -0.06], in: 'chest', elbow: [1, 0.1, -0.5], fingers: [0.1, 1, 0], palm: [0, -0.2, 1], shrug: [16, -6] } }],
  [0.18, { hips: [-0.02, 0.91, 0.02], turn: [5, -8, 7], spine: [-4, -10, 9], R: { hand: [-0.12, 1.12, 0.38], palm: [0.3, -1, 0] }, L: { hand: [0.26, 2.05, 0.12], elbow: [1, 0.6, 0.1], fingers: [-0.1, 1, 0.3], palm: [-0.2, -0.3, 1], shrug: [28, 6] } }],
  [0.28, { hips: [-0.03, 0.91, 0.04], turn: [12, -24, 7], spine: [7, -26, 6], R: { hand: [-0.24, 1.12, 0.22] }, L: { hand: [0.08, 1.84, 0.45], elbow: [1, 0.8, 0.3], fingers: [-0.3, 0.1, 1], palm: [-0.2, -1, 0.2], shrug: [20, 18] } }],
  [0.38, { hips: [-0.01, 0.86, 0.04], turn: [24, -28, 0], spine: [16, -22, 0], R: { hand: [-0.30, 1.20, 0.08] }, L: { hand: [0.04, 1.32, 0.46], elbow: [1, 0.3, 0.3], fingers: [-0.4, -0.8, 0.6], palm: [-0.5, -0.3, -0.8], shrug: [2, 18] } }],
  [0.55, READY],
], { base: SET, marks: { slap: 0.09, over: 0.24 }, still: { ...all, legs: 0 }, move: { root: 0.8, pelvis: 0.8, chest: 1, head: 0.6, armL: 1, armR: 1, legs: 0 }, blend: 0.07 });
// Dip the near shoulder under him, fist from the hip up through his armpit to the sky, lean on him round the corner.
def('rip', [
  [0, {}],
  [0.08, { hips: [0, 0.73, 0], turn: [36, 12, -12], spine: [20, 16, -12], L: { hand: [0.27, 1.02, -0.06], in: 'chest', elbow: [0.6, -0.1, -1], fingers: [0, -0.7, 0.6], palm: [-1, 0, 0], shrug: [-4, -8] }, R: { hand: [-0.12, 1.34, 0.42], in: 'chest', elbow: [-1, -0.4, 0], fingers: [0.4, 0.4, 1], palm: [0.6, -0.7, 0.2] }, curl: [0.9, 0.3] }],
  [0.18, { hips: [0, 0.76, 0.04], turn: [34, -16, -11], spine: [14, -26, -11], L: { hand: [0.10, 1.64, 0.40], elbow: [1, -0.5, 0.7], fingers: [-0.2, 1, 0.1], palm: [-0.5, 0, -1], shrug: [14, 18] }, R: { hand: [-0.26, 1.22, 0.24] } }],
  [0.29, { hips: [0, 0.80, 0.04], turn: [26, -18, -8], spine: [8, -22, -9], L: { hand: [0.14, 1.93, 0.27], elbow: [1, 0.1, 0.8], fingers: [-0.1, 1, -0.1], palm: [-0.6, 0, -0.8], shrug: [24, 14] } }],
  [0.40, { turn: [24, -8, -3], spine: [12, -10, -3], L: { hand: [0.20, 1.62, 0.30], elbow: [1, -0.4, 0.4] } }], [0.55, READY],
], { base: SET, marks: { contact: 0.16 }, still: { ...all, legs: 0 }, move: { root: 0.8, pelvis: 0.85, chest: 1, head: 0.6, armL: 1, armR: 1, legs: 0 }, blend: 0.07 });
def('bull', [
  [0, { hips: [0, 0.74, 0], turn: [42, 0, 0], ...punch(0.16, 1.22, 0.16) }], [0.14, { hips: [0, 0.75, 0.04], turn: [45, 0, 0], spine: [2, 0, 0], ...punch(0.38, 1.82, 0.12), curl: [0.05, 0.05] }], [0.55, { ...punch(0.35, 1.76, 0.12), curl: [0.3, 0.3] }], [0.8, {}],
], { base: SET, marks: { contact: 0.13 }, still: { ...all, legs: 0 }, move: { root: 0.9, pelvis: 1, chest: 1, head: 0.8, armL: 1, armR: 1, legs: 0 }, blend: 0.1 });

// ---------------------------------------------------------------- tackling
const wrap = (z, w, y = 1.54) => ({ L: { hand: [w, y, z], in: 'chest', elbow: [1, -0.3, 0], fingers: [-0.7, 0.1, 0.75], palm: [-0.8, 0, -0.7], shrug: [2, 14] }, R: { hand: [-w, y, z], in: 'chest', elbow: [-1, -0.3, 0], fingers: [0.7, 0.1, 0.75], palm: [0.8, 0, -0.7], shrug: [2, 14] } });
// Near foot, near shoulder, eyes up, arms shoot and clamp, hips roll through.
def('tackle', [
  [0, { hips: [0, 0.80, 0], turn: [28, 0, 0], spine: [16, 0, 0], look: [0, 1.2, 4], curl: [0.1, 0.1], L: { hand: [0.33, 1.18, 0.10], in: 'chest', elbow: [1, -0.3, -0.7], fingers: [0, 0, 1], palm: [-0.6, 0.6, 0] }, R: { hand: [-0.33, 1.18, 0.10], in: 'chest', elbow: [-1, -0.3, -0.7], fingers: [0, 0, 1], palm: [0.6, 0.6, 0] } }],
  [0.13, { hips: [0, 0.75, 0.05], turn: [36, 8, 0], spine: [12, 4, 0], ...wrap(0.44, 0.24), FL: { at: [0.17, 0.42], heel: 4 }, FR: { at: [-0.17, -0.14], heel: 34 } }],
  [0.26, { hips: [0, 0.81, 0.10], turn: [28, 6, 0], spine: [10, 0, 0], ...wrap(0.36, 0.05), curl: [0.6, 0.6] }],
  [0.60, { hips: [0, 0.74, 0.08], turn: [38, 0, 0] }],
], { marks: { contact: 0.14, wrap: 0.24 }, still: all, move: { root: 0.9, pelvis: 1, chest: 1, head: 1, armL: 1, armR: 1, legs: 0.15 }, blend: 0.09 });
def('hitstick', [
  [0, { hips: [0, 0.76, -0.02], turn: [34, -10, 0], spine: [18, -10, 0], look: [0, 1.3, 4], L: { hand: [0.30, 1.16, 0.02], in: 'chest', elbow: [1, 0, -1], fingers: [0, 0, 1], palm: [-1, 0, 0] }, R: { hand: [-0.30, 1.16, 0.02], in: 'chest', elbow: [-1, 0, -1], fingers: [0, 0, 1], palm: [1, 0, 0] }, curl: [0.6, 0.6] }],
  [0.12, { hips: [0, 0.80, 0.08], turn: [30, 14, 0], spine: [16, 16, 0], ...wrap(0.32, 0.17), curl: [0.5, 0.5], FL: { at: [0.16, 0.44], heel: 5 }, FR: { at: [-0.15, -0.20], heel: 46 } }],
  [0.24, { hips: [0, 0.86, 0.12], turn: [24, 14, 0], spine: [6, 14, 0], ...wrap(0.42, 0.13) }],
  [0.60, { hips: [0, 0.83, 0.04], turn: [22, 4, 0], spine: [14, 4, 0], L: ARM.swingL, R: ARM.swingR, FL: { at: [0.17, 0.28] }, FR: { at: [-0.17, 0.02], heel: 10 } }],
], { marks: { contact: 0.13 }, still: all, move: { root: 0.9, pelvis: 1, chest: 1, head: 1, armL: 1, armR: 1, legs: 0.2 }, blend: 0.08 });
def('tackleDive', [
  [0, { hips: [0, 0.74, 0.02], turn: [44, 0, 0], spine: [12, 0, 0], look: [0, 0.8, 3.5], FL: { at: [0.14, 0.15], heel: 16 }, FR: { at: [-0.14, -0.40], heel: 52 } }],
  [0.13, { ...laid(0.62, 68), ...wrap(0.26, 0.24, 1.96), curl: [0.05, 0.05], FL: { at: [0.13, 0.12, -0.60], heel: 90, knee: [0.05, -0.7, 0.7] }, FR: { at: [-0.13, 0.28, -0.66], heel: 98, knee: [-0.05, -0.7, 0.7] } }],
  [0.26, { ...laid(0.44, 84), ...wrap(0.26, 0.10, 1.96), curl: [0.6, 0.6], ...trail(0.46) }],
  [0.40, { ...laid(0.19, 92), ...wrap(0.17, 0.08, 1.92), ...trail(0.22) }], [0.56, { ...laid(0.155, 90), L: { hand: [0.12, 1.86, 0.13] }, R: { hand: [-0.12, 1.85, 0.13] }, ...trail(0.055, -1.0) }], [0.85, {}],
], { marks: { launch: 0.09, contact: 0.24, land: 0.40 }, blend: 0.1, ends: 'down' });

// Knocked off balance: chest falls ahead of the hips, long catching steps, arms out for balance, then he gathers.
def('stumble', [
  [0, {}],
  [0.16, { hips: [0.02, 0.78, 0.02], turn: [44, 10, 9], spine: [18, 8, 7], look: [0, 0.8, 4], curl: [0.1, 0.1], L: { hand: [0.50, 1.36, 0.20], in: 'chest', elbow: [0.6, 0.1, -1], fingers: [0.5, -0.1, 0.8], palm: [0.1, -1, 0.1] }, R: { hand: [-0.34, 1.16, 0.40], in: 'chest', elbow: [-1, -0.2, -0.4], fingers: [0.1, -0.4, 1], palm: [0.2, -1, 0.1] } }],
  [0.36, { hips: [-0.02, 0.72, 0], turn: [52, -8, -8], spine: [14, -12, -6], L: { hand: [0.38, 1.20, 0.34] }, R: { hand: [-0.52, 1.40, 0.12], elbow: [-0.6, 0.1, -1], fingers: [-0.5, -0.1, 0.8] } }],
  [0.58, { hips: [0, 0.80, 0], turn: [32, 0, 0], spine: [16, 0, 0], look: [0, 1.3, 7], L: { hand: [0.34, 1.20, 0.18] }, R: { hand: [-0.36, 1.22, 0.16] } }],
  [0.80, READY],
], { marks: { low: 0.36 }, still: { ...all, legs: 0.3 }, move: { root: 0.9, pelvis: 0.9, chest: 1, head: 1, armL: 0.9, armR: 0.9, legs: 0 }, blend: 0.1 });

// ---------------------------------------------------------------- the ground
const PRONE = extend(READY, { ...laid(0.15, 90), spine: [-4, 0, 0], head: [-12, 18, 0], ...trail(0.055, -1.0), curl: [0.25, 0.25],
  L: { hand: [0.36, 1.56, 0.11], in: 'chest', elbow: [1, -0.6, 0.1], fingers: [-0.3, 1, 0], palm: [0, 0, 1], shrug: [4, 0] }, R: { hand: [-0.36, 1.56, 0.11], in: 'chest', elbow: [-1, -0.6, 0.1], fingers: [0.3, 1, 0], palm: [0, 0, 1], shrug: [4, 0] } });
const SUPINE = extend(READY, { hips: [0, 0.135, 0], turn: [-88, 0, 0], spine: [8, 0, 0], look: null, head: [16, 0, 0], curl: [0.3, 0.3],
  L: { hand: [0.40, 1.16, 0.0], in: 'chest', elbow: [1, 0, -0.5], fingers: [0.3, -1, 0], palm: [0, 0.1, -1] }, R: { hand: [-0.40, 1.16, 0.0], in: 'chest', elbow: [-1, 0, -0.5], fingers: [-0.3, -1, 0], palm: [0, 0.1, -1] },
  FL: { at: [0.17, 0.13, 0.86], yaw: 14, heel: -72, knee: [0.2, 1, 0.1] }, FR: { at: [-0.13, 0.045, 0.52], yaw: -10, heel: -12, knee: [-0.15, 1, 0.1] } });
const plantHands = (y, z, w = 0.25) => ({ L: { hand: [w, y, z], in: 'body', elbow: [0.9, 0.2, -0.9], fingers: [0.05, -0.35, 1], palm: [0, -1, -0.3], shrug: [0, 6] }, R: { hand: [-w, y, z], in: 'body', elbow: [-0.9, 0.2, -0.9], fingers: [-0.05, -0.35, 1], palm: [0, -1, -0.3], shrug: [0, 6] } });
// Somebody pulls him up: from his belly he pushes himself up to a knee first, from his back he sits up and gives his hand. (Whoever gets up by himself does it as in tools/motion/rises.mjs.)
def('pulledFront', [
  [0, PRONE],
  [0.18, { ...plantHands(0.10, 0.42, 0.28), curl: [0, 0], spine: [-14, 0, 0], head: [-24, 0, 0] }],
  [0.40, { hips: [0, 0.36, -0.10], turn: [72, 0, 0], spine: [-6, 0, 0], ...plantHands(0.10, 0.46), FL: { at: [0.13, 0.05, -0.62], heel: 84, knee: [0.1, -1, 0.5] }, FR: { at: [-0.14, 0.05, -0.60], heel: 80, knee: [-0.1, -1, 0.6] } }],
  [0.62, { hips: [0, 0.55, -0.02], turn: [62, 0, 0], spine: [12, 0, 0], ...plantHands(0.12, 0.48), FL: { at: [0.15, 0.03, 0.10], heel: 14, knee: [0.35, 0.4, 1] }, FR: { at: [-0.14, 0.03, -0.42], heel: 66, knee: [-0.1, -0.6, 1] } }],
  [0.82, { hips: [0, 0.68, 0.02], turn: [48, 0, 0], spine: [18, 0, 0], head: [-26, 0, 0], curl: [0.2, 0.2], L: { hand: [0.24, 0.62, 0.40], elbow: [1, 0, -0.6], fingers: [-0.1, -0.6, 0.8] }, R: { hand: [-0.27, 0.36, 0.46], elbow: [-1, 0, -0.6] }, FL: { at: [0.15, 0.13], heel: 4, knee: [0.25, 0, 1] }, FR: { at: [-0.15, 0.03, -0.28], heel: 48, knee: [-0.1, 0, 1] } }],
  [1.15, { ...READY, look: null, head: [-14, 0, 0], L: { ...ARM.swingL, hand: [0.27, 0.93, 0.27], in: 'body' }, R: { ...ARM.swingR, hand: [-0.27, 0.93, 0.27], in: 'body' } }],
], { base: PRONE, marks: { push: 0.18, up: 0.95 }, blend: 0.25 });
def('pulledBack', [
  [0, SUPINE],
  [0.24, { hips: [0, 0.13, 0], turn: [-52, 0, 0], spine: [36, 0, 0], head: [8, 0, 0], L: { hand: [0.32, 1.22, 0.34], elbow: [1, -0.4, -0.4], fingers: [-0.1, -0.1, 1], palm: [-0.8, -0.4, 0] }, R: { hand: [-0.36, 0.115, -0.24], in: 'body', elbow: [-0.7, 0.3, -1], fingers: [-0.7, -0.2, -0.6], palm: [0, -1, 0] },
    FL: { at: [0.17, 0.03, 0.55], heel: 0, knee: [0.2, 1, 0.2] }, FR: { at: [-0.18, 0.05, 0.42], heel: 6, knee: [-0.3, 1, 0.3] } }],
  [0.46, { hips: [0, 0.27, 0.05], turn: [-14, -14, -8], spine: [44, -8, -6], look: null, head: [0, 0, 0], L: { hand: [0.24, 1.18, 0.48] }, R: { hand: [-0.42, 0.115, -0.16] }, FL: { at: [0.16, 0.03, 0.42], heel: 0 }, FR: { at: [-0.20, 0.04, 0.13], heel: 34, knee: [-0.8, 0.7, 1] } }],
  [0.70, { hips: [0, 0.52, 0.10], turn: [30, -10, -4], spine: [34, -4, -2], head: [-22, 0, 0], L: { hand: [0.26, 1.12, 0.40] }, R: { hand: [-0.40, 0.42, 0.10], elbow: [-1, 0.2, -0.6], fingers: [-0.2, -1, 0.2], palm: [0.5, 0, -1] }, FL: { at: [0.16, 0.03, 0.32], knee: [0.3, 0.2, 1] }, FR: { at: [-0.16, 0.03, -0.02], heel: 44, knee: [-0.5, 0.5, 1] } }],
  [0.92, { hips: [0, 0.74, 0.05], turn: [34, -2, 0], spine: [20, 0, 0], R: { hand: [-0.28, 0.72, 0.28], elbow: [-1, 0, -0.7], fingers: [0, -0.5, 1], palm: [0.8, -0.4, 0] }, L: { hand: [0.26, 1.16, 0.24] }, FL: { at: [0.16, 0.24] }, FR: { at: [-0.16, 0.0], heel: 22 } }],
  [1.20, { ...READY, look: null, head: [-14, 0, 0], L: { ...ARM.swingL, hand: [0.27, 1.22, 0.16] }, R: { ...ARM.swingR, hand: [-0.27, 0.93, 0.27], in: 'body' } }],
], { base: SUPINE, marks: { sit: 0.24, up: 1.0 }, blend: 0.25 });
// Falls for men who are simply put down by the rules rather than by the physical bodies.
def('fallFront', [
  [0, { hips: [0, 0.80, 0], turn: [34, 0, 0], spine: [16, 0, 0], look: null, head: [-16, 0, 0] }],
  [0.20, { hips: [0, 0.52, 0], turn: [58, 0, 4], spine: [8, 0, 0], head: [-24, 0, 0], L: { hand: [0.33, 1.46, 0.36], in: 'chest', elbow: [1, 0, -0.2], fingers: [0, 0.9, 0.5], palm: [0, -0.3, 1] }, FL: { at: [0.14, 0.05, -0.34], heel: 64, knee: [0.1, -0.7, 1] }, FR: { at: [-0.14, 0.05, -0.52], heel: 78, knee: [-0.1, -0.7, 1] } }],
  [0.40, { ...PRONE, hips: [0, 0.19, 0], turn: [86, 0, 3], R: ARM.tuckR, ...trail(0.14, -0.95) }], [0.58, { ...PRONE, R: ARM.tuckR }], [0.8, {}],
], { base: CARRY, still: { ...all, armR: 1 }, move: { ...all }, blend: 0.14, ends: 'down', marks: { land: 0.40 } });
def('fallBack', [
  [0, { hips: [0, 0.80, 0], turn: [-6, 0, 0], spine: [18, 0, 0], look: null, head: [10, 0, 0] }],
  [0.20, { hips: [0, 0.46, -0.02], turn: [-30, 0, 0], spine: [30, 0, 0], head: [18, 0, 0], L: { hand: [0.44, 1.28, 0.20], in: 'chest', elbow: [1, 0, -0.5], fingers: [0.5, 0, 0.8], palm: [0, -1, 0] }, R: { hand: [-0.44, 1.28, 0.20], in: 'chest', elbow: [-1, 0, -0.5], fingers: [-0.5, 0, 0.8], palm: [0, -1, 0] }, FL: { at: [0.17, 0.05, 0.46], heel: -10, knee: [0.2, 0.6, 1] }, FR: { at: [-0.16, 0.04, 0.36], heel: 0, knee: [-0.2, 0.6, 1] } }],
  [0.40, { ...SUPINE, hips: [0, 0.17, 0], turn: [-74, 0, 0], spine: [24, 0, 0], head: [24, 0, 0], FL: { at: [0.18, 0.30, 0.74], heel: -50 } }], [0.62, SUPINE], [0.8, {}],
], { still: all, move: all, blend: 0.14, ends: 'down', marks: { land: 0.40 } });

// ---------------------------------------------------------------- kicking (right-footed). He comes in at four metres a second and the turf goes by under the standing foot:
// the last step is long and lands on the heel beside the ball, the hips open, then everything whips round and the leg goes up as high as it can.
def('kick', [
  [0, { hips: [0, 0.90, 0.02], turn: [13, -4, 0], spine: [12, 4, 0], look: [0, 0.1, 1.4], FL: { at: [0.10, 0.36, -0.42], heel: 74, knee: [0.1, 0, 1] }, FR: { at: [-0.10, 0.12], heel: 2 }, L: { hand: [0.42, 1.12, -0.04], in: 'chest', elbow: [0.8, 0, -1], fingers: [0.3, -0.5, 0.8], palm: [-0.6, -0.6, 0.2] }, R: { hand: [-0.30, 1.20, 0.30], in: 'chest', elbow: [-0.8, -0.3, -0.7], fingers: [0.1, 0.2, 1], palm: [1, 0, 0] } }],
  [0.13, { hips: [0, 0.89, 0.02], turn: [6, -14, -3], spine: [10, 10, 0], look: [0, 0.1, 1.0], FL: { at: [0.11, 0.24, 0.30], heel: 14, knee: [0.1, 0.2, 1] }, FR: { at: [-0.11, 0.05, -0.40], heel: 48 }, L: { hand: [0.60, 1.40, 0.12], elbow: [0.5, -0.6, -0.6], fingers: [0.9, 0.2, 0.4], palm: [0, -1, 0.3] }, R: { hand: [-0.42, 1.10, -0.14], elbow: [-0.6, 0, -1], fingers: [-0.3, -0.8, 0.1], palm: [0.9, 0, 0.3] } }],
  [0.22, { hips: [0, 0.87, 0.0], turn: [-4, -28, -8], spine: [6, 22, -2], look: [0, 0.1, 0.8], FL: { at: [0.14, 0.12, 0.60], heel: -14, knee: [0.1, 0.1, 1] }, FR: { at: [-0.24, 0.34, -0.66], yaw: -16, heel: 96, knee: [-0.3, -0.2, 1] }, L: { hand: [0.66, 1.54, 0.10] }, R: { hand: [-0.50, 1.14, -0.30] } }],
  [0.29, { hips: [0, 0.85, 0.0], turn: [-9, -36, -12], spine: [4, 30, -4], look: [0, 0.1, 0.7], FL: { at: [0.15, 0.56], yaw: 4, heel: -8, knee: [0.05, 0, 1] }, FR: { at: [-0.30, 0.60, -0.60], yaw: -24, heel: 112, knee: [-0.45, -0.2, 1] }, L: { hand: [0.67, 1.56, 0.06] }, R: { hand: [-0.52, 1.16, -0.32] } }],
  [0.36, { hips: [0, 0.86, 0.02], turn: [-6, -14, -14], spine: [14, 10, -4], look: [0, 0.1, 0.6], FL: { at: [0.15, 0.36], heel: 0 }, FR: { at: [-0.22, 0.34, -0.26], yaw: -28, heel: 84, knee: [-0.3, 0.1, 1] }, L: { hand: [0.60, 1.46, 0.28] }, R: { hand: [-0.52, 1.20, -0.30] } }],
  [0.42, { hips: [0, 0.88, 0.02], turn: [-6, 6, -13], spine: [22, -8, -2], look: [0, 0.1, 0.6], FL: { at: [0.15, 0.22], heel: 8 }, FR: { at: [-0.05, 0.11, 0.36], yaw: -26, heel: 40, knee: [-0.1, 0.2, 1] }, L: { hand: [0.44, 1.34, 0.42], fingers: [0.2, 0.1, 1], palm: [-0.4, -1, 0] }, R: { hand: [-0.54, 1.26, -0.22] } }],
  [0.52, { hips: [0, 0.96, 0.04], turn: [-16, 24, -8], spine: [36, -22, 0], look: [0, 0.5, 4], FL: { at: [0.13, 0.05, 0.00], heel: 36 }, FR: { at: [0.02, 0.98, 1.00], yaw: -8, heel: 10, knee: [0, 1, 0.4] }, L: { hand: [0.20, 1.24, 0.46] }, R: { hand: [-0.58, 1.38, -0.06] } }],
  [0.62, { hips: [0, 1.0, 0.04], turn: [-20, 32, -4], spine: [44, -28, 0], look: [0, 2.0, 9], FL: { at: [0.12, 0.16, -0.10], heel: 50 }, FR: { at: [0.10, 1.34, 0.86], yaw: 0, heel: -6, knee: [0, 1, 0.2] }, L: { hand: [0.10, 1.16, 0.42] }, R: { hand: [-0.58, 1.44, 0.04] } }],
  [0.76, { hips: [0, 0.93, 0.02], turn: [2, 18, 0], spine: [18, -12, 0], look: [0, 3.0, 14], FL: { at: [0.11, 0.10], heel: 6 }, FR: { at: [0.02, 0.62, 0.66], heel: 6, knee: [0, 0.8, 1] }, L: ARM.swingL, R: ARM.swingR }],
  [0.95, { ...READY, look: [0, 4, 20], hips: [0, 0.93, 0.04], FL: { at: [0.12, 0.05, -0.22], heel: 40 }, FR: { at: [-0.12, 0.26], heel: 0 } }],
], { base: STANCES.kicker, marks: { plant: 0.29, contact: 0.42 }, blend: 0.12 });
def('punt', [
  [0, { ...STANCES.punter, curl: [0.3, 0.3], L: { hand: [0.07, 1.14, 0.38] }, R: { hand: [-0.09, 1.13, 0.38] } }],
  [0.22, { hips: [0, 0.92, 0.02], turn: [10, 0, 0], FR: { at: [-0.12, 0.36], heel: 0 }, FL: { at: [0.12, 0.05, -0.16], heel: 38 }, R: { hand: [-0.10, 1.06, 0.44], in: 'body', fingers: [0, -0.1, 1], palm: [0.3, 1, 0] }, L: { hand: [0.14, 1.12, 0.36] } }],
  [0.40, { hips: [0, 0.90, 0.04], turn: [4, -14, 0], spine: [12, 8, 0], look: [0, 0.8, 0.8], curl: [0.2, 0.05], FL: { at: [0.10, 0.32], heel: -4 }, FR: { at: [-0.14, 0.34, -0.58], heel: 86, knee: [-0.1, -0.2, 1] }, R: { hand: [-0.12, 0.98, 0.52] }, L: { hand: [0.44, 1.18, 0.26], in: 'body', elbow: [1, 0, -0.6], fingers: [0.5, 0.2, 1], palm: [0, -1, 0] } }],
  [0.52, { hips: [0, 0.93, 0.10], turn: [-6, 4, 0], spine: [20, -4, 0], FL: { at: [0.10, 0.26], heel: 12 }, FR: { at: [-0.04, 0.46, 0.66], heel: 44, knee: [0, 0.6, 1] }, R: { hand: [-0.40, 1.02, 0.18], elbow: [-1, 0, -0.6] } }],
  [0.66, { hips: [0, 1.0, 0.16], turn: [-26, 14, 0], spine: [44, -12, 0], look: [0, 2.2, 6], FL: { at: [0.10, 0.07, 0.22], heel: 46 }, FR: { at: [0.02, 1.36, 0.74], heel: -20, knee: [0, 0.3, -0.4] }, L: { hand: [0.42, 1.34, 0.42] }, R: { hand: [-0.46, 1.14, 0.0] } }],
  [0.86, { hips: [0, 0.94, 0.14], turn: [6, 6, 0], spine: [18, -4, 0], FL: { at: [0.10, 0.22], heel: 14 }, FR: { at: [-0.08, 0.40, 0.60], heel: 4, knee: [0, 0.6, 1] } }],
  [1.10, { ...READY, look: [0, 7, 20], hips: [0, 0.94, 0.06], FL: { at: [0.12, 0.06], heel: 16 }, FR: { at: [-0.12, 0.42], heel: 0 } }],
], { base: STANCES.punter, marks: { drop: 0.42, contact: 0.54 }, blend: 0.12 });
// Catch it back at the shoulder, put the point down, spin the laces, finger on top.
def('hold', [
  [0, STANCES.holder],
  [0.14, { L: { hand: [-0.30, 0.66, 0.44], elbow: [0.4, -0.8, 0.2], fingers: [-1, 0.2, 0.2], palm: [-0.2, -0.2, 1] } }],
  [0.34, { look: [0, 0.1, 0.7], spine: [36, -4, 0], curl: [0.1, 0.25], L: { hand: [0.06, 0.40, 0.50], elbow: [1, 0.2, 0], fingers: [-0.3, -0.9, 0.2], palm: [-0.7, -0.2, 0] }, R: { hand: [-0.13, 0.30, 0.46], elbow: [-1, 0.1, -0.4], fingers: [0.4, -0.7, 0.4], palm: [1, 0, 0.1] } }],
  [0.60, { R: { hand: [-0.30, 0.36, 0.34], elbow: [-1, 0.1, -0.4], fingers: [0, -0.6, 0.8], palm: [0.8, -0.4, 0] } }],
  [1.40, {}],
], { base: STANCES.holder, marks: { catch: 0.12, down: 0.36 }, blend: 0.12, ends: 'hold' });

// ---------------------------------------------------------------- after the whistle
const arms = (l, r) => ({ L: { in: 'chest', ...l }, R: { in: 'chest', ...r } });
const STAND = extend(STANCES.official, {});
def('signalTD', [
  [0, {}], [0.28, { curl: [0, 0], hips: [0, 0.99, 0], turn: [0, 0, 0], spine: [-2, 0, 0], ...arms({ hand: [0.205, 2.12, 0.02], elbow: [1, 0, 0.3], fingers: [0, 1, 0], palm: [-1, 0, 0], shrug: [22, 0] }, { hand: [-0.205, 2.12, 0.02], elbow: [-1, 0, 0.3], fingers: [0, 1, 0], palm: [1, 0, 0], shrug: [22, 0] }) }],
  [1.55, {}], [1.9, STAND],
], { base: STAND, marks: { up: 0.28 }, ...upper(), blend: 0.15 });
def('signalFirst', [
  [0, {}], [0.22, { curl: [0.35, 0], R: { hand: [-0.27, 1.45, 0.18], in: 'chest', elbow: [-1, -0.6, -0.6], fingers: [0.1, 0.4, 1], palm: [0.8, -0.4, 0] } }],
  [0.42, { turn: [6, 6, 0], spine: [4, 8, 0], R: { hand: [-0.22, 1.53, 0.53], elbow: [-0.6, -1, 0], fingers: [0, 0.05, 1], palm: [1, 0, 0], shrug: [4, 10] } }], [1.4, {}], [1.8, STAND],
], { base: STAND, marks: { point: 0.42 }, ...upper({ armL: 0.4 }), blend: 0.15 });
// The whistle: one arm straight up while he already runs in to mark the spot. And the flag: a hand to the belt, thrown high and away.
def('signalDead', [
  [0, {}], [0.15, { curl: [0.3, 0.1], R: { hand: [-0.33, 1.66, 0.24], in: 'chest', elbow: [-1, -0.4, 0.1], fingers: [0.1, 1, 0.1], palm: [0.4, 0, 1], shrug: [10, 0] } }],
  [0.30, { curl: [0.3, 0], turn: [-1, 0, 2], spine: [-3, 0, 3], R: { hand: [-0.17, 2.12, 0.03], elbow: [-1, 0, 0.3], fingers: [0, 1, 0], palm: [0.2, 0, 1], shrug: [24, 0] } }], [1.20, {}], [1.6, STAND],
], { base: STAND, marks: { up: 0.30 }, ...upper({ armL: 0, root: 0, pelvis: 0, head: 0.2, chest: 0.4 }), blend: 0.12 });
def('throwFlag', [
  [0, {}], [0.13, { curl: [0.3, 0.8], turn: [4, -10, 3], spine: [10, -10, 3], R: { hand: [-0.21, 1.02, 0.08], in: 'body', elbow: [-1, 0.2, -0.6], fingers: [0.2, -0.8, 0.4], palm: [1, 0, 0] } }],
  [0.25, { curl: [0.3, 0.9], turn: [0, -22, 2], spine: [-4, -20, 4], R: { hand: [-0.46, 1.36, -0.24], in: 'chest', elbow: [-1, 0, -0.6], fingers: [-0.2, 0.7, -0.4], palm: [0.4, 0, 1], shrug: [6, -10] } }],
  [0.38, { curl: [0.3, 0.2], turn: [6, 10, 0], spine: [8, 16, -2], R: { hand: [-0.30, 1.86, 0.40], elbow: [-1, -0.2, 0], fingers: [0, 0.6, 1], palm: [0, -1, 0.5], shrug: [12, 14] } }],
  [0.55, { curl: [0.3, 0], turn: [8, 14, 0], spine: [10, 18, -2], R: { hand: [-0.10, 1.52, 0.60], elbow: [-0.8, -0.6, 0], fingers: [0, -0.1, 1], palm: [0, -1, 0], shrug: [4, 16] } }], [0.95, STAND],
], { base: STAND, marks: { release: 0.38 }, ...upper({ armL: 0.3, root: 0, pelvis: 0.3 }), blend: 0.12 });
const washL = (x) => ({ hand: [x, 1.27, 0.42], elbow: [1, -0.4, -0.2], fingers: [-0.35, 0, 1], palm: [0, -1, 0] }), washR = (x) => ({ hand: [x, 1.31, 0.44], elbow: [-1, -0.4, -0.2], fingers: [0.35, 0, 1], palm: [0, -1, 0] });
def('signalIncomplete', [
  [0, {}], [0.25, { curl: [0, 0], turn: [8, 0, 0], spine: [8, 0, 0], ...arms(washL(0.38), washR(-0.38)) }], [0.47, arms(washL(-0.09), washR(0.09))], [0.70, arms(washL(0.38), washR(-0.38))], [0.92, arms(washL(-0.09), washR(0.09))], [1.18, arms(washL(0.40), washR(-0.40))], [1.7, STAND],
], { base: STAND, marks: {}, ...upper(), blend: 0.15 });

// ---- joy. Every one of these has its first big picture within 0.35 seconds: the next play is never far away.
const FIST = { curl: [0.95, 0.95] }, WIDE = { FL: { at: [0.31, 0.12], yaw: 24, heel: 0, knee: [0.4, 0, 1] }, FR: { at: [-0.31, 0.06], yaw: -24, heel: 0, knee: [-0.4, 0, 1] } };
const both = (hand, elbow, fingers, palm, shrug = [0, 0]) => arms({ hand, elbow, fingers, palm, shrug }, { hand: [-hand[0], hand[1], hand[2]], elbow: [-elbow[0], elbow[1], elbow[2]], fingers: [-fingers[0], fingers[1], fingers[2]], palm: [-palm[0], palm[1], palm[2]], shrug });
// Chest out, fists torn down and apart, head back: he lets it out.
const ROAR = { hips: [0, 0.80, -0.04], turn: [2, 0, 0], spine: [-17, 0, 0], look: null, head: [-14, 0, 0], curl: [1, 1], ...WIDE, FL: { at: [0.37, 0.12], yaw: 28, heel: 0, knee: [0.6, 0, 1] }, FR: { at: [-0.37, 0.06], yaw: -28, heel: 0, knee: [-0.6, 0, 1] }, ...both([0.43, 1.23, 0.27], [1, 0.35, -0.6], [-0.1, -0.1, 1], [-0.4, 0.9, 0.1], [12, -8]) };
const UP = both([0.33, 2.02, 0.06], [1, 0, 0.1], [0, 1, 0], [-1, 0, 0.1], [20, 0]);
// Both fists up in a jump, one knee under him.
def('joyJump', [
  [0, FIST], [0.16, { hips: [0, 0.74, 0], turn: [28, 0, 0], spine: [16, 0, 0], look: [0, 2, 8], ...both([0.32, 1.08, -0.08], [0.6, 0, -1], [0, -0.4, 1], [-1, 0, 0]) }],
  [0.32, { hips: [0, 1.12, 0.02], turn: [-6, 0, 0], spine: [-10, 0, 0], ...UP, FL: { at: [0.14, 0.13, 0.02], heel: 52 }, FR: { at: [-0.14, 0.16, -0.10], heel: 60 } }],
  [0.46, { hips: [0, 1.34, 0.03], FL: { at: [0.14, 0.60, 0.22], heel: 30, knee: [0.2, 0.6, 1] }, FR: { at: [-0.14, 0.36, -0.26], heel: 74 } }],
  [0.60, { hips: [0, 1.12, 0.03], FL: { at: [0.16, 0.12, 0.12], heel: 34 }, FR: { at: [-0.16, 0.10, 0.02], heel: 44 } }],
  [0.74, { hips: [0, 0.78, 0.02], turn: [22, 0, 0], spine: [12, 0, 0], FL: { at: [0.21, 0.18], heel: 0 }, FR: { at: [-0.21, 0.06], heel: 4 }, ...both([0.40, 1.66, 0.26], [1, -0.3, -0.2], [0, 1, 0.3], [-1, 0, 0]) }],
  [0.98, { hips: [0, 0.90, 0], turn: [4, 0, 0], spine: [-6, 0, 0], ...UP }], [1.3, READY],
], { marks: { jump: 0.30, land: 0.68 }, ...upper(), blend: 0.1 });
// The fist from the sky to the hip, twice, all of him behind it.
const PUMP_UP = { hips: [0.02, 0.92, 0], turn: [2, -16, 3], spine: [-6, -18, 6], look: [-0.5, 1.9, 6], ...WIDE, R: { hand: [-0.38, 1.98, 0.10], in: 'chest', elbow: [-1, 0, 0.3], fingers: [0, 1, 0.1], palm: [0.5, 0, 1], shrug: [20, 0] }, L: { hand: [0.30, 1.16, 0.24], in: 'chest', elbow: [1, -0.4, -0.6], fingers: [-0.3, 0.3, 1], palm: [-1, 0, 0] } };
const PUMP_DOWN = { hips: [-0.02, 0.72, 0], turn: [36, 12, -3], spine: [26, 18, -4], look: [0, 0.8, 3], FL: { at: [0.24, 0.30, 0.16], heel: 6, knee: [0.2, 0.5, 1] }, R: { hand: [-0.28, 1.06, 0.12], in: 'chest', elbow: [-0.6, -0.1, -1], fingers: [0.2, 0.6, 0.9], palm: [0.6, 0, -1], shrug: [-4, 0] } };
def('joyPump', [
  [0, FIST], [0.20, PUMP_UP], [0.36, PUMP_DOWN], [0.60, PUMP_UP], [0.78, { ...PUMP_DOWN, FL: { at: [0.28, 0.16], heel: 0 }, FR: { at: [-0.26, 0.24, -0.02], heel: 30, knee: [-0.2, 0.5, 1] } }], [1.0, ROAR], [1.35, {}], [1.6, READY],
], { marks: { pump: 0.36 }, ...upper(), blend: 0.1 });
// Arms wide to the stands, walking backward in his mind: more, more. The palms lift three times and he goes with them.
const LOW = { hips: [0, 0.80, 0], turn: [18, 0, 0], spine: [6, 0, 0], look: [0, 3, 8], ...WIDE, curl: [0.05, 0.05], ...both([0.50, 1.02, 0.34], [1, -0.4, -0.7], [0.4, 0, 1], [0, 1, 0]) }, HIGH = { hips: [0, 0.965, 0], turn: [-4, 0, 0], spine: [-12, 0, 0], ...both([0.58, 1.86, 0.20], [1, -0.4, -0.2], [0.4, 0.7, 0.5], [-0.2, 1, -0.2], [16, 0]) };
def('joyLoud', [
  [0, {}], [0.16, LOW], [0.36, HIGH], [0.60, LOW], [0.80, HIGH], [1.04, LOW], [1.24, HIGH], [1.6, READY],
], { marks: { open: 0.36 }, loop: true, ...upper(), blend: 0.12 });
// Strong man: wound up small, then both arms bent over the shoulders on wide legs, and he turns to show it to everybody.
const FLEX = both([0.41, 1.83, 0.05], [1, -0.2, 0], [-0.75, 0.55, 0], [-0.6, -0.7, 0], [12, 0]);
def('joyFlex', [
  [0, FIST], [0.17, { hips: [0, 0.70, 0], turn: [36, 0, 0], spine: [28, 0, 0], look: [0, 0.6, 3], ...WIDE, ...both([0.10, 1.02, 0.30], [1, -0.2, -0.2], [-0.8, -0.6, 0.2], [-0.4, 0, -1]) }],
  [0.38, { hips: [0, 0.845, 0], turn: [-3, 0, 0], spine: [-14, 0, 0], look: [0, 2.2, 8], ...FLEX }], [0.62, { hips: [0, 0.80, 0], spine: [-8, 0, 0], ...both([0.36, 1.76, 0.10], [1, -0.2, 0], [-0.75, 0.55, 0], [-0.6, -0.7, 0], [14, 0]) }],
  [0.80, { hips: [0.06, 0.835, 0], turn: [-3, 22, 3], spine: [-12, 24, 6], ...FLEX }], [1.15, { hips: [-0.06, 0.835, 0], turn: [-3, -22, -3], spine: [-12, -24, -6], ...FLEX }], [1.45, ROAR], [1.8, READY],
], { marks: { flex: 0.38 }, ...upper(), blend: 0.1 });
// Fist on the breastplate twice, then the finger up and the head back.
const chestR = (z) => ({ hand: [-0.02, 1.42, z], in: 'chest', elbow: [-1, -0.3, 0.2], fingers: [1, 0.3, 0], palm: [0, 0, -1], shrug: [2, 10] });
def('joyPound', [
  [0, { curl: [0.6, 0.95] }], [0.15, { hips: [0, 0.92, 0], turn: [6, -6, 0], spine: [2, -8, 0], ...WIDE, R: chestR(0.44) }], [0.25, { hips: [0, 0.90, 0], spine: [-6, 6, 0], R: chestR(0.235) }], [0.40, { R: chestR(0.44) }], [0.50, { R: chestR(0.235) }],
  [0.80, { hips: [0, 0.97, 0], turn: [-4, 0, 0], spine: [-14, 0, 3], look: null, head: [-24, 0, 0], curl: [0.4, 0.45], R: { hand: [-0.22, 2.10, 0.06], elbow: [-1, 0, 0.2], fingers: [0.05, 1, 0], palm: [0.3, 0, 1], shrug: [24, 0] }, L: { hand: [0.44, 1.30, 0.10], in: 'chest', elbow: [1, -0.4, -0.6], fingers: [0.4, -0.3, 1], palm: [0, 0.6, 1] } }],
  [1.3, {}], [1.6, { ...READY, look: null, head: [0, 0, 0] }],
], { marks: { pound: 0.25 }, ...upper({ armL: 0.6 }), blend: 0.1 });
// A dance of his own: down in the knees, hips from side to side, the free foot kicks across, forearms roll.
const roll = (s) => ({ hips: [0.13 * s, 0.76, 0], turn: [14, 16 * s, -8 * s], spine: [8, 16 * s, -12 * s], look: [1.8 * s, 1.5, 7],
  ...arms({ hand: [0.20 + 0.12 * s, 1.38 + 0.13 * s, 0.36], elbow: [1, 0.3 * s, -0.1], fingers: [-0.8, 0, 0.6], palm: [0, -0.6, -0.8], shrug: [6 + 10 * s, 4] }, { hand: [-0.20 + 0.12 * s, 1.38 - 0.13 * s, 0.36], elbow: [-1, -0.3 * s, -0.1], fingers: [0.8, 0, 0.6], palm: [0, -0.6, -0.8], shrug: [6 - 10 * s, 4] }),
  FL: s > 0 ? { at: [0.26, 0.10], heel: 0, yaw: 18, knee: [0.3, 0, 1] } : { at: [0.10, 0.20, 0.34], heel: 10, yaw: -6, knee: [0.1, 0.5, 1] }, FR: s > 0 ? { at: [-0.10, 0.20, 0.34], heel: 10, yaw: 6, knee: [-0.1, 0.5, 1] } : { at: [-0.26, 0.10], heel: 0, yaw: -18, knee: [-0.3, 0, 1] } });
def('joyDance', [
  [0, FIST], [0.20, roll(1)], [0.44, roll(-1)], [0.68, roll(1)], [0.92, roll(-1)], [1.16, roll(1)], [1.36, ROAR], [1.75, READY],
], { marks: {}, ...upper(), blend: 0.12 });
// The strong man of the fair: takes the hammer over his shoulder, swings it down with both hands, watches the bell and throws his arms up.
const grip2 = (x, y, z, f, p) => arms({ hand: [x + 0.045, y, z], elbow: [1, -0.4, -0.2], fingers: f, palm: p }, { hand: [x - 0.045, y - 0.05, z], elbow: [-1, -0.4, -0.2], fingers: f, palm: [-p[0], p[1], p[2]] });
def('joyHammer', [
  [0, FIST], [0.26, { hips: [-0.06, 0.93, -0.06], turn: [-8, -22, 4], spine: [-10, -26, 6], look: [0, 0.6, 2.4], ...WIDE, ...grip2(-0.22, 1.95, -0.16, [-0.1, 0.4, -1], [-1, 0, 0]), FL: { at: [0.26, 0.10, 0.24], heel: 0, knee: [0.2, 0.4, 1] } }],
  [0.44, { hips: [0.02, 0.66, 0.10], turn: [46, 6, 0], spine: [34, 4, 0], look: [0, 0.1, 1.2], ...grip2(0, 1.02, 0.55, [0, -0.5, 1], [-1, 0, 0]), FL: { at: [0.28, 0.44], heel: 0 } }],
  [0.62, { hips: [0.02, 0.68, 0.10] }], [0.82, { hips: [0, 0.88, 0.10], turn: [4, 0, 0], spine: [-6, 0, 0], look: null, head: [-20, 0, 0] }],
  [1.02, { hips: [0, 0.97, 0.12], turn: [-6, 0, 0], spine: [-14, 0, 0], head: [-14, 0, 0], ...both([0.42, 2.00, 0.10], [1, 0, 0.1], [0.3, 1, 0], [-1, 0, 0.2], [20, 0]), FL: { at: [0.26, 0.30] } }], [1.5, {}], [1.8, { ...READY, look: null, head: [0, 0, 0] }],
], { marks: { strike: 0.44 }, ...upper(), blend: 0.1 });
// One foot stamped into the grass with both fists: that is where the passer lies.
def('joyStomp', [
  [0, FIST], [0.20, { hips: [-0.06, 0.95, 0], turn: [-6, 0, 3], spine: [-10, 0, 4], look: [0, 0.4, 2], ...UP, FL: { at: [0.20, 0.52, 0.22], heel: 8, knee: [0.2, 0.8, 1] }, FR: { at: [-0.20, 0.04], yaw: -14, heel: 14 } }],
  [0.34, { hips: [0.02, 0.70, 0.04], turn: [32, 0, 0], spine: [28, 0, 0], ...both([0.34, 1.02, 0.26], [1, 0.1, -0.5], [0, -0.8, 0.6], [-0.3, -0.2, -1]), ...WIDE, FL: { at: [0.32, 0.26], yaw: 18, heel: 0, knee: [0.4, 0, 1] } }],
  [0.46, {}], [0.66, ROAR], [0.90, { spine: [-17, 9, 0] }], [1.14, { spine: [-15, -9, 0] }], [1.5, READY],
], { marks: { stamp: 0.34 }, ...upper(), blend: 0.1 });
// ---- with the ball, for a touchdown. It lies in his right hand.
const palmed = { curl: [0.6, 0.3] };
def('tdSpike', [
  [0, palmed], [0.24, { hips: [0, 0.95, -0.05], turn: [-8, -22, 0], spine: [-16, -20, 4], look: [0, 0.6, 2.4], R: { hand: [-0.30, 2.04, -0.20], in: 'chest', elbow: [-1, 0.1, 0.3], fingers: [0.1, 0.7, -0.7], palm: [0.2, 0.3, 1], shrug: [20, -10] }, L: { hand: [0.36, 1.66, 0.42], in: 'chest', elbow: [1, -0.2, 0], fingers: [0, 0.4, 1], palm: [-0.3, -1, 0], shrug: [6, 8] }, FL: { at: [0.16, 0.42, 0.30], heel: 0, knee: [0.1, 0.8, 1] }, FR: { at: [-0.16, -0.04], yaw: -34, heel: 10 } }],
  [0.38, { hips: [0, 0.80, 0.14], turn: [36, 14, 0], spine: [32, 14, -4], look: [0, 0.1, 1.2], R: { hand: [-0.14, 1.32, 0.62], elbow: [-1, 0.3, 0], fingers: [0, -0.7, 0.7], palm: [0.1, -0.8, -0.6], shrug: [4, 16] }, L: { hand: [0.38, 1.20, -0.10], elbow: [0.8, 0, -1], fingers: [0, -0.6, 0.8], palm: [-1, 0, 0] }, FL: { at: [0.20, 0.50], heel: 0 }, FR: { at: [-0.20, -0.02], yaw: -20, heel: 48 } }],
  [0.50, { hips: [0, 0.74, 0.18], turn: [44, 18, 0], spine: [36, 18, -4], curl: [0.6, 0.15], R: { hand: [0.04, 0.98, 0.42], fingers: [0.4, -0.9, 0.2] }, FR: { at: [-0.24, 0.14, 0.16], heel: 40 } }],
  [0.76, { ...ROAR, hips: [0, 0.86, 0.22], FL: { at: [0.32, 0.36], yaw: 24, heel: 0, knee: [0.4, 0, 1] }, FR: { at: [-0.32, 0.26], yaw: -24, heel: 0, knee: [-0.4, 0, 1] } }], [1.1, { spine: [-18, 8, 0] }], [1.4, { spine: [-15, -8, 0] }], [1.8, { ...READY, look: null, head: [0, 0, 0] }],
], { marks: { release: 0.37 }, still: all, move: all, blend: 0.1 });
// High over the fence with it: somebody up there goes home with a ball. Then a finger at him.
def('tdGift', [
  [0, palmed], [0.24, { hips: [0, 0.86, -0.10], turn: [4, -40, 4], spine: [-10, -22, 6], look: [0, 3.4, 8], R: { hand: [-0.40, 1.52, -0.16], in: 'chest', elbow: [-1, -0.4, -0.4], fingers: [0.1, 0.9, -0.5], palm: [0.3, 0.3, 1], shrug: [8, -10] }, L: { hand: [0.34, 1.86, 0.38], in: 'chest', elbow: [1, 0, 0], fingers: [0, 0.7, 0.8], palm: [-0.3, -1, 0], shrug: [14, 8] }, FL: { at: [0.16, 0.16, 0.36], heel: 0 }, FR: { at: [-0.18, -0.14], yaw: -60, heel: 4 } }],
  [0.42, { hips: [0, 0.96, 0.10], turn: [-4, 8, -4], spine: [-6, 12, -8], R: { hand: [-0.30, 2.08, 0.26], elbow: [-0.9, 0, 0.3], fingers: [0, 0.8, 0.6], palm: [0.1, 0.2, 1], shrug: [22, 10] }, L: { hand: [0.34, 1.30, 0.06], fingers: [-0.2, 0.2, 1], palm: [-1, 0, 0], shrug: [0, 0] }, FL: { at: [0.16, 0.36], heel: 0 }, FR: { at: [-0.18, -0.06], yaw: -24, heel: 52 } }],
  [0.60, { spine: [10, 20, -6], curl: [0.3, 0.1], R: { hand: [-0.12, 1.62, 0.56], fingers: [0, 0, 1], palm: [0, -1, 0], shrug: [6, 12] }, FR: { at: [-0.22, 0.24, 0.12], heel: 30 } }],
  [0.92, { hips: [0, 0.96, 0.12], turn: [0, 0, 0], spine: [-6, 8, 0], curl: [0.3, 0.25], R: { hand: [-0.26, 1.82, 0.52], elbow: [-1, -0.4, 0], fingers: [0, 0.45, 1], palm: [0.4, -1, 0], shrug: [10, 12] }, FL: { at: [0.18, 0.28], heel: 0 }, FR: { at: [-0.20, 0.10], yaw: -14, heel: 6 } }],
  [1.4, {}], [1.75, READY],
], { marks: { release: 0.42 }, still: all, move: all, blend: 0.12 });
// The ball lifted to the lights in one hand, the other arm wide, slowly from one side to the other.
def('tdShow', [
  [0, palmed], [0.30, { hips: [0, 0.965, 0], turn: [-5, 0, 0], spine: [-14, -6, 2], look: null, head: [-16, -8, 0], ...WIDE, R: { hand: [-0.28, 2.10, 0.08], in: 'chest', elbow: [-1, 0, 0.2], fingers: [0.1, 1, 0.1], palm: [0.2, 0.4, 1], shrug: [24, 0] }, L: { hand: [0.66, 1.58, 0.14], in: 'chest', elbow: [0.2, -1, -0.3], fingers: [1, 0.2, 0.2], palm: [0, 0.6, 0.8], shrug: [6, 0] } }],
  [0.75, { hips: [0.04, 0.95, 0], turn: [-5, 20, 2], spine: [-14, 16, 2] }], [1.25, { hips: [-0.04, 0.95, 0], turn: [-5, -20, -2], spine: [-14, -16, -2] }], [1.7, { ...READY, R: ARM.tuckR, look: null, head: [0, 0, 0] }],
], { marks: { up: 0.30 }, still: all, move: all, blend: 0.12 });
// The bar comes up from the floor to the chest, then over his head on split legs, shakes, and is thrown down.
def('tdLift', [
  [0, FIST], [0.24, { hips: [0, 0.56, -0.14], turn: [58, 0, 0], spine: [12, 0, 0], look: [0, 1.0, 5], ...WIDE, L: { hand: [0.36, 0.34, 0.16], in: 'body', elbow: [1, 0.1, -0.2], fingers: [0, -1, 0.1], palm: [0, 0, -1], shrug: [-8, 6] }, R: { hand: [-0.36, 0.34, 0.16], in: 'body', elbow: [-1, 0.1, -0.2], fingers: [0, -1, 0.1], palm: [0, 0, -1], shrug: [-8, 6] } }],
  [0.50, { hips: [0, 0.78, 0], turn: [6, 0, 0], spine: [-4, 0, 0], look: [0, 1.7, 8], ...both([0.33, 1.47, 0.24], [0.8, -0.2, 1], [0, 0.4, -1], [0, 1, 0.3], [10, 6]) }], [0.68, { hips: [0, 0.70, 0] }],
  [0.88, { hips: [0, 0.80, 0.04], turn: [2, 0, 0], spine: [-6, 0, 0], ...both([0.40, 2.02, 0.02], [1, 0, 0], [0, 0.2, 1], [0, 1, 0], [24, 0]), FL: { at: [0.20, 0.42], yaw: 4, heel: 0 }, FR: { at: [-0.20, -0.36], yaw: -6, heel: 38 } }],
  [1.02, { hips: [0.015, 0.81, 0.04] }], [1.12, { hips: [-0.015, 0.80, 0.04] }], [1.22, { hips: [0.015, 0.815, 0.04] }], [1.34, { hips: [0, 0.86, 0.02] }],
  [1.50, { hips: [0, 0.72, 0], turn: [36, 0, 0], spine: [22, 0, 0], look: [0, 0.4, 2], curl: [0.1, 0.1], ...both([0.44, 1.14, 0.44], [1, 0, -0.2], [0.1, -0.3, 1], [0, -1, 0]), ...WIDE }], [1.68, ROAR], [2.0, READY],
], { marks: { press: 0.88 }, still: all, move: all, blend: 0.12 });
// On his knees through the grass, body back, arms wide. The simulation lets him slide.
const KNEES = { FL: { at: [0.20, 0.07, -0.44], heel: 84, yaw: 6, knee: [0.35, -0.6, 1] }, FR: { at: [-0.20, 0.07, -0.44], heel: 84, yaw: -6, knee: [-0.35, -0.6, 1] } };
def('tdSlide', [
  [0, {}], [0.16, { hips: [0, 0.70, 0.02], turn: [6, 0, 0], spine: [4, 0, 0], ...both([0.44, 1.30, 0.10], [1, -0.2, -0.4], [0.4, 0, 1], [0, -1, 0.2]), FL: { at: [0.16, 0.08, 0.24], heel: 30 }, FR: { at: [-0.18, 0.10, -0.24], heel: 70 } }],
  [0.30, { hips: [0, 0.46, -0.04], turn: [-8, 0, 0], spine: [-10, 0, 0], look: null, head: [-12, 0, 0], ...KNEES }],
  [0.46, { hips: [0, 0.44, -0.06], turn: [-14, 0, 0], spine: [-18, 0, 0], head: [-18, 0, 0], curl: [0.6, 0.9], ...both([0.60, 1.72, 0.10], [0.4, -1, -0.2], [0.8, 0.6, 0.2], [-0.2, 0.6, 0.8], [12, 0]) }], [1.05, { turn: [-10, 0, 0] }], [1.2, FIST],
  [1.45, { hips: [0, 0.60, 0.02], turn: [20, 0, 0], spine: [10, 0, 0], head: [0, 0, 0], ...both([0.30, 1.20, 0.30], [1, -0.4, -0.6], [0, 0.2, 1], [-1, 0, 0]), FL: { at: [0.18, 0.26], heel: 0, knee: [0.2, 0.4, 1] }, FR: { at: [-0.18, 0.06, -0.34], heel: 74 } }], [1.8, { ...READY, look: null, head: [0, 0, 0] }],
], { marks: { down: 0.30 }, still: all, move: all, blend: 0.1 });
// Two men run at each other, jump and hit side against side in the air. Left hip to left hip: the other one does the same.
def('joyBump', [
  [0, FIST], [0.13, { hips: [0, 0.74, 0.02], turn: [24, 16, 0], spine: [12, 10, 0], look: [0, 1.7, 3], ...both([0.34, 1.10, -0.06], [0.6, 0, -1], [0, -0.4, 1], [-1, 0, 0]) }],
  [0.28, { hips: [0, 1.12, 0.06], turn: [0, -48, -6], spine: [-4, -26, -8], look: [0.6, 1.9, 2], L: { hand: [0.42, 1.80, 0.02], in: 'chest', elbow: [1, 0, -0.2], fingers: [0.2, 1, 0], palm: [-1, 0, 0.4], shrug: [18, 0] }, R: { hand: [-0.36, 1.92, 0.10], in: 'chest', elbow: [-1, 0, 0], fingers: [0, 1, 0], palm: [1, 0, 0.2], shrug: [18, 0] }, FL: { at: [0.10, 0.22, 0.08], heel: 40 }, FR: { at: [-0.14, 0.14, -0.10], heel: 60 } }],
  [0.42, { hips: [0, 1.36, 0.08], turn: [0, -78, -10], spine: [-4, -10, -12], FL: { at: [0.10, 0.62, 0.02], heel: 40, knee: [0.4, 0.4, 1] }, FR: { at: [-0.12, 0.46, -0.24], heel: 66 } }],
  [0.58, { hips: [0, 1.10, -0.02], turn: [0, -52, 0], spine: [0, -8, 0], FL: { at: [0.16, 0.12, 0.08], heel: 36 }, FR: { at: [-0.16, 0.10, -0.06], heel: 46 } }],
  [0.72, { hips: [0, 0.76, -0.06], turn: [24, -26, 0], spine: [12, 0, 0], look: [0, 1.6, 3], ...WIDE, FL: { at: [0.26, 0.08] }, FR: { at: [-0.26, -0.06] }, ...both([0.42, 1.44, 0.30], [1, -0.4, -0.4], [0, 0.8, 0.6], [-1, 0, 0]) }],
  [0.95, { ...ROAR, turn: [-2, -10, 0] }], [1.35, READY],
], { marks: { jump: 0.26, hit: 0.42, land: 0.64 }, still: all, move: all, blend: 0.08 });
// ---- on the move, arms and chest only: he claps, he points at the one who did it, he runs with both arms up.
const clapped = (d) => both([d, 1.42, 0.40], [1, -0.5, -0.1], [-0.18, 0.7, 0.75], [-1, 0, -0.1], [2, 8]);
def('clapping', [
  [0, { curl: [0.1, 0.1] }], [0.12, clapped(0.24)], [0.20, clapped(0.045)], [0.34, clapped(0.24)], [0.42, clapped(0.045)], [0.56, clapped(0.24)], [0.64, clapped(0.045)], [0.80, clapped(0.18)], [1.05, {}],
], { base: STAND, marks: { clap: 0.20 }, ...upper({ root: 0, legs: 0, pelvis: 0 }), blend: 0.12 });
def('pointing', [
  [0, { curl: [0.35, 0.25] }], [0.16, { R: { hand: [-0.26, 1.60, 0.24], in: 'chest', elbow: [-1, -0.5, -0.2], fingers: [0.1, 0.9, 0.5], palm: [0.8, -0.4, 0], shrug: [8, 0] } }],
  [0.28, { turn: [6, 6, 0], spine: [2, 10, 0], R: { hand: [-0.16, 1.54, 0.66], elbow: [-0.7, -1, 0], fingers: [0, 0.05, 1], palm: [0.7, -0.7, 0], shrug: [4, 14] } }], [0.44, { R: { hand: [-0.20, 1.60, 0.48] } }], [0.56, { R: { hand: [-0.16, 1.54, 0.66] } }], [0.95, {}], [1.25, STAND],
], { base: STAND, marks: { point: 0.28 }, ...upper({ armL: 0.3, root: 0, legs: 0 }), blend: 0.12 });
def('armsUp', [
  [0, FIST], [0.18, UP], [0.40, both([0.40, 1.80, 0.12], [1, -0.2, 0], [0, 1, 0.1], [-1, 0, 0.1], [14, 0])], [0.58, UP], [0.80, both([0.40, 1.80, 0.12], [1, -0.2, 0], [0, 1, 0.1], [-1, 0, 0.1], [14, 0])], [0.98, UP], [1.3, READY],
], { marks: {}, still: { ...all, root: 0, legs: 0 }, move: { root: 0, pelvis: 0, chest: 0.4, head: 0.4, armL: 1, armR: 1, legs: 0 }, blend: 0.12 });
// First down: the arm comes from behind his ear and chops down the field, one foot stamped after it.
def('firstDown', [
  [0, { curl: [0.4, 0.15] }], [0.17, { hips: [-0.02, 0.93, -0.04], turn: [-2, -20, 2], spine: [-6, -22, 4], look: [0, 1.7, 9], R: { hand: [-0.36, 1.90, -0.06], in: 'chest', elbow: [-1, 0, 0.2], fingers: [0.1, 1, -0.3], palm: [0.9, 0, 0.4], shrug: [16, -8] }, FL: { at: [0.15, 0.26, 0.30], heel: 0, knee: [0.1, 0.6, 1] }, FR: { at: [-0.16, -0.04], yaw: -24, heel: 4 } }],
  [0.32, { hips: [0.02, 0.80, 0.14], turn: [16, 14, 0], spine: [12, 20, -2], R: { hand: [-0.12, 1.50, 0.66], elbow: [-0.8, -0.6, 0], fingers: [0, 0.0, 1], palm: [1, -0.1, 0], shrug: [4, 16] }, L: { hand: [0.26, 1.10, 0.02], in: 'chest', elbow: [0.6, -0.2, -1], fingers: [0, 0.2, 1], palm: [-1, 0, 0] }, FL: { at: [0.18, 0.50], heel: 0 }, FR: { at: [-0.18, -0.06], yaw: -24, heel: 34 } }],
  [0.44, { R: { hand: [-0.12, 1.56, 0.62] } }], [0.95, {}], [1.3, READY],
], { marks: { point: 0.32 }, ...upper({ armL: 0.5 }), blend: 0.1 });
// Not today: arms crossed low and torn apart, three times, and the head says no.
const cross = { hips: [0, 0.80, 0], turn: [18, 0, 0], spine: [14, 0, 0], look: null, head: [-8, 14, 0], ...WIDE, curl: [0.05, 0.05], ...both([-0.13, 1.14, 0.42], [1, -0.4, -0.3], [-0.7, -0.4, 0.8], [0, -1, 0.1]) }, open = { hips: [0, 0.83, 0], head: [-8, -14, 0], ...both([0.60, 1.12, 0.26], [1, -0.3, -0.5], [0.8, -0.2, 0.6], [0, -1, 0]) };
def('noGood', [
  [0, {}], [0.14, cross], [0.28, open], [0.44, cross], [0.58, open], [0.74, cross], [0.90, { ...open, head: [-8, 0, 0] }], [1.3, { ...READY, look: null, head: [0, 0, 0] }],
], { marks: { open: 0.28 }, ...upper(), blend: 0.1 });
// ---- and the others. A fist through the air and away with it; both palms up to the man in stripes: where is the flag?
def('damn', [
  [0, { curl: [0.5, 0.95] }], [0.18, { hips: [0, 0.93, 0], turn: [4, -14, 0], spine: [2, -16, 0], R: { hand: [-0.40, 1.52, 0.10], in: 'chest', elbow: [-1, -0.2, -0.2], fingers: [0.1, 0.9, 0.3], palm: [0.9, 0, 0.3], shrug: [10, 0] } }],
  [0.32, { hips: [0, 0.80, 0.02], turn: [30, 14, 0], spine: [24, 18, 0], look: [0, 0.2, 1.6], R: { hand: [0.02, 1.00, 0.36], elbow: [-1, 0.1, -0.3], fingers: [0.6, -0.6, 0.6], palm: [0.4, -0.3, -0.9], shrug: [0, 14] } }], [0.55, { hips: [0, 0.86, 0], turn: [26, 4, 0], spine: [26, 4, 0] }], [1.2, extend(STAND, { turn: [10, 0, 0], spine: [18, 0, 0], look: null, head: [22, 0, 0] })],
], { marks: { swing: 0.32 }, ...upper({ armL: 0.5 }), blend: 0.12 });
def('noFlag', [
  [0, { curl: [0.05, 0.05] }], [0.22, { hips: [0, 0.94, 0], turn: [6, 0, 0], spine: [0, 0, 0], look: [0, 1.7, 6], ...both([0.46, 1.28, 0.36], [0.8, -1, -0.3], [0.5, 0.1, 1], [0, 1, 0], [12, 0]) }], [0.50, { ...both([0.50, 1.36, 0.36], [0.8, -1, -0.3], [0.5, 0.2, 1], [0, 1, 0], [16, 0]) }], [0.70, { ...both([0.46, 1.26, 0.36], [0.8, -1, -0.3], [0.5, 0.1, 1], [0, 1, 0], [10, 0]) }], [1.0, {}], [1.3, STAND],
], { base: STAND, marks: { up: 0.22 }, ...upper({ root: 0, legs: 0 }), blend: 0.14 });

export const ACTIONS_AUTHORED = A;

// ---------------------------------------------------------------- single poses the runtime lays over the gaits
const EASY = { hips: [-0.045, 0.968, 0.01], turn: [3, 6, 3.5], spine: [6, -5, -5.5], look: [0.5, 1.5, 10], L: { hand: [0.29, 0.895, 0.115], elbow: [0.7, 0, -1], fingers: [-0.1, -1, 0.3], palm: [-0.95, 0, -0.25] }, R: { hand: [-0.285, 0.875, 0.05], elbow: [-0.6, 0, -1], fingers: [0.1, -1, 0.2], palm: [0.95, 0, -0.2] },
  FL: { at: [0.19, 0.25], yaw: 22, knee: [0.22, 0, 1] }, FR: { at: [-0.115, 0.10], yaw: -10 }, curl: [0.4, 0.45] };
export const POSES = {
  ready: extend(READY, { hips: [0, 0.84, -0.02], turn: [27, 0, 0], spine: [12, 0, 0], FL: { at: [0.235, 0.23], yaw: 9, knee: [0.2, 0, 1] }, FR: { at: [-0.235, 0.03], yaw: -12, heel: 7, knee: [-0.21, 0, 1] }, L: { hand: [0.245, 1.16, 0.25], elbow: [0.9, -0.5, -0.8], fingers: [-0.1, 0.2, 1], palm: [-0.8, -0.5, 0.1] }, R: { hand: [-0.245, 1.16, 0.25], elbow: [-0.9, -0.5, -0.8], fingers: [0.1, 0.2, 1], palm: [0.8, -0.5, 0.1] } }),
  // Standing about: never on both legs alike. The weight is on one, that hip out, the shoulders tilt the other way, the free foot is somewhere in front. B: on the other leg.
  stand: extend(STANCES.official, EASY), standB: extend(mirror(extend(STANCES.official, EASY)), { spine: [6, 4, 3], L: { hand: [0.285, 0.875, 0.055] }, R: { hand: [-0.29, 0.90, 0.13], elbow: [-0.7, 0, -1] }, FR: { at: [-0.20, 0.20], yaw: -24 } }),
  handsOnHips: extend(extend(STANCES.official, EASY), { turn: [3, -4, 1], spine: [2, 3, -1], L: { hand: [0.235, 1.085, 0.015], elbow: [1, 0, -0.6], fingers: [-0.65, -0.45, 0.7], palm: [-0.8, 0, -0.55], shrug: [4, -4] }, R: { hand: [-0.235, 1.085, 0.015], elbow: [-1, 0, -0.6], fingers: [0.65, -0.45, 0.7], palm: [0.8, 0, -0.55], shrug: [4, -4] } }),
  folded: extend(extend(STANCES.official, EASY), { L: { hand: [-0.13, 1.32, 0.215], in: 'chest', elbow: [1, -0.8, 0.1], fingers: [-1, 0.2, -0.1], palm: [0, -0.1, -1], shrug: [0, 8] }, R: { hand: [0.13, 1.28, 0.255], in: 'chest', elbow: [-1, -0.8, 0.1], fingers: [1, 0.2, -0.1], palm: [0, -0.1, -1], shrug: [0, 8] } }),
  knees: extend(STANCES.official, { hips: [0, 0.90, -0.15], turn: [47, 0, 0], spine: [14, 0, 0], look: [0, 1.2, 6], curl: [0.3, 0.3], FL: { at: [0.19, 0.10], yaw: 10, knee: [0.15, 0, 1] }, FR: { at: [-0.19, 0.04], yaw: -10, knee: [-0.15, 0, 1] },
    L: { hand: [0.20, 0.625, 0.10], in: 'body', elbow: [1, 0.2, -0.3], fingers: [-0.15, -0.9, 0.5], palm: [-0.2, -0.5, -0.9], shrug: [6, 8] }, R: { hand: [-0.20, 0.625, 0.04], in: 'body', elbow: [-1, 0.2, -0.3], fingers: [0.15, -0.9, 0.5], palm: [0.2, -0.5, -0.9], shrug: [6, 8] } }),
  // It went wrong: both hands on the helmet; shoulders down and eyes on his shoes; one knee on the grass with an arm across the other.
  handsOnHead: extend(extend(STANCES.official, EASY), { turn: [2, 0, 1], spine: [-3, 0, -1], look: null, head: [10, 0, 0], curl: [0.35, 0.35], L: { hand: [0.115, 1.93, 0.075], in: 'chest', elbow: [1, 0.1, 0.25], fingers: [-0.8, 0.5, -0.2], palm: [-0.5, -0.85, 0], shrug: [16, 6] }, R: { hand: [-0.115, 1.93, 0.075], in: 'chest', elbow: [-1, 0.1, 0.25], fingers: [0.8, 0.5, -0.2], palm: [0.5, -0.85, 0], shrug: [16, 6] } }),
  dejected: extend(extend(STANCES.official, EASY), { hips: [-0.05, 0.955, -0.02], turn: [7, 4, 3], spine: [17, -4, -4], look: null, head: [26, 0, 0], L: { hand: [0.23, 0.86, 0.15], elbow: [0.8, 0, -0.8], fingers: [-0.1, -1, 0.1], palm: [-0.7, 0, -0.7], shrug: [-10, 12] }, R: { hand: [-0.23, 0.86, 0.11], elbow: [-0.8, 0, -0.8], fingers: [0.1, -1, 0.1], palm: [0.7, 0, -0.7], shrug: [-10, 12] } }),
  kneel: extend(READY, { hips: [0, 0.50, -0.06], turn: [16, 0, 0], spine: [18, 0, 0], look: null, head: [20, 0, 0], curl: [0.4, 0.4], FL: { at: [0.17, 0.30], yaw: 8, heel: 0, knee: [0.2, 0.6, 1] }, FR: { at: [-0.16, 0.06, -0.42], yaw: -4, heel: 78, knee: [-0.2, -0.7, 1] },
    L: { hand: [0.06, 0.66, 0.30], in: 'body', elbow: [1, 0.2, -0.2], fingers: [-1, -0.1, 0.3], palm: [0, -1, 0], shrug: [0, 14] }, R: { hand: [-0.24, 0.36, 0.14], in: 'body', elbow: [-1, 0, -0.5], fingers: [0.1, -1, 0.3], palm: [0.9, 0, -0.3], shrug: [-6, 8] } }),
  // Before the snap, arms only (waiting.js lays them over a stance): pointing at a man, pulling a glove tight, clapping for the ball. B is the other end of the movement.
  point: extend(STANCES.lb, { R: { hand: [-0.27, 1.24, 0.86], elbow: [-0.8, -0.7, 0], fingers: [0.18, 0.06, 1], palm: [0.55, -0.8, 0], shrug: [4, 12] }, curl: [0.35, 0.22] }),
  gloves: extend(STANCES.lb, { curl: [0.55, 0.25], L: { hand: [0.085, 0.99, 0.54], elbow: [1, -0.3, -0.3], fingers: [-1, -0.25, 0.1], palm: [0, -0.9, -0.35] }, R: { hand: [-0.10, 0.92, 0.55], elbow: [-1, -0.35, -0.3], fingers: [1, 0.05, 0.25], palm: [0, 0.75, -0.65] } }),
  glovesB: extend(STANCES.lb, { curl: [0.75, 0.2], L: { hand: [0.15, 1.04, 0.50], elbow: [1, -0.1, -0.4], fingers: [-1, -0.35, 0.1], palm: [0, -0.9, -0.35] }, R: { hand: [-0.13, 0.90, 0.56], elbow: [-1, -0.35, -0.3], fingers: [1, 0.1, 0.25], palm: [0, 0.75, -0.65] } }),
  clap: extend(STANCES.qbGun, { curl: [0.12, 0.12], L: { hand: [0.045, 1.13, 0.47], elbow: [1, -0.6, -0.1], fingers: [-0.18, 0.55, 0.85], palm: [-1, 0, -0.1] }, R: { hand: [-0.045, 1.13, 0.47], elbow: [-1, -0.6, -0.1], fingers: [0.18, 0.55, 0.85], palm: [1, 0, -0.1] } }),
  clapB: extend(STANCES.qbGun, { curl: [0.1, 0.1], L: { hand: [0.19, 1.14, 0.46], elbow: [1, -0.6, -0.1], fingers: [-0.1, 0.5, 0.9], palm: [-1, 0, 0.1] }, R: { hand: [-0.19, 1.14, 0.46], elbow: [-1, -0.6, -0.1], fingers: [0.1, 0.5, 0.9], palm: [1, 0, 0.1] } }),
  // Both hands at the chin strap, then a tug at the bars of the helmet.
  strap: extend(STANCES.official, { curl: [0.5, 0.5], L: { hand: [0.125, 1.60, 0.235], in: 'chest', elbow: [1, -0.9, 0.2], fingers: [-0.35, 0.85, 0.3], palm: [-0.9, -0.3, -0.3] }, R: { hand: [-0.125, 1.60, 0.235], in: 'chest', elbow: [-1, -0.9, 0.2], fingers: [0.35, 0.85, 0.3], palm: [0.9, -0.3, -0.3] } }),
  strapB: extend(STANCES.official, { curl: [0.8, 0.5], L: { hand: [0.105, 1.68, 0.285], in: 'chest', elbow: [1, -0.7, 0.2], fingers: [-0.5, 0.8, 0.1], palm: [-0.5, -0.3, -0.8] }, R: { hand: [-0.13, 1.57, 0.225], in: 'chest', elbow: [-1, -0.9, 0.2], fingers: [0.35, 0.85, 0.3], palm: [0.9, -0.3, -0.3] } }),
  // The passer between two plays: a hand over the ear hole of his helmet to hear his coach, and the plays on his wrist.
  listen: extend(extend(STANCES.official, EASY), { spine: [9, -3, -5], look: null, head: [8, -4, 5], curl: [0.4, 0.12], R: { hand: [-0.17, 1.70, 0.05], in: 'chest', elbow: [-0.55, -1, 0.75], fingers: [0.15, 0.9, -0.4], palm: [0.95, 0, -0.1], shrug: [2, 8] } }),
  wrist: extend(extend(STANCES.official, EASY), { spine: [10, 2, 0], look: null, head: [30, 8, 0], curl: [0.5, 0.35], L: { hand: [-0.03, 1.22, 0.36], in: 'chest', elbow: [1, -0.6, 0.1], fingers: [-1, 0.12, 0.05], palm: [0, -0.75, -0.6], shrug: [2, 6] }, R: { hand: [0.055, 1.235, 0.40], in: 'chest', elbow: [-1, -0.7, 0.1], fingers: [0.85, -0.1, -0.35], palm: [-0.1, -0.7, -0.6], shrug: [2, 6] } }),
  // Bending down to a man on the ground: one foot ahead, back flat, arms hanging down to him.
  bend: extend(READY, { hips: [0, 0.79, -0.17], turn: [54, 0, 0], spine: [20, 0, 0], look: [0, 0.4, 1.6], curl: [0.25, 0.25], FL: { at: [0.18, 0.17], yaw: 8 }, FR: { at: [-0.18, -0.13], yaw: -14 },
    L: { hand: [0.20, 0.60, 0.46], elbow: [1, -0.1, -0.5], fingers: [0, -0.8, 0.6], palm: [-0.9, 0, 0.2], shrug: [-6, 14] }, R: { hand: [-0.20, 0.60, 0.46], elbow: [-1, -0.1, -0.5], fingers: [0, -0.8, 0.6], palm: [0.9, 0, 0.2], shrug: [-6, 14] } }),
  air: extend(READY, { hips: [0, 0.95, 0], turn: [10, 0, 0], spine: [8, 0, 0], FL: { at: [0.13, 0.13, 0.12], heel: 40 }, FR: { at: [-0.13, 0.26, -0.18], heel: 62 } }),
  carryR: CARRY, carryL: mirror(CARRY), flauntR: FLAUNT, flauntL: mirror(FLAUNT),       // ... and the ball held out for everybody to see
  give: extend(READY, give), pocket: extend(READY, pocket),                               // just before a hand-off: he who gives, he who takes
  coverR: extend(CARRY, { L: ARM.coverL }),
  hold: extend(QB, { turn: [12, -18, 0], spine: [8, 8, 0], FL: { at: [0.16, 0.20], yaw: -6 }, FR: { at: [-0.17, 0.0], yaw: -30 } }),
  // A passer with a man in front of his face who has not let go of it: both arms round the ball, chin down, shoulders up, knees bent for what is coming.
  cover: extend(QB, { hips: [0, 0.79, -0.05], turn: [20, -40, 0], spine: [27, 6, 0], look: [0, 1.2, 5], curl: [0.55, 0.55], L: { hand: [-0.075, 1.225, 0.245], in: 'chest', elbow: [1, -0.75, 0], fingers: [-1, 0.15, 0.1], palm: [0, -0.1, -1], shrug: [10, 14] }, R: { hand: [0.055, 1.165, 0.215], in: 'chest', elbow: [-1, -0.75, 0], fingers: [1, 0.05, 0.1], palm: [0, -0.1, -1], shrug: [10, 14] } }),
  // The trenches. Sitting on his man: hips sunk, chest up, hands inside. Driving him: hips under low pads, back flat. Beaten: stood up, back on his heels, elbows flying.
  engage: extend(SET, { hips: [0, 0.73, -0.01], turn: [31, 0, 0], spine: [3, 0, 0], ...punch(0.38, 1.55, 0.115) }),
  push: extend(SET, { hips: [0, 0.775, 0.02], turn: [49, 0, 0], spine: [2, 0, 0], look: [0, 1.35, 8], ...punch(0.33, 1.58, 0.12) }),
  beaten: extend(SET, { hips: [0, 0.875, -0.03], turn: [1, 0, 0], spine: [-7, 0, 0], look: [0, 1.6, 6], curl: [0.1, 0.1],
    L: { hand: [0.27, 1.45, 0.31], in: 'chest', elbow: [1, -0.25, -0.35], fingers: [0.1, 1, 0.3], palm: [-0.25, -0.1, 1], shrug: [10, 4] }, R: { hand: [-0.27, 1.45, 0.31], in: 'chest', elbow: [-1, -0.25, -0.35], fingers: [-0.1, 1, 0.3], palm: [0.25, -0.1, 1], shrug: [10, 4] } }),
  // A pass blocker waiting for his man: butt down between his feet, back straight, head up, hands low and open, ready to punch. B: the outside arm out to feel for his man.
  guard: extend(SET, { hips: [0, 0.695, -0.02], turn: [33, 0, 0], spine: [6, 0, 0], look: [0, 1.35, 7], curl: [0.25, 0.25],
    L: { hand: [0.20, 0.93, 0.56], in: 'body', elbow: [0.9, -0.7, -0.5], fingers: [-0.1, 0.35, 1], palm: [-0.7, -0.3, 0.7], shrug: [0, 8] }, R: { hand: [-0.22, 0.90, 0.54], in: 'body', elbow: [-0.9, -0.7, -0.5], fingers: [0.1, 0.35, 1], palm: [0.7, -0.3, 0.7], shrug: [0, 8] } }),
  guardB: extend(SET, { hips: [0, 0.675, -0.04], turn: [38, -5, 0], spine: [3, 3, 0], look: [0, 1.3, 7], curl: [0.25, 0.12],
    L: { hand: [0.19, 0.75, 0.50], in: 'body', elbow: [1, -0.3, -0.6], fingers: [-0.1, -0.35, 1], palm: [-0.9, -0.2, 0.4], shrug: [0, 8] }, R: { hand: [-0.46, 1.02, 0.52], in: 'body', elbow: [-0.9, -0.9, -0.3], fingers: [-0.1, 0.8, 0.75], palm: [0.35, -0.3, 1], shrug: [2, 10] } }),
  // Closing in: hips sunk, back flat, hands apart in front of the hips, eyes up. Laid over the run the nearer he gets.
  crouch: extend(READY, { hips: [0, 0.77, 0], turn: [36, 0, 0], spine: [12, 0, 0], look: [0, 1.25, 7], curl: [0.15, 0.15],
    L: { hand: [0.29, 1.17, 0.31], elbow: [1, -0.3, -0.7], fingers: [-0.05, 0.1, 1], palm: [-0.75, 0.5, 0.2], shrug: [0, 6] }, R: { hand: [-0.29, 1.17, 0.31], elbow: [-1, -0.3, -0.7], fingers: [0.05, 0.1, 1], palm: [0.75, 0.5, 0.2], shrug: [0, 6] } }),
  // Arms round him and all of his weight on them: at the waist, and sunk down to the thighs.
  clinch: extend(READY, { hips: [0, 0.76, 0], turn: [42, 0, 0], spine: [12, 0, 0], look: [0, 1.25, 7], ...wrap(0.36, 0.08, 1.46), curl: [0.6, 0.6] }),
  clinchLow: extend(READY, { hips: [0, 0.55, 0], turn: [64, 0, 0], spine: [10, 0, 0], look: [0, 0.9, 6], ...wrap(0.36, 0.08, 1.56), curl: [0.7, 0.7] }),
  // The runner with somebody on his back: pads down, both arms over the ball, chest over the driving knee.
  // A runner with somebody in front of him: small behind his pads, knees under him, the free forearm over the ball, eyes up.
  braceR: extend(CARRY, { hips: [0, 0.80, 0.0], turn: [35, 4, 0], spine: [21, -8, 0], look: [0, 1.05, 8], L: ARM.coverL }),
  braceL: mirror(extend(CARRY, { hips: [0, 0.80, 0.0], turn: [35, 4, 0], spine: [21, -8, 0], look: [0, 1.05, 8], L: ARM.coverL })),
  fightL: mirror(extend(CARRY, { hips: [0, 0.80, 0.02], turn: [22, 0, 0], spine: [16, 0, 0], look: [0, 1.1, 7], L: ARM.coverL })),
  fightR: extend(CARRY, { hips: [0, 0.80, 0.02], turn: [22, 0, 0], spine: [16, 0, 0], look: [0, 1.1, 7], L: ARM.coverL }),
};
