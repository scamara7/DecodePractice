// The football school's front page: the lessons in the order that builds on each other, and how far you have got.
import { node, refs, htmlCell, textCell, esc } from '../dom.js';
import { icon } from '../icons.js';
import { footer } from '../screens.js';

export function createSchoolScreen(env, bus) {
  const el = node(`<section class="campus"><header class="page-h"><h2>Football school</h2><p data-ref="count"></p></header><div class="fields les-list" data-ref="list"></div></section>`);
  el.append(footer('<button class="btn flag" data-ref="go" data-lesson="" data-focus data-default></button>'));
  const r = refs(el), count = htmlCell(r.count), list = htmlCell(r.list), go = textCell(r.go); let seen = null;
  el.addEventListener('click', (e) => { const b = e.target.closest('[data-lesson]'); if (!b?.dataset.lesson) return; bus.emit('sound', { name: 'select' }); bus.emit('school', { act: 'lesson', id: b.dataset.lesson }); });
  const bar = (v) => `<i class="les-m"><u style="transform:scaleX(${(v || 0).toFixed(3)})"></u></i>`;
  function draw(c) {
    count(`<b class="n">${c.done}</b> of ${c.lessons.length}`); let ch = -1, h = '';
    c.lessons.forEach((l, i) => {
      if (l.chapter !== ch) { ch = l.chapter; h += `<h3 class="les-ch">${esc(c.chapters[ch])}</h3>`; }
      h += `<button class="les ${l.next ? 'next' : ''} ${l.passed ? 'ok' : ''}" data-lesson="${l.id}" data-focus><b class="n">${l.passed ? icon('check') : i + 1}</b><span><strong>${esc(l.name)}</strong><em>${esc(l.idea)}</em>${l.runs ? `<span class="les-bars"><small>Reads</small>${bar(l.read)}<small>Plays</small>${bar(l.play)}</span>` : ''}</span>${icon('next')}</button>`;
    });
    list(h); const n = c.lessons.find((l) => l.next) || c.lessons[0]; go(n.runs ? `Again: ${n.name}` : c.done ? `Next: ${n.name}` : 'Start'); r.go.dataset.lesson = n.id;
  }
  return { el, covers: true, enter(p, m) { if (m?.campus) draw(seen = m.campus); }, update(m) { if (m.campus && m.campus !== seen) draw(seen = m.campus); } };
}
