// Sound. Nothing is downloaded: the crowd, the pads, the whistle and the horn are all built here from oscillators, noise and
// small singing voices. createAudio() is silent until unlock() is called from a tap, as phones require.
import { crowdBuffer } from './crowd.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const rnd = (a, b) => a + Math.random() * (b - a);

export function createAudio() {
  let ctx = null, out, room, bus = {}, noise, lvl = { master: 1, crowd: 0.8, hits: 1, field: 0.8, voices: 0.8 }, crowd = null, view = null, swell = 0, swellTo = 0, hush = 0, lastPads = 0, busy = 0;

  function start() {
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext; if (!AC) return;
    ctx = new AC({ latencyHint: 'interactive' });
    out = ctx.createGain(); out.gain.value = lvl.master;
    const limit = ctx.createDynamicsCompressor(); limit.threshold.value = -9; limit.knee.value = 8; limit.ratio.value = 9; limit.attack.value = 0.003; limit.release.value = 0.22;
    out.connect(limit); limit.connect(ctx.destination);
    // the bowl: a long soft echo that everything on the field sends a little into
    room = ctx.createConvolver(); room.buffer = bowl(ctx, 1.9); const wet = ctx.createGain(); wet.gain.value = 0.5; room.connect(wet); wet.connect(out);
    for (const k of ['crowd', 'hits', 'field', 'voices', 'ui']) { bus[k] = ctx.createGain(); bus[k].gain.value = lvl[k] ?? 0.8; bus[k].connect(out); if (k === 'hits' || k === 'field') { const s = ctx.createGain(); s.gain.value = k === 'hits' ? 0.22 : 0.4; bus[k].connect(s); s.connect(room); } }
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    makeCrowd();
  }

  // ---------------------------------------------------------------- the crowd
  async function makeCrowd() {
    const [talk, roar] = [await crowdBuffer(ctx, 'talk'), await crowdBuffer(ctx, 'roar')], layer = (buf, rate) => {
      const g = ctx.createGain(), f = ctx.createBiquadFilter(); g.gain.value = 0; f.type = 'lowpass'; f.frequency.value = 5200;
      for (const at of [0, 0.47]) { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.playbackRate.value = rate * (at ? 0.94 : 1); s.connect(f); s.start(0, at * buf.duration); }
      f.connect(g); g.connect(bus.crowd); return { g, f };
    };
    crowd = { roar, talk: layer(talk, 1), loud: layer(roar, 0.96), wave: 0 };
  }
  /** One short voice of the whole place: a groan, a gasp, a cheer. */
  function shout(kind, gain) {
    if (!crowd) return; const t = ctx.currentTime, s = ctx.createBufferSource(), g = ctx.createGain(), f = ctx.createBiquadFilter(); s.buffer = crowd.roar; f.type = 'lowpass';
    const [rate, to, a, hold, rel, cut] = { groan: [0.86, 0.66, 0.12, 0.5, 1.1, 1500], ooh: [0.92, 1.02, 0.1, 0.35, 0.8, 2100], cheer: [1.06, 1.1, 0.16, 1.4, 2.4, 6000] }[kind];
    s.playbackRate.setValueAtTime(rate, t); s.playbackRate.linearRampToValueAtTime(to, t + a + hold + rel); f.frequency.value = cut; s.connect(f); f.connect(g); g.connect(bus.crowd);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + a); g.gain.setValueAtTime(gain, t + a + hold); g.gain.exponentialRampToValueAtTime(0.001, t + a + hold + rel); s.start(t, Math.random() * 3); s.stop(t + a + hold + rel + 0.1);
  }

  // ---------------------------------------------------------------- single sounds
  /** Where something is, as heard from the camera: how loud, and how far left or right. */
  function place(x, y, z, reach) {
    if (!view) return { g: 0.6, pan: 0 };
    const dx = x - view.x, dy = y - view.y, dz = z - view.z, d = Math.hypot(dx, dy, dz) || 1, right = (-dx * Math.cos(view.yaw) + dz * Math.sin(view.yaw)) / d;
    return { g: 1 / (1 + (d / reach) ** 1.5), pan: clamp(right * 0.8, -0.8, 0.8) };
  }
  function chain(to, gain, pan) { const g = ctx.createGain(), p = ctx.createStereoPanner ? ctx.createStereoPanner() : null; g.gain.value = gain; if (p) { p.pan.value = pan; g.connect(p); p.connect(to); } else g.connect(to); return g; }
  function hiss(to, t, { type = 'bandpass', f0, f1 = f0, q = 1, a = 0.002, d, gain }) {
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = noise; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(f1, t + d);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + a); g.gain.exponentialRampToValueAtTime(0.0008, t + a + d); s.connect(f); f.connect(g); g.connect(to); s.start(t, Math.random() * 1.5); s.stop(t + a + d + 0.02);
  }
  function tone(to, t, { type = 'sine', f0, f1 = f0, a = 0.002, d, gain }) {
    const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + d);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + a); g.gain.exponentialRampToValueAtTime(0.0008, t + a + d); o.connect(g); g.connect(to); o.start(t); o.stop(t + a + d + 0.02);
  }
  /** Plastic on plastic over a body: a crack, a rattle and a thump. force 0..1. */
  function pads(at, force) {
    const t = ctx.currentTime + 0.001, n = chain(bus.hits, at.g, at.pan), k = clamp(force, 0.05, 1), tune = rnd(0.88, 1.14);
    hiss(n, t, { f0: 2400 * tune, f1: 1100, q: 0.8, d: 0.035 + 0.05 * k, gain: 0.55 * k + 0.12 });
    for (const [f, g] of [[1350, 0.3], [2150, 0.2], [3300, 0.12]]) tone(n, t, { type: 'triangle', f0: f * tune * rnd(0.97, 1.03), f1: f * 0.93, d: 0.022 + 0.03 * k, gain: g * (0.3 + 0.7 * k) });
    if (k > 0.18) { tone(n, t, { f0: 130 * tune, f1: 46, d: 0.10 + 0.13 * k, gain: 0.95 * k }); hiss(n, t + 0.004, { type: 'lowpass', f0: 520, f1: 160, q: 0.6, d: 0.12 + 0.1 * k, gain: 0.75 * k }); }
    if (k > 0.45) for (let i = 0; i < 4; i++) hiss(n, t + 0.03 + i * rnd(0.018, 0.04), { f0: rnd(1500, 3800), q: 3, d: 0.018, gain: 0.16 * k });
  }
  function whistle(long) {
    const t = ctx.currentTime + 0.01, n = chain(bus.field, 0.16, 0.1), len = long ? 0.85 : 0.34, g = ctx.createGain(), trill = ctx.createOscillator(), deep = ctx.createGain(); trill.frequency.value = 31; deep.gain.value = 0.34; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.7, t + 0.018); g.gain.setValueAtTime(0.7, t + len - 0.05); g.gain.linearRampToValueAtTime(0, t + len);
    trill.connect(deep); deep.connect(g.gain); trill.start(t + 0.03); trill.stop(t + len - 0.04); g.connect(n);
    for (const [f, a] of [[2890, 0.6], [3140, 0.5], [5930, 0.1]]) { const o = ctx.createOscillator(), v = ctx.createGain(); v.gain.value = a; o.frequency.setValueAtTime(f * 0.94, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.03); o.connect(v); v.connect(g); o.start(t); o.stop(t + len); }
    hiss(n, t, { f0: 3000, q: 2.5, a: 0.02, d: len, gain: 0.18 });
  }
  function horn() {
    const t = ctx.currentTime + 0.25, n = chain(bus.field, 0.34, 0), f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(500, t); f.frequency.linearRampToValueAtTime(1500, t + 0.3); f.frequency.linearRampToValueAtTime(700, t + 2.1); f.connect(n);
    for (const k of [87.3, 130.8, 174.6, 220]) for (const c of [-3, 4]) { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sawtooth'; o.frequency.value = k; o.detune.value = c * 2; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.17, t + 0.12); g.gain.setValueAtTime(0.17, t + 1.7); g.gain.linearRampToValueAtTime(0, t + 2.1); o.connect(g); g.connect(f); o.start(t); o.stop(t + 2.2); }
  }
  /** Bark of a short word through a face mask. */
  function call(at, words) {
    let t = ctx.currentTime + 0.01; const n = chain(bus.voices, at.g, at.pan);
    for (const [pitch, f1, f2, d] of words) {
      const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sawtooth'; o.frequency.setValueAtTime(pitch * 1.12, t); o.frequency.exponentialRampToValueAtTime(pitch * 0.82, t + d);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.5, t + 0.018); g.gain.setValueAtTime(0.46, t + d * 0.6); g.gain.exponentialRampToValueAtTime(0.001, t + d);
      for (const [f, q, a] of [[f1, 5, 1], [f2, 8, 0.6], [2700, 9, 0.22]]) { const b = ctx.createBiquadFilter(), v = ctx.createGain(); b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q; v.gain.value = a; o.connect(b); b.connect(v); v.connect(g); }
      g.connect(n); o.start(t); o.stop(t + d + 0.02); hiss(n, t + d * 0.9, { type: 'highpass', f0: 3200, d: 0.03, gain: 0.07 }); t += d + 0.13;
    }
  }

  const on = {
    snap(e, P) { call(place(P(e.by).x, 1.6, P(e.by).z, 26), [[150, 620, 1180, 0.17]]); },
    hit(e) { pads(place(e.x, e.y, e.z, 20), e.impulse / 420); if (e.impulse > 300) shout('ooh', clamp((e.impulse - 240) / 500, 0.15, 0.55)); },
    pads(e) { const t = ctx.currentTime; if (t - lastPads < 0.03) return; lastPads = t; const a = place(e.x, e.y ?? 1.2, e.z, 13); a.g *= 0.6; pads(a, clamp((e.impulse || 120) / 900, 0.05, 0.42)); },
    tackle(e, P) { const p = P(e.on), n = place(p.x, 0.2, p.z, 16), c = chain(bus.hits, n.g, n.pan), t = ctx.currentTime + 0.05; hiss(c, t, { type: 'lowpass', f0: 700, f1: 200, q: 0.5, a: 0.02, d: 0.24, gain: 0.5 }); tone(c, t, { f0: 88, f1: 42, d: 0.16, gain: 0.5 }); },
    throw(e, P) { const p = P(e.by), n = place(p.x, 2, p.z, 13), c = chain(bus.field, n.g, n.pan); hiss(c, ctx.currentTime, { f0: 480, f1: 1500, q: 1.2, a: 0.05, d: 0.16, gain: 0.32 }); },
    catch(e, P) { const p = P(e.by), n = place(p.x, 1.5, p.z, 22), c = chain(bus.field, n.g, n.pan), t = ctx.currentTime; hiss(c, t, { f0: 1050, f1: 480, q: 0.9, d: 0.055, gain: 0.8 }); tone(c, t, { f0: 210, f1: 90, d: 0.06, gain: 0.5 }); swellTo = Math.max(swellTo, 0.35); },
    kick(e, P) { const p = P(e.by), n = place(p.x, 0.3, p.z, 28), c = chain(bus.field, n.g, n.pan), t = ctx.currentTime; tone(c, t, { f0: 165, f1: 58, d: 0.12, gain: 1 }); hiss(c, t, { f0: 1700, f1: 700, q: 0.8, d: 0.03, gain: 0.7 }); },
    incomplete() { whistle(false); }, whistle() { if (ctx.currentTime - busy > 0.5) whistle(false); busy = ctx.currentTime; },
    drop() { shout('groan', 0.5); }, fumble() { shout('ooh', 0.8); swellTo = 0.8; }, breakup() { shout('ooh', 0.3); },
    sack(e, P, home) { if (home < 0) { shout('cheer', 0.8); swellTo = 0.9; } else shout('groan', 0.6); },
    intercept(e, P, home) { if (home < 0) { shout('cheer', 0.9); swellTo = 1; } else shout('groan', 0.8); },
    touchdown(e, P, home) { whistle(true); if (home > 0) { horn(); shout('cheer', 1); swellTo = 1; } else shout('groan', 0.8); },
    fieldgoal(e, P, home) { if ((home > 0) === !!e.good) { shout('cheer', 0.7); swellTo = 0.8; } else shout('groan', 0.5); },
    post(e) { const n = place(e.x ?? 0, e.y ?? 6, e.z ?? 0, 40), c = chain(bus.field, Math.max(0.25, n.g), n.pan), t = ctx.currentTime; tone(c, t, { type: 'triangle', f0: 392, f1: 386, d: 0.7, gain: 0.8 }); tone(c, t, { f0: 1108, f1: 1096, d: 0.4, gain: 0.35 }); shout('ooh', 0.7); },
    blocked(e, P) { const p = P(e.by), n = place(p.x, 2, p.z, 24), c = chain(bus.field, n.g, n.pan), t = ctx.currentTime; tone(c, t, { f0: 240, f1: 110, d: 0.09, gain: 0.9 }); hiss(c, t, { f0: 1300, f1: 500, q: 0.8, d: 0.05, gain: 0.7 }); shout('ooh', 0.9); swellTo = 0.9; },
    muff() { shout('ooh', 0.8); swellTo = 0.7; }, flag(e, P, home) { if (e.dead) whistle(false); shout(home > 0 ? 'groan' : 'ooh', 0.25); }, twoMinute() { whistle(true); }, quarterEnd() { whistle(true); },
    firstDown(e, P, home) { if (home > 0) { shout('cheer', 0.4); swellTo = Math.max(swellTo, 0.5); } },
  };
  on.punt = on.kickoff = on.kick; on.fielded = on.catch;

  return {
    unlock() { if (!ctx) start(); if (ctx && ctx.state !== 'running') ctx.resume?.(); },
    suspend() { ctx?.suspend?.(); }, resume() { ctx?.resume?.(); },
    setVolumes(v) { Object.assign(lvl, Object.fromEntries(Object.entries(v).filter(([, x]) => Number.isFinite(x)))); if (!ctx) return; out.gain.setTargetAtTime(lvl.master, ctx.currentTime, 0.03); for (const k in bus) if (lvl[k] !== undefined) bus[k].gain.setTargetAtTime(lvl[k], ctx.currentTime, 0.03); },
    event(e, { sim, homeBias }) { if (!ctx || ctx.state !== 'running') return; const P = (id) => sim.players[id]?.p || sim.ball.p; view = view || null; on[e.type]?.(e, P, homeBias); },
    ui(name) { if (!ctx || ctx.state !== 'running') return; const t = ctx.currentTime, n = chain(bus.ui, 0.24, 0); if (name === 'back') tone(n, t, { type: 'triangle', f0: 620, f1: 420, d: 0.06, gain: 0.5 }); else if (name === 'confirm' || name === 'select') { hiss(n, t, { f0: 2600, q: 2, d: 0.02, gain: 0.6 }); tone(n, t, { type: 'triangle', f0: 880, f1: 1180, d: 0.07, gain: 0.45 }); } else hiss(n, t, { f0: 2100, q: 3, d: 0.018, gain: 0.55 }); },
    update(dt, s) {
      if (!ctx || !crowd || ctx.state !== 'running') return; view = s.camera;
      // home crowds go quiet for their own quarterback and make it hard for the other one
      const away = s.homeBias < 0, pre = s.phase === 'presnap'; hush += ((pre && !away ? 1 : 0) - hush) * Math.min(1, dt * 1.4);
      const din = pre && away ? 0.42 + (s.down >= 3 ? 0.42 : 0) : 0, want = clamp(Math.max((s.excitement - 0.25) * 1.05, din), 0, 1); swellTo = Math.max(0, swellTo - dt * 0.16); swell += (Math.max(want, swellTo) - swell) * Math.min(1, dt * (swellTo > swell ? 3.2 : 1.1));
      crowd.wave += dt; const breathe = 1 + 0.12 * Math.sin(crowd.wave * 0.7) + 0.08 * Math.sin(crowd.wave * 1.9 + 1), quiet = s.quiet ? 0.35 : s.screen === 'title' ? 0.6 : 1, t = ctx.currentTime;
      crowd.talk.g.gain.setTargetAtTime(0.30 * (1 - 0.35 * hush) * breathe * quiet, t, 0.12); crowd.loud.g.gain.setTargetAtTime((0.05 + 0.75 * swell ** 1.5) * (1 - 0.5 * hush) * breathe * quiet, t, 0.12); crowd.loud.f.frequency.setTargetAtTime(1700 + 5200 * swell, t, 0.2);
    },
    get state() { return ctx ? ctx.state : 'locked'; }, get context() { return ctx; },
  };
}

function bowl(ctx, len) {
  const n = Math.floor(ctx.sampleRate * len), b = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); let lp = 0; for (let i = 0; i < n; i++) { const t = i / ctx.sampleRate, k = 0.55 - 0.4 * (t / len); lp += k * ((Math.random() * 2 - 1) - lp); d[i] = t < 0.03 ? 0 : lp * Math.exp(-3.4 * t / len) * (1 + 0.5 * Math.sin(t * 23 + c)); } }
  return b;
}
