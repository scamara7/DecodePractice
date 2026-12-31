// The league paper. Every line reports something that happened, with the number that proves it. Nothing is written that the
// books cannot back up, and each kind of story takes its wordings in turn so that no two weeks read alike.
//   item: { w, y, k: kind, team, pid, t: headline, d: detail, big: how much it matters }
import { TEAM } from './teams.js';
import { overall } from './roster.js';
import { thousands } from '../core/units.js';
import { unpackLine, unpackTeam, worth, sayLine, passerRating } from './ledger.js';
import * as P from './people.js';
import { IDS, WEEKS, standings, records, recordText, gamesIn, winner, loser, findMan, weekName, forecast, otherTeam, odds } from './season.js';

const city = (id) => TEAM[id].city, nick = (id) => TEAM[id].nick;
const NUM = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'], num = (n) => NUM[n] ?? String(n), many = (n, one, more = one + 's') => `${num(n)} ${n === 1 ? one : more}`, cap = (s) => s[0].toUpperCase() + s.slice(1);
const NTH = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth'];
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.round(s) % 60).padStart(2, '0')}`;

/** One line of the scoring summary. */
export function scoreText(x) {
  const last = (m) => m.last, kick = { one: ', kick good', miss: ', kick missed', two: ', two points good', twoFail: ', two points failed' }[x.extra] || '';
  if (x.type === 'FG') return `${last(x.by)}, ${x.yards}-yard field goal`; if (x.type === 'SAFETY') return 'Safety';
  if (x.how === 'pass') return `${last(x.by)}, ${x.yards}-yard pass from ${last(x.from)}${kick}`; if (x.how === 'pick') return `${last(x.by)}, ${Math.max(1, x.yards)}-yard interception return${kick}`; if (x.how === 'fumble') return `${last(x.by)}, fumble return${kick}`;
  return `${last(x.by)}, ${x.yards}-yard run${kick}`;
}
/** Put a story in the paper. forms: ways to say it; they are used in turn. */
function put(L, k, big, o, ...forms) { const n = ((L.turn ||= {})[k] = (L.turn[k] ?? L.seed % 5) + 1), t = forms[n % forms.length]; L.news.push({ w: L.week, y: L.year, k, big: Math.round(big), t: Array.isArray(t) ? t[0] : t, d: (Array.isArray(t) ? t[1] : o.d) || o.d || '', team: o.team, pid: o.pid, g: o.g }); }
/** Only the best of a week is printed, and never more than two of a kind. */
function trim(L, from, keep) { const fresh = L.news.splice(from).sort((a, b) => b.big - a.big), n = {}, teams = {}; const out = fresh.filter((x) => { if (!keep || (n[x.k] || 0) >= 2 || (teams[x.team] || 0) >= 3) return false; n[x.k] = (n[x.k] || 0) + 1; teams[x.team] = (teams[x.team] || 0) + 1; keep--; return true; }); L.news.unshift(...out); if (L.news.length > 60) L.news.length = 60; }

// ---------------------------------------------------------------- before the first week
export function preview(L) {
  const h = L.history[L.history.length - 1], from = L.news.length, first = gamesIn(L, 0).find((g) => g.h === L.user || g.a === L.user), vs = otherTeam(first, L.user);
  if (h) put(L, 'champ', 60, { team: h.champ, d: `${city(h.champ)} beat ${city(h.second)} ${h.score[0]}-${h.score[1]} for the title last season.` }, `${city(h.champ)} opens as the team to beat`, `Everybody is chasing ${city(h.champ)} again`, `The ${nick(h.champ)} start the year with a title to defend`);
  const best = IDS.flatMap((id) => L.teams[id].men.map((m) => ({ m, id }))).sort((a, b) => overall(b.m) - overall(a.m))[0];
  put(L, 'opener', 50, { team: L.user, d: `${TEAM[first.h].stadium}, ${first.temp} degrees expected.` }, `${city(L.user)} starts ${first.h === L.user ? `at home against ${city(vs)}` : `on the road in ${city(vs)}`}`, `${city(vs)} is first on ${city(L.user)}'s schedule`);
  put(L, 'best', 30, { team: best.id, pid: best.m.pid, d: `${P.POS_NAME[best.m.pos]}, ${best.m.age}, rated ${P.ovr(best.m)}.` }, `${best.m.first} ${best.m.last} enters the season as the highest rated man in the league`, `No one is rated above ${city(best.id)}'s ${best.m.last}`);
  const q = L.prospects[0]; put(L, 'class', 25, { pid: q.pid, d: `${P.POS_NAME[q.pos]}, ${q.school}. ${P.scoutNote(q)}` }, `${q.first} ${q.last} is the early favorite to go first in the draft`, `Scouts start the year with ${q.last} of ${q.school} on top of the board`); trim(L, from, 5);
}

// ---------------------------------------------------------------- a week of games
/** How a game got to its score: the largest lead that was lost, when the last change of the lead came. */
function shape(g) { const W = winner(g) === g.h ? 0 : 1; let down = 0, last = null, was = 0; for (const [, q, c, h, a, text] of g.r.sc) { const d = (W ? a - h : h - a); down = Math.max(down, -d); if (d > 0 && was <= 0) last = { q, c, text }; was = d; } return { down, last }; }
export function week(L, w) {
  const from = L.news.length, S = standings(L), seed = Object.fromEntries(S.map((r) => [r.id, r])), stars = [];
  for (const g of gamesIn(L, w)) {
    const [h, a] = g.r.s, W = winner(g), Q = loser(g), hi = Math.max(h, a), lo = Math.min(h, a), sc = `${hi}-${lo}`, mine = g.h === L.user || g.a === L.user ? 9 : 0, f = forecast(L, g), id = L.games.indexOf(g), T = g.r.t.map(unpackTeam);
    if (!W) { put(L, 'tie', 60, { team: g.h, g: id, d: 'Neither side could score again in overtime.' }, `${city(g.a)} and ${city(g.h)} play to a ${sc} tie`, `Nothing between ${city(g.h)} and ${city(g.a)}: ${sc} after overtime`); continue; }
    const s = shape(g), i = W === g.h ? 0 : 1, chance = i ? 1 - f.home : f.home, at = i ? ` in ${city(g.h)}` : '', me = T[i], him = T[1 - i], o = { team: W, g: id };
    const run = `${city(W)} ran for ${me.rushYds} yards and gave up ${him.rushYds}.`, turn = him.ints + him.fumblesLost, turns = `${city(Q)} turned the ball over ${turn === 1 ? 'once' : turn === 2 ? 'twice' : `${num(turn)} times`}.`, yards = `${city(W)} gained ${me.passYds + me.rushYds - me.sackYds} yards, ${city(Q)} ${him.passYds + him.rushYds - him.sackYds}.`, why = turn > 1 && turn > me.ints + me.fumblesLost ? turns : me.rushYds > him.rushYds + 70 ? run : him.sacks >= 4 ? `${city(W)} got to the quarterback ${num(him.sacks)} times.` : yards;
    if (g.r.ot) put(L, 'ot', 52 + mine, { ...o, d: s.last ? `${s.last.text}. ${why}` : why }, `${city(W)} needs overtime to beat ${city(Q)}, ${sc}`, `${sc} in overtime: ${city(W)} gets past ${city(Q)}`, `Extra time goes to ${city(W)}, ${sc} over ${city(Q)}`);
    else if (s.last && s.last.q === 4 && s.last.c < L.minutes * 60 * 0.2) put(L, 'late', 50 + mine, { ...o, d: `${s.last.text}, with ${clock(s.last.c)} left.` }, `${city(W)} takes the lead late and holds it, ${sc}${at}`, `The last lead belongs to ${city(W)}: ${sc} over ${city(Q)}`, `${city(Q)} leads into the final minutes and loses ${sc} to ${city(W)}`);
    else if (s.down >= 10) put(L, 'back', 46 + s.down * 0.5 + mine, { ...o, d: why }, `${city(W)} comes from ${s.down} down to beat ${city(Q)} ${sc}`, `${city(Q)} was up by ${s.down} and lost ${sc}`, `Down ${s.down}, ${city(W)} answers and wins ${sc}${at}`);
    else if (lo === 0) put(L, 'zero', 48 + mine, { ...o, d: `${city(Q)} managed ${him.passYds + him.rushYds - him.sackYds} yards and ${many(him.first, 'first down')}.` }, `${city(W)} shuts out ${city(Q)}, ${sc}`, `${city(Q)} does not score${at ? ' at home' : ''}: ${sc}`);
    else if (chance < 0.33) put(L, 'upset', 44 + (0.4 - chance) * 60 + mine, { ...o, d: why }, `${city(W)} was given one chance in ${Math.round(1 / chance)} and wins ${sc}${at}`, `${city(Q)} was favored by ${Math.max(1, Math.round(Math.abs(f.margin)))} and loses ${sc} to ${city(W)}`, `${city(W)} beats ${city(Q)} ${sc} against the odds`);
    else if (hi - lo >= 21) put(L, 'rout', 34 + (hi - lo) * 0.4 + mine, { ...o, d: why }, `${city(W)} is ${hi - lo} points better than ${city(Q)}`, `${sc}: ${city(W)} is too much for ${city(Q)}`, `${city(Q)} is well beaten, ${sc}, by ${city(W)}`);
    else put(L, 'win', 24 + mine + (seed[W].seed < 3 ? 3 : 0), { ...o, d: why }, `${city(W)} beats ${city(Q)} ${sc}${at}`, `${city(W)} ${sc}, ${recordText(seed[W])} on the season`, `${city(Q)} falls to ${recordText(seed[Q])} with a ${sc} loss to ${city(W)}`);
    for (const [pid, l] of g.r.m) { const x = findMan(L, pid); if (x) stars.push({ ...x, r: unpackLine(l), g: id, won: x.team === W, vs: otherTeam(g, x.team || g.h) }); }
    for (const [pid, what, weeks] of g.hurt || []) { const x = findMan(L, pid); if (!x || !x.team) continue; const first = L.teams[x.team].depth[x.m.pos].indexOf(pid) < P.STARTERS[x.m.pos], v = overall(x.m); if (!first || v < 78 && x.team !== L.user) continue; const next = L.teams[x.team].depth[x.m.pos].map((p) => findMan(L, p)?.m).find((m) => m && !m.out), out = weeks > 11 ? 'for the rest of the season' : weeks === 1 ? 'for a week' : `for ${num(weeks)} weeks`;
      put(L, 'hurt', 18 + (v - 74) * 1.1 + weeks * 1.2 + (x.m.pos === 'QB' ? 22 : 0) + mine, { team: x.team, pid, d: next ? `${next.first} ${next.last} is next at ${P.POS_NAME[x.m.pos].toLowerCase()}.` : '' }, `${city(x.team)} loses ${x.m.last} (${what}) ${out}`, `${city(x.team)}'s ${x.m.last} is out ${out} with a${/^[aeiou]/i.test(what) ? 'n' : ''} ${what} injury`.replace('ribs injury', 'rib injury'), `No ${x.m.last} for ${city(x.team)} ${out}: ${what}`); }
  }
  // the men of the week
  stars.sort((a, b) => worth(b.r) - worth(a.r)); const k = Math.max(0.55, Math.min(1, L.minutes / 12)), seen = new Set();
  for (const x of stars.slice(0, 6)) {
    if (seen.has(x.team)) continue; seen.add(x.team); const { m, r } = x, v = worth(r), full = `${m.first} ${m.last}`, line = cap(sayLine(r)), against = `against ${city(x.vs)}`, o = { team: x.team, pid: m.pid, g: x.g, d: `${line}. ${m.exp === 0 ? `He is a rookie${m.pick ? ` taken with pick ${m.pick.n}` : ''}.` : m.st.g > 1 && w < WEEKS && sayLine(m.st, true).length > 24 ? `Season so far: ${sayLine(m.st, true)}.` : ''}`.trim() }; if (v < 11 * k) continue;
    if ((r.att || 0) > 9) put(L, 'qb', 14 + v, o, `${m.last} throws for ${r.passYds}${r.passTD ? ` and ${r.passTD === 1 ? 'a touchdown' : many(r.passTD, 'touchdown')}` : ''} ${against}`, `${full}: ${r.cmp} of ${r.att}${r.int ? '' : ', nothing intercepted'}`, `A rating of ${passerRating(r).toFixed(1)} for ${city(x.team)}'s ${m.last}`);
    else if ((r.car || 0) > 7) put(L, 'rb', 15 + v, o, `${m.last} runs for ${r.rushYds} ${against}`, `${r.car} carries, ${r.rushYds} yards: ${full} carries ${city(x.team)}`, r.rushTD ? `${full} scores ${r.rushTD === 1 ? 'and gains' : `${num(r.rushTD)} times and gains`} ${r.rushYds}` : `${city(x.team)} hands it to ${m.last} ${r.car} times for ${r.rushYds}`);
    else if ((r.rec || 0) > 2) put(L, 'wr', 15 + v, o, `${m.last} catches ${num(r.rec)} for ${r.recYds} ${against}`, `${city(x.vs)} has no answer for ${full}`.replace('has no answer for', 'gives up') + `: ${r.recYds} yards`, r.recLong > 35 ? `${full} breaks one for ${r.recLong} and finishes with ${r.recYds}` : `${r.rec} catches, ${r.recYds} yards for ${full}`);
    else if (r.sack >= 2) put(L, 'sack', 17 + v, o, `${m.last} gets ${num(r.sack)} sacks ${against}`, `${full} brings down ${city(x.vs)}'s quarterback ${r.sack === 2 ? 'twice' : `${num(r.sack)} times`}`);
    else if (r.pick >= 1) put(L, 'pick', 16 + v, o, r.pick > 1 ? `${m.last} intercepts ${num(r.pick)} passes ${against}` : `${full} takes the ball away ${against}`, `${city(x.team)}'s ${m.last} intercepts ${r.pick === 1 ? 'one' : num(r.pick)} ${against}`);
  }
  // the table
  if (w < WEEKS) for (const r of S) {
    if (r.run >= 3) put(L, 'run', 17 + r.run * 3.5, { team: r.id, d: `${city(r.id)} is ${recordText(r)}, ${r.pf - r.pa >= 0 ? `${r.pf - r.pa} points to the good` : `${r.pa - r.pf} points in the red`}.` }, `${cap(num(r.run))} in a row for ${city(r.id)}`, `${city(r.id)} has not lost in ${num(r.run)} weeks`, `The ${nick(r.id)} make it ${num(r.run)} straight`);
    if (r.run <= -3) put(L, 'skid', 15 - r.run * 3, { team: r.id, d: `${city(r.id)} is ${recordText(r)} and scores ${(r.pf / (r.w + r.l + r.t)).toFixed(1)} points a game.` }, `${city(r.id)} loses for the ${NTH[-r.run] || -r.run + 'th'} week running`, `${cap(num(-r.run))} losses in a row in ${city(r.id)}`);
  }
  if (w >= 3 && w < WEEKS && S[0].id !== L.top) { if (L.top) put(L, 'top', 36, { team: S[0].id, d: `${recordText(S[0])}. ${city(S[1].id)} is next at ${recordText(S[1])}${S[0].why ? `, behind on ${S[0].why}` : ''}.` }, `${city(S[0].id)} moves into first place`, `First place changes hands: ${city(S[0].id)} leads`, `${city(S[0].id)} is top of the league after ${w + 1} weeks`); L.top = S[0].id; }
  if (w >= 8 && w < WEEKS - 1) { // who is through and who is out
    const left = WEEKS - 1 - w, wins = (r) => r.w + r.t / 2, done = (L.done ||= {}); if (done.y !== L.year) L.done = { y: L.year };
    for (const r of S) { if (L.done[r.id]) continue; const others = S.filter((x) => x !== r); if (others.filter((x) => wins(x) + left >= wins(r)).length < 4) { L.done[r.id] = 1; put(L, 'clinch', 48, { team: r.id, d: `${recordText(r)} with ${num(left)} to play.` }, `${city(r.id)} is in the playoffs`, `${city(r.id)} clinches a place in the last four`); } else if (others.filter((x) => wins(x) > wins(r) + left).length >= 4) { L.done[r.id] = 1; put(L, 'outnow', 34, { team: r.id, d: `${recordText(r)}: four teams can no longer be caught.` }, `${city(r.id)} is out of the running`, `No playoffs for ${city(r.id)}`); } }
  }
  trim(L, from, 7);
}
export function bracket(L, S) { const from = L.news.length; put(L, 'bracket', 90, { team: S[0].id, d: `${city(S[3].id)} goes to ${city(S[0].id)}, ${city(S[2].id)} to ${city(S[1].id)}.` }, 'The last four are set', `${city(S[0].id)} is the top seed`); if (S[3].why) put(L, 'tiebreak', 85, { team: S[3].id, d: `Both finished ${recordText(S[3])}. It went to ${S[3].why}.` }, `${city(S[3].id)} gets the last place ahead of ${city(S[4].id)}`); trim(L, from, 3); }

// ---------------------------------------------------------------- the front page of the week
/** Who to watch in a team: whoever has done most so far, before the first week the quarterback. */
export function starOf(L, id) { const t = L.teams[id], fit = t.men.filter((m) => !m.out && 'QB HB WR TE DE DT OLB MLB CB FS SS'.includes(m.pos)), best = [...fit].sort((a, b) => worth(b.st) - worth(a.st))[0]; return best && worth(best.st) > 5 ? best : t.depth.QB.map((pid) => fit.find((m) => m.pid === pid)).find(Boolean) || best; }
/** What a man has done most of, in one breath. */
function best(r) { const y = [[r.passYds || 0, 'yards through the air', r.passTD], [(r.rushYds || 0) * 2, 'yards on the ground', r.rushTD, r.rushYds], [(r.recYds || 0) * 2, 'yards in catches', r.recTD, r.recYds]].sort((a, b) => b[0] - a[0])[0]; return r.sack >= 1 ? many(r.sack, 'sack') : r.pick ? many(r.pick, 'interception') : y[0] > 60 ? `${thousands(y[3] ?? y[0])} ${y[1]}${y[2] ? ` and ${many(y[2], 'touchdown')}` : ''}` : r.tkl > 3 ? many(r.tkl, 'tackle') : ''; }
/** What the next game is about, for him: { head, line }. Everything in it is in the books. */
export function ahead(L, g) {
  const own = L.user, vs = otherTeam(g, own), home = g.h === own, R = Object.fromEntries(standings(L).map((r) => [r.id, r])), a = R[own], b = R[vs], c = city(vs), left = WEEKS - g.w, star = starOf(L, vs), did = best(star.st), last = L.games.filter((x) => x.r && x.w < g.w && (x.h === own && x.a === vs || x.a === own && x.h === vs)).pop();
  const i = last ? (last.h === own ? 0 : 1) : 0, was = last && `${Math.max(...last.r.s)}-${Math.min(...last.r.s)}`, lost = last && last.r.s[i] < last.r.s[1 - i], O = left > 0 && left < 6 ? odds(L)[own].in : 1, line = did ? `Watch number ${star.num}, ${star.last}: ${did} so far.` : `Watch number ${star.num}, ${star.last}. ${P.scoutNote(star).split('.')[0]}.`;
  const head = g.w > WEEKS ? 'One game for all of it' : g.w === WEEKS ? 'Win, and you play for the cup' : !g.w ? (home ? `It starts at home, against ${c}` : `It starts on the road, in ${c}`)
    : O < 0.6 && O > 0.02 && a.seed > 3 ? (left === 1 ? 'Win, or the season is over' : ['You cannot afford to lose this one', `${c} stands in your way`, `${cap(num(left))} to play, and every one counts`][g.w % 3]) : a.seed < 3 && b.seed < 3 && g.w > 2 ? 'First place is on the table' : lost ? `They beat you ${was}. Now again` : a.run >= 3 ? `${cap(num(a.run))} in a row. ${c} is next` : b.run >= 3 ? `Nobody has beaten ${c} in ${num(b.run)} weeks`
    : last ? `${c} has not forgotten the ${was}` : a.run <= -3 ? `${cap(num(-a.run))} losses in a row. Turn it around` : b.run <= -3 ? `${c} has lost ${num(-b.run)} in a row` : g.weather === 'snow' ? `Snow in ${city(g.h)}` : g.weather === 'rain' && !home ? `A wet ${g.time === 'night' ? 'night' : 'day'} in ${c}` : home ? [`${c} comes to town`, `The ${nick(vs)} are in your house`, `Hold your field against ${c}`][g.w % 3] : [`On the road in ${c}`, `Into the noise of ${c}`, `Take one from ${c}`][g.w % 3];
  return { head, line };
}
/** A game of his in a few words, said to him: what kind of game it was, never the score (that stands beside it). */
function toHim(L, g, won) {
  const vs = city(otherTeam(g, L.user)), of = (...a) => a[(g.w + L.year + (g.h === L.user ? 1 : 0)) % a.length]; if (won === null) return of('Nobody wins this one', 'All that, and nobody wins'); if (g.w > WEEKS) return won ? 'The cup is yours' : 'One game short of it all'; if (g.w === WEEKS) return won ? 'You play for the cup' : 'The season ends here';
  const by = Math.abs(g.r.s[0] - g.r.s[1]), none = !Math.min(...g.r.s), { down, last } = shape(g), late = last?.q === 4 && last.c < L.minutes * 15;
  if (g.r.ot) return won ? of('You win it in overtime', 'Overtime, and yours is the last word') : of('Lost in overtime', 'They have the last word in overtime');
  if (won) return down >= 10 ? `Down ${down}, and you still win` : late ? of('You take it at the very end', 'The last lead is yours') : none ? of(`${vs} never scores`, 'Not one point for them') : by >= 21 ? of('No contest', `Far too much for ${vs}`) : by < 4 ? `You hold on by ${num(by)}` : down ? of(`You turn it round against ${vs}`, 'Behind first, ahead last') : of(`You beat ${vs}`, 'In front from start to finish', `${vs} never gets ahead of you`);
  return down >= 10 ? `You were up by ${down}` : late ? of('They take it at the very end', 'Beaten in the last minutes') : none ? of('Not one point', 'A day without a point') : by >= 21 ? of(`${vs} is far too much`, 'A long way home') : by < 4 ? `${cap(num(by))} ${by === 1 ? 'point' : 'points'} short` : down ? of(`${vs} comes back and wins`, 'You had the lead') : of(`${vs} wins it`, `Beaten by ${vs}`, 'Behind from start to finish');
}
/** How his game of that week went: { g, head, line, won: true | false | null, star: the best man of whoever won }. */
export function after(L, w) {
  const g = gamesIn(L, w).find((x) => x.h === L.user || x.a === L.user); if (!g?.r) return null; const W = winner(g), won = W ? W === L.user : null;
  const best = g.r.m.map(([pid, l]) => ({ m: findMan(L, pid), r: unpackLine(l) })).filter((x) => x.m?.team === (W || L.user)).sort((a, b) => worth(b.r) - worth(a.r))[0];
  return { g, won, head: toHim(L, g, won), line: best ? `${best.m.m.first} ${best.m.m.last}: ${sayLine(best.r).split(';')[0]}.` : '', star: best ? { ...best.m.m, team: best.m.team } : null };
}

// ---------------------------------------------------------------- the end of a year
export function season(L, h) {
  const from = L.news.length, o = (x) => ({ team: x.team, pid: x.pid, d: `${cap(sayLine(unpackLine(x.line)))}.` }), A = h.awards, before = L.history.slice(0, -1).filter((x) => x.champ === h.champ).length;
  put(L, 'title', 100, { team: h.champ, d: before ? `It is title number ${num(before + 1)} for the ${nick(h.champ)}.` : `The first title for the ${nick(h.champ)}.` }, `${city(h.champ)} wins the championship, ${h.score[0]}-${h.score[1]} over ${city(h.second)}`);
  if (A.mvp) put(L, 'mvp', 80, o(A.mvp), `${A.mvp.name} is the most valuable player`); if (A.def) put(L, 'dpoy', 60, o(A.def), `${A.def.name} is the best defender of the year`); if (A.rookie) put(L, 'roy', 50, o(A.rookie), `${A.rookie.name} is the rookie of the year`); trim(L, from, 5);
}
export function goodbyes(L) { const from = L.news.length; for (const x of [...L.gone].sort((a, b) => b.honors * 9 + worth(unpackLine(b.line)) / 20 - a.honors * 9 - worth(unpackLine(a.line)) / 20).slice(0, 4)) { const l = sayLine(unpackLine(x.line), true); put(L, 'retire', 20 + x.honors * 8, { team: x.team, d: l ? `Career: ${l}.` : '' }, `${x.name} retires at ${x.age}`, `${city(x.team)}'s ${x.name} stops playing at ${x.age}`, `${x.name}, ${x.age}, will not be back`); } trim(L, from, 3); }
export function market(L) { const from = L.news.length; for (const x of L.moves.filter((m) => m.day === L.day).sort((a, b) => b.pay - a.pay).slice(0, 3)) put(L, 'sign', 20 + x.pay, { team: x.team, pid: x.pid, d: `${P.POS_NAME[x.pos]}, ${P.money(x.pay)} a year for ${many(x.years, 'year')}${x.from ? `. He played for ${city(x.from)}` : ''}.` }, `${city(x.team)} signs ${x.name}`, `${x.name} goes to ${city(x.team)}`, `${city(x.team)} pays for ${x.name}`); trim(L, from, 3); }
export function drafted(L) { const from = L.news.length; for (const x of L.picks.slice(0, 3)) put(L, 'draft', 40 - x.n, { team: x.team, pid: x.pid, d: `${P.POS_NAME[x.pos]}.` }, `${city(x.team)} takes ${x.name} with the ${NTH[x.n]} pick`, `${x.name} goes ${NTH[x.n]} to ${city(x.team)}`); trim(L, from, 3); }
export function camp(L) { const from = L.news.length; for (const [pid, d, id] of [...L.grown].sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 8)) { const m = findMan(L, pid)?.m; if (!m || overall(m) < 72) continue; put(L, d > 0 ? 'up' : 'down', 10 + Math.abs(d) * 2, { team: id, pid, d: `${P.POS_NAME[m.pos]}, ${m.age}, now rated ${P.ovr(m)}.` }, d > 0 ? `${m.first} ${m.last} is ${num(d)} points better than last year` : `${m.first} ${m.last} has lost ${num(-d)} points over the summer`, d > 0 ? `${city(id)} sees a new ${m.last} in camp, up ${num(d)}` : `${m.last} comes back slower, down ${num(-d)}`); } trim(L, from, 4); }
export { weekName, records };
