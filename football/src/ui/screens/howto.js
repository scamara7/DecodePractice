// Two pages for whoever wants to know more. "Controls": everything a man can do, said for what is in the player's hands. "Read a
// defense": four short drills. Look at the picture, answer one question, hear why, then run it for real.
import { node, refs, htmlCell, classCell, esc } from '../dom.js';
import { playArt } from '../playart.js';
import { bookOf, findIn } from '../book.js';
import { icon } from '../icons.js';
import { glyph, mouseGlyph, padGlyph } from '../prompts.js';
import { footer } from '../screens.js';
import { barred, plugged } from '../../input/bindings.js';

const WASD = ['up', 'left', 'down', 'right'], MEN = ['man1', 'man2', 'man3', 'man4', 'man5'];
//   [ controls, what a thumb does on glass, what it does, one more sentence, or one for each of { keys, pad, touch } ]     'l' 'r' among the controls: a button of the mouse
const CARD = [
  ['At the line', [
    [['snap', 'l'], 'Snap', 'Start the play'],
    [['more'], 'Change', 'What can be changed', 'Play, routes, motion, protection.'],
  ]],
  ['Throw', [
    [[...MEN, 'l'], 'Tap a man', 'Throw to that man', { keys: 'Hold: harder. Steer, or pull him with the mouse, while you hold: ahead of him.', pad: 'Hold: harder. Left stick while you hold: ahead of him.', touch: 'Hold him: harder. Pull him before you let go: ahead of him.' }],
    [['throwAway'], 'Tap beyond the sideline', 'Throw it away', 'Better than a sack.'],
    [WASD, 'Left thumb', 'Move', 'Past the line he runs.'],
  ]],
  ['Catch', [
    [['catchHigh', 'r'], 'Swipe up', 'Jump for it'],
    [['catchSecure', 'l'], 'Swipe down', 'Hold on in a crowd'],
    [['catchRun'], 'Swipe sideways', 'Take it on the run'],
  ]],
  ['Run', [
    [WASD, 'Left thumb', 'Run', { keys: 'Or point there with the mouse.', pad: 'All the way he sprints.' }],
    [['skill', 'l'], 'Tap', 'Make him miss', 'Just before he is on you.'],
    [['jukeL', 'jukeR'], 'Swipe sideways', 'Juke'],
    [['spin'], 'Tap twice', 'Spin'],
    [['truck', 'r'], 'Swipe down', 'Lower the pads', 'Near the goal line he dives.'],
    [['stiffarm'], 'Hold', 'Stiff arm'],
    [['hurdle'], 'Swipe up', 'Hurdle', 'Over a man who goes low.'],
  ]],
  ['Defend', [
    [['tackle', 'l'], 'Hold Tackle', 'After the ball', 'Hold it: he finds the way.'],
    [['hitstick', 'r'], 'Flick Tackle up', 'Big hit', 'One step before you meet.'],
    [['switch', 'l'], 'Switch', 'Another man', { keys: 'The next, or one you click.' }],
    [['pick'], 'Pick it', 'Play the ball', 'When they throw: go and get it.'],
    [['swat', 'r'], 'Flick Pick it up', 'Swat it'],
  ]],
];
const HANDS = [['keys', 'Keys and mouse'], ['pad', 'Controller'], ['touch', 'Touch']], CHANGE = { keys: 'Change the keys', pad: 'Change the buttons', touch: 'Settings' };

export function createControlsPage(env, bus, nav) {
  const el = node('<section class="hands paper"><header class="page-h"><h2>Controls</h2><p data-ref="pad"></p></header><nav class="tabs" data-ref="tabs"></nav><div class="hands-l"><div data-ref="list"></div></div></section>');
  el.append(footer('<button class="btn ink" data-hand="set" data-ref="set" data-focus></button><button class="btn flag" data-go="back" data-focus data-default>Done</button>')); el.querySelector('.back').remove();
  const r = refs(el), tabs = htmlCell(r.tabs), list = htmlCell(r.list), there = htmlCell(r.pad), change = htmlCell(r.set); let hand = 'keys';
  /** The pictures of a row for that device. The four directions are one stick. */
  const pics = (ids) => (hand === 'pad' ? ids === WASD ? padGlyph('LSTICK', env.brand) : [...new Set(ids.map((id) => (id.length > 1 && env.pads[id] ? glyph(id, 'pad', env.keys, env.brand, env.pads) : '')))].join('') : ids.map((id) => (id === 'l' || id === 'r' ? mouseGlyph(id) : glyph(id, 'keys', env.keys))).join(''));
  function draw() {
    there(hand !== 'pad' ? '' : barred() ? 'It cannot be seen from here. Open the game in a tab of its own.' : plugged().some(Boolean) ? 'Ready' : 'Plug it in, then press any button.');
    change(CHANGE[hand]);
    tabs(HANDS.map(([id, t]) => `<button data-hand="${id}" data-focus class="${id === hand ? 'on' : ''}">${t}</button>`).join(''));
    list(CARD.map(([head, rows]) => `<section><h3>${head}</h3>${rows.map(([ids, thumb, say, note]) => {
      const pic = hand === 'touch' ? `<b>${thumb}</b>` : pics(ids), more = typeof note === 'object' ? note[hand] || '' : note || '';
      return pic ? `<div class="hd"><span>${pic}</span><p><b>${say}</b>${more ? `<i>${more}</i>` : ''}</p></div>` : '';
    }).join('')}</section>`).join(''));
  }
  el.addEventListener('click', (e) => { const h = e.target.closest('[data-hand]')?.dataset.hand; if (!h) return; bus.emit('sound', { name: 'move' }); if (h === 'set') nav.show('settings', { tab: 'controls', more: true }); else { hand = h; draw(); } });
  return { el, covers: true, enter() { hand = env.device; draw(); }, relayout: draw, step(d) { const i = HANDS.findIndex((h) => h[0] === hand); hand = HANDS[(i + d + 3) % 3][0]; draw(); } };
}

const DRILLS = [
  {
    title: 'Count the safeties', off: 'verts', def: 'c3sky',
    ask: 'The safeties stand deepest. How many are deep in the middle before the snap?',
    options: ['One', 'Two'], right: 0,
    why: 'One high means three deep, or man to man. The sidelines are covered, so work the seams on either side of him.',
  },
  {
    title: 'Find the empty grass', off: 'flood', def: 'c2',
    ask: 'Two safeties split the deep field and five men sit underneath. Where is the hole?',
    options: ['Straight down the middle, short', 'The sideline, behind the corner'], right: 1,
    why: 'The corner stays low and the safety starts inside. About eighteen yards deep on the sideline is open for one second.',
  },
  {
    title: 'Beat a man with a crowd', off: 'mesh', def: 'c1',
    ask: 'Everybody has one receiver to follow. Which route makes that hardest?',
    options: ['Two men crossing at the same depth', 'One man running straight up the field'], right: 0,
    why: 'The defenders have to run around each other. Throw it as he comes out of the traffic, and lead him.',
  },
  {
    title: 'Lie with your eyes', off: 'dagger', def: 'c4',
    ask: 'The safeties watch where the quarterback looks. You want to throw to the right. Look where first?',
    options: ['Right, at your man', 'Left, for about a second'], right: 1,
    why: 'Hold the safety with a look to the left, then come back. Yellow brackets show who you are looking at, and how much room he has.',
  },
];

export function createHowto(env, bus) {
  const el = node(`<section class="howto paper"><header class="page-h"><h2 data-ref="title"></h2><p data-ref="count"></p></header>
    <div class="how-art" data-ref="art"></div>
    <div class="how-text"><p class="how-ask" data-ref="ask"></p><div class="how-opts" data-ref="opts"></div><p class="how-why" data-ref="why"></p></div></section>`);
  el.append(footer('<button class="btn ink" data-how="run" data-focus>Run it</button><button class="btn flag" data-how="next" data-focus data-default>Next</button>'));
  const r = refs(el), title = htmlCell(r.title), count = htmlCell(r.count), art = htmlCell(r.art), ask = htmlCell(r.ask), opts = htmlCell(r.opts), why = htmlCell(r.why), whyOn = classCell(r.why, 'show');
  const next = htmlCell(el.querySelector('[data-how=next]'));
  let i = 0, pick = -1, book = null;

  function draw() {
    const d = DRILLS[i], done = pick >= 0, off = findIn(book.off, d.off) || book.off[0].plays[0], def = findIn(book.def, d.def) || book.def[0].plays[0];
    title(esc(d.title)); count(`<b class="n">${i + 1}</b> of ${DRILLS.length}`);
    // Before you answer you only see what a quarterback sees: where they stand. The answer adds what they do.
    const seen = done ? def : { ...def, players: Object.fromEntries(Object.entries(def.players).map(([s, p]) => [s, { u: p.u, d: p.d }])) };
    art(playArt(off, seen, { big: true, w: 340, h: env.layout.kind === 'tall' ? 265 : 240 }));
    ask(esc(d.ask));
    opts(d.options.map((t, k) => `<button data-answer="${k}" data-focus class="${!done ? '' : k === d.right ? 'right' : k === pick ? 'wrong' : ''}">${esc(t)}${done && k === d.right ? icon('check') : done && k === pick ? icon('close') : ''}</button>`).join(''));
    why(done ? `<b>${pick === d.right ? 'Yes.' : 'Not this time.'}</b> ${esc(d.why)}` : ''); whyOn(done);
    next(i < DRILLS.length - 1 ? 'Next' : 'Done');
  }
  const go = (n) => { i = n; pick = -1; draw(); };
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button'), d = b?.dataset;
    if (!d) return;
    if (d.answer) { if (pick < 0) { pick = +d.answer; bus.emit('sound', { name: 'select' }); draw(); } }
    else if (d.how === 'run') { bus.emit('sound', { name: 'select' }); bus.emit('startPractice', { off: DRILLS[i].off, def: DRILLS[i].def, flip: false, spot: 60, hash: 0, userTeam: 0, time: 'day', weather: 'clear' }); }
    else if (d.how === 'next') { bus.emit('sound', { name: 'move' }); if (i < DRILLS.length - 1) go(i + 1); else el.querySelector('[data-go=back]').click(); }
  });
  return {
    el, covers: true,
    enter(params, model) { book = bookOf(model); if (model) env.teamInk(el, model.teams[0], model.teams[1]); go(0); },
    back() { if (i > 0) { go(i - 1); return true; } return false; },
    relayout() { if (book) draw(); },
    step(d) { go(Math.max(0, Math.min(DRILLS.length - 1, i + d))); },
  };
}
