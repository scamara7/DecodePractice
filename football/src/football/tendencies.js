// What each team likes to call. The computer calls its plays from this table, on the field and in the quick simulator,
// so a scouting report that says "Cover 3 on every second snap" is telling the truth. It follows the style in teams.js.
//   run: added to the share of runs in every situation   off, def: how much more or less often than normal a call comes up
//   go: added to the chance of going for it on fourth down   tempo: seconds taken off (or put on) between snaps
export const TENDENCY = {
  POR: { run: 0.02, go: 0, tempo: 0, off: { stick: 2, slantflat: 2.2, spacing: 1.7, curlflat: 1.6, verts: 0.4, dagger: 0.7, ozr: 3, izr: 1, duo: 0.6, powero: 0.6 }, def: { c4: 3.2, c2: 1.1, c3sky: 0.8, c3buzz: 1, c1: 0.7, c2man: 0.5, blitz1: 0.4 } },
  ORL: { run: -0.04, go: 0.08, tempo: -2, off: { verts: 2.5, dagger: 2.1, smash: 1.5, stick: 0.8, spacing: 0.6, curlflat: 0.6, draw: 1.6, izr: 1.4 }, def: { c1: 3, c2man: 1.5, blitz1: 2, c3sky: 0.7, c3buzz: 0.5, c2: 0.4, c4: 0.6 } },
  SAT: { run: 0.09, go: 0.05, tempo: 3, off: { powero: 2.6, duo: 2.3, izr: 0.8, ozr: 0.5, draw: 0.3, dagger: 1.5, curlflat: 1.8, drive: 1.2, verts: 0.7 }, def: { c3sky: 1.9, c1: 1.3, c4: 1, c2: 0.9, c3buzz: 0.8, c2man: 0.4, blitz1: 0.6 } },
  SLC: { run: -0.01, go: 0.1, tempo: -5, off: { slantflat: 2.2, spacing: 2, stick: 1.3, mesh: 1.2, izr: 2.6, draw: 1.3, powero: 0.3, duo: 0.3 }, def: { c3buzz: 3.2, c2: 1.5, c4: 1.4, c3sky: 0.5, c1: 0.6, c2man: 0.6, blitz1: 0.6 } },
  STL: { run: 0.02, go: -0.05, tempo: 2, off: { curlflat: 1.6, drive: 1.7, stick: 1.5, flood: 1.2, duo: 1.4, izr: 1.4 }, def: { c3sky: 3.6, c3buzz: 1.2, c1: 1, c4: 0.7, c2: 0.6, c2man: 0.3, blitz1: 0.6 } },
  COL: { run: 0.07, go: 0, tempo: 2, off: { duo: 2.8, powero: 1.8, izr: 1, drive: 1.4, dagger: 1.2, curlflat: 1.4, spacing: 0.6 }, def: { blitz1: 2.2, c3buzz: 1.6, c1: 1.6, c3sky: 0.9, c4: 0.8, c2: 0.5, c2man: 0.4 } },
  MEM: { run: 0.01, go: 0, tempo: 0, off: { flood: 2.5, drive: 1.9, mesh: 1.4, spacing: 1.2, ozr: 2.2, draw: 1.4, verts: 0.5 }, def: { c3buzz: 2.2, c2: 2, c4: 1.2, c3sky: 0.9, c1: 0.6, c2man: 0.8, blitz1: 0.6 } },
  SAC: { run: -0.09, go: 0.06, tempo: -4, off: { mesh: 2.6, verts: 1.5, stick: 1.7, smash: 1.6, drive: 1.3, draw: 1.8, izr: 1.4, duo: 0.4 }, def: { c2: 3.6, c2man: 1.2, c4: 1, c3buzz: 0.7, c3sky: 0.6, c1: 0.5, blitz1: 0.4 } },
};
/** How often a defense nobody has a book on calls each coverage. */
export const BASE_DEF = { c1: 1.1, c3sky: 1.5, c3buzz: 1, c2: 0.9, c4: 1.2, c2man: 0.5, blitz1: 0.8 };
const NONE = { run: 0, go: 0, tempo: 0, off: {}, def: {} };
export const tendencyOf = (id) => TENDENCY[id] || NONE;

/** A call from a list, weighted by what this team likes. */
export const pickCall = (rng, list, weights, base = {}) => rng.weighted(list, list.map((p) => (weights[p.id] ?? 1) * (base[p.id] ?? 1)));

/** Shares of a list of calls, biggest first: [{ call, share }]. */
export function shares(list, weights) {
  const w = list.map((p) => weights[p.id] ?? 1), sum = w.reduce((a, b) => a + b, 0);
  return list.map((call, i) => ({ call, share: w[i] / sum })).sort((a, b) => b.share - a.share);
}
