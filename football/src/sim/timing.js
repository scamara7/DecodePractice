// The right moment. A move beats nobody by itself. It beats a man who has just thrown his weight at the place where the runner was
// going to be, because he has to obey his own legs like everybody else. Who waits for that gets past him; who moves too early has
// only slowed himself down; and a man who has seen the same move twice in a row is ready for the third.
//
// This grades a move the player has asked for and fools the one man it was meant for. What is left of that man's tackle is worked
// out where the bodies meet (tackle.js), which asks lost().
//
//   d.fooled   { by, move, grade 1 good | 2 just right, exact 0..1 how near to the middle of the moment, till }     on the defender
//   e.mv.gain  how much of his speed the move leaves him, 1 = what it usually costs
//   beat   { by, on, move, t, sweet, fell, runner: true }   he is past him (blocks.js: the same for a rusher who beats a blocker)
//   timing { by, on, move, how: 'early' | 'late' | 'read' }  nobody was fooled, and why; also for a big hit that found nobody
//   lunge.full, lunge.blind    the big hit of a defender (launch): it was the right moment; it was too early, and he follows nobody any more
//   d.ai.sure                  until then a tackle the player has asked for in time holds better
//   d.ai.wary                  until then he falls for nothing, and is ready for the arm, the spin and the pads (tackle.js)
import { startAct, setState } from './player.js';
import { runnerMove } from './moves.js';
import { balanceOf, footing, COM_Y } from './balance.js';
import { nameDodge } from './impact.js';
import { G } from '../core/units.js';
import { clamp, hypot2 } from '../core/math.js';

const PADS = 0.62;                // spine to spine when they touch (tackle.js)
/** Seconds before they would meet: later than the first is too late, between the middle two it is just right, before the last too early. */
const WINDOW = { juke: [0.07, 0.14, 0.34, 0.45], spin: [0.03, 0.09, 0.30, 0.41], stiffarm: [0.03, 0.10, 0.36, 0.55], truck: [0.02, 0.07, 0.28, 0.42], hurdle: [0.21, 0.24, 0.46, 0.56] };
const EASY = { rookie: 1.45, pro: 1, real: 0.88 }; // how much wider that is
const SAME = { jumpcut: 'juke', deadleg: 'juke' };
const WARY = 0.7;                 // seconds, from Pro on: whoever has seen a move too early falls for nothing so long, and so long the runner has no second one worth its name. Hammering the button beats nobody, one look and one press do

const A = { on: null, t: 9, ahead: 0, D: 0 };
/** The free man who will be at him first, as they run now: { on, t seconds, ahead 1 in front .. -1 behind, D metres }, or null. */
export function threat(sim, e) {
  const s = hypot2(e.v.x, e.v.z), way = e.team === sim.play.offTeam ? sim.play.dir : -sim.play.dir, fx = s > 1 ? e.v.x / s : 0, fz = s > 1 ? e.v.z / s : way; A.on = null; A.t = 1.2;
  for (const d of sim.players) {
    if (d.team === e.team || !d.onField || d.state !== 'up' || d.engaged || d.body || d.hold || (d.ai.missUntil ?? 0) > sim.t) continue;
    const x = d.p.x - e.p.x, z = d.p.z - e.p.z, D = hypot2(x, z); if (D > 10) continue;
    const near = -((d.v.x - e.v.x) * x + (d.v.z - e.v.z) * z) / (D || 1); if (near < 1.2) continue;
    const t = Math.max(0, D - PADS) / near; if (t < A.t) { A.t = t; A.on = d; A.D = D; A.ahead = (x * fx + z * fz) / (D || 1); }
  }
  return A.on ? A : null;
}
/** Is it this kind of man, in this kind of place? A juke is for somebody in front, a hurdle for somebody who goes low: the lighter man does. */
const fits = (kind, e, a) => (kind === 'juke' ? a.ahead > 0.15 : kind === 'spin' ? a.ahead > -0.1 : kind === 'truck' ? a.ahead > 0.5 : kind === 'hurdle' ? a.ahead > 0.5 && a.on.mass < e.mass + 5 : a.ahead > -0.6);
const width = (sim) => EASY[sim.settings.difficulty] ?? 1;

/** Is this the moment for that move? It says so as much earlier as a thumb needs to answer. For the arrow that lights up on the easier levels. */
export function ripe(sim, e, move) {
  if (move === 'hitstick') return meet(sim, e, true, HIT[0] * width(sim) + 0.18) < 9 ? 1 : 0; const kind = SAME[move] || move, W = WINDOW[kind], a = W && threat(sim, e); if (!a || !fits(kind, e, a)) return 0; const k = width(sim); return a.t < W[2] * k + 0.1 && a.t > W[0] / k ? 1 : 0;
}

/** What the player's runners have shown lately: the last move and how often in a row, when one was wasted; was: the same before the newest one, for takeBack. */
export const moveLog = () => ({ key: '', n: 0, bad: -9, was: { key: '', n: 0, bad: -9, on: null, wary: 0 } });
/** The runner has just started a move that the player asked for. */
export function judge(sim, e) {
  const mv = e.mv, kind = SAME[mv.name] || mv.name, W = WINDOW[kind]; if (!W) return; const a = threat(sim, e), k = width(sim), L = sim.moveLog || (sim.moveLog = moveLog()), B = L.was;
  B.key = L.key; B.n = L.n; B.bad = L.bad; B.on = a && a.on; B.wary = a ? a.on.ai.wary || 0 : 0;
  if (!a) { mv.gain = 1.2; return; }                              // a move for nobody: it fools nobody, and with nobody to sell it to he hardly slows down for it
  const key = kind === 'juke' ? `juke${mv.side}` : kind; L.n = L.key === key ? L.n + 1 : 1; L.key = key;
  const how = a.t > W[3] * k ? 'early' : a.t < W[0] / k ? 'late' : L.n > 2 || sim.t - L.bad < WARY || a.on.ai.wary > sim.t ? 'read' : fits(kind, e, a) ? '' : 'wrong'; if (k <= 1 && how && how !== 'late') { a.on.ai.wary = sim.t + WARY; L.bad = sim.t; }
  if (how) { if (how !== 'late') mv.gain = 0.88; if (how !== 'wrong') sim.emit('timing', { by: e.id, on: a.on.id, move: kind, how }); return; }
  const grade = a.t <= W[2] * k && a.t >= W[1] / k ? 2 : 1, d = a.on; mv.gain = grade > 1 ? 1.06 : 1; const lo = W[1] / k, hi = W[2] * k; d.fooled = { by: e.id, move: kind, grade, exact: 1 - Math.min(1, Math.abs(2 * a.t - lo - hi) / (hi - lo)), till: sim.t + a.t + 0.6 }; if (kind === 'juke' || kind === 'spin' || kind === 'hurdle') bite(sim, e, d, a, kind);
}
/** He has thought better of it: the move he began a moment ago does not count, and whoever saw it has seen nothing yet. */
export function takeBack(sim) { const L = sim.moveLog, B = L && L.was; if (!B) return; L.key = B.key; L.n = B.n; L.bad = B.bad; if (B.on) B.on.ai.wary = B.wary; B.on = null; }
/** He throws himself at it now: at the way the runner was on, and at the first step of a cut, which is a lie. For a hurdle he goes low. */
function bite(sim, e, d, a, kind) {
  const mv = e.mv, low = kind === 'hurdle', T = clamp(a.t, 0.12, 0.45), lie = kind === 'juke' ? 0.55 : kind === 'spin' ? 0.2 : 0, x = e.p.x + e.v.x * T - mv.lx * lie - d.p.x, z = e.p.z + e.v.z * T - mv.lz * lie - d.p.z, l = hypot2(x, z) || 1;
  d.lunge = { t: 0, on: e.id, x: x / l, z: z / l, s: Math.min(Math.max(hypot2(d.v.x, d.v.z), 2.4) + (low ? 0.9 : 0.4), d.ph.vmax + 0.6), style: low ? 'dive' : 'wrap', legs: false, best: a.D, dur: T + 0.22 };
  d.tackle = null; startAct(d, low ? 'tackleDive' : 'tackle', low ? 0.85 : 0.6); if (low) { d.v.y = 1.1; d.p.y = 0.001; setState(d, 'air'); }
}

/** Seconds before they would meet: up to the first the big hit is right, up to the second he throws himself all the same and has to guess. */
const HIT = [0.25, 0.55], M = { x: 0, z: 0, s: 0, D: 0 };
/**
 * In how many seconds would this defender be at the man with the ball, if he throws himself now and the runner stays as he is? He
 * knows that his own weight takes a tenth of a second to turn. 9: not within so many seconds, or there is nobody. M: along which way.
 */
function meet(sim, d, big, within) {
  const c = sim.carrier(); if (!c || c.team === d.team || c.body || d.body || d.lunge || d.hold || d.engaged || d.state !== 'up' || d.p.y > 0 || (d.ai.missUntil ?? 0) > sim.t) return 9;
  const x = c.p.x - d.p.x, z = c.p.z - d.p.z; M.D = hypot2(x, z); if (M.D > 7) return 9; M.s = Math.min(Math.max(hypot2(d.v.x, d.v.z), 2.4) + (big ? 2 : 0.6), d.ph.vmax + (big ? 1.2 : 0.6));
  for (let T = 0.02; T <= within; T += 0.02) { const own = (1 - Math.exp(-9 * T)) / 9, X = x + c.v.x * T - d.v.x * own, Z = z + c.v.z * T - d.v.z * own, l = hypot2(X, Z) || 1; if (l - PADS <= M.s * (T - own)) { M.x = X / l; M.z = Z / l; return T; } }
  return 9;
}
/**
 * A defender the player steers throws himself at the runner. The big hit is everything he has along one line, two metres a second
 * faster than he came. At the right moment nobody forgets it. Too early he only knows where the runner was going, and whoever hits
 * nothing but air lies on the grass (tackle.js). within: only if they meet that soon. false: he cannot, or not yet.
 */
export function launch(sim, d, big = false, within = HIT[1]) {
  const L = d.lunge; if (big && L && L.style === 'wrap' && L.t < 0.2 && !L.legs && !slipped(sim, d, sim.players[L.on])) { L.style = 'hit'; L.full = true; L.s += 1.4; startAct(d, 'hitstick', 0.6); return true; } // his arms were on their way already: now the rest of him is
  const T = meet(sim, d, big, within); if (T > within) return false; const full = big && T <= HIT[0] * width(sim);
  const c = sim.carrier(); d.lunge = { t: 0, on: c.id, x: M.x, z: M.z, s: M.s, style: big ? 'hit' : 'wrap', legs: false, best: M.D, dur: T + 0.2, blind: big && !full, full }; d.tackle = null; d.padLevel = Math.max(d.padLevel ?? 0.3, 0.8); startAct(d, big ? 'hitstick' : 'tackle', 0.6);
  // a runner of the computer sees a man who throws himself from too far away, and a step to the side is all it takes
  if (d.lunge.blind && T > 0.3 && !c.ai.steered && sim.rng.phys.chance(0.25 + 0.65 * (c.rt.elusive ?? 70) / 100) && runnerMove(sim, c, c.v.x * M.z - c.v.z * M.x > 0 ? 'jukeL' : 'jukeR')) d.fooled = { by: c.id, move: 'juke', grade: 1, exact: 0, till: sim.t + T + 0.6, early: true };
  return true;
}

/** How far this man has been fooled by the runner c: 0, 1 or 2. */
export const lost = (sim, d, c) => { const f = d.fooled; return f && c && f.by === c.id && sim.t < f.till ? f.grade : 0; };
/** The same for a move that goes round him and not through him. */
export const slipped = (sim, d, c) => (d.fooled && (d.fooled.move === 'juke' || d.fooled.move === 'spin') ? lost(sim, d, c) : 0);
/** The runner is past him. The better the moment and the less feeling the man has for his feet, the surer he goes down over them. */
export function beaten(sim, d, down = false) {
  const f = d.fooled; if (!f) return; d.fooled = null; if (sim.t > f.till + 0.2) return; const c = sim.players[f.by], s = hypot2(d.v.x, d.v.z); let fell = down; if (f.early) sim.emit('timing', { by: d.id, on: c.id, move: 'hitstick', how: 'early' });
  if (!down && f.grade > 1 && (f.move === 'juke' || f.move === 'spin')) {
    const k = 0.45 + 0.35 * f.exact + 0.06 * s + 0.7 * ((c.rt.elusive ?? 70) - (d.rt.agility ?? 70)) / 100, x = c.p.x - d.p.x, z = c.p.z - d.p.z, l = hypot2(x, z) || 1, m = 1.12 * footing(d) * Math.sqrt(G / (COM_Y * d.height));
    if (k > 0.85) { fell = true; balanceOf(d); d.tipV.x = (d.v.x / (s || 1) * 0.8 - x / l * 0.6) * m; d.tipV.z = (d.v.z / (s || 1) * 0.8 - z / l * 0.6) * m; } // he wants back to where the runner went, and his feet do not
  }
  const free = !c.body && !(c.holds && c.holds.length) && hypot2(c.v.x, c.v.z) > 4; c.burst = sim.t + 0.15; sim.emit('beat', { by: f.by, on: d.id, move: f.move, t: sim.play.t, sweet: free && f.grade > 1, fell, runner: true }); if (free && fell) nameDodge(sim, c, d, f.move); // in the arms of the next one nobody is proud of it
}
