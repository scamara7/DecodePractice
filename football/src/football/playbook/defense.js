// The defense's playbook: fronts, coverage calls and how each lines up against what the offense shows.
// Zones are landmarks in yards; the brains decide how far to leave them.

/** Zone landmarks: u is written for the offense's right half; 'side' -1 mirrors. w = how wide he patrols. */
export const ZONES = {
  deepMid:   { u: 0, d: 20, w: 9, deep: true },
  deepThird: { u: 17, d: 19, w: 8, deep: true },
  deepHalf:  { u: 13, d: 18, w: 13, deep: true },
  pole:      { u: 0, d: 15, w: 5, deep: true },                 // Tampa 2: the linebacker who runs down the middle
  quarterIn: { u: 7, d: 15, w: 7, deep: true, match: true },
  quarterOut:{ u: 18, d: 14, w: 7, deep: true, match: true },
  trap:      { u: 17, d: 9, w: 7, deep: true, match: true },    // the corner in Palms: reads the slot, not his own man
  lastIn:    { u: 7, d: 24, w: 8, deep: true },                 // Prevent
  lastOut:   { u: 18, d: 22, w: 8, deep: true },
  curlFlat:  { u: 13, d: 8, w: 7 },
  hook:      { u: 4.5, d: 8, w: 5 },
  flat:      { u: 18, d: 5, w: 7 },
  middle:    { u: 0, d: 10, w: 6 },
  robber:    { u: 1, d: 11, w: 7 },
};

const z = (zone, side = 1) => ({ do: 'zone', zone, side });
const m = (on) => ({ do: 'man', on });          // on: '1L' = widest to the offense's left, 'slot', 'te', 'back'
const rush = (gap) => ({ do: 'rush', gap });

const FOUR = { DE1: rush(-4.6), DT1: rush(-1.0), DT2: rush(1.0), DE2: rush(4.6) };
const THIRDS = { CB1: z('deepThird', -1), CB2: z('deepThird', 1), FS: z('deepMid') };
const C = (id, name, group, shell, assign, extra) => ({ id, name, group, shell, assign: { ...FOUR, ...assign }, w: 1, ...extra });

// Eleven slots: DE1 DT1 DT2 DE2 WLB MLB NB CB1 CB2 FS SS. 1 = offense's left, 2 = right. Who stands in a slot depends on
// the people the offense sends out (personnelOf). Underneath zones are handed out from left to right by where men stand.
//   mirror  'strong': written with three receivers on the right, 'nickel': written with the slot corner on the left
export const DEFENSE = [
  C('c1', 'Cover 1 Robber', 'Man', 1, { CB1: m('1L'), CB2: m('1R'), NB: m('slot'), SS: m('te'), MLB: m('back'), WLB: z('robber'), FS: z('deepMid') },
    { cushion: 5, w: 1.6, tip: 'Everyone has a man, one robber in the hole, one safety in the post.' }),
  C('c2man', 'Two Man', 'Man', 2, { CB1: m('1L'), CB2: m('1R'), NB: m('slot'), MLB: m('te'), WLB: m('back'), FS: z('deepHalf', -1), SS: z('deepHalf', 1) },
    { w: 0.35, tip: 'Trail everyone underneath with two safeties on top. The quarterback can run.' }),
  C('c3sky', 'Cover 3 Sky', 'Zone', 1, { ...THIRDS, SS: z('curlFlat', 1), NB: z('curlFlat', -1), WLB: z('hook', -1), MLB: z('hook', 1) },
    { w: 2, tip: 'Three deep, four under. Weak at the seams and in the flats.' }),
  C('c3buzz', 'Cover 3 Buzz', 'Zone', 2, { ...THIRDS, SS: z('hook', 1), NB: z('curlFlat', -1), WLB: z('hook', -1), MLB: z('curlFlat', 1) },
    { w: 1.1, tip: 'Shows two high, then the strong safety drops into the hook.' }),
  C('c2', 'Cover 2', 'Zone', 2, { CB1: z('flat', -1), CB2: z('flat', 1), FS: z('deepHalf', -1), SS: z('deepHalf', 1), NB: z('hook', -1), WLB: z('middle'), MLB: z('hook', 1) },
    { cushion: 5, w: 0.9, tip: 'Corners squat in the flats. The holes are the deep middle and behind the corners.' }),
  C('tampa2', 'Tampa 2', 'Zone', 2, { CB1: z('flat', -1), CB2: z('flat', 1), FS: z('deepHalf', -1), SS: z('deepHalf', 1), NB: z('hook', -1), WLB: z('hook', 1), MLB: z('pole') },
    { cushion: 5, w: 0.5, tip: 'Cover 2, and the middle linebacker runs down the middle. The hole is now right in front of him.' }),
  C('c4', 'Quarters', 'Match', 2, { CB1: z('quarterOut', -1), CB2: z('quarterOut', 1), FS: z('quarterIn', -1), SS: z('quarterIn', 1), NB: z('curlFlat', -1), WLB: z('middle'), MLB: z('curlFlat', 1) },
    { w: 1.4, tip: 'Safeties read number two. If he goes vertical they carry him, if not they help on number one.' }),
  C('c6', 'Cover 6', 'Match', 2, { CB1: z('flat', -1), CB2: z('quarterOut', 1), FS: z('deepHalf', -1), SS: z('quarterIn', 1), NB: z('hook', -1), WLB: z('middle'), MLB: z('curlFlat', 1) },
    { mirror: 'strong', w: 0.9, tip: 'Quarters on the strong side, Cover 2 on the other. He has to find out which half is which.' }),
  C('palms', 'Palms', 'Match', 2, { CB1: z('trap', -1), CB2: z('trap', 1), FS: z('quarterIn', -1), SS: z('quarterIn', 1), NB: z('curlFlat', -1), WLB: z('middle'), MLB: z('curlFlat', 1) },
    { w: 0.5, tip: 'It looks like Quarters. If the slot runs to the flat, the corner leaves his man and jumps the throw.' }),
  C('blitz1', 'Nickel Fire', 'Pressure', 1, { CB1: m('1L'), CB2: m('1R'), NB: rush(7), SS: m('slot'), MLB: m('te'), WLB: m('back'), FS: z('deepMid') },
    { cushion: 6, tip: 'The slot corner comes. Man behind it: get the ball out to the receiver he left.' }),
  C('mike', 'Mike Blitz', 'Pressure', 1, { CB1: m('1L'), CB2: m('1R'), NB: m('slot'), SS: m('te'), MLB: rush(0.9), WLB: m('back'), FS: z('deepMid') },
    { cushion: 5, w: 0.8, tip: 'The middle linebacker shoots the A gap. The shortest way to the quarterback is straight ahead.' }),
  C('fire3', 'Fire Zone', 'Pressure', 1, { ...THIRDS, NB: rush(6.5), DE1: rush(-2.6), DT1: rush(-0.6), DT2: rush(1.6), WLB: rush(-1.2), DE2: z('curlFlat', 1), MLB: z('middle'), SS: z('curlFlat', -1) },
    { mirror: 'nickel', w: 1.1, tip: 'Five rush, and the end on the other side drops into the throw he wants to make. Three deep behind it.' }),
  C('creep', 'Creeper', 'Pressure', 2, { ...THIRDS, NB: rush(6.5), DE2: z('hook', 1), SS: z('curlFlat', 1), MLB: z('hook', -1), WLB: z('curlFlat', -1) },
    { mirror: 'nickel', w: 0.8, tip: 'It looks like a blitz, but only four come, and not the four he counted.' }),
  C('zero', 'Zero Blitz', 'Pressure', 0, { CB1: m('1L'), CB2: m('1R'), NB: m('slot'), SS: m('te'), FS: m('back'), MLB: rush(0.9), WLB: rush(-0.9) },
    { mug: true, cushion: 6, w: 0.45, tip: 'Six men come and nobody is deep. In two seconds somebody is free, one way or the other.' }),
  C('drop8', 'Drop Eight', 'Situations', 1, { ...THIRDS, DT1: rush(0.3), DT2: z('middle'), SS: z('curlFlat', 1), NB: z('curlFlat', -1), WLB: z('hook', -1), MLB: z('hook', 1) },
    { people: 'dime', w: 1, tip: 'Only three rush. Eight men stand in the windows. He has all day and nowhere to throw.' }),
  C('prevent', 'Prevent', 'Situations', 2, { CB1: z('lastOut', -1), CB2: z('lastOut', 1), FS: z('lastIn', -1), SS: z('lastIn', 1), DT1: rush(0.3), DT2: z('hook', 1), NB: z('curlFlat', -1), WLB: z('hook', -1), MLB: z('curlFlat', 1) },
    { people: 'dime', cushion: 11, w: 1, tip: 'Nobody gets behind you. Give up the short one, tackle, and let the clock run.' }),
  C('goal', 'Goal Line', 'Situations', 0, { DE1: rush(-5.6), DT1: rush(-2.4), DT2: rush(2.4), DE2: rush(5.6), NB: rush(0.2), CB1: m('1L'), CB2: m('1R'), SS: m('te'), FS: m('slot'), MLB: m('back'), WLB: z('middle') },
    { people: 'goal', cushion: 2.5, w: 1, tip: 'Five big men on the line and everyone within four yards. If they throw it, every man has one.' }),
];
export const DEF = Object.fromEntries(DEFENSE.map((c) => [c.id, c]));

const POS = { DE1: 'DE', DE2: 'DE', DT1: 'DT', DT2: 'DT', WLB: 'OLB', MLB: 'MLB', NB: 'CB', CB1: 'CB', CB2: 'CB', FS: 'FS', SS: 'SS' };
/** What changes against the usual five defensive backs. */
const PEOPLE = { nickel: {}, base: { NB: 'OLB' }, dime: { DT2: 'CB' }, goal: { NB: 'DT', FS: 'OLB' } };
export const PEOPLE_NAME = { nickel: 'Nickel', base: 'Base', dime: 'Dime', goal: 'Goal line' };
/** Two receivers or fewer bring a third linebacker onto the field, three or more a fifth defensive back. */
export function personnelOf(call, off) { if (call.people) return call.people; let n = 0; for (const s in off) if (off[s].pos === 'WR') n++; return n >= 3 ? 'nickel' : 'base'; }

/**
 * Receivers counted the way defenses count them: from each sideline toward the ball.
 * Returns { L: [slots outside in], R: [...] }.
 */
export function countReceivers(off) {
  const L = [], R = [];
  for (const s of ['X', 'Z', 'H', 'Y', 'RB']) { const a = off[s]; if (!a || a.d < -3) continue; (a.u < 0 ? L : R).push(s); } // not the ones in the backfield
  L.sort((p, q) => off[p].u - off[q].u); R.sort((p, q) => off[q].u - off[p].u);
  return { L, R };
}

/** Three on one side, one alone on the other: { side: +1 when the three are on the right, lone: his slot }, else null. */
export function tripsOf(off) { const c = countReceivers(off); return c.R.length >= 3 && c.L.length === 1 ? { side: 1, lone: c.L[0] } : c.L.length >= 3 && c.R.length === 1 ? { side: -1, lone: c.R[0] } : null; }
/**
 * Quarters has two men for the lone receiver and three for the three on the other side. What the safety on the lone side
 * does with his free hands is the question, and there are three answers. Each takes something away and leaves something:
 *   poach    he looks across: whoever of the three comes deep or crosses the middle is his. The lone man has one defender
 *   bracket  the lone man gets both: the corner underneath, the safety over the top. The three have three
 *   two      Cover 2 on that side: the corner sits in the flat, the safety has the deep half
 */
export function tripsCheck(B, A, id) {
  const t = tripsOf(A); if (!t) return false; const weak = -t.side, s = Object.keys(B).find((k) => B[k].assign.zone === 'quarterIn' && B[k].assign.side === weak), c = Object.keys(B).find((k) => /^CB/.test(k) && Math.sign(B[k].u) === weak && B[k].assign.do === 'zone' && ZONES[B[k].assign.zone].match); if (!s || !c) return false;
  if (id === 'poach') { B[s].assign = { ...B[s].assign, poach: true }; B[s].u = weak * 3.5; }
  else if (id === 'bracket') { B[c].assign = { do: 'man', on: t.lone, style: 'under' }; B[c].d = 3.2; B[s].assign = { do: 'man', on: t.lone, style: 'over' }; B[s].u = A[t.lone].u - Math.sign(A[t.lone].u) * 3.5; B[s].d = 11.5; }
  else if (id === 'two') { B[c].assign = z('flat', weak); B[c].d = 5; B[s].assign = z('deepHalf', weak); B[s].u = weak * 9; }
  else return false; return true;
}

const SWAP = { CB1: 'CB2', CB2: 'CB1', DE1: 'DE2', DE2: 'DE1', DT1: 'DT2', DT2: 'DT1', FS: 'SS', SS: 'FS' }, SAME_BACKS = { ...SWAP, FS: 'FS', SS: 'SS' };
function mirrored(assign, map) {
  const out = {}; for (const s in assign) { const a = assign[s]; out[map[s] || s] = a.do === 'zone' ? { ...a, side: -(a.side || 1) } : a.do === 'rush' ? { ...a, gap: -a.gap } : { ...a, on: a.on === '1L' ? '1R' : a.on === '1R' ? '1L' : a.on }; } return out;
}
/** A man next to the tackle, close enough to block. */
export const attached = (a) => !!a && a.pos !== 'WR' && a.d > -2.6 && Math.abs(a.u) < 7.4;

/** Eleven defenders with spot, stance and a resolved assignment. goal: yards from the ball to the goal line they defend. */
export function alignDefense(call, off, { roomL = 26, roomR = 26, goal = 99 } = {}) {
  const cnt = countReceivers(off), out = {}, taken = new Set(), strong = cnt.R.length >= cnt.L.length ? 1 : -1, people = personnelOf(call, off), pos = { ...POS, ...PEOPLE[people] };
  const slots = [...cnt.L.slice(1), ...cnt.R.slice(1)].filter((s) => s !== 'Y' || off.Y.pos === 'WR').sort((a, b) => Math.abs(off[b].u) - Math.abs(off[a].u)), nb = slots.length ? off[slots[0]] : null, tight = ['X', 'Y', 'Z', 'H'].filter((s) => attached(off[s])), teL = tight.some((s) => off[s].u < 0), teR = tight.some((s) => off[s].u > 0);
  const nbSide = Math.sign(nb ? nb.u : people === 'base' && (teL !== teR) ? (teR ? 1 : -1) : -strong) || 1;
  const plan = call.mirror === 'strong' && strong < 0 ? mirrored(call.assign, SWAP) : call.mirror === 'nickel' && nbSide > 0 ? mirrored(call.assign, SAME_BACKS) : call.assign;
  const put = (slot, u, d, stance) => { out[slot] = { u: Math.max(-roomL + 2, Math.min(roomR - 2, u)), d, pos: pos[slot], stance }; };

  // the front: tackles over the guards, the shade to the strong side; ends outside whoever stands last on the line
  put('DE1', teL ? -5.7 : -4.4, 0.9, 'three'); put('DE2', teR ? 5.7 : 4.4, 0.9, 'three');
  if (people === 'goal') { put('DT1', -2.5, 0.8, 'three'); put('DT2', 2.5, 0.8, 'three'); put('NB', 0.2, 0.75, 'three'); }
  else if (people === 'dime') { put('DT1', 0.3, 0.85, 'three'); put('DT2', 0.4, 6.5, 'db'); }
  else { put('DT1', strong > 0 ? -1.0 : -2.5, 0.9, 'three'); put('DT2', strong > 0 ? 2.5 : 1.0, 0.9, 'three'); }

  // who man defenders have
  const wide = [...cnt.L, ...cnt.R];
  const pick = (key) => {
    let s = null;
    if (key === '1L') s = cnt.L[0] || cnt.R[cnt.R.length - 1];
    else if (key === '1R') s = cnt.R[0] || cnt.L[cnt.L.length - 1];
    else if (key === 'slot') s = slots.find((q) => !taken.has(q));
    else if (key === 'te') s = taken.has('Y') ? null : 'Y';
    else if (key === 'back') s = 'RB';
    if (!s || taken.has(s)) s = [...wide, 'RB', 'H'].find((q) => off[q] && !taken.has(q)) || null;
    if (s) taken.add(s);
    return s;
  };
  const man = {}; for (const slot of ['CB1', 'CB2', 'NB', 'SS', 'MLB', 'WLB', 'FS']) if (plan[slot]?.do === 'man') man[slot] = pick(plan[slot].on);

  const x = cnt.L[0] ? off[cnt.L[0]].u : -9, r = cnt.R[0] ? off[cnt.R[0]].u : 9, two = call.shell === 2, cd = call.cushion ?? (plan.CB1?.do === 'zone' ? 7 : 2.2);
  const close = (u) => Math.abs(u) < 8 ? { u: Math.sign(u) * 7.6, d: Math.min(cd, 5.5) } : { u: u - Math.sign(u) * 0.6, d: cd }, c1 = close(x), c2 = close(r); // nobody wide: the corner is the edge of the box
  put('CB1', c1.u, c1.d, 'db'); put('CB2', c2.u, c2.d, 'db');
  // the nickel plays over the widest slot; a third linebacker walks up over the tight end
  if (people !== 'goal') {
    if (people !== 'base') put('NB', nb ? nb.u - Math.sign(nb.u) * 0.8 : -strong * 6, nb ? 4.5 : 5, 'db');
    else if (nb && Math.abs(nb.u) > 7.4) put('NB', nb.u - Math.sign(nb.u) * 1.4, 4.5, 'lb'); else put('NB', (man.NB && attached(off[man.NB]) ? Math.sign(off[man.NB].u) : nbSide) * 7.0, 1.6, 'lb');
  }
  put('MLB', 1.6 * strong, 4.8, 'lb'); put('WLB', -2.4 * strong, 4.8, 'lb');
  if (people === 'base' || people === 'goal') { put('MLB', 0.6 * nbSide, 4.6, 'lb'); put('WLB', -3.4 * nbSide, 4.6, 'lb'); }
  if (call.mug) { put('MLB', 0.95, 1.25, 'lb'); put('WLB', -0.95, 1.25, 'lb'); }
  if (people === 'goal') { put('MLB', 1.6, 3.4, 'lb'); put('WLB', -1.8, 3.4, 'lb'); put('SS', 5.2 * (teR ? 1 : -1), 2.8, 'safety'); put('FS', -5.0 * (teR ? 1 : -1), 3.2, 'lb'); }
  else if (two) { const dd = people === 'dime' ? 17 : 12.5; put('FS', -8, dd, 'safety'); put('SS', 8, dd, 'safety'); }
  else { put('FS', call.shell === 0 ? -3.2 * strong : 0, call.shell === 0 ? 7.5 : 13.5, 'safety'); put('SS', strong * 7.5, 7.5, 'safety'); }
  // Quarters against three on one side: the safety on the lone side has number three when he comes up the field, so he stands where he can get to him
  if (two && Math.min(cnt.L.length, cnt.R.length) === 1 && Math.max(cnt.L.length, cnt.R.length) >= 3) for (const s of ['FS', 'SS']) if (plan[s]?.zone === 'quarterIn' && Math.sign(out[s].u) !== strong) out[s].u = Math.sign(out[s].u) * 3.6;
  for (const slot in man) if (man[slot] && people !== 'goal') {
    const a = off[man[slot]];
    if (slot === 'SS' && !two) put(slot, a.u + Math.sign(a.u || 1) * -0.5, 6, 'safety');
    if (slot === 'MLB' && man[slot] !== 'RB' && a.d > -3) put(slot, a.u - Math.sign(a.u || 1) * 1.2, 4.6, 'lb');
  }
  // the safety who comes down rolls away from the nickel, so that both sides have a curl and flat defender. When the nickel
  // rushes, he takes his place. Three receivers on one side: he goes there too, or two of them block for the third
  const three = Math.max(cnt.L.length, cnt.R.length) >= 3; if (!two && plan.SS?.do === 'zone' && !ZONES[plan.SS.zone].deep) put('SS', plan.NB?.do === 'rush' ? nbSide * 8.2 : three ? strong * 5.4 : -nbSide * 6.8, three ? 7.5 : 8.5, 'safety');
  for (const slot in out) { const a = plan[slot] || rush(0); out[slot].assign = a.do === 'man' ? { do: 'man', on: man[slot] } : { ...a }; }
  // men who come from behind the line rush on the side they stand on
  for (const slot of ['NB', 'SS', 'FS']) { const a = out[slot].assign; if (a.do === 'rush' && Math.abs(a.gap) > 1.5) a.gap = Math.abs(a.gap) * (Math.sign(out[slot].u) || 1); }
  // underneath zones go from left to right to whoever stands there; nobody crosses the field to find his
  const at = (a) => ZONES[a.zone].u * (a.side || 1), from = (s) => out[s].u * (s[0] === 'D' ? 0.4 : 1), under = Object.keys(out).filter((s) => { const a = out[s].assign; return a.do === 'zone' && !ZONES[a.zone].deep && s !== 'CB1' && s !== 'CB2'; }).sort((p, q) => from(p) - from(q)), zones = under.map((s) => out[s].assign).sort((p, q) => at(p) - at(q));
  under.forEach((s, i) => { out[s].assign = zones[i]; });
  // the nearer the goal line, the less grass there is to guard: the safeties come up to it, corners stand on their men, linebackers step up
  const near = Math.max(0, Math.min(1, (16 - goal) / 10)); if (near > 0 && people !== 'goal') for (const s in out) { const p = out[s], most = s === 'FS' || s === 'SS' ? Math.max(6, goal + 1.5) : s === 'NB' || s[0] === 'C' ? 7 - 4.2 * near : s[1] === 'L' ? 5 - 1.4 * near : 9; if (p.d > most) p.d = most; }
  return out;
}
