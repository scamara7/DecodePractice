// What a body can do and when it happens. Safe to import anywhere: no files, no library needed.
//
// ACTIONS[name] = { dur, ...key moments in seconds } at the authored speed. When the simulation starts an action with
// another duration the animator stretches it, and every key moment scales by act.dur / dur (see actionTime).
import { TIMES } from './action-times.js';

/** Contract name -> [authored clip, true when it is the mirror image]. Celebrations are picked per man. */
const SIDES = {
  jukeL: ['jukeL', false], jukeR: ['jukeL', true], spinL: ['spinL', false], spinR: ['spinL', true],
  stiffarmL: ['stiffarmL', false], stiffarmR: ['stiffarmL', true], swimL: ['swimL', false], swimR: ['swimL', true],
};
/** Ways to be happy that need neither a ball nor a second man. */
export const JOYS = ['joyJump', 'joyPump', 'joyLoud', 'joyFlex', 'joyPound', 'joyDance', 'joyHammer', 'joyStomp'];
const joyOf = (id) => JOYS[Math.abs(id * 5 + 1) % JOYS.length];
/** How long this man's own way of celebrating takes, in seconds. */
export const celebrateTime = (id) => TIMES[joyOf(id)].dur;

export const ACTIONS = { ...TIMES, celebrate: { ...TIMES.joyLoud } };
for (const [name, [clip]] of Object.entries(SIDES)) ACTIONS[name] = { ...TIMES[clip] };
Object.freeze(ACTIONS);

/** Fills out with { clip, mirrored } for an action the simulation asked for; clip is '' when there is none. */
export function findClip(act, id, out) {
  if (act.clip && TIMES[act.clip]) { out.clip = act.clip; out.mirrored = act.side === 'R'; return out; } // one of several ways to do it, chosen by the simulation
  const s = SIDES[act.name];
  out.mirrored = s ? s[1] : act.side === 'R';
  if (s) out.clip = s[0];
  else if (TIMES[act.name]) out.clip = act.name;
  else if (act.name.startsWith('celebrate')) out.clip = joyOf(id);
  else out.clip = '';
  return out;
}

/** When a key moment happens in an action started with this duration. */
export const actionTime = (name, moment, dur = ACTIONS[name].dur) => ACTIONS[name][moment] * dur / ACTIONS[name].dur;
