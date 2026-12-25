// This week: the game that waits, how to prepare for it, what happened in the last one.
import { S, P, TEAM, team, colors, btn, head, link, seg, foot, split, gameLine, story, logoSVG, share, nth, row, hurtWord, esc, trophy, bar, icon } from './season-parts.js';
import { habits, report } from '../../football/scout.js';
import { PRACTICE } from '../../football/gameplan.js';
import { dateOf, WEATHER_WORD, TIME_WORD } from '../../football/climate.js';
import { overall } from '../../football/roster.js';
import { unpackLine, sayLine, worth, unpackTeam } from '../../football/ledger.js';
import { clockText, quarterText } from '../dom.js';
import { playArt } from '../playart.js';
import { playCard, callCard } from '../../app/cards.js';

const label = (list, id) => list.find((x) => x.id === id)?.label || '';
/** Both teams on their own colour, visitors left. */
export function duel(L, g, T) {
  const half = (id, cls) => { const r = T.find((x) => x.id === id); return `<button class="duel-t ${cls}" style="${colors(id)}" data-a="team" data-x="${id}" data-focus>${logoSVG(id, { size: 76 })}<b>${team(id).city}</b><span>${S.recordText(r)}${T[0].w + T[0].l + T[0].t ? `, ${nth(r.seed)}` : ''}</span>${g.r ? `<strong class="n">${g.r.s[id === g.h ? 0 : 1]}</strong>` : ''}</button>`; };
  return `<div class="duel ${g.r ? 'over' : ''}">${half(g.a, 'away')}${half(g.h, 'home')}</div>`;
}
const place = (g) => `${team(g.h).stadium}, ${TIME_WORD[g.time]}. ${WEATHER_WORD[g.weather]}, ${g.temp}\u00b0`;
const legsOf = (L) => { const t = L.teams[L.user], men = t.men.filter((m) => S.depthOf(t, m.pos).indexOf(m) < P.STARTERS[m.pos]); return men.reduce((s, m) => s + m.legs, 0) / men.length; };

export function week(X) {
  const { L, C } = X, g = S.gameOf(L, L.user), T = S.standings(L), O = S.odds(L), me = T.find((r) => r.id === L.user), plan = L.teams[L.user].plan, news = L.news.filter((n) => n.w >= L.week - 1).slice(0, 4), hurt = L.teams[L.user].men.filter((m) => m.hurt), legs = legsOf(L);
  let top = '', actions;
  if (g) {
    const vs = S.otherTeam(g, L.user), h = habits(vs), f = S.forecast(L, g), m = Math.round(Math.abs(f.margin)), fav = f.margin >= 0 ? g.h : g.a, c = C.live;
    const need = L.phase === 'playoffs' ? (g.w === S.WEEKS ? 'The winner plays for the championship.' : 'The last game of the year.') : `Playoffs: ${share(O[L.user].in)} in 100. ${stakes(L, T, O)}`;
    top = duel(L, g, T) + `<p class="when">${g.w >= S.WEEKS ? S.weekName(g.w) + ', ' : ''}${dateOf(g.w).text}. ${place(g)}</p>`;
    if (c) top += `<div class="halfway"><b>${c.half ? 'Halftime' : `${quarterText(c.quarter)} quarter, ${clockText(c.clock)} left`}</b><span>${TEAM[g.a].abbr} ${c.score[1]}, ${TEAM[g.h].abbr} ${c.score[0]}. You left this game.</span><div>${btn('do', 'rest', 'Simulate the rest')}${btn('sure', 'concede', X.v.sure === 'concede' ? 'Tap again to concede' : 'Concede')}</div></div>`;
    else top += split(g.a, g.h, 1 - f.home, m < 1 ? 'chance to win, even game' : `chance to win. ${team(fav).city} by ${m}`);
    top += `<p class="stake">${need}</p>`;
    top += `<div class="slines">${link('go', 'plan', 'Game plan', `${label(PRACTICE.off, plan.off)} and ${label(PRACTICE.def, plan.def).toLowerCase()}, ${['a light', 'a normal', 'a hard'][plan.work]} week`)}${link('go', 'scout', 'Scouting report', `${team(vs).city} plays ${h.def[0].label.toLowerCase()} on ${share(h.def[0].share)} of 100 snaps`)}${link('tab', 'team', 'Your men', `${hurt.length ? `${hurt.length} hurt` : 'Nobody hurt'}, legs ${legs >= 0.88 ? 'fresh' : legs >= 0.78 ? 'a little tired' : 'tired'}`)}${link('go', 'board', 'Draft board', L.visits ? `${L.visits} workout${L.visits === 1 ? '' : 's'} to give` : 'Next workout after this week')}</div>`;
    actions = c ? foot(['title', '', 'Menu'], ['do', 'resume', 'Go on playing', 'flag']) : foot(['title', '', 'Menu'], ['do', 'sim', 'Simulate'], ['do', 'play', 'Play', 'flag']);
  } else {
    const games = S.gamesIn(L, L.week); top = `<p class="stake big">${L.phase === 'playoffs' ? 'Your season is over. The last four play on.' : ''}</p>` + games.map((x) => gameLine(L, x)).join('') + `<div class="slines">${link('go', 'board', 'Draft board', L.visits ? `${L.visits} workouts to give` : 'No workouts left')}</div>`;
    actions = foot(['title', '', 'Menu'], ['do', 'sim', `Play the ${L.week === S.WEEKS ? 'semi-finals' : 'championship'}`, 'flag']);
  }
  const mini = T.slice(0, 5).map((r) => `<tr class="${r.id === L.user ? 'me' : ''} ${r.seed === 4 ? 'cut' : ''}"><td class="n">${r.seed}</td><td class="tm">${logoSVG(r.id, { size: 22 })}${team(r.id).city}</td><td class="n">${S.recordText(r)}</td><td class="n">${share(O[r.id].in)}</td></tr>`).join('') + (me.seed > 5 ? `<tr class="me"><td class="n">${me.seed}</td><td class="tm">${logoSVG(me.id, { size: 22 })}${team(me.id).city}</td><td class="n">${S.recordText(me)}</td><td class="n">${share(O[me.id].in)}</td></tr>` : '');
  return { title: S.weekName(L.week), body: top + `<div class="scol">${head('News')}${news.map(story).join('')}</div><div class="scol">${head('Table')}<button class="tbl" data-a="tab" data-x="league"><table class="stand mini"><tr><th></th><th></th><th>W-L</th><th>Playoff %</th></tr>${mini}</table></button></div>`, foot: actions };
}
/** What this game means, when it means something. */
function stakes(L, T, O) {
  const me = T.find((r) => r.id === L.user), left = S.WEEKS - L.week; if (!L.week) return 'The first four go through.'; if (O[L.user].in > 0.995) return O[L.user].top > 0.05 && O[L.user].top < 0.95 ? 'First place is still open.' : 'You can hardly miss them now.'; if (O[L.user].in < 0.005) return left > 1 ? 'They are all but gone. Play the young men.' : 'They are all but gone.';
  const gap = me.seed > 4 ? T[3].w - me.w : me.w - T[4].w; if (left <= 4) return me.seed > 4 ? `${gap > 0 ? `${gap} behind fourth place` : 'Level with fourth place'} with ${left} to play.` : `${gap > 0 ? `${gap} clear of fifth` : 'Level with fifth'} with ${left} to play.`; return `You are ${nth(me.seed)} of eight.`;
}

export function plan(X) {
  const { L } = X, g = S.gameOf(L, L.user), p = L.teams[L.user].plan; if (!g) return week(X); const vs = S.otherTeam(g, L.user), h = habits(vs), set = (key, list, shares) => `<div class="picks">${list.map((o) => { const s = shares?.find((x) => x.id === o.id); return btn('plan', `${key}:${o.id}`, `<b>${o.label}</b><span>${o.detail}</span>${s ? `<em class="n">${share(s.share)}</em><u style="width:${share(s.share)}%"></u>` : ''}`, p[key] === o.id ? 'on' : ''); }).join('')}</div>`;
  return { title: 'Game plan', sub: `${S.weekName(L.week)}, ${g.h === L.user ? 'against' : 'at'} ${team(vs).city}`, body: `<p class="intro">Pick one look for each side of the ball. When it comes up on Sunday your men have seen it all week: ${[4, 8, 12][p.work]} points better at reading it, half of that at playing it. The numbers are how often ${team(vs).city} calls it in 100 snaps.</p>` +
    head('The offense works against') + set('off', PRACTICE.off, h.def) + head('The defense works against') + set('def', PRACTICE.def, h.off) + head('How hard') + set('work', PRACTICE.work) +
    head('When you simulate', 'You call the plays yourself when you play') + seg('lean', [[-1, 'Throw more'], [0, 'As usual'], [1, 'Run more']], p.lean) + seg('shots', [[-1, 'Fewer deep shots'], [0, 'As usual'], [1, 'More']], p.shots), foot: foot(['back', '', 'Back'], ['go', 'scout', 'Scouting report', 'flag']) };
}

export function scout(X) {
  const { L } = X, g = S.gameOf(L, L.user), id = X.v.id || (g ? S.otherTeam(g, L.user) : L.user), h = habits(id), R = report(S.powerTable(L).S), t = L.teams[id], c = TEAM[id].colors, fam = (list) => `<div class="fams">${list.map((x) => `<div><span>${x.label}</span><b class="n">${share(x.share)}</b><i><u style="width:${share(x.share)}%"></u></i></div>`).join('')}</div>`;
  const card = (x, off) => `<div class="card">${off ? playArt(playCard(x.call)) : playArt(null, callCard(x.call))}<b>${esc(x.call.name)}</b><span>${share(x.share)} in 100 snaps</span></div>`;
  const men = t.men.filter((m) => !m.out && !'K P LS'.includes(m.pos)).sort((a, b) => overall(b) - overall(a)).slice(0, 4), hurt = t.men.filter((m) => m.hurt && S.depthOf(t, m.pos).indexOf(m) < P.STARTERS[m.pos]), mine = R[L.user];
  const bits = [h.run > 0.47 ? 'Runs more than most.' : h.run < 0.4 ? 'Throws more than anybody.' : 'Runs and throws in equal parts.', h.go > 0.04 ? 'Goes for it on fourth down.' : h.go < -0.03 ? 'Punts on fourth down.' : '', h.tempo < -2 ? 'Hurries to the line.' : h.tempo > 1 ? 'Takes its time.' : ''].filter(Boolean).join(' ');
  return { title: team(id).city, sub: 'Scouting report', body: `<div class="ink" style="--team:${c.primary}"><p class="intro">${TEAM[id].style}. ${bits}</p>${head('On defense', 'calls in 100 snaps')}${fam(h.def)}<div class="cards3">${h.calls.slice(0, 2).map((x) => card(x, false)).join('')}</div>${head('On offense', 'plays in 100 snaps')}${fam(h.off)}<div class="cards3">${[h.runs[0], h.passes[0]].map((x, i) => card({ ...x, share: x.share * (i ? 1 - h.run : h.run) }, true)).join('')}</div>` +
    (id === L.user ? '' : head('Where they stand', 'place in the league, theirs and yours') + `<table class="ranks">${R[id].map((r, i) => `<tr><td>${r.label}</td><td class="n ${r.rank < mine[i].rank ? 'up' : ''}">${nth(r.rank)}</td><td class="rk"><i>${dots(r.rank, mine[i].rank, id, L.user)}</i></td><td class="n ${mine[i].rank < r.rank ? 'up' : ''}">${nth(mine[i].rank)}</td></tr>`).join('')}</table>`) +
    `${head('Men to know')}${men.map((m) => row(m, `${P.POS_NAME[m.pos]}. ${m.st.g ? sayLine(m.st, true) || P.scoutNote(m).split('.')[0] : P.scoutNote(m).split('.')[0]}`)).join('')}${hurt.length ? head('Missing') + hurt.map((m) => row(m, `${P.POS_NAME[m.pos]}. ${hurtWord(m)}`)).join('') : ''}</div>`, foot: foot(['back', '', 'Back'], id !== L.user && g ? ['go', 'plan', 'Game plan', 'flag'] : null) };
}
const dots = (a, b, ta, tb) => Array.from({ length: 8 }, (_, i) => `<s style="${i + 1 === a ? `background:${TEAM[ta].colors.primary}` : i + 1 === b ? `background:${TEAM[tb].colors.primary}` : ''}"></s>`).join('');

/** What just happened: your game first, then the league. */
export function result(X) {
  const { L, C } = X, w = C.was.w, g = L.games.find((x) => x.w === w && (x.h === L.user || x.a === L.user)), T = S.standings(L), rest = S.gamesIn(L, w).filter((x) => x !== g), news = L.news.filter((n) => n.w === w).slice(0, 7);
  const lines = g ? g.r.m.map(([pid, l]) => ({ f: S.findMan(L, pid), r: unpackLine(l) })).filter((x) => x.f?.team === L.user).sort((a, b) => worth(b.r) - worth(a.r)).slice(0, 3) : [], hurt = g ? (g.hurt || []).map(([pid]) => S.findMan(L, pid)).filter((x) => x?.team === L.user && x.m.hurt) : [], me = T.find((r) => r.id === L.user);
  const won = g && S.winner(g) === L.user, tie = g && !S.winner(g), say = !g ? S.weekName(w) : tie ? 'A tie' : won ? `${team(L.user).city} wins` : `${team(L.user).city} loses`;
  const sub = L.phase === 'review' ? '' : `${S.recordText(me)}, ${nth(me.seed)} in the table`;
  return { title: say, sub: sub || `Season ${L.year}`, body: (g ? duel(L, g, T) + `<div class="slines">${link('box', L.games.indexOf(g), 'Box score', g.r.ot ? 'Decided in overtime' : scoringNote(g))}</div>${head('Your best')}${lines.map((x) => row(x.f.m, esc(sayLine(x.r)), { num: '' })).join('')}` : '') + (hurt.length ? head('Hurt') + hurt.map((x) => row(x.m, `${P.POS_NAME[x.m.pos]}. ${hurtWord(x.m)}`)).join('') : '') +
    (rest.length ? head(g ? 'Around the league' : 'Results') + rest.map((x) => gameLine(L, x)).join('') : '') + head('News') + news.map(story).join(''), foot: foot(['seen', '', !S.playing(L) ? 'The cup' : `On to ${L.week >= S.WEEKS ? 'the ' : ''}${S.weekName(L.week).toLowerCase()}`, 'flag']) };
}
const scoringNote = (g) => { const a = unpackTeam(g.r.t[1]), h = unpackTeam(g.r.t[0]), y = (t) => t.passYds + t.rushYds - t.sackYds; return `${TEAM[g.a].abbr} ${y(a)} yards, ${TEAM[g.h].abbr} ${y(h)}`; };
void trophy; void bar; void icon;
