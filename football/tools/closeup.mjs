// Close-ups of men at work: a lens at chest height, three to six metres away, and a strip of moments of one play on one sheet.
//   OUT=folder node tools/closeup.mjs <kind> <how many> [name] [--tier medium] [--dpr 1] [--size 460x420] [--cols 5] [--seed 1] [--pick 3,7] [--plays 8:powero:c1,...] [--off izr,duo] [--def c3sky] [--at ticks] [--spot yards] [--az degrees] [--r metres] [--h metres]
// kinds: tackle  the runner from just before the first contact until the pile has settled
//        hit     the hardest hits on a runner among --of 40 plays, tenth by tenth of a second
//        replay  what the game shows again after the plays with the biggest hits (--of 40): ten pictures of every replay
//        run     a blocker and his man at the point of attack, from the snap on       rush  a rusher and his blocker on a pass
//        help    a man on his feet and the one he pulls up (--nth 1: the second pair)
//        after   everybody round the ball from the whistle until the huddle           hand  the hand-off      throw  the passer
//        catch   the man the ball is thrown to                                         turn  a return after a turnover (searches for one)
//        move    a rusher who beats his blocker (--act swim, rip or bull)               act   anybody who does --act (jukeL, stiffarm, dive, spin ...),
//                                                                                       or an event or a hit of that name (fumble, save, Truck); a list goes with --plays
// The play runs first, tick by tick, and is recorded; then the moments that matter are painted from the best free angle. The same
// seed is the same play in Node (tools/bodycheck.mjs), so a number that looks wrong there can be looked at here.
import { open } from './shoot.mjs';
import fs from 'node:fs';
import os from 'node:os';
const OUT = process.env.OUT || `${os.tmpdir()}/pad-level`, A = process.argv.slice(2), opt = (k, d) => { const i = A.indexOf('--' + k); return i < 0 ? d : A[i + 1]; };
const kind = A[0] || 'tackle', count = +(A[1] || 4), name = A[2] && !A[2].startsWith('--') ? A[2] : kind, seed0 = +opt('seed', 1), size = opt('size', '460x420');
const RUNS = 'izr,ozr,split,duo,powero,counter,iso,stretch,toss,draw'.split(','), PASS = 'stick,slantflat,spacing,curlflat,levels,mesh,drive,texas,rbscreen,bubble,flood,dagger'.split(','), DEFS = 'c3sky,c1,c4,c2,fire3,c6,mike,c3buzz,tampa2,palms'.split(',');
const MIX = kind === 'tackle' || kind === 'hit' || kind === 'replay' || kind === 'after' || kind === 'help' ? RUNS.flatMap((r, i) => [r, PASS[i]]) : kind === 'run' || kind === 'hand' ? RUNS : PASS, offs = opt('off', '') ? opt('off').split(',') : MIX, defs = opt('def', '') ? opt('def').split(',') : DEFS;
const PLAYS = opt('plays') ? opt('plays').split(',').map((x) => x.split(':')) : null; // certain plays: --plays seed:offense:defense,...
const setup = (i) => (PLAYS ? { seed: +PLAYS[i][0], off: PLAYS[i][1], def: PLAYS[i][2], flip: false, spot: 30, hash: -2.5 } : { seed: seed0 + i, off: offs[i % offs.length], def: defs[(i * 3 + (i / 10 | 0)) % defs.length], flip: i % 2 === 1, spot: +opt('spot', 30 + (i * 13) % 40), hash: ((i % 3) - 1) * 2.5 });
/** The plays with the hardest hits on the man with the ball: found here, where a play costs a tenth of a second, and painted there. */
async function hardest(of, n) {
  const { scenario } = await import('../src/football/scenario.js'), motion = await import('../src/anim/motion.js'), L = []; await motion.loadMotion(new URL('../assets/anim/motion.bin', import.meta.url).href);
  for (let i = 0; i < of; i++) { const sim = scenario({ ...setup(i), animate: motion, settings: { fast: false, user: null, auto: true, quarterLen: 900, difficulty: 'pro' } }); for (let k = 0; k < 40; k++) sim.step(); sim.game.snap(); sim.takeEvents(); let J = 0; for (let k = 0; k < 1200 && sim.game.phase === 'live'; k++) { sim.step(); for (const e of sim.takeEvents()) if (kind === 'replay' ? e.type === 'impact' : e.type === 'hit' && sim.players[e.b].body) J = Math.max(J, e.big ?? e.impulse); } L.push({ i, J }); }
  return L.sort((a, b) => b.J - a.J).slice(0, n).map((x) => x.i);
}
fs.mkdirSync(OUT, { recursive: true }); const pick = PLAYS ? PLAYS.map((x, i) => i) : opt('pick') ? opt('pick').split(',').map(Number) : kind === 'hit' || kind === 'replay' ? await hardest(+opt('of', 40), count) : null; // the same numbers as on the sheets
const t0 = Date.now(), { tab, errors, close } = await open({ page: 'index.html', size, touch: false, dpr: +opt('dpr', 1), timeout: 200000 }), say = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(1), ...a);
try {
  await tab.waitForFunction('window.READY === true', null, { timeout: 90000 });
  await tab.evaluate(async (tier) => {
    const a = PL.app; a.manual = true; a.setSetting('tier', tier); a.setSetting('dynamicRes', false); const { scenario } = await import('/src/football/scenario.js'), { Recorder } = await import('/src/render/replay.js'), { makeWorldPose } = await import('/src/anim/skeleton.js'), { findAngle } = await import('/src/render/angles.js');
    await a.startGame({ home: 'POR', away: 'ORL', userTeam: null, time: 'night', weather: 'clear', minutes: 15 }); a.show.skip?.(); // the stadium, the kits
    const W = Array.from({ length: 22 }, makeWorldPose), ball = { p: { x: 0, y: 0, z: 0 }, axis: { x: 0, y: 0, z: 1 }, roll: 0 }, near = (P, x, z, r) => P.filter((q) => Math.hypot(q[0] - x, q[2] - z) < r);
    const play = (o) => { // one play, recorded: tape of bodies and ball, and a line of facts for every tick
      a.open({ seed: o.seed, settings: { user: null, auto: true, quarterLen: 900, difficulty: 'pro' } }); a.practice = true; a.enter('pass'); const s = a.session, sim = s.sim, rec = new Recorder(20), T = { rec, facts: [], ev: [], snap: 0, dead: -1, sim };
      Object.assign(sim.env, { traction: 1, ballGrip: 1, wind: { x: 0, z: 0 } }); scenario({ sim, off: o.off, def: o.def, flip: o.flip, spot: o.spot, hash: o.hash }); const g = sim.game, say = sim.emit.bind(sim); sim.emit = (type, e) => { T.ev.push({ type, ...e, k: T.facts.length }); return say(type, e); };
      for (let i = 0; i < 40; i++) a.tick(); g.snap(); let n = 0; for (let i = 0; i < 1200; i++) {
        a.tick(); if (T.dead < 0 && g.phase !== 'live') { T.dead = T.facts.length; if (o.linger) { sim.settings.user = 0; sim.settings.auto = false; } } // with somebody to wait for, the men have the time a user gives them
        if (T.dead >= 0 && n++ > (o.after ?? 2.6) * 60) break; if (T.dead >= 0 && g.phase !== 'dead' && g.phase !== 'playcall') break; rec.push(s.cur, s.ballCur, 0); const c = sim.carrier();
        T.facts.push({ c: c ? c.id : -1, men: sim.players.map((e) => ({ x: e.p.x, z: e.p.z, s: e.state, on: e.onField, team: e.team, body: !!e.body, hold: e.hold ? e.hold.c.id : -1, holds: e.holds ? e.holds.length : 0, eng: e.engaged ? (e.engaged.o === e ? e.engaged.d.id : e.engaged.o.id) : -1, act: e.act ? e.act.name : '' })) });
      }
      for (const e of sim.players) for (let i = 0; i < 22; i++) rec.scale[i] = sim.players[i].ph.scale; if (T.dead < 0) T.dead = T.facts.length - 1; T.slot = sim.players.map((e) => e.slot); T.qb = sim.play.qb; T.dir = sim.play.dir; T.losZ = sim.play.losZ; T.result = g.result; return T;
    };
    const paint = (T, ks, at, o) => { // the moments ks of a tape, seen from one side
      for (const m of a.extras.men) m.gone = true; const N = ks.length, moments = ks.map((k) => { const h = at(k), men = []; for (let i = 0; i < 22; i++) { const q = T.rec.where(k / 60, i, {}); men.push({ x: q.x, y: q.y, z: q.z, off: !T.facts[k].men[i].on }); } return { h, yaw: o.face ? o.face(k) : null, men }; });
      const L = o.az !== undefined ? { az: o.az * Math.PI / 180, r: o.r, h: o.h } : findAngle(moments, { skip: o.skip, radii: [o.r], heights: [o.h, o.h + 0.5], prefer: o.prefer ?? 1.3, fan: o.fan ?? 0.25, limit: 99, tanHalf: 0.3 }), w = a.canvas.width, h = a.canvas.height, cols = o.cols, rows = Math.ceil(N / cols);
      const sheet = document.createElement('canvas'); sheet.width = cols * (w + 4); sheet.height = rows * (h + 4); const c2 = sheet.getContext('2d'); c2.fillStyle = '#333'; c2.fillRect(0, 0, sheet.width, sheet.height); const A = a.athletes, cam = a.camera, px = Math.round(h / 24);
      A.live = false; a.ground.group.visible = false; a.words.hide(); a.ball.group.visible = true; ks.forEach((k, j) => {
        for (let i = 0; i < 48; i++) A.setVisible(i, i < 22 && T.facts[k].men[i].on); for (let i = 0; i < 22; i++) { T.rec.pose(k / 60, i, W[i]); A.setPose(i, W[i]); } T.rec.ballAt(k / 60, ball); a.ball.set(ball.p, ball.axis, ball.roll);
        const p = at(k); cam.position.set(p.x + Math.sin(L.az) * L.r, L.h, p.z + Math.cos(L.az) * L.r); cam.fov = o.fov; cam.aspect = w / h; cam.clearViewOffset(); cam.lookAt(p.x, o.ty ?? 0.85, p.z); cam.updateProjectionMatrix(); cam.updateMatrixWorld(); a.fx.update(0); A.update(cam);
        a.world.update(1 / 60, { camera: cam, focus: p, excitement: 0.4, homeBias: 1, clock: 600, score: [0, 0] }); a.post.render(1 / 60, { focusDist: L.r, dof: 0 }); const x = (j % cols) * (w + 4), y = Math.floor(j / cols) * (h + 4); c2.drawImage(a.canvas, x, y);
        c2.font = `bold ${px}px sans-serif`; const txt = `${(k / 60).toFixed(2)}  ${k >= T.dead ? '+' + ((k - T.dead) / 60).toFixed(2) : ''}  ${o.note ? o.note(k) : ''}`; c2.fillStyle = 'rgba(0,0,0,.6)'; c2.fillRect(x, y, c2.measureText(txt).width + 12, px * 1.4); c2.fillStyle = k >= T.dead ? '#ffd21f' : '#fff'; c2.fillText(txt, x + 6, y + px * 1.05);
      }); return { url: sheet.toDataURL('image/jpeg', 0.92), az: Math.round(L.az * 180 / Math.PI), cost: L.cost };
    };
    /** The replay itself, as the game plans and shows it: ten pictures, evenly spread. */
    const again = async (T, cols) => {
      const { planReplay } = await import('/src/app/highlights.js'), { Replay } = await import('/src/app/film.js'), s = a.session, w = a.canvas.width, h = a.canvas.height, L = a.world.stadium.shared, plan = planReplay(s.rec, s.sim, s.facts, w / h, true, L.uSun.value.x > 0 ? L.uSunDir.value : null); if (!plan) return { skip: 'nothing to show' };
      const len = (() => { const r = new Replay(s.rec, plan); let n = 0; while (!r.done && n < 900) { r.update(1 / 60); n++; } return n; })(), N = 10, sheet = document.createElement('canvas'); sheet.width = cols * (w + 4); sheet.height = Math.ceil(N / cols) * (h + 4); const c2 = sheet.getContext('2d'), px = Math.round(h / 24); let j = 0; a.replay = new Replay(s.rec, plan);
      for (let i = 0; i < len && j < N; i++) { if (i < Math.round((j + 0.35) * len / N)) { a.replay.update(1 / 60); a.show.shot(); a.director.update(1 / 60, a.replay.context(w / h)); continue; } a.render(1 / 60);
        const x = (j % cols) * (w + 4), y = Math.floor(j / cols) * (h + 4), r = a.replay; c2.drawImage(a.canvas, x, y); c2.font = `bold ${px}px sans-serif`; const txt = `${r.i + 1}/${plan.clips.length} ${(i / 60).toFixed(1)} s  x${r.speed.toFixed(2)}`; c2.fillStyle = 'rgba(0,0,0,.6)'; c2.fillRect(x, y, c2.measureText(txt).width + 12, px * 1.4); c2.fillStyle = '#fff'; c2.fillText(txt, x + 6, y + px * 1.05); j++; }
      a.replay = null; const hit = plan.hit; return { url: sheet.toDataURL('image/jpeg', 0.92), az: plan.clips.map((c) => Math.round(c.look.az * 180 / Math.PI)).join(' '), tell: `${plan.kind} ${hit ? hit.name + ' ' + hit.big.toFixed(2) : ''} ${(len / 60).toFixed(1)} s, cost ${plan.clips.map((c) => c.look.cost.toFixed(2)).join(' ')} h ${plan.clips.map((c) => c.look.h).join(' ')}` };
    };
    window.CLOSE = { play, paint, near, again };
  }, opt('tier', 'medium'));
  say('ready'); let made = 0;
  for (let n = 0; made < (pick ? pick.length : count) && n < (pick ? pick.length : count * 12); n++) {
    const i = pick ? pick[n] : n;
    const seed = PLAYS ? +PLAYS[i][0] : seed0 + i, o = { ...setup(i), after: kind === 'after' || kind === 'help' ? 9 : 2.6, linger: kind === 'after' || kind === 'help' };
    const r = await tab.evaluate(async ({ o, kind, i, V }) => {
      const { play, paint, again } = CLOSE, T = play(o); if (kind === 'replay') return again(T, V.cols); const F = T.facts, D = T.dead, end = F.length - 1, S = (id) => T.slot[id] ?? '-', at = (ks) => [...new Set(ks.map((k) => Math.max(0, Math.min(end, Math.round(k)))))];
      const own = T.ev.find((e) => e.type === 'tackle'), turned = T.ev.find((e) => e.type === 'intercept' || e.type === 'recover'), man = (id) => (k) => { const q = T.rec.where(k / 60, id, {}); return { x: q.x, y: q.y, z: q.z }; }, soft = (f) => (k) => { let x = 0, y = 0, z = 0; for (let j = -6; j <= 6; j++) { const q = f(Math.max(0, Math.min(end, k + j * 2))); x += q.x; y += q.y; z += q.z; } return { x: x / 13, y: y / 13, z: z / 13 }; };
      const info = (id) => (k) => { const m = F[k].men[id], q = F[k].men; let up = 0, bodies = 0; q.forEach((e, j) => { if (j !== id && e.on && Math.hypot(e.x - m.x, e.z - m.z) < 1.6) { if (e.body) bodies++; else up++; } }); return `${S(id)} ${m.body ? 'body' : m.s}${m.holds ? ' h' + m.holds : ''} up${up} bod${bodies}`; };
      let ks, who, view = { r: V.r ?? 4.6, h: V.h ?? 1.25, fov: 40, cols: V.cols, az: V.az };
      if (kind === 'tackle' || kind === 'hit' || kind === 'after' || kind === 'turn') {
        if (!own) return { skip: 'no tackle' }; if (kind === 'turn' && !turned) return { skip: 'no turnover' }; const id = own.on; let first = D; for (let k = D; k > 0 && k > D - 150; k--) if (F[k].men[id].holds || F[k].men[id].body) first = k; else if (first - k > 40) break; const h = T.ev.filter((e) => e.type === 'hit' && e.b === id && e.k < D && e.k > first - 30); if (h.length) first = kind === 'hit' ? h.reduce((a, b) => (b.impulse > a.impulse ? b : a)).k : Math.min(first, h[0].k);
        ks = kind === 'hit' ? at([-10, -3, 1, 5, 9, 14, 20, 27, 36, 50].map((t) => first + t)) : kind === 'after' ? at([0, 0.4, 0.9, 1.4, 1.9, 2.5, 3.1, 3.8, 4.6, 5.6].map((t) => D + t * 60)) : at([first - 14, first - 5, first + 3, first + 10, first + 18, first + 28, first + 40, first + 56, Math.max(first + 72, D + 20), Math.max(first + 95, D + 75)]);
        who = soft(man(id)); if (kind === 'after') { const p = who(D + 30); who = () => p; view = { ...view, r: V.r ?? 7, h: V.h ?? 1.7, fov: 46 }; } view.skip = [id]; view.note = info(id); const gain = T.result ? T.result.yards.toFixed(1) : ''; view.tell = `${S(id)} gain ${gain} first ${((first) / 60).toFixed(2)} whistle ${(D / 60).toFixed(2)} by ${S(own.by)}`;
      } else if (kind === 'help') { // one man pulls another up
        const L = T.sim.play.lift?.[V.nth]; if (!L) return { skip: 'nobody helped' }; const A = man(L.on), B = man(L.by); let k0 = end; for (let k = D; k < end; k++) if (F[k].men[L.on].s === 'getup') { k0 = k; break; }
        ks = at([-34, -14, 0, 9, 18, 30, 44, 58, 74, 104].map((t) => k0 + t)); who = soft((k) => { const p = A(k), q = B(Math.max(k, k0)); return { x: (p.x + q.x) / 2, y: 1, z: (p.z + q.z) / 2 }; }); const n = (k) => { const a = F[k].men[L.on], b = F[k].men[L.by]; return `${S(L.on)} ${a.body ? 'body' : a.s}  ${S(L.by)} ${b.s} ${Math.hypot(a.x - b.x, a.z - b.z).toFixed(2)}`; };
        view = { ...view, r: V.r ?? 3.4, skip: [L.on, L.by], note: n, face: (k) => { const p = A(k), q = B(k); return Math.atan2(q.x - p.x, q.z - p.z); }, prefer: Math.PI / 2, fan: 2.5 }; view.tell = `${S(L.by)} helps ${S(L.on)} at ${(k0 / 60).toFixed(2)}`;
      } else if (kind === 'run' || kind === 'rush') {
        const pairs = new Map(); for (let k = 10; k < Math.min(D, 150); k++) F[k].men.forEach((m, id) => { if (m.eng >= 0 && id < m.eng) { const key = id + ':' + m.eng, e = pairs.get(key) || { a: id, b: m.eng, n: 0, k0: k, close: 9 }; e.n++; const c = F[k].c >= 0 ? F[k].men[F[k].c] : null; if (c) e.close = Math.min(e.close, Math.hypot(c.x - m.x, c.z - m.z)); pairs.set(key, e); } });
        const L = [...pairs.values()].filter((e) => e.n > (kind === 'run' ? 35 : 60)).sort((x, y) => (kind === 'run' ? x.close - y.close : y.n - x.n)); if (!L.length) return { skip: 'no block' }; const e = L[i % Math.min(L.length, kind === 'run' ? 2 : 4)]; ks = at([-8, 2, 8, 16, 26, 38, 52, 68, 86, 108].map((t) => e.k0 + t * (kind === 'run' ? 0.9 : 1.35)));
        const A = man(e.a), B = man(e.b); who = soft((k) => { const p = A(k), q = B(k); return { x: (p.x + q.x) / 2, y: 1, z: (p.z + q.z) / 2 }; }); view = { ...view, r: V.r ?? 3.7, face: (k) => { const p = A(k), q = B(k); return Math.atan2(q.x - p.x, q.z - p.z); }, prefer: Math.PI / 2, fan: 2.5, skip: [e.a, e.b], note: (k) => `${S(e.a)}/${S(e.b)} ${F[k].men[e.a].eng === e.b ? 'locked' : 'free'} ${F[k].men[e.b].act}` }; view.tell = `${S(e.a)} on ${S(e.b)} from ${(e.k0 / 60).toFixed(2)} for ${(e.n / 60).toFixed(2)} s`;
      } else if (kind === 'move' || kind === 'act') {
        let ev = kind === 'move' ? T.ev.find((e) => e.type === 'beat' && e.move.startsWith(V.act)) : null; if (kind === 'act') for (let k = 1; k < end && !ev; k++) F[k].men.forEach((m, id) => { if (!ev && m.act.startsWith(V.act) && F[k - 1].men[id].act !== m.act) ev = { by: id, on: id, k }; });
        if (!ev && kind === 'act') { const x = T.ev.find((e) => e.name === V.act || e.type === V.act); if (x) ev = { by: x.by, on: x.on ?? x.by, k: x.k }; }
        if (!ev) return { skip: 'no ' + V.act }; const A = man(ev.on), B = man(ev.by), mid = (k) => { const p = A(k), q = B(k); return { x: (p.x + q.x) / 2, y: 1, z: (p.z + q.z) / 2 }; }; ks = at((kind === 'move' ? [-14, -5, 2, 6, 10, 14, 19, 25, 33, 46] : [-12, -5, 1, 5, 9, 14, 20, 28, 40, 55]).map((t) => ev.k + t));
        who = soft(mid); view = { ...view, r: V.r ?? 3.5, skip: [ev.on, ev.by], note: (k) => `${S(ev.by)} ${F[k].men[ev.by].act}` }; if (kind === 'move') Object.assign(view, { face: (k) => { const p = A(k), q = B(k); return Math.atan2(q.x - p.x, q.z - p.z); }, prefer: Math.PI / 2, fan: 2.5 }); view.tell = `${S(ev.by)} ${F[ev.k + 1]?.men[ev.by].act} at ${(ev.k / 60).toFixed(2)}`;
      } else {
        const ev = T.ev.find((e) => e.type === (kind === 'hand' ? 'handoff' : kind === 'throw' ? 'throw' : 'catch')); if (!ev) return { skip: 'no ' + kind }; const id = kind === 'hand' || kind === 'throw' ? T.qb : ev.by; ks = at((kind === 'throw' ? [-90, -60, -36, -20, -10, -4, 0, 5, 12, 24] : kind === 'hand' ? [-34, -20, -10, -4, 0, 4, 9, 16, 26, 40] : [-34, -20, -10, -4, 0, 4, 9, 16, 26, 40]).map((t) => ev.k + t));
        who = soft(man(id)); view.skip = [id, ev.to ?? -1]; view.note = (k) => `${S(id)} ${F[k].men[id].act} ${F[k].c >= 0 ? 'ball ' + S(F[k].c) : ''}`; view.tell = `${S(id)} event at ${(ev.k / 60).toFixed(2)}`;
      }
      if (V.at) ks = at(V.at); const P = paint(T, ks, who, view); return { ...P, tell: view.tell };
    }, { o, kind, i, V: { cols: +opt('cols', 5), az: opt('az') === undefined ? undefined : +opt('az'), r: opt('r') === undefined ? undefined : +opt('r'), h: opt('h') === undefined ? undefined : +opt('h'), at: opt('at') ? opt('at').split(',').map(Number) : null, act: ((L) => L[i % L.length])(opt('act', '').split(',')), nth: +opt('nth', 0) } });
    if (r.skip) { say('seed', seed, o.off, o.def, r.skip); continue; }
    const f = `${OUT}/${name}-${String(pick ? i : made).padStart(2, '0')}.jpg`; made++; fs.writeFileSync(f, Buffer.from(r.url.split(',')[1], 'base64')); say(f, `seed ${seed} ${o.off} v ${o.def}`, r.tell, `az ${r.az}`);
  }
} catch (e) { say('FAILED', e.message.slice(0, 900)); }
console.log('errors', errors.length, errors.slice(0, 5)); await close(); process.exit(0);
