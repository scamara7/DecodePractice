// Behind the season's front page (week.js): the league, the team, the news, scouting, and the summer for whoever wants to do it by
// hand. Tabs, and pages that open on top of them. It shows model.career (src/app/career.js) and asks for everything through bus
// 'season'. The pages are in season-*.js.
import { node, refs, htmlCell } from '../dom.js';
import { TEAM, S, logoSVG, colors, link } from './season-parts.js';
import { plan, scout } from './season-week.js';
import { league, box, teampage, yearpage, news } from './season-league.js';
import { squad, manpage, board } from './season-team.js';
import { year, slots } from './season-year.js';

const TABS = [['week', 'This week'], ['league', 'League'], ['team', 'Team'], ['news', 'News']];
const ROOT = { week: year, league, team: squad, news }, PAGE = { plan, scout, box, teampage, yearpage, man: manpage, board, slots };

export function createSeason(env, bus, nav) {
  const el = node(`<section class="season paper"><header class="sband" data-ref="band"></header><div class="sbody" data-ref="body"></div><nav class="stabs" data-ref="tabs"></nav><footer class="foot" data-ref="foot"></footer></section>`);
  const r = refs(el), band = htmlCell(r.band), body = htmlCell(r.body), tabs = htmlCell(r.tabs), footer = htmlCell(r.foot);
  let C = null, tab = 'league', stack = [], seen = -1, v = {}, shown = '', tops = new Map(), home = false;
  const ask = (o) => bus.emit('season', o), top = () => stack[stack.length - 1];
  const open = (page, id) => { tops.set(shown, r.body.scrollTop); stack.push({ page, id }); v.sure = null; draw(); };

  function draw() {
    const L = C?.L, at = top(), X = { L, C, v: { ...v, ...(at?.id !== undefined ? { id: at.id } : {}) }, env }; let key, p;
    if (at) { p = PAGE[at.page](X); key = `${at.page}:${at.id ?? ''}`; } else if (!L) { p = slots(X); key = 'slots'; } else { p = ROOT[tab](X); if (tab === 'news') p.body += `<div class="slines last">${link('go', 'slots', 'Seasons', `${C.index.slots.filter(Boolean).length} of 3 places used`)}</div>`; key = `${tab}:${tab === 'week' ? `${L.year}${L.phase}${L.day ?? ''}${L.pick ?? ''}` : v[{ league: 'league', team: 'squad' }[tab]] || ''}`; }
    const id = p.band || L?.user, S1 = L && !at && S.playing(L) ? S.records(L)[L.user] : null, sub = p.sub ?? (S1 ? `${S.recordText(S1)}, season ${L.year}` : L ? `Season ${L.year}` : '');
    r.band.style.cssText = id ? colors(id) : '--bg:#0c0c0d;--fg:#fff'; el.style.setProperty('--team', id ? TEAM[id].colors.primary : '#0c0c0d');
    band(`${id && !(at?.page === 'slots') ? logoSVG(id, { size: 48 }) : ''}<div><h2>${p.title}</h2>${sub ? `<p>${sub}</p>` : ''}</div>${p.rating ? `<strong class="n">${p.rating}</strong>` : ''}`);
    body(p.body); footer(p.foot); const showTabs = !!L && !at; r.tabs.hidden = !showTabs; if (showTabs) tabs(TABS.map(([i, name]) => `<button data-a="tab" data-x="${i}" data-focus class="${i === tab ? 'on' : ''}">${i !== 'week' || S.playing(L) ? name : L.phase === 'review' ? 'The cup' : 'Summer'}</button>`).join(''));
    if (key !== shown) { r.body.scrollTop = at ? 0 : tops.get(key) || 0; shown = key; r.body.classList.remove('in'); void r.body.offsetWidth; r.body.classList.add('in'); }
  }
  const sound = (name) => bus.emit('sound', { name });
  const DO = {
    tab(x) { if (x === 'week' && (S.playing(C.L) || C.L.phase === 'review')) return DO.front(); tops.set(shown, r.body.scrollTop); if (tab === x) tops.delete(shown); tab = x; stack = []; v.pick = null; draw(); },
    go(x) { const [page, id] = x.split(':'); open(page, id); }, man: (x) => open('man', x), team: (x) => open('teampage', x), box: (x) => open('box', x),
    set(x) { const i = x.indexOf(':'), k = x.slice(0, i), val = x.slice(i + 1); if (k === 'lean' || k === 'shots') { ask({ do: 'plan', key: k, val: +val }); return; } v[k] = k === 'minutes' ? +val : val; v.pick = null; const y = r.body.scrollTop; draw(); if (!['league', 'squad'].includes(k)) r.body.scrollTop = y; },
    plan(x) { const [k, val] = x.split(':'); ask({ do: 'plan', key: k, val: k === 'work' ? +val : val }); }, wk(x) { v.wk = +x; draw(); },
    pick(x) { x = +x; if (!v.pick) { v.pick = x; return draw(); } if (v.pick === x) { v.pick = null; return open('man', x); } const a = v.pick, t = C.L.teams[C.L.user], p = (i) => t.men.find((m) => m.pid === i)?.pos; if (p(a) !== p(x)) { v.pick = x; return draw(); } v.pick = null; ask({ do: 'swap', a, b: x }); },
    pickman(x) { v.pick = v.pick === +x ? null : +x; draw(); }, visit(x) { ask({ do: 'visit', pid: +x }); },
    do(x) { v.pick = null; v.sure = null; ask({ do: x }); if (x === 'next') { v.wk = null; r.body.scrollTop = 0; } }, do1(x) { const [what, pid] = x.split(':'); v.pick = null; ask({ do: what, pid: +pid }); if (top()?.page === 'man') DO.back(); },
    cut(x) { if (v.sure !== 'cut') { v.sure = 'cut'; return draw(); } v.sure = null; stack.pop(); ask({ do: 'cut', pid: +x }); }, sure(x) { if (v.sure !== x) { v.sure = x; return draw(); } v.sure = null; ask({ do: x }); },
    open(x) { ask({ do: 'open', slot: +x }); DO.front(); }, erase(x) { if (v.sure !== `erase${x}`) { v.sure = `erase${x}`; return draw(); } v.sure = null; ask({ do: 'erase', slot: +x }); },
    new(x) { nav.show('season', { slot: +x }); }, front() { stack = []; nav.show('season'); },
    simto(x) { v.wk = null; ask({ do: 'simTo', week: +x }); DO.front(); }, back() { stack.pop(); if (home && !stack.length) return DO.front(); v.sure = null; draw(); if (tops.has(shown)) r.body.scrollTop = tops.get(shown); }, none() {},
  };
  el.addEventListener('click', (e) => { const b = e.target.closest('[data-a]'); if (!b || !C) return; const a = b.dataset.a; if (a !== 'none') sound(a === 'back' || a === 'front' ? 'back' : ['set', 'tab', 'wk'].includes(a) ? 'move' : 'select'); DO[a]?.(b.dataset.x); });
  return {
    el, covers: true,
    /** tab: one of the tabs, or a page that closes back to the front (home). */
    enter(params, model) { C = model?.career || null; if (!C) return; const at = params.page || params.tab; home = !!PAGE[at]; stack = home ? [{ page: at, id: params.id }] : []; if (ROOT[at]) tab = at; if (tab === 'week' && C.L && S.playing(C.L)) tab = 'league'; seen = C.version; draw(); r.body.scrollTop = 0; },
    update(model) { C = model.career || C; if (tab === 'week' && !stack.length && C?.L && S.playing(C.L)) return DO.front(); if (C && C.version !== seen) { seen = C.version; const y = r.body.scrollTop, k = shown; draw(); if (shown === k) r.body.scrollTop = y; } },
    back() { if (stack.length) DO.back(); else DO.front(); return true; },
    step(d) { if (stack.length || !C?.L) return; const i = TABS.findIndex(([x]) => x === tab); DO.tab(TABS[(i + d + TABS.length) % TABS.length][0]); },
  };
}
