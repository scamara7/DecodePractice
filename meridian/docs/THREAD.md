# atelier.thread: embroidery, patches, knit
`from atelier.core import *; from atelier import thread as T`

Every stitch is a real 3-D thread, lit top-left. All functions return an RGBA the size of the canvas, with real alpha at thread ends and a soft contact shadow already in the alpha. Do NOT add drop shadows; just `over()` the layers.
**Units:** `w, h` = pixels (as in core). Paths and `size_cm` = CENTIMETRES from the canvas top-left. Everything ending `_mm` = millimetres. Always pass `ppcm`. Same call at 30 and 118 ppcm gives the same look.
**Colour:** a hex, or (satin, tatami, chenille, running_stitch, zigzag) an HxWx3/4 image the same size as the mask: each stitch takes one colour from it, so a gradient or photo becomes thread painting.
**Materials:** `rayon` (shiny) `metallic` (silver/gold lurex) `cotton` (matte) `wool`. Demos: `demos/thread_satin, _patch, _letters, _knit, _counted.png`.

## Embroidery
**`satin(mask, color, ppcm, flow='auto', thread_mm=.4, sheen=1, raise_mm=.8, max_mm=9, density=1, material='rayon', fallback=0, smooth=1, seed=1)`**: letters, outlines, monograms, rays. `'auto'` turns the stitches across every stroke like a digitiser; a number is one fixed angle in degrees (0 horizontal, + clockwise); an HxW array of degrees is your own flow field.
```python
gold = T.satin(mask, '#e0b050', ppcm)
silver = T.satin(mask, '#cfd3da', ppcm, material='metallic')
rays = T.satin(ray_mask, gradient_rgb, ppcm, flow=np.degrees(np.arctan2(Y, X)))   # colour image + flow field
```
thread .3-.5 (1.0 = chunky hand floss); sheen .4-1.3; raise 1.2-1.8 = 3-D puff; smooth 1-3 calms the turns.
Gotchas: best on strokes 1-10 mm wide. Wider strokes split into staggered stitches (raise `max_mm` for long floats). Strokes under 0.8 mm become a single cord. Black/white thread needs garment contrast. `fallback` = angle where a shape has no direction (circles).

**`tatami(mask, color, ppcm, flow=20, thread_mm=.4, stitch_mm=3.6, brick=.25, sheen=.8, raise_mm=.28)`**: flat brick fill for areas over 1 cm. Put a satin outline on top: `over(T.tatami(m,...), T.satin(outline(m, 0, .24*ppcm), ...))`. Neighbouring shapes with different `flow` catch light differently; use that for facets.

**`running_stitch(path, color, w, h, ppcm, stitch_mm=3.2, gap_mm=1.4, thread_mm=.55, strands=2, material='cotton', wander=1, mask=None)`**: hand stitch with needle holes. `path` = SVG d-string in cm, an (N,2) array in cm, or a list of them. wander 0 = machine, 2 = shaky hand.
```python
T.running_stitch('M1 2 C3 0 5 4 8 2', '#f2e9d2', W, H, ppcm)
T.running_stitch(T.contour_paths(mask, ppcm, inset_mm=3), '#c33', W, H, ppcm)   # inside an edge; negative inset = outside
```
**`contour_paths(mask, ppcm, inset_mm=0, smooth_mm=.4)`** -> closed paths in cm.
**`zigzag(path, color, w, h, ppcm, width_mm=3, pitch_mm=1.6, thread_mm=.45)`**: pitch 1.6-2.5 open zigzag, .38-.45 dense satin cord.
**`sashiko(w, h, ppcm, color, pattern='rings', size_cm=3, mask=None, stitch_mm=4, gap_mm=2, thread_mm=.95)`**: all-over `rings | waves | hemp | hex`. size 2-6. `mask` clips by whole stitch.

## Cloth and patches
**`twill(mask, color, ppcm, color2=None, yarn_mm=.42, kind='twill', fray_mm=0)`**: kind `twill | denim | herringbone | plain`; color2 = cross yarn; fray_mm 2-6 = raw fringed edge (keep that much canvas free). yarn .3 fine, .6 denim, 1+ canvas.
**`felt(mask, color, ppcm, thickness_mm=1.4, fuzz=1)`**: pressed wool, slightly hairy edge.
**`merrow_border(mask, color, ppcm, width_mm=3.6, thread_mm=.62, sheen=.6)`**: overlocked rim sitting on the mask edge (~30 % outside it). Round corners read better than spikes.
**`patch(mask, ppcm, base='twill', base_color, art=[rgba,...], border='#e8c36a', border_mm=3.6, lift_mm=1.2, shadow=.75)`**: base `'twill' | 'felt' |` your own RGBA; `border=None` for a cut edge. Leave 0.6 cm of empty canvas round the mask.
```python
p = T.patch(M, ppcm, 'twill', '#18324a', [T.satin(xii, '#e9dcc0', ppcm)], '#c99a3b')
```
**`tackle_twill(mask, color, edge, ppcm, width_mm=2.8, pitch_mm=.42)`**: jersey letters. Needs strokes over ~2.5x width_mm (else lower width_mm).
**`chenille(mask, color, ppcm, yarn_mm=1.05, loop_mm=1.7, pile_mm=2.6, edge_row=True)`**: varsity pile. Strokes of 8 mm+ look best; under 4 mm it is just the chain row. Classic varsity:
```python
over(T.felt(grow(m, .38*ppcm), '#101a33', ppcm), T.chenille(m, '#f3ead2', ppcm))
```

## Counted work and knit
`grid` = 2-D int array (-1 = empty) + palette of hexes, or a small RGB(A) pixel image (one pixel = one stitch; palette optional = snap to those yarns). Output size comes from the grid. Draw the pixel art by hand or threshold a big mask; check stems are 2+ cells.
**`cross_stitch(grid, palette, cell_mm=2, ppcm=40, stitch='cross'|'tent', canvas='#e9dfc6', fill=1, material='wool')`**: needlepoint. cell 1.5-3.5 (3+ to see the X from arm's length). `canvas=None` stitches straight onto the garment with transparent empty cells. material='cotton' for crisp floss.
**`intarsia(grid, palette, stitch_w_mm=4, stitch_h_mm=3.2, ppcm=40)`**: stockinette V per cell. Cells are wider than tall: squash artwork by w/h first. Fine knit 2-2.5, chunky 5-7.
**`cable_knit(w, h, color, ppcm, chart='aran', stitch_mm=5, relief=1, margin='seed')`**: full rectangle; `knock()` to a mask. Charts: `aran honey braid rope classic`, or write one (numbers = stitches; the chart is centred and the sides filled with seed/purl):
```python
T.cable_knit(W, H, '#efe6d2', ppcm, 'seed 4, purl 1, rope 6, purl 1, honey 16, purl 1, rope 6 R, purl 1, seed 4', stitch_mm=5)
```
Items: `rope N [R]` (N 4-10), `braid N` (6,9,12), `honey N` (multiples of 8), `diamond N` (11-17), `seed N`, `purl N`, `knit N`. `R` mirrors the twist: always pair left and right.
Colour gotcha: black yarn hides cables; use #2a2a2e or lighter for "black".
**`rib(w, h, color, ppcm, knit=2, purl=2, stitch_mm=2.6, stripes=[(y0_cm, y1_cm, hex)])`**: cuffs, hems, collars. Ribs run vertically; `np.rot90` would break the light, so draw it upright.

## Gotchas
- NEVER rotate, mirror or enlarge a finished piece: the light turns and threads scale. Rotate the mask, then stitch.
- Metallic and white satin need a dark garment to glow. Real thread shades about 10 % darker than its hex in the hollows.
- First call after an install compiles for 5-40 s once, then is cached.

## Run time (measured CPU seconds; on the shared, busy machine wall time was 1.3-2.5x this)
| | ~8 cm piece, 30-90 ppcm | 30x40 cm at 118 ppcm |
|---|---|---|
| satin, merrow, felt, running | 0.5-1 | 4-5 |
| chenille | 1-2 | 8 |
| twill, tatami, sashiko | 1-2 | 12-16 |
| intarsia, rib | 1-3 | 13-14 |
| cable, cross_stitch, patch | 2-5 | 19-20 |
Peak memory at print size 1.1-2.4 GB. Run big ones one at a time.
