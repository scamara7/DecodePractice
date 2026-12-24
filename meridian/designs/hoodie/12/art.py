import sys, os; HERE=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
from atelier import *
import studio as st, functools
G='hoodie'; WIN=dict(front=(47.,-1.,66.,69.),back=(68.,11.,24.,44.),hoodR=None,hoodL=None)
META=dict(id='hoodie-12', garment=G, hour='12', name='Portal',
  line='The hood is a cathedral doorway. Pull it up and you are the figure standing in it.',
  story='The orders of a Gothic portal run round the face opening, over the shoulders and down the chest to a pair of oak doors, and somebody inside has left one open. Twelve seated watchmen keep the hours in the arches with dials, books and lanterns. One of them is asleep. From behind it is only a wall with one lit window.',
  technique='Full-colour water-based digital print, sculpted as a relief and lit for each colorway, on a soft white underbase; the slit of light between the doors is a second hit of high-build white and gold.',
  print='Cut-and-sew panels. Front: 60 cm wide portal, shoulder seam to hem rib, doors centred and registered across the pouch pocket. Hood: carved orders 17 cm deep from the face edge, both sides. Back: one 17 x 35 cm lancet window, top 14 cm below the hood seam.',
  hero='front', lead=4, crop=('front',78.5,27),
  colors=[dict(lat='66N',name='Limewash',garment='#dde3e6',swatch=['#16325a','#8fa2b1','#ffd98a'],stone=['#141c2b','#4a5b70','#93a5b4','#d3dce1','#ffffff'],oak=['#050b18','#0e2140','#1f4274','#4f7bab','#a9c8de'],iron=['#0a0c10','#2b3138','#666f78','#aab3ba','#f2f6f8'],gap=['#fffbe8','#ffcf5e','#e88f1c'],k=(1.,0.,.45,1.),halo=.35,cord='#16325a'),
          dict(lat='23N',name='Verdigris Hinges',garment='#cda56d',swatch=['#f3e2bd','#5b2f1a','#3f8f7f'],stone=['#2a1509','#7a4d26','#c79a5f','#efd9ae','#fff7e2'],oak=['#140804','#3b1b0d','#6b3719','#a5642f','#dea465'],iron=['#06201c','#1c564c','#3f8f7f','#86c6b2','#dcf3e6'],gap=['#fffbe6','#ffe08a','#f09a2c'],k=(1.,0.,.5,1.),halo=.35,cord='#f3e2bd'),
          dict(lat='0',name='Blue Door',garment='#e23a1a',swatch=['#fff1dc','#123f9c','#ffc51f'],stone=['#3b0710','#8f2a22','#e09a72','#ffe6c6','#fffdf4'],oak=['#030a2c','#0a2377','#1748c4','#4d86ee','#b6d6ff'],iron=['#2a1200','#7a4200','#dc9410','#ffd04a','#fff6c4'],gap=['#fffdf0','#fff07a','#ffb400'],k=(1.,0.,.45,1.02),halo=.4,cord='#ffc51f'),
          dict(lat='23S',name='Evensong',garment='#43273a',swatch=['#e79a7a','#7b4a6b','#ffb347'],stone=['#170c1f','#4b2a4a','#a35d68','#eda583','#ffe3bd'],oak=['#0b0610','#23132a','#4a2a40','#8a5348','#dc9a6a'],iron=['#08060c','#2a2030','#6b5262','#c08d80','#ffd9b4'],gap=['#fff3cf','#ffc04a','#e8691c'],k=(.10,.95,.42,1.05),halo=.5,cord='#e79a7a'),
          dict(lat='66S',name='Someone Is Up',garment='#0f1013',swatch=['#ffb53d','#59606d','#23262d'],stone=['#050608','#14171d','#2f353f','#5a6370','#a9b3c0'],oak=['#030303','#0b0a0a','#1a1614','#352b24','#6b5848'],iron=['#030304','#0f1115','#272c34','#59616d','#b3bdc9'],gap=['#fff6d8','#ffb648','#f0700c'],k=(.95,0.,1.9,.98),halo=.8,cord='#ffb53d')])
@functools.lru_cache(4)
def master(n): z=np.load(f'{HERE}/cache/{n}.npz'); return z['L'],z['i'],z['m'],z['t']
@functools.lru_cache(8)
def passes(n,w,h):
    L,i,m,t=master(n); q=cv2.INTER_AREA if w<=L.shape[1] else cv2.INTER_CUBIC; R=lambda a:np.clip(cv2.resize(cv2.GaussianBlur(a.astype(np.float32),(0,0),.85),(w,h),interpolation=q),0,1); f=lambda a:np.dstack([R(a[...,k]/np.float32(255)) for k in range(a.shape[2])])
    return f(L),np.dstack([R((i==k)&m) for k in range(4)]),R(m),R(t/np.float32(255))-.5
def lit(n,c,pp,w,h):
    L,I,a,t=passes(n,w,h); kn,kl,kg,gm=c['k']; g=np.clip(L[...,0]*kn+L[...,1]*kl+(L[...,2]*.10 if kl else 0),0,1); r=noise(w,h,1.6*pp,8,5)-.5; g=np.clip(g*(1+.20*t*(1-I[...,3]))+.10*r*(I[...,0]),0,1)
    g=np.clip((g-.045)*1.13,0,1)**gm; stops=lambda p:[(x,y) for x,y in zip((0,.22,.46,.72,1.),p)]
    tot=I.sum(-1,keepdims=True)+1e-4; rgb=(ramp(g,stops(c['stone']))*I[...,0:1]+ramp(g*.92,stops(c['oak']))*I[...,1:2]+ramp(g,stops(c['iron'] if n!='back' else [c['stone'][0],c['stone'][0],c['stone'][1],c['stone'][1],c['stone'][2]]))*I[...,2:3])
    G_=[hex2rgb(q) for q in c['gap']]; gl=I[...,3]
    if n=='back': tt=smoothstep(-.5,.5,t)[...,None]; y=np.linspace(0,1,h)[:,None,None]; lum=np.clip(1.05-.55*np.abs(y-.5),0,1); lc=(G_[1]*(1-tt)+G_[0]*tt)*lum+G_[2]*(1-lum)
    else:
        xx=np.clip(((np.arange(w)+.5)/pp+WIN['front'][0]-80 if n=='front' else np.zeros(w))/2.13,0,1); yy=np.linspace(0,1,h); q=(np.clip(1.15-xx**1.3,0,1)[None]*(1-.35*smoothstep(.72,1.,yy))[:,None])[...,None]; lc=np.where(q>.5,G_[1]+(G_[0]-G_[1])*(q-.5)*2,G_[2]*.5+G_[1]*.5+(G_[1]*.5-G_[2]*.5)*q*2)      # white where you see furthest in, amber against the open leaf
    rgb=rgb/tot*(1-gl[...,None])+lc*gl[...,None] if False else (rgb+lc*I[...,3:4])/tot
    e=L[...,3:4]*(1-gl[...,None]); warm=(G_[1]*.45+G_[2]*.55); alb=.35+.65*g[...,None]; add=np.clip(e*kg*1.25,0,1.6)*warm*alb**.35; rgb=1-(1-np.clip(rgb,0,1))*(1-np.clip(add,0,.97))
    if gl.max()>0:
        ha=blur(gl,.55*pp)*.55+blur(gl,2.2*pp)*.75+blur(gl,5.5*pp)*.55*c['halo']; ha=np.clip(ha*c['halo']*(1-gl),0,.9)[...,None]; rgb=1-(1-rgb)*(1-ha*(G_[1]*.35+G_[2]*.65))
    # the seat of the carving on the cloth: a tight dark contact line, no floating shadow
    sh=np.clip(blur(a,.28*pp)*1.25,0,1)*(1-a)*.45; A=a+sh; D=hex2rgb(c['stone'][0]); return np.dstack([(rgb*a[...,None]+D*sh[...,None])/np.maximum(A,1e-4)[...,None],np.clip(A,0,1)]).astype(np.float32)
def art(panel,c,pp):
    cv=st.canvas(G,panel,pp); H,W=cv.shape[:2]
    if WIN[panel] is None: q=lit(panel,c,pp,W,H); return q[:,::-1].copy() if panel=='hoodL' else q      # the left half is the right half mirrored: its face edge is on the canvas right
    x,y,w,h=WIN[panel]; im=lit(panel,c,pp,int(round(w*pp)),int(round(h*pp))); return over(cv,im,int(round(x*pp)),int(round(y*pp)))
