// The parts of the interface that can be checked without a browser: bindings, hints, layout, drawings, and the
// controls, which run here against a stand-in document made of plain event targets.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { awake, conflicts, defaultKeys, CONTROLS, CONTROL, PAD } from '../src/input/bindings.js';
import { TIPS, createLearned, createTips, dueTip, stay } from '../src/ui/learned.js';
import { pickLayout } from '../src/ui/layout.js';
import { bookOf, findIn } from '../src/ui/book.js';
import { playArt } from '../src/ui/playart.js';
import { gaugeHTML } from '../src/ui/ruler.js';
import { clockText, ordinal, quarterText } from '../src/ui/dom.js';
import { TEAMS } from '../src/football/teams.js';
import { inkOn, contrast } from '../src/ui/color.js';
import { shape, flickDir } from '../src/input/input.js';
import { createGlass, El } from '../tools/play/glass.js';
import { feelOf } from '../src/input/feel.js';

test('no two controls fire together on the default keys or on a pad', () => {
  const keys = defaultKeys();
  for (const c of CONTROLS) assert.deepEqual(conflicts(keys, c.id, keys[c.id]), [], c.id);
  for (const [mode, side] of [['offPre', 'O'], ['defPre', 'D'], ['pass', 'O'], ['run', 'O'], ['air', 'O'], ['air', 'D'], ['def', 'D'], ['kick', 'O']]) {
    const used = awake(mode, side).filter((c) => PAD[c.pad] !== undefined && !(mode === 'pass' && c.id === 'sprint')).map((c) => c.pad);
    assert.equal(new Set(used).size, used.length, `${mode} ${side}: ${used}`);
  }
});

const memory = () => { const box = new Map(); return createLearned({ getItem: (k) => box.get(k) ?? null, setItem: (k, v) => box.set(k, v) }); };
test('tips name real controls, are short, and are gone before anybody is bored', () => {
  for (const t of TIPS) for (const w of [t, t.pro || {}]) for (const words of [w.touch, w.pad, w.keys, w.all, w.again]) {
    if (!words) continue; for (const [, id] of words.matchAll(/\{(\w+)\}/g)) assert.ok(CONTROL[id], `${t.id}: ${id}`);
    assert.ok(words.replace(/\{\w+\}/g, 'xx').length <= 74, `${t.id} is ${words.length} letters`); assert.ok(stay(words) <= 6.5 && stay(words) >= 3.2);
  }
  for (const t of TIPS) assert.ok(t.touch || t.all || t.pro?.touch || t.pro?.all, t.id);
});

/** Plays one down the way the model describes it: at the line, the play, the whistle. Returns what was shown and for how long. */
const down = (tips, play, at, acts = [], { pre = 8, mode = at === 'defense' ? 'def' : at === 'return' ? 'run' : at, live = 4, how = 'auto', device = 'touch' } = {}) => {
  const seen = {}, step = 1 / 30, tick = (m) => { const t = tips.update({ how, device, play, ...m }, step); if (t) { seen[t.id] = (seen[t.id] || 0) + step; seen.text = t.text; seen.live ||= m.live; } };
  for (let s = 0; s < pre; s += step) tick({ at, mode: at === 'defense' ? 'defPre' : 'offPre', live: false }); for (const a of acts) tips.did(a);
  for (let s = 0; s < live; s += step) tick({ at: '', mode, live: true }); for (let s = 0; s < 2; s += step) tick({ at: '', mode: 'watch', live: false }); return seen;
};
const kinds = (seen) => Object.keys(seen).filter((k) => k !== 'text' && k !== 'live');

test('a tip comes at the line, once, one a play, never while the ball is live, and leaves by itself', () => {
  const tips = createTips(memory()), had = [];
  for (let n = 0; n < 30; n++) {
    const s = down(tips, n, 'pass', ['snap', 'look', 'chargeStart', 'chargeEnd'], { pre: 8.5 }), k = kinds(s); assert.ok(k.length <= 1, `play ${n}: ${k}`); assert.ok(!s.live, 'nothing to read while it is live');
    for (const id of k) { assert.ok(!had.includes(id), `${id} a second time although he has shown that he knows`); had.push(id); assert.ok(s[id] < 6.6, `${id} stood ${s[id].toFixed(1)} s`); }
  }
  assert.ok(had.length >= 3 && had.length <= 8, had.join()); assert.equal(had[0], 'throw');
  assert.ok(down(createTips(memory()), 1, 'run', [], { pre: 14 }).snap, 'only he who stands at the line for ever is told how to begin');
});
test('it comes back in plainer words only when he clearly did not get it, and not for ever', () => {
  const tips = createTips(memory()), first = TIPS.find((t) => t.id === 'throw'); let shown = [];
  for (let n = 0; n < 14; n++) { const s = down(tips, n, 'pass', ['snap']); if (s.throw) shown.push(s.text); }  // he holds the ball and never lets go of it
  assert.equal(shown.length, 3); assert.equal(shown[0], first.touch); assert.equal(shown[1], first.again);
  const other = createTips(memory()); let n = 0; down(other, n++, 'pass', ['snap', 'chargeStart', 'chargeEnd']); for (; n < 8; n++) assert.ok(!down(other, n, 'pass', ['snap', 'chargeStart', 'chargeEnd']).throw, 'he threw it: no need to say it again');
});
test('doing it takes the tip away at once; never means never, every play means one a play', () => {
  const tips = createTips(memory()); for (let i = 0; i < 40; i++) tips.update({ at: 'pass', mode: 'offPre', play: 1, how: 'auto', device: 'touch' }, 1 / 30); assert.equal(tips.now, 'throw'); tips.did('chargeEnd'); assert.equal(tips.now, '');
  const never = createTips(memory()), always = createTips(memory()); let some = 0; for (let n = 0; n < 6; n++) { assert.deepEqual(kinds(down(never, n, 'run', [], { how: 'off' })), []); some += kinds(down(always, n, 'run', ['stick'], { how: 'on' })).length; } assert.equal(some, 6);
  const learned = memory(); for (let i = 0; i < 9; i++) for (const a of ['stick', 'chargeEnd', 'look', 'tackle', 'switch', 'skill', 'throwAway', 'catchHigh', 'pick', 'hotRoute', 'kick', 'snap']) learned.did(a);
  for (const at of ['run', 'defense', 'return', 'kick']) assert.equal(dueTip(at, learned), null, `${at}: he knows all that`);
});

test('three layouts', () => {
  assert.equal(pickLayout(390, 844).kind, 'tall'); assert.equal(pickLayout(844, 390).kind, 'short'); assert.equal(pickLayout(1440, 810).kind, 'wide');
  assert.equal(pickLayout(390, 844).u, 1); assert.equal(pickLayout(3840, 2160).u, 3840 / 1440);
});

test('two sheets do not share the name of an animation, and none hides what another one shows (the yards in the score strip had vanished that way)', () => {
  const moves = {}, shows = {}, dir = new URL('../css/', import.meta.url);
  for (const f of fs.readdirSync(dir)) {
    const css = fs.readFileSync(new URL(f, dir), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    for (const [, name] of css.matchAll(/@keyframes\s+([\w-]+)/g)) (moves[name] ||= []).push(f);
    for (const [, name, rule] of css.matchAll(/(?<=^|[{}])\s*\.([\w-]+)\s*\{([^}]*)/g)) ((shows[name] ||= {})[f] ||= []).push(/display:\s*none/.test(rule));
  }
  assert.deepEqual(Object.entries(moves).filter(([, files]) => files.length > 1), []);
  assert.deepEqual(Object.entries(shows).filter(([, by]) => Object.keys(by).length > 1 && Object.values(by).flat().some(Boolean)).map(([name, by]) => `${name}: ${Object.keys(by)}`), []);
});
test('what the score strip calls itself while the ball is live, at the goal line, on a first down is dressed by its own sheet alone', async () => {
  const strip = fs.readFileSync(new URL('../src/ui/scorebug.js', import.meta.url), 'utf8'), names = [...new Set([...strip.matchAll(/classCell\(el, '([\w-]+)'\)/g)].map((m) => m[1]))]; assert.ok(names.length >= 5 && names.includes('goal'), names.join(' '));
  for (const f of fs.readdirSync(new URL('../css/', import.meta.url))) for (const m of fs.readFileSync(new URL(`../css/${f}`, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{/g))
    for (const one of m[1].split(',').map((x) => x.trim())) for (const n of names) assert.ok(!new RegExp(`^(\\[[^\\]]*\\]\\s+)?\\.${n}$`).test(one), `${f} dresses everything called .${n}, the score strip too: ${one}`);
});

test('the score strip says the next down together with the card, never the old one beside it, and no down at a kick', async () => {
  const { createView } = await import('../tools/eyes.mjs'), v = createView({ size: '848x988', seed: 4, user: 0, sim: { settings: { user: 0, auto: true, quarterLen: 300 } } }), { sim } = v, g = sim.game, hud = v.app.hud, G = hud.m.game; Object.assign(v.app, { career: v.app.career || {}, trials: v.app.trials || {} });
  let i = 0, cards = 0, kicks = 0, was = null; while (cards < 12 && i++ < 60 * 600) {
    v.step(); if (g.choice) g.choose((g.choice.options.find((x) => x.primary) || g.choice.options[0]).id); if (i % 3) continue; hud.update(v.session); if (sim.play.special) { kicks++; assert.equal(G.goalToGo, false, 'goal to go at a kick'); }
    if (g.phase !== 'dead' || g.up?.next !== 'scrimmage') { if (was && g.phase === 'playcall' && !sim.play.special) { assert.deepEqual([g.down, g.possession, Math.round(g.toGoYards()), hud.m.game.spot.text], was, 'the down with the card was another one'); } if (g.phase !== 'dead') was = null; continue; }
    if (hud.m.result && !was) { cards++; was = [G.down, G.possession, Math.round(G.toGo), G.spot.text]; assert.ok(G.ahead, 'the card is there, and the strip still says the old down'); }
  }
  assert.ok(cards >= 12 && kicks > 20, `${cards} ${kicks}`);
});

test('every play and call in the book can be drawn, with finite numbers', () => {
  const b = bookOf(null);
  assert.ok(b.off.length && b.def.length);
  for (const g of b.off) for (const p of g.plays) { const s = playArt(p, b.def[0].plays[0], { big: true, w: 340, h: 200 }); assert.ok(!/NaN|undefined|Infinity/.test(s), p.id); }
  for (const g of b.def) for (const p of g.plays) assert.ok(!/NaN|undefined|Infinity/.test(playArt(null, p)), p.id);
  for (const id of ['verts', 'flood', 'mesh', 'dagger']) assert.ok(findIn(b.off, id), `the drills need ${id}`);
  for (const id of ['c3sky', 'c2', 'c1', 'c4']) assert.ok(findIn(b.def, id), `the drills need ${id}`);
});

test('numbers read the way a scoreboard writes them', () => {
  assert.equal(clockText(480), '8:00'); assert.equal(clockText(59.2), '1:00'); assert.equal(clockText(0), '0:00');
  assert.equal(ordinal(3), '3rd'); assert.equal(quarterText(5), 'OT'); assert.equal(quarterText(6), '2OT');
  assert.ok(!gaugeHTML({ label: 'x', value: '1,640', unit: 'lb', min: 0, max: 2400 }).includes('NaN'));
});

test('team ink is readable on paper', () => { for (const t of TEAMS) assert.ok(contrast(inkOn('#ffffff', t.colors), '#ffffff') >= 3, t.id); });

test('stick shaping', () => {
  const v = [0, 0, 0];
  assert.deepEqual(shape(0.1, 0.1, v), [0, 0, 0]);
  shape(0, -1, v); assert.equal(Math.round(v[1] * 100), -100);
  shape(0.2, 0, v); assert.ok(v[0] > 0 && v[0] < 0.08, 'the first movement is a slow one');
  assert.equal(flickDir(-30, 10), 'left'); assert.equal(flickDir(5, -40), 'up');
});

// ---------------------------------------------------------------- controls
const rig = (pads = []) => createGlass({ pads });

test('a key press is one action, however many frames or repeats it lasts', () => {
  const r = rig();
  r.input.poll('offPre'); r.key('keydown', 'Space'); r.key('keydown', 'Space', { repeat: true });
  r.input.poll('offPre'); r.input.poll('offPre');           // two frames without a tick between them
  assert.deepEqual(r.take('offPre'), ['snap']); assert.deepEqual(r.take('offPre'), []);
});

test('an action nobody had time for is forgotten, not saved up', () => {
  const r = rig();
  r.input.poll('run'); r.key('keydown', 'KeyC'); r.input.poll('run'); r.wait(400);
  assert.deepEqual(r.take('run'), []);
});

test('hold and let go to throw; losing the window lets go of everything without throwing', () => {
  const r = rig();
  r.input.poll('pass'); r.key('keydown', 'Space'); r.key('keydown', 'KeyW'); assert.deepEqual(r.take('pass'), ['chargeStart']);
  assert.equal(r.input.poll('pass').moveY, 1);
  r.key('keyup', 'Space'); assert.deepEqual(r.take('pass'), ['chargeEnd']);
  r.key('keydown', 'Space'); r.fire(r.win, 'blur');
  assert.deepEqual(r.take('pass'), ['chargeStart', 'chargeCancel']); assert.equal(r.input.poll('pass').moveY, 0);
});

test('two thumbs: the left one runs, all out by itself, and the right one swipes; in the pocket a short push is a step and a long one a run', () => {
  const r = rig();
  r.input.poll('run');
  r.touch('pointerdown', 1, 90, 700); r.touch('pointermove', 1, 90, 675);
  let c = r.input.poll('run'); assert.ok(c.moveY > 0.4 && c.moveY < 0.85 && c.sprint === 1, `${c.moveY}`);
  assert.equal(r.input.poll('pass').sprint, 0); r.touch('pointermove', 1, 90, 650); assert.equal(r.input.poll('pass').sprint, 1);
  r.touch('pointermove', 1, 90, 640); c = r.input.poll('run'); assert.equal(c.sprint, 1); assert.ok(c.moveY > 0.99);
  r.touch('pointerdown', 2, 300, 600); r.touch('pointermove', 2, 250, 605); r.touch('pointermove', 2, 200, 605); r.touch('pointerup', 2, 200, 605);
  assert.deepEqual(r.take('run'), ['jukeL']); assert.equal(r.input.poll('run').sprint, 1);
  r.touch('pointerup', 1, 90, 640); assert.equal(r.input.poll('run').moveY, 0);
});

test('the big button: a tap is the plain action, a flick the other one, a slide off the throw calls it off', () => {
  const r = rig(), tackle = new El({ act: 'tackle', up: 'hitstick' }), thro = new El({ hold: 'charge', up: 'pumpfake', down: 'throwAway' });
  r.input.poll('def');
  r.touch('pointerdown', 1, 330, 760, tackle); r.touch('pointerup', 1, 330, 760); assert.deepEqual(r.take('def'), ['tackle']);
  r.touch('pointerdown', 1, 330, 760, tackle); r.touch('pointermove', 1, 332, 720); r.touch('pointerup', 1, 332, 720); assert.deepEqual(r.take('def'), ['hitstick']);
  r.touch('pointerdown', 1, 330, 760, tackle); r.take('def'); r.wait(200); assert.deepEqual(r.take('def'), ['tackle'], 'held still'); r.wait(400); r.touch('pointerup', 1, 330, 760); assert.deepEqual(r.take('def'), [], 'letting go is not a second tackle');
  r.input.poll('pass');
  r.touch('pointerdown', 1, 330, 760, thro); r.touch('pointerup', 1, 330, 760); assert.deepEqual(r.take('pass'), ['chargeStart', 'chargeCancel'], 'the second half of a double tap on Snap is not a throw');
  r.wait(500);
  r.touch('pointerdown', 1, 330, 760, thro); r.touch('pointerup', 1, 330, 760); assert.deepEqual(r.take('pass'), ['chargeStart', 'chargeEnd']);
  r.touch('pointerdown', 1, 330, 760, thro); r.touch('pointermove', 1, 330, 800); r.touch('pointermove', 1, 330, 762); r.touch('pointerup', 1, 330, 762); assert.deepEqual(r.take('pass'), ['chargeStart', 'chargeCancel', 'chargeStart', 'chargeEnd'], 'sliding back takes the offer back');
  r.touch('pointerdown', 1, 330, 760, thro); r.touch('pointermove', 1, 330, 800); r.touch('pointerup', 1, 330, 800); assert.deepEqual(r.take('pass'), ['chargeStart', 'chargeCancel', 'throwAway']);
});

test('a tackle asked for a step too early is still wanted a moment later, and not a moment longer', () => {
  const r = rig(), tackle = new El({ act: 'tackle', up: 'hitstick' }), sw = new El({ act: 'switch' }), tap = (e) => { r.touch('pointerdown', 1, 330, 760, e); r.touch('pointerup', 1, 330, 760); };
  r.input.poll('def'); tap(tackle); assert.deepEqual(r.take('def'), ['tackle']); r.wait(120); assert.deepEqual(r.take('def'), ['tackle'], 'he has not reached him yet'); r.wait(250); assert.deepEqual(r.take('def'), [], 'too late now');
  tap(tackle); r.take('def'); assert.deepEqual(r.take('run'), [], 'the ball has changed hands'); r.input.poll('def'); assert.deepEqual(r.take('def'), []);
  tap(tackle); r.take('def'); tap(sw); assert.deepEqual(r.take('def'), ['switch']); assert.deepEqual(r.take('def'), [], 'another man, another decision');
  assert.equal(r.heard.filter((x) => x[0] === 'act' && x[1].name === 'tackle').length, 3, 'told once each');
});

test('menus take the keys, and what was pressed in them never reaches the field', () => {
  const r = rig();
  r.input.poll('offPre'); r.bus.emit('menu', { open: true });
  r.key('keydown', 'ArrowDown'); r.key('keydown', 'Space');
  assert.deepEqual(r.heard.filter((x) => x[0] === 'nav').map((x) => x[1].dir), ['down', 'ok']);
  r.bus.emit('menu', { open: false }); assert.deepEqual(r.take('offPre'), []);
});

test('somebody who presses on neither calls the play that comes up under his thumb nor snaps it; who waits for the cards chooses at once', () => {
  const r = rig(), shown = (what, open = true) => r.bus.emit('menu', { open, what }), space = () => { r.key('keydown', 'Space'); r.key('keyup', 'Space'); }, count = () => r.heard.filter((x) => x[0] === 'nav').length;
  shown('rest'); space(); r.wait(300); space(); assert.equal(count(), 2, 'while something is only shown every press goes on');
  shown('cards'); r.wait(150); space(); r.wait(300); space(); assert.equal(count(), 2, 'the cards have just come'); r.key('keydown', 'Digit2'); assert.equal(count(), 3, 'but any other button counts'); space(); assert.equal(count(), 4, 'and he is no longer pressing on');
  shown('rest'); r.key('keydown', 'KeyH'); assert.equal(count(), 5, 'any letter goes on'); space(); shown('cards'); r.wait(800); space(); assert.equal(count(), 7, 'he has held still and looked'); shown('rest'); shown('cards'); space(); assert.equal(count(), 8, 'he had pressed nothing: at once');
  shown('rest'); space(); shown('cards'); for (let i = 0; i < 4; i++) { r.wait(300); space(); } assert.equal(count(), 10, 'who goes on for longer than a second means it');
  shown('', false); r.input.poll('offPre'); r.wait(300); space(); assert.deepEqual(r.take('offPre'), [], 'in the same breath: no snap'); r.wait(900); r.input.poll('offPre'); space(); assert.deepEqual(r.take('offPre'), ['snap']);
});

const aPad = () => { const pad = { connected: true, id: 'DualSense Wireless Controller', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ value: 0, pressed: false })) }; return { pad, press: (name, v = 1) => { pad.buttons[PAD[name]].value = v; } }; };
test('a gamepad: every man has a button, a tap floats and a hold drills, the right trigger sprints; edges once', () => {
  const { pad, press } = aPad(), r = createGlass({ pads: [pad] }); pad.axes[1] = -1;
  r.root.kids = [new El({ look: '7', man: '1', read: '2' }, { x: 100, y: 300, r: 24 }), new El({ look: '9', man: '5', read: '1' }, { x: 300, y: 300, r: 24 })];
  r.frame(); r.input.poll('pass');
  press('RT'); r.frame(); assert.deepEqual(r.take('pass'), []); assert.equal(r.input.poll('pass').sprint, 1, 'in the pocket too: he runs with it'); assert.ok(r.input.poll('pass').moveY > 0.99); press('RT', 0); r.frame();
  press('X'); r.frame(); r.frame(); let a = r.take('pass'); assert.equal(a.length, 1); assert.equal(a[0].chargeTo, 7); assert.equal(a[0].tap, true); press('X', 0); r.frame(); assert.deepEqual(r.take('pass'), ['chargeEnd']);
  press('RB'); r.frame(); a = r.take('pass'); assert.equal(a[0].chargeTo, 9, 'the fifth man is on the shoulder'); press('RB', 0); r.frame(); r.take('pass');
  r.input.poll('run'); press('RT'); r.frame(); assert.equal(r.input.poll('run').sprint, 1); assert.deepEqual(r.take('run'), []);
  pad.axes[2] = -1; r.frame(); r.frame(); assert.deepEqual(r.take('run'), ['jukeL']);
  assert.equal(r.input.lastDevice, 'pad'); assert.equal(r.heard.filter((x) => x[0] === 'device').pop()[1].brand, 'ps');
  r.bus.emit('menu', { open: true }); press('A'); r.frame(); r.frame();
  assert.deepEqual(r.heard.filter((x) => x[0] === 'nav').map((x) => x[1].dir), ['up', 'ok']);
});
test('with "Pro passing" the right trigger throws where he looks, and does not sprint in the pocket', () => {
  const { pad, press } = aPad(), r = createGlass({ pads: [pad], settings: { passing: 'pro' } }); pad.axes[1] = -1;
  r.frame(); r.input.poll('pass');
  press('RT'); r.frame(); assert.deepEqual(r.take('pass'), ['chargeStart']); assert.equal(r.input.poll('pass').sprint, 0); assert.ok(r.input.poll('pass').moveY > 0.99);
  press('RT', 0); r.frame(); r.frame(); assert.deepEqual(r.take('pass'), ['chargeEnd']);
});

test('the pad shakes for his own man only, and harder for a harder hit', () => {
  const sim = { players: [{ id: 0, team: 0 }, { id: 1, team: 1 }, { id: 2, team: 0 }] };
  assert.equal(feelOf({ type: 'hit', a: 1, b: 2, impulse: 600 }, sim, 0, 0), null);
  const soft = feelOf({ type: 'hit', a: 1, b: 0, impulse: 120 }, sim, 0, 0), hard = feelOf({ type: 'hit', a: 1, b: 0, impulse: 600 }, sim, 0, 0); assert.ok(hard[0] > soft[0] && hard[2] > soft[2]);
  assert.ok(feelOf({ type: 'juke', by: 0 }, sim, 0, 0)); assert.equal(feelOf({ type: 'juke', by: 1 }, sim, 0, 0), null); assert.ok(feelOf({ type: 'catch', by: 2 }, sim, 0, 0));
});
