// Your team: the depth chart, what everybody costs, who is out there without a team, and the page of one man.
import { S, P, TEAM, team, btn, head, seg, foot, logoSVG, row, esc, bar, contract, hurtWord, legsWord, link, icon } from './season-parts.js';
import { sayLine, unpackLine } from '../../football/ledger.js';
import { careerOf, needOf } from '../../football/offseason.js';
import { draftValue, scoutNote, KEY_NAME, watched } from '../../football/people.js';
import { AWARD } from './season-league.js';
void link;

export function squad(X) {
  const { L, v } = X, page = v.squad || 'depth', week = S.playing(L) ? S.weekName(L.week) : 'Off-season';
  return { title: 'Team', body: `<div class="snav">${seg('squad', [['depth', 'Depth chart'], ['pay', 'Contracts'], ['free', 'Free agents']], page)}</div>${{ depth, pay, free }[page](X)}`, foot: foot(['title', '', 'Menu'], ['tab', 'week', week, 'flag']) };
}
const UNITS = { O: P.OFF_POS, D: P.DEF_POS, K: P.KICK_POS };
function depth({ L, v }) {
  const t = L.teams[L.user], unit = v.unit || 'O', pick = v.pick && t.men.find((m) => m.pid === v.pick);
  return seg('unit', [['O', 'Offense'], ['D', 'Defense'], ['K', 'Kicking']], unit) + `<p class="nb tip">${pick ? `Tap the man who takes ${esc(pick.last)}'s place. Tap ${esc(pick.last)} again for his page.` : 'Tap two men at a position to change places. Tap one man twice for his page.'}</p>` + UNITS[unit].map((pos) => { const men = S.depthOf(t, pos), n = P.STARTERS[pos]; return head(P.POS_NAME[pos], n > 1 ? `${n} start` : '') + men.map((m, i) => row(m, m.hurt ? hurtWord(m) : `${m.age} years old. ${legsWord(m)}`, { a: 'pick', on: v.pick === m.pid, lead: i < n ? m.num : m.num, cls: `${i >= n ? 'bench' : ''} ${pick && pick.pos !== pos ? 'dim' : ''}`, tag: legs(m) })).join(''); }).join('');
}
const legs = (m) => `<em class="legs ${m.legs < 0.76 ? 'low' : ''}"><u style="height:${Math.round(m.legs * 100)}%"></u></em>`;
export const capLine = (L) => { const t = L.teams[L.user], used = S.payroll(t); return `<div class="cap"><p><b class="n">${P.money(Math.max(0, S.CAP - used))}</b><span>${used > S.CAP ? `over the cap by ${P.money(used - S.CAP)}` : 'left under the cap'}</span><b class="n">${t.men.length}</b><span>of ${P.ROSTER} men</span></p>${bar(used, 0, S.CAP, used > S.CAP ? '#d33' : 'var(--ink)')}${t.dead ? `<p class="d">${P.money(t.dead)} of it goes to men you released.</p>` : ''}</div>`; };
function pay({ L }) { const t = L.teams[L.user]; return capLine(L) + [...t.men].sort((a, b) => b.pay - a.pay || S.overall(b) - S.overall(a)).map((m) => row(m, `${P.POS_NAME[m.pos]}, ${m.age}. ${m.years} year${m.years === 1 ? '' : 's'}`, { lead: m.pos, tag: `<em class="n cost">${P.money(m.pay)}</em>` })).join(''); }
function free({ L, v }) {
  const unit = v.unit || 'O', t = L.teams[L.user], list = L.free.filter((m) => UNITS[unit].includes(m.pos)).sort((a, b) => S.overall(b) - S.overall(a)).slice(0, 40), full = S.playing(L) && t.men.length >= P.ROSTER;
  return capLine(L) + seg('unit', [['O', 'Offense'], ['D', 'Defense'], ['K', 'Kicking']], unit) + `<p class="nb tip">${full ? `Your roster is full. Whoever you sign takes the place of your last man there.` : 'Tap a man to see him and sign him.'}</p>` + list.map((m) => row(m, m.hurt ? hurtWord(m) : `${P.POS_NAME[m.pos]}, ${m.age}. You have ${bestAt(t, m.pos)}`, { lead: m.pos, tag: `<em class="n cost">${P.money(m.want?.pay ?? P.MIN_PAY)}</em>` })).join('');
}
export const bestAt = (t, pos) => { const L = t.men.filter((m) => m.pos === pos).map((m) => P.ovr(m)).sort((a, b) => b - a); return L.length ? L.slice(0, Math.max(1, P.STARTERS[pos])).join(', ') : 'nobody'; };

/** One man. The buttons at the bottom are whatever can be done with him today. */
export function manpage(X) {
  const { L, v } = X, f = S.findMan(L, +v.id); if (!f) return { title: 'Gone', body: '<p class="nb">He is no longer in the league.</p>', foot: foot(['back', '', 'Back']) };
  const { m } = f, mine = f.team === L.user, scouted = f.prospect, total = careerOf(m, S.playing(L)), peak = m.age < 26 && m.pot > S.overall(m) + 3 ? 'Still growing. ' : '', b = [['back', '', 'Back']];
  if (scouted) { if (m.sure > 2 && L.visits > 0) b.push(['visit', m.pid, 'Invite for a workout', 'flag']); } else if (mine && m.want) b.push(['do1', `letGo:${m.pid}`, 'Let him go'], ['do1', `keep:${m.pid}`, `Keep, ${P.money(m.want.pay)}`, 'flag']); else if (mine) b.push(['cut', m.pid, v.sure === 'cut' ? 'Tap again' : 'Release']); else if (!f.team && L.phase !== 'review') b.push(['do1', `sign:${m.pid}`, `Sign, ${P.money(m.want?.pay ?? P.MIN_PAY)}`, 'flag']);
  const full = !f.team && !scouted && S.playing(L) && L.teams[L.user].men.length >= P.ROSTER ? P.spare(L, m.pos) : null, cost = S.playing(L) ? `, but ${P.money(m.pay / 2)} stays on your books this season` : '';
  const warn = v.sure === 'cut' && mine ? `<p class="nb warn">Releasing him frees ${P.money(S.playing(L) ? m.pay / 2 : m.pay)}${cost}.</p>` : full ? `<p class="nb tip">Your roster is full. ${esc(full.first)} ${esc(full.last)}, ${full.pos}, rated ${P.ovr(full)}, makes room.</p>` : '';
  const chance = scouted ? `<div class="guess"><b class="n">${range(m)}</b><span>${m.sure > 2 ? 'What he may become. A workout narrows it.' : 'What he may become, after his workout.'}</span></div>` : '';
  const ratings = scouted ? '' : head('What he does well') + `<div class="fams two">${watched(m).map(([k, n]) => `<div><span>${KEY_NAME[k]}</span><b class="n">${n}</b>${bar(n, 40, 99)}</div>`).join('')}</div>`;
  const years = [...m.past].reverse(), hon = (m.honors || []).map(([y, k]) => `${AWARD[k]}, season ${y}`), info = scouted ? `${m.school}, ${m.age}. ${Math.floor(m.height * 39.37 / 12)}'${Math.round(m.height * 39.37 % 12)}", ${Math.round(m.mass * 2.2046)} pounds. Forty yards in ${m.speed40}.` : `${m.age} years old, ${m.exp ? `${m.exp} year${m.exp === 1 ? '' : 's'} in the league` : 'a rookie'}. ${Math.floor(m.height * 39.37 / 12)}'${Math.round(m.height * 39.37 % 12)}", ${Math.round(m.mass * 2.2046)} pounds. ${m.pick ? `Pick ${m.pick.n} of ${team(m.pick.team).city} in season ${m.pick.y}. ` : ''}`;
  return { title: `${esc(m.first)} ${esc(m.last)}`, sub: `${P.POS_NAME[m.pos]}${f.team ? `, ${team(f.team).city}, no. ${m.num}` : scouted ? ', draft prospect' : ', free agent'}`, band: f.team, rating: scouted ? null : P.ovr(m), body: warn + chance + `<p class="intro">${scoutNote(m)} ${peak}${info}</p>` + (scouted ? '' : `<div class="facts"><div><span>Contract</span><b>${m.want && mine ? `Asks ${P.money(m.want.pay)}, ${m.want.years} year${m.want.years === 1 ? '' : 's'}` : f.team ? contract(m) : `Asks ${P.money(m.want?.pay ?? P.MIN_PAY)}`}</b></div><div><span>Legs</span><b>${legsWord(m)}</b></div>${m.hurt ? `<div><span>Injury</span><b>${hurtWord(m)}</b></div>` : ''}</div>`) + ratings +
    (sayLine(m.st) ? head('This season', `${m.st.g || 0} game${m.st.g === 1 ? '' : 's'}`) + `<p class="intro">${sayLine(m.st)}.</p>` : '') + (years.length ? head('Career', years.length > 1 ? sayLine(total, true) : '') + `<table class="men yrs">${years.map(([y, id, l]) => `<tr><td><i style="background:${TEAM[id].colors.primary}"></i><b>Season ${y}</b> <span>${TEAM[id].abbr}</span></td><td>${sayLine(unpackLine(l), true) || `${unpackLine(l).g || 0} games`}</td></tr>`).join('')}</table>` : '') + (hon.length ? head('Honors') + `<ul class="hon">${hon.map((h) => `<li>${h}</li>`).join('')}</ul>` : ''), foot: foot(...b) };
}

/** The men who come out this year, best guess first. */
export function board(X) {
  const { L, v } = X, unit = v.bunit || 'all', t = L.teams[L.user], list = [...L.prospects].sort((a, b) => draftValue(b) - draftValue(a)).filter((m) => unit === 'all' || (unit === 'need' ? needOf(t, m.pos) > 2.2 : P.unitOf(m.pos) === unit)).slice(0, 45), live = L.phase === 'draft';
  return { title: 'Draft board', sub: live ? '' : L.visits ? `${L.visits} workout${L.visits === 1 ? '' : 's'} to give` : 'One more workout after each week', body: `<div class="snav">${seg('bunit', [['all', 'Best'], ['need', 'Your needs'], ['O', 'Offense'], ['D', 'Defense']], unit)}</div><p class="nb tip">The range is what he may become. Nobody knows for sure. A workout narrows it from twelve points to four.</p>` + (list.map((m, i) => prospect(m, i, t)).join('') || '<p class="nb">Nobody left at the places you need.</p>'), foot: foot(['back', '', 'Back']) };
}
/** What he may become, as far as anybody knows. */
export const range = (m) => `${m.guess - m.sure}\u2013${Math.min(99, m.guess + m.sure)}`;
export const prospect = (m, i, t, a = 'man') => row(m, `${P.POS_NAME[m.pos]}, ${m.school}. ${t ? `You have ${bestAt(t, m.pos)}` : ''}`, { a, lead: m.pos, num: `${range(m)}`, cls: `pro ${m.sure < 4 ? 'seen' : ''}`, tag: m.sure < 4 ? `<em class="chk">${icon('eye')}</em>` : '' });
void logoSVG; void btn;
