"""where the measuring lines go on each front photo (800x1000 card units): armpits, shoulder seams, top of the shoulder at the neck, hem, end of the sleeve"""
import cv2,numpy as np,json
S='../../store/pictures/i/'; o={}
for c in [k+h for k in ('pl','kn','ho','ls','bu') for h in ('06','12','18','00')]:
    a=cv2.resize(cv2.imread(S+f'{c}-4-f.webp',-1)[...,3],(800,1000),interpolation=cv2.INTER_AREA)>120; r=[]
    for y in range(250,900):                                      # the first row where there is air between arm and body
        x=np.where(~a[y,60:400])[0]+60; x=x[(x>60)]; g=[v for v in x if a[y,:v].any() and a[y,v:400].any()]
        if len(g)>3: r=(y,int(g[0])); break
    col=np.where(a[:,400])[0]; ys=np.where(a[:,:400].any(1))[0]; left=[int(np.argmax(a[y])) if a[y].any() else 800 for y in range(1000)]; cuff=int(np.where(a[:,:120].any(1))[0].max()); o[c]=dict(pit=r,hem=int(col.max()),top=int(ys.min()),outer=min(left),cuff=cuff); print(c,o[c])
