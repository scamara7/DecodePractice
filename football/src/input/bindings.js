// Every control in the game, in one table. The input code reads it to turn buttons into actions, the
// interface reads it to draw prompts and the remapping screen, so the two can never disagree.
//
// A control has an id, the action it sends, the group (moment of play) it belongs to, a default key and a default pad
// button. `alt` is a second key that does the same as long as it has not been given to anything else. `only` narrows a control to one
// HUD mode, `in` wakes it in one more. The same key may serve several controls as long as no moment needs both.
//
// The five men a quarterback can throw to have a button each, given out by where they stand, from left to right, the back at the
// bottom (hands() below): X Y B A and RB on a pad, and the letters that lie the same way, J I L K and O, on a keyboard. The right
// hand keeps to these letters: with the ball under his arm they are the moves. On a pad the right trigger is sprint; with "Pro
// passing" it throws from the pocket.

export const GROUPS = [
  { id: 'move', label: 'Moving' },
  { id: 'line', label: 'At the line' },
  { id: 'pass', label: 'Quarterback' },
  { id: 'run', label: 'Ball carrier' },
  { id: 'catch', label: 'Ball in the air' },
  { id: 'def', label: 'Defense' },
  { id: 'kick', label: 'Kicking' },
  { id: 'field', label: 'Fielding a kick' },
  { id: 'any', label: 'Any time' },
];

// Standard gamepad mapping (W3C): the names below are positions, drawn as Xbox or PlayStation marks.
export const PAD = { A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, BACK: 8, START: 9, LS: 10, RS: 11, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 };

export const CONTROLS = [
  { id: 'up', label: 'Up', group: 'move', key: 'KeyW', pad: 'LSTICK' },
  { id: 'left', label: 'Left', group: 'move', key: 'KeyA', pad: 'LSTICK' },
  { id: 'down', label: 'Down', group: 'move', key: 'KeyS', pad: 'LSTICK' },
  { id: 'right', label: 'Right', group: 'move', key: 'KeyD', pad: 'LSTICK' },
  { id: 'sprint', label: 'Sprint', group: 'move', key: 'ShiftLeft', pad: 'RT', hold: true },

  { id: 'snap', label: 'Snap the ball', group: 'line', key: 'Space', pad: 'A', action: 'snap', only: 'offPre' },
  { id: 'more', label: 'What can be changed', group: 'line', key: 'Tab', pad: 'LT', ui: 'more' },
  { id: 'audible', label: 'Audible', group: 'line', key: 'KeyX', pad: 'X', ui: 'audible' },
  { id: 'hot', label: 'Hot route', group: 'line', key: 'KeyR', pad: 'Y', ui: 'hot', only: 'offPre' },
  { id: 'motion', label: 'Send a man in motion', group: 'line', key: 'KeyQ', pad: 'B', action: 'motion', only: 'offPre' },
  { id: 'protect', label: 'Protection', group: 'line', key: 'KeyC', pad: 'LB', ui: 'protection', only: 'offPre' },
  { id: 'flip', label: 'Flip the play', group: 'line', key: 'KeyF', pad: 'RB', ui: 'flip', only: 'offPre' },
  { id: 'preEyes', label: 'Choose the first read', group: 'line', key: 'KeyE', pad: 'RSTICK', action: 'nextRead', only: 'offPre' },
  { id: 'preSwitch', label: 'Switch defender', group: 'line', key: 'KeyJ', alt: 'KeyQ', pad: 'B', action: 'switch', only: 'defPre' },
  { id: 'coverage', label: 'Coverage', group: 'line', key: 'KeyC', pad: 'Y', ui: 'coverage', only: 'defPre' },
  { id: 'deepMan', label: 'Take the deep man', group: 'line', key: 'KeyE', pad: 'LB', action: 'deepMan', only: 'defPre' },
  { id: 'giveBack', label: 'Get the ball back', group: 'line', key: 'Digit5', pad: 'DOWN', ui: 'giveback', only: 'defPre' }, // (on the cross, where no thumb lands by accident)

  { id: 'charge', label: 'Throw where he looks (hold, let go)', group: 'pass', key: 'Space', pad: 'RT', hold: true, start: 'chargeStart', end: 'chargeEnd' },
  { id: 'man1', label: 'Throw to the man on the left', group: 'pass', key: 'KeyJ', alt: 'Digit1', pad: 'X', hold: true, man: 1 },
  { id: 'man2', label: 'Throw to the next man', group: 'pass', key: 'KeyI', alt: 'Digit2', pad: 'Y', hold: true, man: 2 },
  { id: 'man3', label: 'Throw to the man on the right', group: 'pass', key: 'KeyL', alt: 'Digit3', pad: 'B', hold: true, man: 3 },
  { id: 'man4', label: 'Throw to the back', group: 'pass', key: 'KeyK', alt: 'Digit4', pad: 'A', hold: true, man: 4 },
  { id: 'man5', label: 'Throw to the fifth man', group: 'pass', key: 'KeyO', alt: 'Digit5', pad: 'RB', hold: true, man: 5 },
  { id: 'keep', label: 'Keep it (read option)', group: 'pass', key: 'Space', pad: 'X', action: 'keep', only: 'mesh', in: 'mesh' },
  { id: 'nextRead', label: 'Next read', group: 'pass', key: 'KeyE', pad: 'RIGHT', action: 'nextRead' },
  { id: 'prevRead', label: 'Previous read', group: 'pass', key: 'KeyQ', pad: 'LEFT', action: 'prevRead' },
  { id: 'pumpfake', label: 'Pump fake', group: 'pass', key: 'KeyC', pad: 'LB', action: 'pumpfake' },
  { id: 'tuck', label: 'Tuck and run', group: 'pass', key: 'KeyR', pad: 'LS', action: 'tuck', in: 'mesh' },
  { id: 'throwAway', label: 'Throw it away', group: 'pass', key: 'KeyF', pad: 'RS', action: 'throwAway' },

  { id: 'skill', label: 'Make him miss', group: 'run', key: 'Space', pad: '', action: 'skill' },
  { id: 'jukeL', label: 'Juke left', group: 'run', key: 'KeyJ', alt: 'KeyQ', pad: 'RSTICK', action: 'jukeL' },
  { id: 'jukeR', label: 'Juke right', group: 'run', key: 'KeyL', alt: 'KeyE', pad: 'RSTICK', action: 'jukeR' },
  { id: 'truck', label: 'Lower the pads', group: 'run', key: 'KeyK', alt: 'KeyR', pad: 'LB', action: 'truck' },
  { id: 'stiffarm', label: 'Stiff arm', group: 'run', key: 'KeyO', alt: 'KeyF', pad: 'A', action: 'stiffarm' },
  { id: 'spin', label: 'Spin', group: 'run', key: 'KeyU', alt: 'KeyC', pad: 'B', action: 'spin' },
  { id: 'hurdle', label: 'Hurdle', group: 'run', key: 'KeyI', pad: 'Y', action: 'hurdle' },
  { id: 'dive', label: 'Dive', group: 'run', key: 'KeyV', pad: 'X', action: 'dive' },
  { id: 'slide', label: 'Slide', group: 'run', key: 'KeyX', pad: 'RB', action: 'slide' },

  { id: 'catchSecure', label: 'Secure it', group: 'catch', key: 'Space', pad: 'A', action: 'catchSecure' },
  { id: 'catchHigh', label: 'Jump for it', group: 'catch', key: 'KeyI', alt: 'KeyR', pad: 'Y', action: 'catchHigh' },
  { id: 'catchRun', label: 'Catch on the run', group: 'catch', key: 'KeyL', alt: 'KeyF', pad: 'X', action: 'catchRun' },

  { id: 'tackle', label: 'Tackle', group: 'def', key: 'Space', pad: 'A', action: 'tackle' },
  { id: 'hitstick', label: 'Big hit', group: 'def', key: 'KeyK', alt: 'KeyR', pad: 'RSTICK', action: 'hitstick' },
  { id: 'switch', label: 'Switch defender', group: 'def', key: 'KeyJ', alt: 'KeyQ', pad: 'B', action: 'switch' },
  { id: 'strip', label: 'Go for the ball', group: 'def', key: 'KeyL', alt: 'KeyF', pad: 'RB', action: 'strip', only: 'def' },
  { id: 'swat', label: 'Swat', group: 'def', key: 'KeyL', alt: 'KeyF', pad: 'RB', action: 'swat', only: 'air' },
  { id: 'pick', label: 'Play the ball', group: 'def', key: 'KeyI', alt: 'KeyE', pad: 'Y', action: 'pick' },
  { id: 'defDive', label: 'Dive tackle', group: 'def', key: 'KeyU', alt: 'KeyV', pad: 'X', action: 'dive' },

  { id: 'kick', label: 'Start, set, strike', group: 'kick', key: 'Space', pad: 'A', action: 'kick' },
  { id: 'fairCatch', label: 'Fair catch', group: 'field', key: 'Space', pad: 'Y', action: 'fairCatch' },

  { id: 'pause', label: 'Pause', group: 'any', key: 'Escape', pad: 'START', bus: 'pause' },
  { id: 'timeout', label: 'Timeout', group: 'any', key: 'KeyT', pad: 'BACK', bus: 'timeout' },
];
export const CONTROL = Object.fromEntries(CONTROLS.map((c) => [c.id, c]));

/** Which groups are awake in each HUD mode. side is 'O' or 'D': a ball in the air means different things. */
export function groupsFor(mode, side = 'O') {
  switch (mode) {
    case 'offPre': return ['line', 'any'];
    case 'defPre': return ['move', 'line', 'any'];
    case 'pass': case 'rpo': return ['move', 'pass', 'any'];   // rpo: the ball rides in the back's belly, and it can still be thrown
    case 'mesh': return ['move', 'any'];                         // the same, and it can still be kept
    case 'run': return ['move', 'run', 'any'];
    case 'air': return ['move', side === 'D' ? 'def' : 'catch', 'any'];
    case 'def': return ['move', 'def', 'any'];
    case 'kick': return ['kick', 'any'];
    case 'field': return ['move', 'field', 'any'];
    default: return ['any'];
  }
}

// What the player has changed, on the keyboard and on the pad: two maps from control to key or button.
export const defaultKeys = () => Object.fromEntries(CONTROLS.map((c) => [c.id, c.key]));
export const defaultPads = () => Object.fromEntries(CONTROLS.map((c) => [c.id, c.pad]));
function load(name, map, store) {
  try {
    const saved = JSON.parse(store?.getItem(name) || '{}');
    for (const id of Object.keys(map)) if (typeof saved[id] === 'string') map[id] = saved[id];
  } catch { /* a damaged entry just means the defaults */ }
  return map;
}
function save(name, map, store) { try { store?.setItem(name, JSON.stringify(map)); } catch { /* private browsing: the change lasts the session */ } }
export const loadKeys = (store = safeStore()) => load('padlevel.keys', defaultKeys(), store), saveKeys = (keys, store = safeStore()) => save('padlevel.keys', keys, store);
export const loadPads = (store = safeStore()) => load('padlevel.pads', defaultPads(), store), savePads = (pads, store = safeStore()) => save('padlevel.pads', pads, store);
/** Buttons that can be given to something else. The sticks steer and look, the trigger that sprints also throws, and Start always pauses. */
export const movable = (c) => PAD[c.pad] !== undefined && c.id !== 'sprint' && c.id !== 'charge' && c.id !== 'pause';
/** The pads the browser shows us. A page inside another page may be forbidden to look: then nobody holds one. */
export function plugged() { try { return [...(navigator.getGamepads?.() || [])]; } catch { return []; } }
/** The page around the game does not let it see any (or the browser knows none). */
export function barred() { try { navigator.getGamepads(); return false; } catch { return true; } }
/** Which of them is in his hands (-1: none yet): the input code says so, the drawn controller and the rumble follow. */
export const grip = { at: -1 };
export function safeStore() { try { return globalThis.localStorage || null; } catch { return null; } }

/** The controls awake in a HUD mode. */
export function awake(mode, side = 'O') {
  const g = groupsFor(mode, side);
  return CONTROLS.filter((c) => c.in === mode || g.includes(c.group) && (!c.only || c.only === mode));
}

/** What a key does now. A key the player has given to something is that and nothing else; only then does a second key count. */
export function controlFor(keys, code, mode, side) { const list = awake(mode, side); return list.find((c) => keys[c.id] === code) || list.find((c) => c.alt === code); }

/**
 * Which of the five throwing buttons belongs to whom: men = [{ id, u, back }] with u from left to right. The back is at the bottom,
 * the others lie under the thumb as they stand on the field; a fourth one out wide on the right is on the shoulder of that side.
 */
export function hands(men, out = new Map()) {
  out.clear(); const back = men.find((m) => m.back), wide = men.filter((m) => m !== back).sort((a, b) => a.u - b.u), way = [[], [1], [1, 3], [1, 2, 3], [1, 2, 3, 5], [1, 2, 4, 3, 5]][Math.min(5, wide.length)];
  wide.slice(0, 5).forEach((m, i) => out.set(m.id, way[i])); if (back) out.set(back.id, wide.length < 5 ? 4 : 0); return out;
}

/** Controls that would fire together if `id` used `code`: same key (or pad button), and a moment when both are awake. */
export function conflicts(keys, id, code) {
  const out = new Set();
  for (const [mode, side] of MOMENTS) {
    const list = awake(mode, side);
    if (!list.some((c) => c.id === id)) continue;
    for (const c of list) if (c.id !== id && keys[c.id] === code) out.add(c.id);
  }
  return [...out];
}
/** Another button for a control. What had it in the same moments takes the old one, so nothing is left without. The sticks, the trigger that sprints and Start stay what they are. */
export function rebind(pads, id, btn) {
  const who = conflicts(pads, id, btn); if (PAD[btn] === undefined || btn === 'START' || ![id, ...who].every((x) => movable(CONTROL[x]))) return pads;
  const out = { ...pads, [id]: btn }; for (const x of who) out[x] = pads[id]; return out;
}
const MOMENTS = [['offPre', 'O'], ['defPre', 'D'], ['pass', 'O'], ['mesh', 'O'], ['rpo', 'O'], ['run', 'O'], ['air', 'O'], ['air', 'D'], ['def', 'D'], ['kick', 'O'], ['field', 'D']];

const NAMES = {
  Space: 'Space', ShiftLeft: 'Shift', ShiftRight: 'R Shift', ControlLeft: 'Ctrl', ControlRight: 'R Ctrl', AltLeft: 'Alt', AltRight: 'R Alt', MetaLeft: 'Cmd', MetaRight: 'R Cmd',
  Enter: 'Enter', Escape: 'Esc', Tab: 'Tab', Backspace: 'Back', CapsLock: 'Caps', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: 'Left', ArrowRight: 'Right',
  Comma: ',', Period: '.', Slash: '/', Semicolon: ';', Quote: "'", BracketLeft: '[', BracketRight: ']', Minus: '-', Equal: '=', Backslash: '\\', Backquote: '`',
};
/** What is printed on his keyboard, where the browser tells (a French W is a Z). Comes true when it is not what stands on an American one. */
let print = null;
export const printed = Promise.resolve().then(() => globalThis.navigator?.keyboard?.getLayoutMap?.()).then((m) => { print = m || null; return ['W', 'A', 'Q', 'Y', 'Z', 'M'].some((k) => m && m.get(`Key${k}`) !== k.toLowerCase()); }).catch(() => false);
export function keyName(code) {
  if (!code) return 'None';
  if (NAMES[code]) return NAMES[code];
  if (code.startsWith('Key')) return (print?.get(code) || code.slice(3)).toUpperCase();
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return `Num ${code.slice(6)}`;
  return code;
}
