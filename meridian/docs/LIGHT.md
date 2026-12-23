# atelier.light: the gaffer (everything that glows, for print on cloth)
```python
import sys; sys.path.insert(0,'/tmp/claude-0/s/640746637853/scratchpad/meridian')
from atelier import *; from atelier import light as L
```
**Rules that hold for every function**
- Coordinates in **cm, origin top-left** of the piece (not centred). `ppcm` 30-40 preview, 118 print: same picture, same seeds. Output = straight-alpha image; halos fade to real transparency.
- `fabric='dark'` prints light. `fabric='light'` (cream, white, pastel) prints the same thing in daylight: glow becomes tinted shadow or dye. Never put a dark-fabric render on white cloth.
- `cloth='#5a1220'` = the garment colour. Give it for any mid-tone or coloured garment: light is then added to that exact colour. Default (black) is safe on near-black.
- Leave margin: light is forced to zero at the canvas edge. Keep subjects about `2 x glow_cm` from the edge (3-4 cm for neon) or the halo looks boxed.
- Glow wants dark cloth. On DTG/DTF, long fades below about 8% ink vanish; if a printer needs hard dots, halftone the alpha.
- Demos: `demos/light_*.png`.

## Neon
`neon(paths, w_cm, h_cm, ppcm, color='#ff2d2d', tube_mm=6, glow=1, glow_cm=1.9, core=1, electrodes='outer', standoff_cm=7, lit=True, fabric=, cloth=)`
Real glass tubes: hot core, glass wall, crossings that pass over, ends that turn into the wall, black rubber boots, glass posts with wire ties.
Paths = list of Nx2 polylines, or `dict(pts=, color='#7fd4ff', off=[(3,5)], ends=(True,False))`; `off` = blacked-out lengths in cm, `ends` forces electrodes.
Path makers:
- `tubes_from_font('midnight','Yesteryear',h_cm=7,x=4,y=4)` -> (paths, width_cm). Traces a script to single tubes. **Yesteryear and Pacifico are the best**; KaushanScript breaks its t. `h_cm` = full inked height.
- `tube_text('OPEN TIL NOON', h_cm=1.5, x=0, y=0, track=.2, width=1, slant=0)` -> (paths, width_cm). Hand-bent capitals, figures, `. : - ' / & !`. `track` .35-.5 for small caps.
- `strokes('M0 0C2 4 6 4 8 0', scale=1, dx=2, dy=2)` SVG path data to paths.
```python
p,w=L.tubes_from_font('midnight','Yesteryear',7.4,4,4)
s,_=L.tube_text('OPEN TIL NOON',1.5,6,12.9,track=.42)
art=L.neon(p+[dict(pts=q,color='#7fd4ff',ends=(False,False)) for q in s], w+8,18.4,40,'#ff2f6e',tube_mm=4.6)
```
Ranges: tube 3-8 mm (letter height at least 12x tube); glow_cm 1.2-3; `lit=False` = switched-off milky glass, good on any cloth. Later paths cross over earlier ones.

## Scoreboards and clocks
`led_matrix(src, ppcm, pitch_mm=4, color='#ff4a1a', cols=None, rows=7, font=None, margin=5, housing=False, off=.5, dead=0, bloom=1, gain=1, ...)`
`src` = text, dot array, gray HxW or RGB picture (`cols` = lamps across). Canvas size = lamps x pitch. rows=7 is the classic 5x7 face; rows=16+ with `font='Anton'` for big type. `off` 0 hides unlit lamps, `housing=True` adds the black board (paints a rectangle), `dead` .01-.03 only if wear is the idea.
`L.led_matrix('12:00',40,pitch_mm=5,color='#ff5a14')` | `L.led_matrix(gray_photo,40,3,cols=90)`
`dot_text(text, rows, font)` returns the dot array if you want to edit it.
`seven_segment('11:59', h_cm, ppcm, color='#ff2a12', slant=8, weight=.125, ghost=.5, margin_cm=2.5, ...)` digits, `:` `.` `-` and most letters (no K M Q V W X Z). `ghost=0` hides unlit bars.

## Sunlight through a window
`window_light(window, w_cm, h_cm, ppcm, quad=None, penumbra_mm=(1,8), soft_end='top', color=, edge=, strength=1, old_glass=.6, dust=.5, spill=.15, ...)`
`window` = mask (1 = glass) or RGB stained glass. `quad` = 4 corners (tl,tr,br,bl) in cm; easiest is `cast_quad(cx,cy,w,h,slope=16,lean=0,taper=0)`: slope drops the horizontals to the right (light from top-left = positive), lean tips it like a floor patch.
`lancet_window(w_px, bars=True, lead=1, quarry=.155, glass=None)` double lancet, twelve-lobed roundel, leaded quarries. `glass=['#1b4fd0','#c8161f',...]` gives RGB panes.
```python
g=L.lancet_window(1000)          # keep the SAME w_px for preview and print
art=L.window_light(g,28,36,40,L.cast_quad(14,18,14,27,slope=20))
```
Penumbra far end: 4 crisp, 8 natural, 14 dreamy. Lead lines die if the far penumbra is over about 3x their width; raise `lead` to 1.5 on small prints. On light fabric it prints a gold wash with thin cool shade. Any mask works: blinds, a word, a keyhole.

## Total eclipse
`corona(size_cm, moon_cm, ppcm, color=, tint=, seed=7, streamers=6, reach=1, filaments=1, diamond=None, diamond_size=1, prominences=5, prom_color=, moon='#050507', center=None, ...)`
Streamers follow a solved magnetic field, so every seed is a different, believable sun. `size_cm` = number or (w,h). `moon_cm` = diameter. `diamond=1.5` = diamond ring at half past one. `moon=None` = the disc is bare garment. `fabric='light'` = astronomer's glass-plate negative.
`L.corona((30,34),10,40,diamond=1.5)` | gold: `color='#fff2d2',tint='#ff9a3a',seed=3`
Canvas at least 3x the moon. Good seeds: 7, 3, 11, 21 (big loops). filaments .6-1.4, reach .8-1.3. `prominences=0` for a pure one-colour piece. Slowest function: always preview at 30.

## Thermal camera
`heat_field(mask, ppcm, core_cm=1.6, spread_cm=.35, patch=.35, seed=2)` -> believable temperatures from a silhouette (`core_cm` = about half the thickest part).
`heat_map(field, ppcm, palette='ironbow', isotherms=7, line_mm=.35, line='dark'|'light', halo=.5, sensor_mm=0, lo=.06, alpha=None)`
Palettes: ironbow arctic whitehot gilt glacier infra acid, or your own list of hexes cold to hot. `sensor_mm` 1.5-4 shows the pixel grid. `alpha=1` paints the full rectangle. Works on any cloth.
`L.heat_map(L.heat_field(mask,40),40,'arctic')`. Any 0..1 field works, e.g. a blurred engine drawing.

## Airbrush
`airbrush(mask, ppcm, color, softness_cm=.5, speckle=.6, edge='soft', coverage=1, seed=1)` edge: `soft` freehand; `stencil` crisp edge fading inward; `overspray` paint only outside (stencil lifted off); `under` crisp plus leak. `color` may be an HxWx3 picture.
`airbrush_lines(paths, w_cm, h_cm, ppcm, color, width_cm=.5, speckle=.6, taper=.35)` dagger strokes; dict paths take `width` per point.
`airbrush_fade(w_cm, h_cm, ppcm, [(0,'#ff6a3c'),(.5,'#e0308a'),(1,None)], angle=90, mask=None)` None = bare cloth.
Keep canvas margin at least 3x softness or the mist is cut. Speckle is finer than a preview pixel: judge it on a crop at 118.

## Long exposure
`light_trails(paths, w_cm, h_cm, ppcm, colors, width_mm=1.2, power=1, halo=1, streak=.25, streak_angle=0, taper=.06, edge_cm=2.5, ...)` paths: polylines or `dict(pts=,color=,width=cm scalar/array,power=scalar/array,dash=(period_cm,duty),taper=)`.
`highway(w_cm, h_cm, cars=16, bend=1, horizon=.24, vanish=.6, seed=4)` builds a two-way night road (taillights right, headlights left, indicators blinking).
`L.light_trails(L.highway(32,40),32,40,40)`; `edge_cm=0` for all-over or bleed prints. power 1.3+ burns white. On light fabric headlights print navy.

## Glass
`bokeh(w_cm, h_cm, ppcm, n=70, size_cm=(.25,3.4), colors=, points=None, blades=12, brightness=1, cat_eye=.5, band=(.3,.7), ...)` twelve-blade iris discs; `points=[(x,y,diam,hex),...]` places your own (e.g. a word made of lights). A supporting layer, not a hero.
`lens_flare(w_cm, h_cm, ppcm, src=(6,6), axis=None, color=, size=1, ghosts=6, ghost_level=.5, spikes=12, ring=.4)` one per piece, on something shiny. `ghosts=0, ring=0` = clean star glint. Dark fabric only in practice.

## X-ray
`thickness(mask, ppcm, depth_mm=6, round_mm=None, wall_mm=None)` mm of material from a silhouette: default round, `round_mm=0` flat plate, `wall_mm=1.6` hollow shell.
`xray([(map, density),...], ppcm, exposure=1, blur_mm=.25, scatter=.12, grain_amt=.5, film=0, tones=, fabric=)` densities (with mm maps): flesh .02, bone .08, glass .10, steel .17-.28, gold .8. A plain mask times density .3-.5 = thin sheet metal. Overlaps add up, that is the magic: build objects from many simple parts. If it goes all white, lower exposure.

## Haze
`haze_rays(w_cm, h_cm, ppcm, src=(5,-4), color='#ffb85a', occluder=None, length_cm=None, rays=1, spread=74, aim=64, haze=.5, dust=.5, level=1)` free shafts; aim 90 = straight down, spread = cone width.
With `occluder` (HxW mask, 1 = solid, 0 = hole): light pours through the holes away from `src`. Put `src` slightly above or behind the lettering, 8-25 cm away. `occluder = 1-text_mask`.

## Watch lume
`lume(mask, ppcm, color='#6dffc0', state='dark'|'day', paste='#ece7cf', charge=1, halo_cm=.35, grit=.5, dome_mm=.5)` glowing granular paint, or the same marker as cream paste. Blue: `#5fd8ff`. Use both states for a day/night pair. dome_mm about half the marker width.

## Low level
`emit(E, cloth)` linear HDR light HxWx3 to art; `tint_shadow(E, color)` its light-fabric twin; `lin(hex)`; `soft(a, sigma_px)` fast blur of any size. Compose your own light in linear, add, then `emit` once.

## Time and memory
Measured for 30x40 cm at 118 ppcm (3540x4720 px) on this 4-core machine while it was about 6x overloaded; an idle machine takes roughly half. Preview = same piece at 30-48 ppcm. First call in a new Python adds a few seconds of compile, once.

| function | print, s | preview, s |
|---|---|---|
| corona | 21-28 | 7-14 |
| window_light | 22 | 1-3 |
| led_matrix (45x60 lamps) | 21 | 2 |
| light_trails | 14-17 | 2-4 |
| seven_segment (34x15 cm) | 17 | 0.5 |
| lume | 11 | 0.2 |
| neon | 8-13 | 2-5 |
| airbrush_fade, lens_flare | 6 | 0.5-1.5 |
| heat_field + heat_map | 10 | 0.2 |
| bokeh, xray, airbrush, haze_rays, airbrush_lines | 3-5 | 0.2-1 |

Peak memory at print size: neon 1.3 GB, corona 2.5 GB, light_trails 2.2 GB, window_light 1.7 GB. Render big pieces one at a time.
