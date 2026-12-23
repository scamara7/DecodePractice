from kit import *
def negM(simple=False, isl=True, H=1000,Wd=1040,notch=330,base=False):
    c=530
    body=poly([(0,0),(c-150,0),(c,notch),(c+150,0),(Wd,0),(Wd,H),(0,H)])
    # A cut
    a0,a1=150,455; ax=(a0+a1)/2; t=150
    A=poly([(ax-14,t),(ax+14,t),(a1,H+1),(a0,H+1)])
    w=78
    if not simple:
        # inner island
        def side(y,off): return ( (a1-ax-14)*(y-t)/(H-t)+14-off)
        o=w/ math.cos(math.atan((a1-ax)/(H-t)))
        yb=700; bt=62
        ys=t+ (o-14)*(H-t)/(a1-ax-14)
        I=poly([(ax,ys),(ax+side(yb,o),yb),(ax-side(yb,o),yb)])
        J=poly([(ax-side(yb+bt,o),yb+bt),(ax+side(yb+bt,o),yb+bt),(ax+side(H,o),H+1),(ax-side(H,o),H+1)])
        A=A.difference(U([I,J]))
    p0=600; pr=170; pw=95; ph=480
    r=ph/2-0; 
    P=U([box(p0,t,p0+pw,H+1), poly([(p0,t),(p0+110,t)],arc(p0+110,t+190,190,-90,90),[(p0,t+380)])])
    if not simple: P=P.difference(poly([(p0+pw,t+80),(p0+115,t+80)],arc(p0+115,t+190,110,-90,90),[(p0+pw,t+300)]))
    return body.difference(U([A,P]))
def straddle(w=120,w2=72,g=26,k=.5):
    # big M, A and P chained through the legs
    x0,x1=300,1000; H=1000; cx=(x0+x1)/2
    Ml=box(x0-w/2,0,x0+w/2,H); Mr=box(x1-w/2,0,x1+w/2,H)
    V=U([st([(x0,-60),(cx,560)],w*.8),st([(x1,-60),(cx,560)],w*.8)]).intersection(box(x0-w/2,0,x1+w/2,2000))
    M=U([Ml,Mr,V])
    ya=330; yb=870; s=215
    a=st([(x0-s,yb),(x0,ya),(x0+s,yb)],w2); ab=st([(x0-s*.66,700),(x0+s*.66,700)],w2*.8)
    px=x1-150; 
    ps=box(px-w2/2,ya,px+w2/2,yb+0); pbw=st(join((px,ya+36),(px+190,ya+36),arc(px+190,ya+36+140,140,-90,90),(px,ya+316)),w2)
    # weave: A apex over M leg, bar under. P top over, bottom under
    A=U([a,ab]); P=U([ps,pbw])
    top=box(0,0,1400,560); 
    bot=box(0,560,1400,1400)
    M2=M.difference(U([a,pbw.intersection(top)]).buffer(g,join_style=2))
    A2=U([a,ab.difference(Ml.buffer(g,join_style=2))])
    P2=U([ps,pbw.intersection(top),pbw.intersection(bot).difference(Mr.buffer(g,join_style=2))])
    return U([M2,A2,P2])
def archM2(w=140,w2=60,notch=430,g=34):
    # deep-valley: straight pointed A half + round P half on common pier
    H=1000; xl=70; pier=500; xr=930; ax=285
    A=U([st([(xl-10,H+60),(ax,20)],w),st([(ax,20),(pier-8,H*1.0)],w)]).intersection(box(-300,-400,pier+w/2,H))
    r=(xr-pier)/2
    P=st(join((pier,H),(pier,r+70),arc(pier+r,r+70,r,180,360),(xr,H)),w)
    bar=box(130,690,pier,690+w2)
    y=600
    pb=st(join((pier,y),(pier+r,y),arc(pier+r,y-r,r,90,0)),w2)
    return U([A,P,bar,pb]).difference(box(xr-w,y+w2/2,xr+w,y+w2/2+g))
gs=[negM(),negM(True),straddle(),archM2(), straddle(150,54,22)]
save('s2.png',contact([tile(g,420) for g in gs]+[on(resize(tile(g,32),32,32),'#fff') for g in gs],5))
