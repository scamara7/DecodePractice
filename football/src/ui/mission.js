// Before the first snap of a situation: where it stands in four figures and what has to be done, while the man who has to do it stands
// there. A tap, a key or a button, and it runs.
import { node, refs, htmlCell, classCell, esc, clockText, replay } from './dom.js';
import { icon } from './icons.js';
import { hint, mouseGlyph } from './prompts.js';
import { GROUPS, starsOf, told } from '../football/moments.js';

const NTH = ['', '1st', '2nd', '3rd', '4th'];
/** The figures: [what, how much]. */
function figures(M) {
  const d = M.score[0] - M.score[1], y = Math.round(M.own), two = M.goal === 'two', q = M.q || 4, down = M.down || 1, togo = Math.min(M.togo ?? 10, 100 - y);
  return [[d < 0 ? 'Down' : d ? 'Up' : 'Level at', d ? Math.abs(d) : M.score[0]], two ? ['One play', '2 pts'] : q > 4 ? ['Overtime', 'OT'] : q < 4 ? [`Quarter ${q}`, clockText(M.clock)] : ['Left', clockText(M.clock)],
    two ? ['From the', 2] : [M.theirs ? 'Their ball' : y > 50 ? 'Their' : y === 50 ? 'From' : 'Your own', y > 50 ? 100 - y : y], two ? null : down > 1 || togo < 10 ? [`${NTH[down]} and`, 100 - y <= togo ? 'Goal' : togo] : q === 4 ? ['Timeouts', M.tos[0]] : null].filter(Boolean);
}
export function createMission() {
  const el = node('<section class="mission"><div class="mi-in" data-ref="box"></div></section>'), r = refs(el), html = htmlCell(r.box), on = classCell(el, 'show'); let was = null;
  return {
    el,
    update(m, hidden) {
      const M = !hidden && m.mission && m.trials?.on || null; on(!!M); if (M === was) return; was = M; if (!M) return; const T = m.trials, had = T.mask(M), g = GROUPS.find((x) => x.id === (M.group || M.id.replace(/\d+$/, '')));
      html(`<p class="mi-k"><b>${M.day ? 'Daily drive' : esc(g.name)}</b></p><h1>${esc(told(M, M.title))}</h1><div class="mi-f">${figures(M).map(([l, v], i) => `<span style="--i:${i}"><i>${l}</i><b class="n">${v}</b></span>`).join('')}</div>
        <div class="goals">${starsOf(M).map((x, k) => `<div class="goal${had >> k & 1 ? ' got' : ''}" style="--i:${k}">${icon('star')}<span>${esc(told(M, x))}</span></div>`).join('')}</div><p class="mi-go">${hint('A', 'Space')}${mouseGlyph('l')}<b>Start</b><i>Tap to start</i></p>`); replay(r.box, 'in');
    },
  };
}
