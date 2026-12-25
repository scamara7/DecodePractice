// What the player has already shown he knows. A hint is retired once its action has been done a few times,
// and stays retired between visits.
import { safeStore } from '../input/bindings.js';

const KEY = 'padlevel.learned';

export function createLearned(store = safeStore()) {
  let n = {};
  try { n = JSON.parse(store?.getItem(KEY) || '{}') || {}; } catch { n = {}; }
  const save = () => { try { store?.setItem(KEY, JSON.stringify(n)); } catch { /* private browsing */ } };
  return {
    count: (id) => n[id] || 0,
    did(id) { if ((n[id] || 0) < 20) { n[id] = (n[id] || 0) + 1; save(); } },
    reset() { n = {}; save(); },
  };
}

// In order of importance: the first one that applies is the one shown.
//   mode, side: when it applies.  after: hints that must be retired first.  by: actions that count.  times: how many.
//   text: { touch, pad, keys }, where {id} is replaced by the picture of that control.
export const HINTS = [
  { id: 'snap', mode: 'offPre', by: ['snap'], times: 2, text: {
    touch: 'Read the defense, then tap Snap. Tap a receiver first if you want to change his route.',
    pad: '{snap} snaps the ball. {adjust} changes the protection.', keys: '{snap} snaps the ball. Click a receiver to change his route.' } },
  { id: 'look', mode: 'pass', by: ['look', 'nextRead', 'prevRead'], times: 4, text: {
    touch: 'Tap a receiver to look at him. The safeties are watching your eyes.',
    pad: 'Right stick moves your eyes. {nextRead} goes to the next read. The safeties are watching.', keys: 'Point at a receiver to look at him, or press {nextRead}. The safeties are watching.' } },
  { id: 'charge', mode: 'pass', after: ['look'], by: ['chargeEnd'], times: 4, text: {
    touch: 'Hold Throw, let go as he makes his cut. Short hold is touch, long hold is a bullet.',
    pad: 'Hold {charge}, let go as he makes his cut. Short hold is touch, long hold is a bullet.', keys: 'Hold {charge} or the mouse button, let go as he makes his cut. Longer is harder.' } },
  { id: 'jaws', mode: 'pass', after: ['charge'], by: ['chargeEnd'], times: 7, text: {
    all: 'The brackets on a receiver are his space. Wide apart, he is open. Shut, he is covered.' } },
  { id: 'escape', mode: 'pass', after: ['jaws'], by: ['throwAway', 'tuck', 'pumpfake'], times: 2, text: {
    touch: 'Slide off Throw while you hold it: down throws it away, left tucks and runs, up is a pump fake.',
    pad: '{throwAway} throws it away. {tuck} tucks and runs. {pumpfake} is a pump fake.', keys: '{throwAway} throws it away. {tuck} tucks and runs. {pumpfake} is a pump fake.' } },
  { id: 'moves', mode: 'run', by: ['skill', 'jukeL', 'jukeR', 'truck', 'spin', 'stiffarm', 'hurdle', 'dive'], times: 6, text: {
    touch: 'Push the stick to its edge to sprint. Flick on the right: sideways to juke, up to lower your pads, down to spin.',
    pad: 'Flick the right stick: sideways to juke, up to lower your pads, down to spin. {hurdle} hurdles.', keys: '{jukeL} {jukeR} juke, {truck} lowers your pads, {spin} spins, {hurdle} hurdles.' } },
  { id: 'air', mode: 'air', side: 'O', by: ['catchHigh', 'catchSecure', 'catchRun'], times: 3, text: {
    touch: 'You are the receiver now. High point it in a crowd, secure it over the middle.',
    all: 'You are the receiver now. {catchHigh} goes up for it, {catchSecure} protects it, {catchRun} keeps running.' } },
  { id: 'defpre', mode: 'defPre', by: ['switch', 'adjust'], times: 2, text: {
    touch: 'Tap Switch until you have the man you want. Coverage changes how he plays.',
    all: '{preSwitch} picks your man. {adjust} changes the coverage.' } },
  { id: 'tackle', mode: 'def', by: ['tackle', 'hitstick', 'dive', 'swat', 'pick'], times: 5, text: {
    touch: 'Wrap up is safe. Flick up on it for the big hit: miss and he is gone.',
    pad: '{tackle} wraps up. Right stick up is the big hit: miss and he is gone.', keys: '{tackle} wraps up. {hitstick} is the big hit: miss and he is gone.' } },
  { id: 'kick', mode: 'kick', by: ['kickSwing', 'kick'], times: 3, text: {
    touch: 'Drag to aim. Tap Kick to start, tap at the power you want, tap again on the center line.',
    all: 'Aim left or right. {kick} starts it, {kick} sets the power, {kick} on the center line strikes it.' } },
];

export function pickHint(mode, side, learned) {
  const done = (id) => { const h = HINTS.find((x) => x.id === id); return h.by.reduce((s, a) => s + learned.count(a), 0) >= h.times; };
  return HINTS.find((h) => h.mode === mode && (!h.side || h.side === side) && !done(h.id) && (h.after || []).every(done)) || null;
}
