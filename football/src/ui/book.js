// Every play and call practice can offer: the game's own list when it hands one over, else the playbook itself.
import { OFFENSE, DEFENSE } from '../football/playbook/index.js';
import { playCard, callCard } from '../app/cards.js';
import { groupsOf } from './sample-plays.js';

let own = null;
export function bookOf(model) {
  if (model?.playbook?.off?.length && model.playbook.def?.length) return model.playbook;
  return (own ||= { off: groupsOf(OFFENSE.map(playCard)), def: groupsOf(DEFENSE.map((c) => callCard(c))) });
}
export const findIn = (groups, id) => { for (const g of groups) for (const p of g.plays) if (p.id === id) return p; return null; };
