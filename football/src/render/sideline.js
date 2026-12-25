// Everything that stands next to the field: goal posts, pylons, benches and their clutter, the chain crew, and the
// places where people stand. One merged mesh for what never moves, one small mesh for the chains.
import * as THREE from 'three';
import { FIELD, YD, FT } from '../core/units.js';
import { CREW } from './crowd.js';

const HALF_PI = Math.PI / 2, X = FIELD.HALF_W;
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

/** Everybody else down there, drawn with the crowd: [{ x, z, yaw, shirt, trim, role }]. */
export function sidelinePeople(home, away) {
  const out = []; let k = 11; const rnd = () => { k = (k * 48271) % 2147483647; return k / 2147483647; };
  for (const [team, s] of [[home, -1], [away, 1]]) {
    const u = team.uniforms?.[s < 0 ? 'home' : 'away']?.jersey.base || team.colors.primary;
    for (let i = 0; i < 34; i++) { // substitutes in two loose rows behind the men the game draws itself
      const back = rnd() < 0.45, z = -29 + i * 1.72 + (rnd() - 0.5) * 0.9; out.push({ x: s * (STAND_X + (back ? 3.3 : 1.9) + rnd() * 0.6), z, yaw: -s * HALF_PI + (rnd() - 0.5) * 0.9, shirt: rnd() < 0.8 ? u : team.colors.dark, trim: team.colors.secondary });
    }
  }
  for (const s of [-1, 1]) for (const e of [-1, 1]) { // photographers behind the end lines, stewards along the wall
    for (let i = 0; i < 6; i++) out.push({ x: s * (7 + i * 2.6 + rnd()), z: e * (FIELD.END_Z + 4.6 + rnd() * 0.8), yaw: e > 0 ? Math.PI : 0, shirt: ['#23262b', '#3b4a5e', '#5a4a3a'][i % 3], trim: '#e8b23a' });
    for (let i = 0; i < 3; i++) out.push({ x: s * 36.2, z: e * (17 + i * 12), yaw: -s * HALF_PI, shirt: '#d7e23a', trim: '#1b1d20' });
  }
  // the chain gang: two men with the stakes ten yards apart, one with the down box across the field
  const crew = (x, z) => out.push({ x, z, yaw: x > 0 ? -HALF_PI : HALF_PI, shirt: '#d8dadd', trim: '#1b1d20', role: CREW });
  crew(CHAIN_X + 0.42, -TEN / 2); crew(CHAIN_X + 0.42, TEN / 2); crew(-CHAIN_X - 0.42, 0);
  return out;
}

// ---- a small box of building blocks ----------------------------------------------------------------------------
class Parts {
  constructor() { this.p = []; this.n = []; this.c = []; this.s = []; this.i = []; this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.v = new THREE.Vector3(); this.col = new THREE.Color(); this.tag = 0; }
  put(g, color, x, y, z, yaw = 0, pitch = 0, roll = 0, sx = 1, sy = 1, sz = 1) {
    this.m.compose(this.v.set(x, y, z), this.q.setFromEuler(new THREE.Euler(pitch, yaw, roll, 'YXZ')), new THREE.Vector3(sx, sy, sz)); g = g.clone().applyMatrix4(this.m); this.col.set(color);
    const base = this.p.length / 3, pos = g.attributes.position, nor = g.attributes.normal, idx = g.index;
    for (let i = 0; i < pos.count; i++) { this.p.push(pos.getX(i), pos.getY(i), pos.getZ(i)); this.n.push(nor.getX(i), nor.getY(i), nor.getZ(i)); this.c.push(this.col.r, this.col.g, this.col.b); this.s.push(this.tag); }
    for (let i = 0; i < idx.count; i++) this.i.push(base + idx.getX(i)); return this;
  }
  box(color, x, y, z, w, h, l, yaw = 0, pitch = 0, roll = 0) { return this.put(BOX, color, x, y, z, yaw, pitch, roll, w, h, l); }
  tube(color, x, y, z, r, h, yaw = 0, pitch = 0, roll = 0) { return this.put(TUBE, color, x, y, z, yaw, pitch, roll, r, h, r); }
  build() { const g = new THREE.BufferGeometry(); for (const [k, a] of [['position', this.p], ['normal', this.n], ['color', this.c]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, 3)); g.setIndex(this.i); return g; }
}
const BOX = new THREE.BoxGeometry(1, 1, 1), TUBE = new THREE.CylinderGeometry(1, 1, 1, 12), BALL = new THREE.SphereGeometry(1, 12, 8);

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
  b.box('#16386f', x + s * 1.2, 0.95, 27.4, 2.3, 1.9, 3.3); b.box('#1c4686', x + s * 1.2, 1.95, 27.4, 1.62, 1.62, 3.34, 0, 0, HALF_PI / 2); b.box('#e9edf0', x + s * 0.04, 1.25, 27.4, 0.02, 0.62, 0.20); b.box('#e9edf0', x + s * 0.04, 1.25, 27.4, 0.021, 0.20, 0.62);
  for (const e of [-1, 1]) { b.tube(steel, x - s * 1.0, 1.35, -27 + e * 0.95, 0.03, 2.7); } b.tube(steel, x - s * 1.0, 2.7, -27, 0.03, 1.9, 0, HALF_PI); b.box('#23272d', x - s * 0.85, 1.55, -27, 0.02, 1.7, 1.8, 0, 0);
}

/** A television camera on a low cart, and the padded one behind the goal. */
function cameraCart(b, x, z, yaw) {
  const at = (r, f) => [x + Math.cos(yaw) * r + Math.sin(yaw) * f, z - Math.sin(yaw) * r + Math.cos(yaw) * f];
  b.box('#24282e', x, 0.30, z, 1.2, 0.42, 1.8, yaw); for (const [r, f] of [[-0.55, 0.6], [0.55, 0.6], [-0.55, -0.6], [0.55, -0.6]]) { const [a, c] = at(r, f); b.tube('#111317', a, 0.17, c, 0.17, 0.12, yaw, 0, HALF_PI); }
  b.tube('#555b63', x, 1.05, z, 0.07, 1.1); const [cx, cz] = at(0, 0.1); b.box('#15181c', cx, 1.72, cz, 0.26, 0.30, 0.62, yaw); const [lx, lz] = at(0, 0.62); b.tube('#0b0d10', lx, 1.72, lz, 0.12, 0.5, yaw, HALF_PI);
}

/** walk(box, chain): tells the crowd renderer how far the men of the chain gang have gone. */
export function createSideline({ home, away, group, walk }) {
  const b = new Parts();
  for (const e of [-1, 1]) goal(b, e, home);
  for (const e of [-1, 1]) for (const s of [-1, 1]) for (const z of [FIELD.GOAL_Z + 0.08, FIELD.END_Z + 0.08]) { b.box('#ff6a13', s * (X + 0.08), 0.23, e * z, 0.10, 0.46, 0.10); }
  for (const e of [-1, 1]) for (const s of [-1, 1]) b.box('#ff6a13', s * FIELD.HASH_X, 0.23, e * (FIELD.END_Z + 0.55 + FIELD.BORDER), 0.10, 0.46, 0.10);
  bench(b, -1, home); bench(b, 1, away);
  for (const s of [-1, 1]) { cameraCart(b, s * (X + 6.2), -31.5, -s * HALF_PI); cameraCart(b, s * (X + 6.2), 32.5, -s * HALF_PI); cameraCart(b, s * 13, 61.5, Math.PI); cameraCart(b, s * 13, -61.5, 0); }
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0 });
  const props = new THREE.Mesh(b.build(), material); props.castShadow = props.receiveShadow = true; props.name = 'sideline'; group.add(props);

  // ---- the chains. tag 1: stakes and chain, built around their middle, 2: the down box ----
  const c = new Parts(), stake = (tag, x, colour, top, z = 0) => { c.tag = tag; c.tube(colour, x, 1.15, z, 0.035, 2.3); c.tube(top, x, 2.32, z, 0.17, 0.05, 0, 0, HALF_PI); c.tube('#17191c', x, 0.10, z, 0.05, 0.2); };
  const side = CHAIN_X; stake(1, side, '#ff6a13', '#ff6a13', -TEN / 2); stake(1, side, '#ff6a13', '#ff6a13', TEN / 2); c.box('#c9ced2', side, 0.05, 0, 0.03, 0.02, TEN);
  stake(2, -side, '#ff6a13', '#17191c'); c.box('#17191c', -side, 2.42, 0, 0.10, 0.42, 0.42); c.box('#ffb347', -side + 0.055, 2.42, 0, 0.01, 0.26, 0.20);
  const chainGeometry = c.build(), tags = c.s, home0 = chainGeometry.attributes.position.array.slice(), chains = new THREE.Mesh(chainGeometry, material); chains.castShadow = true; chains.frustumCulled = false; chains.visible = false; chains.name = 'chains'; group.add(chains);
  const now = { box: 0, chain: 0 }, want = { box: 0, chain: 0 }; let placed = false;
  function lay() {
    const p = chainGeometry.attributes.position, a = p.array;
    for (let i = 0; i < tags.length; i++) a[i * 3 + 2] = home0[i * 3 + 2] + (tags[i] === 1 ? now.chain : now.box);
    p.needsUpdate = true; walk(now.box, now.chain);
  }
  return {
    props, chains,
    /** World z of the line of scrimmage and of the line to gain, and the way the offence goes. On kicks and with goal to go (first = null) the chain stays where it was. */
    setChains({ los, first = null, dir = Math.sign(first - los) || 1 }) {
      chains.visible = Number.isFinite(los); if (!chains.visible) return;
      want.box = los; if (Number.isFinite(first) && Math.abs(first) < FIELD.GOAL_Z - 0.01) want.chain = first - dir * TEN / 2; else if (!placed) want.chain = los;
      if (!placed || Math.abs(now.box - want.box) > 45) { Object.assign(now, want); placed = true; lay(); }
    },
    update(dt) { // the crew jogs to the new spot
      let moved = false; for (const k of ['box', 'chain']) { const d = want[k] - now[k]; if (Math.abs(d) < 0.004) continue; now[k] += Math.sign(d) * Math.min(Math.abs(d), dt * 5.5); moved = true; }
      if (moved) lay();
    },
    dispose() { props.geometry.dispose(); chainGeometry.dispose(); material.dispose(); },
  };
}
