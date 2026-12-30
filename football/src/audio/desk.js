// The sound desk: plays a list of cues, nothing else. What to play is decided in audio.js, so the same list sounds the same whether
// it is played as the game goes on or written to a file afterwards (tools/audio/render.mjs). A cue is a small plain object with
// k = its kind and, on a tape, at = its second; desk.cue(c, t) plays it at time t of the audio clock:
//   p  one sound: f file, c clip, i which of them, g loudness, p left/right, r speed, b bus, w wait, q rank, far, loop, id, skip
//   f  change a sound that is still going: id, g new loudness, s seconds, end = stop after it      l  a slow level: n, v, now
//   d  everything behind the field steps back for an instant: d depth, h hold, b back, o as if you covered your ears     t  somebody talks for s seconds
//   s  a sentence out of recorded parts: c clips, g pauses between them, v loudness, b booth or horn
//   m  the theme of the menus on or off     u  a click of the interface     v  the volume sliders
import { MARK, BANK, VOICES } from './bank.js';

const MANY = 26;                  // sounds at once, beds not counted: enough for a pile, few enough for a phone
const TRIM = { crowd: 0.86, hits: 1.5, field: 1.05, voices: 1.0, music: 0.72, ui: 0.6 };   // balance at equal slider settings
const BUSES = Object.keys(TRIM), url = (f) => new URL(`../../assets/audio/${f}`, import.meta.url);
export const FILES = ['field', 'crowd', 'beds', 'theme', 'band', 'men'].filter((n) => BANK[n]);

// ---------------------------------------------------------------- files
const bytes = new Map();
const get = (f) => { if (!bytes.has(f)) bytes.set(f, fetch(url(f)).then((r) => { if (!r.ok) throw new Error(`${f} ${r.status}`); return r.arrayBuffer(); }).catch((e) => { bytes.delete(f); throw e; })); return bytes.get(f); };
/** Fetch the files before anybody taps, so that sound starts at once when they do. */
export const prefetch = () => { for (const n of FILES) get(n + '.mp3').catch(() => {}); };
const decode = (ctx, buf) => new Promise((yes, no) => { const p = ctx.decodeAudioData(buf, yes, no); if (p && p.then) p.then(yes, no); });
/** Every file starts with a click at MARK seconds; decoders disagree about the silence in front of an MP3, so the click is looked for. */
function late(b) {
  const d = b.getChannelData(0), n = Math.min(d.length, Math.floor(b.sampleRate * 0.22)); let top = 0;
  for (let i = 0; i < n; i++) top = Math.max(top, Math.abs(d[i])); if (top < 0.1) return 0;
  for (let i = 0; i < n; i++) if (Math.abs(d[i]) > top * 0.5) return i / b.sampleRate - MARK; return 0;
}
async function sprite(ctx, name) {
  const raw = await get(name + '.mp3'); bytes.delete(name + '.mp3'); const buffer = await decode(ctx, raw), shift = late(buffer), clips = {};
  for (const k in BANK[name]) clips[k] = BANK[name][k].map(([s, d]) => [Math.max(0, s + shift), d]); return { buffer, clips };
}

/** The recorded voices: many minutes, so they stay packed and only the parts of the next sentence are decoded. The MP3 has frames of one
 *  size that do not lean on each other, so any run of them is a file of its own. voice.json: { file: { bytes, clips: { text: [frame, frames, lead, seconds] } } } */
export class Reel {
  constructor() { this.index = null; this.files = {}; this.ready = null; this.shift = undefined; this.keep = false; this.bufs = new Map(); }
  load() { if (!VOICES) return Promise.resolve(); return (this.ready = this.ready || (async () => { const j = await (await fetch(url('voice.json'))).json(); await Promise.all(Object.keys(j).map(async (n) => { this.files[n] = await get(n + '.mp3'); })); this.index = j; })().catch(() => { this.ready = null; })); }
  /** key is "file/text". */
  find(key) { const i = key.indexOf('/'), F = this.index && this.index[key.slice(0, i)]; return F && F.clips[key.slice(i + 1)]; }
  seconds(key) { const c = this.find(key); return c ? c[3] : 0; }
  async cut(ctx, file, frame, frames) { const n = this.index[file].bytes; return decode(ctx, this.files[file].slice(frame * n, (frame + frames) * n)); }
  async buffer(ctx, key) {
    if (this.bufs.has(key)) return this.bufs.get(key); const c = this.find(key), file = key.slice(0, key.indexOf('/')); if (!c) return null;
    if (this.shift === undefined) this.shift = this.cut(ctx, file, 0, 8).then(late, () => 0); const shift = await this.shift, b = await this.cut(ctx, file, c[0], c[1]), out = { b, at: Math.max(0, c[2] + shift), d: c[3] };
    this.bufs.set(key, out); if (!this.keep && this.bufs.size > 60) this.bufs.delete(this.bufs.keys().next().value); return out;
  }
}

/** seed: for the echo of the bowl, which is made of noise. */
export function createDesk(ctx, { reel = new Reel(), seed = 7 } = {}) {
  let x = seed; const noise = () => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x / 2147483648 - 1; };
  const node = (kind, o = {}, to) => { const n = ctx[`create${kind}`](); for (const k in o) { if (n[k] && n[k].setValueAtTime) n[k].value = o[k]; else n[k] = o[k]; } if (to) n.connect(to); return n; };
  const comp = (threshold, ratio, attack, release, knee, to) => node('DynamicsCompressor', { threshold, ratio, attack, release, knee }, to), panner = (pan, to) => (ctx.createStereoPanner && pan ? node('StereoPanner', { pan }, to) : to);

  // from the loudspeaker backwards: the big slider (last, so that the mix is the same at every volume), a trim, a stop that nothing passes, the slow hand of the man who mixes the broadcast, the sum
  const out = node('Gain', { gain: 1 }, ctx.destination), stop = comp(-4, 20, 0.001, 0.07, 0, node('Gain', { gain: 0.8 / 2 }, node('WaveShaper', { curve: soft(0.6, 0.86), oversample: '2x' }, out))), ride = comp(-22, 2.2, 0.018, 0.28, 14, stop), sum = node('Gain', { gain: 1 }, ride);
  // the blows go past his hand, straight to the stop: he would even them out, and nothing may be as loud as they are
  const beside = node('Gain', { gain: 1.9 }, stop), hard = node('Gain', { gain: 1 }, beside), harder = node('Gain', { gain: 1 }, hard);
  // the building steps back when somebody talks; hits, crowd and music each have their own way there
  const under = node('Gain', { gain: 1 }, sum), grass = node('Gain', { gain: 1 }, under), lift = node('Gain', { gain: 1 }, grass), ears = node('BiquadFilter', { type: 'lowpass', frequency: 20000, Q: 0.4 }, grass), dip = node('Gain', { gain: 1 }, ears), glue = comp(-20, 2.4, 0.03, 0.3, 14, dip);
  const room = node('Convolver', { normalize: true }, node('Gain', { gain: 0.9 }, grass)); room.buffer = bowl(ctx, 1.7, noise);
  const bus = {}, far = {}; for (const k of BUSES) bus[k] = node('Gain', { gain: 0.8 * TRIM[k] }, k === 'crowd' ? glue : k === 'music' ? dip : k === 'ui' ? sum : k === 'hits' ? harder : k === 'field' ? lift : grass);
  bus.front = node('Gain', { gain: 0.7 }, grass); bus.front.connect(node('Gain', { gain: 0.3 }, room)); // the crowd's answer to a hit comes through while the rest of it is gone
  for (const [k, v] of [['hits', 0.16], ['field', 0.2], ['voices', 0.3]]) { bus[k].connect(node('Gain', { gain: v }, room)); far[k] = node('BiquadFilter', { type: 'lowpass', frequency: 3400, Q: 0.4 }, bus[k]); }  // far away the air takes the top off a sound
  // the stadium loudspeakers: no real bass, no real top, and the stands answer one after the other
  const horn = (lo, hi, to) => node('BiquadFilter', { type: 'highpass', frequency: lo, Q: 0.6 }, node('BiquadFilter', { type: 'lowpass', frequency: hi, Q: 0.5 }, to));
  const speakers = node('Gain', { gain: 1 }, bus.music); speakers.connect(node('Gain', { gain: 0.3 }, room)); const pa = horn(130, 7200, speakers);
  const mast = node('Gain', { gain: 0.8 }, bus.voices), slap = node('BiquadFilter', { type: 'lowpass', frequency: 2300 }, mast), mic = horn(260, 4300, mast); mic.connect(node('Gain', { gain: 0.5 }, room));
  for (const [s, g, p] of [[0.137, 0.42, -0.7], [0.231, 0.36, 0.75], [0.364, 0.22, -0.5], [0.523, 0.13, 0.5]]) { const d = ctx.createDelay(1); d.delayTime.value = s; mic.connect(d); d.connect(node('Gain', { gain: g }, panner(p, slap))); }
  // the booth: a headset close to the mouth. Rumble off, words forward, one hand on the fader
  const mouth = node('Gain', { gain: 0.8 }, node('BiquadFilter', { type: 'highpass', frequency: 85, Q: 0.6 }, node('BiquadFilter', { type: 'peaking', frequency: 3100, Q: 0.8, gain: 2.5 }, comp(-24, 3, 0.004, 0.16, 8, node('Gain', { gain: 1 }, sum)))));

  const sprites = {}, live = [], held = new Map(); let beds = null, tune = null, talking = 0, shutTill = -1;
  const loading = Promise.all(FILES.map((n) => sprite(ctx, n).then((s) => { sprites[n] = s; if (n === 'beds') makeBeds(); }, (e) => console.warn('sound', n, e && e.message))));
  /** Three beds that never end, each playing three times at different places of the loop: mono files, a wide stadium. */
  const levels = { quiet: node('Gain', { gain: 0 }, bus.crowd), charged: node('Gain', { gain: 0 }, bus.crowd), roar: node('Gain', { gain: 0 }, bus.crowd) }, tone = {}; for (const k in levels) tone[k] = node('BiquadFilter', { type: 'lowpass', frequency: 6000, Q: 0.3 }, levels[k]);
  function makeBeds() {
    beds = sprites.beds; for (const k in levels) { const [[s, d]] = beds.clips[k]; [[-0.95, 0.95, 1], [0.95, 0.95, 0.985], [0, 0.6, 1.012]].forEach(([pan, gain, r], i) => { const n = ctx.createBufferSource(); n.buffer = beds.buffer; n.loop = true; n.loopStart = s; n.loopEnd = s + d; n.playbackRate.value = r; n.connect(node('Gain', { gain }, panner(pan, tone[k]))); n.start(0, s + (i * 0.37 + 0.05) * d); }); }
  }
  const params = { room: [grass.gain, hard.gain], lift: [lift.gain, harder.gain], quiet: [levels.quiet.gain], charged: [levels.charged.gain], roar: [levels.roar.gain], roarTop: [tone.roar.frequency], chargedTop: [tone.charged.frequency] };
  const fade = (v, t, g, s, end) => { v.g.gain.cancelScheduledValues(t); v.g.gain.setTargetAtTime(g, t, Math.max(0.004, s / 3)); if (end) { try { v.n.stop(t + s * 1.7); } catch { /* over */ } v.until = Math.min(v.until, t + s * 1.7); } };

  const play = {
    p(o, t) {
      const S = sprites[o.f], clip = S && S.clips[o.c]; if (!clip) return; for (let i = live.length - 1; i >= 0; i--) if (live[i].until < t) live.splice(i, 1);
      if (live.length >= MANY) { let w = -1; for (let i = 0; i < live.length; i++) if (live[i].rank < o.q && (w < 0 || live[i].rank < live[w].rank)) w = i; if (w < 0) return; fade(live[w], t, 0, 0.024, true); live.splice(w, 1); }
      const [s, d] = clip[o.i % clip.length], r = o.r || 1, at = t + (o.w || 0), n = ctx.createBufferSource(), g = node('Gain', { gain: o.g }), dest = o.b === 'pa' ? pa : o.b === 'horn' ? mic : o.far && far[o.b] ? far[o.b] : bus[o.b]; n.buffer = S.buffer; n.playbackRate.value = r; n.connect(g); g.connect(panner(o.p || 0, dest));
      if (o.loop) { n.loop = true; n.loopStart = s; n.loopEnd = s + d; n.start(at, s + (o.skip || 0) % d); } else if ((o.skip || 0) * r < d) n.start(at, s + (o.skip || 0) * r, d - (o.skip || 0) * r); else return;
      const v = { n, g, rank: o.q, until: o.loop ? Infinity : at + d / r }; live.push(v); if (o.id) { held.set(o.id, v); if (held.size > 30) held.delete(held.keys().next().value); }
    },
    f(o, t) { const v = held.get(o.id); if (v) { fade(v, t, o.g || 0, o.s, o.end); if (o.end) held.delete(o.id); } },
    l(o, t) { for (const p of params[o.n]) if (o.now) { p.cancelScheduledValues(t); p.setValueAtTime(o.v, t); } else p.setTargetAtTime(o.v, t, o.s || 0.12); },
    d(o, t) { const g = dip.gain, f = ears.frequency; if (t < shutTill && !o.o) return; g.cancelScheduledValues(t); g.setTargetAtTime(1 - o.d, t, 0.006); g.setTargetAtTime(1, t + o.h, o.b); if (o.o) { shutTill = t + o.h; f.cancelScheduledValues(t); f.setTargetAtTime(380, t, 0.012); f.setTargetAtTime(20000, t + o.h, o.b * 1.4); } },
    t(o, t) { talking = t + o.s; for (const [g, low] of [[under.gain, 0.56], [beside.gain, 1.5]]) { const up = low > 1 ? 1.9 : 1; g.cancelScheduledValues(t); g.setTargetAtTime(o.s ? low : up, t, o.s ? 0.09 : 0.35); if (o.s) g.setTargetAtTime(up, talking, 0.45); } },
    s(o, t) {
      const parts = o.c.map((k) => reel.buffer(ctx, k)); // decoding a sentence takes a few hundredths of a second: live it starts that much later, from a tape it is there already
      const go = (list) => { let at = Math.max(t, ctx.currentTime + 0.005); const first = at; const dest = o.b === 'horn' ? mic : mouth; list.forEach((p, i) => { if (!p) return; const n = ctx.createBufferSource(), g = node('Gain', { gain: 0 }, dest), e = at + p.d; n.buffer = p.b; n.connect(g); g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(o.v ?? 1, at + 0.006); g.gain.setValueAtTime(o.v ?? 1, e - 0.012); g.gain.linearRampToValueAtTime(0, e); n.start(at, p.at, p.d + 0.01); const v = { n, g, rank: 9, until: e }; said.push(v); at = e + (o.g?.[i] || 0); }); return first; };
      if (o.b !== 'horn') hush(t); const said = o.b === 'horn' ? [] : mouthful, turn = ++turns; pending = Promise.all(parts).then((l) => { if (o.b === 'horn' || turn >= cutAt) go(l); }, () => {});
    },
    x(o, t) { hush(t); }, // be quiet now
    m(o, t) { if (!o.on && tune) { const g = tune.g.gain; g.cancelScheduledValues(t); g.setTargetAtTime(0, t, 0.35); for (const n of tune.n) try { n.stop(t + 2.2); } catch { /* over */ } tune = null; } else if (o.on && !tune) { const g = node('Gain', { gain: 0 }, bus.music); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + 0.6); tune = { g, n: [], next: t + 0.12, part: 0 }; } },
    u(o, t) {
      const blip = (f0, f1, d, g, w = 0) => { const n = node('Oscillator', { type: 'triangle' }), a = node('Gain', { gain: 0 }, bus.ui); n.frequency.setValueAtTime(f0, t + w); n.frequency.exponentialRampToValueAtTime(f1, t + w + d); a.gain.setValueAtTime(0, t + w); a.gain.linearRampToValueAtTime(g, t + w + 0.003); a.gain.exponentialRampToValueAtTime(0.001, t + w + d); n.connect(a); n.start(t + w); n.stop(t + w + d + 0.02); };
      const tap = (c, g, r) => play.p({ f: 'field', c, i: 0, g, r, b: 'ui', q: 3 }, t);
      if (o.n === 'back') blip(520, 340, 0.07, 0.22); else if (o.n === 'confirm' || o.n === 'select') { tap('pads', 0.3, 1.5); blip(660, 990, 0.07, 0.16, 0.01); } else if (o.n === 'whoosh') tap('whoosh', 0.35, 1); else tap('pads', 0.13, 1.9);
    },
    v(o, t) { const s = o.now ? 0.001 : 0.03; out.gain.setTargetAtTime(o.master ?? 1, t, s); for (const k of BUSES) bus[k].gain.setTargetAtTime((o[k] ?? 0.8) * TRIM[k], t, s); bus.front.gain.setTargetAtTime((o.crowd ?? 0.8) * TRIM.crowd, t, s); mouth.gain.setTargetAtTime(o.booth ?? 0.8, t, s); },
  };
  let mouthful = [], turns = 0, cutAt = 0, pending = null;
  const hush = (t) => { cutAt = turns + 1; for (const v of mouthful) if (v.until > t) fade(v, t, 0, 0.05, true); mouthful = []; };
  /** The theme of the menus: four bars of waiting, eight of tune, again and again, each part laid over the end of the last. */
  function tick(t) {
    const S = sprites.theme; if (!tune || !S || t < tune.next - 1.2) return; if (tune.next < t) tune.next = t + 0.05; // the page was asleep
    const [[s, d]] = S.clips[tune.part % 2 ? 'main' : 'intro'], n = ctx.createBufferSource(), a = tune.next, g = node('Gain', { gain: 0 }, tune.g); n.buffer = S.buffer; g.gain.setValueAtTime(0, a); g.gain.linearRampToValueAtTime(1, a + 0.012); g.gain.setValueAtTime(1, a + d); g.gain.linearRampToValueAtTime(0, a + d + 0.03); n.connect(g); n.start(a, s, d + 0.05); tune.n.push(n); if (tune.n.length > 3) tune.n.shift(); tune.next = a + d; tune.part++;
  }
  return { loading, reel, tick, out, cue(c, t) { play[c.k]?.(c, t); }, get voices() { return live.length; }, get pending() { return pending; }, get beds() { return !!beds; } };
}

/** Straight up to a, then rounder and rounder, and never more than c. For signals halved in front of it, so that peaks of twice full scale still find their way. */
function soft(a, c) { const n = 2049, y = new Float32Array(n); for (let i = 0; i < n; i++) { const x = (i / (n - 1) * 2 - 1) * 2, m = Math.abs(x); y[i] = Math.sign(x) * (m < a ? m : a + (c - a) * Math.tanh((m - a) / (c - a))); } return y; }

/** A tape: { seconds, cues }. Waits until everything is there, then lays every cue at its second. For an offline context. */
export async function playTape(ctx, tape) {
  const desk = createDesk(ctx), cues = tape.cues; await desk.loading;
  const said = [...new Set(cues.flatMap((c) => (c.k === 's' ? c.c : [])))]; if (said.length) { await desk.reel.load(); desk.reel.keep = true; for (const k of said) await desk.reel.buffer(ctx, k); }
  let next = 0; for (const c of cues) { for (; next < c.at; next += 1) desk.tick(next); desk.cue(c, c.at); if (c.k === 's') await desk.pending; } for (; next < tape.seconds; next += 1) desk.tick(next); return desk;
}

/** The bowl: silence, two hard echoes from the stands, then a soft tail. */
function bowl(ctx, len, noise) {
  const n = Math.floor(ctx.sampleRate * len), b = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c); let lp = 0;
    for (let i = 0; i < n; i++) { const t = i / ctx.sampleRate, k = 0.6 - 0.45 * (t / len); lp += k * (noise() - lp); d[i] = t < 0.045 ? 0 : lp * Math.exp(-4.6 * t / len) * Math.min(1, (t - 0.045) * 20); }
    for (const [at, g] of [[0.092 + 0.013 * c, 0.9], [0.171 - 0.017 * c, 0.6], [0.263 + 0.02 * c, 0.35]]) { const i = Math.floor(at * ctx.sampleRate); for (let j = 0; j < 40; j++) d[i + j] += g * Math.exp(-j / 9) * (noise() * 0.6 + 0.3); }
  }
  return b;
}
