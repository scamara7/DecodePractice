# atelier.core quick reference
`import sys; sys.path.insert(0,'/tmp/claude-0/s/640746637853/scratchpad/meridian'); from atelier import *`
Image = float32 HxWx4 straight alpha sRGB 0..1. Mask = float32 HxW 0..1. Sizes in cm, resolution `ppcm` px/cm.
- colour: hex2rgb rgb2hex mix(a,b,t) ramp(t,stops)
- layers: blank(w,h) solid(w,h,hex) ink(mask,hex) tone(gray,stops,alpha) over(dst,src,x,y,opacity,mode) place(canvas,art,cx,cy,w=,rot=) shadow() knock()
- masks: blur sdf grow(mask,r) outline(mask,inner,outer) smoothstep
- vector: svg(src,w,h) svg_mask() path_mask(d,w,h,viewbox,stroke) (resvg; 0.1 s)
- fields: grid(w,h,ppcm) noise(w,h,scale,seed,octaves) grain() warp(img,mapx,mapy) resize rotate
- io: save(path,img,ppcm) load(path) on(img,bg) contact([imgs],cols,bg)
