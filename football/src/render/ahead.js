/** f() runs with a renderer that has the shaders built for whatever it is told to paint, and paints nothing. A driver builds many of them side by side as long as nobody waits for one. but: a scene that is left out. */
export function instead(renderer, f, but = null) {
  const { render } = renderer; renderer.render = (scene, camera) => { if (scene !== but) renderer.compile(scene, camera); };
  try { return f(); } finally { renderer.render = render; }
}
