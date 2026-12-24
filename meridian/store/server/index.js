// Meridian's server: a JSON API in front of the static pages. Web-standard code only, so it runs on Cloudflare,
// in the tests and inside a browser tab alike.
import * as shop from './shop.js';
import * as desk from './desk.js';
import { context, json, Refusal } from './web.js';
import { sweep } from './orders.js';

const ROUTES = {
  'store': { GET: shop.store },
  'checkout': { POST: shop.checkout },
  'checkout/cancel': { POST: shop.cancel },
  'stripe': { POST: shop.webhook },
  'order': { GET: shop.order },
  'order/withdraw': { POST: shop.withdraw },
  'list': { POST: shop.join },
  'message': { POST: shop.message },
  'desk/in': { POST: desk.enter },
  'desk/out': { POST: desk.leave },
  'desk/home': { GET: desk.home },
  'desk/orders': { GET: desk.orders },
  'desk/order': { GET: c => desk.order(c), POST: desk.change },
  'desk/stock': { GET: desk.stock, POST: desk.setStock },
  'desk/piece': { POST: desk.setPiece },
  'desk/settings': { GET: desk.getSettings, POST: desk.setSettings },
  'desk/list': { GET: desk.list, POST: desk.takeOff },
  'desk/messages': { GET: desk.messages },
  'desk/message': { POST: desk.setMessage },
  'desk/orders.csv': { GET: desk.ordersCsv },
  'desk/list.csv': { GET: desk.listCsv },
};

async function api(c, path) {
  const route = Object.hasOwn(ROUTES, path) && ROUTES[path];
  if (!route) return json({ error: 'missing', message: 'There is nothing here.' }, 404);
  const method = c.request.method === 'HEAD' ? 'GET' : c.request.method;
  const allow = [...Object.keys(route), ...(route.GET ? ['HEAD'] : []), 'OPTIONS'].join(', ');
  if (method === 'OPTIONS') return new Response(null, { status: 204, headers: { allow, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });
  if (!Object.hasOwn(route, method)) return json({ error: 'method', message: 'That is not how this works.' }, 405, { allow });
  if (path.startsWith('desk/')) await desk.guard(c, path.slice(5));
  const out = await route[method](c);
  return out instanceof Response ? out : json(out);
}

function trouble(e) {
  if (e instanceof Refusal) return json({ error: e.error, message: e.message, ...e.more }, e.status);
  console.error('error:', e?.stack || e); // for the owner's logs, never for the visitor
  if (/no such (table|column)/.test(e?.message)) return json({ error: 'setup', message: 'The store is not set up yet.' }, 503);
  return json({ error: 'broken', message: 'Something went wrong on our side. Please try again in a moment.' }, 500);
}

export async function handle(request, env, ctx) {
  const url = new URL(request.url);
  if (url.pathname !== '/api' && !url.pathname.startsWith('/api/')) return env.ASSETS ? env.ASSETS.fetch(request) : new Response('Not found', { status: 404 });
  let out;
  try { out = await api(context(env, ctx, request), url.pathname.slice(5)); } catch (e) { out = trouble(e); }
  return request.method === 'HEAD' ? new Response(null, out) : out;
}

export default {
  fetch: handle,
  scheduled: (event, env, ctx) => sweep(context(env, ctx)),
};
