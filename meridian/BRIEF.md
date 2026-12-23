# MERIDIAN: studio brief (read all of it before drawing anything)

Premium, premium, premium streetwear. The founder asked for "a modern combo of Chrome Hearts, Ralph Lauren and YoungLA", with watch, rap and athlete collab energy, "way way way outside the box". The customer is 16-30, knows watches, lifts, buys tour merch, and can smell a template from across the street.

## The idea
A.M. = *ante meridiem*. P.M. = *post meridiem*. The M is Meridian: noon. **Every clock on earth already says our name.**
And a meridian is a real object. In 1655 an astronomer opened a small hole in the roof of a cathedral in Bologna and laid a brass line across the stone floor. When the spot of sun crossed the line, it was noon. One in Rome set the city's time into the 1800s. So: gothic cathedral + timekeeping + sunlight + one brass line. That is the whole brand: Chrome Hearts' church and Rolex's clock were the same building.

## The system (4 x 5)
Four worlds, a quarter-turn of the planet apart. When it is noon at 0 degrees, it is:
- **06:00 / 90W / FIRST LIGHT**: athletes, training, proof of work. (YoungLA energy, sport)
- **12:00 / 0 / HIGH NOON**: cathedral, sterling silver, horology. (Chrome Hearts energy, watches)
- **18:00 / 90E / GOLDEN HOUR**: the club, the stable, the boat, the bar. Heritage with a joke inside it. (Ralph Lauren energy)
- **00:00 / 180 / DEAD OF NIGHT**: stage, studio, highway, hotel. (tour-merch and rap energy)
Every garment gets one design from each world, and those four must have ABSOLUTELY NOTHING in common: different idea, motif, technique, composition, placement, scale, lettering and palette. If two could be mistaken for siblings, one is wrong.
Every design comes in five colorways, one per latitude. These are five art-directed products, not a hue slider:
- **66N** the cold light one / **23N** the warm dry one / **0** the saturated, loudest one / **23S** the earthy dusk one / **66S** the black or near-black one
Change garment colour AND ink palette together. At least one colorway should be a surprise nobody asked for. Every one must keep strong contrast and read from 5 metres.

## Open Seat (how collabs work here)
No collab is signed, so nothing carries a partner's name. Collab pieces are built with one deliberately empty seat: a **sterile dial** (real collector slang for a dial with no brand on it), a tour poster whose headliner is **TBA**, a jersey numbered **12**, which nobody owns. The absence is the flex.

## Hard rules: legal
Never draw, name, quote or closely imitate: Rolex (crown, name, green/gold crown combos, "Mercedes" hands, cyclops name), Audemars Piguet (NO octagon bezel, NO eight hex screws), any watch brand; Chrome Hearts (NO flared/floral cross, NO CH dagger, NO fleur-de-lis cross motifs, NO horseshoe logo, no scroll-banner "Chrome Hearts" type layouts); Ralph Lauren (NO polo player on horse, NO teddy bear, NO RL crest); YoungLA; Nike, etc. No real person: no names, faces, silhouettes, signatures, lyrics, album art, tour names, owls, cactus logos. No leagues, teams, or a real athlete's name+number. No real brand of any kind anywhere in the art. No religious cross as the main motif. No gang-coded red/blue bandana colourways.
Meridian's own watch shape is **twelve-sided** (dodecagon bezel, lancet-shaped notches). Its number is **12 / XII**. Its animal is **a borzoi called Noon** who wears a watch bracelet as a collar.

## Taste
- One idea per piece, sayable in one sentence to a friend, visible in two seconds, rewarding at 20 cm.
- Premium = precision, material, scale and nerve. Either be tiny and exact or enormous and exact. The dead zone is a medium-sized centred chest logo.
- Placement is part of the design: off a hem, around a hood, down one leg, across a seam, on the spine, at the wrist.
- Real materials rendered properly beat flat clip-art: silver, satin stitch, engraving, neon, chalk, stained glass.
- Humour is dry. Copy is short, specific and spelled right. Every word printed must be one a founder would defend.
- BANNED clichés: "EST. 20XX", fake barcodes, random coordinates or crosshair grids as filler, tiny lorem microtext, fake Japanese, generic flaming skulls, wings on a cross, smiley faces, butterflies, "limited edition", "worldwide", "premium quality", angel statues with VHS noise, stars-and-sparkles filler, drop shadows to fake depth.
- Never let type touch or overflow its edge; kern large type by eye; no hairlines thinner than 0.25 mm at print size; keep detail alive at print scale.
- Must be printable: transparent background, art lives on the garment colour. Do not paint a rectangle of background unless the rectangle is the idea.

## Our marks (final; `from atelier import brand`, read `atelier/brand.py`)
- **TWELVE** (`symbol`): a blackletter m whose middle stem is a watch hand on its pivot, pointing at 12. The hole is the pivot, the sun and the hole in the cathedral roof.
- **Wordmark** (`wordmark-noon`): MERIDIAN in flared stone-cut capitals whose widths follow the hour. `-dawn`, `-dusk`, `-midnight` belong to the matching world only; never two states in one layout.
- **Dial / seal** (`seal-am` outlined, `seal-pm` solid): twelve sides, TWELVE at the centre, the eight letters standing as hour markers.
- Rules: the hand always points straight up; never flip, tilt, outline, fill the pivot, or run a line across it; keep crosses, daggers and flowers away from it. Never redraw or distort a mark. Below 25 mm use TWELVE alone.
- **Most garments should not carry a big logo.** The house signature is `brand.noonstitch`: one 1.6 cm vertical gold stitch at the centre back neck, 1.5 cm under the collar. Add it on the back of tops when it does not fight the art. If your concept calls for the name, draw lettering that belongs to that world, and leave the marks to the label.

## Lettering
346 open-licence font files are in `fonts/` as `<Family>-<weight>.ttf` (see `fonts/sheet.png`). Choose from the subject, not from habit. Custom-drawn, warped, cut, stitched or cast lettering beats typed lettering. The words "Meridian" or "XII" do not need to be on every piece; when the idea is strong, leave the name off.

## Judging yourself
View your render with the Read tool at full size AND at phone-thumbnail size. Ask: would a Chrome Hearts buyer pay $140 for this? Would someone stop scrolling? What looks computer-generated, and how do I make it look made? Fix that, look again. Expect 4-8 rounds. Mediocre but finished is a failure here.
