"""print-scale look at the receipt alone, light on memory: crop.py lat pp x0 y0 x1 y1 out"""
import sys; import art as A; from atelier import *
lat,pp,x0,y0,x1,y1,o=sys.argv[1],float(sys.argv[2]),*map(float,sys.argv[3:7]),sys.argv[7]; c=next(c for c in A.META['colors'] if c['lat']==lat); r=A.receipt(c,pp); a=lambda v,b:int((v-b)*pp)
save(o,on(r[a(y0,A.Y0):a(y1,A.Y0),a(x0,A.X0+A.DX):a(x1,A.X0+A.DX)],c['garment']))
