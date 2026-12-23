# atelier.three: Blender studio
Photoreal Cycles renders on a transparent ground, returned as normal atelier images (float32 RGBA, straight alpha, sRGB). See `demos/three_materials.png`, `three_objects.png`, `three_lights.png`.

```python
import sys; sys.path.insert(0,'/tmp/claude-0/s/640746637853/scratchpad/meridian')
from atelier import *; from atelier.three import *
def scene():                                   # runs inside a separate Blender process
    solid(outline_xii(10), depth=1.5, bevel=None, profile='chisel', mat='silver')
art = render(scene, 24*ppcm, 20*ppcm)          # 24 x 20 cm of cut silver
place(canvas, art, cx, cy)
```
**Space:** X right, Y up, Z towards the viewer. Lay things out like paper art that has depth. The camera frames whatever you build (fills 92% of the canvas), and the lights scale with it, so scene units are free. Keep objects around 5-10 units.

## render
`render(scene, w, h, samples=None, cam='front', lights='product', look='studio', exposure=0, floor=None, fit=.92, args=None, clear_glass=False, max_mp=3.2, bg=None, cache=True, verbose=False)`
- `scene`: a function (may use its own globals, helper functions, numpy, `math`, `bpy`), or a string of code. `args=dict(...)` is passed to it: use it for colourways.
- `cam`: `'front' 'hero' 'low' 'top' 'side' 'lay'` or `dict(az=-24, el=16, roll=0, lens=135, zoom=1, dx=0, dy=0)`. `lens=50` for drama. dx/dy slide the subject (share of the frame). `fstop=2.8, focus=0` adds depth blur.
- `lights`: `'product'` (default: big softboxes, black gaps, bright top-left), `'rim'` (dark front, lit sides), `'noir'` (one source, crushed), `'noon'` (warm sun, cool shade, one shaft of light). Tune any part: `dict(preset='product', key=1.5, right='#ff6a3c', low=0)`: a number multiplies, a hex tints, 0 removes. Panels: key left top right rim low backl backr (noon also sky, bounce). Also `front=`, `strength=`, `shaft=dict(angle=24, width=.22, pos=0, color='#ffe2a8')` (pos -1..1, works on every preset).
- `floor`: `'floor'` = soft shadow under upright things; `'wall'` = contact shadow behind things lying on the cloth. The shadow is black with alpha, so it only shows on mid and light garments.
- `look`: `'studio' 'soft' 'standard' 'noir'`. look, exposure and bg are applied after the cache: instant.
- `clear_glass=True`: garment colour shows through glass and gems. Default keeps them solid.
- **Cache:** same call = instant. Any argument or scene change re-renders. `clear_cache()` empties it.
- **Print size:** above `max_mp` megapixels it renders at max_mp and enlarges with a sharpened Lanczos; at 3.2 the join is invisible on metal. Raise to 6-8 for a hero piece with fine engraving (time grows in step).

## Building
Outlines are shapely shapes, so `.union() .difference() .buffer()` all work: `outline_svg(d)`, `outline_text('Noon','PirataOne-400',10)`, `outline_xii(10)` (our own XII, no font), `blade()`, `lancet(w,h)`, `ngon(r,12)`, `disc(r,x,y)`, `strip(points,width)`, `spin(shape,n)`.
- `solid(shape, depth, bevel, profile='round'|'chamfer'|'cove'|'ogee'|'chisel', slope=.55, mat, floor_mat, rings)`: the workhorse. `profile='chisel', bevel=None` = facets meeting in a ridge (best thing here). Rimmed letter with an enamel field:
  `solid(outline_text('XII','GrenzeGotisch-700',10), 1.4, rings=[(0,0),(.10,.12),(.26,.12),(.32,-.14)], mat='antique', floor_mat=('enamel',dict(color='#0b3d2e')))`; rings = (inset, height) from the outline.
- `from_svg_path(d, depth, bevel, segments, size=10)`, `from_text(s, font, size, depth, bevel)`: same thing in one call, centred.
- `tube(path, radius, closed=False)` (radius may be an array), `lathe([(r,y),...], smooth=False)` upright, `turned([(r,z),...])` facing you, `sphere(r)`, `box(w,h,d,bevel)`, `surface(points)`, `cut(obj, tool)` boolean, `smooth_path(pts,n)`, `helix_arc(n,r,a0,a1)`.
- `put(obj, x,y,z, rx,ry,rz, s)`, `group(a,b)`, `clone(obj)`.
- `chain(path, 'curb'|'cable'|'rope'|'ball', wire=.3, closed=False, up=(0,0,1))`: real interlocked links along any path. wire = wire radius; rope wants about a third of that (.09).
- `inflate(shape, puff=1, detail=90, mat='mylar', size=10)`: foil balloon from a cloth simulation (+8-20 s). Use FAT letters; thin serifs become strings. mat can be a coloured foil: `('mylar', dict(color='#d4142a'))`.

## Ready objects
Watch: `watch_head(r, dial_color, metal, hands, h, m, sec, inlay)`, `movement(explode=0..1)`, `gear(teeth, module, spokes, pinion=)`, `bridge(shape, holes=)`, `balance(r)`, `jewel(r)`, `screw(r, angle, mat='blued', shank=0)`, `crown_wheel(r)`, `bezel12(r)`, `cathedral_hands(r, h, m, sec, mat, lume=)`, `dial(r, color, metal)`. Twelve-sided and nameless by design; never make the bezel an `ngon(r, 8)`.
Others: `key(l, gem='ruby')`, `padlock(open=0..1)`, `rose(r, petals=27, open=.8)`, `leaf()`, `column(h, r)`, `trophy(h)`, `die(size, up, front)`, `zipper(l, open)`, `buckle(w, h)`.
```python
render(lambda: movement(explode=1), 1000, 1250, cam=dict(el=-58, roll=-12))      # exploded calibre rising up the back
render(lambda: chain(helix_arc(300,5,205,-25), 'curb', wire=.42), 1200, 950)      # heavy chain in an arc
render(lambda: inflate(outline_text('M','Unbounded-900',10), detail=100), 1100, 1000)
render(lambda: put(key(10), rz=-38), 1000, 1200)
render(lambda: rose(3, mat='antique'), 900, 900, lights='rim')
def pair(): put(die(2.2),-1.4,0,0,0,25); put(die(2.2,3,5,mat=('gem',dict(color='#c00418')),pip=('enamel',dict(color='#ffffff'))),1.5,0,.6,0,-20)
render(pair, 900, 700, cam='hero', floor='floor')
def chrome_word(c='#8f1220'): solid(outline_text('NOON','DelaGothicOne-400',10),1.2,.3,mat='chrome'); put(solid(disc(3.2),.4,.1,mat=('enamel',dict(color=c))),0,0,-1)
colourways = [render(chrome_word, 900, 700, args=dict(c=c)) for c in ('#8f1220','#0b3d2e')]
```

## Materials
Name, or `('name', dict(...))`. silver, antique (dark recesses: `dark=1, reach=.1`), oxide, chrome (perfect mirror), mylar, steel/brushed (`angle`), gunmetal, gold, antique_gold, brushed_gold, rosegold, whitegold, brass, blued, geneva (`angle, width`), perlage (`size`), sunray, snailed, enamel, ruby, sapphire, emerald, gem (`color`), glass, frosted, resin, leather, velvet, twill, canvas, marble, black_marble (`vein`), petal, matte, glow (`strength`). Most take `color` and `rough`; `mat('silver')` also takes `hand` (0 = dead flat, 2 = visibly hand-worked).

## Time
CPU seconds, divide by the free cores (4 idle cores: divide by about 4; when other jobs run, it can take minutes).
@@TIMES@@
Draft with `render(scene, 500, 500, 16)`.

## Gotchas
- Mirrors show the room, not the light: a big FLAT polished face is one plain tone. Break it up (chisel, bevels, geneva, brushed) or tilt it 2-3 degrees with `put(rx=, ry=)`.
- `'rim'` and `'noir'` go near black on purpose: use them on light or coloured garments, or raise `exposure=.7`. On black cloth use product or noon.
- Dark objects (leather, blued steel, black marble) vanish on black garments; give them a metal edge.
- Bevel wider than half the thinnest stroke eats the stroke. Scale is per scene: check stem width against `bevel`.
- Texture and AO size follow the size of the whole scene, so a part looks slightly different alone than in a group.
- Glass, gems and balloons cost the most. Many copies: `clone()`.
- Legal: `cathedral_hands` is deliberately a long lancet; do not shorten it into a round three-spoke hand.
