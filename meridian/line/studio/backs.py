"""what you see from behind: hoods, the vault, the gold sweater, the snake, the dinner collar"""
import sys
from polo import *
from rope import rope,bands
turned=lambda a:shift(hflip(a),1,0)                                     # turned over, the middle stays on x=400
def patch(a,x0,y0,x1,y1,s=5):
    """a piece of cloth as a factor around 1, tiled over the whole picture"""
    g=grey(a); r=np.clip(g/np.maximum(cv2.GaussianBlur(g,(0,0),s),2),.35,2.)[int(Y(y0)):int(Y(y1)),int(X(x0)):int(X(x1))]; k=np.vstack([np.hstack([r,r[:,::-1]]),np.hstack([r[::-1],r[::-1,::-1]])]); return np.tile(k,(H//k.shape[0]+2,W//k.shape[1]+2))[:H,:W]
def soft(y,s=9): return cv2.GaussianBlur(y.astype(np.float32),(0,0),s)
def hoodback(a,join,low,seams,look='matte',weave=None,drapes=None,gain=1.,arch=0.):
    """the hood lying on the back: its outline is the one the front shows, below the shoulders it hangs in one soft pocket.
    join: card height where hood and shoulders meet; low: the hanging edge, left half from the join to the middle"""
    al=a[...,3]>128; y0=int(np.argmax(al.any(1))); y1=int(Y(join)); L,R=[],[]
    for y in range(y0,y1+1): x=np.where(al[y])[0]; L.append(x[0]); R.append(x[-1])
    c0=(L[-1]+R[-1])/2.; c=(c0+44.96)*.452; lo=[(L[-1],y1)]+[tuple(v) for v in curve([((L[-1]+44.96)*.452,join)]+low,s=0)[1:]]; q=[(L[i],y0+i) for i in range(len(L)-1,-1,-4)]+[(R[i],y0+i) for i in range(0,len(R),4)]+[(2*c0-x,y) for x,y in lo]+lo[::-1]
    m=fill(q,.7); xx,yy,cx,cy=gridc(); d=cv2.distanceTransform((m>.5).astype(np.uint8),cv2.DIST_L2,5); ye=lo[-1][1]
    half=np.interp(np.arange(H),[y0+i for i in range(0,len(L),6)]+[v[1] for v in lo[::60]],[max(R[i]-L[i],2)/2. for i in range(0,len(L),6)]+[c0-v[0] for v in lo[::60]])[:,None]; u=np.clip((xx-c0)/np.maximum(half,20),-1,1); t=np.clip((yy-y0)/(ye-y0),0,1)
    r=54.; edge=r*np.sqrt(np.clip(1-(1-np.minimum(d/r,1))**2,0,1)); dome=np.interp(t,[0,.4,1],[150,130,80])*np.sqrt(np.clip(1-(.90*u)**2,0,1)); h=edge*.9+dome+78*np.sin(np.pi*np.clip(t*.92+.02,0,1))**.8; f=np.zeros((H,W),np.float32)
    for pts,A,up,dn in (drapes or [([(-140,176),(-104,214),(-58,250),(0,264),(58,250),(104,214),(140,176)],15,34,15),([(-126,226),(-88,276),(-46,305),(0,314),(50,302),(90,270),(124,222)],9,26,12),([(-96,120),(-70,156),(-30,180),(12,186),(52,172),(84,142)],6,26,16)]):
        o,al_=band(curve([(c+x,y) for x,y in pts],s=0),90); e=np.where(o<0,o/up,o/dn); tt=np.clip(al_/max(al_.max(),1),0,1); f+=A*np.exp(-np.minimum(np.abs(e),6)**1.7)*(np.abs(o)<89)*np.clip(np.sin(np.pi*tt)*1.5,0,1)**1.3     # o<0: above the fold
    h=soft(h+f*np.clip(d/60,0,1),3.); gx=cv2.Sobel(h,cv2.CV_32F,1,0,ksize=5)/128; gy=cv2.Sobel(h,cv2.CV_32F,0,1,ksize=5)/128; n=np.stack([-gx,-gy,np.ones_like(gx)],-1); n/=np.linalg.norm(n,axis=-1,keepdims=True); b=base_of(a.astype(np.uint8))
    key=np.clip((n@np.float32([-.44,-.62,.65])+.34)/1.34,0,1); g=1-n[...,2]; side=lambda s:np.clip(s*n[...,0]*.95-n[...,1]*.45+.05,0,1)*np.clip(g*1.5,0,1)**2.2; under=np.clip(n[...,1],0,1)
    if look=='satin': y=.24+.9*key**2+4.4*np.exp(-((key-.86)/.105)**2)+1.1*np.exp(-((key-.60)/.07)**2)+5*side(-1)+4*side(1); y*=1-.55*under
    else: y=.26+1.22*key**1.35+4.2*side(-1)+3.6*side(1); y*=1-.42*under
    y=y+.5*G(d,3.2,2.)*(t>.35)-.45*G(d,.4,1.4)*(t>.35); w=weave if weave is not None else tex(120,60)
    if arch: w=cv2.remap(w.astype(np.float32),xx,((yy+arch*((xx-c0)/300.)**2*300)%H).astype(np.float32),cv2.INTER_LINEAR,borderMode=cv2.BORDER_REFLECT)
    y=np.clip(y,.05,None)*b*gain*(w if look!='satin' else 1+.3*(w-1)); o=drop(a,m,5,20,17,.80); o=drop(o,m,2,6,5,.45); o=cloth(o,m,y.astype(np.float32))
    for s in seams: o=seam(o,curve([(c+x,y) for x,y in s],s=0),1.5,.62,1.1)
    return o,(c,(ye-28)*.452),m
def foil(a,x,y0,y1,w=.62):
    c=np.stack([np.full(300,X(x)),np.linspace(Y(y0),Y(y1),300)],1).astype(np.float32); return tape(a,c,w*CM,.50)
HF=dict(join=183,low=[(248,214),(258,260),(284,305),(330,340),(366,354),(400,358)]); PAN=[[(-60,53),(-52,110),(-47,180),(-45,250),(-38,310),(-28,353)],[(60,53),(52,110),(47,180),(45,250),(38,310),(28,353)]]
def exit12():
    a=turned(rd('blank/hf.png')); o,(c,e),_=hoodback(a,**HF,seams=PAN)
    for i in range(5): o=foil(o,400,436+i*82,436+i*82+48)
    return eyelet(o,400,398)
def half():
    a=turned(rd('done/ho06-c.png')); o,_,_=hoodback(a,**HF,seams=[],look='satin'); return eyelet(o,400,398)
def cord():
    a=bands(turned(rd('blank/hf.png'))); o,_,_=hoodback(a,**HF,seams=PAN); y=np.linspace(Y(404),Y(826),1200); c=np.stack([np.full(1200,X(400)),y],1).astype(np.float32); o=rope(o,c,.62*CM,end_gold=1.9,pitch=3.4); return eyelet(o,400,398)
def chain(a,x,y0,y1,w=.32):
    """a flat snake chain in a stitched groove"""
    c=np.stack([np.full(1500,X(x)),np.linspace(Y(y0),Y(y1),1500)],1).astype(np.float32); hw=w*CM/2; off,al=band(c,hw+14); a=shade(a,np.exp(-((np.abs(off)-hw-1.6)/2.6)**2)*.72); f=lin(a[...,:3]/255.); l=np.exp(-((np.abs(off)-hw-7)/2.)**2); a[...,:3]=enc(np.clip(f*(1+.5*l)[...,None],0,1))*255
    m=np.clip(hw+.5-np.abs(off),0,1); v=-off/hw; p=al/7.6; k=np.where(v<0,(p+v*.55)%1,(p-v*.55)%1); y=.10+.62*np.exp(-((k-.34)/.17)**2)*(1-.25*v)+.10*np.clip(1-v*v,0,1); L=np.clip(light(a,40),.4,1.8)**.35; return put(a,np.clip(y*L,0,.95)[...,None]*(SIL/SIL.max()),m)
def twelve():
    a=turned(rd('done/ho12-f.png'))
    for mir in (0,1): m=poly([(800-x if mir else x,y) for x,y in [(248,574),(292,578),(288,606),(242,746),(198,740),(202,716)]],4); a=heal(a,m,-150 if not mir else 150,0,34)
    m=np.zeros((H,W),np.float32); m[int(Y(150)):int(Y(905)),int(X(352)):int(X(449))]=1; m=cv2.GaussianBlur(m,(0,0),5); a=heal(a,m,-236,0,56)
    al=a[...,3]>128; bot=H-1-np.argmax(al[::-1],0).astype(np.float32); x=np.arange(W); q=(np.abs(x-X(400))<X(590)-X(400))&(np.abs(x-X(400))>X(470)-X(400)); z=np.polyval(np.polyfit(x[q],bot[q],4),x); yy,xx,_,_=gridc()[1],gridc()[0],0,0; mid=np.abs(xx-X(400))<X(470)-X(400); a[...,3]=np.where(mid&(yy>Y(870)),np.clip(z[None]-yy+.5,0,1)*255,a[...,3])
    w=patch(rd('done/ho12-f.png'),222,220,352,330); o,_,_=hoodback(a,join=186,low=[(216,214),(232,262),(268,308),(322,342),(364,356),(400,360)],seams=[[(0,52),(0,120),(0,200),(0,300),(0,357)]],weave=w,arch=-.22); o=chain(o,400,404,836); return eyelet(o,400,398)
def upneck(a,q,y0,y1,s0,s1,edge):
    """the front of a collar becomes its back: the cloth below the opening is drawn up to the rim"""
    xx,yy,cx,cy=gridc(); src=np.interp(cy,[y0,y1],[s0,s1]); col=cv2.remap(a,xx,(src/.452+28).astype(np.float32),cv2.INTER_LINEAR); m=fill([(X(x),Y(y)) for x,y in q],2.5); L=np.interp(cy,[y0,y0+6,y0+14,y0+34,y1],edge); yarn=patch(a,330,168,470,205,4); col[...,:3]=cv2.GaussianBlur(col[...,:3],(0,0),5)*yarn[...,None]; c=col.copy(); c[...,:3]=enc(np.clip(lin(col[...,:3]/255.)*L[...,None],0,1))*255; c[...,3]=a[...,3]; o=mix(a,c,m); o[...,3]=a[...,3]; return o
def goldback():
    a=funnel(); a=upneck(a,[(312,100),(488,100),(489,122),(491,150),(492,176),(308,176),(309,150),(311,122)],103,176,156,176,[2.1,1.6,1.15,1.,1.]); k=turned(a); o=ribs(k,closed=True); e=eyelet(o,400,262); y,x=int(Y(262)),int(X(400)); q=np.s_[y-26:y+27,x-26:x+27]; e[q][...,:3]=np.where((grey(e[q])>60)[...,None],gold(e[q][...,:3],1.15),e[q][...,:3]); return e
def vault():
    a=turned(load('ph/seq-7.1.png')); xx,yy,cx,cy=gridc(); o=a.copy()
    # the ribs of the collar go on up to its back edge
    top=np.interp(cx,[312,330,360,400,440,470,488],[114,117,120.5,122,120.5,117,114]); src=np.interp(cy,[112,150,199],[160,176,199]); col=cv2.remap(a,xx,(src/.452+28).astype(np.float32),cv2.INTER_LINEAR); m=fill([(X(x),Y(y)) for x,y in [(311,112),(330,112),(400,118),(470,112),(489,112),(489,150),(487,170),(480,199),(320,199),(313,170),(311,150)]],3); L=np.interp(cy,[112,118,126,150,199],[1.9,1.5,1.12,1.,1.]); q=col.copy(); q[...,:3]=enc(np.clip(lin(col[...,:3]/255.)*L[...,None],0,1))*255; q[...,3]=a[...,3]; o=mix(a,q,m); o[...,3]=a[...,3]
    # the ring closes to an eyelet: everything around it is drawn in
    px,py=X(400.5),Y(305); r=np.hypot(xx-px,yy-py)+1e-3; k=np.interp(r,[0,14,95],[0,27,95])/r; k=np.where(r<95,k,1); s=cv2.remap(o,(px+(xx-px)*k).astype(np.float32),(py+(yy-py)*k).astype(np.float32),cv2.INTER_CUBIC); hole=np.clip((17-r)/3,0,1); s=np.where((r<95)[...,None],s,o); s=np.clip(s,0,255).astype(np.float32); return eyelet(s,400.5,305)
YARN=1.3
def tie():
    a=turned(load('ph/seq-6.1.png')); xx,yy,cx,cy=gridc(); m=poly([(268,110),(268,183),(250,192.5),(250,262),(284,352),(352,436),(358,572),(446,572),(450,436),(516,352),(554,262),(550,192.5),(532,183),(532,110),(480,60),(320,60)],5); w=patch(a,300,570,500,690); g=heal(a,m*(a[...,3]>0),0,-1600,60); f=lin(g[...,:3]/255.); g[...,:3]=enc(np.clip(f*(1+(w**YARN-1)*m)[...,None],0,1))*255
    g[...,3]=np.where((cy<172)&(np.abs(cx-400)<131),0,g[...,3])
    T=[(271,165.5),(282.5,155.5),(300.6,137),(318,118.4),(328,111.2),(338,107.8),(352,107),(368,107.7),(384,108.4),(400,108.6)]; TT=smooth(T+mx(T)[::-1][1:],700); LO=[(271,166),(267,178),(265,190),(266,202)]; B=[(266,202),(300,212),(350,218),(400,220)]; M=fill(TT+smooth(mx(LO))+smooth(mx(B))+smooth(B[::-1])+smooth(LO[::-1]),.8); b=base_of(g.astype(np.uint8)); o=drop(g,M,3,10,9,.75)
    tp=(np.interp(xx,*zip(*TT))-28)*.452; lw=np.interp(cx,*zip(*[(x,y) for x,y in B+mx(B)[::-1][1:]])); t=np.clip((cy-tp)/np.maximum(lw-tp,6),0,1); u=(cx-400)/134.; wave=.045*np.sin(u*4.4+.6)+.022*np.sin(u*9.5+2)
    y=.55+5.4*np.exp(-((t-.33-wave)/.155)**2)*(.45+.55*np.exp(-((u+.28)/.42)**2)+.30*np.exp(-((u-.62)/.16)**2))+1.5*np.exp(-((t-.74-wave*.6)/.07)**2)*np.exp(-((u-.15)/.6)**2)+2.2*np.exp(-(t/.035)**2)+3.0*G(dist(LO),1,6)+2.6*G(dist(mx(LO)),1,6); dl=dist(B+mx(B)[::-1][1:]); y=y+.8*G(dl,3,2.)-.5*G(dl,0,1.5); y*=1-.38*np.clip((t-.55)/.45,0,1)
    o=cloth(o,M,(np.clip(y,.08,None)*b*(1+.16*(tex(90,30)-1))).astype(np.float32),(1.02,1.,.985),.0003); return eyelet(o,400,238)
import serpent
def snake():
    a=rd('blank/tb.png'); p=load('ph/seq-9.1.png'); xx,yy,cx,cy=gridc(); mk=serpent.mask(serpent.FRONT[1:]+[serpent.FRONT[0]],grow=-1,soft=1.)*(cx>590)*(cy<866)
    # rows of the real arm laid on the other arm, not mirrored: a snake winds the same way round from every side
    ap,aa=p[...,3]>128,a[...,3]>128; e0=np.zeros(H,np.float32); e1=e0.copy(); s0=e0.copy(); s1=e0.copy(); hole=armhole(np.arange(H)*.452-28*.452)
    for y in range(H):
        r=aa[y];
        if r.any(): i=int(np.argmax(r)); j=i+int(np.argmin(r[i:])) if not r[i:].all() else W; e0[y],e1[y]=i,min(j,X(hole[y]) if y<Y(478) else j)
        r=ap[y][::-1]
        if r.any(): i=int(np.argmax(r)); j=i+int(np.argmin(r[i:])) if not r[i:].all() else W; s0[y],s1[y]=W-1-min(j,X(hole[y]) if y<Y(478) else j),W-1-i
    B=lambda q:cv2.GaussianBlur(q[None],(0,0),7)[0]; e0,e1,s0,s1=map(B,(e0,e1,s0,s1)); dy=64/.452; ys=np.clip(np.arange(H)+dy,0,H-1); u=(xx-e0[:,None])/np.maximum(e1-e0,1)[:,None]; S0=np.interp(ys,np.arange(H),s0)[:,None]; S1=np.interp(ys,np.arange(H),s1)[:,None]; mx_=(S0+u*(S1-S0)).astype(np.float32); my=np.repeat(ys[:,None],W,1).astype(np.float32); col=cv2.remap(p,mx_,my,cv2.INTER_LINEAR); ma=cv2.remap(mk,mx_,my,cv2.INTER_LINEAR)*(u>-.01)*(u<1.01)*np.where(cy>478,1,np.clip((armhole(np.minimum(cy,470))-1.5-cx)/1.2+.5,0,1))*np.clip((cy-(386-(cx-85)*.09))/3+.5,0,1)
    ma=(ma*np.clip((46-np.maximum(cy-728,0)*.36-cx)/1.4+(cy<728)*1e3,0,1)).astype(np.float32); cv2.imwrite(D+'work/ls00-b-keep.png',(ma*255+.5).astype(np.uint8))
    o=shade(a,np.clip(cv2.GaussianBlur(np.roll(np.roll(ma,10,0),5,1),(0,0),7)*.7*(1-ma),0,1)); o[...,:3]=o[...,:3]*(1-ma[...,None])+col[...,:3]*ma[...,None]
    c=np.stack([np.full(900,X(400)),np.linspace(Y(188),Y(826),900)],1).astype(np.float32); w=.36; off,al=band(c,w*CM/2+7); hw=w*CM/2; m=np.clip(hw+.5-np.abs(off),0,1); v=np.clip(-off/hw,-1,1); L=np.clip(light(o,9),.3,3)**.8; kk=.060*(.30+1.1*np.clip(.25-v*.9,0,1.2))*L; sh=np.clip(1-np.abs(-off-(hw+2.4))/3.6,0,1)*.62; o=shade(o,sh*(1-m)); o=put(o,kk[...,None]*np.float32([1.02,1,.98]),m); return eyelet(o,400,184)
J=dict(ho00=exit12,ho06=half,ho18=cord,ho12=twelve,kn18=goldback,kn12=vault,pl00=tie,ls00=snake)
if __name__=='__main__':
    for k in sys.argv[1:] or J: cv2.imwrite(D+f'done/{k}-b.png',finish(J[k]())); print(k,flush=True)
