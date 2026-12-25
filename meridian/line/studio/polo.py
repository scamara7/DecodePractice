"""knit polos: a folded collar painted in the light of the photo, on the plain sweater. Points are on the 800 wide card."""
import sys
from goldin import *
from rope import seam
def mask(q,soft=.7): return fill([(X(x),Y(y)) for x,y in q],soft)
def smooth(q,n=240): return [tuple(v) for v in curve(q,n=n,s=0)]
def shape(edges,soft=.7):
    """a closed shape out of curves; each curve is a list of card points"""
    p=[]; 
    for e in edges: p+=smooth(e)
    return fill(p,soft)
def dist(q,n=900):
    m=np.full((H,W),255,np.uint8); c=curve(q,n=n,s=0); cv2.polylines(m,[np.round(c).astype(np.int32)],False,0,1); return cv2.distanceTransform(m,cv2.DIST_L2,5)
TEX=None
def tex(dx=0,dy=0):
    """the yarn of the jersey as a factor around 1"""
    global TEX
    if TEX is None: a=rd('blank/tf.png'); g=grey(a); lo=cv2.GaussianBlur(g,(0,0),4); r=np.clip(g/np.maximum(lo,2),.4,1.8); p=r[int(Y(250)):int(Y(385)),int(X(300)):int(X(520))]; k=np.vstack([np.hstack([p,p[:,::-1]]),np.hstack([p[::-1],p[::-1,::-1]])]); TEX=np.tile(k,(H//k.shape[0]+2,W//k.shape[1]+2))
    return TEX[dy:dy+H,dx:dx+W]
def cloth(o,m,y,tint=(1.,1.,1.),grain=.0009):
    """paints cloth of linear brightness y under mask m; the garment grows where it has to"""
    n=np.random.default_rng(9).normal(0,grain,(H,W)).astype(np.float32); c=np.clip(y+n,0,1)[...,None]*np.float32(tint); al=o[...,3]/255.; f=lin(o[...,:3]/255.); q=al+(1-al)*m; f=(f*(al*(1-m))[...,None]+c*m[...,None])/np.maximum(q,1e-4)[...,None]; r=o.copy(); r[...,:3]=enc(f)*255; r[...,3]=q*255; return r
def drop(o,m,dx,dy,s,k):
    q=cv2.GaussianBlur(np.roll(np.roll(m,dy,0),dx,1),(0,0),s)*k*(1-m); return shade(o,np.clip(q,0,1))
mx=lambda q:[(800-x,y) for x,y in q]
G=lambda d,c,w:np.exp(-((d-c)/w)**2)
# half of the closed collar, viewer's left: the fold, the front edge, the lower edge
CLOSED=dict(fold=[(305,117),(312,136),(329,157),(356,175),(398,190)],front=[(398,190),(384,224),(368,258),(354,286)],low=[(354,286),(328,257),(304,224),(288,192),(283,165),(289,138),(305,117)],back=[(305,117),(330,108),(365,104),(400,103)],hole=[(305,117),(330,116),(365,118),(400,120)])
OPEN=dict(fold=[(305,117),(309,142),(320,172),(338,204),(356,228)],front=[(356,228),(346,250),(336,268),(326,284)],low=[(326,284),(304,256),(289,226),(281,194),(281,165),(289,138),(305,117)],back=CLOSED['back'],hole=CLOSED['hole'],vee=[(356,228),(372,258),(387,288),(400,313)])
def leaf(o,b,s,mir,look='knit'):
    f=mx if mir else (lambda q:q); m=shape([f(s['fold']),f(s['front']),f(s['low'])]); o=drop(o,m,4,11,9,.72); df,de=dist(f(s['fold'])),np.minimum(dist(f(s['front'])),dist(f(s['low'][:-2]))); rim=dist(f(s['low'][-4:])); xx,yy,cx,cy=gridc(); side=(cx-400)/110.
    if look=='satin': y=.35+3.6*G(df,17,13)+1.1*G(de,24,10)+.5*G(de,3,2.); y*=(1.0-.22*side)
    else: y=.98+1.35*G(df,9,10)+.35*G(df,30,22)+.55*G(de,3.4,2.)-.50*G(de,0,1.5)-.20*G(de,8,3.5); y*=(1.0-.16*side)
    y=y+3.4*G(rim,1,5)*(1.05-.1*side)+1.0*G(rim,8,12); y=np.clip(y,.06,None)*b*(tex(40,70) if look!='satin' else 1+.25*(tex(40,70)-1)); return cloth(o,m,y),m
def inside(o,b,s,open_=False,look='knit'):
    """the far side of the collar and the dark inside of the back"""
    xx,yy,cx,cy=gridc()
    top=smooth(s['back']); left=smooth(s['fold'])+(smooth(s['vee']) if open_ else []); right=[(MX-x,y) for x,y in left]; tp=top+[(MX-x,y) for x,y in top[::-1]]; hole=fill(tp+right+left[::-1],.8)
    dt=dist(s['back']+mx(s['back'])[::-1][1:]); fall=np.clip((cy-106)/(150 if open_ else 80),0,1); y=(.62*(1-fall)**1.6+.07)+1.5*G(dt,1.5,3.2)+.35*G(dt,9,7); st=dist([(x,y_+30) for x,y_ in s['back']]+[(x,y_+30) for x,y_ in mx(s['back'])[::-1][1:]]); y=y*(1-.55*G(st,0,1.8))+.10*G(st,4,2.); y=y*b*(tex(200,10) if look!='satin' else 1.); return cloth(o,hole,y),hole
def collar(a,s,look='knit',open_=False):
    b=base_of(a.astype(np.uint8)); o,h=inside(a,b,s,open_,look); o,m1=leaf(o,b,s,1,look); o,m0=leaf(o,b,s,0,look); return o,b,m0,m1
def plain():
    """a smooth merino body without a neck: shoulders and chest of the jersey, waist and ribbed hem of Black Tie"""
    from blank2 import graft,top
    a=rd('blank/tf.png'); o=top(a); s0,s1=int(X(225)),int(X(275)); sl=np.polyfit(np.arange(s0,s1),o[s0:s1],1)[0]; dx=int(44/.452)
    L=shift(a,dx,int(round(sl*dx))); a=mix(a,L,poly([(270,60),(330,60),(336,170),(330,250),(296,236),(280,190)],4)); R=shift(hflip(a)*0+a,-dx,int(round(sl*dx))); a=mix(a,R,poly([(530,60),(470,60),(464,170),(470,250),(504,236),(520,190)],4))
    ring,_=band(curve([(300,150),(314,184),(340,205),(370,215),(400,218),(430,215),(460,205),(486,184),(500,150)],s=0),76); up=(np.arange(H)[:,None]<Y(196)); hole=fill([(X(x),Y(y)) for x,y in [(300,100),(300,150),(314,184),(340,205),(400,218),(460,205),(486,184),(500,150),(500,100)]],1); m=np.maximum(np.clip((50-np.abs(ring))/14,0,1),hole); a=heal(a,m*(a[...,3]>0),0,-190,40)
    b=load('ph/seq-6.1.png'); xx,yy,cx,cy=gridc(); al,bl=a[...,3]>128,b[...,3]>128; ys=np.arange(int(Y(545)),int(Y(640)))                     # lay the waists on top of each other
    def sides(q,y):
        i=840
        while q[y,i]: i-=1
        j=840
        while q[y,j]: j+=1
        return i,j
    d=np.float32([np.subtract(sides(al,y),sides(bl,y)) for y in ys]).mean(0); u=(cx-400)/190.; sh=(d[0]*(1-u)/2+d[1]*(1+u)/2); fade=np.clip((900-cy)/300,0,1)*0+1; b2=cv2.remap(b,(xx-sh*fade).astype(np.float32),yy,cv2.INTER_LINEAR)
    m=np.clip((cy-(592+10*np.sin(cx/23.)))/34+.5,0,1)*(np.abs(cx-400)<np.interp(cy,[540,600,700,880],[192,198,210,212])); m=cv2.GaussianBlur(m.astype(np.float32),(0,0),3); c=graft(a,b2,m,s=60,ring=(.05,.95),cap=20)
    low_=(np.abs(cx-400)<213)&(cy>640); c[...,3]=np.where(low_,b2[...,3],c[...,3]); c[...,:3]=np.where(low_[...,None],np.where((m>.98)[...,None],c[...,:3],b2[...,:3]),c[...,:3]); return c
def finish(o): return np.clip(o+.5,0,255).astype(np.uint8)
def tipcap(o,s,mir,length):
    """a polished cap on the point of the collar, ridged like the hand of a watch"""
    f=mx if mir else (lambda q:q); fr=curve(f(s['front']),n=900,s=0)[::-1]; lo=curve(f(s['low']),n=900,s=0); tip=lo[0]; L=length*CM/10
    cut=lambda c:c[np.argmin(np.abs(np.linalg.norm(c-tip,axis=1)-L))]; A,B=cut(fr),cut(lo); m0=(A+B)/2; ax=(tip-m0)/np.linalg.norm(tip-m0); n=np.float32([-ax[1],ax[0]]); out=1.6
    q=[A+(A-m0)/np.linalg.norm(A-m0)*out,tip+ax*out*2,B+(B-m0)/np.linalg.norm(B-m0)*out,m0-ax*3.]; m=fill([tuple(v) for v in q],.6); o=drop(o,m,3,7,6,.8); xx,yy,_,_=gridc(); du=(xx-m0[0])*n[0]+(yy-m0[1])*n[1]; dv=(xx-m0[0])*ax[0]+(yy-m0[1])*ax[1]; w=np.linalg.norm(A-B)/2
    left=du>0 if (n[0]<0) else du<0; t=np.clip(dv/L,0,1); y=np.where(left,.60-.34*t+.22*G(t,.22,.10),.055+.20*t+.30*G(t,.72,.09)); y=y+.75*G(du,0,1.3)+.35*G(dv,1.5,1.4); brush=np.random.default_rng(3).normal(0,.02,(H,W)); return cloth(o,m,np.clip(y*(1+brush),0,.97).astype(np.float32),(1.03,1.,.975)),m
def line(*q): return np.concatenate([np.float32([a+(np.float32(b)-a)*t for t in np.linspace(0,1,200,endpoint=False)]) for a,b in zip(P(q)[:-1],P(q)[1:])])
def two_hands():
    """the collar is a clock at twenty past eight: the short point (28 mm) shows the hour, the long one (42 mm) the minutes. Below it a hidden placket"""
    o,b,m0,m1=collar(plain(),CLOSED); o=seam(o,line((400,196),(400,372)),1.5,.62,1.,taper=30); o=seam(o,line((424,226),(424,371),(400.5,371)),1.0,.34,.45,taper=30); o,_=leaf(o,b,CLOSED,1); o,_=leaf(o,b,CLOSED,0); o,_=tipcap(o,CLOSED,0,28); o,_=tipcap(o,CLOSED,1,42); return o
def satin(a,s,lamp=None,A=4.6,wd=.25,C=3.,E=2.):
    """turns the cloth under mask s into satin: bright bands on the flanks of the folds"""
    f=lin(a[...,:3]/255.); b=base_of(a.astype(np.uint8)); L=light(a,7); w=light(a,34); far=light(a,90); U=np.clip(L/np.maximum(w,.15)-1,-1,1.6); V=np.clip(w/np.maximum(far,.15)-1,-1,1.5); lobe=A*np.exp(-((U-.34)/wd)**2)+C*np.exp(-((V-.30)/.24)**2); y=np.clip(w,.12,3)**.7*(.26+.42*lobe+(0 if lamp is None else lamp*E*(1+.9*np.clip(U,-.6,1)))); y=y*np.clip(light(a,1.6)/np.maximum(L,.05),.25,1.25)**1.6*b*1.35; mat=(f*LW).sum(-1); Y0=mat*(1-s)+y*s; o=a.copy(); o[...,:3]=enc(np.clip(Y0,0,1))[...,None]*255; return o
HEM=800                                                             # where the ribs of the hem and the cuffs begin
def armhole(cy): return np.interp(cy,[200,270,340,400,455,470],[158,173,187,198,201,200])
def torso(soft=1.2):
    """the front without the sleeves, down to the rib"""
    xx,yy,cx,cy=gridc(); d=np.where(cy<478,np.minimum(cx-armhole(cy),800-armhole(cy)-cx),np.interp(np.abs(cx-400),[0,205,206],[99,99,-9])); return np.clip(d/soft+.5,0,1)*np.clip((HEM-cy)/soft+.5,0,1)
AX=[(176,120),(165,190),(155,250),(147,320),(140,400),(130,480),(116,560),(102,640),(90,720),(79,800),(74,870)]
def unroll(u): return np.where(np.abs(u)<.9,np.arcsin(np.clip(u,-.9,.9)),np.sign(u)*(1.1198+(np.abs(u)-.9)*1.25))
def arms(a):
    """both sleeves: how far down (card units), how far around (cm), mask"""
    xx,yy,cx,cy=gridc(); out=[]
    for mir in (0,1):
        off,al=band(curve(mx(AX) if mir else AX,s=0),150); off=off if mir else -off; s=120+al*.452; half=np.interp(s,[150,260,430,560,640,720,800],[56,58,58,59,58,50,39])/.452; u=off/half; wide=unroll(u); x=800-cx if mir else cx
        m=np.where(cy<478,(x<armhole(cy)),x<np.interp(cy,[478,520,630,740,806],[204,196,172,140,120])); out.append((s,wide*half/CM,(m&(np.abs(off)<150)).astype(np.float32),u))
    return out
def dial(a,px,py,n=60,s0=None):
    """a brushed watch dial: n rays from the pin, every second one satin. The light stands in two opposite fans and breaks a little on every fold"""
    xx,yy,cx,cy=gridc(); th=np.degrees(np.arctan2(yy-py,xx-px)); r=np.hypot(xx-px,yy-py); w=360./n; sec=((th+90+w/2)/w)%2; edge=np.minimum(np.abs(sec-1),np.minimum(sec,2-sec))*np.radians(w)*r; sat=np.where(sec<1,1.,-1.); s=np.clip(.5+sat*edge/1.5,0,1)*np.clip((r-12)/7,0,1)*(torso() if s0 is None else s0)
    L=np.clip(light(a,12),.25,2.4); f1=light(a,5); g=np.arctan2(1.,1.)                                                      # folds turn the cloth, and with it the angle the light comes back at
    dx=gb(cv2.Sobel(light(a,16).astype(np.float32),cv2.CV_32F,1,0,ksize=5)/128.,9)*260; bend=np.clip(dx,-1,1)*16; T=th+bend
    fan=lambda t0,k,p=2.:np.exp(-np.abs((((T-t0+180)%360)-180)/k)**p); lamp=1.0*fan(-128,30)+.92*fan(52,30)+.22*fan(-40,14)+.22*fan(140,14); far=.55+.45*np.exp(-(r/1000.)**2); near=np.clip(r/46,0,1)**.8; b=base_of(a.astype(np.uint8))
    f=lin(a[...,:3]/255.); Y0=(f*LW).sum(-1); fine=cv2.GaussianBlur(np.random.default_rng(12).normal(0,1,(H,W)).astype(np.float32),(0,0),1.); fine/=fine.std()
    sheen=b*(1.05+5.4*lamp*far*near)*L**.75*(1+.05*fine); matte=Y0*.70; o=a.copy(); y=matte*s*0+Y0*(1-s); y=np.where(s0 is None,1,1)*y; q=(torso() if s0 is None else s0)*np.clip((r-12)/7,0,1); y=Y0*(1-q)+(matte*(1-s/np.maximum(q,1e-4))+sheen*(s/np.maximum(q,1e-4)))*q
    o[...,:3]=enc(np.clip(y,0,1))[...,None]*255; return shade(o,np.exp(-(edge/1.4)**2)*np.clip((r-40)/60,0,1)*q*.30)
def sunray():
    p=plain(); px,py=X(400),Y(388); a=dial(p,px,py); o,b,_,_=collar(a,CLOSED)
    for x in (388,412): o=seam(o,curve([(x,226),(x,300),(x,366)],s=0),1.0,.3,.4)
    z=load('ph/seq-8.1.png'); hw=22; x0=int(round(X(387)))+1; y0,y1=int(Y(193)),int(Y(368)); n=y1-y0; src=z[int(Y(430)):int(Y(430))+n,x0-hw:x0+hw+1,:3]; d=np.abs(np.arange(-hw,hw+1)); m=np.clip((hw-3-d)/5,0,1)[None,:,None]*np.clip((n-np.arange(n))/6,0,1)[:,None,None]; o[y0:y1,840-hw:840+hw+1,:3]=o[y0:y1,840-hw:840+hw+1,:3]*(1-m)+src*m
    o,_=leaf(o,b,CLOSED,1); o,_=leaf(o,b,CLOSED,0); sx,sy=int(X(487)),int(Y(134)); sw,sh=38,int(Y(207))-sy; S=z[sy:sy+sh,sx-sw:sx+sw+1]; lum=grey(S); mm=cv2.GaussianBlur((lum>78).astype(np.uint8)*255,(0,0),1.1).astype(np.float32)/255; mm=np.clip(cv2.dilate(mm,np.ones((3,3),np.uint8))*1.4,0,1); ty=y0-4; q=np.s_[ty:ty+sh,840-sw:840+sw+1]; o[q][...,:3]*=(1-.6*np.roll(np.roll(cv2.GaussianBlur(mm,(0,0),5),5,0),4,1)*(1-mm))[...,None]; o[q][...,:3]=o[q][...,:3]*(1-mm[...,None])+S[...,:3]*mm[...,None]
    bead(o,px,py,.42*CM,stud=True); return o
LV=np.r_[125.,199.,299.,436.,623.,877.,1100.]
def argyle(a,tones=(.42,1.,2.0)):
    """diamonds that grow longer on the way down, three shades, one gold thread through them"""
    xx,yy,cx,cy=gridc(); L=light(a,7); wob=np.clip(np.log(np.maximum(L,.05)),-1.2,1.2); R=np.interp(cy,[180,300,440,520],[244,222,204,198])/.452; c=unroll((xx-X(400))/R)*R*.452/104.; v=np.interp(cy+wob*3,LV,np.arange(len(LV)))
    for s,t2,m,u2 in arms(a): k=m>.5; c=np.where(k,t2*CM*.452/104.,c); v=np.where(k,np.interp(s+wob*3,LV,np.arange(len(LV))),v)
    A,B=c+v,c-v; ia,ib=np.floor(A),np.floor(B); k=((ia+ib)%2).astype(int); t=np.where(k==0,tones[1],np.where((np.floor((A-B))%4)<2,tones[0],tones[2])); hem=np.clip((cy-HEM)/2+.5,0,1); t=cv2.GaussianBlur(t.astype(np.float32),(0,0),.8); t=t*(1-hem)+hem; f=lin(a[...,:3]/255.); o=a.copy(); o[...,:3]=enc(np.clip(f*t[...,None],0,1))*255
    # the thread: through the middle of the diamonds, in small stitches
    G2=lambda q:np.hypot(cv2.Sobel(q.astype(np.float32),cv2.CV_32F,1,0,ksize=3)/8,cv2.Sobel(q.astype(np.float32),cv2.CV_32F,0,1,ksize=3)/8)+1e-5; ga,gb_=G2(A),G2(B); jump=np.maximum(ga,gb_)>.03; jump=cv2.dilate(jump.astype(np.uint8),np.ones((3,3),np.uint8))>0
    da=np.abs((A%1)-.5)/np.clip(ga,.002,.03); db=np.abs((B%1)-.5)/np.clip(gb_,.002,.03); d=np.minimum(da,db); d=np.where(jump,9,d); st=.5+.5*np.cos(2*np.pi*yy/9.5); m=np.clip(1.7-d,0,1)*(1-hem)*(a[...,3]>200); m*=np.clip(st*2.2,.18,1); Lg=np.clip(light(a,6),.3,3)**.55; o=shade(o,np.clip(1-np.abs(d-2.6)/1.8,0,1)*.4*(1-hem)*(1-m)); return put(o,np.clip((.30*Lg)[...,None]*(GLD/GLD.max()),0,1),m)
def long_shadow():
    p=plain(); o=argyle(p); o,b,_,_=collar(o,OPEN,open_=True); xx,yy,cx,cy=gridc()                 # a narrow band closes the edge of the V, mitered at the point
    for mir in (0,1):
        q=[(343,205)]+OPEN['vee'][:-1]+[(400,313),(408,328)]; c=curve(mx(q) if mir else q,s=0); off,al=band(c,26); off=-off if mir else off; m=np.clip(8.5-np.abs(off-8),0,1)*np.clip((400-cx if not mir else cx-400)/.6+.5,0,1)*np.clip((cy-228)/2,0,1); o=shade(o,np.exp(-((off-18.5)/3.5)**2)*.55*(1-m)*(cy>200)); rb=.5+.5*np.cos(2*np.pi*al/7.5); o=cloth(o,m,b*(1.05+.7*G(off,1.5,1.8)-.45*G(off,15,2.)+.22*(rb-.5))*tex(12,90))
    o,_=leaf(o,b,OPEN,1); o,_=leaf(o,b,OPEN,0); return o
# ——— from behind
FALL=dict(top=[(289,138),(296,126),(308,115),(330,107.5),(365,104),(400,103)],end=[(289,138),(284,152),(282,165),(282,178)],low=[(282,178),(310,184),(350,188),(400,190)])
def nape(a,look='knit',top=None):
    """the folded collar from behind: one band, round at the fold, its lower edge standing a little off the back"""
    b=base_of(a.astype(np.uint8)); f=FALL; m=shape([f['top'],mx(f['top'])[::-1],mx(f['end']),mx(f['low']),f['low'][::-1],f['end'][::-1]]); o=drop(a,m,3,9,8,.70); xx,yy,cx,cy=gridc(); dt=dist(f['top']+mx(f['top'])[::-1][1:]); dl=dist(f['low']+mx(f['low'])[::-1][1:]); de=np.minimum(dist(f['end']),dist(mx(f['end']))); side=(cx-400)/110.
    if look=='satin': y=.40+3.4*G(dt,30,20)+1.2*G(dl,30,14)+.5*G(dl,3,2.)
    else: y=1.0+1.5*G(dt,10,12)+.45*G(dt,40,34)+.55*G(dl,3.4,2.)-.5*G(dl,0,1.5)-.2*G(dl,8,3.5)
    y=(y+1.6*G(dt,1,2.4)+2.6*G(de,1,5)+.8*G(de,8,12))*(1-.16*side)*(1-.35*np.clip(np.abs(side)-.55,0,1)); return cloth(o,m,np.clip(y,.06,None)*b*(tex(90,30) if look!='satin' else 1+.25*(tex(90,30)-1)),(1,1,1))
def back(kind):
    a=shift(hflip(plain()),1,0)
    if kind=='pl18': a=argyle(a)
    if kind=='pl06':                                                    # one ray, as wide as the rays in front, from the eyelet to the hem
        xx,yy,cx,cy=gridc(); py=Y(206); d=np.abs(np.degrees(np.arctan2(xx-X(400),yy-py))); r=np.hypot(xx-X(400),yy-py); s=np.clip((3.-d)*np.radians(1)*r/1.5+.5,0,1)*(yy>py)*np.clip((HEM-cy)/1.2+.5,0,1); L=np.clip(light(a,12),.25,2.4); b=base_of(a.astype(np.uint8)); u=(xx-X(400))/np.maximum(np.radians(3.)*r,1); f=lin(a[...,:3]/255.); y=b*(1.5+3.2*np.exp(-((cy-360)/120.)**2)+2.2*np.exp(-((cy-660)/90.)**2))*(1-.18*u)*L**.75; a=put(a,np.repeat(np.clip(y,0,1)[...,None],3,2),s.astype(np.float32)); a=shade(a,np.exp(-(((3.-d)*np.radians(1)*r)/1.5)**2)*(yy>py)*(cy<HEM)*.35)
        return eyelet(nape(a),400,206)
    a=nape(a)
    if kind=='pl18': return eyelet(a,400,206)
    from knits import noonline
    c=np.stack([np.full(900,X(400)),np.linspace(Y(212),Y(866),900)],1).astype(np.float32); w=.40; off,al=band(c,w*CM/2+7); hw=w*CM/2; m=np.clip(hw+.5-np.abs(off),0,1); v=np.clip(-off/hw,-1,1); L=np.clip(light(a,9),.3,3)**.8; k=.062*(.30+1.1*np.clip(.25-v*.9,0,1.2))*L; sh=np.clip(1-np.abs(-off-(hw+2.4))/3.6,0,1)*.62; o=shade(a,sh*(1-m)); o=put(o,k[...,None]*np.float32([1.02,1,.98]),m); return eyelet(o,400,206)
if __name__=='__main__':
    J={'pf':lambda:('blank/pf.png',plain()),'pl12':lambda:('done/pl12-f.png',two_hands()),'pl06':lambda:('done/pl06-f.png',sunray()),'pl18':lambda:('done/pl18-f.png',long_shadow()),'pl06b':lambda:('done/pl06-b.png',back('pl06')),'pl12b':lambda:('done/pl12-b.png',back('pl12')),'pl18b':lambda:('done/pl18-b.png',back('pl18'))}
    for k in sys.argv[1:] or J: f,o=J[k](); cv2.imwrite(D+f,finish(o)); print(k,flush=True)
