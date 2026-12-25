// The one channel between the interface, the controls and the game. Names and payloads are listed at the
// bottom of src/ui/model.js.

export function createBus() {
  const map = new Map();
  const off = (name, fn) => { map.get(name)?.delete(fn); };
  const on = (name, fn) => {
    if (!map.has(name)) map.set(name, new Set());
    map.get(name).add(fn);
    return () => off(name, fn);
  };
  /** Listeners run in the order they were added. '*' hears everything as (payload, name). */
  const emit = (name, payload) => {
    // Copied first: a listener may remove itself while it runs.
    for (const fn of [...(map.get(name) || [])]) fn(payload, name);
    for (const fn of [...(map.get('*') || [])]) fn(payload, name);
  };
  return { on, off, emit };
}
