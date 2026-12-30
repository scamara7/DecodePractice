// A touchdown or a takeaway fills the picture for a second and a half: the referee's stripes sweep through, the team's colours
// come behind them, its sign lands, the word stands up letter by letter, and when it all leaves to the right the man who did it is
// there. Under the score, which keeps rolling. Only transform and opacity move, and nothing is there while it is not on (css/moment.css).
import { node, refs, replay, esc } from './dom.js';
import { logoSVG } from '../football/logos.js';

/** How long it covers the picture, seconds. */
export const MOMENT = 1.5;

export function createMoment() {
  const el = node(`<div class="mo" aria-hidden="true"><div class="mo-b">${'<i></i>'.repeat(4)}</div><div class="mo-in"><div class="mo-r"><b data-ref="a"></b><b data-ref="b"></b></div><div class="mo-l" data-ref="logo"></div><p class="mo-w" data-ref="word"></p><p class="mo-d" data-ref="line"></p></div></div>`), r = refs(el); let on = false;
  /** t: the team it belongs to; word: 'Touchdown'; line: who and how far. */
  function go(t, word, line) {
    const c = t.colors, n = Math.max(6, word.length); for (const [k, v] of [['--bg', c.primary], ['--fg', c.onPrimary], ['--c2', c.secondary], ['--c3', c.accent], ['--dk', c.dark], ['--n', n]]) el.style.setProperty(k, v);
    r.logo.innerHTML = logoSVG(t.id, { size: 100, detail: 'full' }); r.word.innerHTML = [...word].map((q, i) => `<i style="--i:${i}">${q === ' ' ? '&nbsp;' : esc(q)}</i>`).join('');
    r.a.textContent = r.b.textContent = `${word} `.repeat(4); r.line.textContent = line || ''; replay(el, 'fire'); on = true;
  }
  /** He is already at the next play. */
  function stop() { if (on) { on = false; el.classList.remove('fire'); } }
  return { el, go, stop };
}
