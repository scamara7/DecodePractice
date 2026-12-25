// The sound files: fetched early, decoded after the first tap, cut into named clips. Each file starts with a click at MARK
// seconds; decoders disagree about the silence in front of an MP3, so the click is found again and every time corrected.
import { MARK, BANK } from './bank.js';

const bytes = new Map();
const get = (name) => {
  if (!bytes.has(name)) bytes.set(name, fetch(new URL(`../../assets/audio/${name}.mp3`, import.meta.url)).then((r) => { if (!r.ok) throw new Error(`${name}.mp3 ${r.status}`); return r.arrayBuffer(); }));
  return bytes.get(name);
};
/** Fetch the files before anybody taps, so that sound starts at once when they do. */
export const prefetch = (names) => { for (const n of names) get(n).catch(() => bytes.delete(n)); };

const decode = (ctx, buf) => new Promise((yes, no) => { const p = ctx.decodeAudioData(buf, yes, no); if (p && p.then) p.then(yes, no); });

/** Where the click really is, in seconds. */
function clickAt(b) {
  const d = b.getChannelData(0), n = Math.min(d.length, Math.floor(b.sampleRate * 0.22)); let top = 0;
  for (let i = 0; i < n; i++) top = Math.max(top, Math.abs(d[i]));
  if (top < 0.1) return MARK;
  for (let i = 0; i < n; i++) if (Math.abs(d[i]) > top * 0.5) return i / b.sampleRate;
  return MARK;
}

/** One file: { buffer, clips: { name: [[start, seconds], ...] } } with the times as this browser decoded them. */
export async function loadSprite(ctx, name) {
  const raw = await get(name); bytes.delete(name);
  const buffer = await decode(ctx, raw), shift = clickAt(buffer) - MARK, clips = {};
  for (const k in BANK[name]) clips[k] = BANK[name][k].map(([s, d]) => [Math.max(0, s + shift), d]);
  return { buffer, clips, shift };
}
