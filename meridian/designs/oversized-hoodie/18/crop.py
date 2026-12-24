"""print-scale look without the full canvas: crop.py lat x0 y0 w h out (54 px/cm, front layers)"""
import sys; import art as A; from atelier import *
lat,x0,y0,w,h=sys.argv[1],*map(float,sys.argv[2:6]); c=next(c for c in A.META['colors'] if c['lat']==lat); P=A.PR; s=(slice(int(y0*P),int((y0+h)*P)),slice(int((x0-A.X0)*P),int((x0-A.X0+w)*P))); im=solid(int(w*P),int(h*P),c['garment'])
for n,k,o in (('coffee','coffee',c['ck']),('ink_a','a',1),('ink_b','b',1),('you','you',1),('pencil','pencil',1)): m=A.layer(n)[s].astype(np.float32)/255; im=over(im,ink(m*o,c[k]))
save(sys.argv[6],im)
