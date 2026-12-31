// The camera operator. Every shot is a small function that says where the camera wants to be; the rig gets it there
// like a real camera on a real crane: it has weight, it never jerks, and it does not trail behind a man who runs at a
// steady pace. Or it cuts, but never while the ball is live.
//
// Gameplay shots serve the player first. Each of them names the men who matter in this moment, the most important first, and
// says from which side and how steeply it looks; src/render/framing.js answers with the closest place from which they all stand
// in the free part of the glass: under the score, clear of the thumbs. So nobody is ever smaller than he has to be.
import { clamp, clamp01, lerp, damp, smooth, smoothstep, wrap, DEG } from '../core/math.js';
import { YD, FIELD } from '../core/units.js';
import { KICK_SHOTS } from './kick-shots.js';
import { Framing, by } from './framing.js';
import { Sight } from './sight.js';
import { insideWall } from './stadium-shape.js';

const v3 = (x = 0, y = 0, z = 0) => ({ x, y, z });

// What the running shot answers. One object, filled again every frame: position, look-at point, lens, how firmly the rig
// follows (rad/s), how fast the thing we follow is moving, blur, and where on the picture the look-at point should sit.
const O = { p: v3(), t: v3(), fov: 45, w: 6, vx: 0, vz: 0, dof: 0, sx: 0, sy: 0, on: 0, rush: 0 };
function out(px, py, pz, tx, ty, tz, fov, w = 6, vx = 0, vz = 0, dof = 0, sx = 0, sy = 0) {
  O.p.x = px; O.p.y = py; O.p.z = pz; O.t.x = tx; O.t.y = ty; O.t.z = tz; O.fov = fov; O.w = w; O.vx = vx; O.vz = vz; O.dof = dof; O.sx = sx; O.sy = sy; O.on = 0; O.rush = 0; return O;
}
const TALL = (c) => c.aspect < 0.7;
const SHORT = (c) => c.aspect > 1.95;
const SQUARE = (c) => c.aspect >= 0.7 && c.aspect < 1.25; // a window on a desk may have any shape
const face = (dir) => (dir > 0 ? 0 : Math.PI);

// The part of the glass that belongs to the players, -1..1: left, right, bottom, top (who has the rest: src/ui/places.js).
// low: a man close to the camera, between the thumbs. high: men further up the field. open: nobody's thumb is needed now.
const GLASS = {
  tall: { low: [-0.50, 0.50, -0.54, 0.50], pass: [-0.56, 0.56, -0.54, 0.50], read: [-0.82, 0.82, -0.42, 0.62], high: [-0.94, 0.94, -0.42, 0.62], open: [-0.80, 0.80, -0.34, 0.56] }, // (narrow: who does not fit has his sign at the edge, but his own man stays in the middle)
  short: { low: [-0.40, 0.32, -0.90, 0.50], high: [-0.94, 0.94, -0.50, 0.62], open: [-0.80, 0.80, -0.40, 0.56] },
  left: { low: [-0.32, 0.40, -0.90, 0.50], high: [-0.94, 0.94, -0.50, 0.62], open: [-0.80, 0.80, -0.40, 0.56] },
  wide: { low: [-0.60, 0.60, -0.70, 0.62], high: [-0.92, 0.92, -0.66, 0.84], open: [-0.80, 0.80, -0.62, 0.72] }, // only the bar at the lower edge
  square: { low: [-0.55, 0.55, -0.66, 0.58], pass: [-0.50, 0.50, -0.66, 0.58], read: [-0.80, 0.80, -0.60, 0.76], high: [-0.92, 0.92, -0.60, 0.76], open: [-0.80, 0.80, -0.50, 0.66] },
  read: [-0.85, 0.85, -0.66, 0.84],                       // the man he looks at may run on: he keeps some air beside him
  passer: [-0.60, 0.60, -0.60, 0.56],                                                                              // and over it his reads
};
const glass = (c) => (TALL(c) ? GLASS.tall : SQUARE(c) ? GLASS.square : c.thumbs ? (c.left ? GLASS.left : GLASS.short) : GLASS.wide);
const GRASS = FIELD.HALF_W - 2.5; // after the whistle the lens stays this side of it: whoever went out of bounds is seen from the field, with his bench behind him
const BIG = (c) => !TALL(c) && !c.thumbs; // a television: low and close behind them, the far stand in the picture
const F = new Framing(), HEADINGS = 29, STEP = 3 * DEG, COST = new Float64Array(HEADINGS), heading = (i) => (i - (HEADINGS - 1) / 2) * STEP; // the headings the passing camera chooses from
/** From how far off a man at play takes up that share of the height of the picture, metres: bent a little, and seen from above. The shots say how large he is to be, not where the camera stands. */
const UP = [0.66, 0.40, 0.50]; // how steeply the camera looks down on a man who has been tackled (rad): upright, wide, phone held sideways
const stand = (fov, share) => 0.8 / (Math.tan(fov * DEG / 2) * share);
/** The closest camera for the men in F, looking along yaw and pitch, through the lens as it is now (it may still be on its way). near, far: metres from the first of them. v: how fast he moves. depth: the point the rig is hung on is no further in front of the lens than that. */
function hold(c, s, yaw, pitch, fov, near, far, w, v = ZERO, opt = {}) {
  const down = c.over && !c.kick && c.carrier && c.carrier.y < 0.72 ? 1 : 0; s.rise = s.fresh ? 0 : damp(s.rise || 0, down, 5, s.dt); if (s.rise > 0.001) pitch = lerp(pitch, -by(c, ...UP), smooth(s.rise)); // the whistle: he lies there and the others stand round him, so the camera goes up and looks over them
  const back = room(F.a[0], F.a[2], yaw, pitch); if (opt.most > back) opt.most = Math.max(back, near * s.zoom); const o = F.solve(yaw, pitch, Math.tan((s.fresh ? fov : s.fov) * DEG / 2), c.aspect, near * s.zoom, Math.max(Math.min(far, back), near * s.zoom), opt), D = Math.min(o.d, opt.depth ?? 99), k = Math.cos(pitch) * D;
  out(o.x, o.y, o.z, o.x + Math.sin(yaw) * k, o.y + Math.sin(pitch) * D, o.z + Math.cos(yaw) * k, fov, w, v.x, v.z); O.on = 1; O.rush = s.fresh ? 0 : lost(s, F.a[0], F.a[2], c.aspect); return O;
}
/** The passer, the man he looks at, and k: how much the back deep behind him counts. */
const passing = (q, f, G, b, k) => (F.clear().man(q, G.pass).man(f, G.read), k ? F.soft(q, b, k, PICK.back) : F);
/** Is the man the shot is about outside the picture as it is now (the ball went to somebody else)? Then there is no time to be gentle: 0..1. */
function lost(s, x, z, aspect) {
  const { p, f } = s.rig, dx = x - p.x, dz = z - p.z, sy = Math.sin(f.yaw.x), cy = Math.cos(f.yaw.x), deep = dx * sy + dz * cy, t = Math.tan(f.fov.x * DEG / 2) * aspect; if (deep < 1.2) return 1;
  return clamp01((Math.abs((dz * sy - dx * cy) / (deep * t) + f.sx.x) - 0.84) / 0.16);
}
/** The heading nearest to yaw from which a lens `reach` metres behind x stands on the grass and not among the men on the sideline: it looks out at them. */
function inward(x, yaw, reach, wall) {
  const e = Math.sign(x) || 1, q = clamp((Math.abs(x) - wall) / reach, -1, 0.94), a = wrap(yaw) * e; if (Math.sin(a) >= q) return yaw;
  const k = Math.asin(q), m = Math.PI - k; return yaw + e * (Math.abs(wrap(k - a)) < Math.abs(wrap(m - a)) ? wrap(k - a) : wrap(m - a));
}
/** How far back one can go from here before the goal post stands in the picture. */
function room(x, z, yaw, pitch) { const c = Math.cos(yaw) * Math.cos(pitch), k = Math.abs(c) < 0.3 ? 99 : (FIELD.END_Z - 0.6 + z * Math.sign(c)) / Math.abs(c); return Math.abs(x) > 14 ? 99 : Math.max(5, k); }
/** The men who come at him, or whoever else is worth seeing (c.rivals): each is let into the picture and out of it by and by. */
function company(c, s, o, w) {
  if (!c.men) return; const k = s.soft; for (let i = 0; i < 22; i++) { const on = c.rivals.includes(i) ? 1 : 0; k[i] = s.fresh ? on : damp(k[i], on, on ? 5 : 2.5, s.dt); }
  for (const i of c.rivals) F.soft(o, c.men[i], smooth(k[i]), w); for (let i = 0; i < 22; i++) if (k[i] > 0.02 && !c.rivals.includes(i)) F.soft(o, c.men[i], smooth(k[i]), w);
}

/** The whole line-up in one picture. Where the end line comes too close behind it, the lens gets wider instead. */
function whole(c, s) {
  const d = c.dir * s.side, mine = s.side > 0, q = mine ? c.qb || c.ball : c.user || c.ball, w = TALL(c) ? ALL.tall : SQUARE(c) ? ALL.square : c.thumbs ? ALL.short : ALL.wide, W = c.chosen ? w.open : w.cards, [a, b] = c.span, pitch = -by(c, 0.32, 0.22, 0.25), yaw = d > 0 ? 0 : Math.PI;
  F.clear().man(q, W); if (mine && c.deep && Math.abs(c.deep.x - q.x) + Math.abs(c.deep.z - q.z) > 0.3) F.man(c.deep, W); _h.z = c.losZ; _h.x = a; F.man(_h, W); _h.x = b; F.man(_h, W);
  const half = (b - a) / 2 / (Math.min(W[1], -W[0]) * c.aspect), back = room(q.x, c.losZ, yaw, pitch), fov = clamp(2 * Math.atan(half / back) / DEG, by(c, 72, 46, 46), 78);
  return hold(c, s, yaw, pitch, fov, 6, TALL(c) ? 27 : 60, 3, ZERO, { keep: TALL(c) ? 2 : 8, most: 60, hy: 1 });
}
/** How far the runner is through the traffic: 0 in the backfield, 1 in the open field. Slow, so the camera breathes. */
function openField(c, s, r, d) { const want = smooth(((r.z - c.losZ) * d + 1) / 9); s.open = s.open === undefined ? want : damp(s.open, want, 1.8, s.dt); return s.open; }

/** Near the runner the lens looks past its own man's shoulder, on the side it is on already: straight behind him he would hide the one he is after. to, D: which way and how far that one is. */
function beside(c, s, to, D) {
  const lag = wrap(s.rig.yaw - to), goes = s.fresh || s.to0 === undefined || !s.dt ? 0 : clamp(wrap(to - s.to0) / s.dt, -4, 4); s.to0 = to; s.goes = s.fresh ? 0 : damp(s.goes || 0, goes, 8, s.dt); // where he is going from there: he runs out of the shadow by himself on that side
  if (Math.abs(s.goes) > 0.3) s.past = s.goes > 0 ? -1 : 1; else if (!s.past || Math.abs(lag) > 0.2) s.past = lag < 0 ? -1 : 1; const want = c.live && c.carrier && !c.over ? s.past * 0.36 * smooth((7 - D) / 3) : 0;
  return s.beside = s.fresh ? want : damp(s.beside || 0, want, 6, s.dt);
}

/**
 * What a shot can look at (ctx):
 *   dir, losZ, ballX, aspect, t, live, runPlay       the play
 *   ball {x,y,z}, qb, carrier, focus  positions or null      carrierV, userV {x,z}
 *   receivers [positions], landing {x,z,left,flight}|null, user position or null, target the receiver a ball is thrown to
 *   duty the man or place the user has to cover, heroes [positions], side +1|-1
 *   men [22 positions], rivals [ids]: who else is worth seeing now, the most important first; thumbs: a phone held sideways, left: left handed
 */
const SHOTS = {
  // Behind the quarterback: himself, large, the man he looks at, and as many of the others as the picture holds then. Those it does not hold have their sign at its edge.
  // At the snap they still stand wide, so the camera comes down behind him no faster than their routes take them up the field.
  pass(c, s) {
    const big = BIG(c), G = glass(c), qb = c.qb || c.ball, d = c.dir, pre = !c.live, f = c.focus || c.receivers[0] || c.ball, o = pre ? 0 : smooth((c.t - 0.3) / 1.4), deep = c.deep ? 1 - smooth((c.t - 0.15) / 0.8) : 0, back = deep && (qb.z - c.deep.z) * d * deep, in_ = smooth((c.live ? c.t - 0.3 : 0) / 1.3); // (until he has started a back who stands deep behind the passer is whole in the picture, and not in the lens)
    if (c.aspect >= 1.25) { // a longer lens at the snap: big men, the line in the lower third. It opens as the routes run out
      const fov = lerp(big ? 40 : 46, big ? 48 : 52, o), from = back > 1 ? back + stand(fov, 0.36) : 0, x = f.x - qb.x, far = Math.max(1, stand(fov, 0.235) + (f.z - qb.z) * d), need = Math.max(0, Math.atan2(Math.abs(x), far) - Math.atan(Math.tan(fov * DEG / 2) * c.aspect * 0.84)) * in_, k = Math.sign(x) * Math.min(0.32, Math.max(Math.abs(x) * lerp(0.005, 0.010, o), need)); // (it turns to the man he looks at as far as it must to have him in the picture)
      F.clear().man(qb, big ? GLASS.passer : G.low); if (from) F.soft(qb, c.deep, deep, PICK.back); F.man(f, big ? GLASS.read : G.high); for (const r of c.receivers) F.man(r, G.high);
      const yaw = d > 0 ? k : Math.PI - k, pitch = -lerp(0.22, 0.19, Math.min(o, in_)), all = in_ < 1 ? F.solve(yaw, pitch, Math.tan((s.fresh ? fov : s.fov) * DEG / 2), c.aspect, 6, 60).d / s.zoom : 0, near = Math.max(from, stand(fov, 0.255));
      return hold(c, s, yaw, pitch, fov, near, Math.max(near, lerp(all, Math.max(from, stand(fov, 0.235)), in_)), 4.4, ZERO, { keep: 4, most: Math.max(near, lerp(all, Math.max(from, stand(fov, 0.22)), in_)), hy: big ? 1 : 0.85 });
    }
    // A picture that is not wide: the camera swings away from the man he looks at until both are in it, and falls back as the routes run out. The closest
    // place is known for every heading, so a few headings are tried; the others count as company, the next one he should look at most.
    const fov = by(c, lerp(63, 67, o), lerp(52, 60, o)), t = Math.tan(fov * DEG / 2), th = t * c.aspect, was = s.swing ?? 0, near = stand(fov, by(c, lerp(0.17, 0.135, o), lerp(0.25, 0.17, o))) * s.zoom, pitch = -by(c, 0.36, 0.20); let far = Math.max(stand(fov, by(c, lerp(0.14, 0.105, o), lerp(0.20, 0.14, o))) * s.zoom, back > 1 ? back + stand(fov, 0.22) : 0), b = 0;
    const men = () => { passing(qb, f, G, c.deep, back > 1 ? deep : 0); for (const r of c.receivers) F.soft(qb, r, 1 - in_, G.high); return F; }; if (in_ < 1) far = Math.max(far, lerp(Math.min(TALL(c) ? 27 : 60, men().solve(d > 0 ? 0 : Math.PI, pitch, t, c.aspect, near, 60).d), far, in_));
    for (let i = 0; i < HEADINGS; i++) {
      const a = heading(i), yaw = d > 0 ? a : Math.PI - a, o = men().solve(yaw, pitch, t, c.aspect, near, far, { keep: 6 }), sy = Math.sin(yaw), cy = Math.cos(yaw), cp = Math.cos(pitch); let cost = (o.d - near) * 0.03 + a * a * 0.5 + (a - was) * (a - was) * 0.6; // it turns no further than it has to
      if (!o.fits) cost += 0.6; const over = (r, lim) => { const x = r.x - o.x, z = r.z - o.z, D = Math.max(0.5, (x * sy + z * cy) * cp + o.y * 0.35); return Math.max(0, Math.abs(z * sy - x * cy) / (D * th) - lim); }; cost += over(f, 0.84) * 1.6;
      for (const r of c.receivers) { const e = over(r, 1); cost += Math.min(0.4, e * e * 1.5 + (e > 0 ? 0.075 : 0)) * (r === c.receivers[1] ? 2 : 1); }
      COST[i] = cost; if (cost < COST[b]) b = i;
    }
    const l = COST[Math.max(0, b - 1)] - COST[b], u = COST[Math.min(HEADINGS - 1, b + 1)] - COST[b]; s.swing = heading(b) + (l + u > 1e-6 && b > 0 && b < HEADINGS - 1 ? (l - u) / (l + u) * 0.5 * STEP : 0); // between two headings, so that it glides and does not step
    men(); return hold(c, s, d > 0 ? s.swing : Math.PI - s.swing, pitch, fov, near / s.zoom, far / s.zoom, lerp(5, 9, in_), ZERO, { keep: 6, hy: 0.88 });
  },
  // A called run before the runner has the ball: his eyes, the line, the gap he is heading for and who waits behind it.
  hand(c, s) {
    const G = glass(c), q = c.qb || c.ball, r = c.back || c.user || q, d = c.dir, hole = c.ballX + (c.holeX ?? 0), turn = clamp((hole - r.x) * d * 0.02, -0.12, 0.12) + behind(r, q), fov = by(c, 63, 43, 47); _h.x = hole; _h.z = c.losZ + d * 1.5;
    F.clear().man(r, G.low).man(q, G.low).man(_h, G.high); company(c, s, r, G.high); return hold(c, s, d > 0 ? turn : Math.PI - turn, -by(c, 0.37, 0.17, 0.20), fov, stand(fov, by(c, 0.175, 0.28)), stand(fov, by(c, 0.15, 0.245)), 4.4, ZERO, { keep: 4, most: stand(fov, by(c, 0.14, 0.225)), hy: by(c, 0.85, 1, 0.9) });
  },
  // He chooses the next play, and looks at who stands where until the ball is snapped: the whole line-up from one wide man to the other, seen from high behind
  // his own men, over the cards that lie along the lower edge. side -1: his men are the defense. With the snap the camera comes down behind the passer.
  line(c, s) {
    if (c.span && !(c.chosen && c.runPlay)) return whole(c, s);
    const tall = c.aspect < 1, square = SQUARE(c), near = tall && c.chosen, w = tall ? (square ? (near ? PICK.nigh : PICK.square) : near ? PICK.near : PICK.tall) : BIG(c) ? PICK.wide : PICK.short, d = c.dir * s.side, mine = s.side > 0, q = c.qb || c.ball, b = mine && c.deep && Math.abs(c.deep.x - q.x) + Math.abs(c.deep.z - q.z) > 0.3 ? c.deep : null;
    const k = Math.min(12, s.t) * 0.006 + (b ? behind(b, q) : 0);
    _h.x = c.ballX; _h.z = c.losZ + d * 1.2; F.clear().man(mine ? q : c.user || c.ball, !tall || square ? w : near ? PICK.midst : PICK.mid); if (b) F.man(b, tall && !square ? w : PICK.back); F.man(_h, w);
    return hold(c, s, d > 0 ? k : Math.PI - k, -by(c, 0.30, 0.17, 0.20), by(c, 58, 38, 42), near ? 6.6 : square ? 7.4 : tall ? 8.4 : 8.2, near ? 10.5 : tall ? 13 : 14, 3, ZERO, { keep: b ? 6 : 4, most: 17, hy: square ? 0.8 : tall ? 0.3 : 0.4 });
  },
  // The ball is in the air, and the camera flies with it: behind the ball until a long one has a third of its way, against the lights, the
  // men small below it; then it passes under it to the man who runs for it, where it comes down, who goes with him. Large when it is there.
  air(c, s) {
    const tall = c.aspect < 1.25, big = BIG(c), G = glass(c), b = c.ball, L = c.landing || c.over && c.target || b, d = c.dir, part = c.landing ? 1 - c.landing.left / Math.max(0.5, c.landing.flight) : 1, k = smooth(part), who = c.target || c.user || L, q = c.qb || b, v = c.targetV || ZERO, fov = by(c, 60, 45, 46);
    const chase = c.landing ? 1 - smooth(clamp01((part - lerp(by(c, 0.22, 0.06), by(c, 0.65, 0.60), clamp01((c.landing.flight - 0.7) / 1.3))) / 0.3)) : 0, turn = clamp(Math.atan2(L.x - q.x, Math.max(4, (L.z - q.z) * d)) * 0.55, -0.5, 0.5), yaw = d > 0 ? turn : Math.PI - turn, lag = by(c, 10, 8, 9);
    F.clear().man(who, tall ? G.low : AIR).man(L, tall ? G.low : AIR).add(lerp(L.x, b.x, chase), lerp(1.5, b.y, chase), lerp(L.z, b.z, chase), G.high); company(c, s, who, G.high);
    const near = stand(fov, by(c, lerp(0.14, 0.21, k), lerp(0.20, 0.32, k))), far = stand(fov, by(c, lerp(0.10, 0.165, k), lerp(0.14, 0.25, k))), after = lerp(near, Math.max(near, (who.x - b.x) * Math.sin(yaw) + (who.z - b.z) * Math.cos(yaw) + lag), chase);
    const o = hold(c, s, yaw, lerp(-by(c, 0.36, lerp(0.15, 0.19, k), 0.23), -by(c, 0.16, 0.05, 0.08), chase), fov, after, Math.max(far, after), clamp((tall ? 6.5 : 5) / Math.max(0.4, c.landing ? c.landing.flight : 1), big ? 5.8 : 7.2, tall ? 14 : 11), v, { hy: big ? 0.75 : 0.45, keep: 5, most: Math.max(stand(fov, by(c, 0.095, 0.13)), after + 4), depth: lag });
    o.rush *= 1 - chase; return o;
  },
  // Behind the man with the ball: himself, and the first two who can stop him. High enough in the crowd to see the hole over his own men's helmets, low and
  // close as soon as the field opens. It looks into the cut before it happens, goes round whoever stands between, and falls back when nobody is left: then the end zone comes.
  run(c, s) {
    const G = glass(c), r = c.carrier || c.ball, d = c.runDir || c.dir, v = c.carrierV || ZERO, sp = Math.hypot(v.x, v.z), open = openField(c, s, r, d), fast = clamp01((sp - 2) / 7), free = open * fast, fov = by(c, 64, 46, 49) + fast * 7, t = Math.tan((s.fresh ? fov : s.fov) * DEG / 2);
    const turn = clamp(Math.atan2(v.x, Math.max(2.5, v.z * d + 2)) * (0.25 + 0.25 * open), -0.42, 0.42) * fast, head = d > 0 ? turn : Math.PI - turn, side = clamp((v.z * Math.sin(head) - v.x * Math.cos(head)) / 9, -1, 1); // how fast he runs to the right of the picture
    const alone = open > 0.75 && !c.rivals.length ? 1 : 0, gone = s.gone = s.fresh ? 0 : damp(s.gone || 0, alone, alone ? 1.1 : 3, s.dt); // nobody left before him: the camera falls back and lies down, and the end zone comes
    s.lean = s.fresh ? side : damp(s.lean || 0, side, 3, s.dt); const D = s.fresh ? stand(fov, by(c, 0.19, 0.30)) : s.dist, w = G.low, lies = c.over && r.y < 0.72, S = s.sight.round(c.men, r, head, D, s.fresh ? 3.4 : s.high, (w[1] - w[0]) * t * c.aspect * D, 0.5 + 0.5 * s.lean, s.fresh, lies ? 46 * DEG : by(c, 24, 16) * DEG, lies ? 0.4 : 1.2, lies ? 0.55 : 0.95); // (he lies there: round the pile to the side that is open)
    F.clear().man(r, w); company(c, s, r, G.high); return hold(c, s, head + S.turn, -lerp(lerp(by(c, 0.50, 0.32, 0.28), by(c, 0.27, 0.13, 0.15), free), by(c, 0.20, 0.10), gone), fov + 5 * gone, stand(fov, by(c, lerp(0.205, 0.18, free), lerp(0.33, 0.29, free)) * (1 - 0.16 * gone)), stand(fov, by(c, lerp(0.18, 0.155, free), lerp(0.285, 0.25, free)) * (1 - 0.16 * gone)), by(c, 7.6, 5.4, 6.2), v, { hx: S.side, hy: by(c, 0.8, 1, 0.9) });
  },
  // They took it from us and run at the camera: it goes back before them and never spins round. The runner, and the man who has to stop him.
  back(c, s) {
    const tall = c.aspect < 1.25, G = glass(c), r = c.carrier || c.ball, u = c.user || r, v = c.carrierV || ZERO, home = face(c.dir), yaw = s.yaw0 = s.yaw0 === undefined ? (Math.abs(wrap((s.from ?? home) - home)) < 0.9 ? s.from ?? home : home) : s.yaw0 + wrap(home - s.yaw0) * (1 - Math.exp(-0.8 * (s.dt || 0)));
    F.clear().man(u, G.low).man(r, tall ? G.high : OVER); company(c, s, u, G.high); return hold(c, s, yaw, -by(c, 0.46, 0.24, 0.33), by(c, 56, 42), by(c, 8.5, 9), by(c, 24, 22), 4.6, v, { keep: 4, hy: 0.5 });
  },
  // Nobody has it. The ball in the middle, and everybody who is after it.
  loose(c, s) {
    const G = glass(c), b = c.ball, u = c.user, yaw = s.yaw0 ??= s.from ?? face(c.dir); _h.x = b.x; _h.z = b.z; F.clear().man(_h, G.low); if (u) F.soft(_h, u, clamp01(9 / Math.max(1, Math.hypot(u.x - b.x, u.z - b.z))), G.high); company(c, s, _h, G.high);
    return hold(c, s, yaw, -by(c, 0.52, 0.27, 0.38), by(c, 54, 40), by(c, 7, 7.6), 13, 5, ZERO, { hy: 0.5 });
  },
  // Behind the defender. What he has to read is the backfield, so the lens is long and stands further off: he does not get in the
  // way, and the men he looks at are nearly as large as he is. Whoever he has to cover pulls the picture his way. The narrower the
  // picture, the straighter it looks past him at the ball: the lens stays on the line between the two, and until the ball is gone both tackles are in it.
  defense(c, s) {
    const G = glass(c), d = c.dir, u = c.user || (s.u0 ||= v3(c.ballX, 0, c.losZ + d * 6)), b = c.over && s.seen || c.landing || c.carrier || c.qb || c.ball, v = c.userV || ZERO, base = face(-d); if (!c.over) { const o = s.seen ||= v3(); o.x = b.x; o.z = b.z; } // after the whistle the picture stays where it happened
    const bx = b.x - u.x, bz = b.z - u.z, D = Math.hypot(bx, bz), duty = c.duty; let to = D > 0.5 ? Math.atan2(bx, bz) : base;
    if (duty) { const a = Math.atan2(duty.x - u.x, duty.z - u.z), e = wrap(a - to), k = by(c, 0.2, 0.45); if (Math.abs(e) < 1.6 && Math.hypot(duty.x - u.x, duty.z - u.z) > 1.5) to += clamp(e * k, -0.4, 0.4); }
    let off = wrap(to - base); if (c.over && s.dyaw !== undefined) off = s.dyaw; else if (!c.live) { const most = by(c, 1.3, 0.5); off = clamp(off * by(c, 0.96, 0.6), -most, most); } else if (c.landing) off = 0.85 * Math.sin(off); else if (Math.abs(off) < 0.9) off *= by(c, 0.96, 0.8); // (thrown over his head: the lens does not spin round with him, his thumb would be wrong. It goes back until he and the place are both in it)
    const was = s.dyaw ?? off, k = s.fresh ? 1 : 1 - Math.exp(-(c.live ? 3.2 : 4) * clamp01((D - 1.6) / 4) * s.dt); s.dyaw = s.fresh ? off : was + clamp(wrap(off - was) * k, -2 * s.dt, 2 * s.dt); const yaw = base + s.dyaw + beside(c, s, to, D), far = clamp((D - 4) / 16, 0, 1);
    F.clear().man(u, G.low).man(b, G.high); if (duty) F.soft(u, duty, 0.8, G.high); company(c, s, u, G.high); if (!c.over && (!c.carrier || !c.live || c.qb && c.carrier.x === c.qb.x)) for (const e of [-3.4, 3.4]) F.add(c.ballX + e, 1, c.losZ, G.high);
    return hold(c, s, yaw, -by(c, lerp(0.36, 0.27, far), 0.19, 0.27), by(c, 56, 40, 38), by(c, lerp(7.8, 8.6, far), lerp(8, 9.6, far), lerp(8, 10.5, far)), by(c, 10.4, 14, 17), by(c, 5, 4.6, 5), v, { hy: by(c, 1, 1, 0.8), most: 17 });
  },
  ...KICK_SHOTS,
  // His men run down under a kick. He is at the lower edge, the man they are after at the upper one; the field stays the way round it was.
  cover(c, s) {
    const G = glass(c), L = c.landing || c.ball, r = c.carrier || L, u = c.user || r, d = c.dir, v = c.userV || ZERO; F.clear().man(u, G.low).man(r, G.high); company(c, s, u, G.high);
    const turn = clamp(Math.atan2(r.x - u.x, Math.max(6, (r.z - u.z) * d)), -0.5, 0.5) * 0.8, to = Math.atan2(r.x - u.x, r.z - u.z); return hold(c, s, (d > 0 ? turn : Math.PI - turn) + beside(c, s, to, Math.hypot(r.x - u.x, r.z - u.z)), -by(c, 0.36, 0.18, 0.24), by(c, 56, 42), by(c, 8, 8.4), 17 + clamp((u.z - r.z) * d + 4, 0, 12), 5, v, { keep: 4, hy: 0.6 });
  },
  // broadcast: high on the sideline, travelling with the ball and leading it
  sideline(c, s) {
    const tall = TALL(c), r = c.carrier || c.ball, v = c.carrierV || ZERO, L = c.landing, z = clamp((L ? lerp(r.z, L.z, 0.55) : r.z) + c.dir * (c.carrier ? 2.5 : 4), -46, 46), x = L ? lerp(r.x, L.x, 0.5) : r.x;
    return out(-41 * s.side, 14.5, clamp(z, -44, 44), tall ? x * 0.9 : x * 0.55, 0.8, z, tall ? 38 : SHORT(c) ? 22 : 25, 3.2, 0, v.z * 0.6);
  },
  // the cable camera: above and behind, swings with the ball
  cable(c, s) {
    const tall = TALL(c), r = c.carrier || c.ball, d = c.runDir || c.dir, v = c.carrierV || ZERO, back = (tall ? 14 : 13) * s.zoom, x = lerp(c.ballX, r.x, 0.85), L = c.landing, z = L ? lerp(r.z, L.z, 0.6) : c.carrier ? r.z : c.losZ - c.dir * 2, X = L ? lerp(x, L.x, 0.6) : x;
    return out(X * 0.94, (tall ? 10.5 : 8.5) * s.zoom, z - d * back, X, 0.6, z + d * (tall ? 7 : 8), tall ? 64 : SHORT(c) ? 46 : 49, 4.5, v.x * 0.8, v.z);
  },
  // the title screen and the play call: slow, high, beautiful
  aerial(c, s) {
    const a = s.t * 0.045 + (s.seed || 0), r = 46;
    return out(Math.sin(a) * r * 0.8, 21 + Math.sin(s.t * 0.11) * 3, c.losZ * 0.3 + Math.cos(a) * r, 0, 3, c.losZ * 0.4, TALL(c) ? 58 : 40, 2);
  },
  huddle(c, s) { // between plays, drifting toward the line from behind the offense
    const z = c.nextZ ?? c.losZ, x = c.nextX ?? c.ballX, k = Math.min(20, s.t), d = c.nextDir ?? c.dir, a = 0.5 * s.side + k * 0.012, r = (SHORT(c) ? 14 : 10.5) - k * 0.06;
    return out(x + Math.sin(a) * r, 2.5 + k * 0.03, z - d * (7.5 + Math.cos(a) * r), x, 1.05, z - d * 6.6, TALL(c) ? 46 : 32, 2, 0, 0, 0.35);
  },
  // The whistle: over the heads of everybody who walks back, round to the side where nobody stands between, and a slow push in. Who is under there, who gets up.
  pile(c, s) {
    const G = glass(c), h = c.heroes[0] || c.ball, first = s.yaw0 === undefined, from = s.yaw0 ??= s.from ?? face(c.dir), pitch = -by(c, 0.44, 0.21, 0.32) - (TALL(c) ? 0.1 : 0), near = lerp(by(c, 8.8, 8.4), by(c, 6.6, 5.8), smooth(clamp01(s.t / 1.6))), yaw = inward(h.x, from, Math.cos(pitch) * near, GRASS);
    const S = s.sight.round(c.all || c.men, h, yaw, near, 0.5 - Math.sin(lies(h) ? -by(c, ...UP) : pitch) * near, 0, 0.5, first, 75 * DEG, 0.45, 0, GRASS); F.clear().man(h, G.open, lies(h)); if (c.heroes[1]) F.man(c.heroes[1], G.open, lies(c.heroes[1]));
    return hold(c, s, yaw + S.turn, pitch, by(c, 48, 37), near, 12, 4.4, ZERO, { hy: 0.5 });
  },
  // The stand behind the end he has reached: from the grass, up into the faces, sliding along them.
  stand(c, s) {
    const h = c.heroes[0] || c.ball, end = Math.sign(h.z || 1), side = s.side0 ??= Math.sign(h.x || 1), tall = TALL(c), x = clamp(h.x * 0.5, -10, 10) - side * (s.t * 1.1 - 1);
    return out(x, 2.3, end * 56.5, x + side * 3.4, tall ? 6.4 : 5.2, end * 70, tall ? 40 : BIG(c) ? 27 : 29, 60);
  },
  // One man, waist high, from the angle that was found free (s.look, see angles.js). Drifts a little, like a steady hand.
  hero(c, s) {
    const h = c.heroes[0] || c.ball, L = s.look || HERO, a = L.az + s.t * 0.05 * (L.drift || 1), r = L.r - Math.min(L.r * 0.14, s.t * 0.16), y = (h.y === undefined ? 1 : h.y) > 0.55 ? 1.42 : 0.55, v = c.heroV || ZERO;
    const A = s.stand ||= v3(h.x, 0, h.z); // the operator stands still and turns with the man
    return out(A.x + Math.sin(a) * r, L.h, A.z + Math.cos(a) * r, h.x, y, h.z, L.fov, 5, v.x, v.z, 0.75, L.sx || 0, L.sy || 0);
  },
  // Replay: the same, but the angle is chosen for the whole clip and the camera pans with the action.
  replay(c, s) {
    const h = c.heroes[0] || c.ball, L = s.look || HERO, V = c.heroV || ZERO, g = c.heroes[1], w = g ? 0.4 * (1 - smoothstep(TALL(c) ? 0.6 : 1.2, TALL(c) ? 1.5 : 2.6, Math.hypot(g.x - h.x, g.z - h.z))) : 0, x = w ? lerp(h.x, g.x, w) : h.x, z = w ? lerp(h.z, g.z, w) : h.z, a = L.az + (s.t - 1) * 0.06 * (L.drift || 1);
    if (L.fixed) return out(L.x, L.h, L.z, x, 1.0, z, L.lens ? clamp(L.lens / Math.max(6, Math.hypot(L.x - x, L.z - z)), 8, 60) : L.fov, 7, 0, 0, 0.5, L.sx || 0, L.sy || 0);
    return out(x + Math.sin(a) * L.r, L.h, z + Math.cos(a) * L.r, x, clamp((h.y || 1) * 0.6 + 0.45, 0.5, 1.6), z, L.fov, 7, V.x, V.z, L.r > 9 ? 0.15 : 0.5, L.sx || 0, L.sy || 0);
  },
  // replay angles that need no search, kept for the film room
  low(c, s) {
    const f = c.heroes[0] || c.ball; return out(clamp(f.x + 7.5 * s.side, -30, 30), 0.95, f.z + c.dir * 5.5, f.x, 1.05, f.z, TALL(c) ? 46 : 34, 4, 0, 0, 0.75);
  },
  high(c, s) {
    const f = c.heroes[0] || c.ball; return out(f.x * 0.7, 11, f.z - c.dir * 15, f.x, 0.6, f.z + c.dir * 2, TALL(c) ? 46 : 36, 3);
  },
  endzone(c, s) {
    const f = c.heroes[0] || c.ball, z = c.dir * (FIELD.END_Z + 9);
    return out(f.x * 0.45, 5.4, z, f.x, 1, f.z, clamp(560 / Math.max(14, Math.abs(z - f.z)), 9, 40) * (TALL(c) ? 1.7 : 1), 3.5, 0, 0, 0.6);
  },
  // the film room: the coaches' tape, all 22 men
  all22(c, s) {
    const tall = TALL(c);
    return out(c.ballX * 0.3, 30, c.losZ - c.dir * 27, tall ? (c.focus ? c.focus.x * 0.6 : 0) : 0, 0, c.losZ + c.dir * 8, tall ? 62 : 44, 2.4);
  },
  // Anywhere a scene wants it: s.path(t, ctx, out) does the work (src/app/show.js).
  scene(c, s) { return s.path ? s.path(s.t, c, out) : SHOTS.aerial(c, s); },
};
const PICK = {                                              // what the cards leave free
  tall: [-0.80, 0.80, -0.30, 0.50], near: [-0.80, 0.80, -0.54, 0.50],                                              // the cards are gone: the camera moves in until the snap
  mid: [-0.36, 0.36, -0.30, 0.50], midst: [-0.36, 0.36, -0.54, 0.50],                                              // the passer stays in the middle
  square: [-0.86, 0.86, -0.48, 0.66], nigh: [-0.86, 0.86, -0.66, 0.66], short: [-0.80, 0.80, -0.30, 0.47], wide: [-0.80, 0.80, -0.32, 0.74],
  back: [-0.86, 0.86, -0.66, 0.08],                                                                                // a back deep behind them is the nearest man, and no more than three eighths of the picture
};
const ALL = {                                               // the same for the whole line-up: while the cards lie there, and when they are gone
  tall: { cards: [-0.94, 0.94, -0.28, 0.50], open: [-0.94, 0.94, -0.46, 0.50] }, square: { cards: [-0.93, 0.93, -0.46, 0.66], open: [-0.93, 0.93, -0.58, 0.66] },
  wide: { cards: [-0.92, 0.92, -0.32, 0.74], open: [-0.92, 0.92, -0.62, 0.74] }, short: { cards: [-0.92, 0.92, -0.30, 0.47], open: [-0.92, 0.92, -0.50, 0.47] },
};
const behind = (b, q) => 0.16 * smooth(clamp01((1 - Math.abs(b.x - q.x)) / 0.5)) * smooth(clamp01((Math.abs(b.z - q.z) - 1) / 1.8)); // a back straight behind the quarterback: a step to the side, and both are seen
const lies = (m) => clamp((m.y ?? 1) * 2, 0.9, 1.9); // how high he reaches now: a man on the ground is no two metres tall
const ZERO = { x: 0, z: 0 }, _h = { x: 0, z: 0 }, AIR = [-0.62, 0.50, -0.62, 0.40], OVER = [-0.80, 0.56, -0.40, 0.47], HERO = { az: 0.6, r: 5.8, h: 1.25, fov: 34 };
export const SHOT_NAMES = Object.keys(SHOTS);

// One number that follows another with weight: critically damped. exact 1: it knows how fast its target moves and stays on it.
// exact 0: it trails a fast man by 2 v / w, about two metres at a sprint. The playing cameras are set up with that trail: it is what makes speed felt.
class Follow {
  constructor(x = 0) { this.x = x; this.v = 0; this.goal = x; this.g = 0; }
  set(x, v = 0) { this.x = x; this.v = v; this.goal = x; this.g = v; }
  to(target, w, dt, vt = 0, exact = 0) { const e = this.x + vt * dt * exact - target, u = this.v - vt, k = (u + w * e) * dt, f = Math.exp(-w * dt); this.x = target + (e + k) * f; this.v = vt + (u - w * k) * f; return this.x; }
  /** After a goal that moves by itself. Its speed is read from its own steps; a step faster than most is another man, not speed. */
  after(goal, w, dt, most) { const d = (goal - this.goal) / dt; if (Math.abs(d) < most) this.g += (d - this.g) * (1 - Math.exp(-9 * dt)); this.goal = goal; return this.to(goal, w, dt, this.g, 1); }
}

export class Director {
  constructor(camera) {
    this.cam = camera; this.shot = 'aerial'; this.s = { t: 0, dt: 0, fresh: true, side: 1, seed: 0, zoom: 1, look: null, path: null, slideX: 0, slideY: 0, soft: new Float32Array(22), sight: new Sight(64), dist: 9, high: 3.5 };
    this.p = v3(0, 20, -50); this.t = v3(); this.spot = v3(); this.fov = 45; this.dof = 0; this.trauma = 0; this.punch = 0; this.squeeze = 0; this.lean = 0; this.way = null; this.shakeScale = 1; this.free = null; this.clock = 0; this.cuts = 0; this.seen = []; this.s.rig = this;
    this.f = { x: new Follow(), y: new Follow(), z: new Follow(), yaw: new Follow(), pitch: new Follow(-0.2), dist: new Follow(20), fov: new Follow(45), sx: new Follow(), sy: new Follow() };
  }
  /** Change shot. cut = jump there this frame, else glide. look = an angle from angles.js, path = a move for 'scene'. */
  go(shot, { cut = false, side = this.s.side, seed = 0, force = false, look = null, path = null } = {}) {
    if (this.shot === shot && !force) return;
    const s = this.s; this.shot = shot; s.t = 0; s.fresh = cut; s.side = side; s.seed = seed; s.look = look; s.path = path; s.open = undefined; s.gone = 0; s.past = 0; s.beside = 0; s.to0 = undefined; s.dyaw = undefined; s.yaw0 = undefined; s.side0 = undefined; s.stand = null; s.from = this.yaw; if (shot !== 'pass') s.swing = undefined;
    if (cut) this.cuts++;
  }
  /** Impulse in newton seconds: a big tackle is around 400 to 900. Shakes only: the push along the force is src/app/impact.js's. */
  hit(impulse, dist) { this.trauma = Math.min(1, this.trauma + clamp01((impulse - 180) / 900) * clamp01(1.4 - dist / 40)); }
  /** A short push into the picture: he has it. k 0..1 */
  push(k) { this.punch = Math.max(this.punch, k); }
  /** In a curve the camera leans like a man on a motorcycle: with the sideways force on whoever it follows, never more than three degrees. */
  roll(dt, v, cut) {
    const sp = v ? Math.hypot(v.x, v.z) : 0, a = sp > 2.5 ? Math.atan2(v.x, v.z) : null, w = a !== null && this.way !== null && !cut ? clamp(wrap(a - this.way) / dt, -4, 4) : 0; this.way = a;
    return this.lean = cut ? 0 : damp(this.lean, clamp(sp * w * 0.0062, -0.052, 0.052) * Math.min(1, this.shakeScale), 4.5, dt);
  }

  update(dt, ctx) {
    const s = this.s, f = this.f, cut = s.fresh; s.t += dt; s.dt = dt; s.fov = f.fov.x; s.dist = f.dist.x; s.high = this.p.y; this.clock += dt;
    let W; if (this.free) { const q = this.free; W = out(q.p.x, q.p.y, q.p.z, q.t.x, q.t.y, q.t.z, q.fov, q.tau ? 1 / q.tau : 60); } else W = SHOTS[this.shot](ctx, s);
    if (!ctx.live && !this.free && Math.hypot(W.t.x - this.spot.x, W.t.z - this.spot.z) > 9) { s.fresh = true; this.cuts++; } this.spot.x = W.t.x; this.spot.z = W.t.z; // between two plays everybody is put somewhere else: that is a cut, not a flight
    keepIn(W.p, W.on ? 0.7 : 0); const wx = (W.sx || 0) + s.slideX, wy = (W.sy || 0) + s.slideY; // never written back: a shot may hand out the same object every time
    const dx = W.t.x - W.p.x, dy = W.t.y - W.p.y, dz = W.t.z - W.p.z, flat = Math.hypot(dx, dz), dist = Math.hypot(flat, dy), yaw = Math.atan2(dx, dz), pitch = Math.atan2(dy, flat);
    if (s.fresh) this.dof = W.dof || 0; // a new picture is sharp at once
    if (s.fresh) { f.x.set(W.t.x, W.vx); f.y.set(W.t.y); f.z.set(W.t.z, W.vz); f.yaw.set(yaw); f.pitch.set(pitch); f.dist.set(dist); f.fov.set(W.fov); f.sx.set(wx); f.sy.set(wy); s.fresh = false; } else if (dt > 0) {
      // a new shot takes hold gently: the crane has to get moving first
      const rush = W.rush || 0, w = W.w * lerp(this.shot === 'air' ? 0.8 : 0.6, 1, Math.max(clamp01(s.t / 0.7), rush)) * (1 + 1.4 * rush), now = f.yaw.x, on = this.shot === 'replay' || this.shot === 'hero' ? 1 : 0;
      if (W.on) { f.x.after(W.t.x, w, dt, 16); f.z.after(W.t.z, w, dt, 16); f.yaw.after(now + wrap(yaw - now), w * 0.72, dt, 2.5); f.dist.after(dist, w * 0.72, dt, 12); }
      else { f.x.to(W.t.x, w, dt, W.vx, on); f.z.to(W.t.z, w, dt, W.vz, on); f.yaw.to(now + wrap(yaw - now), w * 0.72, dt); f.dist.to(dist, w * 0.72, dt); f.x.goal = W.t.x; f.z.goal = W.t.z; f.yaw.goal = yaw; f.dist.goal = dist; f.x.g = f.x.v; f.z.g = f.z.v; f.yaw.g = f.dist.g = 0; }
      f.y.to(W.t.y, w * 0.8, dt); f.pitch.to(pitch, w * 0.72, dt); f.fov.to(W.fov, 3, dt); f.sx.to(wx, 5, dt); f.sy.to(wy, 5, dt);
    }
    const c0 = Math.cos(f.pitch.x), D = f.dist.x, t = this.t, p = this.p; t.x = f.x.x; t.y = f.y.x; t.z = f.z.x; this.punch = cut ? 0 : Math.max(0, this.punch - dt * 2.2); this.squeeze = cut ? 0 : damp(this.squeeze, smooth(this.punch), 15, dt); this.fov = f.fov.x * (1 - 0.13 * this.squeeze * Math.min(1, this.shakeScale));
    p.x = t.x - Math.sin(f.yaw.x) * c0 * D; p.z = t.z - Math.cos(f.yaw.x) * c0 * D; p.y = Math.max(0.35, t.y - Math.sin(f.pitch.x) * D); keepIn(p, W.on ? 0.7 : 0);
    this.dof = damp(this.dof, W.dof || 0, 5, dt);
    this.trauma = Math.max(0, this.trauma - dt * 1.7);
    const k = this.trauma * this.trauma * this.shakeScale, c = this.cam, n = this.clock * 26, q = this.clock, by = W.on ? this.shakeScale * D * 0.0011 : 0; // by: nobody holds a camera quite still
    t.x += by * Math.cos(f.yaw.x) * (Math.sin(q * 2.3) + 0.6 * Math.sin(q * 5.1 + 1)); t.y += by * (Math.sin(q * 2.9 + 2) + 0.6 * Math.sin(q * 6.1)); t.z -= by * Math.sin(f.yaw.x) * (Math.sin(q * 2.3) + 0.6 * Math.sin(q * 5.1 + 1));
    c.position.set(p.x + k * 0.16 * Math.sin(n * 1.1), p.y + k * 0.14 * Math.sin(n * 1.37 + 2), p.z + k * 0.1 * Math.sin(n * 0.9 + 4));
    c.lookAt(t.x, t.y, t.z);
    const lean = dt > 0 ? this.roll(dt, this.shot === 'run' ? ctx.carrierV : null, cut) : this.lean; if (k > 0 || Math.abs(lean) > 1e-4) c.rotateZ(lean + k * 0.02 * Math.sin(n * 1.21 + 1));
    const sx = f.sx.x, sy = f.sy.x;
    if (Math.abs(c.fov - this.fov) > 1e-3 || c.aspect !== ctx.aspect || this.lx !== sx || this.ly !== sy) { // the lens slides so that the man stands where the picture is free
      this.lx = sx; this.ly = sy; c.fov = this.fov; c.aspect = ctx.aspect;
      if (Math.abs(sx) + Math.abs(sy) > 1e-3) c.setViewOffset(1000 * ctx.aspect, 1000, -sx * 500 * ctx.aspect, sy * 500, 1000 * ctx.aspect, 1000); else if (c.view) c.clearViewOffset(); else c.updateProjectionMatrix(); // (three sets the aspect from the offset, so it has to be a true one)
    }
    c.updateMatrixWorld();
    const see = this.seen, line = this.shot === 'line', near = this.shot === 'hero' && s.look?.gone; see.length = 0;
    if ((this.shot === 'pile' || near) && ctx.heroes[0]) see.push(ctx.heroes[0]); // the whistle has gone: nobody else has a right to stand in the lens, not even his own man
    else if (W.on) { if (ctx.carrier) see.push(ctx.carrier); if (ctx.user) see.push(line && s.side > 0 && ctx.deep || ctx.user); if (ctx.target && !ctx.carrier) see.push(ctx.target); }
    s.sight.update(dt, (W.on || near) && see.length > 0, ctx.over || line || near, p, f.yaw.x, see, ctx.all || ctx.men || see, cut, near, ctx.over && !line && !near); // (at the line everybody is whole while he chooses: only who fills the glass goes)
  }
  /** How far each man lets the light through, because he stands in front of the one who matters: 0 solid .. 1 gone. */
  get veil() { return this.s.sight.veil; }
  /** Heading the camera looks along, for camera-relative sticks. */
  get yaw() { return Math.atan2(this.t.x - this.p.x, this.t.z - this.p.z); }
  get focusDist() { return Math.hypot(this.t.x - this.p.x, this.t.y - this.p.y, this.t.z - this.p.z); }
}

/** The stands start behind the wall: below the first rows a camera has to stay inside it. */
function keepIn(p, lift = 0) {
  if (insideWall(p.x, p.z, 0.8) || p.y > 9) return; let a = 0, b = 1; const x = p.x, z = p.z;
  for (let i = 0; i < 12; i++) { const m = (a + b) / 2; if (insideWall(x * m, z * m, 0.8)) a = m; else b = m; } p.x = x * a; p.z = z * a; p.y += lift * Math.hypot(x - p.x, z - p.z); // (behind a man at the wall the lens goes up instead)
}
