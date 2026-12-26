// What the booth says, written out: one line at a time, in the sky between the score and the play. Long sentences are cut
// where one would breathe and shown in step with the voice. The style is in css/say.css.
const LAST = new Map();
/** Cut a sentence into lines of at most n letters, at a full stop or a comma when there is one near. */
export function lines(text, n) {
  const key = n + text; if (LAST.has(key)) return LAST.get(key); const words = text.split(' '), out = []; let line = '';
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (line && (next.length > n || /[.,:]$/.test(line) && line.length > (/\.$/.test(line) ? 0.42 : 0.62) * n && text.length > n)) { out.push(line); line = w; } else line = next;
  }
  if (line) out.push(line);
  if (out.length > 1 && out[out.length - 1].length < 0.3 * n) { // no word stands alone: the last two lines share what they have
    const all = out.splice(-2).join(' '), w = all.split(' '); let a = ''; if (all.length > n) while (w.length > 1 && a.length < all.length * 0.52) a += (a ? ' ' : '') + w.shift(); out.push(...(a ? [a, w.join(' ')] : [all]));
  }
  if (LAST.size > 60) LAST.clear(); LAST.set(key, out); return out;
}
export function createCaption(parent) {
  const el = document.createElement('p'); el.className = 'say'; el.setAttribute('aria-live', 'off'); let home = null, parts = [], k = -1, t = 0, end = 0, len = 1, total = 1, on = false;
  const place = () => { if (home) return home; home = parent.querySelector('.lines'); if (home) home.append(el); return home; };
  const write = () => { let sum = 0, i = 0; const at = Math.min(0.999, t / len) * total; for (; i < parts.length - 1; i++) { sum += parts[i].length + 3; if (at < sum) break; } if (i !== k) { k = i; el.textContent = parts[i]; } };
  return {
    show(text, who, seconds) {
      if (!place()) return; const root = home.closest('[data-layout]'), kind = root ? root.dataset.layout : 'tall', wide = kind === 'wide' || kind === 'short' && !home.closest('.calling');
      parts = lines(text, wide ? 50 : 39); total = parts.reduce((a, p) => a + p.length + 3, 0); t = 0; end = seconds; len = Math.max(0.4, seconds - 1); k = -1; el.dataset.who = who; write(); el.classList.remove('cut'); if (!on) { on = true; el.classList.add('on'); }
    },
    update(dt) { if (!on) return; t += dt; if (t > end) this.hide(); else write(); },
    /** at once: without the fade, because the next play is on. */
    hide(at_once = false) { el.classList.toggle('cut', at_once); if (on) { on = false; el.classList.remove('on'); } },
    el,
  };
}
