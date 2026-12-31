// His own card: level, forty goals, everything he has earned to wear, and his records. The man in the picture wears it at once. And the
// two places where his level shows elsewhere: the corner of the title, and the bar after a game that fills up with what he has just done.
import { node, refs, htmlCell, textCell, classCell, esc, thousands } from '../dom.js';
import { icon } from '../icons.js';
import { shirtSVG } from '../kit.js';
import { TEAM } from '../../football/teams.js';
import { GOAL, GOALS, PARTS, TOP, giftOf, share } from '../../football/goals.js';
import { quickOf, readySetup } from './teams.js';

const num = (v) => thousands(Math.round(v));
/** What stands in the small field of a goal: the number that has to be reached. */
const big = (g) => (g.n >= 1000 ? `${+(g.n / 1000).toFixed(1)}k` : g.n), SIGN = { truck1: 'play', hurdle1: 'up', ankles1: 'spin', td1: 'ball', sack1: 'down', fourth1: 'shield', pick1: 'swap', flip1: 'flip', shut1: 'lock', won1: 'trophy', perfect1: 'check', late1: 'clock', pro1: 'whistle', allpro1: 'star', title1: 'trophy' };
/** What he does after a touchdown, as a small figure: heads, limbs, and where the ball is. */
const DANCE = {
  tdSpike: ['13,6', 'M13 11l1 8-5 9M14 19l6 8M13 13l8-5 3 5M13 13l-6 5', '25,23'], tdSlide: ['12,7', 'M13 12l4 9-8 4 12 3M14 14L5 11M14 14l10-5M3 30h26', ''], joyDance: ['16,5', 'M16 10v9M16 12l-6 3-3-7M16 12l6-2 4 5M16 19l-6 4 3 7M16 19l6 3-2 8', ''],
  tdGift: ['11,9', 'M11 14v8l-4 8M11 22l5 8M11 16l7-6M11 16l-5 5', '25,6'], joyHammer: ['16,10', 'M16 15v7l-6 8M16 22l6 8M16 16l-7-6 6-7M16 16l7-6-6-7', ''], joyBump: ['8,6 24,6', 'M9 11l5 5-2 6-7 5M23 11l-5 5 2 6 7 5M9 12l-5 5M23 12l5 5', ''],
};
const dance = (id) => { const [heads, limbs, ball] = DANCE[id], at = (p) => p.split(','); return `<svg class="ic move" viewBox="0 0 32 32">${heads.split(' ').map((p) => `<circle cx="${at(p)[0]}" cy="${at(p)[1]}" r="3.4"/>`).join('')}<path d="${limbs}"/>${ball ? `<ellipse cx="${at(ball)[0]}" cy="${at(ball)[1]}" rx="4.2" ry="2.7" transform="rotate(-35 ${at(ball).join(' ')})"/>` : ''}</svg>`; };
const KIND = [['kit', 'Uniform'], ['finish', 'Helmet'], ['joy', 'Touchdown'], ['ball', 'Ball'], ['lamps', 'Lights']];

export function createCard(env, bus, nav) {
  const el = node(`<section class="title fin mycard">
    <div class="title-stage" data-ref="stage"></div>
    <header class="fin-t"><p data-ref="rank"></p><h1 data-ref="level"></h1><div class="lv" data-ref="bar"><u></u></div><p class="lv-n" data-ref="next"></p></header>
    <nav class="menu"><div class="sit-tabs" data-ref="tabs">${[['goals', 'Goals'], ['locker', 'Locker'], ['book', 'Record']].map(([id, name]) => `<button data-tab="${id}" data-focus>${name}</button>`).join('')}</div>
      <div class="card-b" data-ref="body"></div><p class="card-l" data-ref="line"></p>
      <button class="go-now" data-ref="on" data-focus data-default><b>Play</b><span data-ref="onS"></span>${icon('next')}</button>
      <div class="fin-b"><button class="tile" data-go="daily" data-focus>${icon('sun')}<b>Daily drive</b></button><button class="tile" data-go="moments" data-focus>${icon('star')}<b>Moments</b></button><button class="tile" data-go="back" data-focus>${icon('back')}<b>Back</b></button></div>
    </nav></section>`);
  const r = refs(el), rank = textCell(r.rank), level = textCell(r.level), next = textCell(r.next), body = htmlCell(r.body), line = htmlCell(r.line), onS = textCell(r.onS); let m = null, tab = 'goals', at = '', seen = -1;
  const P = () => m?.progress;

  const goals = (S) => PARTS.map((p) => `<div class="gl"><i>${p.name}</i>${GOALS.filter((g) => g.g === p.id).map((g) => `<button data-goal="${g.id}" data-focus class="${S.got[g.id] ? 'got' : ''}${at === g.id ? ' on' : ''}" style="--f:${share(S, g).toFixed(3)}" aria-label="${esc(g.name)}"><b class="n">${g.n === 1 && icon(SIGN[g.id] || 'star') || big(g)}</b></button>`).join('')}</div>`).join('');
  function locker(p) {
    const G = p.gifts, team = TEAM[(m && nav.setup.user === 1 ? nav.setup.away : nav.setup.home) || 'POR'], pic = { kit: (g) => shirtSVG(team.uniforms[g.id]), finish: (g) => `<s class="orb ${g.id}"></s>`, joy: (g) => dance(g.id), ball: (g) => `<s class="egg ${g.id}"></s>`, lamps: (g) => `<s class="lamp ${g.id}" style="--c:${team.colors.primary}"></s>` };
    return KIND.map(([kind, name]) => `<div class="lk"><i>${name}</i>${G.filter((g) => g.kind === kind).map((g) => `<button data-wear="${kind}:${g.id}" data-focus class="${g.has ? '' : 'shut'}${p.worn(kind) === g.id ? ' on' : ''}" aria-label="${esc(g.name)}">${g.has ? pic[kind](g) : `${icon('lock')}<b class="n">${g.level}</b>`}</button>`).join('')}</div>`).join('');
  }
  const book = (S) => [[num(S.all.yards || 0), 'yards'], [num(S.all.td || 0), 'touchdowns'], [Math.max(0, S.best.long || 0), 'longest run'], [Math.max(0, S.best.catch || 0), 'longest catch'], [num(S.best.hit || 0), 'pounds, hardest hit'], [num(S.all.broken || 0), 'tackles broken'], [S.runBest, 'wins in a row, best'], [S.all.perfect || 0, 'perfect drives'], [`${S.won}-${S.lost}`, 'won and lost'], [(S.best.speed || 0).toFixed(1), 'mph, top speed'], [num(S.all.sacks || 0), 'sacks'], [`${m.trials?.stars || 0} of 90`, 'stars in the moments']].map(([v, t]) => `<div class="bk"><b class="n">${v}</b><i>${t}</i></div>`).join('');

  function draw() {
    const p = P(); if (!p) return; const { S } = p, L = p.level, gift = p.gifts.find((g) => !g.has), N = p.near(1)[0]; seen = p.version;
    rank(L.title); level(`Level ${L.level}`); r.bar.style.setProperty('--f', L.f.toFixed(3)); next(L.level < TOP ? `${num(L.of - L.at)} points to level ${L.level + 1}: ${gift.name}` : 'There is no level above this one');
    for (const b of r.tabs.children) b.classList.toggle('on', b.dataset.tab === tab); el.dataset.tab = tab; body(tab === 'goals' ? goals(S) : tab === 'locker' ? locker(p) : book(S)); onS(N ? `Next goal: ${N.text}` : 'Every goal is reached');
    if (tab === 'goals') { const g = GOAL[at] || N; line(g ? `<b>${esc(g.name)}</b> ${esc(g.text)}. <i>${S.got[g.id] ? 'Done' : g.n > 1 ? `${num(Math.max(0, g.v(S)))} of ${num(g.n)}` : 'Not yet'}, ${g.xp} points</i>` : 'All forty. Nobody else can say that.'); }
    else if (tab === 'locker') { const [kind, id] = at.split(':'), g = id && giftOf(kind, id); line(g ? `<b>${esc(g.name)}</b> ${p.has(kind, id) ? p.worn(kind) === id ? 'On. Once more takes it off.' : 'Yours. Press to put it on.' : `Yours at level ${g.level}.`}` : 'Every level brings something. Press it, and he wears it.'); } else line(['This browser keeps nothing: all of this lasts as long as the page is open.', 'Kept on this device.', 'Kept on this device and with your account.'][p.safe]);
  }
  const show = () => {
    const b = r.stage.getBoundingClientRect(), o = el.getBoundingClientRect(); if (!m || !b.height) return; const S = readySetup(nav, m);
    bus.emit('stage', { home: TEAM[S.home], away: TEAM[S.away], kits: S.kits, user: S.user, window: [(b.left - o.left) / o.width, (b.top - o.top) / o.height, (b.right - o.left) / o.width, (b.bottom - o.top) / o.height] });
  };
  const pick = (id) => { const has = document.activeElement?.dataset; at = id; draw(); const sel = has?.goal ? `[data-goal="${has.goal}"]` : has?.wear ? `[data-wear="${has.wear}"]` : ''; if (sel) r.body.querySelector(sel)?.focus({ preventScroll: true }); };
  el.addEventListener('focusin', (e) => { const d = e.target.dataset, id = d?.goal || d?.wear; if (id && id !== at) pick(id); });
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b || !P() || b.dataset.go) return; const d = b.dataset;
    if (b === r.on) { bus.emit('sound', { name: 'select' }); bus.emit('startGame', quickOf(nav, m).go); return; }
    if (d.tab) { tab = d.tab; at = ''; bus.emit('sound', { name: 'move' }); draw(); requestAnimationFrame(show); } else if (d.goal) { bus.emit('sound', { name: 'move' }); pick(d.goal); }
    else if (d.wear) { const [kind, id] = d.wear.split(':'), ok = P().has(kind, id); bus.emit('sound', { name: ok ? 'select' : 'back' }); if (ok) { P().wear(kind, id); if (kind === 'kit') nav.setup.wish = [null, null]; } pick(d.wear); show(); }
  });
  return {
    el, covers: false,
    enter(p, model) { if (model) m = model; tab = p?.tab || 'goals'; at = ''; draw(); requestAnimationFrame(show); }, update(model) { m = model; if (seen !== P()?.version) { draw(); show(); } }, relayout() { requestAnimationFrame(show); },
    step(d) { const T = [...r.tabs.children], i = T.findIndex((b) => b.dataset.tab === tab); T[(i + d + T.length) % T.length].click(); },
  };
}

/** The corner of the title: his level, and how far it is to the next. */
export function levelChip() {
  const el = node('<button class="lvl" data-go="card" data-focus aria-label="Your card"><b class="n" data-ref="n"></b><span><i data-ref="t"></i><u data-ref="u"></u></span></button>'), r = refs(el), n = textCell(r.n), t = textCell(r.t); let seen = -1;
  return { el, update(m) { const p = m.progress; if (!p || p.version === seen) return; seen = p.version; const L = p.level; n(String(L.level)); t(L.title); r.u.style.setProperty('--f', L.f.toFixed(3)); } };
}

const NOW = { finish: 'New on your men', kit: 'New on your men', joy: 'When you score', lamps: 'When you score' };
/** After a game: the bar fills from where he was to where he is, and under it stands what he has reached, or what comes next. */
export function levelBar(bus, wait = 900) {
  const el = node('<button class="xp" data-go="card" data-focus><b class="n" data-ref="n"></b><span><i data-ref="t"></i><s class="lv" data-ref="bar"><u></u></s></span><em class="n" data-ref="plus"></em></button>'), r = refs(el), n = textCell(r.n), t = htmlCell(r.t), plus = textCell(r.plus), up = classCell(el, 'up'), ring = (name, rate) => { if (el.closest('.on')) bus.emit('sound', { name, rate }); }; let was = null, timer = 0; // (he may have gone on already)
  return {
    el,
    update(m) {
      const p = m.progress, R = p?.report || null; if (R === was) return; was = R; el.hidden = !R; if (!R) return; clearTimeout(timer); const more = R.to.level > R.from.level, N = p.near(1)[0];
      r.bar.style.setProperty('--f', R.from.f.toFixed(3)); n(String(R.from.level)); up(false); plus(`+${num(R.xp)}`);
      t(R.goals.length ? R.goals.slice(0, 2).map((g) => `${icon('star')}<strong>${esc(g.name)}</strong>`).join('') + (R.goals.length > 2 ? `<strong>and ${R.goals.length - 2} more</strong>` : '') : N ? `Next goal: ${esc(N.text)}` : esc(R.to.title));
      timer = setTimeout(() => { r.bar.style.setProperty('--f', more ? '1' : R.to.f.toFixed(3)); if (R.goals.length) ring('select', 1.5); if (more) timer = setTimeout(() => { up(true); ring('start'); p.unveil(); n(String(R.to.level)); r.bar.style.setProperty('--f', R.to.f.toFixed(3)); t(`<strong>Level ${R.to.level}.</strong> ${R.gifts.length === 1 && R.gifts[0].on ? NOW[R.gifts[0].kind] : 'Yours now'}: ${esc(R.gifts.map((g) => g.name.toLowerCase()).join(', ') || R.to.title)}`); }, R.goals.length ? 2200 : 1100); }, wait);
    },
  };
}
