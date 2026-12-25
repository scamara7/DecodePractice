// The school while a lesson runs: where you are in it, the question, the answer, and the film with what was open.
// It is told everything in model.school (src/app/school.js) and says one thing on the bus: 'school' { act, ... }.
import { node, refs, htmlCell, textCell, classCell, moveCell, attrCell, esc } from './dom.js';
import { icon } from './icons.js';

const POOL = 9;
const tick = (on) => `<i class="tk ${on ? 'y' : 'n'}">${on ? icon('check') : ''}</i>`;
const row = (label, [got, of]) => (of ? `<span class="sc-row"><em>${label}</em>${Array.from({ length: Math.min(8, of) }, (_, i) => tick(i < got)).join('')}</span>` : '');

export function createSchool(env, bus) {
  const el = node(`<section class="school" aria-label="Football school">
    <div class="sc-tap" data-ref="tap"></div><div class="sc-tags" data-ref="tags"></div>
    <header class="sc-h"><h2 data-ref="name"></h2><div class="sc-reps" data-ref="reps"></div><button data-school="leave" data-focus aria-label="Leave the lesson">${icon('close')}</button></header>
    <p class="hint sc-cue" data-ref="cue"></p>
    <div class="sc-card" data-ref="card"></div></section>`);
  const r = refs(el), show = classCell(el, 'show'), name = textCell(r.name), reps = htmlCell(r.reps), cue = textCell(r.cue), cueOn = classCell(r.cue, 'show'), card = htmlCell(r.card), cardOn = classCell(r.card, 'show'), tapOn = classCell(r.tap, 'show');
  const tags = Array.from({ length: POOL }, () => { const e = node('<div class="tg" hidden><button tabindex="-1"></button></div>'), b = e.firstChild; r.tags.append(e); return { move: moveCell(e), show: attrCell(e, 'hidden'), text: textCell(b), tone: attrCell(e, 'data-tone'), pick: attrCell(b, 'data-lane') }; });
  const say = (o) => bus.emit('school', o);
  el.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; const d = b.dataset; if (d.answer !== undefined) say({ act: 'answer', a: +d.answer }); else if (d.lane) say({ act: 'answer', a: d.lane }); else if (d.school) say({ act: d.school }); });
  r.tap.addEventListener('pointerdown', (e) => { const b = el.getBoundingClientRect(); say({ act: 'tap', x: e.clientX - b.left, y: e.clientY - b.top }); });
  let open = false;

  function html(m) {
    if (m.state === 'intro') return `<p class="sc-ask">${esc(m.text)}</p><div class="sc-go"><button class="btn flag" data-school="next" data-focus data-default>Show me</button></div>`;
    if (m.state === 'ask') return `<p class="sc-ask">${esc(m.text)}</p>${m.options ? `<div class="sc-opts">${m.options.map((t, i) => `<button data-answer="${i}" data-focus ${i ? '' : 'data-default'}>${esc(t)}</button>`).join('')}</div>` : ''}`;
    if (m.state === 'answered') return `<div class="sc-said ${m.right ? 'y' : ''}"><h3>${m.right ? `${icon('check')}Yes` : 'Look again'}</h3><p>${esc(m.said)}</p></div><div class="sc-go"><button class="btn flag" data-school="next" data-focus data-default>${m.live ? 'Play on' : 'Play it'}</button></div>`;
    if (m.state === 'review') { const v = m.v; return `<div class="sc-top"><h3>${esc(v.result)}</h3><div>${row('Read', m.score[m.i].read)}${row('Play', m.score[m.i].play)}</div></div><p class="sc-why">${v.lines.map(esc).join(' ')}</p><div class="sc-go three"><button class="btn ink" data-school="watch" data-focus>${icon('replay')}Watch</button><button class="btn ink" data-school="again" data-focus>Again</button><button class="btn flag" data-school="next" data-focus data-default>${m.i < m.of - 1 ? 'Next' : 'Finish'}</button></div>`; }
    if (m.state === 'end') { const t = m.total, bar = (n, [a, b], s) => `<div class="sc-bar"><b class="n">${a}<small> of ${b}</small></b><span>${n}</span><div>${Array.from({ length: b }, (_, i) => `<i class="${i < a ? 'on' : ''}"></i>`).join('')}</div><p>${s}</p></div>`;
      return `<div class="sc-top"><h3>${m.passed ? 'You can read this' : 'Nearly there'}</h3></div><div class="sc-bars">${bar('Reads', t.read, 'What you saw and decided')}${bar('Plays', t.play, 'What came of it')}</div><div class="sc-go three"><button class="btn ink" data-school="leave" data-focus>Lessons</button><button class="btn ink" data-school="again" data-focus>Again</button>${m.more ? `<button class="btn flag" data-school="more" data-focus data-default>${m.passed ? 'Next lesson' : 'Go on'}</button>` : '<button class="btn flag" data-school="leave" data-focus data-default>Done</button>'}</div>`; }
    return '';
  }
  function update(m, covered) {
    const s = m.school, on = !!s && !covered; show(on); open = on && s.card; if (!on) return;
    name(s.name); reps(s.score.map((x, i) => `<i class="${i === s.i && s.state !== 'end' ? 'now' : x.done ? 'done' : ''}"></i>`).join(''));
    cue(s.cue || ''); cueOn(!!s.cue); cardOn(s.card); if (s.card) card(html(s)); tapOn(s.state === 'ask' && s.kind === 'man');
    const { w, h } = env.layout;
    for (let i = 0; i < POOL; i++) { const t = tags[i], x = s.tags[i]; if (!x || !x.on) { t.show(''); continue; } t.show(null); t.text(x.text); t.tone(x.tone); t.pick(x.pick || null); t.move(Math.max(58, Math.min(w - 58, x.x)), Math.max(70, Math.min(h - 20, x.y))); }
  }
  return { el, update, get open() { return open; } };
}
