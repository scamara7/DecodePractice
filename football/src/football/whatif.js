// "What if he had gone the other way?" A copy of the running simulation, so that another choice can be played out to the
// whistle while the real one stands still. The copy starts from exactly this instant, with the same bodies, speeds and
// random numbers, so its answer is what would have happened, not an opinion.
import { OFFENSE, DEFENSE, FORMATIONS } from './playbook/index.js';
import { ROUTES } from './playbook/routes.js';
import { YD } from '../core/units.js';

const BOOK = new Set([...OFFENSE, ...DEFENSE, ...Object.values(FORMATIONS), ...Object.values(ROUTES)]);
/** Copies everything the simulation can change and shares what it cannot: playbook, teams, rosters, recorded motion. */
export function branch(sim) {
  const seen = new Map([[sim.animate, sim.animate], [sim.teams, sim.teams], [sim.rosters, sim.rosters], [sim.prep, sim.prep]]);
  const copy = (v) => {
    if (v === null || typeof v !== 'object') return v; const had = seen.get(v); if (had !== undefined) return had; if (BOOK.has(v)) return v;
    if (ArrayBuffer.isView(v)) { if (v.length > 2048) return v; const c = v.slice(); seen.set(v, c); return c; }
    if (Array.isArray(v)) { const c = new Array(v.length); seen.set(v, c); for (let i = 0; i < v.length; i++) c[i] = copy(v[i]); return c; }
    if (v instanceof Map) { const c = new Map(); seen.set(v, c); for (const [k, x] of v) c.set(copy(k), copy(x)); return c; }
    if (v instanceof Set) { const c = new Set(); seen.set(v, c); for (const x of v) c.add(copy(x)); return c; }
    const c = Object.create(Object.getPrototypeOf(v)); seen.set(v, c); for (const k of Object.keys(v)) c[k] = copy(v[k]); return c;
  };
  const twin = copy(sim); twin.events = []; return twin;
}
/** Play a copy to the whistle. drive(sim, tick) gives the user's command for each tick. */
export function* playOut(sim, drive, slice = 40) { const g = sim.game; let n = 0; while (g.phase === 'live' && n < 720) { sim.setUser(drive(sim, n)); sim.step(); sim.takeEvents(); if (++n % slice === 0) yield null; } return g.result; }

/** The quarterback turns to this man and throws, held for `hold` ticks: longer is harder. */
export const throwTo = (id, hold = 15) => (sim, n) => { cmd.moveX = cmd.moveY = cmd.sprint = 0; cmd.actions = n === 0 ? ['chargeCancel', { look: id }] : n === 1 ? ['chargeStart'] : n === 1 + hold ? ['chargeEnd'] : []; return cmd; };
const _q = {}, cmd = { moveX: 0, moveY: 1, sprint: 1, camYaw: 0, actions: [] };
/** A plain runner: to the lane, then straight up the field. u in yards to the offense's right. */
export const runTo = (u) => (sim) => {
  const c = sim.carrier(); cmd.moveX = 0; cmd.moveY = cmd.sprint = 1; cmd.camYaw = sim.play.dir > 0 ? 0 : Math.PI; cmd.actions = []; if (!c) return cmd;
  sim.toPlay(c.p.x, c.p.z, _q); const d = _q.d / YD, du = u - _q.u / YD; if (d < 1.2) { const up = Math.max(1, 2 - d), l = Math.hypot(du, up); cmd.moveX = du / l; cmd.moveY = up / l; } return cmd;
};
