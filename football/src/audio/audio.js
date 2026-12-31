// The sound of the game: listens to what happens and decides what is heard. It only writes cues; the desk (desk.js) plays them at
// once, and a tape can take them down: audio.record() starts one, audio.tape() returns it, a list with everything heard since then,
// booth and crowd included, that tools/audio/render.mjs turns into a file with the same desk. It runs on the time of the pictures, so a
// film painted slower than real time has the right sound. What the crowd feels is worked out in stands.js, the music in band.js.
// createAudio() is silent until unlock() is called from a tap, as phones require.
import { createDesk, prefetch, Reel } from './desk.js';
import { BANK } from './bank.js';
import { Stands } from './stands.js';
import { Band } from './band.js';
import { FOULS } from '../football/penalties.js';
import { YD } from '../core/units.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), r3 = (v) => Math.round(v * 1000) / 1000;

export function createAudio({ seed = (Date.now() % 1e9) } = {}) {
  let ctx = null, desk = null, view = null, sim = null, closed = false, T = 0, reelOf = null, from = 0, x = seed >>> 0, ids = 0;
  const lvl = { master: 1, crowd: 0.8, hits: 1, field: 0.8, voices: 0.8, music: 0.7, ui: 1, booth: 0.8 }, last = {}, mem = {}, stands = new Stands(), steps = new Map(), level = new Map(), going = [], reel = new Reel();
  let lastPads = 0, padsIn = 0, lastPhase = '', tick = 0, chantOn = null, flagBox = null, flags = 0, scatter = 0, tune = false;
  const rand = () => { x = (x + 0x6d2b79f5) >>> 0; let y = Math.imul(x ^ (x >>> 15), x | 1); y ^= y + Math.imul(y ^ (y >>> 7), y | 61); return ((y ^ (y >>> 14)) >>> 0) / 4294967296; }, rnd = (a, b) => a + rand() * (b - a), chance = (p) => rand() < p;
  const awake = () => (!!desk && ctx.state === 'running' && !closed) || !!reelOf;

  // ---------------------------------------------------------------- cues
  function cue(c) { if (reelOf) reelOf.push({ at: r3(T - from), ...c }); if (desk && !closed && ctx.state === 'running') desk.cue(c, ctx.currentTime); }
  /** A slow level: written down only when it has really moved. */
  function set(n, v, s) { const was = level.get(n); if (was !== undefined && Math.abs(v - was) < Math.max(0.004, Math.abs(was) * 0.012)) return; level.set(n, v); cue({ k: 'l', n, v: r3(v), ...(s ? { s } : null) }); }
  /** One of n that was not heard lately: of twelve blows the last six are out of the question. Every file remembers its own: the crowd's "defense" is one recording, the men's are three. */
  function other(f, clip, n) { const L = (mem[`${f} ${clip}`] ||= []), k = Math.min(6, n >> 1); let i = (rand() * n) | 0; for (let q = 0; q < n && L.includes(i); q++) i = (i + 1) % n; if (k) { L.push(i); if (L.length > k) L.shift(); } return i; }
  /** Play a clip. o: { gain, pan, rate, bus, pick, wait, rank 0..3, dist, loop } rank decides who gives way when all voices are taken. */
  function play(f, clip, o = {}) {
    const list = BANK[f] && BANK[f][clip]; if (!list || !(o.gain > 0.012)) return null; let i = o.pick;
    if (i === undefined) i = other(f, clip, list.length); else i %= list.length;
    const c = { k: 'p', f, c: clip, i, g: r3(o.gain), b: o.bus || 'field', q: o.rank ?? 1 }; if (o.pan) c.p = r3(clamp(o.pan, -1, 1)); if (o.rate && o.rate !== 1) c.r = r3(o.rate); if (o.wait) c.w = r3(o.wait); if (o.dist > 26) c.far = 1; if (o.loop) c.loop = 1;
    const long = list[i][1] / (o.rate || 1), until = o.loop ? Infinity : T + (o.wait || 0) + long, v = { id: 0, until, seconds: until - T, c, at: T + (o.wait || 0) }; if (o.loop || long > 1.4 || o.keep) { v.id = c.id = ++ids; for (let j = going.length - 1; j >= 0; j--) if (going[j].until < T) going.splice(j, 1); going.push(v); }
    cue(c); return v;
  }
  const fade = (v, s, g = 0) => { if (!v || v.until < T) return; if (g > 0) { v.c.g = r3(g); cue({ k: 'f', id: v.id, g: r3(g), s: r3(s) }); } else { v.until = T; cue({ k: 'f', id: v.id, s: r3(s), end: 1 }); } };
  /** The crowd is everywhere: the same voice twice, a few hundredths apart, left and right. */
  function crowd(clip, gain, pick, wait = 0, bus = 'crowd') {
    const n = BANK.crowd[clip]?.length; if (!n || gain < 0.04) return; if (pick === undefined) pick = other('crowd', clip, n);
    const r = rnd(0.97, 1.03); play('crowd', clip, { pick, gain: gain * 0.8, pan: -0.8, rate: r, wait, bus, rank: 3 }); play('crowd', clip, { pick, gain: gain * 0.8, pan: 0.8, rate: r * 1.013, wait: wait + 0.021, bus, rank: 3 });
  }
  const cheers = (c, wait) => { if (c && T - (last['at' + c.clip] ?? -9) > 0.5) { last['at' + c.clip] = T; crowd(c.clip, c.gain, c.pick, c.wait + wait, c.front && 'front'); } };
  /** Where something is, as heard from the camera: how loud, how far left or right. Field microphones keep it closer than it is. */
  const PLACE = { g: 0.6, pan: 0, d: 10 };
  function place(px, y, z, reach) {
    const o = PLACE; if (!view) { o.g = 0.6; o.pan = 0; o.d = 10; return o; }
    const dx = px - view.x, dy = y - view.y, dz = z - view.z, d = Math.hypot(dx, dy, dz) || 1; o.g = 0.36 + 0.64 / (1 + (d / reach) ** 1.6); o.d = d;
    o.pan = clamp((-dx * Math.cos(view.yaw) + dz * Math.sin(view.yaw)) / d * 0.85, -0.85, 0.85) * clamp(d / 6, 0, 1); return o;
  }
  /** Everything behind the field steps back for an instant, so a hit reads as big without being louder than full scale. */
  const dip = (d, h = 0.1, b = 0.35, shut) => cue({ k: 'd', d: r3(d), h: r3(h), b: r3(b), ...(shut && { o: 1 }) });
  const band = new Band((clip, p) => { const v = play('band', clip, { gain: p.gain, bus: 'pa', rank: 3, loop: p.loop }); return v && { seconds: v.seconds, fade: (s) => fade(v, s) }; }, rand);

  // ---------------------------------------------------------------- what the field does
  function grunt(p, gain, wait = 0) { play('field', 'grunt', { gain: gain * p.g, pan: p.pan, dist: p.d, rate: rnd(0.9, 1.08), bus: 'voices', wait, rank: 1 }); }
  function effort(p, gain, wait = 0) { play('field', 'effort', { gain: gain * p.g, pan: p.pan, dist: p.d, rate: rnd(0.93, 1.07), bus: 'voices', wait, rank: 1 }); }
  /** Men shouting at each other. who = their place. */
  function shout(clip, q, gain, wait = 0, rate = 1) { const p = place(q.x, 1.7, q.z, 20); return play('men', clip, { gain: gain * p.g, pan: p.pan, dist: p.d, rate: rate * rnd(0.96, 1.04), wait, bus: 'voices', rank: 2, keep: true }); }
  /** One blow, as loud, as deep and as rich as it was hard. The impulse runs from a brush (60) to a man leaving his feet (600). There are
   *  twelve heavy ones, each its own accident; under them lie more pads, more ground, the breath of the man, and the stadium steps back. */
  function blow(p, J, wait = 0, slow = 1) {
    const k = clamp((J - 50) / 500, 0, 1), big = J > 240, loud = 0.24 + 0.96 * k ** 0.75, hit = (f, gain, pan, rate, w, rank) => play('field', f, { gain: gain * p.g, pan, dist: big ? 0 : p.d, rate: rate * slow, wait: wait + w / slow, bus: 'hits', rank });
    hit(big ? 'big' : 'hit', loud * (big ? 1.12 : 1), p.pan * 0.6, rnd(0.95, 1.05) * (1.07 - 0.13 * k), 0, big ? 3 : 2);
    if (J > 110) hit('pads', 0.3 + 0.5 * k, p.pan * 0.4 + rnd(-0.3, 0.3), rnd(0.8, 1.12), rnd(0.014, 0.034), 1);
    if (big) { hit('pads', 0.35 + 0.35 * k, -p.pan * 0.5 + rnd(-0.4, 0.4), rnd(0.95, 1.3), rnd(0.05, 0.1), 1); if (k > 0.55) hit('boom', 0.9 * (k - 0.45), 0, rnd(1.1, 1.3), 0.004, 2); dip(clamp(0.4 + 0.42 * k, 0, 0.8), 0.14 + 0.16 * k, 0.4); }
    if (J > 150) grunt(p, 0.35 + 0.6 * k, wait + rnd(0.03, 0.07));
  }
  const on = {
    snap(e, P) {
      for (let i = later.length - 1; i >= 0; i--) if (later[i].talk) later.splice(i, 1); // nobody talks over a snap
      const q = P(e.by), p = place(q.x, 1.6, q.z, 24); if (!sim.play.special) { fade(line.v, 0.03); const V = voiceOf(sim.play.qb); if (!play('men', V + 'hut', { gain: 1.25 * p.g, pan: p.pan, bus: 'voices', rank: 3 })) play('field', 'hut', { gain: 1.1 * p.g, pan: p.pan, dist: p.d, bus: 'voices', rank: 2 }); if (sim.play.off?.kind === 'pass' && chance(0.45)) soon(rnd(0.7, 1), () => sim.game.phase === 'live' && !sim.play.thrown && shout('pass', defender(), 0.6)); }
      for (let i = 0; i < 5; i++) play('field', i ? 'pads' : 'hit', { gain: (i ? 0.34 : 0.26) * p.g, pan: p.pan + rnd(-0.45, 0.45), rate: rnd(0.8, 1.05), wait: 0.17 + i * rnd(0.03, 0.07), bus: 'hits', rank: 1 });
    },
    hit(e) { blow(place(e.x, e.y, e.z, 17), e.impulse); },
    // A hit with a name. From both sides it cracks twice. For the biggest the time stands and then runs slowly (src/app/impact.js): chest and ground
    // under the crack, and then the stadium is gone, as if somebody had covered your ears. Only the breath of the crowd gets through.
    impact(e) {
      const p = place(e.x, e.y, e.z, 17), m = e.big, him = sim.players[e.on], slow = m >= 0.45 && him.body && (him.hasBall || sim.game.phase !== 'live'); if (e.force < 300) return;
      if (e.name === 'Sandwich' || e.name === 'Blindside') play('field', 'big', { pick: e.name === 'Sandwich' ? 3 : 8, gain: (0.4 + 0.4 * m) * p.g, pan: -p.pan * 0.5, rate: rnd(0.92, 1.02), wait: e.name === 'Sandwich' ? 0.062 : 0.004, bus: 'hits', rank: 3 });
      if (m >= 0.3) play('field', 'boom', { gain: (0.35 + 0.6 * m) * p.g, pan: p.pan * 0.2, rate: 1.08 - 0.2 * m, wait: 0.006, bus: 'hits', rank: 3 }); if (slow) dip(0.93, 0.3 + 0.34 * m, 0.42, true); else if (m >= 0.45) dip(0.85, 0.24 + 0.1 * m, 0.45);
    },
    named(e) { if (e.more > 0.2) { const q = sim.players[e.on].p; play('field', 'whoosh', { gain: 0.9, pan: place(q.x, 1, q.z, 17).pan, rate: 0.6, bus: 'hits', rank: 1 }); } },
    pads(e) {
      if (T - lastPads > 0.25) padsIn = 0; if (T - lastPads < 0.035 || padsIn > 9) return; lastPads = T; padsIn++;
      const p = place(e.x, e.y ?? 1.2, e.z, 13), k = clamp((e.impulse || 120) / 420, 0.08, 1);
      play('field', k > 0.75 ? 'hit' : 'pads', { gain: (0.14 + 0.46 * k) * p.g, pan: p.pan, dist: p.d, rate: rnd(0.86, 1.14), bus: 'hits', rank: k > 0.5 ? 1 : 0 }); if (chance(0.16 * k + 0.05)) grunt(p, 0.3, 0.02);
    },
    tackle(e, P) { const q = P(e.on), p = place(q.x, 0.2, q.z, 16); play('field', 'fall', { gain: 0.7 * p.g, pan: p.pan, dist: p.d, rate: rnd(0.9, 1.1), wait: 0.07, bus: 'hits', rank: 2 }); grunt(p, 0.4, 0.09); },
    breakTackle(e, P) { const q = P(e.by), p = place(q.x, 1.2, q.z, 13); play('field', 'pads', { gain: 0.7 * p.g, pan: p.pan, rate: rnd(0.95, 1.2), bus: 'hits', rank: 1 }); grunt(p, 0.55, 0.02); },
    stiffarm(e, P) { const q = P(e.by), p = place(q.x, 1.4, q.z, 13); play('field', 'arm', { gain: 1.0 * p.g, pan: p.pan, rate: rnd(0.94, 1.06), bus: 'hits', rank: 2 }); effort(p, 0.8, 0.02); },
    // a cut: the foot is planted, the turf gives, the jersey swings round. A spin does it twice and cuts the air
    juke(e, P) { const q = P(e.by), p = place(q.x, 0.4, q.z, 13); play('field', 'cut', { gain: 1.15 * p.g, pan: p.pan, dist: p.d, rate: rnd(0.95, 1.12), rank: 2 }); effort(p, 0.5, 0.05); },
    spin(e, P) { const q = P(e.by), p = place(q.x, 0.4, q.z, 13); for (let i = 0; i < 2; i++) play('field', 'cut', { gain: (1.05 - 0.2 * i) * p.g, pan: p.pan, dist: p.d, rate: 0.9 + 0.15 * i, wait: 0.24 * i, rank: 2 }); play('field', 'whoosh', { gain: 0.7 * p.g, pan: p.pan, rate: 0.72, wait: 0.05 }); effort(p, 0.6, 0.08); },
    hurdle(e, P) { const q = P(e.by), p = place(q.x, 0.8, q.z, 13); play('field', 'cut', { gain: 1.1 * p.g, pan: p.pan, rate: 1.1, rank: 2 }); effort(p, 0.85); play('field', 'whoosh', { gain: 0.8 * p.g, pan: p.pan, rate: 0.8, wait: 0.1 }); play('field', 'step', { gain: 1.3 * p.g, pan: p.pan, rate: 0.8, wait: 0.62, rank: 1 }); },
    beat(e, P) { if (!e.runner) return; const q = P(e.on), p = place(q.x, 0.2, q.z, 13); play('field', e.fell ? 'fall' : 'cut', { gain: 0.6 * p.g, pan: p.pan, dist: p.d, rate: 1.1, wait: 0.1, bus: 'hits' }); },
    miss(e, P) { const q = P(e.by), p = place(q.x, 0.2, q.z, 12); play('field', 'fall', { gain: 0.42 * p.g, pan: p.pan, dist: p.d, rate: rnd(1.05, 1.2), wait: 0.16, bus: 'hits' }); effort(p, 0.45); },
    // a man put on his back, a receiver held up at the line, a runner who catches himself with one hand on the ground
    pancake(e, P) { const q = P(e.on), p = place(q.x, 0.3, q.z, 13); play('field', 'fall', { gain: 0.75 * p.g, pan: p.pan, dist: p.d, rate: rnd(0.82, 0.95), wait: 0.05, bus: 'hits', rank: 2 }); grunt(p, 0.5, 0.06); },
    jam(e, P) { const q = P(e.on), p = place(q.x, 1.3, q.z, 13); play('field', 'pads', { gain: 0.6 * p.g, pan: p.pan, dist: p.d, rate: rnd(1.05, 1.25), bus: 'hits', rank: 1 }); },
    save(e, P) { const q = P(e.by), p = place(q.x, 0.3, q.z, 13); play('field', 'cut', { gain: 0.8 * p.g, pan: p.pan, dist: p.d, rate: 0.85, rank: 1 }); effort(p, 0.55, 0.04); },
    meter(e) { if (e.step === 'power') cue({ k: 'u', n: 'move' }); },
    snapCaught(e, P) { const q = P(e.by), p = place(q.x, 1, q.z, 16); play('field', 'catch', { gain: 0.8 * p.g, pan: p.pan, rate: 1.12, rank: 2 }); },
    handoff(e, P) { const q = P(e.to), p = place(q.x, 1.1, q.z, 11); play('field', 'catch', { gain: 0.35 * p.g, pan: p.pan, rate: 0.82 }); if (chance(0.45)) shout('run', defender(), 0.5, 0.15); },
    fake() { const kick = !!sim.play.special; if (kick || chance(0.4)) shout('run', defender(), kick ? 0.8 : 0.45, kick ? 0.6 : 0.2); }, // (a punt that nobody kicks: they see it late, and then they all shout)
    pumpfake(e, P) { const q = P(e.by), p = place(q.x, 2, q.z, 11); play('field', 'whoosh', { gain: 1.1 * p.g, pan: p.pan, rate: 1.15, bus: 'field', rank: 1 }); play('field', 'pads', { gain: 0.3 * p.g, pan: p.pan, rate: 1.25, bus: 'field' }); if (chance(0.4)) shout('ball', defender(), 0.5, 0.15); },
    throw(e, P) { const q = P(e.by), p = place(q.x, 2, q.z, 11); play('field', 'whoosh', { gain: 1.9 * p.g, pan: p.pan, rate: clamp((e.speed || 18) / 19, 0.8, 1.35), bus: 'field', rank: 2 }); play('field', 'pads', { gain: 0.3 * p.g, pan: p.pan, rate: 1.25, bus: 'field' }); if (e.speed > 21) grunt(p, 0.4); if (chance(0.5) && !e.away) shout('ball', defender(), 0.6, 0.12); },
    catch(e, P) { const q = P(e.by), p = place(q.x, 1.5, q.z, 22); play('field', 'catch', { gain: 2.1 * p.g, pan: p.pan, rate: rnd(0.96, 1.12), rank: 3 }); },
    breakup(e, P) { const q = P(e.by), p = place(q.x, 2, q.z, 20); play('field', 'catch', { gain: 1.1 * p.g, pan: p.pan, dist: p.d, rate: 1.25, rank: 2 }); },
    fumble() { for (let i = 0; i < 2; i++) shout('loose', sim.ball.p, 0.8, 0.15 + i * 0.5); },
    squirt() { const q = sim.ball.p, p = place(q.x, 0.3, q.z, 16); play('field', 'catch', { gain: 0.8 * p.g, pan: p.pan, dist: p.d, rate: 0.85, rank: 1 }); shout('loose', q, 0.7, 0.15); }, // two hands on it, and it slips away again
    bounce(e) { const p = place(e.x, 0, e.z, 14); if (e.speed > 3) play('field', 'step', { gain: 0.6 * p.g, pan: p.pan, dist: p.d, rate: 1.2 }); },
    kick(e, P) { const q = P(e.by), p = place(q.x, 0.3, q.z, 26); play('field', 'kick', { gain: 1.3 * p.g, pan: p.pan, rate: rnd(0.95, 1.05), rank: 3 }); play('field', 'catch', { gain: 1.0 * p.g, pan: p.pan, rate: 0.78, rank: 3 }); dip(0.35, 0.08, 0.3); },
    post(e) { play('field', 'post', { gain: 0.9, pan: place(e.x ?? 0, e.y ?? 6, e.z ?? 0, 60).pan, rank: 3 }); dip(0.5, 0.3, 0.5); },
    blocked(e, P) { const q = P(e.by), p = place(q.x, 2, q.z, 26); play('field', 'big', { gain: 0.8 * p.g, pan: p.pan, rate: 1.25, bus: 'hits', rank: 3 }); dip(0.5, 0.15); },
    whistle(e) { whistle(e.why === 'incomplete' ? 0 : undefined); }, touchdown(e) { whistle('long', 0.12); if (e.team === (sim.settings.house || 0)) show('touchdown'); if (e.team) { play('crowd', 'cheer', { pick: 2, gain: 0.2, pan: 0.8, wait: 0.7, rank: 2 }); return; } horn(0.5); announce(['pa/Touchdown', 'pa/' + sim.teams[0].nick], 2.2, 2.8); }, twoMinute() { whistle('three'); announce(['pa/Two-minute warning'], 1.6); }, quarterEnd() { whistle('long', 0.1); }, final() { whistle('long', 0.1); if (sim.game.score[0] > sim.game.score[1]) horn(1.1); }, flag(e) { if (e.dead) whistle('three'); },
    timeout() { whistle('three'); announce(['pa/Timeout on the field'], 1.4); }, spike(e, P) { const q = P(e.by), p = place(q.x, 0.5, q.z, 18); play('field', 'fall', { gain: 0.5 * p.g, pan: p.pan, rate: 1.4, wait: 0.2 }); },
    // something is changed at the line: another play, another protection, another way for one receiver, another coverage
    audible(e) { if (e.off) word('kill'); }, adjust(e) { if (e.kind === 'coverage') shout('defense', defender(), 0.8, 0.05); else word('mike'); }, hotRoute() { word('call'); },
    firstDown() { if (sim.play.offTeam || sim.game.result?.why === 'touchdown' || T - (last.first ?? -99) < 30) return; last.first = T; announce(['pa/' + sim.teams[0].nick, 'pa/First down'], 1.1, 2.4); },
  };
  on.punt = on.kickoff = on.kick; on.fielded = on.catch; on.recover = on.catch; on.intercept = (e, P) => { on.catch(e, P); shout('loose', P(e.by), 0.6, 0.3); };
  /** The passer breaks off what he was saying and says this. */
  const word = (clip) => { const q = sim.players[sim.play.qb]; if (q) { fade(line.v, 0.05); line.v = shout(voiceOf(q.id) + clip, q.p, 0.9, 0.05); line.next = T + 1.5; } };
  const defender = () => { const L = sim.players.filter((e) => e.side === 'D' && (e.slot === 'MLB' || e.slot === 'SS' || e.slot === 'FS' || e.slot === 'WLB')); return (L[(rand() * L.length) | 0] || sim.players[0]).p; };
  let whistleAt = -9;
  function whistle(kind, wait = 0.03) { if (T - whistleAt < 0.7) return; whistleAt = T; const clip = typeof kind === 'string' ? kind : 'whistle'; play('field', clip, { gain: 0.36, pan: rnd(-0.35, 0.35), rate: rnd(0.98, 1.02), wait: wait + rnd(0, 0.06), rank: 2 }); }
  /** Every quarterback keeps his own voice. */
  const voiceOf = (id) => 'qb' + (((id * 37 + (sim?.players[id]?.num || 0) * 13) % 17) % 2) + '_';

  // ---------------------------------------------------------------- loudspeakers
  /** What comes a little later: { at, end: too late, f: do it, talk: seconds of speech }. */
  const later = []; let speakerTill = 0, boothTill = 0, calling = false;
  const soon = (wait, f) => later.push({ at: T + wait, end: Infinity, f, talk: 0 });
  /** A voice in all this noise: the louder the crowd or the band, the louder he is and the further the rest steps back. o: the sentence, s: its seconds. (lift: what they are about to do; the roar needs a moment, he does not.) */
  function over(o, s) { const r = Math.min(1, Math.max(0, stands.out.roar * 1.1, stands.numb ? 0 : (stands.lift - 0.25) / 0.65, band.playing ? 0.8 : 0)); cue({ k: 's', ...o, v: r3(o.v * (1 + 0.6 * r)) }); cue({ k: 't', s: r3(s), d: r3(0.56 - 0.2 * r) }); }
  /** Somebody speaks over the loudspeakers of the bowl. First the booth says what has happened, then it is his turn, and what else the booth has to say waits for him. */
  function announce(keys, wait, loud = 2) {
    if (!reel.seconds(keys[0]) || sim.settings.practice) return; const c = keys.filter((k) => reel.seconds(k)); const s = c.reduce((a, k) => a + reel.seconds(k) + 0.2, 0);
    later.push({ at: T + wait, end: T + wait + 4, talk: s, f: () => { speakerTill = T + s; over({ c, g: c.map(() => 0.2), v: loud, b: 'horn' }, s); } });
  }
  function duties() { for (let i = later.length - 1; i >= 0; i--) { const l = later[i]; if (T < l.at || l.talk && (calling || T < Math.max(boothTill, speakerTill)) && T < l.end) continue; later.splice(i, 1); if (T < l.end) l.f(); } }
  /** The horn on the scoreboard belongs to the home team, and every town has tuned its own. */
  const horn = (wait) => { const id = sim.teams[0].id; play('house', 'horn', { gain: 2, rate: 0.86 + 0.045 * ((id.charCodeAt(0) * 5 + id.charCodeAt(2)) % 7), bus: 'pa', wait, rank: 3 }); };
  /** What the house sets off (src/render/stadium-fire.js draws it): when the flames shoot up, then the rockets: first one, how many, seconds between them. A shell bursts far away: light first, sound a third of a second later. */
  const SHOW = { touchdown: [[0.05, 1.0, 1.95], 0.5, 7, 0.75], entrance: [[0.4, 1.9, 3.4, 4.9, 6.4], 0, 0, 0], win: [[0.1, 1.3], 0.2, 14, 0.6] };
  function show(kind) {
    const [jets, from, n, gap] = SHOW[kind]; for (const t of jets) soon(t, () => { for (const s of [-1, 1]) play('house', 'jet', { gain: 0.62, pan: 0.6 * s, rate: rnd(0.92, 1.06), wait: 0.02 * (s + 1), bus: 'front', rank: 3 }); });
    for (let i = 0; i < n; i++) soon(from + i * gap + rnd(0.32, 0.6), () => play('house', 'shell', { gain: rnd(0.4, 0.75), pan: rnd(-0.7, 0.7), rate: rnd(0.86, 1.12), bus: 'front', rank: 2 }));
  }
  /** The referee switches his microphone on once the captain has chosen: "Holding, offense. Ten yard penalty. Repeat second down." */
  function referee() { const g = sim.game, n = g.box.flags?.length || 0; if (g.box !== flagBox) { flagBox = g.box; flags = n; } if (n > flags) { flags = n; announce(penalty(sim, g.box.flags[n - 1]), 1.3, 2.2); } }

  /** Replays and the film room have sound too: what is on the tape, slower and lower when the picture is. */
  let film = null, filmAt = 0;
  function tape(f) {
    if (!f || !f.playing) { film = null; return; } if (film !== f || f.t < filmAt || f.t - filmAt > 0.4) { film = f; filmAt = f.t; return; }
    const slow = clamp(0.5 + 0.5 * f.speed, 0.5, 1), b = f.ball.p;
    for (const e of f.tape.events) {
      if (e.at <= filmAt || e.at > f.t) continue;
      if (e.type === 'hit') { const p = place(e.x, e.y, e.z, 17); p.g = Math.max(0.55, p.g); blow(p, e.impulse, 0, slow); if (e.impulse > 330) { play('field', 'boom', { gain: 0.7, rate: slow, wait: 0.006, bus: 'hits', rank: 3 }); dip(0.9, 0.3 / slow, 0.5, true); } }
      else if (e.type === 'catch' || e.type === 'intercept' || e.type === 'kick' || e.type === 'throw') { const p = place(b.x, b.y, b.z, 22); play('field', e.type === 'intercept' ? 'catch' : e.type === 'throw' ? 'whoosh' : e.type, { gain: 1.2 * p.g, pan: p.pan, rate: slow, rank: 3 }); }
      else if (e.type === 'tackle') play('field', 'fall', { gain: 0.5, rate: slow, bus: 'hits', rank: 2 });
    }
    filmAt = f.t;
  }

  /** Before the snap: he names the middle linebacker, calls a colour and a number, sets them; the defense shouts its own. */
  const line = { on: false, next: 0, n: 0, v: null, pick: 0 };
  function cadence() {
    const g = sim.game, L = line; if (g.phase !== 'presnap' || sim.play.special) { L.on = false; return; }
    const qb = sim.players[sim.play.qb]; if (!qb) return; if (!L.on) { L.on = true; L.n = chance(0.4) ? 0 : 1; L.next = T + rnd(0.25, 0.6); L.pick = (rand() * 8) | 0; if (chance(0.8)) shout('defense', defender(), 0.55, rnd(0.5, 1.6)); return; }
    if (T < L.next) return; const V = voiceOf(qb.id), p = place(qb.p.x, 1.7, qb.p.z, 22), say = (clip, pick) => play('men', V + clip, { pick, gain: 1.1 * p.g, pan: p.pan, bus: 'voices', rank: 2, keep: true }), kind = L.n === 0 ? 'mike' : L.n % 2 ? 'call' : 'set';
    if (!BANK.men) { play('field', 'number', { gain: 0.85 * p.g, pan: p.pan, dist: p.d, bus: 'voices', rank: 2 }); L.next = T + rnd(1.6, 3); return; }
    if (kind === 'call' && L.n > 1) L.pick += 1 + ((rand() * 3) | 0); L.v = say(kind, kind === 'mike' ? undefined : kind === 'call' ? L.pick : undefined); L.n++; L.next = L.v ? L.v.until + (kind === 'mike' ? rnd(0.35, 0.6) : kind === 'call' ? rnd(0.25, 0.4) : rnd(2.4, 3.8)) : T + 2;
    if (kind === 'set' && chance(0.5)) shout('defense', defender(), 0.45, rnd(0.8, 1.6));
  }
  /** Feet: the ball carrier, whoever chases him, and the user's man. One sound for each time a foot comes down in the animation. */
  function feet() {
    const c = sim.carrier(); let n = 0;
    for (const e of sim.players) {
      const v = Math.hypot(e.v.x, e.v.z), ph = e.anim?.phase; if (v < 3.2 || ph === undefined || e.state !== 'up') { steps.delete(e.id); continue; }
      const half = (ph * 2) | 0, was = steps.get(e.id); steps.set(e.id, half); if (was === undefined || was === half || n > 2) continue;
      const p = place(e.p.x, 0.1, e.p.z, 7), mine = c && c.id === e.id; if (!mine && p.d > 13) continue; n++;
      play('field', 'step', { gain: clamp(v / 9, 0.3, 1) * (mine ? 0.8 : 0.4) * Math.max(0, (p.g - 0.25) * 1.33), pan: p.pan, rate: rnd(0.88, 1.16), rank: 0 });
    }
  }
  /** The man with the ball in the open field: the longer he runs, the more he needs the air. */
  let ran = 0, gasp = 0;
  function breath(dt) {
    const c = sim.game.phase === 'live' && sim.carrier(), v = c && c.ai.runner && c.state === 'up' ? Math.hypot(c.v.x, c.v.z) : 0; if (v < 5) { ran = Math.max(0, ran - dt * 2); return; } ran += dt; if (ran < 1.1 || T < gasp) return;
    const p = place(c.p.x, 1.6, c.p.z, 9), rate = 1 + 0.05 * Math.min(4, ran); gasp = T + 0.76 / rate; play('field', 'breath', { gain: Math.min(0.7, 0.22 + 0.12 * ran) * p.g, pan: p.pan, rate, bus: 'voices' });
  }
  /** Single people in the stands: a whoop here, some hands there, more of them the louder it is. */
  function people(b) { if (T < scatter) return; const L = b.L || 0; scatter = T + rnd(0.5, 2.6) * (1.3 - 0.8 * L); if (b.hush > 0.5 && chance(0.6)) return; play('crowd', chance(0.7) ? 'whoop' : 'clap', { gain: rnd(0.05, 0.16) * (0.6 + L), pan: rnd(-1, 1), rate: rnd(0.82, 1.22), bus: 'crowd', rank: 0 }); }

  const api = {
    /** Fetch the files before anybody taps, once nothing more urgent is on the line. */
    load() { prefetch().then(() => reel.load()); },
    unlock() {
      closed = false; try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* an iPhone plays pages softly like a key click otherwise: silent whenever its ring switch is off */ }
      const AC = globalThis.AudioContext || globalThis.webkitAudioContext, make = (rate) => new AC({ latencyHint: 'balanced', ...rate }); // (the smallest buffer crackles on a phone that has pictures to paint; twenty thousandths of a second more go unheard)
      if (!ctx && AC) { ctx = make(); if (ctx.sampleRate > 50000) try { const c = make({ sampleRate: 48000 }); ctx.close?.(); ctx = c; } catch { /* then as it is */ } /* a sound card set to 192000 would cost four times the work and the memory */ desk = createDesk(ctx, { reel }); desk.cue({ k: 'v', now: 1, ...lvl }, 0); for (const [n, v] of level) desk.cue({ k: 'l', n, v }, 0); } if (ctx && ctx.state !== 'running') ctx.resume?.()?.catch?.(() => {}); },
    suspend() { closed = true; ctx?.suspend?.(); }, resume() { closed = false; ctx?.resume?.()?.catch?.(() => {}); },
    setVolumes(v) { for (const k in v) if (Number.isFinite(v[k])) lvl[k] = v[k]; if (ctx || reelOf) cue({ k: 'v', ...lvl }); },
    /** Take everything down from now on: what is sounding already is written at second 0. */
    record() { reelOf = []; from = T; x = seed >>> 0; reelOf.push({ at: 0, k: 'v', now: 1, ...lvl }); for (const [n, v] of level) reelOf.push({ at: 0, k: 'l', n, v: r3(v), now: 1 }); for (const v of going) if (v.until > T + 0.1) reelOf.push({ ...v.c, w: Math.max(0, r3(v.at - T)), at: 0, skip: Math.max(0, r3(T - v.at)) }); reel.load(); return reel.ready; },
    tape() { return { seconds: r3(T - from), cues: reelOf || [] }; },
    /** The recorded voices, for the booth: which sentences there are, and say one. parts: keys, gaps: pauses after each. Returns its seconds. */
    reel,
    say(parts, gaps) { if (!awake()) return 0; const s = parts.reduce((a, k, i) => a + reel.seconds(k) + (i < parts.length - 1 ? gaps[i] || 0 : 0), 0); over({ c: parts, g: gaps.map(r3), v: 0.88, b: 'booth' }, s); boothTill = T + s; return s; },
    hush() { cue({ k: 'x' }); cue({ k: 't', s: 0 }); boothTill = 0; },
    /** While somebody speaks, the stadium steps back. seconds: how long the sentence will take, 0 = finished. */
    speech(seconds) { cue({ k: 't', s: r3(seconds) }); },
    /** 2 = somebody is on the loudspeakers, 1 = his turn has come. calls: does the booth still have to say what has happened? */
    busy(calls) { calling = calls; if (T < speakerTill) return 2; for (const l of later) if (l.talk && T > l.at - 0.3) return 1; return 0; },
    /** The house sets something off: 'entrance' or 'win' (a touchdown does it by itself). */
    show(kind) { if (awake() && SHOW[kind]) show(kind); },
    event(e, s) { if (s.sim) sim = s.sim; if (!awake() || !sim) return; if (s.camera && !view) view = { x: s.camera.x, y: s.camera.y, z: s.camera.z, yaw: 0 }; on[e.type]?.(e, (id) => sim.players[id]?.p || sim.ball.p); band.event(e, sim); cheers(stands.event(e, sim), 0.05); },
    /** A button, r: higher or lower. The very first one is pressed while the sound is still waking up: it is heard as soon as that is done. */
    ui(n, r = 1) { const go = () => cue({ k: 'u', n, r }); if (awake()) return go(); if (!ctx || closed) return; const at = performance.now(); ctx.resume?.()?.then(() => { if (performance.now() - at < 800) go(); }, () => {}); },
    update(dt, s) {
      T += dt; if (s.sim) sim = s.sim; if (!awake() || !sim) return; view = view || {}; view.x = s.camera.x; view.y = s.camera.y; view.z = s.camera.z; view.yaw = s.camera.yaw;
      const g = sim.game, title = s.screen === 'title', still = s.quiet, b = stands.update(still ? 0 : dt, sim, s.excitement); if (!title && T > 1 && !reel.ready) reel.load();
      if (g.phase !== lastPhase) { if (g.phase === 'dead' && !still) { cheers(stands.dead(sim), 0); if (chance(0.5) && !title) shout('after', defender(), 0.45, rnd(0.6, 1.4)); } lastPhase = g.phase; }
      if (!still && !title && !s.film) { cadence(); feet(); breath(dt); people(b); referee(); } duties(); tape(s.paused ? null : s.film);
      band.update(dt, sim, still || title, T < speakerTill || later.some((l) => l.talk)); if (desk) desk.tick(ctx.currentTime); if ((tick = (tick + 1) % 5)) return; // ten or so times a second is enough for the slow things
      const want = title && !s.paused; if (want !== tune) { tune = want; cue({ k: 'm', on: want ? 1 : 0 }); }
      const quiet = s.paused ? 0 : still ? 0.3 : title ? 0.32 : 1, wave = 1 + 0.07 * Math.sin(T * 0.7) + 0.05 * Math.sin(T * 1.9 + 1); set('room', s.paused ? 0 : title ? 0.3 : 1); set('lift', 1 + 0.55 * clamp(b.roar * 1.4 + b.charged * 0.35, 0, 1));
      set('quiet', b.quiet * quiet * wave); set('charged', b.charged * quiet * wave * 0.9); set('roar', b.roar * quiet * (2 - wave) * 1.45); set('roarTop', 2600 + 9000 * b.bright); set('chargedTop', 3000 + 7000 * b.bright);
      const loud = still || title ? 0 : b.chant; if (loud > 0.05 && !chantOn) { const a = play('crowd', 'defense', { loop: true, gain: 0.02, pan: -0.7, bus: 'crowd', rank: 3 }), c = play('crowd', 'defense', { loop: true, gain: 0.02, pan: 0.7, wait: 0.026, bus: 'crowd', rank: 3 }); chantOn = a && c && [a, c]; }
      if (chantOn) { const v = r3(loud * 0.62); if (loud < 0.02) { for (const c of chantOn) fade(c, 0.7); chantOn = null; } else if (Math.abs(v - chantOn[0].c.g) > 0.02) for (const c of chantOn) fade(c, 0.7, v); }
    },
    get state() { return ctx ? ctx.state : 'locked'; }, get context() { return ctx; }, get voices() { return desk ? desk.voices : 0; }, get theme() { return desk ? desk.theme : 0; }, get stands() { return stands; }, get band() { return { t: band.t, plan: band.plan.map((p) => p.clip), now: band.now && band.now.rank }; }, get loading() { return desk && desk.loading; }, get output() { return desk && desk.out; }, get levels() { return desk && desk.beds && Object.fromEntries(level); },
  };
  return api;
}

/** What the referee says about the last flag, as clips of the recorded voices. b: how it was booked. Half the distance is not announced, there is no clip for it. */
function penalty(sim, b) {
  const g = sim.game, p = g.lastFlag, up = g.up, F = FOULS[b.foul]; if (!p || p.foul !== b.foul || !F) return []; if (!b.taken) return ['ref/' + b.foul, 'ref/declined'];
  const from = 50 + sim.play.losZ * sim.play.dir / YD, own = up && up.next === 'scrimmage' && up.team === 'A', full = own && Math.abs(Math.abs(up.spot - from) - F.yards) < 0.6;
  return ['ref/' + b.foul, F.spot ? 'ref/y0' : full ? 'ref/y' + F.yards : '', own ? (up.first ? (F.first ? 'ref/auto' : 'ref/first') : up.down === g.down ? 'ref/' + ['', 'First', 'Second', 'Third', 'Fourth'][up.down] : '') : ''].filter(Boolean);
}
