// Long work in small pieces: whoever builds something says every now and then that somebody else may have the page for a moment.
export const soon = (ms) => new Promise((ok) => setTimeout(ok, ms));

/** The browser paints the menu and answers a finger. In a page nobody looks at timers stand nearly still, messages do not. */
export const breath = () => (globalThis.document?.hidden ? new Promise((ok) => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); ok(); }; c.port2.postMessage(0); }) : soon(0));
