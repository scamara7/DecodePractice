# Meridian store

The brand's own online store: shop, bag, checkout, orders and a back office ("the desk"). Every page is written for Meridian. There is no store builder and no theme underneath.

It runs as one small program on Cloudflare (a Worker with a D1 database). Customers pay on Stripe's payment page, so card numbers never touch this code. How the parts fit together is in [SPEC.md](SPEC.md).

## Try it on a computer

You need Node 22.13 or newer.

```
npm install
cp .dev.vars.example .dev.vars      # fill in a Stripe test key and a desk password
npm run dev                         # http://localhost:8787, the desk is at /desk
npm test
```

A new store starts closed ("coming soon") with every size at zero. Count the stock and open the shop in the desk.

## Pictures

The photos, the 3D garments and the cloth for them are about 150 MB, so they are not in this repository. Put them in `pictures/` (folders `i k m s t z g b o`). They are made from the artwork in `../designs`:

| Step | What it makes |
| --- | --- |
| `tools/pictures.py` | product photos, card sheets, cloth |
| `tools/bake3d.py`, then `tools/pack3d.py` | the garments you can turn |
| `tools/extras.py` | thumbnails, front page pictures, close-ups, link cards, marks |

`npm run deploy` stops if one is missing.

## Put it online

1. `npx wrangler login`, then `npx wrangler d1 create meridian-store`. Copy the id it prints into `wrangler.jsonc`.
2. `npm run seed -- --remote` makes the tables and adds every piece and size. Run it again after adding pieces. It leaves prices and stock alone.
3. Set the secrets one by one with `npx wrangler secret put NAME`: `STRIPE_KEY`, `STRIPE_HOOK`, `DESK_PASSWORD`, and for customer emails `RESEND_KEY` and `MAIL_FROM`. `.dev.vars.example` says where each one comes from.
4. `node tools/build.mjs --strict --url https://your-address`, then `npx wrangler deploy`. With the address, links people send each other show a picture.
5. In Stripe, add a webhook to `https://your-address/api/stripe` with the events listed in `.dev.vars.example`.
6. Open `/desk`: company name, address and email under More, then stock, then the drop date.

Place one order with a Stripe test key before switching to the live key.

## Change things

- Prices, stock, drop date, shipping, which countries you ship to: the desk. No new deploy needed.
- Words on the pages: `web/words.js`. Names and stories of the pieces: the artwork's own files, then `tools/catalog.py`.
- Colors, type and layout: `web/shop.css`.

## The private preview

`node tools/preview.mjs <pictures> <sql.js dist folder> <out>` builds the whole store, server included, into plain files that run in one browser tab with sample orders. It takes no money and sends no mail.
