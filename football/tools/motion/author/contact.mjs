// Poses for men in contact: blocks, holds and what they look like from both sides. They replace or join the ones in actions.mjs.
// Measured on photographs of line play: a pass blocker with his man on him has his hips at two thirds of their standing height, the back
// 30 to 35 degrees off the vertical, feet nearly a metre apart; a rusher lies 40 to 50 degrees into him with the back leg stretched.
import { extend, mirror } from '../rig.mjs';
import { STANCES } from './stances.mjs';

/** Both hands ahead in the chest's frame: z how far out, y how high, w half the distance between them. */
const punch = (z, y, w, e = -1) => ({ L: { hand: [w, y, z], in: 'chest', elbow: [0.8, e, -0.3], fingers: [-0.1, 1, 0.35], palm: [-0.2, -0.2, 1], shrug: [0, 14] }, R: { hand: [-w, y, z], in: 'chest', elbow: [-0.8, e, -0.3], fingers: [0.1, 1, 0.35], palm: [0.2, -0.2, 1], shrug: [0, 14] } });
const SET = extend(STANCES.two, { hips: [0, 0.72, 0], turn: [30, 0, 0], spine: [2, 0, 0], look: [0, 1.4, 8], curl: [0.15, 0.15], ...punch(0.44, 1.56, 0.11) });
const LOW = extend(SET, { turn: [47, 0, 0], spine: [-4, 0, 0], look: [0, 1.3, 7] });

export const CONTACT_POSES = {
  // Locked out: he has sat down under his man, chest up, arms nearly straight, hands inside.
  engage: SET,
  // Driving: hips under low pads, flat back, elbows tight, face up.
  push: extend(LOW, { hips: [0, 0.74, 0.03], ...punch(0.32, 1.58, 0.12) }),
  // Bull rushed but not beaten: he drops his weight, the back straightens, the elbows are pressed into the ribs.
  anchor: extend(SET, { hips: [0, 0.665, -0.05], turn: [17, 0, 0], spine: [7, 0, 0], look: [0, 1.4, 6], ...punch(0.27, 1.47, 0.14, -0.7) }),
  // Half a man: his left shoulder forward and under, that arm long into the chest, the other one fighting for the elbow.
  half: extend(LOW, { hips: [0.02, 0.76, 0.03], turn: [42, -12, 5], spine: [0, -15, 4],
    L: { hand: [0.06, 1.58, 0.49], in: 'chest', elbow: [1, -0.8, 0], fingers: [-0.1, 1, 0.4], palm: [-0.1, -0.2, 1], shrug: [2, 20] }, R: { hand: [-0.27, 1.42, 0.29], in: 'chest', elbow: [-1, -0.5, -0.7], fingers: [0.35, 0.8, 0.6], palm: [0.5, -0.3, 0.8], shrug: [0, 0] } }),
  // Stood up and going backwards: chin and chest up, elbows flying, on his heels.
  beaten: extend(SET, { hips: [0, 0.845, -0.05], turn: [-3, 0, 0], spine: [-9, 0, 0], look: [0, 1.75, 6], curl: [0.1, 0.1],
    L: { hand: [0.29, 1.47, 0.29], in: 'chest', elbow: [1, 0.05, -0.35], fingers: [0.1, 1, 0.3], palm: [-0.25, -0.1, 1], shrug: [12, 4] }, R: { hand: [-0.27, 1.40, 0.33], in: 'chest', elbow: [-1, -0.2, -0.35], fingers: [-0.1, 1, 0.3], palm: [0.25, -0.1, 1], shrug: [8, 4] } }),
};
void mirror;
