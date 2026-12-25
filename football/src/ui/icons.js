// Icons drawn for this game on a 24 unit grid: solid shapes, square ends, no outlines thinner than 2.5.
const P = {
  pause: '<path d="M6 4h4v16H6zM14 4h4v16h-4z"/>',
  play: '<path d="M6 3.5 20 12 6 20.5z"/>',
  back: '<path d="M14.5 3 17 5.5 10.5 12 17 18.5 14.5 21 5.5 12z"/>',
  next: '<path d="M9.5 3 7 5.5 13.5 12 7 18.5 9.5 21 18.5 12z"/>',
  up: '<path d="M3 14.5 5.5 17 12 10.5 18.5 17 21 14.5 12 5.5z"/>',
  down: '<path d="M3 9.5 5.5 7 12 13.5 18.5 7 21 9.5 12 18.5z"/>',
  close: '<path d="M5.5 3 12 9.5 18.5 3 21 5.5 14.5 12 21 18.5 18.5 21 12 14.5 5.5 21 3 18.5 9.5 12 3 5.5z"/>',
  check: '<path d="M9.5 19.5 2.5 12.5 5 10 9.5 14.5 19 5 21.5 7.5z"/>',
  flip: '<path d="M10.5 3v18h3V3zM8 6 1 12l7 6zM16 6l7 6-7 6z"/>',
  swap: '<path d="M8 2 2 8l6 6v-4.5h13v-3H8zM16 10v4.5H3v3h13V22l6-6z"/>',
  // A football seen side on: the possession mark, legible at 14 px.
  ball: '<path d="M12 5C6.5 5 2.5 8.5 1 12c1.5 3.5 5.5 7 11 7s9.5-3.5 11-7c-1.5-3.5-5.5-7-11-7zm-5 6h1.5V9.5H10V11h4V9.5h1.5V11H17v2h-1.5v1.5H14V13h-4v1.5H8.5V13H7z" fill-rule="evenodd"/>',
  eye: '<path d="M12 5C6.5 5 2.5 9 1 12c1.5 3 5.5 7 11 7s9.5-4 11-7c-1.5-3-5.5-7-11-7zm0 11.2A4.2 4.2 0 1 1 12 7.8a4.2 4.2 0 0 1 0 8.4zm0-2A2.2 2.2 0 1 0 12 9.8a2.2 2.2 0 0 0 0 4.4z" fill-rule="evenodd"/>',
  shield: '<path d="M12 2 3 5v7c0 5 4 8.5 9 10 5-1.5 9-5 9-10V5z"/>',
  replay: '<path d="M12 4a8 8 0 1 1-7.7 5.8l2.5.7A5.4 5.4 0 1 0 12 6.6V10L6.2 5.3 12 .6zM10.2 9.4v6l4.8-3z"/>',
  film: '<path d="M2 4h20v16H2zm2.5 2.5v2.5H7V6.5zm0 4.2v2.6H7v-2.6zm0 4.3v2.5H7V15zM17 6.5v2.5h2.5V6.5zm0 4.2v2.6h2.5v-2.6zm0 4.3v2.5h2.5V15zM9 6.5v11h6v-11z" fill-rule="evenodd"/>',
  whistle: '<path d="M2 7h12l1.5 2H22v3h-4.2A6.5 6.5 0 1 1 5.6 11H2zm9.5 5A2.5 2.5 0 1 0 11.5 17a2.5 2.5 0 0 0 0-5z" fill-rule="evenodd"/>',
  sun: '<path d="M10.7 1h2.6v4h-2.6zm0 18h2.6v4h-2.6zM1 10.7h4v2.6H1zm18 0h4v2.6h-4zM3.3 5.1l1.8-1.8L8 6.2 6.2 8zM16 17.8l1.8-1.8 2.9 2.9-1.8 1.8zM18.9 3.3l1.8 1.8L17.8 8 16 6.2zM6.2 16 8 17.8l-2.9 2.9-1.8-1.8zM12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10z"/>',
  dusk: '<path d="M1 17h22v2.6H1zM12 7a6 6 0 0 0-6 6v2h12v-2a6 6 0 0 0-6-6zM10.7 1h2.6v4h-2.6zM2.8 6.6l1.8-1.8 2.6 2.6-1.8 1.8zM19.4 4.8l1.8 1.8-2.6 2.6-1.8-1.8z"/>',
  moon: '<path d="M14.5 2A10 10 0 1 0 22 14.8 8.5 8.5 0 0 1 14.5 2z"/>',
  clear: '<path d="M12 5.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13z"/>',
  cloud: '<path d="M7 19a5 5 0 0 1-.6-9.96A6.5 6.5 0 0 1 19 10.6 4.3 4.3 0 0 1 18.2 19z"/>',
  rain: '<path d="M7 14a4.5 4.5 0 0 1-.4-8.98A6 6 0 0 1 18.2 6.3 3.9 3.9 0 0 1 17.6 14zM6.5 16h2.4l-1.5 5.5H5zM11.3 16h2.4l-1.5 5.5H9.8zM16 16h2.4l-1.5 5.5h-2.4z"/>',
  snow: '<path d="M10.7 1h2.6v5.2l3.7-3.7 1.8 1.8-4.5 4.5v0H23v2.6h-5.2l3.2 3.2-1.8 1.8-5-5h-.9v11.6h-2.6V11.4h-.9l-5 5L3 14.6l3.2-3.2H1V8.8h8.7L5.2 4.3 7 2.5l3.7 3.7z"/>',
  key: '<path d="M2 5h20v14H2zm3 3v2.5h2.5V8zm4 0v2.5h2.5V8zm4 0v2.5h2.5V8zm4 0v2.5h2V8zM5 13v3h14v-3z" fill-rule="evenodd"/>',
};
export const icon = (name, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true">${P[name] || ''}</svg>`;
