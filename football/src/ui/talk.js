// The one line of text under the score, and the only place in a game where the interface speaks in sentences. Three voices
// share it and one has it at a time: a notice of the officials ("Flag on the play"), then a tip, then the booth's caption
// (src/audio/caption.js), which goes on speaking meanwhile and is read again if it is not done. Notices wait for each other.
import { node, textCell, htmlCell, attrCell } from './dom.js';

/** Which notice is up and how long. Counts the time of the game picture, so a pause does not eat it. */
export function createQueue(most = 3) {
  const list = []; let left = 0, now = '';
  return {
    add(text, seconds = 2.2) { if (now === text || list.some((x) => x.text === text)) return; list.push({ text, seconds }); if (list.length > most) list.shift(); },
    step(dt) { left -= dt; if (left <= 0) { const n = list.shift(); now = n ? n.text : ''; left = n ? (list.length ? Math.min(n.seconds, 1.4) : n.seconds) : 0; } return now; },
    clear() { list.length = 0; now = ''; left = 0; },
    get busy() { return !!now || list.length > 0; },
  };
}

export function createTalk() {
  const el = node('<div class="lines" aria-live="polite"><p class="note"></p><p class="hint"></p></div>'), note = textCell(el.children[0]), tip = htmlCell(el.children[1]), owner = attrCell(el, 'data-owner'), queue = createQueue(); let alarmed = false;
  return {
    el, notice: (text, seconds) => queue.add(text, seconds), /** Cannot wait for the others, and is gone the moment it is no longer true (''). */ alarm(text) { if (text || alarmed) queue.clear(); if (text) queue.add(text, 1.8); alarmed = !!text; }, clear: () => queue.clear(), get busy() { return queue.busy; },
    /** html: the tip of this moment, or ''. still: nobody can see it now, so no time passes. Returns a key that changes with what is shown. */
    update(dt, html, still) {
      const n = queue.step(still ? 0 : dt); if (n) note(n); if (html) tip(html);
      const who = n ? 'note' : html ? 'tip' : 'say', say = who === 'say' ? el.querySelector('.say.on') : null; owner(who); el.dataset.on = n || html || say ? 1 : '';
      return n || html || (say ? `say${say.textContent.length}` : '');
    },
  };
}
