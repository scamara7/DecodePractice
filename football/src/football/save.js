// The league as a short string and back again. Players are most of it, so they are written as tight rows: about 110
// characters a man. Everything that can be worked out again (bodies, line-ups, the table) is left out.
import { physicalFor } from './ratings.js';
import { packLine, unpackLine } from './ledger.js';
import { VERSION } from './season.js';

const RT = ['speed', 'accel', 'agility', 'strength', 'awareness', 'stamina', 'throwPower', 'accShort', 'accMid', 'accDeep', 'hands', 'routeRun', 'release', 'contested', 'carrying', 'trucking', 'elusive', 'stiffArm', 'passBlock', 'runBlock', 'passRushPower', 'passRushFinesse', 'blockShed', 'tackle', 'hitPower', 'manCover', 'zoneCover', 'press', 'pursuit', 'playRec', 'kickPower', 'kickAcc'];
// 0..99 as one printable character each, without the quote and the backslash
const CH = Array.from({ length: 160 }, (_, i) => String.fromCharCode(35 + i)).filter((c) => c !== '\\' && c.charCodeAt(0) < 127).join('') + 'àáâãäåæçèéêëìíîï', AT = new Map([...CH].map((c, i) => [c, i]));
const extra = ['hurt', 'pick', 'honors', 'won', 'want', 'from', 'grew', 'school', 'sure', 'guess', 'speed40'];

function man(m) {
  const L = m.look, x = {}; for (const k of extra) if (m[k] !== undefined && m[k] !== null && m[k] !== 0) x[k] = m[k];
  return [m.pid, m.pos, m.kind, m.num, m.first, m.last, +m.height.toFixed(3), +m.mass.toFixed(1), RT.map((k) => CH[m.rt[k]]).join(''), [Math.round(L.skin * 100), L.gloves ? 1 : 0, L.visor ? 1 : 0, L.towel ? 1 : 0, L.sleeves || 0], m.age, m.exp, m.pot, m.years, m.pay, Math.round(m.legs * 100), packLine(m.st), m.past.map((p) => [p[0], p[1], p[2]]), x];
}
function unman(a) {
  const [pid, pos, kind, num, first, last, height, mass, r, l, age, exp, pot, years, pay, legs, st, past, x] = a, rt = Object.fromEntries(RT.map((k, i) => [k, AT.get(r[i])]));
  return { pid, pos, kind, num, first, last, height, mass, rt, look: { skin: l[0] / 100, gloves: !!l[1], visor: !!l[2], towel: !!l[3], sleeves: l[4] || false }, ph: physicalFor(rt, height, mass), age, exp, pot, years, pay, legs: legs / 100, stamina: 1, st: unpackLine(st), past, hurt: null, ...x, out: !!x.hurt };
}
export function pack(L) {
  const { teams, free, prospects, ...rest } = L;
  return JSON.stringify({ ...rest, v: VERSION, T: Object.values(teams).map((t) => ({ ...t, men: t.men.map(man) })), F: free.map(man), D: prospects.map(man) });
}
/** Older formats are brought up to date here; one this version cannot read gives null. */
export function unpack(text) {
  try { const o = JSON.parse(text); if (!o || o.v > VERSION) return null; const { T, F, D, ...rest } = o; return { ...rest, teams: Object.fromEntries(T.map((t) => [t.id, { ...t, men: t.men.map(unman) }])), free: F.map(unman), prospects: D.map(unman) }; } catch { return null; }
}
/** What the list of saves shows without opening one. */
export const summary = (L, line) => ({ user: L.user, year: L.year, week: L.week, phase: L.phase, line });
