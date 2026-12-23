# atelier.metal: silversmith, stone setter, chain maker, dial maker

`from atelier import *; from atelier import metal as M`

Every function returns a float32 RGBA image on a transparent ground: put it on the garment with `over(canvas, img, x, y)`. One key light, top-left, everywhere. **Sizes are millimetres** (except names ending `_cm` and the chain path, in cm) and every call takes `ppcm`, so the same call makes the preview and the print file. Look at the demos first: `demos/metal_*.png`.

**Metals:** `sterling gold rose_gold brass gunmetal blackened tarnished`, or any hex (`metal='#16357f'` = blued steel). Gold and 23N colourways: pair gold with ink, bone or oxblood, never with green (reads as someone else's watch).
**Studios (`env`)**: `studio` (default, high-contrast product shot), `church` (warm candle and lancet windows, wonderful with gold), `sunset` (coloured horizon chrome; loud, use on big smooth shapes).

## silver: cast metal from any mask
`silver(mask, ppcm, bevel_mm=2, profile='round', env='studio', finish='polished', metal='sterling', tint=None, height=None, relief_scale=1, engrave=None, engrave_mm=.3, oxide=.8, scratches=.35, wobble=1, sweep=.45, grain_deg=0, shadow=.6, seed=0)`
```python
m = path_mask(d, 12*ppcm, 10*ppcm, (0,0,120,100))
over(canvas, M.silver(m, ppcm, bevel_mm=4, profile='round'), x, y)
```
- `profile`: **round** liquid cast (best default) / **pillow** softer, puffier / **chisel** knife-cut ridges; set bevel_mm to at least half the stroke width to get a full V-ridge / **flat** polished plate with a crisp edge, use it under engraving.
- `bevel_mm`: about 1/3 of the main stroke width. 2-3 for 7 cm lettering, 4-6 for a 25-30 cm back piece.
- `finish`: `polished`, `brushed` (`grain_deg` sets direction; best with flat), `hammered` (needs areas wider than about 15 mm), `antiqued` (worn, black in the recesses).
- `engrave`: mask of lines (1 = cut), `engrave_mm` depth .2-.4. Lines at least 0.35 mm wide; keep them 2 mm inside the edge. Grooves are blackened; `oxide=0` leaves them bright.
- `sweep` (.2-.7) how much the reflection travels across the piece. `wobble=0` = machined, 1 = hand-finished. `scratches` 0-1.
- **Stacked castings:** build a height map in mm with `relief(mask, ppcm, bevel_mm, profile)`, combine with `np.maximum` / `+`, then `silver(outline, ppcm, height=h, finish='antiqued')`. Inside corners oxidise by themselves.

## rhinestones: hot-fix crystals, ray-traced one by one
`rhinestones(mask, ppcm, ss=10, gap_mm=.35, colors='#fff', weights=None, layout_='contour', cut='hotfix', tilt=3, sparkle=1, aurora=0, shadow=.55, points=None, seed=0)`
```python
M.rhinestones(m, ppcm, ss=10, colors=['#ffffff','#ffd27a'], weights=[3,1])
M.rhinestones(m, ppcm, ss=6, colors=photo)          # HxWx3 image, same size as mask: a picture in stones
```
- `ss`: int = trade size (5 6 8 10 12 16 20 30 34 40 = 1.8-8.5 mm), float = mm.
- `layout_`: `contour` rows follow the edge (default, the professional look), `hex` honeycomb for big fields, `rows` straight.
- `aurora` 0-.6 rainbow coating. `cut`: hotfix, brilliant, rose, emerald, baguette. For one hero stone pass `points=[(x_px,y_px)]` and a big float `ss`.
- Gotcha: choose the stone from the stroke. Width of 1 stone, 2 stones + gap, or 3 stones + gaps gives clean rows; 1.5 stones gives a compromise. Very thin serifs are skipped, so use plain, even-weight letters.

## pave: diamond-set metal
`pave(mask, ppcm, stone_mm=1.5, gap_mm=.12, metal='sterling', colors='#fff', weights=None, rim_mm=.9, prong_mm=.42, millgrain=False, layout_='contour', ...)`
`M.pave(m, ppcm, 1.9, metal='gold')`. Rim, blackened bed, beads in every gap, graduated stones into the points. Strokes should be at least `2*rim_mm + 1.5*stone_mm`. Back piece: stone_mm 2.5-4, rim_mm 1.5-2.

## chain: real interlocking links along a path
`chain(path_cm, w_px, h_px, ppcm, link='curb', size_mm=8, metal='sterling', closed=False, iced=False, stones='#fff', shadow=.7, ...)`
```python
M.chain([(3,2),(9,14),(15,17),(21,14),(27,2)], W, H, ppcm, 'curb', 11, metal='gold', iced=True)
```
- `link`: `curb` (Cuban, diamond-cut), `figaro`, `cable`, `rope`, `ball`. `size_mm` = chain width; 5-15 is wearable, 20-40 is a graphic.
- Path is in cm on a w_px x h_px canvas; corners are rounded. Keep the bend radius above 2x size_mm. Run the path off the canvas to bleed it. `closed=True` for loops. `iced` works on curb and figaro, from about 8 mm up.

## studs: rivets, studs, screws
`studs(points, w_px, h_px, ppcm, kind='dome', size_mm=6, metal='sterling', angle=None, ...)`
```python
pts = M.layout_path([(1,1),(20,1)], ppcm, 9)          # along a line (cm), 9 mm pitch
pts = M.layout(mask, ppcm, 8, 'contour', size_mm=7)    # inside a shape
M.studs(pts, W, H, ppcm, 'pyramid', 7)
```
`kind`: dome, pyramid, cone, dodeca (twelve-sided, ours), rivet, `screw` (slotted), `lancet` (Meridian three-notch head). Screws stop at random angles; pass `angle=` to line them up. There is no hex screw on purpose. Hundreds of heads: a few seconds.

## cabochon: domed stone in a bezel
`cabochon(mask, ppcm, stone='ruby', dome_mm=4, metal='sterling', bezel_mm=1.4, star=False, ...)`
`stone`: ruby sapphire emerald amber amethyst moonstone onyx turquoise, or a hex. `dome_mm` about 1/3-1/2 of the half-width. `star=True` six-ray star. Any smooth mask works (lancet, drop, dodecagon). `bezel_mm=0` = loose stone, or a gel/enamel letter.

## foil: hot-stamped crumpled leaf
`foil(mask, ppcm, metal='gold', crinkle=1, wear=.25, tint=None, seed=0)`. crinkle .5 calm, 1.3 wild. wear 0 = perfect, .6 = the weave showing through. No shadow: it is flat on the cloth.

## dial: sterile Meridian watch face
`dial(diam_cm, ppcm, pattern='flinque', metal='sterling', color=None, pitch_mm=None, bezel='dodecagon', bezel_metal=None, markers='lancet', hands=(12,0), hand_metal=None, ...)`
```python
M.dial(22, ppcm, 'sunray', color='#1f5b8f', hands=(12,0))
```
- `pattern`: flinque (12-lobe waves), barley, clous, sunray, noon (rays thrown from twelve o'clock, our own). Image is square, 1.12 x diam_cm wide.
- `color` = translucent enamel over the engraving; mid-tones work, near-blacks hide the engraving. Without a colour the hands default to blued steel.
- Keep it legal: twelve sides only, no screws on the bezel, no name on the dial, no clous + eight-sided anything.
- `guilloche(w_px, h_px, ppcm, pattern, pitch_mm)` returns the pattern as a height map in mm: add it to `relief()` for engine-turned lockets and buttons (see `demos/metal_pendant.png`).

## Run time
Measured on this 4-core box while it was heavily loaded (load average 20+), wall clock with CPU seconds in brackets. Expect less on an idle machine. The first call after the module changes also compiles for 20-30 s.

| full 30x40 cm piece | preview ppcm 30 | print ppcm 118 | peak memory |
|---|---|---|---|
| silver polished | 7 s (5) | 10 s (7) | 1.3 GB |
| silver antiqued + tarnished | 10 s (5) | 28 s (11) | 1.5 GB |
| rhinestones ss16 | 6 s (5) | 16 s (14) | 1.1 GB |
| pave 2.5 mm | 12 s (12) | 29 s (25) | 2.4 GB |
| chain, iced, 12 mm, 72 cm | 5 s (2) | 12 s (8) | 1.9 GB |
| foil | 4 s (3) | 25 s (12) | 2.7 GB |
| dial, 25 cm | 20 s (11) | 49 s (21) | 2.6 GB |
| cabochon, 13 cm | 4 s (2) | 3 s (2) | 1.2 GB |

Pieces under 10 cm: about a second. Small previews are drawn at 78+ px/cm inside and reduced, so they match print.

## Gotchas
- Leave 2-3 x bevel_mm of empty margin round the mask, or the shadow is cut at the canvas edge.
- The soft shadow is part of the alpha. For DTF or screen print on dark cloth, or to add your own, pass `shadow=0`.
- Silver on white or pale grey cloth: use `finish='antiqued'` or `profile='flat'` for a darker edge, and keep the shadow.
- Do not recolour the output with multiply; pass `metal='#hex'` and the highlights stay white.
- Same `seed` = same piece at every resolution. Rhinestone and stud positions can shift by a stone between preview and print where a stroke is a borderline width; for a locked layout compute `pts` once at print scale and rescale them (`pts[:, :2] *= ppcm_new/118`) into `points=`.
