// Requests, answers, addresses, limits: the small things every endpoint needs.
import { safeZone } from './noon.js';

export class Refusal extends Error {
  constructor(status, error, message, more) { super(message); Object.assign(this, { status, error, more }); }
}
export const refuse = (status, error, message, more) => { throw new Refusal(status, error, message, more); };

const SAFE = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' };
export const json = (data, status = 200, headers) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', ...SAFE, ...headers } });
export const file = (text, name) =>
  new Response(text, { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="${name}"`, ...SAFE } });

/** What an endpoint works with. `later` is for work the customer should not wait for. */
export function context(env, ctx, request) {
  const c = { env, db: env.DB, now: env.CLOCK ? env.CLOCK() : Date.now(), request };
  c.sql = (text, ...args) => env.DB.prepare(text).bind(...args);
  c.later = work => { const p = work.catch(e => console.error('later:', e?.message)); if (ctx?.waitUntil) ctx.waitUntil(p); return p; };
  if (request) {
    c.url = new URL(request.url);
    c.cf = request.cf || {};
    c.tz = safeZone(c.cf.timezone || request.headers.get('x-tz') || 'UTC');
  }
  return c;
}

const MAX = 32 * 1024;
export async function bytes(request, max = MAX) {
  const big = () => refuse(413, 'big', 'That is more than we can take in one go.');
  if (+request.headers.get('content-length') > max) big();
  if (!request.body?.getReader) { // some browsers, in the preview
    const all = new Uint8Array(await request.arrayBuffer());
    return all.length > max ? big() : all;
  }
  const reader = request.body.getReader(), got = [];
  let n = 0;
  for (let r; !(r = await reader.read()).done;) {
    n += r.value.length;
    if (n > max) { reader.cancel().catch(() => {}); big(); }
    got.push(r.value);
  }
  const all = new Uint8Array(n);
  let at = 0;
  for (const g of got) { all.set(g, at); at += g.length; }
  return all;
}

/** The JSON object in a request. Insisting on the content type keeps plain cross-site forms out. */
export async function body(request) {
  if (!/^application\/json\b/i.test(request.headers.get('content-type') || '')) refuse(415, 'type', 'Please send JSON.');
  const raw = await bytes(request);
  let data;
  try { data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw)); } catch { /* refused below */ }
  if (!data || typeof data !== 'object' || Array.isArray(data)) refuse(400, 'json', 'We could not read that request.');
  return data;
}

const utf8 = new TextEncoder();
export const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
export async function hmac(secret, data) {
  const key = await crypto.subtle.importKey('raw', typeof secret === 'string' ? utf8.encode(secret) : secret, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, typeof data === 'string' ? utf8.encode(data) : data));
}
/** Compares in the same time wherever the first difference is. Length may leak, contents may not. */
export function same(a, b) {
  a = utf8.encode(String(a)); b = utf8.encode(String(b));
  let diff = a.length ^ b.length;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ (b[i % (b.length || 1)] ?? 0);
  return diff === 0;
}
export const token = (n = 32) => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(n)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');

/** A stand-in for the visitor's address. Keyed with the store's own secrets, which are not in the database. */
export async function who(c) {
  const ip = (c.request.headers.get('cf-connecting-ip') || 'local').trim().toLowerCase();
  return (await hmac(`address:${c.env.STRIPE_KEY || ''}:${c.env.DESK_PASSWORD || ''}`, network(ip))).slice(0, 32);
}
/** One home line gets up to a whole IPv6 /56, so that is what counts as one address. */
export function network(ip) {
  if (!ip.includes(':') || /^::ffff:\d+\./.test(ip)) return ip.replace('::ffff:', '');
  const [head, tail] = ip.split('::');
  const a = head ? head.split(':') : [], b = tail ? tail.split(':') : [];
  const full = tail === undefined ? a : [...a, ...Array(Math.max(0, 8 - a.length - b.length)).fill('0'), ...b];
  return full.slice(0, 4).map((g, i) => (parseInt(g, 16) & (i < 3 ? 0xffff : 0xff00)).toString(16)).join(':') + '::/56';
}

/** Counts one try and returns how many there were in this window. A single statement, so parallel tries all count. */
export const hit = async (c, name, what, minutes) => (await c.sql(
  `INSERT INTO hits (who, what, n, until) VALUES (?1, ?2, 1, ?4)
   ON CONFLICT (who, what) DO UPDATE SET n = CASE WHEN until <= ?3 THEN 1 ELSE n + 1 END, until = CASE WHEN until <= ?3 THEN ?4 ELSE until END
   RETURNING n`, name, what, c.now, c.now + minutes * 60000).first()).n;
export async function limit(c, name, what, max, minutes) {
  if (await hit(c, name, what, minutes) > max) refuse(429, 'slow', 'That was a lot of tries. Please wait a few minutes and try again.');
}

export const isEmail = s => typeof s === 'string' && s.length <= 254 && /^[^\s@<>"',;:()\\[\]]+@[^\s@<>"',;:()\\[\]]+\.[^\s@.<>"',;:()\\[\]]{2,}$/.test(s);
/** Text from outside: trimmed, control characters out, never longer than `max`. */
export const clean = (s, max, lines) => typeof s !== 'string' ? '' : s.replace(lines ? /[\u0000-\u0009\u000b-\u001f\u007f]/g : /[\u0000-\u001f\u007f]+/g, lines ? '' : ' ').trim().slice(0, max);

export const note = (c, ref, what, detail = '') =>
  c.sql('INSERT INTO log (at, ref, what, detail) VALUES (?, ?, ?, ?)', c.now, ref, what, typeof detail === 'string' ? detail : JSON.stringify(detail));
