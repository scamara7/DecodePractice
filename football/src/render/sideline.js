// Everything that stands next to the field: goal posts, pylons, benches and their clutter, the chain crew, and the
// places where people stand. One merged mesh for what never moves, one small mesh for the chains.
import * as THREE from 'three';
import { FIELD, YD, FT } from '../core/units.js';
import { BALL, Parts } from './sideline-props.js';
import { createSidelinePeople } from './sideline-people.js';
import { SPARE, createSquads } from './sideline-squad.js';

const HALF_PI = Math.PI / 2, TAU = Math.PI * 2, X = FIELD.HALF_W;
const BENCH_X = X + 9.0, STAND_X = X + 4.4;                  // the line of benches; where the men on the sideline stand
const CHAIN_X = X + FIELD.BORDER + 0.5, TEN = 10 * YD;

/**
 * Where athletes and coaches stand who are not in the play, best places first: whoever shows only some of them keeps
 * both sidelines populated. Team 0 has the -x side. yaw faces the field.
 */
export const SIDELINE_SPOTS = (() => {
  const out = [], place = (team, off, z, kind, fixed) => { const s = team ? 1 : -1; out.push({ x: s * (STAND_X + off), z, yaw: -s * HALF_PI + Math.sin(z * 1.7) * 0.28, kind, team, ...(fixed && { fixed }) }); };
  const line = [[0.2, 1.4, 'coach'], [0.5, -4.8, 'player'], [0.9, 6.6, 'player'], [0.1, -10.6, 'coach'], [1.2, -2.0, 'player'], [0.7, 11.3, 'player'], [1.5, 3.8, 'staff'], [0.4, -15.2, 'player'], [1.3, 15.8, 'player'], [1.0, -7.7, 'player'], [0.3, 19.6, 'coach'], [1.6, -18.9, 'player'], [1.1, 8.8, 'player'], [0.6, -23.0, 'staff']];
  for (const [i, [off, z, kind]] of line.entries()) for (const team of [0, 1]) place(team, off + (team ? 0.25 : 0), z * (team ? 0.94 : 1) + (team ? 0.9 : 0), kind, i > 9);
  return out;
})();

/** One goal at end e (+1 or -1): a padded, curved stand behind the end line, crossbar over the line, uprights. */
function goal(b, e, home) {
  const gold = '#f0c419', z = e * FIELD.END_Z, r = 0.083, back = e * 1.98, half = FIELD.POST_HALF_W + r, low = 1.72;
  b.tube(home.colors.primary, 0, 0.92, z + back, 0.30, 1.84); b.put(BALL, home.colors.primary, 0, 1.84, z + back, 0, 0, 0, 0.30, 0.10, 0.30); b.tube(home.colors.secondary, 0, 1.30, z + back, 0.304, 0.10);
  b.tube(gold, 0, (1.8 + low) / 2, z + back, 0.105, low - 1.0 + 1.0);
  for (let i = 0; i < 7; i++) { // the gooseneck: a quarter ellipse from the stand up and forward to the crossbar
    const t0 = i / 7 * HALF_PI, t1 = (i + 1) / 7 * HALF_PI, rise = FIELD.CROSSBAR_Y - low, p = (t) => [low + Math.sin(t) * rise, back * Math.cos(t)], [y0, z0] = p(t0), [y1, z1] = p(t1);
    b.tube(gold, 0, (y0 + y1) / 2, z + (z0 + z1) / 2, 0.105, Math.hypot(y1 - y0, z1 - z0) * 1.06, 0, Math.atan2(z1 - z0, y1 - y0));
  }
  b.tube(gold, 0, FIELD.CROSSBAR_Y, z, r, half * 2, 0, 0, HALF_PI);
  for (const s of [-1, 1]) {
    b.tube(gold, s * half, (FIELD.CROSSBAR_Y + FIELD.UPRIGHT_TOP) / 2, z, r * 0.72, FIELD.UPRIGHT_TOP - FIELD.CROSSBAR_Y); b.put(BALL, gold, s * half, FIELD.CROSSBAR_Y, z, 0, 0, 0, r, r, r);
    b.box('#ff5a1f', s * half, FIELD.UPRIGHT_TOP - 0.42, z + 0.10, 0.10, 0.9, 0.012, 0.35, 0.22);
  }
}

function bench(b, s, team) {
  const x = s * BENCH_X, main = team.colors.primary, trim = team.colors.secondary, steel = '#8d949c', dark = '#1d2126';
  for (let i = -2; i <= 2; i++) {
    const z = i * 8.6 + 0.4; // a long bench with a padded back that hides the heaters
    b.box(steel, x, 0.44, z, 0.44, 0.07, 6.6); b.box(main, x + s * 0.27, 0.92, z, 0.09, 0.62, 6.6); b.box(trim, x + s * 0.27, 1.25, z, 0.10, 0.05, 6.6); b.box(dark, x + s * 0.10, 0.20, z, 0.26, 0.40, 6.3);
  }
  for (const [z, c] of [[-13, '#ef6a1a'], [4.8, '#ef6a1a'], [14.4, '#ef6a1a']]) { // the drinks table
    b.box('#dfe3e6', x - s * 1.5, 0.74, z, 0.75, 0.05, 2.1); for (const e of [-0.95, 0.95]) b.box(steel, x - s * 1.5, 0.37, z + e, 0.6, 0.74, 0.05);
    for (let k = 0; k < 3; k++) { b.tube(c, x - s * 1.5, 1.00, z - 0.62 + k * 0.6, 0.20, 0.48); b.tube('#f4f5f2', x - s * 1.5, 1.27, z - 0.62 + k * 0.6, 0.205, 0.07); }
  }
  for (const [z, l] of [[-20.6, 1.5], [-22.6, 1.1], [20.8, 1.5], [22.9, 1.2]]) { b.box(dark, x + s * 0.5, 0.45, z, 0.75, 0.86, l); b.box(steel, x + s * 0.5, 0.88, z, 0.78, 0.05, l + 0.03); b.box(main, x + s * 0.115, 0.50, z, 0.012, 0.36, l * 0.5); }
  // the medical tent and the kicker's net
tent(b, x + s * 1.15, 27.4, s);
  for (const e of [-1, 1]) { b.tube(steel, x - s * 1.0, 1.35, -27 + e * 0.95, 0.03, 2.7); } b.tube(steel, x - s * 1.0, 2.7, -27, 0.03, 1.9, 0, HALF_PI); b.box('#23272d', x - s * 0.85, 1.55, -27, 0.02, 1.7, 1.8, 0, 0);
}

/** The medical tent: a frame of poles, cloth walls hanging in folds, a roof that sags between its seams, one side tied open. s: which touchline. */
function tent(b, x, z, s) {
  const W = 1.25, L = 1.75, wall = 1.95, ridge = 2.72, blue = new THREE.Color('#2458a8'), c = new THREE.Color(), tint = (k) => c.copy(blue).multiplyScalar(k);
  for (const e of [-1, 0, 1]) { for (const f of [-1, 1]) b.tube('#c4c9ce', x + f * W, wall / 2, z + e * L, 0.028, wall); b.rod('#c4c9ce', [x - W, wall, z + e * L], [x, ridge, z + e * L], 0.024); b.rod('#c4c9ce', [x + W, wall, z + e * L], [x, ridge, z + e * L], 0.024); }
  for (const f of [-1, 1]) { // the two halves of the roof, with a scalloped edge hanging over the wall
    b.sheet(24, 12, (u, v) => { const k = Math.min(1, v / 0.84), over = Math.max(0, v - 0.84) / 0.16, q = u * 2 - 1, bay = Math.abs(Math.sin(u * TAU)), sag = Math.sin(k * Math.PI) * bay * 0.085; return [x + f * (W + 0.05) * k + f * over * 0.03, ridge + 0.03 - (ridge - wall) * k - sag - over * (0.13 + 0.06 * Math.abs(Math.sin(u * Math.PI * 9))), z + f * q * (L + 0.06)]; }, (u, v) => tint((v > 0.84 ? 0.8 : 1) * (Math.abs(((u * 4) % 1) - 0.5) > 0.47 ? 0.62 : 1) * (0.94 + 0.06 * Math.sin(u * 40 + v * 9))));
    const front = f === -s; // the wall toward the field is tied back at its middle
    for (const [z0, z1] of front ? [[-L, -0.55], [0.55, L]] : [[-L, L]]) b.sheet(front ? 18 : 40, 8, (u, v) => { const tie = front ? Math.sin(Math.min(1, v * 1.25) * Math.PI) * 0.30 * (z0 < 0 ? u : 1 - u) : 0, q = z0 + (z1 - z0) * u - (z0 < 0 ? tie : -tie), low = 0.35 + 0.65 * v; return [x + f * (W + 0.022 * Math.sin(u * (front ? 26 : 58) + Math.sin(v * 3) * 0.7) * low + 0.03 * v * v), wall * (1 - v) + 0.02, z + (f > 0 ? -q : q)]; }, (u, v) => tint((0.80 + 0.20 * Math.cos(u * (front ? 26 : 58) + Math.sin(v * 3) * 0.7)) * (v > 0.95 ? 0.6 : 0.92)));
    b.sheet(30, 10, (u, v) => { const top = wall + (ridge - wall) * (1 - Math.abs(u * 2 - 1)); return [x + f * (u * 2 - 1) * W, top * (1 - v) + 0.02, z + f * (L + 0.02 * Math.sin(u * 44) * (0.3 + v))]; }, (u, v) => tint((0.80 + 0.20 * Math.cos(u * 44)) * (Math.abs(u - 0.5) < 0.008 ? 0.55 : 0.95) * (v > 0.96 ? 0.6 : 1)));
    for (const [w, h] of [[0.52, 0.16], [0.16, 0.52]]) b.box('#f0f3f5', x, 1.38, z + f * (L + 0.035), w, h, 0.012);
  }
  b.box('#0d1a30', x + s * 0.5, 0.95, z, 0.02, 1.7, 3.2); b.box('#d9dde0', x + s * 0.2, 0.62, z, 0.62, 0.09, 1.9); for (const e of [-0.8, 0.8]) b.box('#8d949c', x + s * 0.2, 0.30, z + e, 0.5, 0.6, 0.04); // the couch inside
}

/** A television camera on a low cart, and the padded one behind the goal. */
function cameraCart(b, x, z, yaw) {
  const at = (r, f) => [x + Math.cos(yaw) * r + Math.sin(yaw) * f, z - Math.sin(yaw) * r + Math.cos(yaw) * f];
  b.box('#24282e', x, 0.30, z, 1.2, 0.42, 1.8, yaw); for (const [r, f] of [[-0.55, 0.6], [0.55, 0.6], [-0.55, -0.6], [0.55, -0.6]]) { const [a, c] = at(r, f); b.tube('#111317', a, 0.17, c, 0.17, 0.12, yaw, 0, HALF_PI); }
  b.tube('#555b63', x, 1.05, z, 0.07, 1.1); const [cx, cz] = at(0, 0.1); b.box('#15181c', cx, 1.72, cz, 0.26, 0.30, 0.62, yaw); const [lx, lz] = at(0, 0.62); b.tube('#0b0d10', lx, 1.72, lz, 0.12, 0.5, yaw, HALF_PI);
}

/** athletes: the renderer of the players, which lends its bodies to everybody beside the field (none without it). */
export function createSideline({ renderer, home, away, group, athletes = null, quality = 'high', scene, kits, atOnce = false }) {
  const b = new Parts(); goal(b, -1, home); const first = b.i.length;                       // one goal at the beginning of the mesh, one at its end: either can be left out
  for (const e of [-1, 1]) for (const s of [-1, 1]) for (const z of [FIELD.GOAL_Z + 0.08, FIELD.END_Z + 0.08]) { b.box('#ff6a13', s * (X + 0.08), 0.23, e * z, 0.10, 0.46, 0.10); }
  for (const e of [-1, 1]) for (const s of [-1, 1]) b.box('#ff6a13', s * FIELD.HASH_X, 0.23, e * (FIELD.END_Z + 0.55 + FIELD.BORDER), 0.10, 0.46, 0.10);
  bench(b, -1, home); bench(b, 1, away);
  for (const s of [-1, 1]) { cameraCart(b, s * (X + 6.2), -31.5, -s * HALF_PI); cameraCart(b, s * (X + 6.2), 32.5, -s * HALF_PI); cameraCart(b, s * 13, 61.5, Math.PI); cameraCart(b, s * 13, -61.5, 0); }
  const last = b.i.length; goal(b, 1, home);
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0 });
  const props = new THREE.Mesh(b.build(), material); props.castShadow = props.receiveShadow = true; props.name = 'sideline'; group.add(props);

  const people = athletes && createSidelinePeople({ athletes, home, away, quality, scene, kits, spare: SPARE }), squads = people && createSquads({ renderer, scene, group, people, taken: [...people.men, ...SIDELINE_SPOTS], quality }); let stale = 2;

  // ---- the chains. tag 1: stakes and chain, built around their middle, 2: the down box ----
  const c = new Parts(), stake = (tag, x, colour, top, z = 0) => { c.tag = tag; c.tube(colour, x, 1.15, z, 0.035, 2.3); c.tube(top, x, 2.32, z, 0.17, 0.05, 0, 0, HALF_PI); c.tube('#17191c', x, 0.10, z, 0.05, 0.2); };
  const side = CHAIN_X; stake(1, side, '#ff6a13', '#ff6a13', -TEN / 2); stake(1, side, '#ff6a13', '#ff6a13', TEN / 2); c.box('#c9ced2', side, 0.05, 0, 0.03, 0.02, TEN);
  stake(2, -side, '#ff6a13', '#17191c'); c.box('#17191c', -side, 2.42, 0, 0.10, 0.42, 0.42); c.box('#ffb347', -side + 0.055, 2.42, 0, 0.01, 0.26, 0.20);
  // tag 3: the flag of the officials, a yellow cloth with a weight in its knot. It is a point under the grass until one of them throws it.
  c.tag = 3; const cloth = (u, w) => { const v = 0.12 + w * 0.88, a = u * TAU, f = Math.sin(a * 3), r = v * 0.19; return [Math.cos(a) * r * (1 + 0.3 * f), 0.05 - v * v * 0.08 + 0.045 * f * v, Math.sin(a) * r * (1 - 0.25 * f)]; };
  c.sheet(12, 3, cloth, '#ffd40f'); c.sheet(12, 3, (u, v) => cloth(1 - u, v), '#e8b400'); c.ball('#ffd40f', 0, 0.045, 0, 0.035);
  const chainGeometry = c.build(), tags = c.s, home0 = chainGeometry.attributes.position.array.slice(), chains = new THREE.Mesh(chainGeometry, material); chains.castShadow = true; chains.frustumCulled = false; chains.visible = false; chains.name = 'chains'; group.add(chains);
  /** The flag in the air or on the grass, or taken away again. */
  function flag({ on, x = 0, y = 0, z = 0, spin = 0, flat = 0 }) {
    const p = chainGeometry.attributes.position, a = p.array, c = Math.cos(spin), s = Math.sin(spin);
    for (let i = 0; i < tags.length; i++) if (tags[i] === 3) {
      if (!on) { a[i * 3] = a[i * 3 + 2] = 0; a[i * 3 + 1] = -9; continue; }   // one single point: a cloth that only lay under the grass still put a black spot on it from above
      const X = home0[i * 3], Y = home0[i * 3 + 1] * (flat ? 0.45 : 1.6), Z = home0[i * 3 + 2]; // it tumbles as it flies, and lies spread on the grass
      a[i * 3] = x + X * c + (flat ? Z : Y) * s; a[i * 3 + 1] = flat ? y + Math.max(0.005, Y) : y + Y * c - X * s; a[i * 3 + 2] = z + (flat ? Z * c - X * s : Z);
    }
    p.needsUpdate = true;
  }
  flag({ on: false });
  const now = { box: 0, chain: 0 }, want = { box: 0, chain: 0 }; let placed = false;
  function lay() {
    const p = chainGeometry.attributes.position, a = p.array;
    for (let i = 0; i < tags.length; i++) if (tags[i] < 3) a[i * 3 + 2] = home0[i * 3 + 2] + (tags[i] === 1 ? now.chain : now.box);
    p.needsUpdate = true; people?.walk(now.box, now.chain);
  }
  return {
    props, chains, people,
    flag,
    react(kind, good) { people?.react(kind, good); squads?.react(kind, good); },
    dress(next) { if (kits && next[0] === kits[0] && next[1] === kits[1]) return; kits = next; people?.dress(kits); squads?.again(); stale = 2; },   // asked before every play
    /** The light has changed: the men in the back rows have to be photographed again, as soon as one picture has been drawn with it. */
    relight(light) { squads?.lit(light); squads?.again(); stale = 2; },
    /** One photograph of the back rows, or all there are; true when none is left to take. */
    develop(lights, all) { if (!squads || !stale) return true; stale = squads.develop(lights, all) ? 0 : 1; return !stale; },
    /** World z of the line of scrimmage and of the line to gain, and the way the offence goes. On kicks and with goal to go (first = null) the chain stays where it was. */
    setChains({ los, first = null, dir = Math.sign(first - los) || 1 }) {
      chains.visible = Number.isFinite(los); if (!chains.visible) return;
      want.box = los; if (Number.isFinite(first) && Math.abs(first) < FIELD.GOAL_Z - 0.01) want.chain = first - dir * TEN / 2; else if (!placed) want.chain = los;
      if (!placed || Math.abs(now.box - want.box) > 45) { Object.assign(now, want); placed = true; lay(); }
    },
    update(dt, view, lights) {
      // a team backed up to its own goal line is seen from behind the goal: that goal steps out of the picture, or its crossbar hides the line of men
      const c = view.camera.position, e = Math.sign(c.z), behind = Math.abs(c.z) - FIELD.END_Z, near = behind > -0.6 && behind < 14 && Math.abs(c.x) < 10 && c.y < 10 && view.camera.matrixWorld.elements[10] * e > 0.3;
      props.geometry.setDrawRange(near && e < 0 ? first : 0, near ? (e < 0 ? Infinity : last) : Infinity);
      // the crew jogs to the new spot
      let moved = false; for (const k of ['box', 'chain']) { const d = want[k] - now[k]; if (Math.abs(d) < 0.004) continue; now[k] += Math.sign(d) * Math.min(Math.abs(d), dt * 5.5); moved = true; }
      if (moved) lay(); if (squads) { if (stale > 1) stale--; else this.develop(lights, atOnce); squads.update(dt, view); } people?.update(dt, view);
    },
    dispose() { squads?.dispose(); people?.dispose(); props.geometry.dispose(); chainGeometry.dispose(); material.dispose(); },
  };
}
