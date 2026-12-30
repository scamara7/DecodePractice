// A phone, a keyboard and a controller without a browser: the real input code (src/input/input.js) runs against a page made of
// plain event targets, on a clock that only moves when it is told to. For the tests and for the thumbs that play (thumbs.js).
import { createBus } from '../../src/ui/bus.js';
import { createInput } from '../../src/input/input.js';

/** An element with nothing but what the input code asks of one. at: where it lies, { x, y, r }. */
export class El extends EventTarget {
  constructor(data = {}, at = null) {
    super(); this.dataset = data; this.style = {}; this.at = at; this.kids = []; const c = new Set();
    this.classList = { add: (...x) => x.forEach((i) => c.add(i)), remove: (...x) => x.forEach((i) => c.delete(i)), toggle: (x, on) => (on ? c.add(x) : c.delete(x)), contains: (x) => c.has(x) };
  }
  closest(sel) { return (sel.includes('data-act') && (this.dataset.act || this.dataset.hold)) || (sel.includes('data-look') && !sel.includes('data-act') && this.dataset.look !== undefined) ? this : null; }
  contains() { return true; }
  querySelector() { return null; } querySelectorAll() { return this.kids; }
  getBoundingClientRect() { const a = this.at; return a ? { left: a.x - a.r, top: a.y - a.r, width: 2 * a.r, height: 2 * a.r } : { left: 0, top: 0, width: innerWidth, height: innerHeight }; }
  setPointerCapture() {}
}

/** pads: what is plugged in, null: a page that may not look. */
export function createGlass({ pads = [], w = 390, h = 844, settings = {} } = {}) {
  const win = new EventTarget(), doc = new El(), root = new El(), canvas = new El(), bus = createBus(), heard = [];
  doc.documentElement = new El(); doc.body = new El();
  let t = 1000, next = null;
  const set = (k, v) => Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
  set('window', win); set('document', doc); set('innerWidth', w); set('innerHeight', h); set('matchMedia', () => ({ matches: true })); set('getComputedStyle', () => ({ fontSize: '16px' }));
  set('navigator', { getGamepads() { if (!pads) throw new Error('not allowed here'); return pads; } }); set('requestAnimationFrame', (f) => { next = f; return 1; }); set('cancelAnimationFrame', () => {}); set('performance', { now: () => t });
  bus.on('*', (p, name) => heard.push([name, p]));
  const input = createInput(canvas, root, bus); for (const k in settings) bus.emit('setting', { key: k, value: settings[k] });
  const fire = (target, type, o = {}) => { const e = new Event(type, { cancelable: true }); for (const k in o) Object.defineProperty(e, k, { value: o[k] }); target.dispatchEvent(e); return e; };
  const key = (type, code, o) => fire(win, type, { code, ...o });
  const touch = (type, id, x, y, on = canvas) => fire(type === 'pointerdown' ? doc : win, type, { pointerId: id, clientX: x, clientY: y, pointerType: 'touch', ...(type === 'pointerdown' ? { target: on } : {}) });
  /** A mouse: down and up with one of its buttons (0 left, 2 right), and moved in between. */
  let held = 0; const mouse = (type, x, y, button = 0, on = canvas) => { const b = button ? 2 : 1; if (type === 'pointerdown') held |= b; else if (type === 'pointerup') held &= ~b; return fire(type === 'pointerdown' ? doc : win, type, { pointerId: 1, clientX: x, clientY: y, pointerType: 'mouse', button: type === 'pointermove' ? -1 : button, buttons: held, ...(type === 'pointerdown' ? { target: on } : {}) }); };
  /** One tick of the simulation: read the actions, then empty them, exactly as Sim.step does. */
  const take = (mode) => { const c = input.poll(mode), a = c.actions; c.actions = []; return a; };
  const frame = () => { const f = next; next = null; f?.(); };
  return { frame, input, bus, heard, key, touch, mouse, take, fire, win, root, canvas, wait: (ms) => { t += ms; } };
}
