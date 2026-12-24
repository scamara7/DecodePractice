// Stripe over plain REST. Nothing here touches the database.
import { hmac, same } from './web.js';

export const VERSION = '2026-12-16.endive';
export const HOLD_MINUTES = 31; // Stripe's shortest session is 30 minutes, counted from its own clock

/** `sure` is true when Stripe definitely refused; false when we cannot know whether it acted. */
export class StripeError extends Error {
  constructor(message, status, code, sure) { super(message); Object.assign(this, { status, code, sure }); }
}

/** {a:{b:[1]}} → a[b][0]=1, which is how Stripe reads nested values. */
export function form(params) {
  const out = new URLSearchParams();
  const add = (name, v) => {
    if (v === undefined || v === null) return;
    if (typeof v === 'object') for (const [k, x] of Object.entries(v)) add(name ? `${name}[${k}]` : k, x);
    else out.append(name, String(v));
  };
  add('', params);
  return out;
}

export async function stripe(c, method, path, params, idempotencyKey) {
  const go = c.env.STRIPE_FETCH || fetch;
  const text = form(params).toString(), get = method === 'GET';
  const url = `${c.env.STRIPE_API || 'https://api.stripe.com'}/v1/${path}${get && text ? '?' + text : ''}`;
  const headers = { authorization: `Bearer ${c.env.STRIPE_KEY}`, 'stripe-version': VERSION };
  if (!get) headers['content-type'] = 'application/x-www-form-urlencoded';
  if (idempotencyKey) headers['idempotency-key'] = idempotencyKey;
  // One more try when the answer got lost: reads, and writes that carry an idempotency key, are safe to repeat.
  for (let last = !get && !idempotencyKey; ; last = true) {
    let status = 0, data;
    try {
      const r = await go(url, { method, headers, body: get ? undefined : text, signal: AbortSignal.timeout(12000) });
      status = r.status;
      data = await r.json();
    } catch { /* no answer, or not a readable one */ }
    if (status >= 200 && status < 300 && data) return data;
    const lost = !status || status >= 500 || status === 409 || !data;
    if (lost && !last) continue;
    throw new StripeError(data?.error?.message || 'Stripe did not answer.', status, data?.error?.code || data?.error?.type || '', !lost && status !== 429);
  }
}

const PACK = 2; // working days until a piece from the shelf leaves; the shop says the same

/** Everything the payment page needs. `lines` are {sku, qty, price, name, garment, tag, image}. `made`: something in the order still has to be made. */
export function sessionParams({ id, key, site, now, lines, subtotal, made, settings: s }) {
  const { flat, free_over, min_days, max_days } = s.ship, leaves = made ? s.made_days : PACK;
  const free = free_over !== null && subtotal >= free_over;
  const tax = s.tax ? { tax_behavior: 'exclusive' } : {};
  return {
    mode: 'payment',
    client_reference_id: id,
    metadata: { order: id },
    payment_intent_data: { metadata: { order: id } },
    line_items: lines.map(l => ({
      quantity: l.qty,
      price_data: {
        currency: s.currency, unit_amount: l.price, ...tax,
        product_data: { name: l.name, description: `${l.garment}, ${l.tag}`, images: [site + l.image], metadata: { sku: l.sku } },
      },
    })),
    shipping_address_collection: { allowed_countries: s.countries },
    shipping_options: [{
      shipping_rate_data: {
        type: 'fixed_amount',
        display_name: free ? 'Free shipping' : 'Shipping',
        fixed_amount: { amount: free ? 0 : flat, currency: s.currency },
        delivery_estimate: { minimum: { unit: 'business_day', value: min_days }, maximum: { unit: 'business_day', value: leaves + max_days } },
        ...tax,
      },
    }],
    phone_number_collection: { enabled: true },
    allow_promotion_codes: true,
    ...(s.tax ? { automatic_tax: { enabled: true } } : {}),
    expires_at: Math.floor(now / 1000) + HOLD_MINUTES * 60,
    success_url: `${site}/order?id=${id}&key=${key}`,
    cancel_url: `${site}/bag?back=${id}&key=${key}`,
    branding_settings: { background_color: '#DADCD8', button_color: '#4A0714', border_style: 'rectangular', display_name: 'Meridian' },
  };
}

/** Checks a webhook's signature over the exact bytes received. */
export async function signed(header, raw, secret, now) {
  const t = [], v1 = [];
  for (const part of String(header || '').slice(0, 4000).split(',')) {
    const i = part.indexOf('='), k = part.slice(0, i).trim(), v = part.slice(i + 1).trim();
    if (k === 't') t.push(v); else if (k === 'v1') v1.push(v);
  }
  if (t.length !== 1 || !/^\d{1,12}$/.test(t[0]) || !v1.length || Math.abs(now / 1000 - t[0]) > 300) return false;
  const head = new TextEncoder().encode(t[0] + '.'), all = new Uint8Array(head.length + raw.length);
  all.set(head); all.set(raw, head.length);
  const want = await hmac(secret, all);
  return v1.map(v => same(want, v)).includes(true); // compares every one, no early way out
}
