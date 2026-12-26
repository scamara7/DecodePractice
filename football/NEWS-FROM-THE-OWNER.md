# News from the owner (read now, do NOT commit this file: delete it when read)
After playing the link on their own device the owner wrote:
**"The gameplay is extremely slow and laggy the players uniforms pads motions blackness shape like of detail is horrrific"**

What that means for every helper:
1. **They see the phone picture, not the 1920x1080 one.** Judge every change ALSO at 390x844, tier medium AND low (and with the render scale at 0.6). A detail that only shows at ultra does not exist for the owner.
2. **Blackness**: shaded sides, faces inside helmets, folds of dark cloth, holes at hems and collars, dark flecks. On medium and low no part of a man may sink to black: darkest side of a dark green jersey about (30,44,34) with folds still readable, shadow side of white cloth 150..190, a face behind the cage clearly a face, lower legs and shoes readable against the grass. More contrast is welcome, black is not. (Light helper: hemi .24, environment .42 and fill 0.6 may be too little on medium and low: check.)
3. **Slow**: the picture costs about four times too much for a phone. The lead is rewriting right now how these are computed: `shade.js` (shadow star), the light and paint of the men in `athlete-shader.js`, `athlete-cloth.js`, `athlete-folds.js`, the grass in `field.js`, and `quality.js`. So: no structural and no costly change in those files any more; numbers and colours are fine and will be taken over. Nothing new on medium and low that costs a texture read, a noise or a pass per pixel: put it into the mesh, a baked picture, or high and ultra only.
4. **Motions**: sliding feet, stiff upper bodies, popping between moves show most on a small screen at 30 pictures a second.
5. Commit every step that stands. The lead joins your branches one by one, soon.
