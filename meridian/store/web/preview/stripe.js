// A stand-in for Stripe, for the tests and the preview. It answers the four calls the store makes, in Stripe's
// shapes, and is strict where Stripe is strict: an unknown or misspelled parameter is refused.
//
//   const pay = fakeStripe({ hook: 'whsec_…', clock: () => Date.now(), onEvent: (body, signature, event) => … })
//   env.STRIPE_FETCH = pay.fetch
//   await pay.pay(sessionId, { email, name, phone, address: {line1, city, state, postal_code, country}, shippingIndex })
//
// Also: options `discount` (cents) and `later: true` (a slow bank) for pay(); clear(id, ok) ends the wait;
// refund(intent, cents) is a refund made in Stripe's own dashboard. onEvent may be async; pay() waits for it.

const VERSION = '2026-12-16.endive';
const utf8 = new TextEncoder();

// ---- What may be sent. A function checks a value and returns a complaint or nothing.

const str = max => v => typeof v !== 'string' ? 'must be a string' : v.length > max ? `must be at most ${max} characters` : '';
const int = (min, max) => v => !/^-?\d+$/.test(v) ? `Invalid integer: ${v}` : +v < min ? `must be greater than or equal to ${min}` : +v > max ? `must be less than or equal to ${max}` : '';
const one = (...all) => v => all.includes(v) ? '' : `Invalid value: must be one of ${all.join(', ')}`;
const bool = v => v === 'true' || v === 'false' ? '' : `Invalid boolean: ${v}`;
const url = v => { try { return /^https?:$/.test(new URL(v).protocol) && v.length <= 5000 ? '' : 'Not a valid URL'; } catch { return 'Not a valid URL'; } };
const color = v => /^#[0-9a-f]{6}$/i.test(v) ? '' : 'must be a hex color';
const currency = v => /^[a-z]{3}$/.test(v) ? '' : `Invalid currency: ${v}`;
const country = v => /^[A-Z]{2}$/.test(v) && !['CU', 'IR', 'KP', 'SY', 'AS', 'CX', 'CC', 'HM', 'MH', 'FM', 'NF', 'MP', 'PW', 'UM', 'VI'].includes(v) ? '' : `Invalid country: ${v}`;
const list = (of, max) => ({ list: of, max });
const META = { meta: true };
const need = (shape, ...names) => ({ shape, need: names });

const amount = need({ amount: int(0, 99999999), currency }, 'amount', 'currency');
const days = need({ unit: one('business_day', 'day', 'hour', 'month', 'week'), value: int(1, 1000) }, 'unit', 'value');
const taxing = one('exclusive', 'inclusive', 'unspecified');
const SESSION = need({
  mode: one('payment', 'setup', 'subscription'), client_reference_id: str(200), metadata: META, customer_email: str(800), expand: list(str(100), 4),
  currency, locale: str(10), submit_type: one('auto', 'book', 'donate', 'pay', 'subscribe'), ui_mode: one('hosted_page', 'embedded_page', 'elements', 'form'),
  billing_address_collection: one('auto', 'required'), customer_creation: one('always', 'if_required'),
  payment_intent_data: need({ metadata: META, description: str(1000), receipt_email: str(800), statement_descriptor: str(22), statement_descriptor_suffix: str(22) }),
  line_items: list(need({
    quantity: int(1, 999999), metadata: META, price: str(200),
    price_data: need({
      currency, unit_amount: int(0, 99999999), tax_behavior: taxing, product: str(200),
      product_data: need({ name: str(1500), description: str(40000), images: list(url, 8), metadata: META, tax_code: str(50) }, 'name'),
    }, 'currency'),
  }), 100),
  shipping_address_collection: need({ allowed_countries: list(country, 300) }, 'allowed_countries'),
  shipping_options: list(need({
    shipping_rate: str(200),
    shipping_rate_data: need({ type: one('fixed_amount'), display_name: str(100), fixed_amount: amount, metadata: META, tax_behavior: taxing, tax_code: str(50), delivery_estimate: need({ minimum: days, maximum: days }) }, 'display_name'),
  }), 5),
  phone_number_collection: need({ enabled: bool }, 'enabled'), allow_promotion_codes: bool, automatic_tax: need({ enabled: bool }, 'enabled'),
  adaptive_pricing: need({ enabled: bool }), expires_at: int(0, 1e11), success_url: url, cancel_url: url,
  branding_settings: need({ background_color: color, button_color: color, border_style: one('pill', 'rectangular', 'rounded'), display_name: str(250), font_family: str(50) }),
});
const REFUND = need({ payment_intent: str(200), charge: str(200), amount: int(1, 99999999), metadata: META, expand: list(str(100), 4), reason: one('duplicate', 'fraudulent', 'requested_by_customer') });

class Refused extends Error {
  constructor(status, message, more) { super(message); this.status = status; this.body = { error: { message, type: 'invalid_request_error', ...more } }; }
}
const no = (message, param, code, status = 400) => { throw new Refused(status, message, { ...(param ? { param } : {}), ...(code ? { code } : {}) }); };

/** a[b][0]=1 → {a:{b:{0:'1'}}} */
function unform(text) {
  const out = Object.create(null);
  for (const [name, value] of new URLSearchParams(text)) {
    const path = name.split(/\[|\]\[|\]/).filter((x, i, all) => x !== '' || (i > 0 && i < all.length - 1));
    let at = out;
    path.forEach((k, i) => {
      if (i === path.length - 1) { if (k in at) no(`Repeated parameter: ${name}`, name); at[k] = value; } else at = at[k] ??= Object.create(null);
      if (typeof at !== 'object') no(`Invalid object: ${name}`, name);
    });
  }
  return out;
}

/** Checks a value against its rule and turns it into JSON the way Stripe would echo it. */
function check(rule, v, name) {
  if (typeof rule === 'function') {
    const bad = typeof v === 'object' ? 'Invalid string: {}' : rule(v);
    if (bad) no(`${bad} (${name})`, name, 'parameter_invalid');
    return rule === bool ? v === 'true' : v;
  }
  if (typeof v !== 'object') no(rule.list ? `Invalid array (${name})` : `Invalid object (${name})`, name);
  if (rule.meta) {
    if (Object.keys(v).length > 50) no('Metadata can have up to 50 keys.', name);
    for (const [k, x] of Object.entries(v)) if (typeof x !== 'string' || k.length > 40 || x.length > 500) no(`Metadata values can have up to 500 characters (${name}[${k}])`, `${name}[${k}]`);
    return { ...v };
  }
  if (rule.list) {
    const keys = Object.keys(v);
    if (keys.some((k, i) => k !== String(i))) no(`Invalid array (${name})`, name);
    if (keys.length > rule.max) no(`Array ${name} exceeded maximum ${rule.max} allowed elements.`, name);
    return keys.map(k => check(rule.list, v[k], `${name}[${k}]`));
  }
  for (const k of rule.need) if (!(k in v)) no(`Missing required param: ${name ? `${name}[${k}]` : k}.`, name ? `${name}[${k}]` : k, 'parameter_missing');
  return Object.fromEntries(Object.entries(v).map(([k, x]) => {
    const full = name ? `${name}[${k}]` : k;
    if (!Object.hasOwn(rule.shape, k)) no(`Received unknown parameter: ${full}`, full, 'parameter_unknown');
    return [k, check(rule.shape[k], x, full)];
  }));
}

// ---- The service

export function fakeStripe({ hook = 'whsec_preview', clock = () => Date.now(), onEvent } = {}) {
  let state = { n: 0, sessions: {}, intents: {}, refunds: {}, keys: {} };
  const now = () => Math.floor(clock() / 1000);
  const id = prefix => `${prefix}${(++state.n).toString(36).padStart(4, '0')}${[...crypto.getRandomValues(new Uint8Array(12))].map(b => (b % 36).toString(36)).join('')}`;
  const view = x => JSON.parse(JSON.stringify(x));

  async function emit(type, object) {
    const event = { id: id('evt_'), object: 'event', api_version: VERSION, created: now(), data: { object: view(object) }, livemode: false, pending_webhooks: 1, request: { id: null, idempotency_key: null }, type };
    const body = JSON.stringify(event, null, 2);
    await onEvent?.(body, await sign(body), event);
    return event;
  }
  async function sign(body, t = now(), secret = hook) {
    const key = await crypto.subtle.importKey('raw', utf8.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const mac = await crypto.subtle.sign('HMAC', key, utf8.encode(`${t}.${body}`));
    return `t=${t},v1=${[...new Uint8Array(mac)].map(b => b.toString(16).padStart(2, '0')).join('')}`;
  }

  function create(p) {
    const t = now();
    if (!p.mode) no('Missing required param: mode.', 'mode', 'parameter_missing');
    if (!p.line_items?.length) no('`line_items` is required in payment mode.', 'line_items', 'parameter_missing');
    if (!p.success_url) no('Missing required param: success_url.', 'success_url', 'parameter_missing');
    const ends = p.expires_at === undefined ? t + 86400 : +p.expires_at;
    if (ends < t + 1800) no('The `expires_at` timestamp must be at least 30 minutes from Checkout Session creation.', 'expires_at');
    if (ends > t + 86400) no('The `expires_at` timestamp must be less than 24 hours from Checkout Session creation.', 'expires_at');
    let money, subtotal = 0;
    p.line_items.forEach((l, i) => {
      const d = l.price_data;
      if (!d) no(`line_items[${i}] needs price_data here.`, `line_items[${i}][price_data]`);
      if (d.unit_amount === undefined) no(`Missing required param: line_items[${i}][price_data][unit_amount].`, `line_items[${i}][price_data][unit_amount]`, 'parameter_missing');
      if (!d.product_data === !d.product) no(`You must specify one of product or product_data.`, `line_items[${i}][price_data]`);
      if (!l.quantity) no(`Missing required param: line_items[${i}][quantity].`, `line_items[${i}][quantity]`, 'parameter_missing');
      if (money && money !== d.currency) no('All prices must have the same currency.', `line_items[${i}]`);
      money = d.currency;
      if (p.automatic_tax?.enabled && !d.tax_behavior) no('`tax_behavior` is required with automatic tax.', `line_items[${i}][price_data][tax_behavior]`);
      subtotal += d.unit_amount * l.quantity;
    });
    const options = (p.shipping_options || []).map((o, i) => {
      const r = o.shipping_rate_data;
      if (!r?.fixed_amount) no(`shipping_options[${i}] needs shipping_rate_data here.`, `shipping_options[${i}]`);
      if (r.fixed_amount.currency !== money) no('Shipping must use the same currency.', `shipping_options[${i}]`);
      return { shipping_amount: +r.fixed_amount.amount, shipping_rate: id('shr_') };
    });
    if (options.length && !p.shipping_address_collection) no('`shipping_options` needs `shipping_address_collection`.', 'shipping_options');
    const shipping = options[0]?.shipping_amount || 0;
    if (subtotal + shipping > 0 && subtotal + shipping < 50) no('The Checkout Session\'s total amount must be at least 50 cents.', undefined, 'amount_too_small');
    const sid = id('cs_test_');
    const s = {
      id: sid, object: 'checkout.session', adaptive_pricing: { enabled: true }, after_expiration: null, allow_promotion_codes: p.allow_promotion_codes ?? null,
      amount_subtotal: subtotal, amount_total: subtotal + shipping,
      automatic_tax: { enabled: !!p.automatic_tax?.enabled, liability: null, provider: null, status: p.automatic_tax?.enabled ? 'requires_location_inputs' : null },
      billing_address_collection: p.billing_address_collection ?? null, branding_settings: p.branding_settings ?? null, cancel_url: p.cancel_url ?? null,
      client_reference_id: p.client_reference_id ?? null, client_secret: null, collected_information: null, consent: null, consent_collection: null, created: t, currency: money,
      currency_conversion: null, custom_fields: [], custom_text: { after_submit: null, shipping_address: null, submit: null, terms_of_service_acceptance: null },
      customer: null, customer_account: null, customer_creation: 'if_required', customer_details: null, customer_email: p.customer_email ?? null, discounts: [], expires_at: ends,
      invoice: null, invoice_creation: null, livemode: false, locale: p.locale ?? null, metadata: p.metadata || {}, mode: p.mode, payment_intent: null, payment_link: null,
      payment_method_collection: 'if_required', payment_method_types: ['card'], payment_status: 'unpaid', phone_number_collection: { enabled: !!p.phone_number_collection?.enabled },
      recovered_from: null, setup_intent: null, shipping_address_collection: p.shipping_address_collection ?? null,
      shipping_cost: options.length ? { amount_subtotal: shipping, amount_tax: 0, amount_total: shipping, shipping_rate: options[0].shipping_rate } : null,
      shipping_options: options, status: 'open', submit_type: p.submit_type ?? null, subscription: null, success_url: p.success_url,
      total_details: { amount_discount: 0, amount_shipping: shipping, amount_tax: 0 }, ui_mode: 'hosted_page', url: `https://checkout.stripe.com/c/pay/${sid}`, wallet_options: null,
    };
    state.sessions[sid] = { s, sent: p };
    return s;
  }

  const get = sid => state.sessions[sid]?.s || no(`No such checkout.session: '${sid}'`, 'session', 'resource_missing', 404);
  const close = s => { s.status = 'expired'; s.url = null; return emit('checkout.session.expired', s); };
  /** Sessions run out by the clock, noticed whenever somebody looks. */
  const age = async s => { if (s.status === 'open' && now() >= s.expires_at) await close(s); return s; };
  const withIntent = (s, p) => p.expand?.includes('payment_intent') && s.payment_intent ? { ...s, payment_intent: view(state.intents[s.payment_intent].intent) } : s;

  async function expire(sid) {
    const s = await age(get(sid));
    if (s.status !== 'open') no(`Only Checkout Sessions with a status in ["open"] can be expired. This Checkout Session has a status of \`${s.status}\`.`);
    await close(s);
    return s;
  }

  function giveBack(p) {
    const found = Object.values(state.intents).find(x => x.intent.id === p.payment_intent || (p.charge && x.charge?.id === p.charge));
    if (!found) no(`No such payment_intent: '${p.payment_intent}'`, 'payment_intent', 'resource_missing', 404);
    const { charge, intent } = found;
    if (!charge) no(`This PaymentIntent (${intent.id}) does not have a successful charge to refund.`, 'payment_intent');
    const rest = charge.amount - charge.amount_refunded, cents = p.amount === undefined ? rest : +p.amount;
    if (!rest) no(`Charge ${charge.id} has already been refunded.`, undefined, 'charge_already_refunded');
    if (cents > rest) no(`Refund amount ($${(cents / 100).toFixed(2)}) is greater than unrefunded amount on charge ($${(rest / 100).toFixed(2)})`, 'amount');
    charge.amount_refunded += cents;
    charge.refunded = charge.amount_refunded === charge.amount;
    const r = { id: id('re_'), object: 'refund', amount: cents, balance_transaction: id('txn_'), charge: charge.id, created: now(), currency: charge.currency, metadata: p.metadata || {}, payment_intent: intent.id, reason: p.reason ?? null, receipt_number: null, source_transfer_reversal: null, status: 'succeeded', transfer_reversal: null };
    state.refunds[r.id] = r;
    return { r: p.expand?.includes('charge') ? { ...r, charge: view(charge) } : r, charge };
  }

  async function answer(method, path, text) {
    const part = path.split('/').slice(2); // '', 'v1', …
    const raw = unform(text);
    if (part[0] === 'checkout' && part[1] === 'sessions') {
      if (method === 'POST' && part.length === 2) return create(check(SESSION, raw, ''));
      if (method === 'GET' && part.length === 3) return withIntent(await age(get(part[2])), check(need({ expand: list(str(100), 4) }), raw, ''));
      if (method === 'POST' && part.length === 4 && part[3] === 'expire') { check(need({ expand: list(str(100), 4) }), raw, ''); return expire(part[2]); }
    }
    if (method === 'POST' && path === '/v1/refunds') {
      const { r, charge } = giveBack(check(REFUND, raw, ''));
      await emit('charge.refunded', charge);
      return r;
    }
    throw new Refused(404, `Unrecognized request URL (${method}: ${path}).`);
  }

  async function reply(input, init = {}) {
    const at = new URL(input), method = (init.method || 'GET').toUpperCase(), head = new Headers(init.headers), text = method === 'GET' ? at.search.slice(1) : String(init.body ?? '');
    const send = (status, body, more) => new Response(typeof body === 'string' ? body : JSON.stringify(body, null, 2), { status, headers: { 'content-type': 'application/json', 'request-id': id('req_'), 'stripe-version': VERSION, ...more } });
    if (!/^Bearer (sk|rk)_/.test(head.get('authorization') || '')) return send(401, { error: { message: 'Invalid API Key provided.', type: 'invalid_request_error' } });
    if (head.get('stripe-version') !== VERSION) return send(400, { error: { message: `Invalid Stripe API version: ${head.get('stripe-version')}`, type: 'invalid_request_error' } });
    if (method === 'POST' && !/^application\/x-www-form-urlencoded/.test(head.get('content-type') || '')) return send(400, { error: { message: 'Invalid request (check that your POST content type is application/x-www-form-urlencoded).', type: 'invalid_request_error' } });
    const key = method === 'POST' && head.get('idempotency-key'), old = key && state.keys[key];
    if (old && old.what !== at.pathname + '?' + text) return send(400, { error: { type: 'idempotency_error', message: `Keys for idempotent requests can only be used with the same parameters they were first used with. Try using a key other than '${key}' if you meant to execute a different request.` } });
    if (old?.busy) return send(409, { error: { type: 'idempotency_error', code: 'idempotency_key_in_use', message: 'There is currently another in-progress request using this Idempotent Key.' } });
    if (old) return send(old.status, old.body, { 'idempotent-replayed': 'true', 'idempotency-key': key });
    if (key) state.keys[key] = { what: at.pathname + '?' + text, busy: true };
    let status = 200, body, checked = true;
    try { body = await answer(method, at.pathname, text); } catch (e) {
      if (!(e instanceof Refused)) throw e;
      ({ status, body } = e);
      checked = !/^parameter_/.test(body.error.code || '');
    }
    body = JSON.stringify(body, null, 2);
    // Like Stripe: a request that failed validation is not remembered, any other answer is.
    if (key) if (checked) state.keys[key] = { what: at.pathname + '?' + text, status, body }; else delete state.keys[key];
    return send(status, body, key ? { 'idempotency-key': key } : {});
  }

  function charge(intent, who) {
    return { id: id('ch_'), object: 'charge', amount: intent.amount, amount_captured: intent.amount, amount_refunded: 0, billing_details: { address: who.address, email: who.email, name: who.name, phone: who.phone }, captured: true, created: now(), currency: intent.currency, livemode: false, metadata: { ...intent.metadata }, paid: true, payment_intent: intent.id, refunded: false, status: 'succeeded' };
  }

  /** The customer fills in the payment page and pays. */
  async function pay(sid, { email = 'ada@example.com', name = 'Ada Sample', phone = '+15555550100', address, shippingIndex = 0, discount = 0, later = false } = {}) {
    const { s, sent } = state.sessions[sid] || {};
    if (!s) throw new Error(`No such session: ${sid}`);
    if ((await age(s)).status !== 'open') throw new Error(`This session is ${s.status}.`);
    const place = { line1: '1 Sample Street', line2: null, city: 'Sampleton', state: 'NY', postal_code: '10001', country: 'US', ...address };
    const allowed = s.shipping_address_collection?.allowed_countries;
    if (allowed && !allowed.includes(place.country)) throw new Error(`This store does not ship to ${place.country}.`);
    const ship = s.shipping_options[shippingIndex];
    if (s.shipping_options.length && !ship) throw new Error('No such shipping option.');
    if (discount && !s.allow_promotion_codes) throw new Error('This session takes no promotion codes.');
    const shipping = ship?.shipping_amount || 0, off = Math.min(discount, s.amount_subtotal);
    const tax = s.automatic_tax.enabled ? Math.round((s.amount_subtotal - off + shipping) * 0.08) : 0; // a round number, not a real rate
    s.amount_total = s.amount_subtotal - off + shipping + tax;
    s.total_details = { amount_discount: off, amount_shipping: shipping, amount_tax: tax };
    if (ship) s.shipping_cost = { amount_subtotal: shipping, amount_tax: 0, amount_total: shipping, shipping_rate: ship.shipping_rate };
    if (s.automatic_tax.enabled) s.automatic_tax.status = 'complete';
    s.customer_details = { address: place, business_name: null, email, individual_name: null, name, phone: s.phone_number_collection.enabled ? phone : null, tax_exempt: 'none', tax_ids: [] };
    s.collected_information = { business_name: null, individual_name: null, shipping_details: s.shipping_address_collection ? { address: place, name } : null };
    Object.assign(s, { status: 'complete', url: null });
    if (!s.amount_total) s.payment_status = 'no_payment_required';
    else {
      const intent = { id: id('pi_'), object: 'payment_intent', amount: s.amount_total, currency: s.currency, created: now(), livemode: false, metadata: { ...sent.payment_intent_data?.metadata }, status: later ? 'processing' : 'succeeded', latest_charge: null };
      const c = later ? null : charge(intent, s.customer_details);
      if (c) intent.latest_charge = c.id;
      state.intents[intent.id] = { intent, charge: c };
      s.payment_intent = intent.id;
      if (!later) s.payment_status = 'paid';
    }
    const event = await emit('checkout.session.completed', s);
    return { session: view(s), event };
  }

  /** The slow bank answers. */
  async function clear(sid, ok = true) {
    const { s } = state.sessions[sid], own = state.intents[s.payment_intent];
    if (own?.intent.status !== 'processing') throw new Error('Nothing is waiting.');
    own.intent.status = ok ? 'succeeded' : 'requires_payment_method';
    if (ok) { own.charge = charge(own.intent, s.customer_details); own.intent.latest_charge = own.charge.id; s.payment_status = 'paid'; }
    return { session: view(s), event: await emit(ok ? 'checkout.session.async_payment_succeeded' : 'checkout.session.async_payment_failed', s) };
  }

  return {
    fetch: reply, pay, clear, expire, sign,
    refund: async (intent, cents) => { const { r, charge } = giveBack({ payment_intent: intent, ...(cents === undefined ? {} : { amount: cents }) }); await emit('charge.refunded', charge); return r; },
    get sessions() { return Object.values(state.sessions).map(x => ({ ...view(x.s), sent: view(x.sent) })); },
    save: () => view(state),
    load: saved => { if (saved?.sessions) state = view(saved); },
  };
}
