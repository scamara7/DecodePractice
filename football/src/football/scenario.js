// Puts a simulation into one exact situation: any play against any call, anywhere on the field.
// Practice mode, the tests and the film tool all start plays through here.
import { Sim } from '../sim/sim.js';
import { YD, FIELD } from '../core/units.js';

/**
 * @param {{seed?:number, off:string, def:string, flip?:boolean, spot?:number, hash?:number, down?:number, toGo?:number,
 *          home?:string, away?:string, settings?:object, animate?:object, sim?:Sim, adjust?:object}} o
 *   spot = yards from the offense's own goal line, hash = metres from the middle (+x), team 0 has the ball going +z.
 * @returns {Sim} standing at the line, phase 'presnap'. Call sim.game.snap() to go.
 */
export function scenario({ seed = 1, off, def, flip = false, spot = 35, hash = 0, down = 1, toGo = 10, home, away, settings = {}, animate = null, sim = null, adjust = null }) {
  sim = sim || new Sim({ seed, home, away, animate, settings: { fast: true, auto: true, ...settings } });
  const g = sim.game;
  g.choice = null; g.possession = 0; g.attack = 1; g.quarter = 1; g.clock = sim.settings.quarterLen; // no coin toss is waiting for an answer
  g.los = -FIELD.GOAL_Z + spot * YD; g.ballX = hash; g.down = down; g.setSticks();
  if (toGo !== 10) g.first = Math.min(FIELD.GOAL_Z, g.los + toGo * YD);
  g.playCall(); g.callPlay('O', off, flip); g.callPlay('D', def); if (adjust) g.call.adjust = adjust;
  g.lined = false; g.setPlay(); sim.takeEvents(); // everybody stands exactly where the play wants him: no shift from another look
  return sim;
}

/** Run the current play to the whistle. each(sim) is called after every tick. Returns the result record. */
export function runPlay(sim, { max = 15, each = null, events = null } = {}) {
  const g = sim.game;
  if (g.phase === 'presnap') g.snap();
  const n = g.playNo;
  while (g.phase === 'live' && g.playNo === n && sim.play.t < max) {
    sim.step();
    for (const e of sim.takeEvents()) if (events) events.push({ ...e, at: sim.play.t });
    if (each) each(sim);
  }
  return g.result;
}
