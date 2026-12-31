// Team select. The two teams stand on the field in the uniforms they will wear: yours on the left, the other one on the right.
// One row of marks changes the side that is lit; everything a player has to know about a team is under its men.
import { node, refs, htmlCell, textCell, classCell, esc } from '../dom.js';
import { TEAMS, TEAM } from '../../football/teams.js';
import { logoSVG } from '../../football/logos.js';
import { KITS, KIT_LABEL, pickKits } from '../../football/uniforms.js';
import { scouting } from '../../football/scouting.js';
import { shirtSVG } from '../kit.js';
import { matchSetup, setupLine, kickoffOf, ahead } from '../setup.js';
import { icon } from '../icons.js';
import { footer } from '../screens.js';

const RATES = [['pass', 'Passing'], ['run', 'Running'], ['coverage', 'Coverage'], ['front', 'Front']];

/** Fills nav.setup from what was played last: { home, away, user 0|1, kits, wish }. */
export function readySetup(nav, model) {
  const s = nav.setup, m = model?.settings || {};
  if (!TEAM[s.home] || !TEAM[s.away]) Object.assign(s, { home: TEAM[m.home] ? m.home : model?.teams[0].id || 'POR', away: TEAM[m.away] ? m.away : model?.teams[1].id || 'ORL', user: m.user === 1 ? 1 : 0, wish: Array.isArray(m.kits) ? m.kits.slice() : [null, null], last: 0 });
  if (s.home === s.away) s.away = TEAMS.find((t) => t.id !== s.home).id;
  s.kits = s.wish[s.user] || !model?.progress ? pickKits(TEAM[s.home], TEAM[s.away], s.wish, s.last) : model.progress.kits(TEAM[s.home], TEAM[s.away], s.user); return s;
}

/** What Play starts: the next of the seven games on the road (src/football/road.js), at home or away, unless he has just picked his opponent himself. The message to the game, and in its `stop` what there is to say. */
export function quickOf(nav, model) {
  const S = readySetup(nav, model), own = S.user === 1 ? S.away : S.home, stop = S.chosen ? null : ahead(own);
  if (stop) { const [home, away] = stop.away ? [stop.id, own] : [own, stop.id]; if (S.home !== home || S.away !== away) { Object.assign(S, { home, away, user: stop.away ? 1 : 0, wish: [null, null], last: 0 }); readySetup(nav, model); } }
  return { go: { ...kickoffOf(S), userTeam: S.user, quick: true, ...stop && { difficulty: stop.difficulty, time: stop.time, weather: stop.sky } }, stop };
}

export function createTeams(env, bus, nav) {
  const card = (k) => `<button class="tm-h" data-side="${k}" data-focus><span class="tm-logo" data-ref="logo${k}"></span><span class="tm-n"><i data-ref="who${k}"></i><b data-ref="nick${k}"></b></span><em class="n" data-ref="ovr${k}"></em></button>`;
  const info = (k) => `<div class="tm-i" data-half="${k}"><div class="rates" data-ref="rates${k}"></div><div class="tm-men" data-ref="men${k}"></div><p class="tm-scout" data-ref="scout${k}"></p></div>`;
  const el = node(`<section class="teams">
    <div class="tm-cards">${card(0)}<button class="tm-swap" data-cmd="swap" data-focus aria-label="Change who plays at home">${icon('swap')}<span>At</span></button>${card(1)}</div>
    <nav class="tm-strip" data-ref="strip" aria-label="Teams"></nav>
    <div class="tm-stage" data-ref="stage"></div>
    <div class="tm-kits"><div data-ref="kits0" data-half="0"></div><div data-ref="kits1" data-half="1"></div></div>
    <div class="tm-info">${info(0)}${info(1)}</div>
    <button class="tm-set" data-go="match" data-focus><span data-ref="set"></span><b>Change</b></button></section>`);
  el.append(footer('<button class="btn flag" data-cmd="go" data-ref="go" data-focus data-default></button>'));
  const r = refs(el), strip = htmlCell(r.strip), set = textCell(r.set), go = textCell(r.go), S = nav.setup; let ratings = null, lit = 0;
  const half = [0, 1].map((k) => ({ card: el.querySelector(`.tm-h[data-side="${k}"]`), on: classCell(el.querySelector(`.tm-h[data-side="${k}"]`), 'on'), logo: htmlCell(r[`logo${k}`]), who: textCell(r[`who${k}`]), nick: textCell(r[`nick${k}`]), ovr: textCell(r[`ovr${k}`]), kits: htmlCell(r[`kits${k}`]), rates: htmlCell(r[`rates${k}`]), men: htmlCell(r[`men${k}`]), scout: textCell(r[`scout${k}`]) }));
  /** Left is always the player's team: which of the two venues is that? */
  const venue = (k) => (k === 0 ? S.user : 1 - S.user), idOf = (k) => (venue(k) === 0 ? S.home : S.away);

  function draw() {
    S.kits = pickKits(TEAM[S.home], TEAM[S.away], S.wish, S.last);
    const watch = matchSetup().watch;
    strip(TEAMS.map((t) => `<button data-team="${t.id}" data-focus class="${idOf(lit) === t.id ? 'on' : idOf(1 - lit) === t.id ? 'other' : ''}" style="--bg:${t.colors.primary}" aria-label="${esc(`${t.city} ${t.nick}`)}" aria-pressed="${idOf(lit) === t.id}">${logoSVG(t.id, { size: 40 })}</button>`).join(''));
    for (const k of [0, 1]) {
      const h = half[k], t = TEAM[idOf(k)], v = venue(k), q = ratings?.[t.id], other = ratings?.[idOf(1 - k)], p = scouting(t);
      h.card.style.setProperty('--bg', t.colors.primary); h.card.style.setProperty('--fg', t.colors.onPrimary); h.card.style.setProperty('--n', Math.max(7, t.nick.length)); h.on(lit === k);
      h.logo(logoSVG(t.id, { size: 56 })); h.who(`${watch ? '' : k === 0 ? 'You, ' : 'Computer, '}${v === 0 ? 'home' : 'away'}`.replace(/^./, (c) => c.toUpperCase())); h.nick(t.nick); h.ovr(q ? String(q.overall) : '');
      h.kits(KITS.map((kit) => { const u = t.uniforms[kit]; return `<button data-kit="${kit}" data-who="${k}" data-focus class="${S.kits[v] === kit ? 'on' : ''}" aria-pressed="${S.kits[v] === kit}" aria-label="${esc(`${KIT_LABEL[kit]}, ${u.name}`)}">${shirtSVG(u, { num: p.men[0].num })}</button>`; }).join('') + `<span>${esc(t.uniforms[S.kits[v]].name)}</span>`);
      h.rates(q ? RATES.map(([key, label]) => `<div class="rate${other && q[key] > other[key] ? ' up' : ''}"><span>${label}</span><b class="n">${q[key]}</b><i><u style="transform:scaleX(${Math.max(0.04, Math.min(1, (q[key] - 60) / 38)).toFixed(3)})"></u></i></div>`).join('') : '');
      h.men(p.men.map((m) => `<div><i>${m.pos}</i><b>${esc(m.last)}</b><em class="n">${m.rating}</em></div>`).join('')); h.scout(p.lines.join(' '));
    }
    set(setupLine()); show();
  }
  /** Tells the stage who stands there and which part of the screen is free for them. */
  function show() {
    const b = r.stage.getBoundingClientRect(), o = el.getBoundingClientRect(); if (!o.width || !b.height) return;
    bus.emit('stage', { home: TEAM[S.home], away: TEAM[S.away], kits: S.kits, user: S.user, window: [(b.left - o.left) / o.width, (b.top - o.top) / o.height, (b.right - o.left) / o.width, (b.bottom - o.top) / o.height] });
  }
  function choose(id) {
    const v = venue(lit), key = v === 0 ? 'home' : 'away', was = S[key]; if (was === id) return;
    if (idOf(1 - lit) === id) { S[v === 0 ? 'away' : 'home'] = was; S.wish = [null, null]; } else S.wish[v] = null; // the two change places
    S[key] = id; S.last = v; if (lit === 1) S.chosen = true; draw();
  }
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button'), d = b?.dataset; if (!d) return;
    if (d.side) { if (lit === +d.side) return; lit = +d.side; } else if (d.team) { choose(d.team); bus.emit('sound', { name: 'move' }); return; }
    else if (d.kit) { const v = venue(+d.who); S.wish = S.kits.slice(); S.wish[v] = d.kit; S.last = v; lit = +d.who; }
    else if (d.cmd === 'swap') { const { home, away } = S; Object.assign(S, { home: away, away: home, user: 1 - S.user, wish: [null, null], last: 0, chosen: true }); }
    else if (d.cmd === 'go') { bus.emit('sound', { name: 'select' }); bus.emit('startGame', kickoffOf(S)); return; } else return;
    bus.emit('sound', { name: 'move' }); draw();
  });
  const next = (d) => { let i = TEAMS.findIndex((t) => t.id === idOf(lit)); do i = (i + d + TEAMS.length) % TEAMS.length; while (TEAMS[i].id === idOf(1 - lit)); choose(TEAMS[i].id); bus.emit('sound', { name: 'move' }); };
  // A swipe across the men goes to the next team of the side it started on.
  let from = null;
  r.stage.addEventListener('pointerdown', (e) => { const b = r.stage.getBoundingClientRect(); from = { x: e.clientX, y: e.clientY, k: e.clientX - b.left < b.width / 2 ? 0 : 1 }; });
  r.stage.addEventListener('pointerup', (e) => {
    if (!from) return; const dx = e.clientX - from.x, dy = e.clientY - from.y, k = from.k; from = null;
    if (Math.abs(dx) < 12 && Math.abs(dy) < 12) { if (lit !== k) { lit = k; bus.emit('sound', { name: 'move' }); draw(); } } else if (Math.abs(dx) > 36 && Math.abs(dx) > Math.abs(dy) * 1.4) { lit = k; next(dx < 0 ? 1 : -1); }
  });
  return {
    el, covers: true,
    enter(params, model) { ratings = params.ratings || model?.ratings || null; readySetup(nav, model); if (params.quick !== undefined) S.quick = params.quick; go(S.quick ? 'Play' : 'Kick off'); lit = 0; draw(); requestAnimationFrame(show); },
    update(m) { if (!ratings && m.ratings) { ratings = m.ratings; draw(); } },
    relayout() { if (S.home) requestAnimationFrame(show); },
    step: next,
  };
}
