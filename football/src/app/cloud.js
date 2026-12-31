// His save games a second time, in the small database the page may offer: in the corner of it that only he can read. So his level, his stars,
// his seasons and the game he is in the middle of are there on his next device too, and when this browser forgets them. Where the page has no
// such database (nobody signed in, another host) everything stays on this device, as it always does.
//   It writes when something has changed and no play is running, one at a time, and never before what is there has been read and joined.
import { SLOTS } from './career.js';

const nap = (ms) => new Promise((ok) => setTimeout(ok, ms)), through = (bytes, way) => new Response(new Blob([bytes]).stream().pipeThrough(way));
/** A season is up to 200 KB of letters, and a document may hold 256: it is packed. */
async function zip(text) { const a = new Uint8Array(await through(text, new CompressionStream('gzip')).arrayBuffer()); let s = ''; for (let i = 0; i < a.length; i += 8192) s += String.fromCharCode(...a.subarray(i, i + 8192)); return btoa(s); }
const unzip = (z) => through(Uint8Array.from(atob(z), (c) => c.charCodeAt(0)), new DecompressionStream('gzip')).text();
const packed = async (text) => (text.length < 2000 || !globalThis.CompressionStream ? { t: text } : { z: await zip(text) }), opened = async (d) => (d.z ? unzip(d.z) : d.t || '');

export class Cloud {
  constructor(app) {
    this.app = app; this.sent = {}; this.seen = {}; this.had = {}; this.corner = this.there = null; this.busy = false; this.fails = 0; const { progress: P, trials: T, kept: K, career: C } = app;
    // v: changes when it may have changed; text: all of it, '' when there is none; at: since when it is like this
    const when = (text) => JSON.parse(text).at; this.parts = [
      { id: 'career', v: () => P.version, text: () => (P.S.xp ? JSON.stringify(P.S) : '') },
      { id: 'stars', v: () => T.version, text: () => (Object.keys(T.done).length + Object.keys(T.days).length ? JSON.stringify({ done: T.done, days: T.days }) : '') },
      { id: 'game', v: () => K.o, text: () => (K.o ? JSON.stringify(K.o) : ''), at: when },
    ];
    for (let i = 0; i < SLOTS; i++) this.parts.push({ id: `season${i}`, v: () => C.version, text: () => C.text(i), at: () => C.index.slots[i].at, row: () => C.index.slots[i] }, { id: `live${i}`, v: () => C.live, text: () => C.text(i, true), at: when });
  }
  /** Is there such a place, who is he, and what does he have there already? */
  async open() {
    const c = globalThis.claude; if (typeof c?.use !== 'function') return;
    try {
      const [db, user] = await Promise.all([c.use('db'), c.use('user')]), id = db && await user?.id?.(); if (!id) return; const corner = db.collection(`data/users/${id}`); let all = await corner.get();
      for (let k = 0; k < 5 && all.metadata.fromCache; k++) { await nap(3000); all = await corner.get(); } if (all.metadata.fromCache) return; // (a copy of an earlier visit does not say what is there)
      const there = {}; for (const d of all.docs) { const o = d.data(); try { there[d.id] = { at: o.at || 0, row: o.row, text: await opened(o) }; } catch { /* cannot be read: it is written again */ } }
      this.there = there; this.corner = corner; document.addEventListener('visibilitychange', () => { if (document.hidden) this.look(true); }); this.timer = setInterval(() => this.look(), 5000); this.look();
    } catch { /* everything stays on this device */ }
  }
  /** What he has elsewhere comes in, once. Books are joined; of a season and of a game the newer one counts. */
  join() {
    const { progress: P, trials: T, kept: K, career: C } = this.app, R = this.there, get = (id) => { try { return JSON.parse(R[id].text); } catch { return null; } }; this.there = null; for (const id in R) this.sent[id] = R[id].text;
    P.take(get('career')); T.take(get('stars')); if (R.game && R.game.at > (K.o?.at || 0)) K.keep(get('game'), R.game.at);
    for (const i of C.join(Array.from({ length: SLOTS }, (_, i) => [R[`season${i}`], R[`live${i}`]]))) this.parts = this.parts.filter((p) => p.id !== `season${i}` && p.id !== `live${i}`); // (two leagues in one place and none free: each stays where it is)
  }
  async look(leaving = false) {
    const { app } = this, phase = app.screen === 'game' ? app.session.sim.game.phase : 'final'; if (!this.corner || this.busy && !leaving) return; if (this.there) { if (phase !== 'final') return; try { this.join(); } catch { this.corner = null; return; } }
    if (!leaving && ['presnap', 'live'].includes(phase)) return; this.busy = true;
    for (const p of this.parts) {
      const v = p.v(); if (this.seen[p.id] === v && p.id in this.seen) continue; const text = p.text(); if (text) this.had[p.id] = true;
      if (text === (this.sent[p.id] || '') || !this.had[p.id]) { this.seen[p.id] = v; continue; } // (what was never here is not given up there: it could not be read, or its place is taken)
      try {
        const row = text && p.row?.(), write = this.corner.doc(p.id).set({ at: text && p.at?.(text) || Date.now(), ...await packed(text), ...(row ? { row } : {}) }); if (leaving) write.catch(() => {}); else await write;
        this.sent[p.id] = text; this.seen[p.id] = v; app.progress.away();
      } catch (e) { if (++this.fails > 4 || !['unavailable', 'resource_exhausted'].includes(e?.code)) { clearInterval(this.timer); this.corner = null; } break; } // (he may only look, or there is no room: then it stays on this device)
    }
    this.busy = false;
  }
}
