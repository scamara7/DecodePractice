// Every control in the game, in one table. The input code reads it to turn buttons into actions, the
// interface reads it to draw prompts and the remapping screen, so the two can never disagree.
//
// A control has an id, the action it sends, the group (moment of play) it belongs to, a default key and a pad
// button. `only` narrows it to one HUD mode. The same key may serve several controls as long as no moment
// needs both. On a pad the right trigger is sprint, except for a quarterback in the pocket, where it throws.

export const GROUPS = [
  { id: 'move', label: 'Moving' },
  { id: 'line', label: 'At the line' },
  { id: 'pass', label: 'Quarterback' },
  { id: 'run', label: 'Ball carrier' },
  { id: 'catch', label: 'Ball in the air' },
  { id: 'def', label: 'Defense' },
  { id: 'kick', label: 'Kicking' },
  { id: 'field', label: 'Fielding a punt' },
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
  { id: 'audible', label: 'Audible', group: 'line', key: 'KeyX', pad: 'X', ui: 'audible' },
  { id: 'adjust', label: 'Protection or coverage', group: 'line', key: 'KeyC', pad: 'Y', ui: 'adjust' },
  { id: 'flip', label: 'Flip the play', group: 'line', key: 'KeyF', pad: 'RB', ui: 'flip', only: 'offPre' },
  { id: 'preEyes', label: 'Choose the first read', group: 'line', key: 'KeyE', pad: 'LB', action: 'nextRead', only: 'offPre' },
  { id: 'preSwitch', label: 'Switch defender', group: 'line', key: 'KeyQ', pad: 'B', action: 'switch', only: 'defPre' },

  { id: 'charge', label: 'Throw (hold, let go)', group: 'pass', key: 'Space', pad: 'RT', hold: true, start: 'chargeStart', end: 'chargeEnd' },
  { id: 'nextRead', label: 'Next read', group: 'pass', key: 'KeyE', pad: 'LB', action: 'nextRead' },
  { id: 'prevRead', label: 'Previous read', group: 'pass', key: 'KeyQ', pad: 'RB', action: 'prevRead' },
  { id: 'pumpfake', label: 'Pump fake', group: 'pass', key: 'KeyC', pad: 'X', action: 'pumpfake' },
  { id: 'tuck', label: 'Tuck and run', group: 'pass', key: 'KeyR', pad: 'A', action: 'tuck' },
  { id: 'throwAway', label: 'Throw it away', group: 'pass', key: 'KeyF', pad: 'B', action: 'throwAway' },

  { id: 'jukeL', label: 'Juke left', group: 'run', key: 'KeyQ', pad: 'RSTICK', action: 'jukeL' },
  { id: 'jukeR', label: 'Juke right', group: 'run', key: 'KeyE', pad: 'RSTICK', action: 'jukeR' },
  { id: 'truck', label: 'Lower the pads', group: 'run', key: 'KeyR', pad: 'LB', action: 'truck' },
  { id: 'stiffarm', label: 'Stiff arm', group: 'run', key: 'KeyF', pad: 'A', action: 'stiffarm' },
  { id: 'spin', label: 'Spin', group: 'run', key: 'KeyC', pad: 'B', action: 'spin' },
  { id: 'hurdle', label: 'Hurdle', group: 'run', key: 'Space', pad: 'Y', action: 'hurdle' },
  { id: 'dive', label: 'Dive', group: 'run', key: 'KeyV', pad: 'X', action: 'dive' },
  { id: 'slide', label: 'Slide', group: 'run', key: 'KeyX', pad: 'RB', action: 'slide' },

  { id: 'catchSecure', label: 'Secure it', group: 'catch', key: 'Space', pad: 'A', action: 'catchSecure' },
  { id: 'catchHigh', label: 'High point', group: 'catch', key: 'KeyR', pad: 'Y', action: 'catchHigh' },
  { id: 'catchRun', label: 'Catch on the run', group: 'catch', key: 'KeyF', pad: 'X', action: 'catchRun' },

  { id: 'tackle', label: 'Wrap up', group: 'def', key: 'Space', pad: 'A', action: 'tackle' },
  { id: 'hitstick', label: 'Big hit', group: 'def', key: 'KeyR', pad: 'RSTICK', action: 'hitstick' },
  { id: 'switch', label: 'Switch defender', group: 'def', key: 'KeyQ', pad: 'B', action: 'switch' },
  { id: 'swat', label: 'Swat', group: 'def', key: 'KeyF', pad: 'RB', action: 'swat' },
  { id: 'pick', label: 'Play the ball', group: 'def', key: 'KeyE', pad: 'Y', action: 'pick' },
  { id: 'defDive', label: 'Dive tackle', group: 'def', key: 'KeyV', pad: 'X', action: 'dive' },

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
    case 'pass': return ['move', 'pass', 'any'];
    case 'run': return ['move', 'run', 'any'];
    case 'air': return ['move', side === 'D' ? 'def' : 'catch', 'any'];
    case 'def': return ['move', 'def', 'any'];
    case 'kick': return ['kick', 'any'];
    case 'field': return ['move', 'field', 'any'];
    default: return ['any'];
  }
}

const STORE = 'padlevel.keys';
export const defaultKeys = () => Object.fromEntries(CONTROLS.map((c) => [c.id, c.key]));
export function loadKeys(store = safeStore()) {
  const keys = defaultKeys();
  try {
    const saved = JSON.parse(store?.getItem(STORE) || '{}');
    for (const id of Object.keys(keys)) if (typeof saved[id] === 'string') keys[id] = saved[id];
  } catch { /* a damaged entry just means the defaults */ }
  return keys;
}
export function saveKeys(keys, store = safeStore()) {
  try { store?.setItem(STORE, JSON.stringify(keys)); } catch { /* private browsing: the change lasts the session */ }
}
export function safeStore() { try { return globalThis.localStorage || null; } catch { return null; } }

/** The controls awake in a HUD mode. */
export function awake(mode, side = 'O') {
  const g = groupsFor(mode, side);
  return CONTROLS.filter((c) => g.includes(c.group) && (!c.only || c.only === mode));
}

/** Controls that would fire together if `id` used `code`: same key, and a moment when both are awake. */
export function conflicts(keys, id, code) {
  const out = new Set();
  for (const [mode, side] of MOMENTS) {
    const list = awake(mode, side);
    if (!list.some((c) => c.id === id)) continue;
    for (const c of list) if (c.id !== id && keys[c.id] === code) out.add(c.id);
  }
  return [...out];
}
const MOMENTS = [['offPre', 'O'], ['defPre', 'D'], ['pass', 'O'], ['run', 'O'], ['air', 'O'], ['air', 'D'], ['def', 'D'], ['kick', 'O'], ['field', 'D']];

const NAMES = {
  Space: 'Space', ShiftLeft: 'Shift', ShiftRight: 'R Shift', ControlLeft: 'Ctrl', ControlRight: 'R Ctrl', AltLeft: 'Alt', AltRight: 'R Alt', MetaLeft: 'Cmd', MetaRight: 'R Cmd',
  Enter: 'Enter', Escape: 'Esc', Tab: 'Tab', Backspace: 'Back', CapsLock: 'Caps', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: 'Left', ArrowRight: 'Right',
  Comma: ',', Period: '.', Slash: '/', Semicolon: ';', Quote: "'", BracketLeft: '[', BracketRight: ']', Minus: '-', Equal: '=', Backslash: '\\', Backquote: '`',
};
export function keyName(code) {
  if (!code) return 'None';
  if (NAMES[code]) return NAMES[code];
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return `Num ${code.slice(6)}`;
  return code;
}
