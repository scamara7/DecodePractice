// The film room: the 3D scene is the film, this is the desk in front of it. The time line is a ruler in
// tenths of a second with the snap, the throw and the coach's notes marked where they happened.

import { node, refs, textCell, classCell, htmlCell, slideCell, scaleCell, attrCell, esc, fixed, clamp } from './dom.js';
import { rulerSVG, rulerLabels } from './ruler.js';
import { icon } from './icons.js';
import { CAMERAS } from './model.js';

const SPEEDS = [0.1, 0.25, 0.5, 1];
const LAYERS = [['zones', 'Zones'], ['eyes', 'Eyes'], ['routes', 'Routes'], ['force', 'Force']];

export function createFilm(env, bus) {
  const el = node(`<section class="film" aria-label="Film room">
    <header class="film-h"><button class="tool ink" data-film="exit" data-focus>${icon('back')}Done</button><h2 data-ref="title"></h2><b class="n" data-ref="clock"></b></header>
    <div class="film-desk">
      <p class="film-note" data-ref="note"></p>
      <div class="film-rule" data-ref="rule" role="slider" aria-label="Time" tabindex="0" data-focus data-slider>
        <div data-ref="scale"></div><div class="el-t"><u data-ref="done"></u></div><div class="film-marks" data-ref="marks"></div><div class="ptr-t" data-ref="head"><s></s></div></div>
      <div class="film-keys">
        <button data-film="prev" data-focus aria-label="Previous note">${icon('back')}<span>Note</span></button>
        <button data-film="step-1" data-focus aria-label="Back one frame"><b>−1</b><span>Frame</span></button>
        <button class="flag" data-film="play" data-focus data-default data-ref="play" aria-label="Play"></button>
        <button data-film="step1" data-focus aria-label="Forward one frame"><b>+1</b><span>Frame</span></button>
        <button data-film="nextNote" data-focus aria-label="Next note">${icon('next')}<span>Note</span></button></div>
      <div class="film-opts"><div class="seg" data-ref="speed"></div><div class="seg" data-ref="cams"></div><div class="seg multi" data-ref="layers"></div></div>
    </div></section>`);
  const r = refs(el);
  const c = {
    show: classCell(el, 'show'), title: textCell(r.title), clock: textCell(r.clock), note: htmlCell(r.note), scale: htmlCell(r.scale), marks: htmlCell(r.marks),
    head: slideCell(r.head), done: scaleCell(r.done), play: htmlCell(r.play), speed: htmlCell(r.speed), cams: htmlCell(r.cams), layers: htmlCell(r.layers), now: attrCell(r.rule, 'aria-valuenow'),
  };
  let film = null, drag = false, key = '';

  const seek = (t) => bus.emit('filmSeek', { t: clamp(t, 0, film.dur) });
  const noteAt = (t) => { let n = null; for (const x of film.notes || []) if (x.t <= t + 0.02) n = x; return n; };

  el.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || !film) return;
    const d = b.dataset;
    if (d.film === 'exit') bus.emit('film', { on: false });
    else if (d.film === 'play') bus.emit('filmPlay', { playing: !film.playing, speed: film.speed });
    else if (d.film === 'step1' || d.film === 'step-1') { bus.emit('filmPlay', { playing: false, speed: film.speed }); seek(film.t + (d.film === 'step1' ? 1 : -1) / 60); }
    else if (d.film === 'nextNote' || d.film === 'prev') {
      const list = [0, ...(film.notes || []).map((n) => n.t), film.dur];
      const t = d.film === 'prev' ? [...list].reverse().find((x) => x < film.t - 0.05) ?? 0 : list.find((x) => x > film.t + 0.05) ?? film.dur;
      seek(t);
      const n = (film.notes || []).find((x) => x.t === t);
      if (n && n.focus !== undefined) bus.emit('filmFocus', { id: n.focus });
    } else if (d.speed) bus.emit('filmPlay', { playing: film.playing, speed: +d.speed });
    else if (d.cam) bus.emit('filmCam', { id: d.cam });
    else if (d.layer) bus.emit('filmLayer', { key: d.layer, on: !film.layers?.[d.layer] });
  });

  const at = (e) => { const b = r.rule.getBoundingClientRect(); return (e.clientX - b.left) / b.width * film.dur; };
  r.rule.addEventListener('pointerdown', (e) => { if (!film) return; drag = true; r.rule.setPointerCapture?.(e.pointerId); bus.emit('filmPlay', { playing: false, speed: film.speed }); seek(at(e)); });
  r.rule.addEventListener('pointermove', (e) => { if (drag && film) seek(at(e)); });
  const stop = () => { drag = false; };
  r.rule.addEventListener('pointerup', stop); r.rule.addEventListener('pointercancel', stop);
  r.rule.addEventListener('slide', (e) => { if (film) seek(film.t + e.detail * 0.1); });

  function update(m, blocked) {
    film = blocked ? null : m.film;
    c.show(!!film);
    if (!film) { key = ''; return; }
    const cams = film.cams || CAMERAS;
    const k = `${film.dur}|${film.snapAt}|${film.throwAt}|${(film.notes || []).map((n) => n.t).join()}`;
    if (k !== key) {
      key = k;
      const major = film.dur > 9 ? 2 : 1;
      c.scale(rulerSVG({ from: 0, to: film.dur, minor: 0.1, mid: 0.5, major: 1, h: 24 }) + rulerLabels({ from: 0, to: film.dur, major, label: (v) => (v ? `${v}s` : '') }));
      const mark = (t, cls, text) => `<i class="${cls}" style="left:${(t / film.dur * 100).toFixed(2)}%">${text}</i>`;
      c.marks((film.snapAt !== undefined ? mark(film.snapAt, 'ev', 'Snap') : '') + (film.throwAt !== undefined ? mark(film.throwAt, 'ev', 'Throw') : '') + (film.notes || []).map((n, i) => mark(n.t, 'nt', i + 1)).join(''));
    }
    c.title(film.title || 'Film room');
    c.clock(`${fixed(film.t, 2)}`); c.now(film.t.toFixed(1));
    c.head(clamp(film.t / film.dur, 0, 1)); c.done(clamp(film.t / film.dur, 0, 1));
    const n = noteAt(film.t);
    c.note(n ? `<b class="n">${film.notes.indexOf(n) + 1}</b>${esc(n.text)}` : `<b class="n">0</b>${(film.notes || []).length} notes on this play. Press play, or step to the first one.`);
    c.play(icon(film.playing ? 'pause' : 'play'));
    c.speed(SPEEDS.map((s) => `<button data-speed="${s}" data-focus class="${Math.abs(film.speed - s) < 1e-3 ? 'on' : ''}">${s === 1 ? '1x' : `${String(s).slice(1)}x`}</button>`).join(''));
    c.cams(cams.map((x) => `<button data-cam="${x.id}" data-focus class="${film.cam === x.id ? 'on' : ''}">${esc(x.label)}</button>`).join(''));
    c.layers(film.layers ? LAYERS.filter(([id]) => id in film.layers).map(([id, label]) => `<button data-layer="${id}" data-focus class="${film.layers[id] ? 'on' : ''}" aria-pressed="${!!film.layers[id]}">${label}</button>`).join('') : '');
  }
  return { el, update, get open() { return !!film; } };
}
