// After the whistle: what it was worth, in type that can be read out of the corner of an eye, while the pile gets up. It stops
// nothing: the next cards are there a moment later. How much it measured and the sentence of coaching wait behind "Why", over
// the next cards. Also the full-width moment for a touchdown or a takeaway, and the callouts pinned to the action during a play.

import { node, refs, htmlCell, classCell, moveCell, attrCell, textCell, lineCell, replay, esc, clamp } from './dom.js';
import { box, free, nearest } from './places.js';
import { gaugeHTML } from './ruler.js';
import { icon } from './icons.js';
import { hint } from './prompts.js';

export function createPostplay(env) {
  const el = node(`<div class="post"><div class="moment" data-ref="moment" aria-hidden="true"><div class="bars">${'<i></i>'.repeat(12)}</div><b data-ref="momentT"></b></div>
    <section class="result" data-ref="result" aria-live="polite">
      <div class="res-head" data-ref="head"></div><div class="res-who" data-ref="who"></div><div class="res-rows" data-ref="rows"></div><div class="res-gauges" data-ref="gauges"></div><p class="res-coach" data-ref="coach"></p>
      <div class="res-act" data-ref="act"><button class="btn ink" data-ui="replay" data-pad="X" data-focus>${hint('X')}${icon('replay')}Replay</button><button class="btn ink two" data-ui="two" data-pad="Y" data-focus>${hint('Y')}<b class="n">2</b>Go for two</button><button class="btn ink" data-ui="film" data-pad="Y" data-focus>${hint('Y')}${icon('film')}Film</button><button class="btn ink again" data-ui="again" data-pad="B" data-focus>${hint('B')}<span data-ref="again"></span></button><button class="btn flag" data-ui="next" data-pad="A" data-focus data-default>${hint('A')}<span data-ref="next">Next play</span></button></div>
    </section></div>`);
  const r = refs(el);
  const c = { show: classCell(r.result, 'show'), brief: classCell(r.result, 'brief'), head: htmlCell(r.head), gauges: htmlCell(r.gauges), who: htmlCell(r.who), rows: htmlCell(r.rows), next: textCell(r.next), only: classCell(r.act, 'only'), again: textCell(r.again), four: classCell(r.act, 'four'), hasW: classCell(r.who, 'has'), coach: textCell(r.coach), tone: attrCell(r.result, 'data-tone'), hasG: classCell(r.gauges, 'has'), hasC: classCell(r.coach, 'has'), two: classCell(r.act, 'may2') };
  let shown = null, timer = 0, key = '', n = 0;

  function moment(m, res) {
    const t = m.teams[res.team ?? m.game.possession ?? 0];
    r.moment.style.setProperty('--bg', t.colors.primary);
    r.moment.style.setProperty('--fg', t.colors.onPrimary);
    r.momentT.textContent = res.title;
    // Extra-condensed caps average 0.43em a letter, so the word always fills the screen edge to edge.
    r.momentT.style.setProperty('--n', Math.max(5, res.title.length));
    replay(r.moment, 'go');
  }

  function update(m, dt, blocked) {
    const why = env.why ? m.last : null, res = why || m.result; c.brief(!why && !m.result?.next); if (res && c.act !== !!why) { c.act = !!why; c.next(why ? 'Back' : res.next || 'Next'); }
    // Behind a menu the card only steps aside: forgetting it would play the whole moment again on the way back.
    if (blocked && res) { c.show(false); key = ''; return; }
    if (res !== shown) {
      if (res && (!shown || shown.title !== res.title || shown.detail !== res.detail)) {
        const big = res.tone === 'big' && !why;
        if (big && !env.still) { moment(m, res); timer = 1.25; } else timer = 0;
        c.tone(res.tone || 'info');
        const t = m.teams[res.team ?? m.game.possession ?? 0];
        r.result.style.setProperty('--team', t.colors.primary); r.result.style.setProperty('--on-team', t.colors.onPrimary);
        const y = typeof res.yards === 'number' ? Math.round(res.yards) + 0 : res.yards; // rounded first: there is no minus nothing
        const fig = typeof y === 'number' ? `<b class="res-fig n">${y > 0 ? '+' : y < 0 ? '−' : ''}${Math.abs(Math.round(y))}</b>` : res.tone === 'flag' ? '<i class="stripes"></i>' : '';
        c.head(`${fig}<div><h2>${esc(res.title)}</h2>${res.detail ? `<p>${esc(res.detail)}</p>` : ''}</div>`);
        const g = (res.gauges || []).slice(0, 3);
        c.gauges(g.map((x) => gaugeHTML(x)).join('')); c.hasG(g.length > 0);
        c.who(res.who ? `<b class="n" style="background:${m.teams[res.who.team ?? 0].colors.primary};color:${m.teams[res.who.team ?? 0].colors.onPrimary}">${res.who.num}</b><span>${esc(res.who.name)} <i>${esc(res.who.line)}</i></span>` : ''); c.hasW(!!res.who);
        c.rows((res.rows || []).length ? `<div class="rr hd">${[1, 0].map((i) => `<b style="background:${m.teams[i].colors.primary};color:${m.teams[i].colors.onPrimary}">${esc(m.teams[i].abbr)}</b>`).join('<span></span>')}</div>` + res.rows.map(([label, a, b]) => `<div class="rr"><b class="n">${a}</b><span>${esc(label)}</span><b class="n">${b}</b></div>`).join('') : '');
        c.next(why ? 'Back' : res.next || 'Next'); c.only(!!res.next); c.two(!!res.two && !why); c.again(res.again?.label || ''); c.four(!!res.again);
        c.coach(res.coach || ''); c.hasC(!!res.coach); n++;
      }
      shown = res;
    }
    if (timer > 0) timer -= dt;
    c.show(!!res && timer <= 0); key = res && timer <= 0 ? `result${n}` : '';
  }
  return { el, update, card: r.result, /** '' while no card is up, and a new one with every card. */ get key() { return key; } };
}

const CALLOUTS = 3, W = 6.6, H = 3.3; // of the box, in rem
/** Measurements pinned to the action. Each asks for room near its point: not on a man who matters, not on a marker, not on
 *  anything with a place of its own. The one that finds none is not shown. */
export function createCallouts(env) {
  const el = node('<div class="callouts" aria-hidden="true"></div>');
  const pool = Array.from({ length: CALLOUTS }, () => {
    const e = node('<div class="co" hidden><i class="co-line"></i><div class="co-box"></div></div>'); el.append(e);
    return { e, show: attrCell(e, 'hidden'), move: moveCell(e), box: htmlCell(e.querySelector('.co-box')), line: lineCell(e.querySelector('.co-line')), was: { x: 0, y: 0 }, x: 0, y: 0, id: null };
  }), blocks = [];
  function update(m, dt, blocked, markers = null) {
    const list = blocked ? [] : m.callouts || [], { rem } = env.layout, w = W * rem, h = H * rem; if (!list.length) { for (const c of pool) { c.show(''); c.id = null; } return; }
    blocks.length = 0; for (const b of env.places.blocks) blocks.push(b); for (const b of m.keep || []) blocks.push(b); if (markers) for (const b of markers) blocks.push(b);
    for (let i = 0; i < CALLOUTS; i++) {
      const c = pool[i], x = list[i]; if (!x) { c.show(''); c.id = null; continue; }
      const fresh = c.id !== x.id || c.at !== x.at, dock = x.x === undefined; if (fresh) { c.id = x.id; c.at = x.at; c.was.x = c.was.y = 0; }
      const wx = dock ? env.inside.x0 + 4 : x.x + 1.1 * rem, wy = dock ? env.bugBottom + 3 * rem : x.y - 1.1 * rem - h, s = nearest(wx, wy, w, h, blocks, env.inside, { air: 4, down: 1.1, was: fresh ? null : c.was, far: 11 * rem });
      if (!s) { c.show(''); c.id = null; continue; }
      c.was.x = s.x - wx; c.was.y = s.y - wy; const k = Math.min(1, dt * 12); c.x += (s.x - c.x) * k; c.y += (s.y - c.y) * k; if (fresh || !free(c.x, c.y, w, h, blocks, 2)) { c.x = s.x; c.y = s.y; } blocks.push(box(c.x, c.y, c.x + w, c.y + h));
      c.box(gaugeHTML({ ...x, min: x.min ?? 0, max: x.max ?? Math.max(1, parseFloat(String(x.value).replace(/,/g, '')) * 1.25) })); c.show(null); c.move(c.x, c.y);
      const ex = x.x - c.x, ey = x.y - c.y; if (dock) c.line(0, 0, 0, 0); else c.line(clamp(ex, 0, w), clamp(ey, 0, h), ex, ey);
      if (fresh) replay(c.e, 'in');
    }
  }
  return { el, update };
}
