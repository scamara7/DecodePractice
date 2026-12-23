# atelier.ornament: gothic and decorative drawing
```python
import sys; sys.path.insert(0,'/tmp/claude-0/s/640746637853/scratchpad/meridian')
from atelier import *; from atelier import ornament as o
```
All sizes are **cm**, y points **down**, drawings are centred on 0,0 unless noted. Nothing is raster until you say `ppcm`, so preview (30) and print (118) are the same drawing. Light is always top left, even after rotating, flipping or bending. See `demos/ornament_*.png`.

## The two things you get back
**`Engraving`** (leaves, scrolls, wreaths, thorns, rope, ribbon, sun, feather...): overlapping pieces that know their form.
```python
e = o.wreath(8)                                                    # draw
e = e.rot(5).move(0,2) + o.sunburst(2,5)                           # transform, combine (later = on top)
img = e.finish().render(118, {'fill':'#efe6d2','ink':'#14110f'})   # engraved, 2 inks. Leave out 'fill' for line only
img = e.cast(118, 'silver')                                        # same drawing as solid metal
```
- `.finish(contour=0, gain=1.12, floor=.10)` -> Art, roles `fill`, `ink` (plus `key` outline if contour>0 cm). gain up = darker, floor up = more white.
- `.cast(ppcm, material='silver', amp=.5, engrave=.018)` materials: silver gilt bronze iron stone slate. amp .3 flat, .8 plump. engrave=0 = plain polish.
- `.pieces()` one item per leaf/petal (role = its tag) for foil or embroidery. `.bend(curve)` wraps the x axis round any Nx2 curve (neckline, arch, circle). `.flip() .rot() .scale() .move()`.
- `pitch` = burin line spacing, default .05-.055 (lines .25-.45 mm). Do not go under .045 for screen print. Scale with the size argument, not `.scale()`, or line weight scales too.

**`Art`** (tracery, iron, paisley, shields...): ordered vector items with roles.
- `.render(ppcm, {role: hex})` flat colour | `.mask(role, ppcm)` visible separation | `.silhouette(ppcm)` | `.d(role)` SVG path | `.geom(role)` shapely | `.svg({role:hex})` full SVG
- `.box` (x0,y0,x1,y1 cm), `.crop(x0,y0,x1,y1)`, `.pad(cm)`, `.move .rot .scale .flip`, `a+b`, `.pick(roles)`, `.rename(old='new')`, `.info` anchors
- Pass the same `box=` to several calls to keep layers registered. Role `void` cuts to the garment by itself.
- `o.relief(art, ppcm, material)` carves/forges/casts it. material may be per role: `{'leaf':'gilt','*':'iron'}`. `stops=[5 hex dark->light]` recolours (single material). `cut='ink'` engraves that role instead of raising it. `shadow=0..1`.

## Tracery and stained glass
```python
w = o.window(w=16, h=26, lights=4, acute=1.0, bar=.6, foils=5, head_foils=6)   # lights 1,2,4,8; acute .5 round, 1 classic, 1.4 lancet
r = o.rose(15)                                                                 # 12-fold = a clock face
r = o.rose(12, [dict(kind='swirl',to=.45,n=6), dict(kind='petals',to=.8,n=12,acute=1.2,foils=3,eyes=3), dict(kind='ring',to=.97,n=36,foils=4)])
flat  = r.render(30, {'glass':'#1240c8','cusp':'#999','bar':'#111'})           # skip 'glass' = open holes, shirt shows
stone = o.relief(r.pick('cusp','bar'), 30, 'silver')
lit   = o.glass(o.leaded(r), 30, {'edge':['#d3122a','#ffb71a'],'field':'#1240c8','medal':['#ffb71a','#d3122a'],'core':'#ffe9b0','eyelet':'#19a3b9'})
```
- `rose(r, tiers, bar=.42, rim=.8)` tiers from the centre out: `eye(foils)`, `petals(n,acute,foils,eyes)`, `split(n,acute,foils,eye)`, `ring(n,foils)`, `swirl(n,foils)`; every tier has `to` (fraction of r) and optional `phase` (.5 = half a bay), `bar`.
- `win.panes` = list of dicts `id kind tier i geom xy axis`; 'glass' items carry `tag=id`, so `render(ppcm, {('glass',7):'#f00', 'glass':'#123'})` colours one pane.
- `leaded(win, fillet=.34, came=.075, piece=1.5)` cuts panes into real glazier's pieces; `glass(leaded, ppcm, colors, light=(.5,.42), glow=1, stone=[5 hex], stone_material='slate')`. Colour lists cycle round the bays. Keys: `edge field medal core head`, a pane kind (`eyelet roundel oculus petal light eye net mouchette`; tints its edge+field) or `(kind, role)`. glow 1.3 = blazing, .7 = dusk. Use saturated mid-value hexes; the light does the brightening. Best with panes 1-4 cm wide; larger than 6 cm looks marbled.
- `tracery_net(w,h,cell=4,bar=.35,kind='ogee'|'quatre')` all-over net. `info['pitch']` = its repeat.
- Pieces: `lancet(w,jamb,acute)`, `foil(n,r,open=.5,pointed=0)` (3 trefoil, 4 quatrefoil...), `rise(w,acute)` arch height. shapely polygons.

## Gothic architecture (made for `relief`)
```python
p = o.portal(w=10, jamb=13, doors=True)            # about 29 x 40 cm overall
img = o.relief(p, 30, {'door':'bronze','stud':'gilt','*':'stone'})
```
- `portal(w, jamb, acute, orders=('roll','leaf','roll','flower','roll'), step=1.05, gable, pinnacles, doors, steps)`. `doors=False` leaves a real hole: the garment is the darkness.
- `archivolts(w,jamb,acute,orders,step)` just the arch. `pinnacle(w,h)`; `finial(h)`, `crocket(size,turn)` are Engravings growing up from 0,0.
- `along(curve, lambda i,n: motif, spacing, side)` stands any Engraving on a curve at even steps.

## Wrought iron
```python
g = o.gate(w=24, h=38); img = o.relief(g, 30, {'leaf':'gilt','*':'iron'})
s = o.scroll('C', 4, 8, bar=.42, end='fishtail') + o.collar((-1.8,0), 0, .9)   # ends: fishtail bud snub leaf
```
- `scroll(kind 'C'|'S', w, h, bar, turns=1.3, end, cx, cy, flip)` fills its w x h box exactly, so boxes side by side touch. `info['touch']` = contact points for collars. Best w/h .35-.9.
- `bar(p,q,w,twist=5)`, `collar(p,ang,w,h)`, `spear(p,h,w)`. `gate(..., top='round'|'flat', leaf=True, rays=12)`. Iron disappears on black cloth: use silver or gilt there.

## Acanthus and damask
```python
e = o.frieze(36, 9)                                               # finished symmetrical border
e = o.rinceau(length=30, height=8, units=4).bend(o.spline([(-14,-6),(0,3),(14,-6)]))   # follow a neckline
leaf = o.acanthus_leaf(o.spline([(0,6),(.6,0),(-1,-5)]), width=2.6, fingers=7)
tile = o.repeat(o.damask(7,20).finish(), 7, 20, 'halfdrop'); img = o.cover(tile.render(30,{'fill':'#7c1f2d','ink':'#2a060c'}), 900, 1200)
```
- `rinceau` runs x 0..length. Use at least 5 cm of height. An even number of units for closed rings. `tendrils=False`, `flower=False` for calmer work.
- `acanthus_leaf(spine,width,side='both'|'left'|'right',lobes,fingers,curl,taper)`: width/length .25-.5 looks like acanthus, under .2 it turns into fern.
- `rosette(r,petals,rings)`, `tendril(p,ang,size,turn)`, `mantling(w,h)` (helm goes over 0,0 and hides the cut stems).

## Paisley and bandana (roles `light`, `dark`; the cloth is the third colour)
```python
b = o.boteh(8, curl=1.0, rings='classic', core_='sprig')          # rings classic|lace|simple, core_ sprig|nest|scales|dot|None
q = o.bandana(52); img = q.render(30, {'light':'#f3ead6','dark':'#101418'})      # whole cloth; bandana_quarter(26) = one corner
```
- Omit `dark` for a one-ink print. Lower `k` (default h/8) = finer ornament. `bloom(r,n)` flower. `fillers(region, avoid)` packs leftover ground.
- Never colour it gang red or royal blue.

## Wreath, thorn, rope, cloth, sun, feather (Engravings)
```python
o.wreath(8,'laurel',size=2.4,gap=24)       # 'laurel' 'olive' 'oak' (size 3); tie=False drops the bow
o.spray(curve,'oak',size=2.5)
o.thorns(curve, strands=3, w=.22, spike=1.0, every=1.0)   # closed curve = crown; strands=1 = single cane
o.rope(curve, w=.7) + o.tassel(5,1.6).move(0,4)
b = o.banner(w=20, h=2.6, arch=2, tail=5)  # type sits on b.info['text'] (Nx2 line), clear height b.info['text_h']
o.sunburst(3,9,24,style='alternate')       # straight flame alternate lance; span=(180,360) = rising half sun
o.feather(curve, width=1.6)                # curve starts at the quill end
s = o.scales(16,16,1.4,'round'); s.cast(30,'silver',box=s.info['crop'])         # round point feather
```
Curves are Nx2 arrays: `o.spline(points)`, `o._arc(cx,cy,r,a0,a1)`, or your own.

## Shields, fields, rays, penwork
```python
sh = o.shield('twelve', 9)                                        # heater tournament twelve swiss -> shapely polygon
a  = o.heraldic('gyronny', sh, 12)                                # barry paly bendy chequy lozengy gyronny vair scaly; roles a,b
o.rays(30,40,24,cy=8,twist=.4)                                    # flat poster rays, roles a,b
o.line_filler(16,1.4,'cadel')                                     # cadel lozenge minim flourish; role ink; x runs 0..length
o.nib(curve, w=.35, angle=40); o.weave(curve, w=.3)               # broad pen along any line; weave cuts the crossings
```

## Repeats
`repeat(art_or_finished, w, h, 'grid'|'halfdrop'|'brick'|'mirror')` = one seamless tile (Art). Pick ppcm so tile w and h are whole pixels. `cover(tile_img, W, H, tile_w_px=None, rot=0)` floods a canvas.

## Run time (CPU seconds; the machine was heavily loaded when measured, so expect less when it is quiet)
| | preview 30-50 ppcm | print 118 ppcm |
|---|---|---|
| draw anything (vector) | under 1; rose 3, bandana 15 | same |
| `finish` + `render` | 1-3 | 3-9 |
| `cast` | 2-6 | about 12 (34 x 36 cm, 2.5 GB) |
| `relief` gate / portal | 5 / 13 | 17 / 32 (3.0 GB) |
| `glass` | 18 (30 cm rose at 50) | up to 40 (29 x 39 cm, 2.4 GB) |

## Gotchas
- Build geometry once, render many colourways: only `render`, `glass`, `relief` need repeating.
- `relief` and `cast` return transparent PNG-ready images with NO ground shadow; add `shadow()` only if the idea needs it.
- `core.path_mask` with a small cm viewBox is slightly off scale (the renderer rounds the box size to whole units). Use `o.path_mask(d, w, h, (x,y,w,h))` or `art.mask` for cm drawings.
- No flared crosses and no fleur-de-lis are in here; do not assemble one from four leaves or three.
