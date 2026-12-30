// Pause: the score is still on screen above it, so this is only the list of what you can do now.
import { node, refs, htmlCell, textCell, clockText, quarterText } from '../dom.js';
import { icon } from '../icons.js';

export function createPause(env, bus) {
  const row = (attr, name, ref, note = '', cls = '') => `<button class="item ${cls}" ${attr} data-focus ${cls === 'flag' ? 'data-default' : ''}><b>${name}</b><span ${ref ? `data-ref="${ref}"` : ''}>${note}</span>${icon('next')}</button>`;
  const el = node(`<section class="pause"><header><h2 data-ref="title"></h2><p data-ref="when"></p></header><nav class="items">
    ${row('data-pause="resume"', 'Resume', 'back', '', 'flag')}
    ${row('data-pause="timeout"', 'Timeout', 'left')}
    ${row('data-pause="film"', 'Last play on film', '', 'Any angle, any speed')}
    ${row('data-go="controls"', 'Controls', '', 'What every button does')}
    ${document.fullscreenEnabled ? row('data-pause="full"', 'Full screen', 'full') : ''}
    ${row('data-go="howto"', 'Read a defense', '', 'Four short drills')}
    ${row('data-go="settings"', 'Settings', '', 'Picture, sound, controls')}
    ${row('data-pause="quit"', 'Leave the game', 'quit', 'This game is not saved')}</nav></section>`);
  const r = refs(el), title = textCell(r.title), when = textCell(r.when), left = htmlCell(r.left), back = textCell(r.back), quit = textCell(r.quit), full = r.full && textCell(r.full);
  let sure = false, last = 'This game is not saved';
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-pause]');
    if (!b) return;
    const what = b.dataset.pause;
    if (what === 'quit' && !sure) { sure = true; quit('Tap again to leave'); return; }
    bus.emit('sound', { name: 'select' }); if (what === 'full') { (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen({ navigationUI: 'hide' })).catch(() => {}); return; }
    if (what === 'film') { bus.emit('resume'); bus.emit('film', { on: true }); } else if (what === 'timeout') { bus.emit('timeout'); bus.emit('resume'); } else bus.emit(what === 'quit' ? 'quit' : 'resume');
  });
  return {
    el, covers: false,
    enter(p, m) { sure = !!m?.career?.on; last = sure ? 'Kept as it stands. Go on whenever you like' : 'This game is not saved'; quit(last); },
    update(m) {
      const n = m.game.timeouts[m.userTeam ?? 0]; back(m.game.phase === 'live' ? 'Back into the play' : 'Back to the huddle');
      title(env.lost ? 'Controller gone' : 'Paused'); when(env.lost ? 'Plug it in again, or go on without it.' : `${quarterText(m.game.quarter)} quarter, ${clockText(m.game.clock)} left`);
      full?.(document.fullscreenElement ? 'Back to the window' : 'Nothing around it but the game'); left(m.userTeam === null ? 'You are watching' : n ? `${n} left` : 'None left');
    },
  };
}
