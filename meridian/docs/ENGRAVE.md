# atelier.engrave: engraving, woodcut, etching, stipple, halftone, guilloche, contour
```python
import sys; sys.path.insert(0,'/tmp/claude-0/s/640746637853/scratchpad/meridian')
from atelier import *; from atelier.engrave import *
```
**Read this first**
- Input `gray`: 1 = light, 0 = dark. Output = an INK mask. Colour it: `ink(mask,'#14161c')`.
- **Dark garment, light ink: pass `invert=True`** (ink then lands where the picture is light). Never just recolour a dark-ink mask: it looks like a negative.
- Sizes are cm / mm / lines per cm. Same call at ppcm 30 and 118 gives the same drawing. Exception: `line_engrave` with an angle field, `woodcut` and `etch` may place single strokes a little differently; judge those once at print scale.
- Light is top-left everywhere. Subject on a transparent ground: always pass `mask=`.
- Print safety: keep `lpcm` 6-9 on garments (max 11). For the brief's 0.25 mm minimum hairline use `min_mm=.25` and `line_mm>=.25`; tips still taper to a point.
- Demos: `demos/engrave_{column,knot,rosette,halftone,sheet}.png`. Sheet order: woodcut, etch, stipple / spiral, drapery, contour / barleycorn, lancet, basket.
- The first call after an install or edit compiles for 10-40 s; after that it is cached.

## 1. Forms: the best engraving (lines wrap a real surface)
`engrave_form(form, ppcm, lpcm=9, along='v'|'u', angle=0, cross=(.50,.76), cross_angle=52, lozenge=False, fade='taper'|'dots', contour_mm=(.25,.75), min_mm=.24, invert=False, curve=1)` -> mask of form.w x form.h cm
```python
m = engrave_form(torus_knot(24), ppcm, 6, along='u', lozenge=True)      # rings round the tube
m = engrave_form(column(20,27), ppcm, 8)
m = engrave_form(rose(24), ppcm, 8, along='u')                          # petals: ALWAYS along='u'
```
| form | notes |
|---|---|
| `sphere(d)` `torus(d,tube=.3)` | latitude lines with 'v' |
| `torus_knot(d,p=2,q=3,tube_r=.17,rot=(rx,ry,rz))` | 'u' = rings, 'v' = lines along the tube |
| `tube(curve_Nx3, radius, w_cm, h_cm, closed=False)` | rope, pipe, snake, 3D script. x right, y DOWN, z to viewer, origin = centre; radius may be an array for tapering |
| `column(w,h,flutes=24,tilt=11,shaft=.6)` | Ionic capital; the shaft runs off the bottom edge, so crop or fade it on purpose |
| `rose(d,petals=40,tilt=34,seed=5,open=1)` | try other seeds; open .7-1.1 |
| `Form(surfaces,w_cm,h_cm,light=,ambient=,cast=,reach_cm=,ao_cm=)` | your own patches: dicts of 2D arrays X,Y,Z,U,V in cm |

- `b = form.render(ppcm)` gives `b.gray b.mask b.height b.u b.v b.id b.normal` to feed everything below. `silhouette(b,(thin,thick) mm)` = swelling contour line, heavier in shadow.
- `cross=()` is a single line set (elegant, light); `(.5,.76)` is full banknote. `lozenge=True` dots the diamonds. `fade='dots'` breaks highlights into dashes then dots. `curve` below 1 = darker, above 1 = lighter.

## 2. Engraving any picture
`line_engrave(gray, direction, lpcm=9, ppcm=40, height=None, bend=1.1, angle=0, cross=(.50,.76), cross_angle=52, lozenge=False, fade='taper', mask=None, invert=False, min_mm=.24, centre=None)`
- `'form'`: parallel lines that bend over a `height` map (cm), or over a guessed relief. Steep relief is limited automatically.
- a number: straight ruling in degrees. `'rings'`, `'rays'`.
- `'spiral'`: the whole picture from ONE unbroken swelling line (lpcm 4-6; put `centre=(x,y)` px on the focal point).
- an angle field: flowing hand lines.
```python
m = line_engrave(g, 'spiral', 5.5, ppcm, invert=True, centre=(900,700))
m = np.maximum(line_engrave(b.gray, dir_from_gradient(b.gray,ppcm), 7, ppcm, mask=b.mask), silhouette(b))
```
Flat pictures lose overlapping edges: add `silhouette(b)` or your own outline, as above.

`medal_lines(height, ppcm, lpcm=11, bend=.9, line_mm=.3)`: coin-plate ruling; straight lines model a relief only by bending. **Superb for lettering** (use a bold face; hairline serifs vanish):
```python
d = np.maximum(sdf(M),0)/ppcm; z = blur((1-np.exp(-d/.35))*.55, .06*ppcm)   # puff a letter mask M, cm
m = medal_lines(z, ppcm, lpcm=9)
```
**Direction fields** (radians, HxW): `dir_from_gradient(gray,ppcm,smooth_cm=.35,across=False)`; `dir_from_form(buf,'u'|'v')`; `dir_from_skeleton(mask,ppcm,across=False)` (runs along letter strokes; across = ribs); `dir_from_curves([Nx2 cm,...],w,h,ppcm)` (combed from your guide strokes); `dir_angle(w,h,deg)`, `dir_turn(f,deg)`, `dir_mix(a,b,t)`, `dir_smooth(f,px)`.
`streamlines(field,ppcm,pitch_cm)` -> list of paths in cm; `strokes(paths,w,h,ppcm,width_mm)` draws paths (Nx2, or Nx3 with width in mm).

**Shading and relief**: `from_height(height_cm, ppcm, mask=None, exaggerate=1, ambient=.16, ao=1, cast=1, bounce=.22)` -> gray. `drapery(w,h,ppcm,folds=7,seed=3,pins=((.16,-.04),(.8,-.06)),depth_cm=1.6)` -> cloth height map (cm).
```python
z = drapery(W,H,ppcm); m = line_engrave(from_height(z,ppcm), 'form', 8, ppcm, height=z)
```

## 3. Cut, scratched, dotted
`woodcut(gray, ppcm, direction=None, pitch_mm=1.9, light=.18, clear=.96, stroke_cm=(1,4.5), chatter=.6, rough_mm=.1, outline=None, mask=None, invert=False)`: black block, tapering gouge cuts. **Needs `outline=`** or forms melt together. pitch 1.5-3 mm; lift dull greys with `g**.8`.
```python
m = woodcut(b.gray**.8, ppcm, dir_from_form(b,'u'), outline=silhouette(b,(.5,1.2)), mask=b.mask)
```
`etch(gray, ppcm, direction=None|deg|field, lpcm=9, levels=(.22,.42,.60,.78), angles=(0,38,-32,74), width_mm=(.22,.42), wobble=1)`: freehand needle hatching. Finish with `np.maximum(m, silhouette(b,(.2,.45)))`.
`stipple(gray, ppcm, dot_mm=(.36,.85), density=1, white=.035, points=False)`: blue-noise dots. `points=True` returns x,y (cm), diameter (mm) for rhinestones, studs, embroidery. Capped at `max_dots=260000`; use bigger dots on big art.
`halftone(gray, ppcm, lpi=25, angle=45, shape='round'|'line'|'diamond'|'wave', wave=(height,length in cells), curve=1)`: true tone. lpi 12-20 graphic, 25-35 chest print, 45+ photo. For 'wave' use angle 0, lpi 10-15. Two inks: use angles 30 degrees apart.

## 4. Guilloche
`rosette(d_cm, ppcm, 'banknote'|'noon'|'lace'|[ring dicts], line_mm=.2, edge_mm=.36, strands=1, rot=0, seed=None)`: square mask, d + 2*margin_cm wide. `seed=7` invents one. 14 cm or larger prints clean; below 10 cm use `strands=.6`. Ring dict keys: see `ROSETTES`. The centre is open for a numeral.
`guilloche_band(path_cm, w, h, ppcm, band_cm=1.2, wave_cm=2.4, strands=12, bulge=0)`: woven border along any path, joins itself. `round_rect(w_cm,h_cm,r_cm,inset)` makes a frame path; keep r at least 1.5 x band.
`spirograph(d_cm, ppcm, teeth=(96,35), pen=.75, repeats=1, spread=.12)`: teeth with few common factors = more petals.
```python
m = guilloche_band(round_rect(20,14,2.2,1), 20*ppcm, 14*ppcm, ppcm)
```
`engine_turn(d_cm, ppcm, 'barleycorn'|'flinque'|'sunburst'|'basket'|'lancet', pitch_mm=1.2, n=48, inner=0, output='height'|'line')`: dial engine-turning. `'lancet'` (nested gothic arches, use n=24) is the brand's own; `inner=.2` gives a blank centre and hides the finest cuts. height is 0..1: multiply by a depth in cm before shading.
```python
h = engine_turn(9, ppcm, 'lancet', n=24, inner=.2); g = from_height(h*.05, ppcm, cast=0)     # or hand h to a metal shader
```

## 5. Contour lines
`mask, paths = contour(field, ppcm, levels=18, line_mm=.32, index_every=5, index_mm=.65, even=.7, smooth_cm=.25, labels=0)`: `labels=2` leaves clean gaps on index lines; each path has `labels=[(x_cm,y_cm,deg,level)]`, always upright.

## Run time (compiled; shared, heavily loaded 4-core machine, so expect faster when idle)
| | 30x40 cm at 40 ppcm | at 118 ppcm |
|---|---|---|
| form.render / engrave_form | 4 / 10 s | 10 / 20 s |
| line_engrave: phase / angle field | 2 / 4 s | 5 / 8 s |
| woodcut, etch, stipple | 2-7 s | 6-9 s |
| halftone, rosette, band | under 1 s | under 1 s |
| engine_turn, contour | 2 s | 3 s |
| from_height, drapery | 1-8 s | 8-10 s |

Peak memory about 2.7 GB for one 30x40 cm print call: run print renders one at a time.
