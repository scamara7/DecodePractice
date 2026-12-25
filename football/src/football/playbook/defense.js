// Defense: fronts, coverage calls and how each lines up against what the offense shows.
// Zones are landmarks in yards; the brains decide how far to leave them.

/** Zone landmarks: u is written for the offense's right half; 'side' -1 mirrors. w = how wide he patrols. */
export const ZONES = {
  deepMid:   { u: 0, d: 20, w: 9, deep: true },
  deepThird: { u: 17, d: 19, w: 8, deep: true },
  deepHalf:  { u: 13, d: 18, w: 13, deep: true },
  quarterIn: { u: 7, d: 15, w: 7, deep: true, match: true },
  quarterOut:{ u: 18, d: 14, w: 7, deep: true, match: true },
  curlFlat:  { u: 13, d: 8, w: 7 },
  hook:      { u: 4.5, d: 8, w: 5 },
  flat:      { u: 18, d: 5, w: 7 },
  middle:    { u: 0, d: 10, w: 6 },
  robber:    { u: 1, d: 11, w: 7 },
};

const z = (zone, side = 1) => ({ do: 'zone', zone, side });
const m = (on) => ({ do: 'man', on });          // on: index counted from the outside, '1L' = widest to the offense's left
const rush = (gap) => ({ do: 'rush', gap });

const FOUR = { DE1: rush(-4.6), DT1: rush(-1.0), DT2: rush(1.0), DE2: rush(4.6) };
const C = (id, name, group, shell, assign, extra) => ({ id, name, group, personnel: 'nickel', shell, assign: { ...FOUR, ...assign }, ...extra });

// Nickel 4-2-5 people: DE1 DT1 DT2 DE2 WLB MLB NB CB1 CB2 FS SS. 1 = offense's left, 2 = right.
export const DEFENSE = [
  C('c1', 'Cover 1 Robber', 'Man', 1, { CB1: m('1L'), CB2: m('1R'), NB: m('slot'), SS: m('te'), MLB: m('back'), WLB: z('robber'), FS: z('deepMid') },
    { cushion: 5, tip: 'Everyone has a man, one robber in the hole, one safety in the post.' }),
  C('c3sky', 'Cover 3 Sky', 'Zone', 1, { CB1: z('deepThird', -1), CB2: z('deepThird', 1), FS: z('deepMid'), SS: z('curlFlat', 1), NB: z('curlFlat', -1), WLB: z('hook', -1), MLB: z('hook', 1) },
    { tip: 'Three deep, four under. Weak at the seams and in the flats.' }),
  C('c3buzz', 'Cover 3 Buzz', 'Zone', 2, { CB1: z('deepThird', -1), CB2: z('deepThird', 1), FS: z('deepMid'), SS: z('hook', 1), NB: z('curlFlat', -1), WLB: z('hook', -1), MLB: z('curlFlat', 1) },
    { tip: 'Shows two high, then the strong safety drops into the hook.' }),
  C('c2', 'Cover 2', 'Zone', 2, { CB1: z('flat', -1), CB2: z('flat', 1), FS: z('deepHalf', -1), SS: z('deepHalf', 1), NB: z('hook', -1), WLB: z('middle'), MLB: z('hook', 1) },
    { cushion: 5, tip: 'Corners squat in the flats. The holes are the deep middle and behind the corners.' }),
  C('c4', 'Quarters', 'Match', 2, { CB1: z('quarterOut', -1), CB2: z('quarterOut', 1), FS: z('quarterIn', -1), SS: z('quarterIn', 1), NB: z('curlFlat', -1), WLB: z('middle'), MLB: z('curlFlat', 1) },
    { tip: 'Safeties read number two. If he goes vertical they carry him, if not they help on number one.' }),
  C('c2man', 'Two Man', 'Man', 2, { CB1: m('1L'), CB2: m('1R'), NB: m('slot'), MLB: m('te'), WLB: m('back'), FS: z('deepHalf', -1), SS: z('deepHalf', 1) },
    { tip: 'Trail everyone underneath with two safeties on top. The quarterback can run.' }),
  C('blitz1', 'Nickel Fire', 'Pressure', 1, { CB1: m('1L'), CB2: m('1R'), NB: rush(-7), SS: m('slot'), MLB: m('te'), WLB: m('back'), FS: z('deepMid') },
    { cushion: 6, tip: 'The slot corner comes. Man behind it: get the ball out to the receiver he left.' }),
];
export const DEF = Object.fromEntries(DEFENSE.map((c) => [c.id, c]));

const POS = { DE1: 'DE', DE2: 'DE', DT1: 'DT', DT2: 'DT', WLB: 'OLB', MLB: 'MLB', NB: 'CB', CB1: 'CB', CB2: 'CB', FS: 'FS', SS: 'SS' };

/**
 * Receivers counted the way defenses count them: from each sideline toward the ball.
 * Returns { L: [slots outside in], R: [...], back }.
 */
export function countReceivers(off) {
  const L = [], R = [];
  for (const s of ['X', 'Z', 'H', 'Y', 'TE2', 'FB', 'RB']) {
    const a = off[s]; if (!a) continue;
    if (a.d < -3) continue;             // in the backfield
    (a.u < 0 ? L : R).push(s);
  }
  L.sort((p, q) => off[p].u - off[q].u); R.sort((p, q) => off[q].u - off[p].u);
  return { L, R };
}

/** Eleven defenders with spot, stance and a resolved assignment. */
export function alignDefense(call, off, { roomL = 26, roomR = 26 } = {}) {
  const cnt = countReceivers(off), out = {}, taken = new Set();
  const strong = cnt.R.length >= cnt.L.length ? 1 : -1;
  const te = off.Y && Math.abs(off.Y.u) < 6 ? Math.sign(off.Y.u) : 0;
  const put = (slot, u, d, stance) => { out[slot] = { u: Math.max(-roomL + 2, Math.min(roomR - 2, u)), d, pos: POS[slot], stance }; };

  put('DE1', te < 0 ? -5.6 : -4.4, 0.9, 'three'); put('DT1', strong > 0 ? -1.0 : -2.5, 0.9, 'three');
  put('DT2', strong > 0 ? 2.5 : 1.0, 0.9, 'three'); put('DE2', te > 0 ? 5.6 : 4.4, 0.9, 'three');

  // who man defenders have
  const wide = [...cnt.L.map((s) => [s, off[s]]), ...cnt.R.map((s) => [s, off[s]])];
  const pick = (key) => {
    let s = null;
    if (key === '1L') s = cnt.L[0] || cnt.R[cnt.R.length - 1];
    else if (key === '1R') s = cnt.R[0] || cnt.L[cnt.L.length - 1];
    else if (key === 'slot') s = [...cnt.L.slice(1), ...cnt.R.slice(1)].filter((q) => q !== 'Y' && !taken.has(q)).sort((a, b) => Math.abs(off[b].u) - Math.abs(off[a].u))[0];
    else if (key === 'te') s = taken.has('Y') ? null : 'Y';
    else if (key === 'back') s = 'RB';
    if (!s || taken.has(s)) s = [...wide.map((w) => w[0]), 'RB', 'H'].find((q) => off[q] && !taken.has(q)) || null;
    if (s) taken.add(s);
    return s;
  };
  const man = {};
  for (const slot of ['CB1', 'CB2', 'NB', 'SS', 'MLB', 'WLB', 'FS']) if (call.assign[slot]?.do === 'man') man[slot] = pick(call.assign[slot].on);

  const x = cnt.L[0] ? off[cnt.L[0]].u : -14, r = cnt.R[0] ? off[cnt.R[0]].u : 14;
  const two = call.shell === 2, off7 = call.group === 'Zone' || call.group === 'Match';
  const cd = call.cushion ?? (off7 ? 7 : 2.2); put('CB1', x + 0.6, cd, 'db'); put('CB2', r - 0.6, cd, 'db');
  // the nickel plays over the widest slot
  const slots = [...cnt.L.slice(1), ...cnt.R.slice(1)].filter((s) => s !== 'Y');
  const nb = slots.length ? off[slots[0]] : null;
  put('NB', nb ? nb.u - Math.sign(nb.u) * 0.8 : -strong * 6, nb ? 4.5 : 5, 'db');
  put('MLB', 1.6 * strong, 4.8, 'lb'); put('WLB', -2.4 * strong, 4.8, 'lb');
  if (two) { put('FS', -8, 12.5, 'safety'); put('SS', 8, 12.5, 'safety'); }
  else { put('FS', 0, 13.5, 'safety'); put('SS', strong * 7.5, 7.5, 'safety'); }
  for (const slot in man) if (man[slot]) {
    const a = off[man[slot]];
    if (slot === 'SS' && call.shell !== 2) put(slot, a.u + Math.sign(a.u || 1) * -0.5, 6, 'safety');
    if (slot === 'MLB' && man[slot] !== 'RB') put(slot, a.u - Math.sign(a.u || 1) * 1.2, 4.6, 'lb');
  }
  // the safety who comes down rolls away from the nickel, so that both sides have a curl and flat defender
  const nbSide = Math.sign(out.NB.u) || 1;
  if (!two && call.assign.SS && call.assign.SS.do === 'zone' && !call.assign.SS.zone.startsWith('deep')) put('SS', -nbSide * 6.8, 8.5, 'safety');
  for (const slot in out) {
    const a = call.assign[slot] || rush(0);
    out[slot].assign = a.do === 'man' ? { do: 'man', on: man[slot] } : { ...a };
  }
  // underneath zones belong to whoever stands on that side; nobody crosses the field to find his
  const held = new Set();
  for (const slot of ['NB', 'SS', 'WLB', 'MLB', 'CB1', 'CB2']) {
    const as = out[slot].assign; if (as.do !== 'zone' || ZONES[as.zone].deep || ZONES[as.zone].u < 2) continue;
    let s = Math.abs(out[slot].u) > 0.4 ? Math.sign(out[slot].u) : as.side || 1; if (held.has(as.zone + s)) s = -s; held.add(as.zone + s); as.side = s;
  }
  return out;
}
