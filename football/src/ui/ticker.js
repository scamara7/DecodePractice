// Their drive in three seconds: one line for each play that mattered, where the worth of a play always stands, with the ones before it
// above, and over them how many plays and yards it has been so far.
import { node, refs, htmlCell, textCell, classCell, attrCell, replay, esc } from './dom.js';

const BEFORE = 3, GOOD = new Set(['punt', 'int', 'fumble', 'sack', 'inc']); // how many old lines stay to be read; what he likes to hear about them

export function createTicker(env, bus) {
  const el = node(`<section class="tick" aria-live="polite"><p><b data-ref="sum"></b><span class="n" data-ref="far"></span></p><ol data-ref="list"></ol><div class="tick-n" data-ref="now"></div></section>`), r = refs(el);
  const c = { show: classCell(el, 'show'), now: htmlCell(r.now), sum: textCell(r.sum), far: textCell(r.far), tone: attrCell(el, 'data-tone') }; let was = null, at = -1, up = false;
  /** The number in front: yards, or the points it was worth to them. */
  const figure = (x) => { const p = x.points ? x.points[0] + x.points[1] : 0, y = Math.round(x.y || 0); return p ? `<b class="n">+${p}</b>` : x.how === 'flag' ? '<i class="stripes"></i>' : ['run', 'pass', 'sack', 'scramble'].includes(x.how) ? `<b class="n">${y > 0 ? '+' : y < 0 ? '−' : ''}${Math.abs(y)}</b>` : ''; };
  const small = (x) => `<li><span class="n">${figure(x)}</span><b>${esc(x.text)}</b><i>${esc(x.at)}</i></li>`;
  return {
    el,
    update(m, blocked) {
      const P = blocked ? null : m.paper; c.show(!!P); if (!P) { was = null; at = -1; return; } const x = P.rows[P.i], open = !!x.before && !x.known; if (P === was && P.i === at && open === up) return; // up: the ball is on its way to the posts
      const last = P.i === P.rows.length - 1, against = m.userTeam !== null && P.team !== m.userTeam, good = GOOD.has(x.how) || x.good === false, points = !open && x.points && x.points[0] + x.points[1] > 0, his = points && x.points[m.userTeam] > 0;
      if (P !== was) { const t = m.teams[P.team]; el.style.setProperty('--team', t.colors.primary); el.style.setProperty('--on-team', t.colors.onPrimary); c.sum(`${t.city} ball`); }
      c.far(x.plays > 1 ? `${x.plays} plays, ${x.yards} yard${Math.abs(x.yards) === 1 ? '' : 's'}` : ''); r.list.innerHTML = P.rows.slice(Math.max(0, P.i - BEFORE), P.i).map(small).join(''); c.tone(points || last && good && !open ? (his || !points && against ? 'good' : 'bad') : 'info');
      c.now(open ? `<div><h2>${esc(x.before)}</h2><p>${esc(x.at || 'On the way')}</p></div>` : `${figure(x)}<div><h2>${esc(x.text)}</h2><p>${esc(last && P.out ? P.out : x.at)}</p></div>`);
      replay(r.now, 'in'); bus.emit('sound', { name: 'move' }); was = P; at = P.i; up = open;
    },
    get key() { return at >= 0 ? `tick${at}` : ''; },
  };
}
