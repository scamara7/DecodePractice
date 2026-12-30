// A second pair of hands. Phones have six cores and the page runs on one of them: long calculations can go to another.

/** Runs a function there that needs nothing but its arguments (it travels as text, so nothing from the file around it either, except the functions in fn.needs) and gives back what it returns. Where the browser forbids that, it runs here. */
export function beside(fn, ...args) {
  return new Promise((done) => {
    let w; const here = () => { w?.terminate(); done(fn(...args)); };
    try {
      const at = URL.createObjectURL(new Blob([`${(fn.needs || []).join('\n')}\nconst f = ${fn}, found = [], look = (o) => { if (ArrayBuffer.isView(o)) found.push(o.buffer); else if (o && typeof o === 'object') Object.values(o).forEach(look); }; onmessage = (e) => { const r = f(...e.data); look(r); postMessage(r, found); };`], { type: 'text/javascript' }));
      w = new Worker(at); URL.revokeObjectURL(at);
    } catch { return here(); }
    w.onmessage = (e) => { w.terminate(); done(e.data); }; w.onerror = (e) => { e.preventDefault(); here(); }; w.postMessage(args);
  });
}
