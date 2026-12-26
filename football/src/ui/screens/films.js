// The film room from the menu: pick a play from the last game.
import { node, refs, htmlCell, esc } from '../dom.js';
import { icon } from '../icons.js';
import { footer } from '../screens.js';

export function createFilms(env, bus) {
  const el = node('<section class="films paper"><header class="page-h"><h2>Film room</h2><p data-ref="sub"></p></header><div class="film-list" data-ref="list"></div></section>');
  el.append(footer());
  const r = refs(el), list = htmlCell(r.list), sub = htmlCell(r.sub);
  el.addEventListener('click', (e) => { const b = e.target.closest('[data-id]'); if (b) { bus.emit('sound', { name: 'select' }); bus.emit('film', { on: true, id: b.dataset.id }); } });
  return {
    el, covers: true,
    enter(params, model) {
      const films = params.films || model?.films || [];
      sub(films.length ? 'The plays that decided it. Watch any of them from any seat.' : 'Every play of your last game, from any seat, at any speed.');
      list(films.map((f, i) => `<button data-id="${esc(f.id)}" data-focus ${i ? '' : 'data-default'}><i class="n">${esc(f.yards ?? '')}</i><div><b>${esc(f.title)}</b><span>${esc(f.detail || '')}</span></div><em>${esc(f.when || '')}</em>${icon('play')}</button>`).join('') ||
        `<div class="film-no">${Array.from({ length: 5 }, () => '<i></i>').join('')}<b>No game on film yet</b><button class="btn flag" data-go="teams" data-focus data-default>Play a game</button></div>`);
    },
  };
}
