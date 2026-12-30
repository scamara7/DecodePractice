// The kicking meter, drawn on the same ruler as everything else. Yards while the power climbs, with a white
// post at the power that just gets there; then a center line to strike through.

import { node, refs, htmlCell, textCell, classCell, scaleCell, slideCell, clamp } from './dom.js';
import { rulerSVG } from './ruler.js';
import { caps } from './prompts.js';

const SAY = { aim: 'Aim, then kick', power: 'Set the power', accuracy: 'Strike on the line' };
const NAME = { fieldgoal: 'Field goal', pat: 'Extra point', punt: 'Punt', kickoff: 'Kickoff', safetykick: 'Free kick', onside: 'Onside kick' };

export function createKick(env) {
  const el = node(`<div class="kickm"><p><span><i data-ref="name"></i><b data-ref="say"></b></span><b class="n" data-ref="dist"></b></p>
    <div class="km"><div class="bar"><u data-ref="fill"></u></div><div data-ref="marks"></div>${rulerSVG({ from: 0, to: 60, minor: 2, mid: 10, major: 10, h: 24 })}<div class="ptr-t" data-ref="ptr"><s></s></div></div></div>`);
  const r = refs(el);
  const c = { show: classCell(el, 'show'), name: textCell(r.name), say: htmlCell(r.say), dist: textCell(r.dist), fill: scaleCell(r.fill), marks: htmlCell(r.marks), ptr: slideCell(r.ptr) };

  let key = '';
  return {
    el, get key() { return key; },
    update(m, blocked) {
      const k = blocked || m.mode !== 'kick' ? null : m.kick;
      c.show(!!k); key = k ? 'kick' : '';
      if (!k) return;
      const strike = k.stage === 'accuracy', aim = k.stage === 'aim';
      c.name(NAME[k.type] || 'Kick'); c.say(caps(env, 'kick') + (SAY[k.stage] || ''));
      c.dist(strike ? '' : aim ? `${Math.round(k.distance || 0)} yd` : k.yards !== undefined ? `${Math.round(k.yards)} yd` : k.reach ? `${Math.round((k.power || 0) * k.reach)} yd` : `${Math.round((k.power || 0) * 100)}%`);
      c.marks(strike ? '<i class="mid"></i>' : aim ? '<i class="need" style="left:50%"></i>' : k.need ? `<i class="need" style="left:${(clamp(k.need, 0, 1) * 100).toFixed(1)}%"></i>` : '');
      c.fill(strike || aim ? 0 : clamp(k.power || 0, 0, 1));
      c.ptr(strike ? clamp((k.accuracy || 0) / 2 + 0.5, 0, 1) : aim ? clamp((k.aim || 0) / 2 + 0.5, 0, 1) : clamp(k.power || 0, 0, 1));
    },
  };
}
