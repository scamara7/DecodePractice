// Plays the game with a controller, looks for the best moments, and films them picture by picture.
//
//   node tools/play.mjs scout --seeds 1-12 [--seconds 70] [--json scout-%.json]   plays without painting and tells what happened, one line per play; the file is what tools/reel.mjs chooses from
//   node tools/play.mjs shots --seed 4 --at 12.5,18,31 --out dir   single pictures at those seconds
//   node tools/play.mjs strip --seed 4 --plays 3 --out dir [--every 0.4] [--touch]   whole plays, a picture every 0.4 s from the snap until the card is up; --touch: the picture a phone shows
//   node tools/play.mjs moment --seed 4 --seconds 90 [--n 3] [--big 0.3] --out dir    the next big hits as the player sees them, from the contact until the replay is over; --also 1920x1080,390x844: the replay in these windows too
//   node tools/play.mjs film  --seed 4 --from 8 --to 68 --out a.mp4 [--fps 60]   every picture painted in full, however long it takes
//   node tools/play.mjs sound --seed 4 --from 8 --to 68 --out a.json          only what the ear needs, for a film painted in pieces: the same seed is the same game in every page
//   node tools/play.mjs film  --title 2.4 --to 3 --out title.mp4                 the title page; the button is pressed after 2.4 s
//
// Common: --bare no drawn controller in the corner   --size 1920x1080 --tier ultra --home POR --away ORL --user 0 --time night|day|dusk --weather clear|rain|snow
//         --calls verts,izr,...   what he calls on offense, in this order (then the coach's pick)   --defense c3sky,...
//         --ask "expression"   the page answers it after every picture of shots and strip (window.PL.app, window.PL.sim)
//         --show scene,replay,card,deep   lets these run to their end instead of skipping them       --start kickoff|offense|defense   --goal 4: his first drive begins so many yards from the goal
//
// Nothing is staged: the hands in tools/play/pilot.js move a gamepad, the page reads it like any other. The page's clock
// (tools/play/page.js) moves one sixtieth of a second per picture, so a film is smooth no matter how slow the machine is, and the
// same seed gives the same game, painted or not. Next to a film stands <name>.json with everything the sound needs:
// node tools/audio/render.mjs <name>.json <name>.wav --lufs -16
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import { open } from './shoot.mjs';

const mode = process.argv[2], touch = process.argv.includes('--touch'), arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; }, list = (k) => (arg(k, '') ? arg(k, '').split(',') : []);
const FPS = +arg('fps', 60), size = arg('size', '1920x1080'), tier = arg('tier', 'ultra'), secs = +arg('seconds', 70), seeds = arg('seeds', arg('seed', '1')).split(',').flatMap((x) => { const [a, b] = x.split('-').map(Number); return b ? Array.from({ length: b - a + 1 }, (_, i) => a + i) : [a]; });
const setup = { tier, home: arg('home', 'POR'), away: arg('away', 'ORL'), user: +arg('user', 0), time: arg('time', 'night'), weather: arg('weather', 'clear'), difficulty: arg('difficulty', 'pro'), calls: list('calls'), defense: list('defense'), show: list('show'), start: arg('start', 'offense'), goal: +arg('goal', 0), fps: FPS, touch, diary: process.argv.includes('--diary'), follow: process.argv.includes('--follow') };
const t0 = Date.now(), say = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(1).padStart(7), ...a);

const store = `(() => { try { const k = 'padlevel.settings', s = JSON.parse(localStorage.getItem(k) || '{}'); localStorage.setItem(k, JSON.stringify({ ...s, tier: '${tier}', dynamicRes: false, showPad: ${!touch && !process.argv.includes('--bare')}, commentary: '${arg('voice', 'voice')}', hints: '${arg('tips', 'off')}' })); } catch { /* fine */ } })();`;
const S = await open({ page: 'index.html', size, dpr: +arg('dpr', 1), touch, timeout: 240000, init: store + fs.readFileSync(new URL('./play/page.js', import.meta.url), 'utf8') }), { tab, errors, close } = S;
let code = 0;
try {
  await tab.waitForFunction('window.READY === true', null, { timeout: 600000 });
  await tab.evaluate(async (o) => {
    const { createPilot } = await import('/tools/play/pilot.js'), app = window.PL.app, P = window.PLAY; app.manual = true; let blind = true;
    const post = app.post.render.bind(app.post), draw = app.renderer.render.bind(app.renderer); app.post.render = (...a) => { if (!blind) post(...a); }; app.renderer.render = (...a) => { if (!blind) draw(...a); };
    const FILM = window.FILM = { sound: [], pilot: null, plays: [], marks: [], n: 0 }, DT = 1 / o.fps, plain = (x) => JSON.parse(JSON.stringify(x ?? null, (k, v) => (typeof v === 'number' ? Math.round(v * 1000) / 1000 : v)));
    const TELL = new Set(['throw', 'catch', 'drop', 'breakup', 'intercept', 'incomplete', 'breakTackle', 'miss', 'juke', 'spin', 'hurdle', 'stiffarm', 'fumble', 'sack', 'hit', 'touchdown']), ear = app.audio && app.audio.event;
    if (ear) app.audio.event = (e, c) => { FILM.sound.push({ at: FILM.n * DT, me: app.userId, event: plain(e), ear: plain({ x: c.camera?.x, y: c.camera?.y, z: c.camera?.z, homeBias: c.homeBias }) }); if (o.diary && FILM.pilot && TELL.has(e.type || e.name)) FILM.pilot.note(`[${e.type || e.name}${e.contested ? ' contested' : ''}]`); };
    FILM.begin = async (seed) => {
      P.on = false; blind = false;                     // while the game is being set up time runs as usual, and the light that falls on the men from all around is painted: muted, they stand there black
      const was = app.session; app.bus.emit('startGame', { home: o.home, away: o.away, userTeam: o.user, time: o.time, weather: o.weather, minutes: 5, difficulty: o.difficulty, sim: { seed } });
      for (let i = 0; app.session === was && i < 9000; i++) await new Promise((r) => setTimeout(r, 60)); await app.building; await new Promise((r) => setTimeout(r, 60)); blind = true;      // another home team means another stadium, and its people are painted while it is built: muted too early, the stands stay empty
      P.take(3.6e6); app.time = 100; app.acc = app.linger = app.gave = 0; app.rate = app.speed = 1; { const d = app.director, keep = d.shakeScale; Object.assign(d, new d.constructor(app.camera)); d.shakeScale = keep; } P.plug(); /* nothing of the game before stays: not the clock, not the camera's swing */ FILM.pilot = createPilot(app, P, { seed: seed * 7 + 1, calls: o.calls, defense: o.defense, show: o.show, diary: o.diary }); FILM.plays.length = 0; FILM.n = 0; FILM.last = -1;
      if (o.start !== 'kickoff') { // straight to the first snap of a drive: the coin and the kick are played by the rules, only faster
        const want = o.start === 'offense'; let guard = 0; while (guard++ < 60000) { const g = window.PL.sim.game; if (g.phase === 'playcall' && (g.possession === o.user) === want && !app.show.scene && !window.PL.sim.play.special?.kind) break; FILM.frame(true); if (FILM.where && false) break; }
      }
      if (o.goal) { const g = window.PL.sim.game; g.begin({ t: g.possession, next: 'scrimmage', spot: 100 - o.goal, line: Math.min(100, 110 - o.goal), x: 0, down: 1, fresh: true }); }
      FILM.n = 0; FILM.sound.length = 0; FILM.marks.length = 0; FILM.pilot.log.length = 0;
    };
    FILM.frame = (hidden) => { blind = !!hidden; if (o.touch && app.ui.root.dataset.device !== 'touch') app.bus.emit('device', { kind: 'touch' }); P.step(DT); FILM.pilot.think(DT); app.update(DT); app.render(DT); if (!hidden || FILM.exact) P.settle(); FILM.n++; if (!app.session) return; const s = window.PL.sim, g = s.game, ph = app.show.scene ? 'scene' : app.replay ? 'replay' : g.phase; if (ph !== FILM.ph) { FILM.ph = ph; FILM.marks.push({ at: +(FILM.n * DT).toFixed(2), ph, no: g.playNo, off: s.play.offTeam, score: g.score.join('-') }); } if (g.phase === 'dead' && FILM.last !== g.playNo) { FILM.last = g.playNo; FILM.plays.push({ s: +(FILM.n * DT).toFixed(1), n: g.playNo, off: s.play.offTeam, call: s.play.off?.id, def: s.play.def?.id, why: g.result?.why, yards: +(g.result?.yards ?? 0).toFixed(1), t: +s.play.t.toFixed(1), score: g.score.join('-'), down: g.down, did: FILM.pilot.log.splice(0).map((x) => x.what === 'read' ? `\n            ${x.T} ${x.on} ${x.v}/${x.gap}${x.ready ? '' : '~'} looked ${x.ft} rush ${x.press} | ${x.all}` : x.what + (x.to ? `>${x.to}` : '')).join(' ') }); } };
    /** The title page, as somebody sees it who picks up the controller: it stands there, and after a while he presses the button. */
    FILM.title = (press) => { blind = false; P.take(); P.plug(); FILM.n = 0; FILM.sound.length = 0; FILM.pilot = { think() { const b = P.pad.buttons[0], on = FILM.n * DT > press && FILM.n * DT < press + 0.14; b.pressed = b.touched = on; b.value = on ? 1 : 0; }, log: [], note() {} }; };
    if (o.follow) { const F = FILM.frame; FILM.follow = []; const B = FILM.begin; FILM.begin = (x) => { FILM.follow = []; return B(x); }; FILM.frame = (h) => { F(h); const s = window.PL.sim, c = app.camera, u = s?.user, b = s?.ball?.p || s?.ball || {}, m = s?.men || s?.players || []; let sum = 0; for (const q of m) sum += (q.x ?? q.p?.x ?? 0) * 1.7 + (q.z ?? q.p?.z ?? 0); FILM.follow.push([s?.game?.phase, s?.tick ?? s?.t, b.x, b.z, sum, u?.camYaw, u?.moveX, u?.moveY, c?.position.x, c?.position.y, c?.position.z, c?.fov, app.replay ? 1 : 0, app.show?.scene ? 1 : 0, app.time, app.director?.yaw, window.PLAY.pad.axes[0], window.PLAY.pad.axes[1], window.PLAY.pad.axes[2], window.PLAY.pad.buttons.map((q) => (q.pressed ? 1 : 0)).join('')]); }; }
    FILM.run = (n, hidden) => { for (let i = 0; i < n; i++) FILM.frame(hidden); return FILM.n; };
  }, setup);
  say('ready');
  if (mode !== 'scout') await tab.evaluate(() => { window.FILM.exact = true; }); // what moves on the page moves on while nobody looks: every picture is the one it would have been
  const cdp = await tab.context().newCDPSession(tab), picture = async (q = 96) => Buffer.from((await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: q, optimizeForSpeed: true })).data, 'base64');
  const run = async (n, hidden) => { for (let k = 0; k < n; k += 600) await tab.evaluate(([m, h]) => window.FILM.run(m, h), [Math.min(600, n - k), hidden]); };
  // --ask "an expression": answered by the page after every picture of shots and strip. window.LOOK(at, from, fov) in it paints the moment through another lens; the answer is that picture (looks/1.jpg, 2.jpg ...)
  let looks = 0; const ask = async () => { if (!arg('ask')) return; const r = await tab.evaluate(arg('ask')), out = `${arg('out', '.')}/looks`; for (const x of [r].flat(2)) if (typeof x === 'string' && x.startsWith('data:image')) { fs.mkdirSync(out, { recursive: true }); fs.writeFileSync(`${out}/${++looks}.jpg`, Buffer.from(x.split(',')[1], 'base64')); console.log(`   look ${looks}`); } else if (x) console.log(JSON.stringify(x)); };
  await tab.evaluate(() => { window.LOOK = (at, from, fov = 30) => { const a = window.PL.app, c = a.camera, p = c.position.clone(), q = c.quaternion.clone(), f = c.fov; c.position.set(...from); c.lookAt(...at); c.fov = fov; c.updateProjectionMatrix(); c.updateMatrixWorld(); a.world.update(0, { camera: c, focus: { x: at[0], y: 1, z: at[2] }, excitement: 0.4, homeBias: 1, clock: 600, score: [0, 0] }); a.post.render(1 / 60, { focusDist: Math.hypot(at[0] - from[0], at[1] - from[1], at[2] - from[2]), dof: 0 }); const url = a.canvas.toDataURL('image/jpeg', 0.94); c.position.copy(p); c.quaternion.copy(q); c.fov = f; c.updateProjectionMatrix(); c.updateMatrixWorld(); return url; }; });
  for (const seed of seeds) {
    await tab.evaluate(([s, press]) => (press ? window.FILM.title(press) : window.FILM.begin(s)), [seed, +arg('title', 0)]); say(arg('title') ? 'title' : `seed ${seed}`);
    if (mode === 'scout') { await run(Math.round(secs * FPS), true); for (const p of await tab.evaluate(() => window.FILM.plays)) console.log(`   ${String(p.s).padStart(6)}s ${p.off === setup.user ? 'OFF' : 'DEF'} ${p.down}. ${p.call}/${p.def} ${p.why} ${p.yards} yd in ${p.t}s ${p.score} | ${p.did}`); say('played'); if (setup.follow) fs.writeFileSync(arg('json').replace('%', seed) + '.follow', JSON.stringify(await tab.evaluate(() => window.FILM.follow)));
      if (arg('json')) fs.writeFileSync(arg('json').replace('%', seed), JSON.stringify({ seed, setup, ...await tab.evaluate(() => ({ plays: window.FILM.plays, marks: window.FILM.marks, events: window.FILM.sound.filter((x) => /impact|beat|breakTackle|touchdown|sack|intercept|fumble|catch|throw|hurdle|stiffarm/.test(x.event?.type || x.event?.name || '')).map((x) => ({ at: +x.at.toFixed(2), me: x.me, ...x.event })) })) })); }
    else if (mode === 'shots') { const out = arg('out', '.'); fs.mkdirSync(out, { recursive: true }); let n = 0; for (const at of arg('at', '5').split(',').map(Number)) { const to = Math.round(at * FPS); await run(Math.max(0, to - n - 2), true); await run(2, false); n = to; fs.writeFileSync(`${out}/${seed}-${String(at).padStart(5, '0')}.jpg`, await picture()); say('picture', at); await ask(); } }
    else if (mode === 'strip') {
      const out = arg('out', '.'), every = Math.round(+arg('every', 0.4) * FPS), last = +arg('plays', 3), after = +arg('after', 2.4); fs.mkdirSync(out, { recursive: true }); let done = 0, open_ = '', guard = 0;
      while (done <= last && guard++ < 9000) {
        const g = await tab.evaluate(() => { const s = window.PL.sim, g = s.game; return { ph: g.phase, pt: g.phaseT, t: s.play.t, no: g.playNo, sp: !!s.play.special, scene: !!window.PL.app.show.scene, replay: !!window.PL.app.replay }; }), id = `${g.ph}${g.no}`;
        const take = !g.sp && !g.scene && (g.ph === 'live' || g.ph === 'dead' && (g.pt < after || g.replay) || g.ph === 'presnap' && g.pt > 0.7 && open_ !== id); if (!take) { await run(6, true); continue; } if (g.ph === 'live' && !open_.startsWith('live')) done++; if (open_.startsWith('live') && done > last) break; open_ = id;
        await run(2, false); const name = `${seed}-${String(g.no).padStart(2, '0')}-${g.ph === 'presnap' ? 'a' : g.ph === 'live' ? 'b' : 'c'}${(g.ph === 'live' ? g.t : g.pt).toFixed(1).padStart(4, '0')}`; fs.writeFileSync(`${out}/${name}.jpg`, await picture()); if (arg('ask')) console.log(name); await ask(); await run(every - 2, true);
        if (done === last && g.ph === 'dead' && g.pt + 0.4 > after && !g.replay) break;
      } for (const p of await tab.evaluate(() => window.FILM.plays)) console.log(`   ${p.n}. ${p.down}. down ${p.call}/${p.def} ${p.why} ${p.yards} yd in ${p.t}s | ${p.did}`);
    }
    else if (mode === 'moment') { // plays on until somebody is hit hard enough (a picture every few seconds, so that everything the play itself needs has been painted), and shows what the player sees from then on
      const out = arg('out', '.'), last = +arg('n', 3); fs.mkdirSync(out, { recursive: true }); let done = 0, left = Math.round(secs * FPS);
      while (done < last && left > 0) {
        const e = await tab.evaluate(([n, big]) => { const F = window.FILM; for (let i = 0; i < n; i++) { const k = F.sound.length; F.frame(i % 240 !== 239); for (let j = k; j < F.sound.length; j++) { const x = F.sound[j].event; if (x.type === 'impact' && x.big >= big) return { ...x, n: i }; } } return null; }, [Math.min(300, left), +arg('big', 0.3)]); left -= e ? e.n + 1 : 300; if (!e) continue;
        const name = `${out}/${seed}-${String(++done).padStart(2, '0')}-${e.name.replace(/ /g, '')}`; const had = await tab.evaluate(() => window.PL.app.renderer.info.programs.map((p) => p.id)); let k = 0, k2 = 0, n = 0; const shot = async (to) => { if (to - n > 2) await run(to - n - 2, true); await run(Math.min(2, to - n), false); n = to; fs.writeFileSync(`${name}-${String(k++).padStart(2, '0')}.jpg`, await picture(90)); };
        for (const t of [2, 5, 10, 16, 23, 31, 40, 50, 62, 78, 96, 116]) await shot(t); for (let i = 0; i < 40; i++) { const r = await tab.evaluate(() => !!window.PL.app.replay); if (r) await shot(n + 16); else if (i > 15) break; else { await run(10, true); n += 10; }
          if (r && !k2++) for (const s of list('also')) { // the same replay as another window would show it, in the moment after the contact
            const [w, h] = s.split('x').map(Number); await tab.setViewportSize({ width: w, height: h }); await tab.waitForFunction((x) => window.PL.app.width === x, w); await run(4, true); await tab.evaluate(() => { const { app } = window.PL; app.replay = null; app.show.replay(true); });
            for (let j = 0; j < 90; j++) { if (await tab.evaluate(() => { const R = window.PL.app.replay; return !!R?.hit && !!R.clips[R.i]?.hit && R.t > R.hit.at + 0.1; })) break; await run(5, true); } await run(2, false); fs.writeFileSync(`${name}-${s}.jpg`, await picture(90)); await run(40, true); await run(2, false); fs.writeFileSync(`${name}-${s}b.jpg`, await picture(90));
          } } const built = await tab.evaluate((ids) => window.PL.app.renderer.info.programs.filter((p) => !ids.includes(p.id)).map((p) => p.name || p.getUniforms().seq.map((u) => u.id).join(',').slice(0, 90)), had); say(name, e.big.toFixed(2), k, 'pictures, shaders built meanwhile:', built.length, built.join(' | ')); // (none may be: on Windows each one stops the picture)
      }
    }
    else if (mode === 'sound') { // the same moments without a picture: what the ear needs, in one go, for a film painted in pieces
      const from = Math.round(+arg('from', 0) * FPS), to = Math.round(+arg('to', 10) * FPS), out = arg('out', 'film.json'); await run(from, true); await tab.evaluate(async () => { window.FILM.sound.length = 0; await window.PL.app.audio.record(); }); await run(to - from, true);
      fs.writeFileSync(out, JSON.stringify(await tab.evaluate(() => ({ sound: window.PL.app.audio.tape(), events: window.FILM.sound, plays: window.FILM.plays })))); say('sound', out);
    }
    else if (mode === 'film') {
      const from = Math.round(+arg('from', 0) * FPS), to = Math.round(+arg('to', 10) * FPS), out = arg('out', 'film.mp4'); await run(Math.max(0, from - 30), true); await run(Math.min(30, from), false); await tab.evaluate(async () => { window.FILM.sound.length = 0; await window.PL.app.audio.record(); });
      const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-preset', 'slow', '-crf', arg('crf', '16'), '-pix_fmt', 'yuv420p', '-color_range', 'tv', out], { stdio: ['pipe', 'inherit', 'inherit'] });
      for (let i = from; i < to; i++) { await tab.evaluate(() => { window.FILM.frame(false); }); if (!ff.stdin.write(await picture())) await once(ff.stdin, 'drain'); if ((i - from) % 60 === 0) say(`${((i - from) / FPS).toFixed(0)} s of ${((to - from) / FPS).toFixed(0)}`); }
      ff.stdin.end(); await once(ff, 'close'); fs.writeFileSync(out.replace(/\.\w+$/, '.json'), JSON.stringify(await tab.evaluate(() => ({ sound: window.PL.app.audio.tape(), events: window.FILM.sound, plays: window.FILM.plays })))); say('film', out);
    }
  }
} catch (e) { console.error('FAILED', e.message.slice(0, 900)); code = 1; }
if (errors.length) { console.error(`page errors (${errors.length}):\n` + errors.slice(0, 8).join('\n')); code = 1; }
await close(); process.exit(code);
