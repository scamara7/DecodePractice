// Goes into the page before its own scripts: a clock that can be taken over, and a gamepad nobody holds.
//
//   PLAY.plug()            the pad is there from now on (window event 'gamepadconnected')
//   PLAY.take()            time stands still from now on and moves only with
//   PLAY.step(1 / 60)      timers and frame callbacks that are due run; settle() puts every style that moves where it would be
//   PLAY.pad               the pad itself: axes[4], buttons[17], as the browser would report them
(() => {
  const now0 = performance.now.bind(performance), D0 = Date, raf0 = window.requestAnimationFrame.bind(window), caf0 = window.cancelAnimationFrame.bind(window);
  const st0 = window.setTimeout.bind(window), ct0 = window.clearTimeout.bind(window), si0 = window.setInterval.bind(window), ci0 = window.clearInterval.bind(window);
  const START = Date.UTC(2027, 0, 3, 1, 20), timers = new Map(), frames = new Map(), seen = new WeakMap(); let vt = 0, n = 1e9;
  const button = () => ({ pressed: false, touched: false, value: 0 });
  const P = window.PLAY = {
    on: false, shake: 0,
    pad: { id: 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)', index: 0, connected: false, mapping: 'standard', timestamp: 0, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, button), vibrationActuator: { type: 'dual-rumble', playEffect(_, o = {}) { P.shake = Math.max(P.shake, o.strongMagnitude || 0); return Promise.resolve('complete'); } } },
    plug(id) { if (id) P.pad.id = id; P.pad.connected = true; dispatchEvent(new Event('gamepadconnected')); },
    take() { if (!P.on) { vt = now0(); P.on = true; } },
    get now() { return vt; },
    step(dt) {
      vt += dt * 1000; P.pad.timestamp = vt; P.shake *= 0.86;
      for (const [id, t] of [...timers].sort((a, b) => a[1].at - b[1].at)) if (t.at <= vt && timers.has(id)) { if (t.every) t.at += t.every; else timers.delete(id); t.f(...t.a); }
      const list = [...frames]; frames.clear(); for (const [, f] of list) f(vt);
    },
    settle() {
      for (const a of document.getAnimations()) {
        if (a.playState === 'finished') continue; let t0 = seen.get(a); if (t0 === undefined) { t0 = vt; seen.set(a, vt); a.pause(); }
        const end = a.effect?.getComputedTiming().endTime ?? 0; if (vt - t0 >= end) a.finish(); else a.currentTime = vt - t0;
      }
    },
  };
  navigator.getGamepads = () => [P.pad.connected ? P.pad : null, null, null, null];
  performance.now = () => (P.on ? vt : now0());
  window.Date = class extends D0 { constructor(...a) { if (a.length) super(...a); else super(window.Date.now()); } static now() { return START + Math.round(P.on ? vt : now0()); } };
  window.requestAnimationFrame = (f) => { if (!P.on) return raf0(f); const id = n++; frames.set(id, f); return id; };
  window.cancelAnimationFrame = (id) => { if (!frames.delete(id)) caf0(id); };
  window.setTimeout = (f, ms = 0, ...a) => { if (!P.on || typeof f !== 'function') return st0(f, ms, ...a); const id = n++; timers.set(id, { at: vt + (+ms || 0), f, a }); return id; };
  window.clearTimeout = (id) => { if (!timers.delete(id)) ct0(id); };
  window.setInterval = (f, ms = 0, ...a) => { if (!P.on || typeof f !== 'function') return si0(f, ms, ...a); const id = n++; timers.set(id, { at: vt + (+ms || 0), every: Math.max(4, +ms || 0), f, a }); return id; };
  window.clearInterval = (id) => { if (!timers.delete(id)) ci0(id); };
})();
