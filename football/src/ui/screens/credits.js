// Credits: who made what the game is built with, on one page that scrolls. The names are in src/ui/credits.js.
import { node, esc } from '../dom.js';
import { SECTIONS, SOUNDS, THANKS, BY } from '../credits.js';
import { footer } from '../screens.js';

export function createCredits() {
  const line = (name, text) => `<li><b>${esc(name)}</b><span>${esc(text)}</span></li>`, box = (h, inner) => `<section><h3>${h}</h3>${inner}</section>`;
  const el = node(`<section class="credits paper"><header class="page-h"><h2>Credits</h2></header><div class="cred" tabindex="0" data-focus data-scroll aria-label="Credits">
    <p class="cred-in">Teams, marks, uniforms, plays, stadium, helmets, words and tunes were made for this game. These people made what it is built on.</p>
    ${SECTIONS.map(([h, list]) => box(h, `<ul>${list.map((x) => line(...x)).join('')}</ul>`)).join('')}
    ${box('Sound', `<p>Recordings from freesound.org. All were cut, filtered, pitched, layered and levelled. The number finds a recording at freesound.org/s/ and the version is that of its CC BY license: 3.0 is ${BY['3.0']}, 4.0 is ${BY['4.0']}</p><ul class="cred-s">${SOUNDS.map(([n, by, id, v]) => line(n, `${by}, ${id}, CC BY ${v}`)).join('')}</ul>`)}
    ${box('Thank you', `<p>These people gave their recordings away without conditions (CC0).</p><p class="cred-t">${THANKS.map(esc).join(', ')}</p>`)}</div></section>`);
  el.append(footer('', 'Back'));
  const page = el.querySelector('.cred');
  // Up and down read on, for a keyboard and a pad: there is nothing to choose here.
  page.addEventListener('keydown', (e) => { const d = { ArrowDown: 1, ArrowUp: -1 }[e.key]; if (d && !(d < 0 && page.scrollTop <= 0) && !(d > 0 && page.scrollTop >= page.scrollHeight - page.clientHeight - 2)) { page.scrollBy(0, d * 90); e.preventDefault(); e.stopPropagation(); } });
  return { el, covers: true, enter() { page.scrollTop = 0; } };
}
