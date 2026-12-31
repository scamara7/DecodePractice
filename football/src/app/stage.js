// The men behind the menus. On the title and while teams are chosen nobody plays: a few of the real players stand on the lit
// field in the uniform that was picked and the camera drifts past them. It uses the athletes, the stadium and the lens of the
// game, and only a handful of men, so a phone rests while the player makes up his mind.
import { B, OFFSET, REST, N, makeWorldPose } from '../anim/skeleton.js';
import { qMul, qRot, qSet, qFromAxes, qCopy, clamp, damp, DEG } from '../core/math.js';
import { facesOf } from '../football/scouting.js';

const COVERED = new Set(['match', 'practice', 'howto', 'controls', 'credits', 'films', 'league', 'box']); // pages of paper: nothing behind them is drawn
const MAX = 6, len = (b) => Math.hypot(OFFSET[b * 3], OFFSET[b * 3 + 1], OFFSET[b * 3 + 2]);
const L = { arm: len(B.forearmL), fore: len(B.handL), thigh: len(B.shinL), shin: len(B.footL), ankle: REST[B.footL * 3 + 1] };

// ---------------------------------------------------------------- poses, in metres of a man of 1.88 who faces +z; his left is +x
// They stand as men in a photo do: feet under the hips, knees ahead. With the legs apart the pads turn outward and trousers look like breeches.
// hips [x, down, z, yaw, roll]  chest [yaw, pitch, roll]  head [yaw, pitch]  hand/elbow: where they are, foot [x, z, turned out]
// curl: how far the fingers are bent, or [first joint, second, thumb]  turn: the palm, or [palm, wrist, sideways], degrees
const POSES = {
  tuck: { hips: [0.045, 0.022, 0, -14, 3.5], chest: [-9, -5, -3], head: [6, 1], handR: [-0.262, 1.165, 0.245], poleR: [-1, 0.05, -0.30], curlR: [60, 16, -10], turnR: [119, 49, -15], handL: [0.440, 0.880, 0.075], poleL: [0.85, 0, -0.55], curlL: 40, turnL: -6, footL: [0.150, 0.110, 4], footR: [-0.095, -0.045, 20], ball: true },
  hips: { hips: [-0.040, 0.022, 0, 9, -3], chest: [5, -6, 2], head: [-6, 1], handR: [-0.232, 1.055, 0.070], poleR: [-1, 0.05, -0.50], curlR: 30, turnR: -40, handL: [0.232, 1.055, 0.070], poleL: [1, 0.05, -0.50], curlL: 30, turnL: 40, footL: [0.105, 0.060, 18], footR: [-0.150, -0.020, 5] },
  stand: { hips: [0.015, 0.030, 0, 4, 0], chest: [2, 2, 0], head: [0, -4], handR: [-0.450, 0.905, 0.120], poleR: [-0.85, 0, -0.60], curlR: 46, turnR: -4, handL: [0.450, 0.895, 0.135], poleL: [0.85, 0, -0.60], curlL: 38, turnL: 4, footL: [0.150, 0.060, 8], footR: [-0.135, -0.040, 12] },
  // it is over, and they have won: the ball in one arm, the other fist up; without the ball both
  win: { hips: [0.030, 0.020, 0, -12, 3], chest: [-6, -9, -3], head: [8, -5], handR: [-0.262, 1.165, 0.245], poleR: [-1, 0.05, -0.30], curlR: [60, 16, -10], turnR: [119, 49, -15], handL: [0.450, 1.655, 0.200], poleL: [0.75, -0.85, 0.10], curlL: 88, turnL: 10, footL: [0.175, 0.105, 6], footR: [-0.120, -0.050, 20], ball: true },
  flex: { hips: [0.020, 0.020, 0, 4, 2], chest: [3, -9, 0], head: [-3, -5], handR: [-0.450, 1.645, 0.200], poleR: [-0.75, -0.85, 0.10], curlR: 88, turnR: 10, handL: [0.450, 1.655, 0.200], poleL: [0.75, -0.85, 0.10], curlL: 88, turnL: 10, footL: [0.170, 0.080, 8], footR: [-0.150, -0.020, 14] },
  lean: { hips: [0.030, 0.042, -0.02, 18, 2], chest: [24, 5, -3], head: [-24, -4], handR: [-0.430, 0.920, 0.220], poleR: [-0.9, 0, -0.55], curlR: 44, turnR: -12, handL: [0.420, 0.880, 0.010], poleL: [0.7, 0, -0.8], curlL: 40, turnL: 8, footL: [0.140, 0.150, 10], footR: [-0.130, -0.100, 28] },
};

/** The same pose the other way round. */
const mirrored = (P) => {
  const flip = ([x, ...more]) => [-x, ...more], [hx, down, hz, yaw, roll] = P.hips, [cy, cp, cr] = P.chest, M = { ...P, left: true, hips: [-hx, down, hz, -yaw, -roll], chest: [-cy, cp, -cr], head: flip(P.head) };
  for (const [a, b] of ['LR', 'RL']) { for (const k of ['hand', 'pole', 'foot']) M[k + a] = flip(P[k + b]); M[`curl${a}`] = P[`curl${b}`]; M[`turn${a}`] = flip([].concat(P[`turn${b}`])); }
  return M;
};

const q = new Float64Array(4), r = new Float64Array(4), v = new Float64Array(3), T3 = () => [0, 0, 0];
const euler = (out, yaw, pitch, roll) => { // yaw about y, then pitch forward about x, then roll about z, degrees
  const a = yaw * DEG / 2, b = pitch * DEG / 2, c = roll * DEG / 2; qSet(q, 0, 0, Math.sin(a), 0, Math.cos(a)); qSet(r, 0, Math.sin(b), 0, 0, Math.cos(b)); qMul(out, 0, q, 0, r, 0); qSet(r, 0, 0, 0, Math.sin(c), Math.cos(c)); qMul(q, 0, out, 0, r, 0); return qCopy(out, 0, q, 0), out;
};
const norm = (a) => { const k = 1 / (Math.hypot(a[0], a[1], a[2]) || 1); a[0] *= k; a[1] *= k; a[2] *= k; return a; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** Rotation that turns the rest direction d0 into d and the rest hinge n0 into n (both pairs at right angles). */
function frame(W, bone, d, n, d0, n0) {
  const m = cross(d, n), m0 = cross(d0, n0), im = (i) => [0, 1, 2].map((k) => d[k] * d0[i] + n[k] * n0[i] + m[k] * m0[i]), x = im(0), y = im(1), z = im(2);
  qFromAxes(W.q, bone * 4, x[0], x[1], x[2], y[0], y[1], y[2], z[0], z[1], z[2]);
}
function put(W, bone, parent) { qRot(v, 0, W.q, parent * 4, OFFSET[bone * 3], OFFSET[bone * 3 + 1], OFFSET[bone * 3 + 2]); for (let k = 0; k < 3; k++) W.p[bone * 3 + k] = W.p[parent * 3 + k] + v[k]; }
/** Two bones that reach for a point; the joint between them bends toward pole. */
function reach(W, a, b, end, target, pole, d0, n0, la, lb) {
  const S = [W.p[a * 3], W.p[a * 3 + 1], W.p[a * 3 + 2]], d = [target[0] - S[0], target[1] - S[1], target[2] - S[2]], D = clamp(Math.hypot(...d), 0.05, (la + lb) * 0.996); norm(d);
  const along = (la * la - lb * lb + D * D) / (2 * D), h = Math.sqrt(Math.max(1e-6, la * la - along * along)), dot = pole[0] * d[0] + pole[1] * d[1] + pole[2] * d[2], p = norm([pole[0] - d[0] * dot, pole[1] - d[1] * dot, pole[2] - d[2] * dot]);
  const up = norm([0, 1, 2].map((k) => d[k] * along + p[k] * h)), low = norm([0, 1, 2].map((k) => d[k] * (D - along) - p[k] * h)), n = norm(cross(up, low));
  frame(W, a, up, n, d0, n0); put(W, b, a); frame(W, b, low, n, d0, n0); put(W, end, b);
}
const turn = (W, bone, from, x, y, z, deg) => { const s = Math.sin(deg * DEG / 2); qSet(r, 0, x * s, y * s, z * s, Math.cos(deg * DEG / 2)); qMul(W.q, bone * 4, W.q, from * 4, r, 0); };

/** Writes the world pose of a man who stands at x, z and faces yaw. t only makes him breathe. */
function strike(P, W, { x, z, yaw, scale, t, seed, look = 0 }) {
  const breath = Math.sin(t * 1.55 + seed * 5), sway = Math.sin(t * 0.42 + seed * 9), nod = Math.sin(t * 0.31 + seed * 3), set = (b, e) => qCopy(W.q, b * 4, e, 0), E = new Float64Array(4);
  const [hx, down, hz, hyaw, hroll] = P.hips; W.p[0] = hx + sway * 0.006; W.p[1] = 1 - down - 0.004; W.p[2] = hz;
  euler(E, hyaw, 0, hroll); set(B.hips, E); const [cy, cp, cr] = P.chest;
  euler(E, hyaw + (cy - hyaw) * 0.35, cp * 0.3, hroll * 0.4); put(W, B.spine1, B.hips); set(B.spine1, E);
  euler(E, hyaw + (cy - hyaw) * 0.7, cp * 0.7 - breath * 0.4, cr * 0.5); put(W, B.spine2, B.spine1); set(B.spine2, E);
  euler(E, cy, cp - breath * 0.9, cr); put(W, B.chest, B.spine2); set(B.chest, E);
  const hy = P.head[0] + look + sway * 2.5, hp = P.head[1] + nod * 1.2; euler(E, (cy + hy) / 2, cp * 0.5, 0); put(W, B.neck, B.chest); set(B.neck, E); euler(E, hy, hp, 0); put(W, B.head, B.neck); set(B.head, E);
  for (const [s, side] of [['L', 1], ['R', -1]]) {
    const cl = B[`clavicle${s}`], ua = B[`upperArm${s}`], fa = B[`forearm${s}`], ha = B[`hand${s}`], fi = B[`fingers${s}`], f2 = B[`fingers2${s}`], th = B[`thumb${s}`], h = P[`hand${s}`], [c, c2 = c * 1.2, spread = c * 0.35] = [].concat(P[`curl${s}`]), [roll, bend = 0, aside = 0] = [].concat(P[`turn${s}`]);
    put(W, cl, B.chest); turn(W, cl, B.chest, 0, 0, 1, -side * (7 - breath * 0.5)); put(W, ua, cl);
    reach(W, ua, fa, ha, [h[0] + sway * 0.004, h[1] + breath * 0.004, h[2]], P[`pole${s}`], [side, 0, 0], [0, -side, 0], L.arm, L.fore);
    turn(W, ha, fa, 1, 0, 0, side * roll); turn(W, ha, ha, 0, 0, 1, -side * bend); turn(W, ha, ha, 0, 1, 0, -side * aside);
    put(W, fi, ha); turn(W, fi, ha, 0, 0, 1, -side * c); put(W, f2, fi); turn(W, f2, fi, 0, 0, 1, -side * c2); put(W, th, ha); turn(W, th, ha, 0, side, 0, spread);
    const tg = B[`thigh${s}`], sh = B[`shin${s}`], fo = B[`foot${s}`], to = B[`toe${s}`], [fx, fz, out] = P[`foot${s}`], a = side * out * DEG;
    put(W, tg, B.hips); reach(W, tg, sh, fo, [fx, L.ankle, fz], [Math.sin(a), 0, Math.cos(a)], [0, -1, 0], [1, 0, 0], L.thigh, L.shin);
    euler(E, side * out, 0, 0); set(fo, E); put(W, to, fo); set(to, E);
  }
  const c = Math.cos(yaw), s = Math.sin(yaw); qSet(q, 0, 0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)); W.scale = scale;
  for (let i = 0; i < N; i++) { const o = i * 3, X = W.p[o] * scale, Y = W.p[o + 1] * scale, Z = W.p[o + 2] * scale; W.p[o] = x + X * c + Z * s; W.p[o + 1] = Y; W.p[o + 2] = z - X * s + Z * c; qMul(r, 0, q, 0, W.q, i * 4); qCopy(W.q, i * 4, r, 0); }
  return W;
}

// Where they stand and where the lens is, for each kind of screen. men: [0 the player's team or 1 the other, face, pose, x, z, yaw in degrees]
const BLOCK = {
  title: { men: [[0, 0, 'tuck', 0, 0, 4], [0, 2, 'stand', -2.25, -6.2, 12], [0, 1, 'hips', -0.95, -7.4, 5]] }, // the others far enough back to stand below the name of the game
  post: { men: [[0, 0, 'win', -0.07, 0, 4], [0, 2, 'stand', -2.25, -6.2, 12], [0, 1, 'hips', -0.95, -7.4, 5]] }, // the man who decided it, and two who did not
  duel: { men: [[0, 0, 'tuck', -0.50, 0, 46], [1, 0, 'stand', 0.50, 0.02, -46]] }, // the game of the week: the best man of each side, eye to eye
  teams: { men: [[0, 0, 'tuck', -0.60, 0, 10], [1, 0, 'tuck', 0.60, 0, -10], [0, 2, 'stand', -1.45, -0.95, 18], [1, 2, 'stand', 1.45, -0.95, -18], [0, 1, 'hips', -2.1, -0.25, 20], [1, 1, 'hips', 2.1, -0.25, -20]] },
};
// On the field, off the painted mark. They face the corner from which the first lamps, the sun and the evening light come over the
// shoulder of the camera: the chest is lit from one side, the other lamps draw an edge, and the long stand lies behind them.
const AT = { x: -7, z: -13 }, FACE = 300 * DEG, across = (x, z) => ({ x: AT.x + x * Math.cos(FACE) + z * Math.sin(FACE), z: AT.z - x * Math.sin(FACE) + z * Math.cos(FACE) });

export class Stage {
  constructor(app) {
    this.app = app; this.on = false; this.wait = 0; this.scene = this.base = 'title'; this.W = Array.from({ length: MAX }, makeWorldPose); this.men = []; this.key = ''; this.t = 0; this.side = 0; this.hidden = false;
    this.cam = { x: 0, y: 1.3, z: 5, tx: 0, ty: 1.1, tz: 0, fov: 30, sx: 0, sy: 0, fresh: true }; this.window = null; this.picked = { home: null, away: null, kits: ['home', 'away'], user: 0, faces: null }; this.sky = '';
  }
  /** Which menu is open. name null = none, the game has the picture. */
  open(name) {
    const { app } = this, on = !!name; if (on && !this.on) { this.cam.fresh = true; this.key = ''; }
    if (!on && this.on) { this.on = false; this.key = ''; for (let i = 0; i < MAX; i++) app.athletes.setVisible(i, false); app.dress(); app.progress.show?.(); const d = app.director; d.go(d.shot, { cut: true, force: true, look: d.s.look, path: d.s.path }); app.camera.clearViewOffset(); return; }   // (a scene that has begun behind the page keeps its angle)
    this.on = on; if (on) { this.picked.faces = null; this.picked.cup = false; this.base = this.scene = name === 'teams' ? name : name === 'post' || name === 'verdict' ? 'post' : 'title'; this.hidden = COVERED.has(name); this.wait = this.scene === 'post' ? 0.4 : 0; }      // who decided this game the page says a moment later: until then the last picture stays, not the man of the game before
  }
  /** pick { home, away, kits, user, window }: teams on show, and the part of the screen that is free, in shares of it. A page of the season also says
   *  scene 'duel' or 'post', faces [men at home, men away] (its men are not those of the first day), star.man, the time and weather of the game, and cup: the ball in his arm is the silver one,
   *  and paper comes down in his colours. */
  pick(o) {
    Object.assign(this.picked, { faces: null, cup: false }, o); this.scene = o.scene || this.base; const { app } = this, at = o.time ? o : app.settings, sky = o.time || this.sky ? `${at.time}${at.weather}` : ''; if (sky !== this.sky) { this.sky = o.time ? sky : ''; app.world?.setConditions({ time: at.time, weather: at.weather }); } if (o.window) { this.window = o.window; this.hidden = false; this.wait = 0; } }

  cast() {
    if (this.base === 'post' && this.key && !this.app.finished) return; // the next game has begun behind the page: its man stays until the page is gone
    const { app, picked } = this, home = picked.home || app.teams[0], away = picked.away || app.teams[1], duel = this.scene === 'duel', solo = !duel && this.scene !== 'teams', hero = this.scene === 'post' && picked.star ? picked.star.man || app.session.sim.rosters[picked.star.team].men.find((m) => m.num === picked.star.num) : null, star = hero ? picked.star : null, w = this.window || [0, 0, 1, 1], wide = (w[2] - w[0]) * app.width / ((w[3] - w[1]) * app.height), n = solo ? 3 : duel ? 2 : wide > 1.2 ? 6 : wide > 0.7 ? 4 : 2;
    const other = solo && w[0] > 0.1 && w[0] < 0.28;      // the name of the game stands over his right hand: the ball goes into the left
    const his = picked.user === 1 ? 1 : 0, finish = app.progress.worn('finish'), of = (side, team) => picked.faces?.[side] || facesOf(team), key = `${finish}:${picked.cup}:${this.scene}:${picked.faces ? picked.faces.map((f) => f.map((m) => m.num)) : ''}:${other}:${home.id}:${away.id}:${picked.kits}:${picked.user === 1}:${n}:${star ? `${star.team}${star.num}${star.won}` : ''}`; if (key === this.key) return; this.key = key; if (picked.cup) { app.ball.wear('cup'); app.world.house(0, home.colors); app.world.react('win', { team: 0 }); app.audio?.show('win'); } else app.progress.show?.();
    const rest = star && of(star.team, star.team ? away : home).filter((m) => m.num !== hero.num);
    this.men = BLOCK[star ? 'post' : solo ? 'title' : this.scene].men.slice(0, n).map(([s, face, pose, x, z, yaw], i) => {
      const side = star ? star.team : s === 0 ? (picked.user === 1 ? 1 : 0) : picked.user === 1 ? 0 : 1, team = side ? away : home, m = star ? i ? rest[i - 1] : hero : of(side, team)[face] || facesOf(team)[face], pick = star && !i ? (star.won ? (star.ball ? 'win' : 'flex') : star.ball ? 'tuck' : 'stand') : pose !== 'tuck' ? pose : m.pos !== 'QB' ? 'stand' : s ? 'lean' : 'tuck'; // there is one ball, and it is yours
      app.athletes.setLook(i, { kind: 'player', team, kit: (star && !star.man ? app.kits : picked.kits)[side], number: m.num, name: m.last, pos: m.pos, height: m.height, bulk: m.ph.bulk, ...m.look, dirt: star ? 0.55 : 0, sweat: star ? 0.7 : 0.1, helmet: pose !== 'hips', finish: side === his ? finish : '' });      // who rests his hands on his hips has taken it off
      return { m, side, pose: other && !i ? mirrored(POSES[pick]) : POSES[pick], ...across(x, z), yaw: yaw * DEG + FACE, scale: m.height / 1.88, seed: (i * 0.37) % 1 };
    });
  }
  render(dt) {
    const { app, cam: C } = this, a = app.athletes, solo = !['teams', 'duel'].includes(this.scene), w = this.window || [0, 0, 1, 1]; this.t += dt; this.wait -= dt; if (this.hidden || this.wait > 0) { app.after(dt, 0); return; } this.cast();
    // the lens: the men fill the free part of the screen, whatever shape it has
    const aspect = app.width / app.height, free = Math.max(0.05, (w[2] - w[0]) * aspect / (w[3] - w[1])), n = this.men.length;
    const high = solo ? (free < 1.2 ? 1.16 : 1.5) : free < 0.7 ? 1.7 : free < 1.1 ? 1.5 : n < 3 ? 1.25 : 1.75, broad = solo ? (free < 1.2 ? 1.0 : 2.4) : n > 4 ? 4.7 : n > 2 ? 3.4 : 1.95, top = 2.03;     // metres that must fit; heads stay in
    const fov = 30, span = Math.max(high, broad / free), dist = span / (w[3] - w[1]) / (2 * Math.tan(fov * DEG / 2)), ang = FACE + Math.sin(this.t * 0.11) * 0.07 + (solo ? 0.16 : 0), ty = Math.max(top - span / 2, solo ? 1.0 : 0.94);
    const want = { x: AT.x + Math.sin(ang) * dist, y: solo ? 1.05 : 1.2, z: AT.z + Math.cos(ang) * dist, tx: AT.x, ty, tz: AT.z, sx: 1 - (w[0] + w[2]), sy: (w[1] + w[3]) - 1 }, k = C.fresh ? 1 : 1 - Math.exp(-6 * dt); C.fresh = false;
    for (const f in want) C[f] += (want[f] - C[f]) * k;
    const cam = app.camera; cam.position.set(C.x, C.y, C.z); cam.fov = fov; cam.aspect = aspect; cam.lookAt(C.tx, C.ty, C.tz);
    cam.setViewOffset(1000 * aspect, 1000, C.sx * 500 * aspect, C.sy * 500 * -1, 1000 * aspect, 1000); cam.updateMatrixWorld();

    let ball = null;
    this.men.forEach((m, i) => { strike(m.pose, this.W[i], { x: m.x, z: m.z, yaw: m.yaw, scale: m.scale, t: this.t, seed: m.seed }); a.setPose(i, this.W[i]); if (m.pose.ball) ball = i; });
    for (let i = 0; i < a.max; i++) a.setVisible(i, i < this.men.length);
    app.ball.group.visible = ball !== null; if (ball !== null) this.hold(this.men[ball], this.W[ball]);
    app.ground.group.visible = false; app.words.hide(); app.fx.update(dt); a.update(cam);
    app.world.update(dt, { camera: cam, focus: AT, excitement: 0.3, homeBias: 1, clock: 900, score: [0, 0] });
    app.after(dt, Math.atan2(C.tx - C.x, C.tz - C.z)); if (!app.covered) app.post.render(dt, { focusDist: dist - 0.2, dof: 0.5 });
  }
  /** The ball lies in the bend of the arm: along the forearm, against the ribs, its nose in the palm and the fingers spread over it. */
  hold(m, W) {
    const ALONG = 0.175, IN = 0.108, UP = 0.056, TILT = -0.10, TURN = -0.31;      // metres from the elbow, toward the body and up; the nose down and outward, into the hand
    const { left } = m.pose, e = B[left ? 'forearmL' : 'forearmR'] * 3, h = B[left ? 'handL' : 'handR'] * 3, in_ = left ? -1 : 1, p = W.p, d = norm([p[h] - p[e], p[h + 1] - p[e + 1], p[h + 2] - p[e + 2]]), k = m.scale;
    const side = [in_ * Math.cos(m.yaw), 0, -in_ * Math.sin(m.yaw)], dot = side[0] * d[0] + side[2] * d[2], n = norm([side[0] - d[0] * dot, -d[1] * dot, side[2] - d[2] * dot]), u = cross(d, n); // toward the body, and up, square to the forearm
    const up = u[1] < 0 ? [-u[0], -u[1], -u[2]] : u, at = (i) => p[e + i] + (d[i] * ALONG + n[i] * IN + up[i] * UP) * k;
    this.app.ball.set({ x: at(0), y: at(1), z: at(2) }, { x: d[0] + up[0] * TILT + n[0] * TURN, y: d[1] + up[1] * TILT + n[1] * TURN, z: d[2] + up[2] * TILT + n[2] * TURN }, 0.4);
  }
}
