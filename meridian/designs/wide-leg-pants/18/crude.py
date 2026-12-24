import sys; sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
from atelier import *; import studio as st, melt, cv2, time
G='wide-leg-pants'; pp=9; out=[]
for p in ('front','back'):
    w,h=st.size(G,p,pp); X,Y=grid(w,h,pp,center=False); a,b,s=melt.lozenges(p,X,Y); S,B=melt.strings(p)
    im=solid(w,h,'#1d3b2f'); over(im,ink(np.clip(a*pp+.5,0,1),'#e9b7c0')); over(im,ink(np.clip(b*pp+.5,0,1),'#e8dcc0'))
    m=np.zeros((h,w),np.uint8); cv2.polylines(m,[np.round(q*pp*16).astype(int) for q in S],False,255,int(.36*pp),cv2.LINE_AA,4)
    for x,y,r,l in B: cv2.line(m,(int(x*pp),int(y*pp)),(int(x*pp),int((y+l)*pp)),255,int(.3*pp),cv2.LINE_AA); cv2.circle(m,(int(x*pp),int((y+l)*pp)),int(r*pp),255,-1,cv2.LINE_AA)
    over(im,ink(m/255.,'#c8322b')); im[...,3]=st.outline(G,p,pp); out.append(on(im,'#c9cbc9'))
save('cache/crude.png',np.hstack(out))
