// The parts of the interface that can be checked without a browser: bindings, hints, layout, drawings, and the
// controls, which run here against a stand-in document made of plain event targets.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createBus } from '../src/ui/bus.js';
import { awake, conflicts, defaultKeys, CONTROLS, CONTROL, PAD } from '../src/input/bindings.js';
import { HINTS, createLearned, pickHint } from '../src/ui/learned.js';
import { pickLayout } from '../src/ui/layout.js';
import { bookOf, findIn } from '../src/ui/book.js';
import { playArt } from '../src/ui/playart.js';
import { gaugeHTML } from '../src/ui/ruler.js';
import { clockText, ordinal, quarterText } from '../src/ui/dom.js';
import { TEAMS } from '../src/football/teams.js';
import { inkOn, contrast } from '../src/ui/color.js';
import { createInput, shape, flickDir } from '../src/input/input.js';

test('no two controls fire together on the default keys or on a pad', () => {
  const keys = defaultKeys();
  for (const c of CONTROLS) assert.deepEqual(conflicts(keys, c.id, keys[c.id]), [], c.id);
  for (const [mode, side] of [['offPre', 'O'], ['defPre', 'D'], ['pass', 'O'], ['run', 'O'], ['air', 'O'], ['air', 'D'], ['def', 'D'], ['kick', 'O']]) {
    const used = awake(mode, side).filter((c) => PAD[c.pad] !== undefined && !(mode === 'pass' && c.id === 'sprint')).map((c) => c.pad);
    assert.equal(new Set(used).size, used.length, `${mode} ${side}: ${used}`);
  }
});

test('hints name real controls and retire once learned', () => {
  for (const h of HINTS) for (const t of Object.values(h.text)) for (const [, id] of t.matchAll(/\{(\w+)\}/g)) assert.ok(CONTROL[id], `${h.id}: ${id}`);
  const box = new Map(), learned = createLearned({ getItem: (k) => box.get(k) ?? null, setItem: (k, v) => box.set(k, v) });
  assert.equal(pickHint('pass', 'O', learned).id, 'look');
  for (let i = 0; i < 4; i++) learned.did('nextRead');
  assert.equal(pickHint('pass', 'O', learned).id, 'charge');
});

test('three layouts', () => {
  assert.equal(pickLayout(390, 844).kind, 'tall'); assert.equal(pickLayout(844, 390).kind, 'short'); assert.equal(pickLayout(1440, 810).kind, 'wide');
  assert.equal(pickLayout(390, 844).u, 1); assert.equal(pickLayout(3840, 2160).u, 3840 / 1440);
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
class El extends EventTarget {
  constructor(data = {}) { super(); this.dataset = data; this.style = {}; const c = new Set(); this.classList = { add: (...x) => x.forEach((i) => c.add(i)), remove: (...x) => x.forEach((i) => c.delete(i)), toggle: (x, on) => (on ? c.add(x) : c.delete(x)), contains: (x) => c.has(x) }; }
  closest(sel) { return (sel.includes('data-act') && (this.dataset.act || this.dataset.hold)) || (sel.includes('data-look') && !sel.includes('data-act') && this.dataset.look) ? this : null; }
  contains() { return true; }
  querySelector() { return null; } querySelectorAll() { return []; }
  getBoundingClientRect() { return { left: 0, top: 0, width: 390, height: 844 }; }
  setPointerCapture() {}
}
function rig(pads = []) {
  const win = new EventTarget(), doc = new El(), root = new El(), canvas = new El(), bus = createBus(), heard = [];
  doc.documentElement = new El(); doc.body = new El();
  let t = 1000;
  const set = (k, v) => Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
  set('window', win); set('document', doc); set('innerWidth', 390); set('innerHeight', 844); set('matchMedia', () => ({ matches: true })); set('getComputedStyle', () => ({ fontSize: '16px' }));
  set('navigator', { getGamepads: () => pads }); let next = null; set('requestAnimationFrame', (f) => { next = f; return 1; }); set('cancelAnimationFrame', () => {}); set('performance', { now: () => t });
  bus.on('*', (p, name) => heard.push([name, p]));
  const input = createInput(canvas, root, bus);
  const fire = (target, type, o = {}) => { const e = new Event(type, { cancelable: true }); for (const k in o) Object.defineProperty(e, k, { value: o[k] }); target.dispatchEvent(e); return e; };
  const key = (type, code, o) => fire(win, type, { code, ...o });
  const touch = (type, id, x, y, on = canvas) => fire(type === 'pointerdown' ? doc : win, type, { pointerId: id, clientX: x, clientY: y, pointerType: 'touch', ...(type === 'pointerdown' ? { target: on } : {}) });
  /** One tick of the simulation: read the actions, then empty them, exactly as Sim.step does. */
  const take = (mode) => { const c = input.poll(mode), a = c.actions; c.actions = []; return a; };
  const frame = () => { const f = next; next = null; f?.(); };
  return { frame, input, bus, heard, key, touch, take, fire, win, wait: (ms) => { t += ms; } };
}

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

test('two thumbs: the left one runs and sprints at the edge, the right one flicks', () => {
  const r = rig();
  r.input.poll('run');
  r.touch('pointerdown', 1, 90, 700); r.touch('pointermove', 1, 90, 675);
  let c = r.input.poll('run'); assert.ok(c.moveY > 0.3 && c.moveY < 0.8 && c.sprint === 0, `${c.moveY}`);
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
  r.touch('pointerdown', 1, 330, 760, tackle); r.take('def'); r.wait(200); assert.deepEqual(r.take('def'), ['tackle'], 'held still'); r.touch('pointerup', 1, 330, 760); assert.deepEqual(r.take('def'), []);
  r.input.poll('pass');
  r.touch('pointerdown', 1, 330, 760, thro); r.touch('pointerup', 1, 330, 760); assert.deepEqual(r.take('pass'), ['chargeStart', 'chargeCancel'], 'the second half of a double tap on Snap is not a throw');
  r.wait(500);
  r.touch('pointerdown', 1, 330, 760, thro); r.touch('pointerup', 1, 330, 760); assert.deepEqual(r.take('pass'), ['chargeStart', 'chargeEnd']);
  r.touch('pointerdown', 1, 330, 760, thro); r.touch('pointermove', 1, 330, 800); r.touch('pointermove', 1, 330, 762); r.touch('pointerup', 1, 330, 762); assert.deepEqual(r.take('pass'), ['chargeStart', 'chargeCancel', 'chargeStart', 'chargeEnd'], 'sliding back takes the offer back');
  r.touch('pointerdown', 1, 330, 760, thro); r.touch('pointermove', 1, 330, 800); r.touch('pointerup', 1, 330, 800); assert.deepEqual(r.take('pass'), ['chargeStart', 'chargeCancel', 'throwAway']);
});

test('menus take the keys, and what was pressed in them never reaches the field', () => {
  const r = rig();
  r.input.poll('offPre'); r.bus.emit('menu', { open: true });
  r.key('keydown', 'ArrowDown'); r.key('keydown', 'Space');
  assert.deepEqual(r.heard.filter((x) => x[0] === 'nav').map((x) => x[1].dir), ['down', 'ok']);
  r.bus.emit('menu', { open: false }); assert.deepEqual(r.take('offPre'), []);
});

test('a gamepad: edges once, the right trigger throws from the pocket and sprints elsewhere', () => {
  const pad = { connected: true, id: 'DualSense Wireless Controller', axes: [0, -1, 0, 0], buttons: Array.from({ length: 17 }, () => ({ value: 0, pressed: false })) };
  const press = (name, v = 1) => { pad.buttons[PAD[name]].value = v; };
  const r = rig([pad]);
  r.frame(); r.input.poll('pass');
  press('RT'); r.frame(); assert.deepEqual(r.take('pass'), ['chargeStart']); assert.equal(r.input.poll('pass').sprint, 0); assert.ok(r.input.poll('pass').moveY > 0.99);
  press('RT', 0); r.frame(); r.frame(); assert.deepEqual(r.take('pass'), ['chargeEnd']);
  r.input.poll('run'); press('RT'); r.frame(); assert.equal(r.input.poll('run').sprint, 1); assert.deepEqual(r.take('run'), []);
  pad.axes[2] = -1; r.frame(); r.frame(); assert.deepEqual(r.take('run'), ['jukeL']);
  assert.equal(r.input.lastDevice, 'pad'); assert.equal(r.heard.filter((x) => x[0] === 'device').pop()[1].brand, 'ps');
  r.bus.emit('menu', { open: true }); press('A'); r.frame(); r.frame();
  assert.deepEqual(r.heard.filter((x) => x[0] === 'nav').map((x) => x[1].dir), ['up', 'ok']);
});
