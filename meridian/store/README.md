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

You do not have to make them again. The private preview page holds a copy of every one. Save its files into a folder and run `node tools/unpack.mjs that-folder`.

## Put it online

1. Make a free account at Cloudflare. Then `npx wrangler login` (or `npx wrangler login --device`, which gives you a code to approve on your phone) and `npx wrangler d1 create meridian-store`. Copy the id it prints into `wrangler.jsonc`.
2. Write the shop's address into `wrangler.jsonc` too, as `SITE`: your own domain, or `https://meridian-store.your-name.workers.dev`. Links people send each other need it to show a picture.
3. `npm run seed -- --remote` makes the tables and adds every piece and size. Run it again after adding pieces. It leaves prices and stock alone.
4. `npm run deploy`.
5. Set the secrets one by one with `npx wrangler secret put NAME`: `STRIPE_KEY` (the test key), `STRIPE_HOOK`, `DESK_PASSWORD`, and for customer emails `RESEND_KEY` and `MAIL_FROM`. `.dev.vars.example` says where each one comes from.
6. In Stripe's test mode, add a webhook to `https://your-address/api/stripe` with the events listed in `.dev.vars.example`.
7. Open `/desk`: company name, address, email and what each garment is made of under More, then stock, then open the shop or set the drop date.
8. Buy something with one of Stripe's test cards.

Cloudflare's free plan is enough to start. It allows 100,000 requests to the program a day, and looking at a page is one. Pages and pictures themselves do not count.

## From test to real money

1. Refund the test order in the desk and put its pieces back on the shelf. This only works while the test key is still in place.
2. Set `STRIPE_KEY` again, with the live key.
3. Add the webhook again in Stripe's live mode. It has a signing secret of its own: set `STRIPE_HOOK` again.
4. Buy something with your own card and close the tab right after paying, before the shop opens again. The order has to be in the desk a minute later. That proves Stripe's messages arrive. Refund it.

If Stripe's messages ever stop arriving, Today in the desk says so.

## Before you sell

- Every garment needs a sewn-in label with its fibers, its country and your company. The shop shows the same line on every piece: Settings, "What each garment is made of".
- The youth tee is a children's product. Most countries ask for a safety test and papers for those.
- Have a trademark search done for the name and the symbol, and for the names of the pieces.
- Before you ship to the EU or the UK: talk to a lawyer. The withdrawal button and the 14 days are built in, a contact inside the EU is not.
- The list does not write by itself. Before a drop, take the file from the desk and write to people from your mail program.

## Change things

- Prices, stock, drop date, shipping, which countries you ship to: the desk. No new deploy needed.
- Words on the pages: `web/words.js`. Names and stories of the pieces: the artwork's own files, then `tools/catalog.py`.
- Colors, type and layout: `web/shop.css`.

## The private preview

`node tools/preview.mjs <pictures> <sql.js dist folder> <out>` builds the whole store, server included, into plain files that run in one browser tab with sample orders. It takes no money and sends no mail.
