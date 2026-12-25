// After the whistle: what happened, how much it measured, and one sentence of coaching. Also the full-width
// moment for a touchdown or a takeaway, and the live callouts pinned to the action during a play.

import { node, refs, htmlCell, classCell, moveCell, attrCell, textCell, replay, esc, clamp } from './dom.js';
import { gaugeHTML } from './ruler.js';
import { icon } from './icons.js';

export function createPostplay(env) {
  const el = node(`<div class="post"><div class="moment" data-ref="moment" aria-hidden="true"><div class="bars">${'<i></i>'.repeat(12)}</div><b data-ref="momentT"></b></div>
    <section class="result" data-ref="result" aria-live="polite">
      <div class="res-head" data-ref="head"></div><div class="res-who" data-ref="who"></div><div class="res-rows" data-ref="rows"></div><div class="res-gauges" data-ref="gauges"></div><p class="res-coach" data-ref="coach"></p>
      <div class="res-act" data-ref="act"><button class="btn ink" data-ui="replay" data-focus>${icon('replay')}Replay</button><button class="btn ink" data-ui="film" data-focus>${icon('film')}Film</button><button class="btn flag" data-ui="next" data-ref="next" data-focus data-default>Next play</button></div>
    </section></div>`);
  const r = refs(el);
  const c = { show: classCell(r.result, 'show'), head: htmlCell(r.head), gauges: htmlCell(r.gauges), who: htmlCell(r.who), rows: htmlCell(r.rows), next: textCell(r.next), only: classCell(r.act, 'only'), hasW: classCell(r.who, 'has'), coach: textCell(r.coach), tone: attrCell(r.result, 'data-tone'), hasG: classCell(r.gauges, 'has'), hasC: classCell(r.coach, 'has') };
  let shown = null, timer = 0;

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
    const res = m.result;
    // Behind a menu the card only steps aside: forgetting it would play the whole moment again on the way back.
    if (blocked && res) { c.show(false); return; }
    if (res !== shown) {
      if (res && (!shown || shown.title !== res.title || shown.detail !== res.detail)) {
        const big = res.tone === 'big';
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
        c.next(res.next || 'Next play'); c.only(!!res.next);
        c.coach(res.coach || ''); c.hasC(!!res.coach);
      }
      shown = res;
    }
    if (timer > 0) timer -= dt;
    c.show(!!res && timer <= 0);
  }
  return { el, update, get height() { return shown ? r.result.offsetHeight : 0; } };
}

const CALLOUTS = 4;
export function createCallouts(env) {
  const el = node('<div class="callouts" aria-hidden="true"></div>');
  const pool = Array.from({ length: CALLOUTS }, () => {
    const e = node('<div class="co" hidden><i class="co-line"></i><div class="co-box"></div></div>');
    el.append(e);
    return { e, show: attrCell(e, 'hidden'), move: moveCell(e), box: htmlCell(e.querySelector('.co-box')), dock: classCell(e, 'dock'), flip: classCell(e, 'left'), id: null };
  });
  function update(m, blocked) {
    const list = blocked ? [] : m.callouts || [];
    const { w, h, rem } = env.layout;
    let docked = 0;
    for (let i = 0; i < CALLOUTS; i++) {
      const c = pool[i], x = list[i];
      if (!x) { c.show(''); c.id = null; continue; }
      c.box(gaugeHTML({ ...x, min: x.min ?? 0, max: x.max ?? Math.max(1, parseFloat(String(x.value).replace(/,/g, '')) * 1.25) }));
      c.show(null);
      const free = x.x === undefined;
      c.dock(free);
      if (free) { c.px = undefined; c.move(0.75 * rem, env.bugBottom + (4 + docked * 6.2) * rem); docked++; } else {
        const left = x.x > w - 12.6 * rem;
        c.flip(left);
        c.px = clamp(x.x, 0.5 * rem, w - 0.5 * rem); c.py = clamp(x.y, env.bugBottom + 7.6 * rem, h - 3 * rem);
        // Two measurements of the same moment land on the same spot: the later one drops below the earlier.
        for (let j = 0; j < i; j++) { const q = pool[j]; if (q.id !== null && q.px !== undefined && Math.abs(q.px - c.px) < 11 * rem && Math.abs(q.py - c.py) < 6.4 * rem) c.py = q.py + 6.4 * rem; }
        c.move(c.px, c.py);
      }
      if (c.id !== x.id) { c.id = x.id; replay(c.e, 'in'); }
    }
  }
  return { el, update };
}
