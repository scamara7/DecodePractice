import sys; sys.path[:0]=[(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()),'.']
import art as a, numpy as np, cv2; from atelier import *
p,x0,y0,x1,y1,q,lats,out=sys.argv[1],*map(float,sys.argv[2:7]),sys.argv[7],sys.argv[8]; M=a._mail(); W=M.window(p,x0,y0,x1,y1,q); r=[]
M.passes=lambda *_:W
import types
for l in lats.split(','):
    c=next(k for k in a.META['colors'] if k['lat']==l); a.OFF=(x0,y0); h,w=W[0].shape; a.st=types.SimpleNamespace(size=lambda *_:(w,h)); im=a.art(p,c,q); r.append(on(im,c['garment']))
save(out,np.hstack(r))
