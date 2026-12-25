# Meridian store: how it fits together

One small program (a Cloudflare Worker, plain JavaScript modules, **no runtime dependencies**) serves static pages, a JSON API and the desk (back office). Data lives in D1 (SQLite). Cards are only ever typed on Stripe's own payment page.

```
data/catalog.json   the pieces: names, colors, sizes, copy, default prices (made by ../line/line.py, never edited by hand)
server/             index.js (fetch + scheduled), schema.js, small modules
desk/               back office page: index.html, desk.js, desk.css
web/                storefront: templates that run both in Node (build) and in the browser
tools/              build.mjs → dist/, preview.mjs → the private preview, unpack.mjs, seed.mjs
test/               node --test files, fake Stripe
```

## Catalog
```
{ hours:[{id:'06',name:'First Light',time:'6 AM'},{id:'12',name:'High Noon',time:'12 PM'},{id:'18',name:'Golden Hour',time:'6 PM'},{id:'00',name:'Dead of Night',time:'12 AM'}],
  lats:['66N','23N','0','23S','66S'],
  garments:[{code:'kn',id:'sweater',name,fabric /*true for all four*/,fit,care,sizes:['XS',…],price /*cents: the lowest of its four*/, chart:{cols:[…],rows:{XS:[chest,length,shoulder,sleeve],…} /*cm*/}}],   // 5
  pieces:[{code:'kn12',garment:'kn',hour:'12',slug:'vault',name,price /*cents, default*/,line,story,cloth,technique,print,lead /*0-4*/,side:'f'|'b' /*the better side*/,shots:'fbz' /*photos there are; w: on a man*/,plan:[…] /*measuring lines, see line.py*/,colors:[{name,hex,swatch:[…]}] /*5, in lats order*/}],   // 20
  dial:[{code,color,side}],                      // the 12 on the front page
  four:[{code,color,side}] }                     // the four doors, one per hour; side 'w' is the photo on a man
```
**SKU** = `<CODE>-<LAT>-<SIZE>` in capitals: `KN12-23N-M`. 20 pieces x 5 colors x 6 sizes. The number printed on the tag is `MRD-KN-1200-23N`.

## Settings (table `settings`, JSON values; defaults in code)
`mode`: `soon` (nothing for sale, people can join the list) | `drop` (opens at 12:00 noon **in each visitor's own time zone** on `drop_date`, e.g. `2027-03-20`) | `open`. Default `soon`.
`currency` `usd`, `countries` (ISO list Stripe may ship to), `ship` `{flat:900, free_over:20000, min_days:3, max_days:7}` (cents), `made_days` 15 (working days until a made-to-order piece leaves), `made_of` `{}` (garment code → fiber and country, up to 200 characters), `per_sku` 3, `per_order` 12, `tax` false (Stripe Tax on or off), `company`, `address`, `email`, `order_note`.
`drop` and `open` are refused while `company`, `address` or `email` is empty. A visitor from a country that is not in `countries` waits for their own noon or for the first noon in `countries[0]`, whichever is later: otherwise robots in Auckland would empty the shelf before anyone at home may buy.

## Public API (JSON in, JSON out; errors are `{error:'code', message:'plain sentence a customer can read', …}`)
- `GET /api/store` → `{now, mode, open, opens_at /*ms or null, for this visitor*/, tz, city, country, away /*we do not ship to this visitor's country*/, europe /*we ship to the EU or the UK*/, currency, countries, ship, made_days, made_of, per_sku, per_order, company, address, email, pieces:{kn12:{price, state:'on'|'soon'|'off', stock:['222210', …5 strings]}}}`. One character per size, in the garment's size order: `0` sold out, `1` three or fewer left, `2` in stock, `m` made to order. `off` pieces are left out. `pieces` comes from the one-row table `shelf`, so a visit reads about 20 rows instead of 600. Triggers in `schema.js` raise `shelf.version` when a price, a state or a visible stock level changes, and the next visit counts again.
- `POST /api/checkout` `{lines:[{sku,qty}]}` → `{url, id, key}`. Prices come from the database, never from the browser. Reserves stock and writes the order (state `hold`) in **one atomic batch**, then creates a Stripe Checkout Session that expires in 31 minutes. If Stripe fails, the stock goes back. Errors: `409 stock` with `lines:[{sku,left}]`, `409 closed` with `opens_at`, `400 bag`, `503 pay` when no Stripe key is set, `429 slow`. One address (IPv6: a /56) holds at most 40 unpaid orders and 40 pieces, and never more than half of what there is of a size; the first order always fits. The limits are part of the insert, so requests in the same instant cannot slip past them. When it is full, its oldest hold is let go, but only after ten minutes.
- `POST /api/checkout/cancel` `{id,key}`: the customer came back from the payment page. Expires the Stripe session, returns the stock. Must never undo an order that was paid in the meantime. → `{ok, state, pending}`; `pending`: the bank is still working on it.
- `POST /api/stripe`: Stripe's webhook. Verifies the signature over the raw body, handles each event once, tolerates any order of delivery. An order is found by `metadata.order` alone: `client_reference_id` can be written by anyone who opens a Payment Link.
- `GET /api/order?id=&key=` → what the customer may see: state, items, totals, city and country, first letter of the email, tracking. If the order is still `hold`, asks Stripe directly and settles it, so the page is right even when the webhook is late. `can_withdraw` for paid orders from the EU, the EEA and the UK, `withdrawn` (ms) once they did.
- `POST /api/order/withdraw` `{id,key}` → `{ok, withdrawn}`: notes it, flags the order for the desk and sends the confirmation. The refund stays a decision of the desk.
- `POST /api/list` `{email, code?}` → `{ok:true}` whether or not the address was already there. `POST /api/message` `{email, order?, text}` → `{ok:true}`.

## Order states
`hold` → `paid` → `shipped` → `delivered`; `hold` → `lapsed` (not paid, stock returned); `paid`/`shipped`/`delivered` → `refunded` (partial refunds keep the state and add up in `refunded` cents). Order id: `M` + 7 characters from `23456789ABCDEFGHJKMNPQRSTVWXYZ`. `key`: 32 random bytes, base64url.
Every 5 minutes a cron sweep looks at holds past their time, asks Stripe, then settles or lapses them.

## Desk API (`/api/desk/*`, cookie session, JSON only, same-origin only)
- `POST in {password}` / `POST out`. Password is the secret `DESK_PASSWORD`. Session: random token, only its hash stored, `HttpOnly; Secure; SameSite=Strict`, 14 days. Ten wrong tries in 15 minutes from one address locks that address out for 15 minutes.
- `GET home` → `{today:{orders,total}, week:{orders,total}, to_ship, holds, messages, list, low:[{sku,left}] /*max 12*/, counted /*false while every size is still at zero*/, mode, drop_date, pay:'live'|'test'|'off', hook, mail, deaf /*somebody paid and Stripe's message about it never came*/, made_of /*garments without fiber and country*/, who /*company, address and email are there*/}`
- `GET orders?state=&q=&before=` → `{orders:[{id,created,state,name,total,refunded,count,city,country}], next}` (50 a page, newest first; `lapsed` and `hold` only when asked for). `GET order?id=` → everything, with lines and address.
- `POST order {id, do:'ship', carrier, tracking}` | `{do:'deliver'}` | `{do:'unship'}` | `{do:'note', note}` | `{do:'refund', amount /*cents*/, restock:bool}` (refund goes through Stripe with an idempotency key; `restock` puts every piece of the order back) | `{do:'check'}` | `{do:'unflag'}`.
- `GET stock` → `{pieces:[{code,price,state,left:{SKU:number|null}}]}`; `POST stock {set:[{sku,left}]}` (`null` = made to order); `POST piece {code, price?, state?}`
- `GET settings`, `POST settings {name:value,…}` (validated one by one)
- `GET list`, `POST list {email}` (takes that person off), `GET messages?from=` → `{messages, next}` (100 a page, those to answer first), `POST message {id, done}`, `GET orders.csv`, `GET list.csv` (safe against spreadsheet formulas)
Every change is written to `log`.

## Runs in three places, same code
`server/index.js` exports `default {fetch, scheduled}` and `handle(request, env, ctx)`. It may use only web-standard APIs (fetch, crypto.subtle, URL, Intl) plus `env`:
`env.DB` (D1: `prepare().bind().all()/first()/run()`, `batch()`), `env.ASSETS`, `env.STRIPE_KEY`, `env.STRIPE_HOOK`, `env.DESK_PASSWORD`, `env.RESEND_KEY` + `env.MAIL_FROM` (optional), and for tests and the preview `env.STRIPE_FETCH` (a function used instead of `fetch` for Stripe) and `env.CLOCK` (a function returning ms). The preview runs this very server inside the browser on SQLite compiled to JavaScript, so nothing may assume Node or Cloudflare globals. The visitor's zone is `request.cf?.timezone`, else header `x-tz`, else `UTC`.
