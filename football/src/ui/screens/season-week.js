// How to prepare for the next game, and what is known about whom you meet.
import { S, P, TEAM, team, btn, head, seg, foot, share, nth, row, hurtWord, esc } from './season-parts.js';
import { habits, report } from '../../football/scout.js';
import { PRACTICE } from '../../football/gameplan.js';
import { overall } from '../../football/roster.js';
import { sayLine } from '../../football/ledger.js';
import { playArt } from '../playart.js';
import { playCard, callCard } from '../../app/cards.js';

export function plan(X) {
  const { L } = X, g = S.gameOf(L, L.user), p = L.teams[L.user].plan; const vs = S.otherTeam(g, L.user), h = habits(vs), set = (key, list, shares) => `<div class="picks">${list.map((o) => { const s = shares?.find((x) => x.id === o.id); return btn('plan', `${key}:${o.id}`, `<b>${o.label}</b><span>${o.detail}</span>${s ? `<em class="n">${share(s.share)}</em><u style="width:${share(s.share)}%"></u>` : ''}`, p[key] === o.id ? 'on' : ''); }).join('')}</div>`;
  return { title: 'Game plan', sub: `${S.weekName(L.week)}, ${g.h === L.user ? 'against' : 'at'} ${team(vs).city}`, body: `<p class="intro">Pick one look for each side of the ball. When it comes up on Sunday your men have seen it all week: ${[4, 8, 12][p.work]} points better at reading it, half of that at playing it. The numbers are how often ${team(vs).city} calls it in 100 snaps.</p>` +
    head('The offense works against') + set('off', PRACTICE.off, h.def) + head('The defense works against') + set('def', PRACTICE.def, h.off) + head('How hard') + set('work', PRACTICE.work) +
    head('When you simulate', 'You call the plays yourself when you play') + seg('lean', [[-1, 'Throw more'], [0, 'As usual'], [1, 'Run more']], p.lean) + seg('shots', [[-1, 'Fewer deep shots'], [0, 'As usual'], [1, 'More']], p.shots), foot: foot(['back', '', 'Back'], ['go', 'scout', 'Scouting report', 'flag']) };
}

export function scout(X) {
  const { L } = X, g = S.gameOf(L, L.user), id = X.v.id || (g ? S.otherTeam(g, L.user) : L.user), h = habits(id), R = report(S.powerTable(L).S), t = L.teams[id], c = TEAM[id].colors, fam = (list) => `<div class="fams">${list.map((x) => `<div><span>${x.label}</span><b class="n">${share(x.share)}</b><i><u style="width:${share(x.share)}%"></u></i></div>`).join('')}</div>`;
  const card = (x, off) => `<div class="card">${off ? playArt(playCard(x.call)) : playArt(null, callCard(x.call))}<b>${esc(x.call.name)}</b><span>${share(x.share)} in 100 snaps</span></div>`;
  const men = t.men.filter((m) => !m.out && !'K P LS'.includes(m.pos)).sort((a, b) => overall(b) - overall(a)).slice(0, 4), hurt = t.men.filter((m) => m.hurt && S.depthOf(t, m.pos).indexOf(m) < P.STARTERS[m.pos]), mine = R[L.user];
  const bits = [h.run > 0.47 ? 'Runs more than most.' : h.run < 0.4 ? 'Throws more than anybody.' : 'Runs and throws in equal parts.', h.go > 0.04 ? 'Goes for it on fourth down.' : h.go < -0.03 ? 'Punts on fourth down.' : '', h.tempo < -2 ? 'Hurries to the line.' : h.tempo > 1 ? 'Takes its time.' : ''].filter(Boolean).join(' ');
  return { title: team(id).city, sub: 'Scouting report', band: id, body: `<div class="ink" style="--team:${c.primary}"><p class="intro">${TEAM[id].style}. ${bits}</p>${head('On defense', 'calls in 100 snaps')}${fam(h.def)}<div class="cards3">${h.calls.slice(0, 2).map((x) => card(x, false)).join('')}</div>${head('On offense', 'plays in 100 snaps')}${fam(h.off)}<div class="cards3">${[h.runs[0], h.passes[0]].map((x, i) => card({ ...x, share: x.share * (i ? 1 - h.run : h.run) }, true)).join('')}</div>` +
    (id === L.user ? '' : head('Where they stand', 'place in the league, theirs and yours') + `<table class="ranks">${R[id].map((r, i) => `<tr><td>${r.label}</td><td class="n ${r.rank < mine[i].rank ? 'up' : ''}">${nth(r.rank)}</td><td class="rk"><i>${dots(r.rank, mine[i].rank, id, L.user)}</i></td><td class="n ${mine[i].rank < r.rank ? 'up' : ''}">${nth(mine[i].rank)}</td></tr>`).join('')}</table>`) +
    `${head('Men to know')}${men.map((m) => row(m, `${P.POS_NAME[m.pos]}. ${m.st.g ? sayLine(m.st, true) || P.scoutNote(m).split('.')[0] : P.scoutNote(m).split('.')[0]}`)).join('')}${hurt.length ? head('Missing') + hurt.map((m) => row(m, `${P.POS_NAME[m.pos]}. ${hurtWord(m)}`)).join('') : ''}</div>`, foot: foot(['back', '', 'Back'], id !== L.user && g ? ['go', 'plan', 'Game plan', 'flag'] : null) };
}
const dots = (a, b, ta, tb) => Array.from({ length: 8 }, (_, i) => `<s style="${i + 1 === a ? `background:${TEAM[ta].colors.primary}` : i + 1 === b ? `background:${TEAM[tb].colors.primary}` : ''}"></s>`).join('');
