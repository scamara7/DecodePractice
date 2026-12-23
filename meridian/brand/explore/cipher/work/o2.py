from kit import *
def wedge(x,y,w,sl,sr,h,up=False,tip=16):
    """Latin wedge serif under a stem of width w centred x at baseline y; sl/sr reach beyond stem"""
    s=-1 if up else 1
    L=bez((x-w/2,y-s*h),(x-w/2-sl*.12,y-s*h*.42),(x-w/2-sl,y-s*tip),n=30)
    R=bez((x+w/2+sr,y-s*tip),(x+w/2+sr*.12,y-s*h*.42),(x+w/2,y-s*h),n=30)
    return poly(L,[(x-w/2-sl,y),(x+w/2+sr,y)],R)
def bar(p,q,w0,w1=None):
    p,q=np.array(p,float),np.array(q,float); w1=w1 or w0; d=(q-p)/np.hypot(*(q-p)); n=np.array([-d[1],d[0]])
    return poly([p+n*w0/2,q+n*w1/2,q-n*w1/2,p-n*w0/2])
def slab(p,q,hw0,hw1):  # diagonal defined by HORIZONTAL half widths
    return poly([(p[0]-hw0,p[1]),(p[0]+hw0,p[1]),(q[0]+hw1,q[1]),(q[0]-hw1,q[1])])
def cipher(**k):
    c=dict(x0=300,x1=1120,w=150,v=600,dw=92,ya=430,yb=1000+90,s=225,thin=54,thick=100,g=24,pin=215,H=1000,barY=850); c.update(k)
    o=type('o',(),c); cx=(o.x0+o.x1)/2; T=0
    # M : outer stems + V sharpened to a point
    Ml=U([box(o.x0-o.w/2,T,o.x0+o.w/2,o.H),wedge(o.x0,o.H,o.w,80,80,95)])
    Mr=U([box(o.x1-o.w/2,T,o.x1+o.w/2,o.H),wedge(o.x1,o.H,o.w,80,80,95)])
    e=o.w/2
    V=poly([(o.x0-e,T),(o.x0+e+22,T),(cx,o.v-190),(o.x1-e-22,T),(o.x1+e,T),(o.x1+e,T+10),(cx,o.v+20),(o.x0-e,T+10)]) if False else \
      poly([(o.x0-e,T),(o.x0+e+18,T),(cx,o.v-215),(o.x1-e-18,T),(o.x1+e,T),(o.x1-e*.2,T+150),(cx,o.v),(o.x0+e*.2,T+150)])
    sl=U([wedge(o.x0-e+40,T,80,85,0,85,up=True),wedge(o.x1+e-40,T,80,0,85,85,up=True)])
    M=U([Ml,Mr,V,sl])
    # A
    ax=o.x0; at=o.ya; ab=o.yb; h=ab-at
    sec=math.hypot(h,o.s)/h
    lw,rw=o.thin*sec/2,o.thick*sec/2
    Al=slab((ax-6,at),(ax-o.s,ab),lw,lw); Ar=slab((ax+rw-20,at),(ax+o.s,ab),rw,rw)
    Atop=box(0,at,3000,3000)
    A=U([Al,Ar,wedge(ax-o.s,ab,lw*2,62,62,72),wedge(ax+o.s,ab,rw*2,56,56,72)])
    t=(o.barY-at)/h
    Ab=box(ax-o.s*t,o.barY-o.thin*.45,ax+o.s*t+10,o.barY+o.thin*.45)
    # P
    px=o.x1-o.pin; ps=U([box(px-o.thick/2,at,px+o.thick/2,ab),wedge(px,ab,o.thick,58,58,72),wedge(px-o.thick/2+30,at,60,60,0,66,up=True)])
    bt=at; bb=barb=o.barY+o.thin*.45; ry=(bb-bt)/2; mx=px+o.pin+10; rx=o.s-0
    outer=poly([(px,bt),(mx,bt)],arc(mx,bt+ry,rx,-90,90,ry=ry),[(px,bb)])
    iy=ry-o.thin*.9; ix=rx-o.thick*1.02
    inner=poly([(px,bt+o.thin*.9),(mx-10,bt+o.thin*.9)],arc(mx-10,bt+ry,ix+10,-90,90,ry=iy),[(px,bb-o.thin*.9)])
    bowl=outer.difference(inner)
    mid=bt+ry
    up,dn=box(-999,-999,3000,mid),box(-999,mid,3000,3000)
    B=lambda s: s.buffer(o.g,join_style=2,mitre_limit=3)
    overL=U([Al,Ar]); 
    M2=M.difference(B(overL)).difference(B(bowl.intersection(up)))
    # keep M where it goes OVER: A bar and P lower bowl
    leg=box(o.x1-o.w/2,0,o.x1+o.w/2,o.H)
    M2=U([M.difference(B(overL)).difference(B(outer.intersection(up).difference(inner)))])
    P2=U([ps,bowl.intersection(up),bowl.intersection(dn).difference(B(leg))])
    A2=U([A,Ab.difference(B(box(o.x0-o.w/2,0,o.x0+o.w/2,o.H)))])
    P2=P2.difference(Polygon()); 
    return U([M2,A2,P2]),dict(M=M,A=U([A,Ab]),P=U([ps,bowl]))
if __name__=='__main__':
    v=[cipher(),cipher(w=170,dw=1,thin=60,thick=84),cipher(yb=1000,H=1090,ya=380,barY=780),cipher(ya=300,x1=1200,pin=220,yb=1090,v=560,barY=790)]
    gs=[a[0] for a in v]
    save('o2.png',contact([tile(g,560) for g in gs]+[on(resize(tile(g,48),48,48),'#fff') for g in gs],4))
