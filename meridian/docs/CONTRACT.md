# How to build one design
Folder: `designs/<garment>/<hour>/` (hour = 06, 12, 18, 00). You own that folder only. Do not edit shared files (`atelier/`, `studio.py`, `mock.py`, `garments/`, other designs): other people are using them right now. If a shared tool is broken, work around it in your folder and say so in your report.

## art.py
```python
import sys; sys.path.insert(0,'/tmp/claude-0/s/640746637853/scratchpad/meridian')
from atelier import *                      # core drawing
from atelier import brand, lettering as L, light as Lt, thread as T, ornament as O     # what you need; also engrave, metal, ink, three
import studio as st
G='oversized-tee'
META=dict(id='oversized-tee-12', garment=G, hour='12', name='Grand Complication',
  line='One sentence a customer repeats to a friend. Max 110 characters.',
  story='Two or three plain sentences: what it is, where it comes from, the detail you find on the third look.',
  technique='How it is made in real life: e.g. 7-colour water-based screen print, one metallic; or satin stitch on twill.',
  print='Placement in cm: e.g. back, 50 x 50 cm, top edge 9 cm below collar; front 5 cm at centre chest.',
  colors=[ # exactly five, in this order. name = two or three real words. swatch = [main ink hexes, 2-4]
    dict(lat='66N', name='Pack Ice',  garment='#dfe5e6', swatch=['#1c2b45','#8fb3c4'], ...your own inks...),
    dict(lat='23N', name=..., garment=..., trim='#hex or omit', ...), dict(lat='0',...), dict(lat='23S',...), dict(lat='66S',...)])
def art(panel, c, pp):                     # called for every panel, colorway and resolution
    cv = st.canvas(G, panel, pp)           # transparent float32 RGBA, the size of that panel at pp pixels per cm
    I = st.spec(G)['landmarks'][panel]     # numbers in cm (docs/GARMENTS.md)
    if panel == 'back': return place(cv, img, I['centre_x']*pp, 34*pp)
    return None                            # nothing on this panel
```
- **Everything scales with `pp`.** The same function runs at pp 10-16 for previews, 24-30 for the catalogue and 60-118 for print files. No fixed pixel sizes. Seed all randomness so every resolution shows the same drawing.
- Return transparent art. The garment colour comes from META (`garment`, optional `trim` for ribs and collar, `zones` {'sleeves':hex,'yoke':hex,'pocket':hex,'collar':hex,'placket':hex,'waistband':hex,'cuffs':hex}, `cord`, `button`, `inside`). `sheen` (default .55 = matte cotton; 1.2-1.6 = satin; .3 = brushed fleece) sets how the cloth itself shines in the photo. Do not paint the garment colour into the art.
- `cv2.putText` is forbidden in art. Lettering comes from `fonts/` or your own drawing.
- Speed: `art()` at pp 14 must take under about 20 s per colorway; at pp 80 under 5 minutes and 3 GB. Build geometry once and cache it (`functools.lru_cache`, or .npz/.png in your folder's `cache/`), then recolour. If something is naturally heavy (3D render), render neutral passes (light, mask, depth) once at print size, cache them, and colour them per latitude.

## Look at it, a lot
```
python3 studio.py flat <garment>/<hour> [lat] --pp 24 --guides    artwork on the pattern with a 10 cm grid
python3 studio.py preview <garment>/<hour> [lat ...]              on the real garment, five colorways (or just the ones you name, larger)
python3 studio.py crop <garment>/<hour> back 30 20 45 35 0 --pp 80   print-scale detail of any 15 cm square
python3 studio.py check <garment>/<hour>                          must say PASS
```
Then open the PNG with the Read tool. If a garment photo is not ready yet the preview falls back to the flat pattern; try again later.
The machine is shared by several people: keep commands short (under a minute), one heavy job at a time, `OMP_NUM_THREADS=1`.

## Done means
1. You have looked at the design on the garment in all five colorways and at three print-scale crops, and fixed what you saw. Expect 4-8 rounds.
2. Reads in two seconds at phone-thumbnail size, and rewards you at 20 cm.
3. Contrast is strong in every colorway. Light garments are redrawn for light cloth, not just recoloured: glows, silver and lume that need darkness get a different, equally good solution.
4. Every word is spelled right and deliberate. Every fact (flags, city order, Latin, anatomy) is right.
5. `check` says PASS, no leftover debug art, no missing panels, `preview.png` in the folder is the final one.
6. `notes.md` in the folder: 5 lines max: what to look at, what you would still improve, anything a printer must know.
