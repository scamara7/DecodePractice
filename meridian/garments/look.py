"""python3 garments/look.py out.png gid[:hex] ...  composed photos, front + back, no artwork"""
import sys; sys.path.insert(0,'.'); import numpy as np, mock, cv2
rows=[]
for a in sys.argv[2:]:
    g,_,c=a.partition(':')
    for v in ('front','back'):
        im=mock.Shot(g,v).compose({}, '#'+(c or 'c9c5bb'), sheen=.55); bg=np.array([.80,.815,.80],np.float32); im=im[...,:3]*im[...,3:]+bg*(1-im[...,3:]); rows.append(im)
h=max(r.shape[0] for r in rows); rows=[np.pad(r,((0,h-r.shape[0]),(0,0),(0,0)),constant_values=.8) for r in rows]
cv2.imwrite(sys.argv[1],(np.clip(np.hstack(rows),0,1)*255).astype(np.uint8)[...,::-1])
