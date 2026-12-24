import sys; sys.path[:0]=[(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd())]
from atelier import *
import numpy as np, cv2, wordmark as w
FF=(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd())+'/fonts/'
def wm(h,ht,cut='display',ss=1):
    d,wd=w.wordmark_path(h,ht,cut); p=max(2,ht*.05)
    W,HH=int(np.ceil(wd+2*p)),int(np.ceil(ht+2*p))
    return path_mask(d,W,HH,viewbox=(-p,-p,W,HH)) if False else svg(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{-p} {-p} {W} {HH}"><path d="{d}"/></svg>',W,HH)[...,3]
def put(c,m,x,y,col):
    hh,ww=m.shape; c[y:y+hh,x:x+ww,:3]=c[y:y+hh,x:x+ww,:3]*(1-m[...,None])+np.array(hex2rgb(col)[:3])*m[...,None]
def label(c,t,x,y,col='#8a8a86',px=13):
    from PIL import Image,ImageDraw,ImageFont
    f=ImageFont.truetype(FF+'HankenGrotesk-500.ttf',px); im=Image.new('L',(c.shape[1],px*2)); ImageDraw.Draw(im).text((0,0),t,font=f,fill=255)
    m=np.asarray(im,np.float32)/255; hh=min(m.shape[0],c.shape[0]-y); put(c,m[:hh,:c.shape[1]-x],x,y,col)
def flat(W,H,c):
    a=np.ones((H,W,4),np.float32); a[...,:3]=hex2rgb(c)[:3]; return a
def tee(W,H):
    """back of a boxy black tee, 60 cm chest, word 45 cm tall running up the spine"""
    c=flat(W,H,'#d9d6cf'); cm=W/92.; cx=W/2; T=H*.075
    X=lambda v:cx+v*cm; Y=lambda v:T+v*cm
    d=(f'M{X(-9)} {Y(0)}C{X(-5)} {Y(2.6)} {X(5)} {Y(2.6)} {X(9)} {Y(0)}C{X(16)} {Y(2)} {X(24)} {Y(4)} {X(28)} {Y(7)}C{X(34)} {Y(13)} {X(39)} {Y(24)} {X(42)} {Y(32)}'
       f'L{X(29.5)} {Y(38)}C{X(29)} {Y(34)} {X(28)} {Y(31)} {X(27.5)} {Y(29)}C{X(28)} {Y(45)} {X(28.6)} {Y(60)} {X(29)} {Y(73)}C{X(12)} {Y(74.6)} {X(-12)} {Y(74.6)} {X(-29)} {Y(73)}'
       f'C{X(-28.6)} {Y(60)} {X(-28)} {Y(45)} {X(-27.5)} {Y(29)}C{X(-28)} {Y(31)} {X(-29)} {Y(34)} {X(-29.5)} {Y(38)}L{X(-42)} {Y(32)}C{X(-39)} {Y(24)} {X(-34)} {Y(13)} {X(-28)} {Y(7)}C{X(-24)} {Y(4)} {X(-16)} {Y(2)} {X(-9)} {Y(0)}Z')
    m=svg(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}"><path d="{d}"/></svg>',W,H)[...,3]
    f=noise(W,H,H*.20,7,4)*.6+noise(W,H,H*.06,3,3)*.25; f=blur(f,5); gx=cv2.Sobel(f,cv2.CV_32F,1,0,ksize=5); gx=gx/np.abs(gx).max()
    e=np.clip(blur(m,14),0,1)
    sh=.085+.055*gx+.05*(e-.75)+.012*(grain(W,H,1)-.5)
    # collar + sleeve seams
    seam=svg(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}"><g fill="none" stroke="#000" stroke-width="1.6"><path d="M{X(-11)} {Y(.6)}C{X(-6)} {Y(4.6)} {X(6)} {Y(4.6)} {X(11)} {Y(.6)}"/><path d="M{X(-28)} {Y(7)}C{X(-25)} {Y(14)} {X(-26)} {Y(24)} {X(-27.5)} {Y(29)}M{X(28)} {Y(7)}C{X(25)} {Y(14)} {X(26)} {Y(24)} {X(27.5)} {Y(29)}M{X(-29)} {Y(70.6)}C{X(-12)} {Y(72.2)} {X(12)} {Y(72.2)} {X(29)} {Y(70.6)}"/></g></svg>',W,H)[...,3]
    sh=np.clip(sh-.05*seam+.03*np.roll(seam,2,0),0.01,1)
    c[...,:3]=c[...,:3]*(1-m[...,None])+np.stack([sh*1.02,sh,sh*.97],-1)*m[...,None]
    L=45*cm; dd,wd=w.wordmark_path(12,100); s=L/wd
    a=svg(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}"><path transform="translate({cx-50*s} {Y(14)+L}) rotate(-90) scale({s})" d="{dd}"/></svg>',W,H)[...,3]
    lit=np.clip(.86+.5*gx*.6,0,1); c[...,:3]=c[...,:3]*(1-a[...,None])+np.stack([lit,lit*.975,lit*.92],-1)*a[...,None]
    return c
def stitch(W,H):
    """30 mm word, one thread, small cut -- shown 12.6x"""
    px=W/38.
    g=noise(W,H,40,2,4); yy,xx=np.mgrid[0:H,0:W].astype(np.float32)
    # pique-ish knit
    k=.5+.5*np.sin(xx*2*np.pi/(px*.42)+np.pi*(np.floor(yy/(px*.42))%2))*np.sin(yy*2*np.pi/(px*.42))
    base=.16+.09*k+.05*(g-.5); c=np.dstack([base*.62,base*.74,base*.68,np.ones_like(base)]).astype(np.float32)
    ht=30*px/ (w.wordmark_path(12,100,'small')[1]/100)
    S=3; d,wd=w.wordmark_path(12,ht*S,'small'); ox,oy=(W*S-wd)/2,(H*S-ht*S)/2
    m=svg(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W*S} {H*S}"><path transform="translate({ox} {oy})" d="{d}"/></svg>',W*S,H*S)[...,3]
    yy,xx=np.mgrid[0:H*S,0:W*S].astype(np.float32); th=.17*px*S     # thread pitch 0.17 mm
    row=np.floor(yy/th); rng_=np.random.default_rng(1).random(4000)
    jit=(rng_[row.astype(int)%4000]-.5)*px*S*.05
    m2=cv2.remap(m.copy().astype(np.float32),(xx+jit).astype(np.float32),yy,cv2.INTER_LINEAR)
    D=np.minimum(cv2.distanceTransform((m2>.5).astype(np.uint8),cv2.DIST_L2,5)/(px*S*.42),1)
    ph=(yy/th)%1; thread=.55+.45*np.sin(np.pi*ph)
    lit=(.50+.42*np.sqrt(D))*thread+.10*np.sin(xx/(px*S)*3+row*1.7)*D
    sh=blur(np.roll(np.roll(m2,int(px*S*.16),0),int(px*S*.08),1),px*S*.10)
    r=lambda a:cv2.resize(a.astype(np.float32),(W,H),interpolation=cv2.INTER_AREA)
    sh=r(sh)[...,None]; mm=r(m2)[...,None]; li=np.clip(r(lit),0,1)
    c[...,:3]*=1-.6*sh; c[...,:3]=c[...,:3]*(1-mm)+np.dstack([li*.97,li*.93,li*.83])*mm
    return c
if __name__=='__main__':
    W,H=1800,1200; c=flat(W,H,'#ffffff'); INK='#000000'
    half=600
    c[:900,half:1200,:3]=0
    for i,(h,n) in enumerate(((12,'1  NOON 12:00'),(6,'2  DAWN 06:00'),(18,'3  DUSK 18:00'))):
        y=300*i
        m=wm(h,118); x=(half-m.shape[1])//2
        put(c,m,x,y+92,INK); put(c,m,half+x,y+92,'#ffffff')
        label(c,n,x+6,y+42); label(c,n,half+x+6,y+42)
    c[896:900,:1200,:3]=np.array([.9,.9,.9])
    # sizes, cap height
    x=36
    for px in(96,48,24,16):
        yb=1160
        for j,h in enumerate((12,6,18)): pass
        cut='display' if px>=96 else 'small'
        label(c,f'{px} px'+('' if cut=='display' else '  small cut'),x+3,922)
        yy=950
        if px==96:
            put(c,wm(12,96),x,yy,INK); put(c,wm(12,96,'small'),x,yy+118,INK)
        else:
            for h in(12,6,18): m=wm(h,px,cut); put(c,m,x,yy,INK); yy+=int(px*1.42)+4
        x+= {96:500,48:262,24:150,16:120}[px]
    label(c,'small cut',39,1186-14+0,px=11)
    t=tee(600,640); c[:640,1200:]=t; label(c,'back print, word 45 cm, up the spine',1222,606,'#77746c')
    e=stitch(600,280); c[640:920,1200:]=e; label(c,'30 mm chest embroidery, one thread, small cut (macro)',1222,888,'#a8b0aa')
    # same embroidery at true relation: chest
    ch=flat(600,280,'#26302b'); n=noise(600,280,60,5,4); ch[...,:3]*=(.86+.28*n)[...,None]
    put(ch,wm(12,27,'small'),236,118,'#efe6cf'); label(ch,'same badge at wearing distance',22,248,'#a8b0aa'); c[920:,1200:]=ch
    save('sheet.png',np.clip(c,0,1))
    # frames
    F=flat(1240,12*262+60,'#ffffff')
    for i in range(12):
        h=(6+2*i)%24; night=h<6 or h>=18
        y=30+262*i
        put(F,wm(h,210),180,y+18,INK); label(F,f'{h:02d}:00',60,y+112,'#000000',24)
    save('frames.png',np.clip(F,0,1))
