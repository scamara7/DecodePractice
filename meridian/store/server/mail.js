// Four letters to customers, sent through Resend when it is set up. A letter that fails is noted, nothing more.
import { note } from './web.js';
import { settings } from './settings.js';

const TRACK = {
  usps: 'https://tools.usps.com/go/TrackConfirmAction?tLabels=',
  ups: 'https://www.ups.com/track?tracknum=',
  fedex: 'https://www.fedex.com/fedextrack/?trknbr=',
  dhl: 'https://www.dhl.com/global-en/home/tracking.html?tracking-id=',
};
export const trackLink = (carrier, tracking) => {
  const name = String(carrier || '').toLowerCase().replace(/[^a-z]/g, '');
  return tracking && Object.hasOwn(TRACK, name) ? TRACK[name] + encodeURIComponent(tracking) : '';
};
export const money = (cents, currency) => new Intl.NumberFormat('en-US', { style: 'currency', currency: (currency || 'usd').toUpperCase() }).format(cents / 100);
const esc = s => String(s ?? '').replace(/[&<>"']/g, x => `&#${x.charCodeAt(0)};`);
export const mailOn = env => !!(env.RESEND_KEY && env.MAIL_FROM);

/** A letter is a list of paragraphs, [label, value] rows and one link; both versions are made from the same list. */
function letter(s, subject, blocks) {
  const foot = [s.company, s.address, s.email].filter(Boolean);
  const text = blocks.map(b => typeof b === 'string' ? b : b.rows ? b.rows.map(([a, z]) => `${a}  ${z}`).join('\n') : `${b.label}: ${b.link}`);
  const html = blocks.map(b => typeof b === 'string' ? `<p>${esc(b).replace(/\n/g, '<br>')}</p>`
    : b.rows ? `<table width="100%" style="border-collapse:collapse;margin:16px 0">${b.rows.map(([a, z]) => `<tr><td style="padding:6px 12px 6px 0;border-top:1px solid #c4c6c0">${esc(a)}</td><td align="right" style="padding:6px 0;border-top:1px solid #c4c6c0;white-space:nowrap">${esc(z)}</td></tr>`).join('')}</table>`
      : `<p><a href="${esc(b.link)}" style="color:#4A0714">${esc(b.label)}</a></p>`);
  return {
    subject,
    text: [...text, foot.join('\n')].join('\n\n') + '\n',
    html: `<!doctype html><html lang="en"><body style="margin:0;background:#DADCD8;color:#16150f;font:16px/1.5 Georgia,serif"><div style="max-width:560px;margin:0 auto;padding:32px 20px">${html.join('')}<p style="font-size:13px;margin-top:32px">${foot.map(esc).join('<br>').replace(/\n/g, '<br>')}</p></div></body></html>`,
  };
}

const page = o => ({ label: 'See your order', link: `${o.site}/order?id=${o.id}&key=${o.key}` });
function parcel(o) {
  const a = JSON.parse(o.address || '{}');
  return [a.name, a.line1, a.line2, [a.city, a.state, a.postal_code].filter(Boolean).join(' '), a.country].filter(Boolean).join('\n');
}

export const LETTERS = {
  paid(o, lines, s) {
    const $ = n => money(n, o.currency);
    return letter(s, `Order ${o.id} is confirmed`, [
      `Thank you. Your order ${o.id} is paid and we are getting it ready.`,
      { rows: [
        ...lines.map(l => [`${l.qty} × ${l.name}`, $(l.qty * l.price)]),
        ['Shipping', o.shipping ? $(o.shipping) : 'Free'],
        ...(o.discount ? [['Discount', '-' + $(o.discount)]] : []), ...(o.tax ? [['Tax', $(o.tax)]] : []), ['Total', $(o.total)],
      ] },
      `Going to:\n${parcel(o)}`, ...(s.order_note ? [s.order_note] : []), page(o),
    ]);
  },
  shipped(o, lines, s) {
    const link = trackLink(o.carrier, o.tracking);
    return letter(s, `Order ${o.id} is on its way`, [
      `Your order ${o.id} has left us.`,
      { rows: lines.map(l => [l.name, `× ${l.qty}`]) },
      ...(o.tracking ? [`${o.carrier ? o.carrier + ' tracking' : 'Tracking'} number: ${o.tracking}`] : []),
      ...(link ? [{ label: 'Follow the parcel', link }] : []), page(o),
    ]);
  },
  withdrawn(o, lines, s) {
    return letter(s, `You withdrew from order ${o.id}`, [
      `We received your withdrawal from order ${o.id} on ${new Date(o.asked).toUTCString()}.`,
      'Please send the pieces back within 14 days. We refund the price and the standard shipping you paid as soon as they are back with us.',
      { rows: lines.map(l => [l.name, `× ${l.qty}`]) }, page(o),
    ]);
  },
  refunded(o, lines, s, amount) {
    return letter(s, `Refund for order ${o.id}`, [
      `We have refunded ${money(amount, o.currency)} for your order ${o.id}. It goes back to the way you paid, usually within 5 to 10 days.`, page(o),
    ]);
  },
};

/** Sends one letter about an order. Never throws. */
export async function mail(c, kind, id, amount = 0) {
  if (!mailOn(c.env)) return;
  try {
    const o = await c.sql('SELECT * FROM orders WHERE id = ?', id).first();
    if (!o?.email) return;
    const lines = (await c.sql('SELECT * FROM lines WHERE order_id = ? ORDER BY rowid', id).all()).results, s = await settings(c);
    o.asked = c.now;
    const { subject, text, html } = LETTERS[kind](o, lines, s, amount);
    const go = c.env.MAIL_FETCH || fetch; // MAIL_FETCH: tests only
    const r = await go('https://api.resend.com/emails', {
      method: 'POST', signal: AbortSignal.timeout(12000),
      headers: { authorization: `Bearer ${c.env.RESEND_KEY}`, 'content-type': 'application/json', 'idempotency-key': `${id}-${kind}-${kind === 'refunded' ? o.refunded : o.tracking || ''}`.slice(0, 256) },
      body: JSON.stringify({ from: c.env.MAIL_FROM, to: [o.email], subject, text, html, ...(s.email ? { reply_to: s.email } : {}) }),
    });
    if (!r.ok) throw new Error(`Resend answered ${r.status}`);
  } catch (e) {
    console.error('mail:', id, kind, e?.message);
    await note(c, id, 'mail failed', `${kind}: ${e?.message}`).run().catch(() => {});
  }
}
