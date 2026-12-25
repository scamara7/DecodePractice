// Between two seasons: the cup, the awards, contracts, free agency, the draft and the summer. And how a season begins.
import { S, P, TEAM, team, colors, btn, head, seg, foot, logoSVG, row, esc, trophy, share, nth, link, story } from './season-parts.js';
import { kitSVG } from '../kit.js';
import { awardsOf } from './season-league.js';
import { capLine, prospect, bestAt, range } from './season-team.js';
import { sayLine, unpackLine } from '../../football/ledger.js';
import * as O from '../../football/offseason.js';
import { draftValue } from '../../football/people.js';
import { strength, leagueNorm } from '../../football/quick-game.js';
import { rosterOf } from '../../football/roster.js';
import { report } from '../../football/scout.js';
import { SLOTS } from '../../app/career.js';

const STEPS = [['resign', 'Contracts'], ['free', 'Free agents'], ['draft', 'Draft'], ['camp', 'Summer']];
const steps = (now) => `<ol class="steps">${STEPS.map(([id, name], i) => `<li class="${id === now ? 'on' : i < STEPS.findIndex((s) => s[0] === now) ? 'done' : ''}">${name}</li>`).join('')}</ol>`;
export function year(X) { return { review, resign, free, draft, camp }[X.L.phase](X); }

function review(X) {
  const { L } = X, h = L.history[L.history.length - 1], me = h.champ === L.user, g = L.games[L.games.length - 1];
  const mine = { champion: 'You won it all.', final: 'You lost the last game of the year.', semi: 'You went out in the semi-final.', out: `You finished ${nth(h.me.seed)}.` }[h.me.end];
  return { bare: true, title: '', body: `<div class="cupday" style="${colors(h.champ)}">${me ? rain(h.champ) : ''}<p>Season ${h.y}</p>${trophy(h.champ)}<h2 style="--n:${team(h.champ).nick.length}">${team(h.champ).nick}</h2><h3>${me ? 'You are champions' : 'Champions'}</h3><p class="n">${h.score[0]}\u2013${h.score[1]}</p><p>over ${team(h.second).city}</p></div><p class="stake big">${me ? `${h.me.rec} and the cup. ${titles(L)}` : `${mine} ${h.me.rec}.`}</p><div class="slines">${link('box', L.games.indexOf(g), 'The championship game', g.r.ot ? 'Decided in overtime' : 'Box score')}</div>${head('Awards')}${awardsOf(L, h)}${head('News')}${L.news.filter((n) => n.w >= 15).slice(0, 5).map(story).join('')}`, foot: foot(['title', '', 'Menu'], ['do', 'next', 'On to contracts', 'flag']) };
}
/** Paper in the team's colours, falling for a while. Only for your own title. */
const rain = (id) => { const c = TEAM[id].colors, list = [c.secondary || '#fff', '#fff', c.accent || c.secondary || '#fff']; return `<div class="rain">${Array.from({ length: 36 }, (_, i) => `<i style="left:${(i * 61) % 100}%;background:${list[i % 3]};animation-delay:${((i * 37) % 50) / 10}s;animation-duration:${3 + ((i * 13) % 20) / 10}s;--r:${(i % 2 ? 1 : -1) * (300 + i * 17)}deg"></i>`).join('')}</div>`; };
const titles = (L) => { const n = L.history.filter((h) => h.champ === L.user).length; return n > 1 ? `Your ${nth(n)} title.` : 'Your first title.'; };

function resign(X) {
  const { L } = X, t = L.teams[L.user], due = L.expiring.map((pid) => t.men.find((m) => m.pid === pid)).filter(Boolean).sort((a, b) => S.overall(b) - S.overall(a)), gone = L.gone.filter((x) => x.team === L.user);
  return { title: 'Contracts', sub: due.length ? `${due.length} to decide` : 'Everybody is settled', body: steps('resign') + capLine(L) + '<p class="nb tip">The money of men whose contract ends counts until you decide. Men you do not keep are gone when the market opens.</p>' + due.map((m) => { const more = m.want.pay - m.pay; return `<div class="deal"><button data-a="man" data-x="${m.pid}" data-focus><i class="n lead">${m.pos}</i><div><b>${esc(m.first)} ${esc(m.last)}</b><span>${m.age} years old. ${sayLine(unpackLine(m.past[m.past.length - 1]?.[2]), true) || `${P.POS_NAME[m.pos]}`}</span></div><strong class="n">${P.ovr(m)}</strong></button><div>${btn('do1', `letGo:${m.pid}`, 'Let go')}${btn('do1', `keep:${m.pid}`, `Keep for ${P.money(m.want.pay)}<small>${m.want.years} year${m.want.years === 1 ? '' : 's'}, ${more >= 0.05 ? `${P.money(more)} more` : more <= -0.05 ? `${P.money(-more)} less` : 'the same'}</small>`, 'yes')}</div></div>`; }).join('') + (gone.length ? head('Retired') + gone.map((x) => `<article class="story"><i style="background:${TEAM[x.team].colors.primary}"></i><div><b>${esc(x.name)}, ${P.POS_NAME[x.pos].toLowerCase()}, ${x.age}</b><p>${x.years ? `${x.years} season${x.years === 1 ? '' : 's'} on record. ` : ''}${sayLine(unpackLine(x.line), true)}</p></div></article>`).join('') : ''), foot: foot(['title', '', 'Menu'], ['do', 'next', 'Open the market', 'flag']) };
}
const UNITS = { O: P.OFF_POS, D: P.DEF_POS, K: P.KICK_POS };
function free(X) {
  const { L, v } = X, t = L.teams[L.user], unit = v.unit || 'O', list = L.free.filter((m) => UNITS[unit].includes(m.pos)).sort((a, b) => S.overall(b) - S.overall(a)).slice(0, 40), moves = L.moves.slice(-8).reverse(), thin = P.POSITIONS.filter((p) => t.men.filter((m) => m.pos === p).length < P.STARTERS[p]);
  return { title: 'Free agents', sub: `Day ${L.day} of ${O.FREE_DAYS}`, body: steps('free') + capLine(L) + (L.day === 1 ? '<p class="nb tip">Every night the other teams sign who they want, and prices fall.</p>' : '') + (thin.length ? `<p class="nb warn">Nobody to start at ${thin.map((p) => P.POS_NAME[p].toLowerCase()).join(', ')}.</p>` : '') + seg('unit', [['O', 'Offense'], ['D', 'Defense'], ['K', 'Kicking']], unit) + list.map((m) => row(m, `${P.POS_NAME[m.pos]}, ${m.age}. You have ${bestAt(t, m.pos)}`, { lead: m.pos, tag: `<em class="n cost">${P.money(m.want.pay)}<small>${m.want.years} yr</small></em>` })).join('') + (moves.length ? head('Signed last night') + moves.map((x) => `<article class="story"><i style="background:${TEAM[x.team].colors.primary}"></i><div><b>${esc(x.name)} to ${team(x.team).city}</b><p>${P.POS_NAME[x.pos]}, rated ${Math.round(x.o)}, ${P.money(x.pay)}</p></div></article>`).join('') : ''), foot: foot(['title', '', 'Menu'], ['do', 'next', L.day < O.FREE_DAYS ? 'End the day' : 'On to the draft', 'flag']) };
}
function draft(X) {
  const { L, v } = X, t = L.teams[L.user], over = O.draftOver(L), mine = L.picks.filter((p) => p.team === L.user), last = L.picks.slice(-7).reverse(), n = L.pick, rd = Math.floor(n / S.IDS.length) + 1, unit = v.bunit || 'all', list = [...L.prospects].sort((a, b) => draftValue(b) - draftValue(a)).filter((m) => unit === 'all' || (unit === 'need' ? O.needOf(t, m.pos) > 2.2 : P.unitOf(m.pos) === unit)).slice(0, 30), sel = v.pick && L.prospects.find((m) => m.pid === v.pick);
  const got = mine.length ? head('Your picks') + mine.map((p) => { const m = t.men.find((x) => x.pid === p.pid); return m ? row(m, `${P.POS_NAME[m.pos]}, ${m.school}. Pick ${p.n}`, { lead: m.pos, num: `${range(m)}`, cls: 'pro' }) : ''; }).join('') : '';
  if (over) return { title: 'The draft is over', sub: `${mine.length} new men`, body: steps('draft') + got + head('First round') + L.picks.slice(0, 8).map(pickLine).join(''), foot: foot(['title', '', 'Menu'], ['do', 'next', 'On to the summer', 'flag']) };
  return { title: `Pick ${n + 1} is yours`, sub: `Round ${rd} of ${O.ROUNDS}`, body: steps('draft') + (last.length ? `<div class="ticker">${last.map((p) => `<span>${logoSVG(p.team, { size: 20 })}${p.n}. ${esc(p.name)}, ${p.pos}</span>`).join('')}</div>` : '') + `<div class="snav">${seg('bunit', [['all', 'Best'], ['need', 'Your needs'], ['O', 'Offense'], ['D', 'Defense']], unit)}</div>` + list.map((m, i) => prospect(m, i, t, 'pickman').replace('class="srow ', `class="srow ${v.pick === m.pid ? 'on ' : ''}`) + (v.pick === m.pid ? `<p class="why">${P.scoutNote(m)} ${m.sure > 2 && L.visits ? btn('visit', m.pid, `Workout first (${L.visits} left)`, 'tool ink') : ''}</p>` : '')).join('') + got, foot: foot(['title', '', 'Menu'], sel ? ['do1', `draft:${sel.pid}`, `Draft ${esc(sel.last)}`, 'flag'] : ['none', '', 'Tap a man', 'flag wait']) };
}
const pickLine = (p) => `<article class="story"><i style="background:${TEAM[p.team].colors.primary}"></i><div><b>${p.n}. ${esc(p.name)}</b><p>${P.POS_NAME[p.pos]}, ${team(p.team).city}</p></div></article>`;
function camp(X) {
  const { L } = X, t = L.teams[L.user], no = O.notReady(L), grown = L.grown.filter((x) => x[2] === L.user).map(([pid, d]) => [t.men.find((m) => m.pid === pid), d]).filter((x) => x[0]).sort((a, b) => b[1] - a[1]), up = grown.filter((x) => x[1] > 0), down = grown.filter((x) => x[1] < 0).reverse(), line = ([m, d]) => row(m, `${P.POS_NAME[m.pos]}, ${m.age}`, { lead: m.pos, tag: `<em class="n cost">${d > 0 ? '+' : '\u2212'}${Math.abs(d)}</em>` });
  return { title: 'Summer', sub: 'Everybody is a year older', body: steps('camp') + capLine(L) + (no ? `<p class="nb warn">You are ${no}. Release men on their page.</p>` : '<p class="nb tip">Missing places are filled with cheap men when the season starts.</p>') + `<div class="slines">${link('tab', 'team', 'Your men', `${t.men.length} on the roster`)}</div>` + (up.length ? head('Better than last year') + up.map(line).join('') : '') + (down.length ? head('Slower than last year') + down.map(line).join('') : '') + head('News') + L.news.filter((n) => n.w > 15).slice(0, 4).map(story).join(''), foot: foot(['title', '', 'Menu'], ['do', 'next', `Start season ${L.year + 1}`, 'flag']) };
}

// ---------------------------------------------------------------- the first page: which season, which team
export function slots(X) {
  const { C, v } = X, S3 = Array.from({ length: SLOTS }, (_, i) => C.index.slots[i]);
  return { title: 'Seasons', sub: C.kept ? '' : 'This browser keeps nothing: a season lasts as long as this page', body: S3.map((s, i) => (s ? `<div class="slot" style="${colors(s.user)}"><button data-a="open" data-x="${i}" data-focus>${logoSVG(s.user, { size: 54 })}<div><b>${team(s.user).city}</b><span>Season ${s.year}, ${s.phase === 'regular' || s.phase === 'playoffs' ? S.weekName(s.week).toLowerCase() : 'off-season'}. ${s.rec}</span></div></button><button data-a="erase" data-x="${i}" data-focus class="del">${v.sure === `erase${i}` ? 'Tap again to delete' : 'Delete'}</button></div>` : `<button class="slot empty" data-a="new" data-x="${i}" data-focus><b>New season</b><span>Pick one of eight teams</span></button>`)).join(''), foot: foot(['title', '', 'Menu']) };
}
let RANK = null;
export function pickteam(X) {
  const { v } = X, i = v.ti ?? 0, id = S.IDS[i], t = TEAM[id]; if (!RANK) { const St = Object.fromEntries(S.IDS.map((k) => [k, strength(rosterOf(TEAM[k]))])); void leagueNorm; RANK = report(St); }
  const R = RANK[id], mean = (k) => RANK[k].slice(0, 7).reduce((s, x) => s + x.rank, 0), order = [...S.IDS].sort((a, b) => mean(a) - mean(b)).indexOf(id), say = order < 2 ? 'Built to win now' : order < 5 ? 'In the middle of the league' : 'A rebuild';
  return { title: 'Pick your team', sub: '', bare: true, body: `<div class="tpick" style="${colors(id)}"><div class="tpick-n"><p>${t.city}, ${t.stadium}</p><h2 style="--n:${Math.max(7, t.nick.length)}">${t.nick}</h2></div><div class="tpick-k">${kitSVG(t, 'home', { num: 21, face: -1 })}</div><div class="tpick-i"><b>${say}</b>${R.slice(0, 7).map((x) => `<div><span>${x.label}</span><i class="n">${nth(x.rank)}</i></div>`).join('')}</div><div class="tpick-b">${btn('ti', (i + 7) % 8, '\u2039')}<span>${i + 1} of 8</span>${btn('ti', (i + 1) % 8, '\u203a')}</div></div><div class="pad set">${head('Minutes a quarter', 'the whole league plays the same')}${seg('minutes', [3, 4, 5, 6, 8, 10, 15].map((n) => [n, n]), v.minutes ?? 5)}${head('Difficulty', 'when you play')}${seg('difficulty', [['rookie', 'Rookie'], ['pro', 'Pro'], ['allpro', 'All-Pro'], ['real', 'Real']], v.difficulty ?? 'pro')}</div>`, foot: foot(['back', '', 'Back'], ['create', id, 'Start the season', 'flag']) };
}
void share; void seg;
