from view import *
import re
D='../'
def info(f):
    s=open(f).read(); v=[float(x) for x in re.search(r'viewBox="([^"]+)"',s)[1].split()]; return s,v[2],v[3]
def put(cv,f,cx,cy,w=None,h=None,col=(0,0,0)):
    s,W,H=info(f)
    if w is None: w=h*W/H
    w=int(round(w)); h=int(round(w*H/W)); m=svg_mask(s,w,h)[...,None]; x=int(cx-w/2); y=int(cy-h/2)
    cv[y:y+h,x:x+w]=cv[y:y+h,x:x+w]*(1-m)+np.array(col,np.float32)*m
cv=np.ones((1200,1800,3),np.float32); K=np.array(hex2rgb('#0b0b0c')[:3],np.float32); Bn=hex2rgb('#efe9dc')[:3]
for i in range(3):
    f=f'{D}option{i+1}.svg'; y=i*400
    cv[y:y+400,480:960]=K
    s,W,H=info(f); w=min(436,340*W/H)
    put(cv,f,240,y+200,w=w); put(cv,f,720,y+200,w=w,col=(1,1,1))
    cv[y:y+400,960:1290]=(.955,)*3
    yy=y+45
    for h in (96,48,24,16):
        s,W,H=info(f); ww=h*W/H
        if i==2 and h<30:
            put(cv,f,1085,yy+h/2,h=h); put(cv,D+'option3_small.svg',1165,yy+h/2,h=h)
        else: put(cv,f,1125,yy+h/2,h=h)
        yy+=h+34
    if i: cv[y-1:y+1,:1290]=.6
# 1. embroidery, 30 mm wide
k=2; w,h=510*k,540*k; mm=13.5*k
g=np.mgrid[0:h,0:w].astype(np.float32); Y,X=g
tw=.5+.5*np.sin((X*.9+Y*1.6)*2*np.pi/(mm*.62)); tw=tw*(.75+.25*np.sin((X-Y)*2*np.pi/(mm*.31)))
fab=(np.array(hex2rgb('#1b2a22')[:3])[None,None]*(.62+.62*tw[...,None])*(.93+.14*noise(w,h,60,3)[...,None])).astype(np.float32)
s,W,H=info(D+'best.svg'); ew=int(30*mm); eh=int(ew*H/W); m=np.zeros((h,w),np.float32); x0=(w-ew)//2; y0=(h-eh)//2
m[y0:y0+eh,x0:x0+ew]=svg_mask(s,ew,eh)
wob=(noise(w,h,5,1)-.5)*.55*k
m=cv2.remap(m,X+wob,Y+wob*.4,cv2.INTER_LINEAR); d=sdf(m); d=d if d[y0+eh//2,x0]==0 or True else d
import scipy.ndimage as nd
di=nd.distance_transform_edt(m>.5); hh=np.clip(di/(mm*.62),0,1); hgt=np.sqrt(np.clip(1-(1-hh)**2,0,1)).astype(np.float32)
gx=cv2.Sobel(blur(hgt,1.4*k),cv2.CV_32F,1,0); gy=cv2.Sobel(blur(hgt,1.4*k),cv2.CV_32F,0,1)
th=.5+.5*np.sin((Y+X*.10+noise(w,h,9,5)*3)*2*np.pi/(mm*.30))
lit=np.clip(.74-.30*gx-.42*gy+.20*(th-.5)*2+.08*(noise(w,h,4,8)-.5),0,1.12)
sh=blur(np.roll(np.roll(m,int(2.6*k),0),int(1.4*k),1),2.2*k)[...,None]; fab*=1-.62*sh
em=np.array(hex2rgb('#e9dfc9')[:3])[None,None]*lit[...,None]; fab=fab*(1-m[...,None])+em*m[...,None]
cv[0:540,1290:1800]=np.clip(resize(fab.astype(np.float32),510,540),0,1)
# 2. back print, 45 cm tall, reading down the spine
P=7.7; bw,bh=510,660
bg=np.ones((bh,bw,3),np.float32)*np.array(hex2rgb('#b9b4aa')[:3],np.float32)*(1-.10*(np.mgrid[0:bh,0:bw][0]/bh)[...,None].astype(np.float32))
cx,ty=255,52
q=lambda x,y:f'{cx+x*P:.1f} {ty+y*P:.1f}'
tee=f"M{q(-10,0)} C{q(-5,2)} {q(5,2)} {q(10,0)} L{q(22,4)} C{q(26,5.6)} {q(28,9)} {q(28.6,13)} L{q(31,35)} L{q(24.5,36.5)} L{q(27,38)} L{q(27,71)} C{q(12,72)} {q(-12,72)} {q(-27,71)} L{q(-27,38)} L{q(-24.5,36.5)} L{q(-31,35)} L{q(-28.6,13)} C{q(-28,9)} {q(-26,5.6)} {q(-22,4)} Z"
tm=path_mask(tee,bw,bh)
YY,XX=np.mgrid[0:bh,0:bw].astype(np.float32)
sh=blur(np.roll(tm,14,0),16)[...,None]; bg*=1-.35*sh
f=noise(bw,bh,90,4,3); fold=(noise(bw,bh,46,11,2)-.5); st=0*0+np.exp(-((np.abs(XX-255)-24.2*P)/5)**2)*(YY>ty+15*P)*(YY<ty+38*P)
L_=(.96+.30*fold-.38*st+.10*(grain(bw,bh,2)-.5))[...,None]
t=np.array(hex2rgb('#1a1a1c')[:3],np.float32)*L_*1.15
col=path_mask(f'M{q(-10,0)} C{q(-5,2)} {q(5,2)} {q(10,0)} L{q(11,1.4)} C{q(6,4)} {q(-6,4)} {q(-11,1.4)} Z',bw,bh)[...,None]; t=t*(1+.45*col)
pw=int(45*P); s,W,H=info(D+'best.svg'); ph=int(pw*H/W); mk=np.rot90(svg_mask(s,pw,ph),-1)
M=np.zeros((bh,bw),np.float32); yy=int(ty+10*P); xx=(bw-mk.shape[1])//2; M[yy:yy+mk.shape[0],xx:xx+mk.shape[1]]=mk
dx=fold*1.5; M=cv2.remap(M,XX+dx,YY+dx*.5,cv2.INTER_LINEAR)[...,None]
t=t*(1-M)+np.array(hex2rgb('#e8e2d3')[:3],np.float32)*np.clip(.97+.35*(L_-.96),0,1.05)*M
bg=bg*(1-tm[...,None])+t*tm[...,None]
cv[540:1200,1290:1800]=np.clip(bg,0,1)
save('../sheet.png',cv)
