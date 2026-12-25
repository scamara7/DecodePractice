// What the 22 men do when the ball is not live: line up, get set, walk back after the whistle.
import { hold } from './common.js';

export function betweenBrain(sim, e, dt) {
  if (e.state !== 'up' || e.body) return;
  hold(e);
}
