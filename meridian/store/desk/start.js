// Starts the desk on the real site. The preview page starts it with its own api instead.
import { mount } from './desk.js';

async function api(path, body) {
  const r = await fetch('/api/desk/' + path, {
    method: body ? 'POST' : 'GET', credentials: 'same-origin', cache: 'no-store',
    headers: { 'x-tz': Intl.DateTimeFormat().resolvedOptions().timeZone, ...(body && { 'content-type': 'application/json' }) },
    ...(body && { body: JSON.stringify(body) }),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw { status: r.status, error: data.error, message: data.message, ...data };
  return data;
}

// k/ holds small pictures, each from the side that carries the design. That is the only side the desk asks for.
mount(document.body, { api, picture: (code, color) => `/k/${code}-${color}.webp` });
