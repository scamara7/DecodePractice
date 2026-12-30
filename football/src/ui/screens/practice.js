// Practice: any play against any call, drawn on top of each other before you run it.
import { node, refs, htmlCell, textCell, classCell, esc } from '../dom.js';
import { playArt } from '../playart.js';
import { cardHTML } from '../callsheet.js';
import { segment } from '../widgets.js';
import { bookOf, findIn } from '../book.js';
import { icon } from '../icons.js';
import { footer } from '../screens.js';

const SPOTS = [{ id: 75, label: 'Own 25' }, { id: 50, label: 'Midfield' }, { id: 18, label: 'Red zone' }, { id: 5, label: 'Goal line' }];

export function createPractice(env, bus, nav) {
  const list = (s, name) => `<section class="prac-list ${s}" data-ref="${s}Box" data-side="${s}" aria-label="${name}"><nav class="tabs" data-ref="${s}Tabs"></nav><div class="grid" data-ref="${s}Grid"></div></section>`;
  const el = node(`<section class="prac paper">
    <div class="prac-art"><div data-ref="art"></div><button class="tool" data-prac="flip" data-focus data-ref="flip">${icon('flip')}Flip</button></div>
    <div class="prac-which">
      <button data-which="off" data-focus data-ref="offBtn"><span>Offense</span><b data-ref="offName"></b></button>
      <button data-which="def" data-focus data-ref="defBtn"><span>Defense</span><b data-ref="defName"></b></button></div>
    <div class="prac-lists">${list('off', 'Offense')}${list('def', 'Defense')}</div>
    <div class="prac-opts" data-ref="opts"></div></section>`);
  el.append(footer('<button class="btn flag" data-prac="go" data-focus data-default>Run it</button>'));
  const r = refs(el), art = htmlCell(r.art), opts = htmlCell(r.opts), flipOn = classCell(r.flip, 'on');
  const side = {};
  for (const s of ['off', 'def']) side[s] = { tabs: htmlCell(r[`${s}Tabs`]), grid: htmlCell(r[`${s}Grid`]), name: textCell(r[`${s}Name`]), on: classCell(r[`${s}Box`], 'on'), btn: classCell(r[`${s}Btn`], 'on'), tab: 0, id: null };
  let book = { off: [], def: [] }, which = 'off', flip = false, spot = 50, seat = 0, teams = null;

  /** The group he is in must not lie outside its row. */
  function sight() { for (const s of ['off', 'def']) { const bar = r[`${s}Tabs`], on = bar.querySelector('.on'); if (on) bar.scrollLeft += on.getBoundingClientRect().left - bar.getBoundingClientRect().left - (bar.clientWidth - on.offsetWidth) / 2; } }

  function draw() {
    for (const s of ['off', 'def']) {
      const x = side[s], g = book[s][x.tab], D = s === 'def' ? 'D' : 'O';
      x.tabs(book[s].map((q, i) => `<button data-tab="${i}" data-focus class="${i === x.tab ? 'on' : ''}">${esc(q.name)}</button>`).join(''));
      x.grid(g ? g.plays.map((p) => cardHTML(p, D, { flip: s === 'off' && flip, on: p.id === x.id, attr: 'data-pick' })).join('') : '');
      x.name(findIn(book[s], x.id)?.name || ''); x.on(which === s); x.btn(which === s);
    }
    flipOn(flip);
    const off = findIn(book.off, side.off.id), def = findIn(book.def, side.def.id), tall = env.layout.kind !== 'wide';
    if (off && def) art(playArt(off, def, { big: true, w: 340, h: tall ? 225 : 270, flip }));
    opts(`<div><span>Ball on</span>${segment('spot', SPOTS, spot)}</div><div><span>You play</span>${segment('seat', [{ id: 0, label: 'Offense' }, { id: 1, label: 'Defense' }, { id: 2, label: 'Watch' }], seat)}</div>`);
  }

  el.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const d = b.dataset, box = b.closest('.prac-list');
    if (d.which) which = d.which;
    else if (d.tab) { side[box.dataset.side].tab = +d.tab; box.querySelector('.grid').scrollTop = 0; }
    else if (d.pick) side[box.dataset.side].id = d.pick;
    else if (d.set === 'spot') spot = +d.val;
    else if (d.set === 'seat') seat = +d.val;
    else if (d.prac === 'flip') flip = !flip;
    else if (d.prac === 'go') {
      bus.emit('sound', { name: 'select' });
      // The home team has the ball in practice, so your seat on offense is 0 and on defense 1.
      bus.emit('startPractice', { off: side.off.id, def: side.def.id, flip, spot, hash: 0, team: teams?.[0].id, userTeam: seat === 2 ? null : seat, time: 'day', weather: 'clear' });
      return;
    } else return;
    bus.emit('sound', { name: 'move' });
    draw(); if (d.tab || d.which) sight();
  });

  return {
    el, covers: true,
    enter(params, model) {
      teams = model?.teams || teams;
      book = bookOf(model);
      if (teams) env.teamInk(el, teams[0], teams[1]);
      for (const [s, want] of [['off', params.off], ['def', params.def]]) {
        const x = side[s];
        if (want && findIn(book[s], want)) x.id = want;
        if (!findIn(book[s], x.id)) x.id = book[s][0]?.plays[0]?.id ?? null;
        x.tab = Math.max(0, book[s].findIndex((g) => g.plays.some((p) => p.id === x.id)));
      }
      if (params.flip !== undefined) flip = params.flip;
      draw(); requestAnimationFrame(sight); // (the page is shown a moment after this)
    },
    relayout: () => { if (book.off.length) draw(); },
    step(d) { const x = side[which]; x.tab = (x.tab + d + book[which].length) % book[which].length; draw(); sight(); },
  };
}
