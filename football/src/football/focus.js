// One thing a week that he decides himself, and that he feels on Sunday. Three lie on the table: they come from how his men are, from what the next
// opponent does badly, and from the calendar. What it brings is in the ratings of single men for this one game (the drives that are only told feel
// it too), in what the eleven do on certain downs (`focus` in gameplan.js), or in what he hears before the snap (src/app/career.js).
import { OFF } from './playbook/index.js';
import { report } from './scout.js';
import { physicalFor } from './ratings.js';
import { unpackLine, unpackTeam } from './ledger.js';
import { WEEKS, teamOf, depthOf, gameOf, otherTeam, powerTable, playing } from './season.js';

const NTH = ['', 'best', 'second best', 'third best', 'fourth', 'fifth', 'sixth', 'seventh', 'worst'], FRONT = ['T', 'G', 'C', 'TE', 'FB'], CATCH = ['WR', 'TE', 'HB'];
const FAKES = ['pacross', 'papost', 'paboot'], HEAVY = 0.91; // (legs, 1 = fresh; a back who carries the team is there after three weeks)
const key = (L) => `${L.year}.${L.week}`;

/** The three of this week: { id, name, gain, art: { shirt | play | big | icon }, pid?, play? }. Nothing when he has no game. */
export function offers(L) {
  const g = playing(L) ? gameOf(L, L.user) : null; if (!g || g.r) return []; const t = teamOf(L, L.user), them = otherTeam(g, L.user), n = L.week + L.year - 1, out = [];
  const rank = (what) => report(powerTable(L).S)[them].find((r) => r.label === what).rank, front = rank('Run defense'), back = rank('Coverage'), line = rank('Pass protection'), first = (pos) => depthOf(t, pos).find((m) => !m.out);
  const worn = L.week >= WEEKS || L.week % 3 !== 2 ? null : ['HB', 'WR', 'TE', 'DE', 'MLB', 'CB'].map(first).filter((m) => m && m.legs < HEAVY).sort((a, b) => a.legs - b.legs)[0], second = worn && depthOf(t, worn.pos).filter((m) => !m.out)[1];
  if (worn && second) out.push({ id: 'rest', pid: worn.pid, name: `Rest ${worn.last}`, gain: `His legs are heavy. ${second.last} plays today, and next week ${worn.last} is at his very best.`, art: { shirt: worn.num } });
  else out.push(front >= back ? { id: 'run', name: 'Run right at them', gain: front > 3 ? `Their front is ${place(front)}. Your line opens bigger holes.` : 'Nobody expects it against this front. Your line opens bigger holes.', art: { icon: 'up' } } : { id: 'shot', name: 'Throw it deep', gain: back > 3 ? `Their coverage is ${place(back)}. Long balls land where they should.` : 'Their coverage is good. This week your long balls are better.', art: { icon: 'ball' } });
  const fake = OFF[FAKES[Math.floor(n / 3) % FAKES.length]];
  out.push([{ id: 'trick', play: fake.id, name: 'A new trick play', gain: `Nobody has seen ${fake.name} yet. Call it once, and they all fall for the fake.`, art: { play: fake.id } },
    { id: 'third', name: 'Third downs', gain: 'On third and fourth down your line holds longer and your men get open.', art: { big: '3rd' } },
    { id: 'signals', name: 'Steal their signals', gain: 'Before the snap you hear when a blitz is coming.', art: { icon: 'eye' } }][n % 3]);
  const qb = depthOf(teamOf(L, them), 'QB').find((m) => !m.out); out.push(line >= 5 || n % 2 ? { id: 'rush', name: `Get to ${qb.last}`, gain: line > 3 ? `Their line is ${place(line)}. He will have no time to throw.` : 'His line is good. This week yours is faster off the ball.', art: { shirt: qb.num, theirs: true } } : { id: 'ball', name: 'Punch at the ball', gain: 'Every man of yours goes for the ball. They lose it twice as often.', art: { icon: 'shield' } });
  return out;
}
const place = (n) => (n > 3 && n < 8 ? `${NTH[n]} of eight` : `the ${NTH[n]} in the league`);
/** The one that counts this week: what he has picked, and until then what the coach would do, the one in the middle. */
export const focusOf = (L) => { const all = offers(L); return all.find((x) => L.focus?.at === key(L) && x.id === L.focus.id) || all[1] || null; };
export function choose(L, id) { if (offers(L).some((x) => x.id === id)) L.focus = { at: key(L), id }; }

const RUSH = { passRushPower: 10, passRushFinesse: 10 }, MORE = {
  run: [[FRONT, { runBlock: 12, strength: 5 }], [['HB'], { trucking: 8, stiffArm: 8, elusive: 6 }]], shot: [[['QB'], { accDeep: 14, accMid: 5, throwPower: 5 }], [['WR', 'TE'], { contested: 9, routeRun: 5, hands: 4 }]], rush: [[['DE', 'DT'], RUSH], [['OLB', 'MLB'], RUSH]],
  // nobody plays the game: these are felt in a play or on a down, so the paper gets them as a little of everything
  third: [[['T', 'G', 'C'], { passBlock: 5 }], [CATCH, { routeRun: 5, hands: 3 }]], trick: [[['QB'], { accDeep: 7, accMid: 4 }], [['WR'], { routeRun: 3 }]], signals: [[['QB'], { awareness: 9 }], [['T', 'G', 'C'], { passBlock: 4 }]],
}, PAPER = new Set(['third', 'trick', 'signals']), SPRING = [[['HB', 'WR', 'TE', 'DE', 'MLB', 'CB'], { speed: 3, accel: 4, agility: 5, elusive: 9, trucking: 7, routeRun: 5, blockShed: 7, passRushPower: 8, manCover: 6, zoneCover: 6, tackle: 5 }]];
const lift = (men, list) => { for (const m of men) for (const [pos, more] of list) if (pos.includes(m.pos)) { const rt = { ...m.rt }; for (const k in more) if (rt[k] !== undefined) rt[k] = Math.max(20, Math.min(99, rt[k] + more[k])); m.rt = rt; m.ph = physicalFor(rt, m.height, m.mass); } };
/** Into the two teams of his game, as gameRoster() has made them: rosters [home, away], me: which of them is his. paper: nobody plays it. */
export function prepare(L, rosters, me, paper) {
  const F = focusOf(L); if (!F) return null; const own = rosters[me].men, them = rosters[1 - me].men; if (L.spring?.w === L.week) lift(own.filter((m) => m.pid === L.spring.pid), SPRING);
  if (F.id === 'rest') { const m = own.find((x) => x.pid === F.pid); if (m) m.out = true; } else if (F.id === 'ball') lift(them, [[['QB', 'HB', 'WR', 'TE', 'FB'], { carrying: -40 }]]); else if (MORE[F.id] && (paper || !PAPER.has(F.id))) lift(own, MORE[F.id]);
  return F;
}
const times = (n) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);
/** What it brought, in the numbers of the finished game: F as prepare() has returned it, i: which side is his. Empty when there is nothing to say. */
export function brought(L, F, g, i) {
  if (!F || !g?.r) return ''; const own = unpackTeam(g.r.t[i]), them = unpackTeam(g.r.t[1 - i]), t = teamOf(L, i ? g.a : g.h);
  if (F.id === 'run') return `Your line at work: ${own.rushYds} yards on the ground.`; if (F.id === 'rush') { const who = F.name.slice(7); return them.sacks ? `${who} went down ${times(them.sacks)}.` : `Nobody got to ${who} this time.`; }
  if (F.id === 'shot') { const best = g.r.m.map(([pid, l]) => [t.men.find((m) => m.pid === pid), unpackLine(l).recLong || 0]).filter((x) => x[0]).sort((a, b) => b[1] - a[1])[0]; return best?.[1] ? `The longest one: ${best[1]} yards to ${best[0].last}.` : ''; }
  if (F.id === 'ball') return them.fumblesLost ? `They lost the ball ${times(them.fumblesLost)}.` : 'They held on to the ball this time.'; if (F.id === 'third') return own.third ? `Third downs: ${own.thirdConv} of ${own.third}.` : '';
  if (F.id === 'signals') return own.sacks ? `They got to your quarterback ${times(own.sacks)}.` : 'Nobody touched your quarterback.'; if (F.id === 'rest') return `${F.name.slice(5)} is fresh again. Next week he is at his very best.`;
  return F.yards !== undefined ? `Your new trick play: ${F.yards > 0 ? `${F.yards} yards` : 'they smelled it'}.` : F.used === undefined ? '' : 'You never showed them the new trick play.';
}
/** Whoever rested has not played (season.js, record) and is fresh again. */
export const rested = (L) => (L.focus?.id === 'rest' ? focusOf(L)?.pid ?? 0 : 0);
