// The sound of the game: recorded hits, voices and crowds (sprites.js), mixed for a phone. createAudio() is silent until
// unlock() is called from a tap, as phones require. What the crowd feels is worked out in stands.js, the music in band.js.
import { prefetch, loadSprite } from './sprites.js';
import { Stands } from './stands.js';
import { Band } from './band.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), rnd = (a, b) => a + Math.random() * (b - a);
const MAX_VOICES = 22;           // sounds at once, beds not counted: enough for a pile, few enough for a phone
const BUSES = ['crowd', 'hits', 'field', 'voices', 'music', 'ui'];
const TRIM = { crowd: 1.0, hits: 1.35, field: 0.85, voices: 0.8, music: 1.05, ui: 0.6 };   // balance at equal slider settings
const FILES = ['field', 'crowd', 'beds', 'theme', 'band'];

/** options.context: a ready-made context, used by tests/pages/sound.html to render whole plays into a file. */
export function createAudio(options = {}) {
  let ctx = null, out, duck, grass, pa, lift, tune = null, bus = {}, far, room, sprites = {}, beds = null, view = null, sim = null, quiet = 1, closed = false, loading = null;
  const lvl = { master: 1, crowd: 0.8, hits: 1, field: 0.8, voices: 0.8, music: 0.7, ui: 1 }, live = [], last = {}, stands = new Stands(), steps = new Map();
  let lastPads = 0, padsIn = 0, lastPhase = '', sayAt = 0, nextNumber = 0, numberClip = 0, tick = 0, chantOn = null, talking = 0;
  const awake = () => ctx.state === 'running' || !!options.context;
  if (typeof fetch === 'function' && typeof window !== 'undefined') setTimeout(() => prefetch(FILES), 400);

  // ---------------------------------------------------------------- the desk
  function start() {
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext; if (!AC && !options.context) return;
    ctx = options.context || new AC({ latencyHint: 'interactive' });
    out = ctx.createGain(); out.gain.value = lvl.master;
    const glue = ctx.createDynamicsCompressor(), stop = ctx.createDynamicsCompressor();
    glue.threshold.value = -16; glue.knee.value = 12; glue.ratio.value = 2.2; glue.attack.value = 0.02; glue.release.value = 0.24; // evens out the stands only: a hit must not be turned down because the crowd is loud
    stop.threshold.value = -4; stop.knee.value = 0; stop.ratio.value = 20; stop.attack.value = 0.001; stop.release.value = 0.09;  // nothing leaves above full scale
    out.connect(stop); const trim = ctx.createGain(); trim.gain.value = 0.84; stop.connect(trim); trim.connect(ctx.destination);
    grass = ctx.createGain(); grass.connect(out); lift = ctx.createGain(); lift.connect(grass); duck = ctx.createGain(); glue.connect(duck); duck.connect(out);
    room = ctx.createConvolver(); room.normalize = true; room.buffer = bowl(ctx, 1.5); const wet = ctx.createGain(); wet.gain.value = 0.9; room.connect(wet); wet.connect(grass);
    for (const k of BUSES) { const g = bus[k] = ctx.createGain(); g.gain.value = (lvl[k] ?? 0.8) * TRIM[k]; g.connect(k === 'crowd' || k === 'music' ? glue : k === 'ui' ? out : k === 'hits' || k === 'field' ? lift : grass); }
    for (const [k, v] of [['hits', 0.2], ['field', 0.34], ['voices', 0.42]]) { const s = ctx.createGain(); s.gain.value = v; bus[k].connect(s); s.connect(room); }
    // the stadium loudspeakers: no real bass, no real top, and the bowl answers
    pa = ctx.createBiquadFilter(); pa.type = 'highpass'; pa.frequency.value = 130; pa.Q.value = 0.5; const horn = ctx.createBiquadFilter(), ring = ctx.createGain(); horn.type = 'lowpass'; horn.frequency.value = 7200; horn.Q.value = 0.4; ring.gain.value = 0.3; pa.connect(horn); horn.connect(bus.music); horn.connect(ring); ring.connect(room);
    // far away the air takes the top off a sound: one shared filter for each bus instead of one for each voice
    far = {}; for (const k of ['hits', 'field', 'voices']) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 3400; f.Q.value = 0.4; f.connect(bus[k]); far[k] = f; }
    loading = (async () => { for (const n of FILES) { try { sprites[n] = await loadSprite(ctx, n); if (n === 'beds') makeBeds(); } catch (e) { console.warn('sound', n, e && e.message); } } })();
  }

  /** Three beds that never end, each playing twice, left and right, half a loop apart: mono files, a wide stadium. */
  function makeBeds() {
    const { buffer, clips } = sprites.beds; beds = {};
    for (const k of ['quiet', 'charged', 'roar']) {
      const [[s, d]] = clips[k], g = ctx.createGain(), f = ctx.createBiquadFilter(); g.gain.value = 0; f.type = 'lowpass'; f.frequency.value = 6000; f.Q.value = 0.3; f.connect(g); g.connect(bus.crowd);
      [-0.85, 0.85].forEach((pan, i) => { const n = ctx.createBufferSource(); n.buffer = buffer; n.loop = true; n.loopStart = s; n.loopEnd = s + d; n.playbackRate.value = i ? 0.985 : 1; n.connect(panner(pan, f)); n.start(0, s + (i * 0.47 + 0.05) * d); });
      beds[k] = { g, f };
    }
  }
  function panner(pan, to) { if (!ctx.createStereoPanner) return to; const p = ctx.createStereoPanner(); p.pan.value = pan; p.connect(to); return p; }

  // ---------------------------------------------------------------- one sound
  /** Play a clip. o: { gain, pan, rate, bus, pick, wait, rank 0..3, dist, fade } rank decides who gives way when all voices are taken. */
  function play(file, clip, o = {}) {
    const S = sprites[file], list = S && S.clips[clip]; if (!list) return null;
    const now = ctx.currentTime; for (let i = live.length - 1; i >= 0; i--) if (live[i].until < now) live.splice(i, 1);
    const rank = o.rank ?? 1; if (live.length >= MAX_VOICES) { let w = -1; for (let i = 0; i < live.length; i++) if (live[i].rank < rank && (w < 0 || live[i].rank < live[w].rank)) w = i; if (w < 0) return null; const v = live[w]; try { v.g.gain.setTargetAtTime(0, now, 0.008); v.n.stop(now + 0.04); } catch { /* already over */ } live.splice(w, 1); }
    let i = o.pick; if (i === undefined) { i = (Math.random() * list.length) | 0; if (list.length > 1 && i === last[clip]) i = (i + 1 + ((Math.random() * (list.length - 1)) | 0)) % list.length; last[clip] = i; } else i %= list.length;
    const [s, d] = list[i], rate = o.rate || 1, t = now + (o.wait || 0), n = ctx.createBufferSource(), g = ctx.createGain(); n.buffer = S.buffer; n.playbackRate.value = rate; g.gain.value = o.gain ?? 1;
    const k = o.bus || 'field', dest = k === 'pa' ? pa : o.dist > 26 && far[k] ? far[k] : bus[k]; n.connect(g); g.connect(o.pan ? panner(o.pan, dest) : dest);
    if (o.loop) { n.loop = true; n.loopStart = s; n.loopEnd = s + d; n.start(t, s); } else n.start(t, s, d);
    const v = { n, g, rank, until: o.loop ? Infinity : t + d / rate }; live.push(v); return v;
  }
  /** The crowd is everywhere: the same voice twice, a few hundredths apart, left and right. */
  function crowd(clip, gain, pick, wait = 0) {
    const n = sprites.crowd?.clips[clip]?.length; if (!n || gain < 0.04) return; if (pick === undefined) { pick = (Math.random() * n) | 0; if (n > 1 && pick === last[clip]) pick = (pick + 1) % n; last[clip] = pick; }
    const r = rnd(0.97, 1.03); play('crowd', clip, { pick, gain: gain * 0.8, pan: -0.7, rate: r, wait, bus: 'crowd', rank: 3 }); play('crowd', clip, { pick, gain: gain * 0.8, pan: 0.7, rate: r * 1.011, wait: wait + 0.021, bus: 'crowd', rank: 3 });
  }
  /** Where something is, as heard from the camera: how loud, how far left or right. Field microphones keep it closer than it is. */
  const PLACE = { g: 0.6, pan: 0, d: 10 };
  function place(x, y, z, reach) {
    const o = PLACE; if (!view) { o.g = 0.6; o.pan = 0; o.d = 10; return o; }
    const dx = x - view.x, dy = y - view.y, dz = z - view.z, d = Math.hypot(dx, dy, dz) || 1; o.g = 0.36 + 0.64 / (1 + (d / reach) ** 1.6); o.d = d;
    o.pan = clamp((-dx * Math.cos(view.yaw) + dz * Math.sin(view.yaw)) / d * 0.85, -0.85, 0.85) * clamp(d / 6, 0, 1); return o;
  }
  /** Everything behind the field steps back for an instant, so a hit reads as big without being louder than full scale. */
  function dip(depth, hold = 0.1, back = 0.35) { const t = ctx.currentTime, g = duck.gain; g.cancelScheduledValues(t); g.setTargetAtTime(1 - depth, t, 0.006); g.setTargetAtTime(talking > t ? 0.62 : 1, t + hold, back); }

  // ---------------------------------------------------------------- music
  const band = new Band((clip, p) => { const v = play('band', clip, { gain: p.gain, bus: 'pa', rank: 3, loop: p.loop }); return v && { seconds: v.until - ctx.currentTime, fade(sec) { const t = ctx.currentTime; v.g.gain.cancelScheduledValues(t); v.g.gain.setTargetAtTime(0, t, sec / 3); try { v.n.stop(t + sec * 1.6); } catch { /* over */ } v.until = t + sec * 1.6; } }; });
  /** The theme of the menus: four bars of waiting, eight of tune, again and again, each part laid over the end of the last. */
  function theme(want) {
    const S = sprites.theme, t = ctx.currentTime; if (!S) return;
    if (!want) { if (tune) { tune.g.gain.cancelScheduledValues(t); tune.g.gain.setTargetAtTime(0, t, 0.35); const old = tune; tune = null; setTimeout(() => { for (const n of old.n) try { n.stop(); } catch { /* over */ } old.g.disconnect(); }, 2200); } return; }
    if (!tune) { const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.8, t + 0.6); g.connect(bus.music); tune = { g, n: [], next: t + 0.12, part: 0 }; }
    if (t < tune.next - 1.2) return; if (tune.next < t) tune.next = t + 0.05; // the page was asleep
    const [[s, d]] = S.clips[tune.part % 2 ? 'main' : 'intro'], n = ctx.createBufferSource(), g = ctx.createGain(), a = tune.next; n.buffer = S.buffer; g.gain.setValueAtTime(0, a); g.gain.linearRampToValueAtTime(1, a + 0.012); g.gain.setValueAtTime(1, a + d); g.gain.linearRampToValueAtTime(0, a + d + 0.03); n.connect(g); g.connect(tune.g); n.start(a, s, d + 0.05); tune.n.push(n); if (tune.n.length > 3) tune.n.shift(); tune.next = a + d; tune.part++;
  }

  // ---------------------------------------------------------------- what the field does
  function grunt(p, gain, wait = 0) { play('field', 'grunt', { gain: gain * p.g, pan: p.pan, dist: p.d, rate: rnd(0.9, 1.08), bus: 'voices', wait, rank: 1 }); }
  const on = {
    snap(e, P) { const q = P(e.by), p = place(q.x, 1.6, q.z, 24); if (!sim.play.special) play('field', 'hut', { gain: 1.1 * p.g, pan: p.pan, dist: p.d, rate: voiceOf(e.by), bus: 'voices', rank: 2 }); for (let i = 0; i < 4; i++) play('field', 'pads', { gain: 0.32 * p.g, pan: clamp(p.pan + rnd(-0.4, 0.4), -1, 1), rate: rnd(0.8, 1.05), wait: 0.16 + i * rnd(0.03, 0.06), bus: 'hits', rank: 1 }); },
    hit(e) {
      const p = place(e.x, e.y, e.z, 17), k = clamp((e.impulse - 60) / 520, 0, 1), big = e.impulse > 260;
      play('field', big ? 'big' : 'hit', { gain: (big ? 0.75 + 0.75 * k : 0.28 + 0.75 * k) * p.g, pan: p.pan * 0.7, dist: big ? 0 : p.d, rate: rnd(0.93, 1.07) * (big ? 1.02 - 0.1 * k : 1.04), bus: 'hits', rank: big ? 3 : 2 });
      if (big) { for (let i = 0; i < 3; i++) play('field', i ? 'pads' : 'hit', { gain: (0.55 + 0.4 * k) * p.g, pan: i ? p.pan * 0.5 + rnd(-0.3, 0.3) : -p.pan, rate: rnd(0.95, 1.25), wait: 0.022 + i * rnd(0.025, 0.04), bus: 'hits', rank: 2 }); dip(clamp(0.4 + 0.45 * k, 0, 0.78), 0.12 + 0.14 * k); }
      if (e.impulse > 150) grunt(p, 0.35 + 0.55 * k, 0.03);
    },
    pads(e) {
      const t = ctx.currentTime; if (t - lastPads > 0.25) padsIn = 0; if (t - lastPads < 0.035 || padsIn > 9) { if (t - lastPads > 0.12) padsIn = 0; return; } lastPads = t; padsIn++;
      const p = place(e.x, e.y ?? 1.2, e.z, 13), k = clamp((e.impulse || 120) / 420, 0.08, 1);
      play('field', k > 0.75 ? 'hit' : 'pads', { gain: (0.16 + 0.42 * k) * p.g, pan: p.pan, dist: p.d, rate: rnd(0.86, 1.14), bus: 'hits', rank: k > 0.5 ? 1 : 0 }); if (Math.random() < 0.16 * k + 0.05) grunt(p, 0.3, 0.02);
    },
    tackle(e, P) { const q = P(e.on), p = place(q.x, 0.2, q.z, 16); play('field', 'fall', { gain: 0.7 * p.g, pan: p.pan, dist: p.d, rate: rnd(0.9, 1.1), wait: 0.07, bus: 'hits', rank: 2 }); grunt(p, 0.4, 0.09); },
    breakTackle(e, P) { const q = P(e.by), p = place(q.x, 1.2, q.z, 13); play('field', 'pads', { gain: 0.7 * p.g, pan: p.pan, rate: rnd(0.95, 1.2), bus: 'hits', rank: 1 }); grunt(p, 0.55, 0.02); },
    stiffarm(e, P) { const q = P(e.by), p = place(q.x, 1.4, q.z, 13); play('field', 'pads', { gain: 0.8 * p.g, pan: p.pan, rate: 0.85, bus: 'hits', rank: 2 }); grunt(p, 0.45); },
    throw(e, P) { const q = P(e.by), p = place(q.x, 2, q.z, 11); play('field', 'whoosh', { gain: 1.9 * p.g, pan: p.pan, rate: clamp((e.speed || 18) / 19, 0.8, 1.35), bus: 'field', rank: 2 }); play('field', 'pads', { gain: 0.3 * p.g, pan: p.pan, rate: 1.25, bus: 'field' }); if (e.speed > 21) grunt(p, 0.4); },
    catch(e, P) { const q = P(e.by), p = place(q.x, 1.5, q.z, 22); play('field', 'catch', { gain: 2.3 * p.g, pan: p.pan, rate: rnd(0.96, 1.12), rank: 3 }); },
    handoff(e, P) { const q = P(e.to), p = place(q.x, 1.1, q.z, 11); play('field', 'catch', { gain: 0.35 * p.g, pan: p.pan, rate: 0.82 }); },
    breakup(e, P) { const q = P(e.by), p = place(q.x, 2, q.z, 20); play('field', 'catch', { gain: 1.1 * p.g, pan: p.pan, dist: p.d, rate: 1.25, rank: 2 }); },
    bounce(e) { const p = place(e.x, 0, e.z, 14); if (e.speed > 3) play('field', 'step', { gain: 0.6 * p.g, pan: p.pan, dist: p.d, rate: 1.2 }); },
    kick(e, P) { const q = P(e.by), p = place(q.x, 0.3, q.z, 26); play('field', 'kick', { gain: 1.3 * p.g, pan: p.pan, rate: rnd(0.95, 1.05), rank: 3 }); play('field', 'catch', { gain: 1.1 * p.g, pan: p.pan, rate: 0.78, rank: 3 }); dip(0.35, 0.08, 0.3); },
    post(e) { play('field', 'post', { gain: 0.9, pan: place(e.x ?? 0, e.y ?? 6, e.z ?? 0, 60).pan, rank: 3 }); dip(0.5, 0.3, 0.5); },
    blocked(e, P) { const q = P(e.by), p = place(q.x, 2, q.z, 26); play('field', 'big', { gain: 0.8 * p.g, pan: p.pan, rate: 1.25, bus: 'hits', rank: 3 }); dip(0.5, 0.15); },
    whistle(e) { whistle(e.why === 'incomplete' ? 0 : undefined); }, touchdown() { whistle('long', 0.12); }, twoMinute() { whistle('three'); }, quarterEnd() { whistle('long', 0.1); }, final() { whistle('long', 0.1); }, flag(e) { if (e.dead) whistle('three'); },
    timeout() { whistle('three'); }, spike(e, P) { const q = P(e.by), p = place(q.x, 0.5, q.z, 18); play('field', 'fall', { gain: 0.5 * p.g, pan: p.pan, rate: 1.4, wait: 0.2 }); },
  };
  on.punt = on.kickoff = on.kick; on.fielded = on.catch; on.recover = on.catch;
  let whistleAt = -9;
  function whistle(kind, wait = 0.03) { const t = ctx.currentTime; if (t - whistleAt < 0.7) return; whistleAt = t; const clip = typeof kind === 'string' ? kind : 'whistle'; play('field', clip, { gain: 0.3, pan: rnd(-0.35, 0.35), rate: rnd(0.98, 1.02), wait: wait + rnd(0, 0.06), rank: 2 }); }
  /** Every quarterback keeps his own voice. */
  const voiceOf = (id) => 0.93 + ((id * 37 + (sim?.players[id]?.num || 0) * 13) % 17) / 100;

  /** Replays and the film room have sound too: what is on the tape, slower and lower when the picture is. */
  let reel = null, reelAt = 0;
  function tape(f) {
    if (!f || !f.playing) { reel = null; return; } if (reel !== f || f.t < reelAt || f.t - reelAt > 0.4) { reel = f; reelAt = f.t; return; }
    const slow = clamp(0.5 + 0.5 * f.speed, 0.5, 1), b = f.ball.p;
    for (const e of f.tape.events) {
      if (e.at <= reelAt || e.at > f.t) continue;
      if (e.type === 'hit') { const p = place(e.x, e.y, e.z, 17), big = e.impulse > 240, k = clamp((e.impulse - 60) / 520, 0, 1); play('field', big ? 'big' : 'hit', { gain: (0.4 + 0.8 * k) * Math.max(0.5, p.g), pan: p.pan * 0.6, rate: slow * rnd(0.96, 1.03), bus: 'hits', rank: 3 }); if (big) dip(0.6, 0.25 / slow, 0.5); }
      else if (e.type === 'catch' || e.type === 'intercept' || e.type === 'kick' || e.type === 'throw') { const p = place(b.x, b.y, b.z, 22); play('field', e.type === 'intercept' ? 'catch' : e.type === 'throw' ? 'whoosh' : e.type, { gain: 1.2 * p.g, pan: p.pan, rate: slow, rank: 3 }); }
      else if (e.type === 'tackle') play('field', 'fall', { gain: 0.5, rate: slow, bus: 'hits', rank: 2 });
    }
    reelAt = f.t;
  }

  /** Before the snap: the quarterback calls numbers, the front talks. */
  function line(dt, s) {
    const g = sim.game; if (g.phase !== 'presnap' || sim.play.special) { nextNumber = 0; return; }
    const t = ctx.currentTime, qb = sim.players[sim.play.qb]; if (!qb) return;
    if (!nextNumber) { nextNumber = t + rnd(0.7, 1.4); numberClip = (Math.random() * 6) | 0; sayAt = 0; return; }
    if (t > nextNumber && sayAt < 4) { const p = place(qb.p.x, 1.7, qb.p.z, 22); play('field', 'number', { pick: numberClip, gain: 0.85 * p.g, pan: p.pan, dist: p.d, rate: voiceOf(qb.id) * 0.98, bus: 'voices', rank: 2 }); sayAt++; nextNumber = t + (sayAt % 2 ? rnd(0.62, 0.72) : rnd(2.2, 3.6)); if (sayAt === 2) { numberClip = (numberClip + 1 + ((Math.random() * 4) | 0)) % 6; const d = sim.players.find((e) => e.side === 'D' && (e.slot === 'MLB' || e.slot === 'SS')); if (d && Math.random() < 0.7) { const c = place(d.p.x, 1.7, d.p.z, 20); play('field', 'chatter', { gain: 0.42 * c.g, pan: c.pan, dist: c.d, rate: rnd(0.92, 1.02), wait: rnd(0.8, 1.5), bus: 'voices' }); } } }
  }
  /** Feet: the ball carrier, whoever chases him, and the user's man. One sound for each time a foot comes down in the animation. */
  function feet() {
    const c = sim.carrier(); let n = 0;
    for (const e of sim.players) {
      const v = Math.hypot(e.v.x, e.v.z), ph = e.anim?.phase; if (v < 3.2 || ph === undefined || e.state !== 'up') { steps.delete(e.id); continue; }
      const half = (ph * 2) | 0, was = steps.get(e.id); steps.set(e.id, half); if (was === undefined || was === half || n > 2) continue;
      const p = place(e.p.x, 0.1, e.p.z, 7), mine = c && c.id === e.id; if (!mine && p.d > 13) continue; n++;
      play('field', 'step', { gain: clamp(v / 9, 0.3, 1) * (mine ? 0.62 : 0.3) * Math.max(0, (p.g - 0.25) * 1.33), pan: p.pan, rate: rnd(0.88, 1.16), rank: 0 });
    }
  }

  const api = {
    unlock() { closed = false; if (!ctx) start(); if (ctx && ctx.state !== 'running' && !options.context) ctx.resume?.()?.catch?.(() => {}); },
    suspend() { closed = true; ctx?.suspend?.(); }, resume() { closed = false; ctx?.resume?.()?.catch?.(() => {}); },
    setVolumes(v) { for (const k in v) if (Number.isFinite(v[k])) lvl[k] = v[k]; if (!ctx) return; const t = ctx.currentTime; out.gain.setTargetAtTime(lvl.master, t, 0.03); for (const k in bus) bus[k].gain.setTargetAtTime((lvl[k] ?? 0.8) * TRIM[k], t, 0.03); },
    /** While somebody speaks, the stadium steps back. seconds: how long the sentence will take, 0 = finished. */
    speech(seconds) { if (!ctx) return; const t = ctx.currentTime; talking = seconds ? t + seconds : 0; duck.gain.cancelScheduledValues(t); duck.gain.setTargetAtTime(seconds ? 0.62 : 1, t, seconds ? 0.12 : 0.4); if (seconds) duck.gain.setTargetAtTime(1, t + seconds, 0.5); },
    event(e, s) {
      if (s.sim) sim = s.sim; if (!ctx || closed || !awake() || !sim) return;
      if (s.camera && !view) view = { x: s.camera.x, y: s.camera.y, z: s.camera.z, yaw: 0 };
      const P = (id) => sim.players[id]?.p || sim.ball.p; if (on[e.type]) on[e.type](e, P); band.event(e, sim);
      const c = stands.event(e, sim); if (c && ctx.currentTime - (last['at' + c.clip] || -9) > 0.5) { last['at' + c.clip] = ctx.currentTime; crowd(c.clip, c.gain, c.pick, c.wait + 0.05); }
    },
    ui(name) {
      if (!ctx || !awake()) return; const t = ctx.currentTime, blip = (f0, f1, d, g, at = 0) => { const o = ctx.createOscillator(), a = ctx.createGain(); o.type = 'triangle'; o.frequency.setValueAtTime(f0, t + at); o.frequency.exponentialRampToValueAtTime(f1, t + at + d); a.gain.setValueAtTime(0, t + at); a.gain.linearRampToValueAtTime(g, t + at + 0.003); a.gain.exponentialRampToValueAtTime(0.001, t + at + d); o.connect(a); a.connect(bus.ui); o.start(t + at); o.stop(t + at + d + 0.02); };
      if (name === 'back') blip(520, 340, 0.07, 0.22); else if (name === 'confirm' || name === 'select') { play('field', 'pads', { gain: 0.3, rate: 1.5, bus: 'ui' }); blip(660, 990, 0.07, 0.16, 0.01); } else if (name === 'whoosh') play('field', 'whoosh', { gain: 0.35, bus: 'ui' }); else play('field', 'pads', { gain: 0.13, rate: 1.9, bus: 'ui' });
    },
    update(dt, s) {
      if (s.sim) sim = s.sim; if (!ctx || closed || !awake() || !sim) return;
      view = view || {}; view.x = s.camera.x; view.y = s.camera.y; view.z = s.camera.z; view.yaw = s.camera.yaw;
      const g = sim.game, title = s.screen === 'title', still = s.quiet;
      const b = stands.update(still ? 0 : dt, sim, s.excitement);
      if (g.phase !== lastPhase) { if (g.phase === 'dead' && !still) { const c = stands.dead(sim); if (c && ctx.currentTime - (last['at' + c.clip] || -9) > 0.5) crowd(c.clip, c.gain, c.pick, c.wait); } lastPhase = g.phase; }
      if (!still && !title && !s.film) { line(dt, s); feet(); } tape(s.paused ? null : s.film);
      band.update(dt, sim, still || title); if ((tick = (tick + 1) % 5)) return; theme(title && !s.paused); if (!beds) return; // ten or so times a second is enough for the slow things
      const t = ctx.currentTime; quiet = s.paused ? 0 : still ? 0.3 : title ? 0.32 : 1; set(grass.gain, s.paused ? 0 : title ? 0.3 : 1, t); set(lift.gain, 1 + 0.55 * clamp(b.roar * 1.4 + b.charged * 0.35, 0, 1), t); const wave = 1 + 0.07 * Math.sin(t * 0.7) + 0.05 * Math.sin(t * 1.9 + 1);
      set(beds.quiet.g.gain, b.quiet * quiet * wave, t); set(beds.charged.g.gain, b.charged * quiet * wave * 0.9, t); set(beds.roar.g.gain, b.roar * quiet * (2 - wave) * 1.45, t); set(beds.roar.f.frequency, 2600 + 9000 * b.bright, t); set(beds.charged.f.frequency, 3000 + 7000 * b.bright, t);
      const want = still || title ? 0 : b.chant;
      if (want > 0.05 && !chantOn && sprites.crowd) { const a = play('crowd', 'defense', { loop: true, gain: 0, pan: -0.6, bus: 'crowd', rank: 3 }), c = play('crowd', 'defense', { loop: true, gain: 0, pan: 0.6, wait: 0.026, bus: 'crowd', rank: 3 }); if (a && c) chantOn = [a, c]; }
      if (chantOn) { for (const v of chantOn) v.g.gain.setTargetAtTime(want * 0.62, t, 0.25); if (want < 0.02) { for (const v of chantOn) { v.n.stop(t + 1); v.until = t + 1; } chantOn = null; } }
    },
    get state() { return ctx ? ctx.state : 'locked'; }, get context() { return ctx; }, get voices() { return live.length; }, get stands() { return stands; }, get band() { return { t: band.t, plan: band.plan.map((p) => p.clip), now: band.now && band.now.rank }; }, get loading() { return loading; }, get output() { return out; }, get levels() { return beds && { quiet: beds.quiet.g.gain.value, charged: beds.charged.g.gain.value, roar: beds.roar.g.gain.value }; },
  };
  const set = (p, v, t) => p.setTargetAtTime(v, t, 0.12);
  return api;
}

/** The bowl: silence, two hard echoes from the stands, then a soft tail. */
function bowl(ctx, len) {
  const n = Math.floor(ctx.sampleRate * len), b = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c); let lp = 0;
    for (let i = 0; i < n; i++) { const t = i / ctx.sampleRate, k = 0.6 - 0.45 * (t / len); lp += k * ((Math.random() * 2 - 1) - lp); d[i] = t < 0.045 ? 0 : lp * Math.exp(-4.6 * t / len) * Math.min(1, (t - 0.045) * 20); }
    for (const [at, g] of [[0.092 + 0.013 * c, 0.9], [0.171 - 0.017 * c, 0.6], [0.263 + 0.02 * c, 0.35]]) { const i = Math.floor(at * ctx.sampleRate); for (let j = 0; j < 40; j++) d[i + j] += g * Math.exp(-j / 9) * (Math.random() * 1.2 - 0.3); }
  }
  return b;
}
