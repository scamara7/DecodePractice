// Says the booth's sentences out loud and puts them on the screen. Best first: the two recorded men who come with the game (the
// sentence is put together out of their clips, see parts()), the voices the host page offers (claude.use('tts')), the voices of the
// device (speechSynthesis), and none, where the caption line does the work. Where the host page has voices, it alone decides
// whether somebody else speaks: the device is not used to get round a no.
// Nothing here can stop the game: every promise is caught, and a voice that does not answer is given up on.
import { Booth, saying } from './booth.js';
import { createCaption } from './caption.js';

const HOST = { A: { voice: 'rounded', rate: 1.14 }, B: { voice: 'buttery', rate: 1.06 } }, LIVE_RATE = 1.28;
const LIKE = { A: ['Daniel', 'Alex', 'Aaron', 'Google UK English Male', 'Microsoft Guy', 'Fred', 'Samantha'], B: ['Arthur', 'Tom', 'Rishi', 'Gordon', 'Google US English', 'Microsoft Davis', 'Karen'] };

const plain = (w) => w.toLowerCase().replace(/[^a-z0-9'-]/g, ''), PAUSE = { '.': 0.24, '!': 0.16, '?': 0.24, ',': 0.07, ':': 0.12, '': 0 };
/** Cuts a sentence into clips that were recorded: the fewest that cover every word, or null. Clips are named by their words in small
 *  letters; a "." behind the name means that the voice falls there, as at the end of a sentence. files: where to look, best first. */
export function parts(reel, text, files) {
  const words = text.split(/\s+/).filter(Boolean), n = words.length, W = words.map(plain), stop = words.map((w) => (w.match(/[.!?,:]$/) || [''])[0]), best = Array(n + 1).fill(null); best[n] = { cost: 0 };
  for (let i = n - 1; i >= 0; i--) {
    let name = ''; for (let j = i; j < n && j < i + 28; j++) {
      name += (j > i ? ' ' : '') + W[j]; const rest = best[j + 1]; if (!rest) continue; const falls = /[.!?]/.test(stop[j]);
      for (let f = 0; f < files.length; f++) for (const end of falls ? ['.', ''] : ['', '.']) { const key = `${files[f]}/${name}${end}`; if (!reel.find(key)) continue; const cost = 1 + rest.cost + f * 0.4 + ((end === '.') !== falls ? (stop[j] === ',' ? 0.2 : 0.6) : 0) + (stop[j] ? 0 : 0.5); if (!best[i] || cost < best[i].cost) best[i] = { cost, key, next: j + 1, gap: PAUSE[stop[j]] }; }
    }
  }
  if (!n || !best[0]) return null; const keys = [], gaps = []; for (let i = 0; i < n; i = best[i].next) { keys.push(best[i].key); gaps.push(best[i].gap); } return { keys, gaps, cost: best[0].cost };
}
/** Whose clips, for how much is going on: the first voice has a calm and a loud way of saying things. */
const TAPES = { A: [['a', 'x'], ['x', 'a']], B: [['b'], ['b']] };

export function createTalk({ audio = null, parent = document.body, seed = 1 } = {}) {
  const booth = new Booth(seed), caption = createCaption(parent), synth = typeof window !== 'undefined' ? window.speechSynthesis || null : null;
  let live = false, mode = 'voice', host = null, asked = false, woken = false, busy = 0, now = null, gone = false, until = 0, token = 0, t = 0, rest = 0, held = false, level = 0.8, voices = null, keep = null, misses = 0, denied = false, drawn = false, heard = true, slotOn = false;
  const slot = document.createElement('div'); slot.className = 'voice-slot'; slot.hidden = true; parent.append(slot); // some phones draw their own sound button, and speak only once it is on

  const ask = async () => { // may take a minute to answer; until then the device speaks
    if (asked) return; asked = true;
    try { const c = window.claude; if (c && typeof c.use === 'function') { const h = await c.use('tts'); if (h && typeof h.speak === 'function') { host = h; shut(); try { h.onSound?.((x) => { drawn = !!x?.drawn; heard = !drawn || !!x?.on; if (!heard) shut(); }); } catch { /* no such button here */ } button(slotOn); } } } catch { host = null; }
  };
  /** Offers the page's place for the platform's sound button, on the title screen and in the pause menu. */
  const button = async (want) => { slotOn = want; if (!host || typeof host.soundButton !== 'function') return; slot.hidden = !want; try { const d = !!(await host.soundButton(want ? slot : null, { tone: 'dark' })); if (want) { drawn = d; if (!d) slot.hidden = true; } } catch { slot.hidden = true; } };
  const pick = () => {
    if (voices || !synth) return voices; let list = []; try { list = synth.getVoices().filter((v) => /^en[-_]/i.test(v.lang)); } catch { /* none */ } if (!list.length) return null;
    const find = (names, not) => { for (const n of names) { const v = list.find((x) => x.name.includes(n) && x !== not); if (v) return v; } return list.find((x) => x !== not && /en[-_]US/i.test(x.lang)) || list.find((x) => x !== not) || list[0]; };
    const A = find(LIKE.A, null); return (voices = { A, B: find(LIKE.B, A) });
  };
  const over = (id) => { if (id !== token) return; busy = 0; now = null; until = 0; live = false; audio?.speech?.(0); };
  const shut = () => { token++; if (live) audio?.hush?.(); live = false; busy = 0; now = null; keep = null; try { host?.stop?.(); } catch { /* gone */ } try { if (synth && (synth.speaking || synth.pending)) synth.cancel(); } catch { /* gone */ } audio?.speech?.(0); };

  function speak(it) {
    const reel = audio && audio.reel, cut = mode === 'voice' && level > 0.01 && reel && reel.index && parts(reel, it.text, TAPES[it.who][it.hot ? 1 : 0]), own = cut ? audio.say(cut.keys, cut.gaps, it.who === 'B' ? 0.95 : 1) : 0;
    const id = ++token, len = own || saying(it.text), fast = it.pri > 2; now = it; gone = false; busy = it.pri; until = t + len + (own ? 0.12 : 0); live = own > 0; const loud = !live && mode === 'voice' && level > 0.01 && woken && t >= rest && !denied && (!host || heard);
    if (live || loud) caption.hide(); else caption.show(it.text, it.who, len + 1.1); if (live) return; // who hears it need not read it
    if (loud && host) {
      const v = HOST[it.who]; until = t + len * 2 + 4; audio?.speech?.(len);
      try {
        Promise.resolve(host.speak(it.text, { voice: v.voice, rate: fast ? LIVE_RATE : v.rate, language: 'en' })).then(() => { misses = 0; over(id); }, (e) => {
          const code = e && e.code; if (code === 'not_granted' || ++misses > 6) denied = true; else rest = t + (code === 'rate_limited' ? Math.max(20, (e.retryAfterMs || 0) / 1000) : code === 'busy' ? 6 : 4); if (id === token) { until = Math.min(until, t + len * 0.6); audio?.speech?.(0); }
        });
      } catch { denied = true; until = t + len; }
    } else if (loud && synth && !host) {
      try {
        if (synth.speaking || synth.pending) synth.cancel(); const u = new SpeechSynthesisUtterance(it.text), v = pick(); if (v) u.voice = v[it.who]; u.lang = 'en-US'; u.rate = fast ? 1.2 : it.who === 'A' ? 1.08 : 1; u.pitch = it.who === 'A' ? 1 : 0.86; u.volume = Math.min(1, level);
        u.onend = u.onerror = () => over(id); keep = u; synth.speak(u); audio?.speech?.(len); until = t + len * 1.6 + 1.5;
      } catch { until = t + len; }
    }
  }
  return {
    booth,
    /** The first tap: browsers only let a page speak after one. */
    wake() { if (woken) return; woken = true; ask(); try { if (synth) { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; synth.speak(u); } } catch { /* captions then */ } },
    /** 'voice' says it, and writes it only when it cannot be said, 'captions' writes it, 'off' is silent. volume 0 to 1. */
    set(m, volume) { if (volume !== undefined) level = volume; if (m === mode) return; mode = m; if (m !== 'voice') shut(); if (m === 'off') { caption.hide(); booth.queue.length = 0; } },
    /** Once per tick of the simulation. */
    tick(sim, events) { if (mode !== 'off') booth.tick(sim, events); },
    /** Once per picture. still = paused, in the film room or in a menu. */
    update(dt, { still = false, menu = false } = {}) {
      if (menu !== slotOn) button(menu); if (!asked && (t += dt) > 0.5) ask();
      if (still) { if (!held) { held = true; shut(); caption.hide(); booth.drop(3); } return; } held = false; if (mode === 'off') return;
      // They line up for the next play: a sentence about the last one leaves the screen at once. With the snap everything ends that is not about this play.
      if (now && now.past && !gone && booth.phase === 'presnap') { gone = true; caption.hide(true); } if (now && now.pri < 3 && booth.phase === 'live') { shut(); caption.hide(true); }
      t += dt; booth.clock(dt); if (busy && t > until) over(token); const it = audio?.busy ? null : booth.next(busy); if (it) speak(it); caption.update(dt);
    },
    quiet() { held = true; shut(); caption.hide(); booth.drop(3); },
    get state() { return { mode, voice: mode !== 'voice' ? 'none' : audio?.reel?.index ? 'recorded' : denied ? 'none' : host ? 'host' : synth ? 'device' : 'none', busy, text: now ? now.text : '' }; },
  };
}
