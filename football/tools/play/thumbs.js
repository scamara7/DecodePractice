// Three people with a phone in their hands, or with a keyboard, made of code. They see what is on the glass a moment late, have two
// thumbs, and everything they do goes through the real input code (glass.js): a stick, taps on the men, swipes; or the keys for them.
//   beginner   throws to the first man whose badge is green, then runs straight ahead. Never does a move.
//   average    waits a little, takes the better man by colour and depth, runs where the grass is. Does a move now and then, early or late.
//   expert     sees who will be open and throws on the break and in front of him, follows his blocks, does the right move when the
//              tackler has committed.
// first: seconds before he has found his way among the men. sure: how open one has to look. eye: how wrong he is about it.
import { El } from './glass.js';
import { openness } from '../../src/football/ai/qb.js';
import { speedOf } from '../../src/sim/player.js';
import { clamp, hypot2 } from '../../src/core/math.js';
import { hands } from '../../src/input/bindings.js';

export const KINDS = {
  beginner: { react: 0.46, first: 1.5, sure: 0.60, eye: 0.22, late: 3.4, lanes: 0, moves: 0, off: 0 },
  average: { react: 0.36, first: 1.15, sure: 0.58, eye: 0.16, late: 3.5, lanes: 0.35, moves: 0.55, off: 0.17 },
  expert: { react: 0.27, first: 0.95, sure: 0.60, eye: 0.15, late: 3.7, lanes: 0.14, moves: 0.95, off: 0.045 },
};
const MAN = ['KeyJ', 'KeyI', 'KeyL', 'KeyK', 'KeyO'], MOVE = { left: 'KeyJ', right: 'KeyL', up: 'KeyI', down: 'KeyK' };
const FAN = [0, 0.2, -0.2, 0.4, -0.4, 0.62, -0.62, 0.86, -0.86, 1.12, -1.12, 1.4, -1.4], R = 49.6; // of the drawn stick, px

/** colourOf: what colours the badges (src/app/hud.js). The expert would not need it. keys: the same person at a keyboard. */
export function createThumbs(G, sim, kind, rnd, colourOf, keys = false) {
  const K = KINDS[kind], todo = [], badge = new Map(), whose = new Map(), play = sim.play; let dir = play.dir, t = 0, plan = null, stick = null, way = null, wayAt = -1, moved = -1, id = 10; const did = { taps: 0, moves: 0 };
  const later = (s, f) => todo.push({ at: t + s, f }), noise = () => (rnd() + rnd() + rnd() - 1.5) / 0.87; // about one either way
  /** A direction on the field, for the left thumb; the picture looks the way the offense goes. */
  const down = new Set(), hold = (code, on) => { if (on !== down.has(code)) { if (on) down.add(code); else down.delete(code); G.key(on ? 'keydown' : 'keyup', code); } }, ways = (x, y) => { hold('KeyW', y > 0.38); hold('KeyS', y < -0.38); hold('KeyA', x < -0.38); hold('KeyD', x > 0.38); }, press = (code, s = 0.08) => { hold(code, true); later(s, () => hold(code, false)); };
  function steer(x, z, how = 1) { const up = z * dir, right = -x * dir, m = Math.hypot(up, right) || 1; if (keys) { ways(right / m, up / m); return; } if (stick === null) { stick = 1; G.touch('pointerdown', 1, 80, 700); } G.touch('pointermove', 1, 80 + right / m * R * how, 700 - up / m * R * how); }
  let aim = [0, 0]; const letGo = () => { if (keys) ways(...aim); if (stick !== null) { G.touch('pointerup', 1, 80, 700); stick = null; } };
  /** A finger on a man's badge: held so long, pulled aside so far (px). */
  function tap(man, long = 0.08, px = 0, py = 0) {
    const el = badge.get(man); if (!el) return; const n = id++; did.taps++; if (keys) { press(MAN[el.dataset.man - 1], Math.max(long, px || py ? 0.12 : 0)); if (px || py) { const l = Math.hypot(px, py); aim = [px / l, -py / l]; later(0.14, () => { aim = [0, 0]; }); } return; } G.touch('pointerdown', n, el.at.x, el.at.y, el); if (px || py) later(0.05, () => G.touch('pointermove', n, el.at.x + px, el.at.y + py)); later(Math.max(long, px || py ? 0.12 : 0), () => G.touch('pointerup', n, el.at.x + px, el.at.y + py));
  }
  const DIR = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] };
  function swipe(d) { const n = id++, [x, y] = DIR[d]; did.moves++; if (keys) { press(MOVE[d]); return; } G.touch('pointerdown', n, 310, 620); for (let k = 1; k <= 3; k++) later(k / 60, () => G.touch('pointermove', n, 310 + x * 13 * k, 620 + y * 13 * k)); later(0.07, () => G.touch('pointerup', n, 310 + x * 40, 620 + y * 40)); }
  function twice() { did.moves++; if (keys) { press('KeyU'); return; } for (const s of [0, 0.1]) later(s, () => { const n = id++; G.touch('pointerdown', n, 310, 620); later(0.045, () => G.touch('pointerup', n, 310, 620)); }); }
  function rest() { const n = id++; did.moves++; if (keys) { press('KeyO', 0.3); return; } G.touch('pointerdown', n, 310, 620); later(0.6, () => G.touch('pointerup', n, 310, 620)); }

  /** Where the badges are: over the men, whoever is out of the picture at its edge. */
  function pins() {
    const q = sim.players[play.qb]; G.root.kids = [];
    for (const e of sim.offense()) { if (!play.reads.includes(e.id)) continue; let el = badge.get(e.id); if (!el) badge.set(e.id, el = new El({ look: String(e.id) }, { x: 0, y: 0, r: 25 })); const dep = 13 + (e.p.z - q.p.z) * dir; el.at.x = clamp(195 - (e.p.x - q.p.x) * dir / Math.max(4, dep) * 420, 30, 360); el.at.y = clamp(560 - dep * 9, 190, 520); G.root.kids.push(el); }
    if (!play.snapped || !whose.size) for (const [i, k] of hands(play.reads.map((i) => ({ id: i, u: -sim.players[i].p.x * dir, back: sim.players[i].slot === 'RB' })), whose)) badge.get(i).dataset.man = String(k);
  }
  const wrong = new Map(), ring = new Map(), SAYS = { yes: 0.85, some: 0.5, no: 0.15 };
  const see = (e) => { if (!wrong.has(e.id)) wrong.set(e.id, noise() * K.eye); if (kind !== 'expert') ring.set(e.id, colourOf(sim, e, ring.get(e.id))); return (kind === 'expert' ? openness(sim, sim.players[play.qb], e).p : SAYS[ring.get(e.id)]) + wrong.get(e.id); };

  function pocket(q) {
    if (plan || play.throwing) return; const T = play.t; if (T < K.first) return; const men = play.reads.map((i) => sim.players[i]).filter((e) => e.state === 'up' && !e.engaged); if (!men.length) return;
    let best = null, v = -9; for (const e of men) { const o = see(e), deep = (e.p.z - play.losZ) * dir, w = kind === 'beginner' ? (o > K.sure ? 2 - play.reads.indexOf(e.id) * 0.1 : o) : o + clamp(deep, 0, 25) * (kind === 'expert' ? 0.016 : 0.008); if (w > v) { v = w; best = e; best.o = o; } }
    const hot = (play.pressure || 0) > 0.75 && T > 1.2, sure = best.o > K.sure - Math.max(0, T - 2.2) * 0.15;
    if (sure || T > K.late || hot && best.o > 0.3) {
      plan = 'throw'; const m = best.id, deep = Math.hypot(best.p.x - q.p.x, best.p.z - q.p.z);
      later(K.react, () => {
        if (kind === 'beginner') return tap(m, 0.06 + 0.06 * rnd()); if (kind === 'average') return tap(m, rnd() < 0.25 ? 0.42 : 0.09);
        // he pulls him away from the nearest man, in the way he is running already
        const e = sim.players[m]; let d = null, D = 99; for (const x of sim.defense()) { const l = hypot2(x.p.x - e.p.x, x.p.z - e.p.z); if (l < D) { D = l; d = x; } } const ax = e.p.x - d.p.x, az = e.p.z - d.p.z, l = Math.hypot(ax, az) || 1;
        if (D < 2.6 && best.o < 0.8 && deep > 6) tap(m, 0.14, -ax / l * dir * 24, -az / l * dir * 24); else tap(m, deep > 11 && deep < 24 && D < 3.5 ? 0.36 : 0.08);
      });
    } else if (kind !== 'beginner' && (hot || T > K.late - 0.4)) { plan = 'run'; }
  }

  /** The lane that lets him go furthest before a free man gets there. */
  function lane(e) {
    let best = 0, v = -99; for (const h of FAN) {
      const x = Math.sin(h), z = Math.cos(h) * dir, s = 7.8; let far = 2.4;
      for (const d of sim.players) { if (d.team === e.team || !d.onField || d.state !== 'up') continue; const px = d.p.x + d.v.x * 0.2 - e.p.x, pz = d.p.z + d.v.z * 0.2 - e.p.z; for (let T = 0.15; T < far; T += 0.15) { const D = hypot2(px - x * s * T, pz - z * s * T) - (d.engaged ? 1.2 : 1.0 + 6.8 * Math.max(0, T - 0.3)); if (D < 0) { far = T; break; } } }
      const edge = Math.abs(e.p.x + x * s * far) > 24 ? 3 : 0, w = far * s * Math.cos(h) - Math.abs(h) * 1.1 - edge; if (w > v) { v = w; best = h; }
    }
    return best;
  }
  /** The man who comes: how long until he is there, and from where, seen from the runner (0 = straight ahead, + left). */
  function threat(e) {
    let T = 9, who = null, ang = 0; const s = speedOf(e), hx = s > 1 ? e.v.x / s : 0, hz = s > 1 ? e.v.z / s : dir;
    for (const d of sim.players) { if (d.team === e.team || !d.onField || d.state !== 'up' || d.engaged) continue; const x = d.p.x - e.p.x, z = d.p.z - e.p.z, D = Math.hypot(x, z) || 1, c = -((d.v.x - e.v.x) * x + (d.v.z - e.v.z) * z) / D; if (D > 7 || c < 1.5) continue; const q = Math.max(0, D - 1.25) / c; if (q < T) { T = q; who = d; ang = Math.atan2(x * hz - z * hx, x * hx + z * hz); } }
    return who ? { T, who, ang } : null;
  }
  function run(e) {
    if (!K.lanes) { steer(0, dir); return; }
    if (t - wayAt > K.lanes) { wayAt = t; const h = lane(e); later(K.react * 0.6, () => { way = h; }); } if (way !== null) steer(Math.sin(way), Math.cos(way) * dir); else steer(0, dir);
    if (t < moved) return; const A = threat(e); if (!A || A.T > 0.34 + (plan?.err || 0) || Math.abs(A.ang) > 1.9) return; moved = t + 0.75; const next = noise() * K.off; plan = { err: next }; if (rnd() > K.moves) return;
    const side = Math.abs(A.ang), mass = e.mass - A.who.mass, clear = (h) => { const x = Math.sin(h), z = Math.cos(h) * dir; let D = 9; for (const d of sim.players) if (d.team !== e.team && d.onField && d !== A.who && d.state === 'up') D = Math.min(D, hypot2(d.p.x - e.p.x - x * 3.5, d.p.z - e.p.z - z * 3.5)); return D; };
    if (kind === 'average') { const r = rnd(); if (r < 0.5) swipe(A.ang > 0 ? 'right' : 'left'); else if (r < 0.7) swipe('down'); else if (r < 0.85) twice(); else rest(); return; }
    if (side > 0.75) { if (side < 1.7) rest(); return; }                          // from the side: the arm
    if (mass > 6 && clear(0) > 3) { swipe('down'); return; } const l = clear(0.8 * dir), r = clear(-0.8 * dir); if (l < 1.5 && r < 1.5) { swipe('down'); return; } swipe(Math.abs(l - r) > 1 ? (l > r ? 'left' : 'right') : A.ang * dir > 0 ? 'right' : 'left');
  }

  return {
    did,
    /** Once a tick, before the input is read. mode: what the interface would show him. */
    tick(dt, mode) {
      t += dt; for (let i = todo.length - 1; i >= 0; i--) if (todo[i].at <= t + 1e-6) todo.splice(i, 1)[0].f(); pins(); const q = sim.players[play.qb], c = sim.carrier();
      if (mode === 'pass') { if (plan === 'run') steer(0, dir); else { letGo(); if (c === q) pocket(q); } } else if (mode === 'run' && c && (c.ai.runner || c.team !== play.offTeam)) { dir = c.team === play.offTeam ? play.dir : -play.dir; if (plan === 'throw' || plan === 'run') plan = null; run(c); } // or he brings a kick back else if (mode !== 'run') letGo();
    },
    end() { letGo(); for (const x of todo.splice(0)) x.f(); },
  };
}
