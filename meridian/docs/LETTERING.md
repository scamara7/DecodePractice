# atelier.lettering: the lettering engine
```python
import sys; sys.path.insert(0,'/tmp/claude-0/s/640746637853/scratchpad/meridian')
from atelier import *
from atelier import lettering as L      # do NOT star-import it: outline/mask would hide the core helpers of the same name
pp = 40                                 # 24-40 preview, 118 print. Same call, same look.
```
See it: `demos/lettering_1_varsity … 8_numerals.png`.

**Units: centimetres, y down, baseline at y=0.** Vector functions return a `Lettering`; renderers take `ppcm` and return an RGBA image cropped to the art plus its bleed. Give several renderers the same `box=(x0,y0,x1,y1)` (or `L.frame(30,40)`, centred on 0,0) and they register pixel for pixel. Light is top left everywhere.

Time (preview 30 / print 30x40 cm at 118 ppcm, CPU seconds on an idle core; memory under 2.6 GB):
varsity 0.3/4, extrude 0.6/6, chisel 0.1/2, engrave 0.1/1.5, twill 0.5/11, displays 0.2/2.5. The first call in a fresh install compiles for 5-20 s, then it is cached.

## 1. Set type
`L.outline(text, family='Anton', weight=400, size=5, tracking=0, kerns=None, features=None, optical=0)`
size = em in cm (cap height is about 0.7 of it). tracking and kerns are in em. `optical=.6-1` evens the white between capitals by area: use it on every big display word, not on scripts.
```python
o = L.outline('AVIATOR', 'Playfair Display', 900, 6, tracking=.01, kerns={'AV':-.04}, optical=.7)
o.glyphs[0].shift(-.1, 0).spin(-4)      # letters are pieces: shift, scale, spin, skew edit IN PLACE
big = o.fit(w=28)                        # new copy, ink exactly 28 cm wide (or h=)
big = big.at(0, 0)                       # new copy, ink centred on a point
img = ink(L.raster(big, pp), '#f3ead6')  # flat colour
```
- `.d` (SVG path) `.bbox .width .height .polys .geom` (shapely) `.glyphs`; `o[2:5]` = some letters; `a + b` or `L.join(a,b)` merges; `o.copy()`.
- `L.shape(shapely_geometry)` turns any drawing of yours into a Lettering, so every effect below works on it.
- `L.grow_shape(o, .2, corner='mitre'|'round'|'bevel')` fattens (+) or thins (-) as vector.
- `L.mask(o, w_px, h_px, fit='contain', pad=0)`: mask in pixels. `L.raster(o, pp, box=None)`: mask in cm.
- `L.font(family, weight)` = file path; an unknown family raises and suggests near names. A letter missing from the font warns.

## 2. Bend it (each returns a new Lettering)
```python
o = L.outline('CATHEDRAL', 'Anton', 400, 5)
L.arch(o, 3.5)                           # varsity arch, stems stay vertical. rise 15-28% of width; negative = smile
L.arch(o, 3, 'straight')                 # flat base, tall middle    'flat_top' = flat cap line, outer letters longer
L.arch(o, 4, shape='gothic')             # pointed lancet; 'roof' = pitched
L.arc(o, 12)                             # on a true circle centred 0,0; the letters bend. bend=False keeps them rigid
L.arc(o, 12.9, 180, under=True)          # reads along the bottom; radius = top radius + about 0.7 em so the rings match
L.bulge(o, .8)                           # barrel; negative pinches (-.5 .. 1.2)
L.wave(o, .6); L.flag(o, 1.0, folds=1.3) # flag: folds grow away from the pole
L.perspective(o, top=.4)                 # road; left/right/bottom too, or quad=[tl,tr,br,bl]
L.envelope(o, lambda u: -4-2*abs(2*u-1), lambda u: 4+2*abs(2*u-1))   # squeeze between two curves
L.on_path(o, [(0,0),(6,-2),(14,1),(24,0)], align='justify', smooth=1.5)   # left|centre|right|justify, bend=True
L.map_points(o, lambda x,y: (x, y+.02*x*x))   # anything you can write
```
Bend BEFORE outlining or extruding. Swash fonts need tracking on a tight circle.

## 3. Stack it
`L.justify(lines, width, gap, family, weight)`: every line scaled to the full measure, gaps measured ink to ink. `.rows` = the lines.
```python
p = L.justify(['ONE NIGHT', ('TBA','SpecialGothicExpandedOne',400,{'optical':.6}), ('DOORS AT MIDNIGHT','LeagueGothic',400)], 28, .7)
```
Short words get huge: choose wide faces for short lines and condensed faces for long ones.

## 4. Cut it
```python
w = L.outline('DEAD', 'Anton', 400, 8)
L.slices(w, [.36,.60], shift=(0,.9,-.45), angle=7, gap=.09)   # at = heights 0..1, or an int for equal bands
L.stencil(w, bridge=.2)                  # every counter gets a real bridge; solid=True also splits I, N, T
```

## 5. Varsity layers
`L.varsity(obj, ppcm, fill, outlines=[(cm,colour),…], inline=(inset,line,colour), split=(colour,at[,wave[,gap]]), shade=(dx,dy,colour[,gap]), corner, close)`
```python
a = L.arch(L.outline('MERIDIAN','Graduate',400,5,.045,optical=.9), 3.4).fit(w=26)
img = L.varsity(a, pp, '#f4ead2', [(.12,None),(.2,'#d8a23a'),(.1,'#2a0a10')], inline=(.17,.06,'#5b1a24'))
```
Colour `None` = garment shows through (free extra colour). Good rings: 0.8-1.5% of the word width. Add tracking .03-.06 so rings do not collide. `corner='round'` for scripts. `close` fills slits between letters; raise to .25 for scripts.

## 6. Block shade
`L.extrude(obj, ppcm, depth, angle, face, side=(lit,dark), vanish=None, fade, line=(cm,colour), rule=(pitch,colour[,'across']), base)`
```python
img = L.extrude(a, pp, 1.6, 50, side=('#e4572e','#4a0f14'), line=(.05,'#1a0a08'))         # angle 0 right, 90 down, 140 down left
img = L.extrude(a.at(0,-3), pp, .6, vanish=(0,12), fade=.7)       # rushes to a point; depth is then 0..1 of the way
base = L.grow_shape(a, .22); b = L.block_shape(base, 1.9, 58).bbox; box = (b[0]-.1,b[1]-.1,b[2]+.1,b[3]+.1)
face = L.varsity(a, pp, '#f7efdc', [(.22,'#a3281c')], close=0, box=box)
img = L.extrude(a, pp, 1.9, 58, face=face, base=base, rule=(.085,'#4d1712'), box=box)     # layered face, engraved sides
```
`face=None` leaves only the shade: the garment becomes the letter. `rule` pitch 0.07-0.12 cm. `face` may be any image of the same box (chisel, twill). `block_shape` = silhouette of the whole block.

## 7. Chisel and engrave
`L.chisel(obj, ppcm, material='gold', bevel=None, cut=False, slope=48, wear=.5, rim=.012)`: gold, silver, brass, steel, stone, jet, your own list of stops dark to light, or `'overlay'`.
```python
g = L.chisel(L.outline('Noon','UnifrakturCook',700,12), pp, 'gold')            # sharp prism ridge: blackletter and block numbers love it
s = L.chisel(L.outline('XII','Gloock',400,9), pp, 'silver', bevel=.18)         # flat face with a bevelled edge
c = L.chisel(L.outline('AT NOON','EB Garamond',600,5), pp, 'overlay', cut=True)   # only light and shadow: over() it on ANY stone or metal plate
e = L.engrave(L.outline('12','AbrilFatface',400,12), pp, '#1f3b34', pitch=.09, style='contour')   # one ink, swelling lines. 'flat' | 'contour' | 'cross'
```
Prism (bevel None) needs strokes over 0.3 cm. Overlay cuts want sturdy serifs, not hairlines. Keep engrave pitch at 0.06+ for screen print, 0.05+ for DTG; previews under 40 ppcm blur fine rules, the print file does not. `L.bevel_field()` gives mask, depth and normals for building your own metal.

## 8. Jersey numbers and tackle twill
`L.numerals('12', height=25, width=.66, stroke=.215, chamfer=.20, gap=.085)`: our own drawn digits 0-9 (proportions of height). Raise gap to .11-.14 when adding wide outlines.
`L.twill(obj, ppcm, layers=((cloth, 0), (cloth2, cm shown), …), thread=None|colour|list, stitch=.30)`: photographic sewn twill, top layer first.
```python
n = L.numerals('12', 26)
img = L.twill(n, pp, (('#f5ecd8',0), ('#d9a441',.55)), stitch=.30)
edge = L.satin(n, pp, .32, '#d9a441')    # only the stitched edge
```
Works on any lettering with strokes over 1.2 cm. Show at least 1.6x the stitch width of the layer below. Stitch .24-.35.

## 9. Displays
```python
L.seven_seg('11:59:59', pp, 6, '#ff2a12', panel='#0a0505')                      # style='lcd', colour '#171d18', panel '#a8b298' for a wristwatch
lit, ghost = L.seven_seg_shapes('12:00', 6)                                       # the same as vector, for twill, chisel, stencils
L.dot_matrix('NOON\n12:12', pp, .52, '#ffae1a', 'bulb', board='#0c0e0d')         # 'led' | 'flip' (yellow flip discs, no glow)
L.dot_matrix(np.random.rand(20,30), pp, .5, style='bulb')                         # any picture as lamps, 0..1. dots('HI') gives an editable array
L.split_flap('BOLOGNA 1200\nTHE MOON TBA', pp, 3, flip={(0,1):('N',.3),(1,9):('S',.7)}, housing='#0b0c0d',
             color=lambda r,c,ch: '#f5c23d' if c>7 else '#f4efe2')                # flip catches one leaf mid-fall
```
Panel/board/housing `None` = printed straight on the garment; glow then fades softly to nothing. Glow only reads on dark garments: set `glow=0` on light ones. `ghost` = unlit segments (.08-.2) or lamps (0-1). Seven segments cannot write K M V W X.
