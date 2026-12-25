// What each team likes to call. The computer calls its plays from this table, on the field and in the quick simulator,
// so a scouting report that says "Cover 3 on every second snap" is telling the truth. It follows the style in teams.js.
//   run: added to the share of runs in every situation   off, def: how much more or less often than normal a call comes up
//   go: added to the chance of going for it on fourth down   tempo: seconds taken off (or put on) between snaps
export const TENDENCY = {
  // Portland: the ball sideways first, then the boot off the same look. Two safeties deep on the other side
  POR: { run: 0.02, go: 0, tempo: 0, off: { ozr: 1.6, stretch: 1.5, toss: 1.3, powero: 0.5, counter: 0.5, iso: 0.5, paboot: 1.8, pacross: 1.5, slantflat: 1.8, stick: 1.5, spacing: 1.5, texas: 1.6, curlflat: 1.4, verts: 0.5, dagger: 0.7 }, def: { c4: 1.8, c6: 1.6, palms: 1.5, c2: 1.1, c3sky: 0.8, c1: 0.7, blitz1: 0.5, zero: 0.5 } },
  // Orlando: deep and deeper, and man coverage with pressure
  ORL: { run: -0.04, go: 0.08, tempo: -2, off: { verts: 1.9, mills: 1.7, dagger: 1.7, scissors: 1.6, sluggo: 1.5, postwheel: 1.4, smash: 1.4, papost: 1.5, draw: 1.6, izr: 1.3, spacing: 0.6, curlflat: 0.6, hitches: 0.8 }, def: { c1: 1.8, blitz1: 1.7, zero: 1.7, c2man: 1.5, mike: 1.3, c3buzz: 0.6, c2: 0.5, c4: 0.7 } },
  // San Antonio: pulling guards and a fullback, then over the top when the safety comes up
  SAT: { run: 0.08, go: 0.05, tempo: 3, off: { powero: 1.8, counter: 1.7, iso: 1.6, duo: 1.4, ozr: 0.5, stretch: 0.6, draw: 0.5, papost: 1.7, padig: 1.4, leak: 1.4, dagger: 1.3, curlflat: 1.5, drive: 1.2, bubble: 0.6 }, def: { c3sky: 1.6, c1: 1.3, creep: 0.8, c3buzz: 0.8, c2man: 0.5, blitz1: 0.7 } },
  // Salt Lake City: fast, spread out, the ball gone in a second and a half
  SLC: { run: -0.01, go: 0.1, tempo: -5, off: { bubble: 1.8, tunnel: 1.5, slantflat: 1.6, hitches: 1.5, spacing: 1.6, stick: 1.3, mesh: 1.2, izr: 1.8, split: 1.3, draw: 1.3, powero: 0.4, duo: 0.4, iso: 0.3, leak: 0.6 }, def: { c3buzz: 1.9, creep: 1.6, c2: 1.3, palms: 1.3, c3sky: 0.6, c1: 0.6, blitz1: 0.6 } },
  // St. Louis: long drives, nothing risky. Cover 3 until somebody beats it
  STL: { run: 0.02, go: -0.05, tempo: 2, off: { curlflat: 1.6, drive: 1.6, levels: 1.5, stick: 1.4, outs: 1.3, duo: 1.4, izr: 1.3, split: 1.3, rbscreen: 1.4, mills: 0.6, sluggo: 0.6 }, def: { c3sky: 2.1, c3buzz: 1.2, fire3: 1.2, c4: 0.8, c2: 0.7, c2man: 0.4, blitz1: 0.6, zero: 0.3 } },
  // Columbus: straight ahead, and five or six men after the passer
  COL: { run: 0.06, go: 0, tempo: 2, off: { duo: 1.8, iso: 1.6, powero: 1.5, counter: 1.3, ozr: 0.7, padig: 1.6, papost: 1.3, drive: 1.4, dagger: 1.2, dslant: 1.3, spacing: 0.6 }, def: { blitz1: 1.7, mike: 1.7, fire3: 1.7, zero: 1.4, c3buzz: 1.2, c1: 1.2, c2: 0.5, c2man: 0.5, c4: 0.8 } },
  // Memphis: everything looks like something else
  MEM: { run: 0.01, go: 0, tempo: 0, off: { paboot: 1.6, leak: 1.8, flood: 1.7, ycross: 1.3, toss: 1.7, ozr: 1.3, split: 1.4, counter: 1.3, tunnel: 1.3, whip: 1.4, drive: 1.4, verts: 0.6, duo: 0.7 }, def: { c3buzz: 1.6, creep: 1.7, c6: 1.5, c2: 1.3, tampa2: 1.3, c1: 0.7, blitz1: 0.7 } },
  // Sacramento: crossers, options and four wide, and two deep on defense
  SAC: { run: -0.09, go: 0.06, tempo: -4, off: { mesh: 1.8, ycross: 1.8, choice: 1.6, verts: 1.5, smash: 1.4, stick: 1.4, draw: 1.7, izr: 1.3, rbscreen: 1.5, duo: 0.5, iso: 0.4, leak: 0.5 }, def: { c2: 1.8, tampa2: 1.8, c2man: 1.3, palms: 1.2, c3sky: 0.7, c1: 0.6, blitz1: 0.5 } },
};
const NONE = { run: 0, go: 0, tempo: 0, off: {}, def: {} };
export const tendencyOf = (id) => TENDENCY[id] || NONE;

/** A call from a list, weighted by what this team likes. */
export const pickCall = (rng, list, weights, base = {}) => rng.weighted(list, list.map((p) => (weights[p.id] ?? 1) * (base[p.id] ?? 1)));

/** Shares of a list of calls, biggest first: [{ call, share }]. */
export function shares(list, weights) {
  const w = list.map((p) => weights[p.id] ?? 1), sum = w.reduce((a, b) => a + b, 0);
  return list.map((call, i) => ({ call, share: w[i] / sum })).sort((a, b) => b.share - a.share);
}
