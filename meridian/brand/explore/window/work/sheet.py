from final import *
from shapely.affinity import scale as sc, translate as tr
g=E1[3]; print('mirror err', g.symmetric_difference(sscale(g,-1,1,origin=(0,0))).area)
S=solid(1800,1200,'#ffffff')
def P(p,k): over(S,*p) if 0 else None
rowH=400
for i,E in enumerate((E1,E2,E3)):
    y=i*rowH
    k=R(E,370); over(S,k,20+(340-k.shape[1])/2,y+15)
    b=solid(360,400,'#0b0b0b'); k=R(E,370,'#ffffff'); over(b,k,(360-k.shape[1])/2,15); over(S,b,370,y)
    # small sizes, black on white and reversed, at true pixels
    for q,(bg,fg) in enumerate((('#ffffff','#000000'),('#0b0b0b','#ffffff'))):
        b=solid(230,200,bg)
        over(b,R(E,96,fg,True),12,14); over(b,R(E,48,fg,True),130,38); over(b,R(E,24,fg,True),24,142); over(b,R(E,16,fg,True),76,150)
        over(S,b,740,y+q*200)
# ---- context: tee front (30 mm chest embroidery) and back (45 cm print), drawn to scale; satin macro
cx0=970; ctx=solid(830,1200,'#d9d5cc')
TEE='M-9,-1 C-6,3 6,3 9,-1 L13,-0.2 C19,1.5 25,3.6 28.5,6 L42,25 L32.5,31 L27.5,24 C27,40 27.5,58 28,72 C14,73.6 -14,73.6 -28,72 C-27.5,58 -27,40 -27.5,24 L-32.5,31 L-42,25 L-28.5,6 C-25,3.6 -19,1.5 -13,-0.2 Z'
pp=8.6; w=int(88*pp); h=int(77*pp)
def tee(back):
    m=path_mask(TEE,w,h,(-44,-2,88,77)); 
    n=noise(w,h,150,3 if back else 8,3); X,Y=grid(w,h)
    f=np.clip(.42+.12*(n-.5)-.25*np.abs(X/w)**2,0,1)
    t=tone(f,['#0d0d0e','#2b2a2b'],m)
    seam=path_mask('M-28.5,6 C-26,12 -27,20 -27.5,24 M28.5,6 C26,12 27,20 27.5,24'+(' M-10.4,-0.7 C-7,5 7,5 10.4,-0.7' if not back else ' M-10.4,-0.7 C-6,3.4 6,3.4 10.4,-0.7'),w,h,(-44,-2,88,77),stroke=.22)*m
    over(t,ink(seam,'#050505',.9)); return t
def scaleplace(t,E,hcm,xc,yc,col):
    k=R(E,int(hcm*pp*349.44/312),col); over(t,k,(xc+44)*pp-k.shape[1]/2,(yc+2)*pp-k.shape[0]/2)
B=tee(True); scaleplace(B,E1,45,0,33,'#e9e4d8')
F=tee(False); scaleplace(F,E1,3.7,11,17,'#e9e4d8')   # 30 mm wide
B2=resize(B,w*.86,h*.86); F2=resize(F,w*.86,h*.86)
over(ctx,B2,(830-B2.shape[1])/2,24)
F3=resize(F,w*.535,h*.535); over(ctx,F3,8,775)
# satin stitch macro of the same 30 mm mark
M=620; hh=M; E=E1
s,W,H,gg,d=E; sc_=520/H
mk=R(E,520)[...,3]; ph,pw=mk.shape; pad=30
mask=np.zeros((ph+2*pad,pw+2*pad),np.float32); mask[pad:pad+ph,pad:pad+pw]=mk
hgt,wid=mask.shape; X,Y=grid(wid,hgt); r=rng(4)
twill=.5+.5*np.sin((X*.8+Y)*2*np.pi/9); cloth=tone(np.clip(.25+.35*twill+.25*(grain(wid,hgt,2)-.5),0,1),['#0c0c0d','#343234'],np.ones_like(mask))
# stitch columns: threads run across each stroke at a slight rake, split on the axis
rake=.22*np.abs(X)+Y; period=5.2; idx=np.floor(rake/period); jit=r.random(4000)[(idx.astype(int)+1500)%4000]
prof=np.sqrt(np.clip(1-((rake/period-idx-.5)*2)**2,0,1))
D=np.clip(sdf((mask>.5).astype(np.float32))/26,0,1); dome=np.sqrt(np.clip(1-(1-D)**2,0,1))
gy,gx=np.gradient(blur(dome,2)); light=np.clip(.62-7*gx*.5-9*gy*.6,0,1.15)
edge=grow(mask,1.2+0)*1.0; rag=warp(mask,(X+wid/2-.5+(jit-.5)*1.3).astype(np.float32),(Y+hgt/2-.5).astype(np.float32))
th=np.clip((.38+.62*prof)*(.55+.55*light)*(.92+.14*jit),0,1)
stitch=tone(th,['#2c2822','#8d8676','#ded8c9','#fbf8ef'],np.clip(rag,0,1))
over(cloth,shadow(mask,3,5,4,opacity=.75)); over(cloth,stitch)
cl=resize(cloth,385,hgt*385/wid); hgt=cl.shape[0]; wid=385; over(ctx,cl,830-wid-16,1200-hgt-44)
over(S,ctx,cx0,0)
im=Image.fromarray((np.clip(S[...,:3],0,1)*255+.5).astype('uint8')); dr=ImageDraw.Draw(im)
import glob; ff=(glob.glob('../../../../fonts/Inter*-500.ttf')+glob.glob('../../../../fonts/*Grotesk*-500.ttf')+glob.glob('../../../../fonts/*-400.ttf'))[0]; fn=ImageFont.truetype(ff,15)
for i,t in enumerate(('1','2','3')): dr.text((10,i*400+8),t,font=fn,fill='#888')
dr.text((cx0+14,1200-572-14-0),'',font=fn,fill='#333')
dr.text((cx0+16,612),'Back print, 45 cm tall',font=fn,fill='#3a372f'); dr.text((cx0+16,1170),'Chest embroidery, 30 mm wide',font=fn,fill='#3a372f'); dr.text((cx0+830-wid-16,1170),'The same 30 mm, one thread',font=fn,fill='#3a372f')
im.save(OUT+'sheet.png'); print(ff)
