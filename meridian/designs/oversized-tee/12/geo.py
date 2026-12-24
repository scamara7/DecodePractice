"""GRAND COMPLICATION geometry (cm, centre 0,0, y UP, 12 o'clock = +y). Shared by the Blender scene and the glass painter."""
import math, functools, numpy as np, shapely, shapely.geometry as sg, shapely.affinity as sa, shapely.ops as so
R=26.; NW,NP=60,20; RA=19.62
def pol(r,deg): a=math.radians(deg); return (r*math.sin(a), r*math.cos(a))      # clockwise from 12
def disc(r,x=0,y=0,n=None):
    n=n or int(np.clip(r*60,48,720)); t=np.linspace(0,2*np.pi,n,endpoint=False); return sg.Polygon(np.stack([x+r*np.cos(t),y+r*np.sin(t)],1))
def ann(a,b): return disc(b).difference(disc(a))
def rot(s,deg): return sa.rotate(s,-deg,origin=(0,0))                            # clockwise
def around(s,n=12,ph=0): return so.unary_union([rot(s,360*i/n+ph) for i in range(n)])
@functools.lru_cache(None)
def train():
    """24 wheels in a closed ring, really in mesh. Returns module, Rb, wheel phase, pinion phase (degrees)"""
    best=None
    for Rb in np.linspace(RA-.6,RA+2.2,4001):
        d=math.sqrt(RA**2+Rb**2-2*RA*Rb*math.cos(math.radians(15))); 
        fw=math.degrees(math.acos((RA**2+d*d-Rb**2)/(2*RA*d))); fp=180-15-fw; k=2*(NW*fw+NP*fp)/360; e=abs(k-round(k)); m=2*d/(NW+NP)
        s=e*200+abs(m-.131)*60+abs(Rb-20.3)*.3
        if best is None or s<best[0]: best=(s,m,Rb,fw,fp,k)
    return best
def tooth_ring(teeth,m,n=9,add=.96,ded=1.3,hw=.225):
    rp=teeth*m/2; pa=2*np.pi/teeth; P=[]
    for i in range(teeth):
        a=i*pa; root=rp-ded*m; h=hw*pa; P+=[(root,a-h*1.02),(rp-.25*m,a-h)]
        for t in np.linspace(-1,1,n): P.append((rp+add*m*(1-abs(t)**2.4),a+h*t))
        P+=[(rp-.25*m,a+h),(root,a+h*1.02)]
    q=np.array(P); return np.stack([q[:,0]*np.sin(q[:,1]),q[:,0]*np.cos(q[:,1])],1)       # tooth 0 at 12 o'clock
def pointed(w,y0,y1,acute=1.0):
    """pointed arch opening: base y0, apex y1, width w (straight sides, radius w*acute)"""
    Rr=w*acute; a=math.acos((Rr-w/2)/Rr); rise=Rr*math.sin(a); ys=y1-rise; t=np.linspace(0,a,40); r=np.stack([w/2-Rr+Rr*np.cos(t),ys+Rr*np.sin(t)],1)
    return sg.Polygon(np.vstack([[[-w/2,y0],[w/2,y0]],r,(r*[-1,1])[::-1][1:]]))
def wheel(kind=0):
    s,m,Rb,*_=train(); rp=NW*m/2; g=sg.Polygon(tooth_ring(NW,m)); ro=rp-1.3*m-.30; sp=(6,5,8)[kind%3]
    # crossings: each window a little pointed arch, with an eye between the points
    T=math.tan(math.pi/sp); bar=.17; d=.95; W=2*(T*(ro*.72))-bar*1.1; win=sg.Polygon([(0,0),(ro*2*T,ro*2),(-ro*2*T,ro*2)]).buffer(-bar,join_style='mitre')
    win=win.intersection(pointed(W,.1,ro,.80 if sp<8 else 1.0)).difference(disc(d)).buffer(-.10).buffer(.10); g=g.difference(around(win,sp))
    mid=360/sp/2; x=ro-.30; q=sg.Point(pol(x,mid)).distance(around(win,sp))-.13
    if q>.10: g=g.difference(around(disc(q,*pol(x,mid)),sp))
    return g
def pinion():
    s,m,Rb,*_=train(); return sg.Polygon(tooth_ring(NP,m)).difference(around(disc(.17,0,.66),5))
s_,MOD,RB,FW,FP,K_=train()
def at(shape,r,ang,spin=0): x,y=pol(r,ang); return sa.translate(rot(shape,ang+spin),x,y)
@functools.lru_cache(None)
def phases(wspin=1.7):
    """turn the pinions so that every tooth falls in a gap; the whole ring is then in mesh"""
    W=sg.Polygon(tooth_ring(NW,MOD)); P=sg.Polygon(tooth_ring(NP,MOD)); A=at(W,RA,15,wspin); B=at(W,RA,-15,wspin); best=min(((at(P,RB,0,q).intersection(A).area+at(P,RB,0,q).intersection(B).area),q) for q in np.linspace(0,18,181)); return wspin,best[1],best[0]
BASE=7.55; APEX=RB-NP*MOD/2-MOD-.42
def petal(inset=0.):
    """outer line of one petal opening at 12 o'clock (before cusping); inset grows the bar inward"""
    half=math.tan(math.radians(15)); b=.94
    wedge=sg.Polygon([(0,-b/half*1.03),(40*half,40-b/half*1.03),(-40*half,40-b/half*1.03)])
    arch=pointed(6.75,0,APEX,.86); p=wedge.intersection(arch).difference(disc(BASE)); return p.buffer(-inset,join_style='mitre') if inset else p
def cusped(inset=.30):
    """the glass opening: a lancet with a pointed trefoil head cut in stone"""
    p=petal(inset); y=APEX-4.55; head=[pointed(2.75,y-.2,APEX-.40-inset*.4,1.25),disc(1.62,1.38,y+.10),disc(1.62,-1.38,y+.10),disc(1.2,0,y+.6)]
    body=p.intersection(sg.box(-9,0,9,y-.30)).buffer(-.55).buffer(.55).union(p.intersection(sg.box(-9,0,9,BASE+2))); return so.unary_union(head+[body]).intersection(p).buffer(.05).buffer(-.05).buffer(-.05).buffer(.05)
def slot(r0,r1,a0,a1,rd=.12):
    t=np.linspace(a0,a1,24); return sg.Polygon([pol(r1,a) for a in t]+[pol(r0,a) for a in t[::-1]]).buffer(-rd).buffer(rd)
TR0,TR1=24.28,25.12      # minute track glass
def track_holes():
    S=[]; 
    for i in range(12):
        c=30*i; S.append(('hour',i,disc(.56,*pol((TR0+TR1)/2,c))))
        for k in range(4): S.append(('min',i*4+k,slot(TR0,TR1,c+3.35+k*5.95,c+3.35+k*5.95+5.45)))
    return S
def track(): return ann(23.86,25.5).difference(so.unary_union([s for *_,s in track_holes()]))
def tracery():
    """lower stone-like layer: arches, mullions, inner ring, spandrel ribs"""
    plate=around(petal(-.36).difference(cusped(.0)))
    # mullion feet and outer ring
    ring=ann(23.7,24.0); stem=around(sg.box(-.42,7,.42,15.2),12,15); inner=ann(6.75,7.75)
    keep=so.unary_union([ring,stem,inner,plate]); return keep.difference(around(cusped(.0))).buffer(-.03).buffer(.03)
def bridge():
    """upper bridge over each mullion: a pointed foot on the inner ring, a long waist, an eye round the jewel of its wheel (drawn at 12, used at 15 deg)"""
    y0=6.95; L=RA-y0; y=np.linspace(y0,RA,260); u=(y-y0)/L
    foot=.62*np.clip(u/.055,0,1)**.62*np.exp(-np.clip((u-.055)/.10,0,9)**1.5); waist=.285+.05*u; shoulder=.42*np.exp(-((1-u)/.085)**1.3); hw=np.where(u<.055,np.maximum(foot,1e-3),np.maximum(waist,foot+waist*(1-np.exp(-(u-.055)/.05))*.6)+shoulder)
    b=sg.Polygon(np.vstack([np.stack([hw,y],1),np.stack([-hw,y],1)[::-1]])).buffer(0); return so.unary_union([b,disc(1.02,0,RA)]).buffer(-.05).buffer(.30).buffer(-.25)
def dial_ring(): return ann(5.72,6.86).difference(around(sg.box(-.055,6.05,.055,6.55),60)).difference(around(disc(.17,0,6.3),12))
def rim():
    t=np.linspace(0,2*np.pi,4320,endpoint=False); r=R-.05+.05*np.cos(t*288); return sg.Polygon(np.stack([r*np.cos(t),r*np.sin(t)],1)).difference(disc(25.3))
if __name__=='__main__':
    print(phases()); print('train',train(),'wheel r',NW*MOD/2,'outer',RA+NW*MOD/2+MOD,'pinion',NP*MOD/2,'apex',APEX,'RB',RB)
