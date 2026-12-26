# News from the owner (read now, do NOT commit this file: delete it when read)
After playing the link on their own device the owner wrote:
**"The gameplay is extremely slow and laggy the players uniforms pads motions blackness shape like of detail is horrrific"**

What that means for every helper:
1. **They see the phone picture, not the 1920x1080 one.** Judge every change ALSO at 390x844, tier medium AND low (and with the render scale at 0.6). A detail that only shows at ultra does not exist for the owner.
2. **Blackness**: shaded sides, faces inside helmets, folds of dark cloth, holes at hems and collars, dark flecks. On medium and low no part of a man may sink to black: darkest side of a dark green jersey about (30,44,34) with folds still readable, shadow side of white cloth 150..190, a face behind the cage clearly a face, lower legs and shoes readable against the grass. More contrast is welcome, black is not. (Light helper: hemi .24, environment .42 and fill 0.6 may be too little on medium and low: check.)
3. **Slow**: the picture costs about four times too much for a phone. The lead is rewriting right now how these are computed: `shade.js` (shadow star), the light and paint of the men in `athlete-shader.js`, `athlete-cloth.js`, `athlete-folds.js`, the grass in `field.js`, and `quality.js`. So: no structural and no costly change in those files any more; numbers and colours are fine and will be taken over. Nothing new on medium and low that costs a texture read, a noise or a pass per pixel: put it into the mesh, a baked picture, or high and ultra only.
4. **Motions**: sliding feet, stiff upper bodies, popping between moves show most on a small screen at 30 pictures a second.
5. Commit every step that stands. The lead joins your branches one by one, soon.

## MEASURED SINCE (05:58 UTC): NO `flat` VARYINGS, ANYWHERE
The most likely reason the link crawls on the user's phone is found. Safari on iPhone and Mac (and Chrome on Mac) run
WebGL on Metal, and there every draw call whose program has a `flat` varying has its whole index list rewritten, each
frame; reports go from 60 pictures a second to a few SECONDS per picture. Windows adds a geometry shader for the same
reason. The owner's copy has removed them all. So, in everything you write or have written:
- never write `flat varying` / `flat in` / `flat out`. A value that is the same at the three corners can be a normal varying.
  Whole numbers travel as float and come back with `int(v + .5)`.
- never read a texture with automatic mip levels, `fwidth`, `dFdx` or `dFdy` inside an `if` that differs per pixel: Windows then
  runs every branch for every pixel. Take the derivative before the `if` and use `textureGrad` / `textureLod`.
- no triangle fans, line loops or byte-sized index buffers.
Please repair your own files before your next commit (crowd.js, stadium-boards.js and stadium-bowl.js in the stadium copy still have them).

- **Tools now really show the tier you ask for (since 34c98de).** Until now `setSetting('tier', ...)` changed only the buffers of the picture, the world for Portland against Orlando stayed the one that had been built for the guessed tier (here: low, no shadow map, small turf and crowd). Now the whole world is rebuilt and the call returns a promise; the tools wait for it. So pictures at medium/high/ultra change: judge light and shadows again after taking the newest `wt-merge`.
- `index.html` started by a person now times the machine and warms up all shaders first; `tools/shoot.mjs open()` leaves that out with `?quick`.
- `git merge wt-merge` into your copy when you are at a good place (small conflicts are yours to solve, keep the flat-free lines).
