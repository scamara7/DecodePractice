# atelier.ink: the printer and the street
```python
import sys; sys.path.insert(0,'/tmp/claude-0/s/640746637853/scratchpad/meridian')
from atelier import *
from atelier.ink import *
```
See `demos/ink_print.png  ink_handwriting.png  ink_tools.png  ink_chalk.png  ink_paper.png  ink_marbling.png`.

**Rules for all of it**
- Everything is in **cm** plus `ppcm`, is seeded, and returns a float32 RGBA image (`splatter`, `knit`, `fbm` return a mask/map). Same seed + same cm = same picture at 30 and at 118 ppcm.
- Argument order: art functions `f(mask_or_image, ppcm, ...)`; drawing functions `f(strokes, w, h, ppcm, ...)` with w,h the canvas in cm; objects `paper(w, h, ppcm, ...)`, `tape(...)`, `handprint(ppcm, ...)`.
- A **stroke** is an array of `(x, y)` or `(x, y, pressure)` in cm from the top left. A drawing is a list of strokes. `handwriting()` and `lines()` make them, any tool draws them.
- Light is top left. Textures are built at 58 px/cm or more even for previews, so previews are honest, not instant.
- The core function `ink(mask, color)` still works after importing this module.

## Screen print and cloth
| call | what it is | good range |
|---|---|---|
| `plastisol(art, ppcm, color=None, thickness=.018, gloss=.35, weave=.5, texture=.5, seed=0)` | ink that sits on the cloth. art = mask + `color`, or an RGBA image. `thickness=.14` = puff, `.06` = high density | thickness .010-.15 |
| `crack(img, ppcm, amount=.5, stretch=0, size=.5, stress=None, folds=3, seed=0)` | ten years of washing. Cracks open across `stretch` (0 = pulled sideways). `stress` = 0..1 map of where it is worst | amount .25-.45 premium vintage, .6-.9 wrecked; size .3-.9 |
| `distress(img, ppcm, amount=.45, weave=.6, patch=5, edges=.5, seed=0)` | washed out, jersey stitches show through | amount .3-.6; over .7 it is nearly gone |
| `bleach(mask, ppcm, garment='#17171a', strength=.75, halo=.35, stops=None, seed=0)` | dye removed from the cloth. **halo .06-.12 = discharge print**, .3-.8 = bleach pen/spray | strength .3 rust - 1 bone |
| `sun_fade(img, ppcm, amount=.55, angle=45, folds=3, shade=None, tint='#f2e3c4', seed=0)` | shop-window fade with crisp unfaded folds. `shade` = mask of an object that lay on it | amount .4-.8 |
| `sun_print(mask, ppcm, garment='#2b3a4a', amount=.75, spread=2.5, seed=0)` | overlay: the CLOTH fades around a silhouette | spread 1.5-6 |
| `riso(layers, ppcm, misregister=.07, grain=.55, solid=.93, seed=0)` | layers = `[(mask or darkness map, '#ink'), ...]`, inks multiply, tones go to grain-touch | misregister .03-.15 |
| `photocopy(art, ppcm, color='#141414', contrast=.7, generations=3, streaks=.5, dirt=.5, seed=0)` | toner only, transparent paper. mask 1 = black, or a photo read on white | generations 1-6 |
| `rubber_stamp(mask, ppcm, color='#8c1c24', pressure=.6, ink=.6, tilt=.5, ghost=.3, seed=0)` | ink ring, split film, crooked pressure, block-edge ghost | pressure .4-.8 |
| `knit(w, h, ppcm, wale=.072)` | jersey height map 0..1, to threshold or light yourself | |
```python
P=40; m=path_mask('M10 10H90V40H60V90H40V40H10Z',16*P,16*P,(0,0,100,100))     # any mask, 16x16 cm
tee=crack(plastisol(m,P,'#e8e2d0'),P,.35)                                    # vintage print
gone=distress(plastisol(m,P,'#c8321e'),P,.5)
dis=bleach(m,P,garment='#17171a',halo=.08,strength=.95)                      # discharge
drip=bleach(splatter(16,16,P,drag=.6),P,halo=.3)                             # bleach flick
two=riso([(blur(m,20),'#ffb000'),(m,'#1f5fbf')],P,misregister=.1)
```
Gotchas: run `plastisol` before `crack`/`distress`. `bleach(garment=)` must be the real garment colour. `bleach`, `sun_print` and `riso` need clear margin round the mask (halo x2, spread x1.5, misregister x2). `sun_print` is quiet by nature; for a full-panel piece use `sun_fade(solid(...garment...), shade=mask)`. `riso` inks are transparent: on dark cloth put a pale solid under them. Bleach strokes thinner than the halo dissolve; shapes should be 2x halo or wider.

## Lettering and tools
`handwriting(text, height=1, style='clerk', seed=0, width=None, align='left', leading=1.75, tracking=0, slant=None, wild=1, x=0, y=0)` -> strokes. `height` = capital height in cm, `(x,y)` = first **baseline**, `width` wraps. Styles: `clerk` neat bookkeeper, `marker` fast tag-writer, `draft` draughtsman capitals. Full A-Z a-z 0-9 and `. , : ; ! ? ' " - / ( ) [ ] # $ % & @ + = * ° × → ✓ ~ < >`. No accents (they print as `?`). `wild` 0 robot, 1 human, 2 moving car. Change `seed` until the word is beautiful.
Helpers: `lines([(x,y),(x,y,pressure),...])` one smooth stroke (give pressure for all points or none), `fit(strokes,w,h,margin,rotate)`, `bounds(strokes)`, `length(strokes)`.

| tool | width in cm | notes |
|---|---|---|
| `marker(strokes,w,h,ppcm,width=.55,color='#111111',dry=.35,opacity=.93,chisel=0,seed=0)` | height x .12-.2 | `dry` .7+ = dying pen; overlaps and pen lifts darken; `chisel` 1 = flat nib |
| `pen(strokes,w,h,ppcm,width=.045,color='#1b2a6b',skip=.25)` | .03-.08 | ballpoint for receipts and ledgers |
| `pencil(strokes,w,h,ppcm,width=.09,color='#3a3b3f',soft=.55)` | .05-.25 | soft 0 = 4H, 1 = 6B |
| `brush(strokes,w,h,ppcm,width=1.6,color='#0d0d0f',dry=.6,bristle=.6,splash=.4)` | .8-6 | long strokes show the split best; without pressure it presses, swells and lifts by itself |
| `chalk(strokes,w,h,ppcm,width=.7,color='#f4f1e8',pressure=.62,dust=.5)` | height x .12-.18 | pressure .4 ghost - .9 packed |
| `chalk_fill(mask,ppcm,color,pressure=.6,angle=-32,width=.55,dust=.5)` | stick .4-1 | scribbled solid, any shape |
| `chalk_dust(w,h,ppcm,x=None,y=None,radius=5,amount=.7,burst=.6)` | | a clap; burst 1 = slap rays |
| `splatter(w,h,ppcm,x,y,radius,amount=1,size=.09,drag=0,angle=90)` | | MASK of drops, colour with `ink()` or feed to `bleach` |
```python
P=40
word=marker(handwriting('ROOM 12',2.2,'marker',seed=8,x=1,y=3.2),14,5,P,.4,'#e8c33a')
wall=chalk(fit(handwriting('noon',5,'marker',seed=5),20,9,1),20,9,P,.8)
slash=brush([lines([(2,5),(9,3.6),(18,4.6),(28,3)])],30,8,P,3,'#c9341f',dry=.75)
drops=ink(splatter(12,12,P,drag=.7,angle=60),'#efe9dc')
```

## The hand
`handprint(ppcm, size=19, hand='right', color='#f4f1e8', pressure=.6, smear=.25, smear_angle=80, dust=.55, spread=1, ridges=1, rotate=0, seed=0)`
A chalked palm: real friction ridges (whorls, loops, minutiae), creases, hollow palm, drag, fallout. Comes on its own canvas about 1.35 x size wide. `size` = wrist to fingertip in cm (17-20 true; bigger is a billboard). pressure .4 touch - .85 slap; smear .6+ = slid down the bar; ridges 0 = pure powder.
```python
canvas=blank(30*40,40*40); hand=handprint(40,pressure=.7,smear=.4,seed=1); place(canvas,hand,600,800,rot=-12)
```
Gotchas: do not use `place(w=)` to resize it a lot, ask for the `size`. The first call per seed/size/spread builds the ridges (slow), later colourways in the same script reuse them.

## Paper, tape
`paper(w, h, ppcm, kind='ledger', art=None, folds='quarters', crumple=.25, tear='', age=.35, color=None, opaque=False, shadow=.35, margin=.8, rule=.7, seed=0)`
kinds `receipt ledger kraft newsprint photo`. folds `half letter quarters pocket vertical none` or `[('h',.3),('v',.6)]`. tear = any of `'tblr'`. **Pass your drawing as `art`** (RGBA the size of the sheet): it is printed before the sheet is folded, torn and lit, so creases crack it. crumple .1 crisp - .7 pocket ball.
`tape(w, h, ppcm, kind='gaffer', color=None, wrinkle=.4, shadow=.35, margin=.5, seed=0)` kinds `gaffer` (h 5) `masking` (2.5) `clear` (1.9) `athletic` (3.8).
```python
P=40; hw=handwriting('Room 12, two nights\nPaid, cash',.8,'clerk',x=2.4,y=3.83)      # ledger rules sit at 2.45, 3.15, 3.85 ... (every .7 cm); height .8 x leading 1.75 = every second rule
note=paper(14,18,P,'ledger',art=pen(hw,14,18,P,.05),tear='b')
strip=tape(14,2.5,P,'masking'); over(strip,marker(handwriting('NOON',1.1,'marker',x=1.8,y=2.35),15,3.5,P,.16))
```
Gotchas: returned canvas is `w+2*margin` by `h+2*margin`. `art` multiplies (white ink vanishes) unless `opaque=True`. Set `shadow=0` for dark garments or cut-out patches. Change `seed` per sheet or two sheets share creases. White line in a photo crease is intended.

## Marbling and flow
`suminagashi(w, h, ppcm, palette=('#14161c',None), centres=4, rings=26, band=.36, blow=.8, comb=0, comb_angle=0, scale=None, tone=.35, seed=0)`
Real drop physics, razor-sharp at any size. `None` in the palette = clear water = the garment shows. centres = a number or `[(x,y),...]`; blow 0 perfect rings, .8 tree rings, 2+ liquid; comb 1-2 = feathered.
`flow_warp(img, ppcm, amount=1, scale=6)` liquid carry that never tears (amount .2-.5 legible, 1+ melted). `domain_warp(img, ppcm, amount=.5, scale=3)` heat wobble. `curl(w,h,ppcm,scale)` -> vx, vy. `fbm(w,h,ppcm,scale,seed,octaves)` noise 0..1, scale may be `(along, across)`.
```python
P=40; rings=suminagashi(30,40,P,('#d9b45b',None),centres=[(15,20)],rings=44,blow=.4)
inside=knock(suminagashi(16,16,P),path_mask('M50 5L95 95H5Z',16*P,16*P,(0,0,100,100)))      # marbling cut to a shape
```

## Run time, 30x40 cm sheet
CPU seconds summed over threads; the wall times in brackets were measured while the machine was running about 18 other jobs, expect less when it is quiet. First call after an edit adds compile time.

| | preview, 30 ppcm | print, 118 ppcm |
|---|---|---|
| plastisol, distress, bleach, photocopy, rubber_stamp, riso | 3-5 | 5-8 (8-12) |
| crack | 5 | 18 (20) |
| marker, pen, pencil, brush, 4 lines of text | 4-9 | 5-9 (8-13) |
| chalk, chalk_fill, chalk_dust | 4-8 | 6-11 (9-17) |
| handprint 19 cm | 15 | 20 (30), about 7 per extra colourway |
| paper | 6 | 22 (20-25) |
| suminagashi | 9 | 31-37, runs on 4 threads (24-45) |
| tape, sun_*, flow_warp, splatter | <2 | 1-4 |

Peak memory at print scale measured at 1-2.8 GB (crack is the largest).
