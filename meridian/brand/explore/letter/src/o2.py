from geo import *
H,S,h=900,158,44      # cap height, stem, thin
L_,B_=66,40           # wedge reach, wedge depth
sg=3
def w4(P,x0,x1,y,up=1,l=L_,r=L_,b=B_):
    f=lambda v:y+up*v; g=sg*up
    return P.shape((x0-l,y),(x1+r,y),('b',x1,f(b),g) if r else (x1,f(b)),(x0,f(b)),('b',x0-l,y,g) if l else (x0,y))
def I(o=190,mode='wedge'):
    P=Pen()
    if mode=='blade': return P,P.shape((S/2,-o-60),('b',S,60,-6),(S,H-60),('b',S/2,H+o+60,-6),('b',0,H-60,-6),(0,60),('b',S/2,-o-60,-6)),S
    return P,U(box(0,-o,S,H+o),w4(P,0,S,-o),w4(P,0,S,H+o,-1)),S
def D():
    P=Pen(); W=500; q=22
    b=P.shape((S-2,0),(S+q,0),('b',W,H/2,-66),('b',S+q,H,-66),(S-2,H))
    c=P.shape((S,h+4),('b',W-S+4,H/2,-52),('b',S,H-h-4,-52))
    return P,U(b.difference(c),box(0,0,S,H),w4(P,0,S,0,1,L_,0),w4(P,0,S,H,-1,L_,0)),W
def E():
    P=Pen(); W=390; m=H*.52
    g=U(box(0,0,S,H),w4(P,0,S,0,1,L_,0),w4(P,0,S,H,-1,L_,0),box(S-1,0,W-30,h),box(S-1,H-h,W-30,H),box(S-1,m-h/2,W-90,m+h/2))
    g=U(g,P.shape((W-104,H-h),(W-104,H),(W,H),(W-8,H-236),('b',W-104,H-h,-12)))
    g=U(g,P.shape((W-104,h),(W-104,0),(W+26,0),(W+14,262),('b',W-104,h,16)))
    g=U(g,P.shape((W-150,m-h/2),('b',W-72,m-84,-4),(W-72,m+84),('b',W-150,m+h/2,-4)))
    return P,g,W+16
def R():
    P=Pen(); W=462; m=H*.45; mid=(H+m)/2; q=26
    b=P.shape((S-2,m),(S+q,m),('b',W,mid,-30),('b',S+q,H,-34),(S-2,H))
    c=P.shape((S,m+h),('b',W-S+2,mid,-24),('b',S,H-h-4,-26))
    leg=P.shape((S+20,m+26),(S+60,m+60),(S+130,m+60),('b',W+96,0,-34),(W-92,0),('b',S+20,m+26,20))
    return P,U(b.difference(c),box(0,0,S,H),w4(P,0,S,0),w4(P,0,S,H,-1,L_,0),leg),W+60
def arch(P,W,ax,top,tl,tr,so=30,si=26,ia=None,drop=150,y0=0):
    out=P.shape((0,y0),('b',ax,top,so),('b',W,y0,so))
    inn=P.shape((tl,y0-1),('b',ia,top-drop,si),('b',W-tr,y0-1,si))
    return out,inn
def A():
    P=Pen(); W=520; tl,tr=h+4,S+6; out,inn=arch(P,W,228,H+28,tl,tr,36,31,203,200)
    y=H*.265; bar=box(0,y,W,y+h).intersection(out)
    s=U(Polygon([(-L_,0),(tl+L_-6,0),(tl+1,B_),(8,B_)]),Polygon([(W-tr-L_+6,0),(W+L_,0),(W-7,B_),(W-tr-1,B_)]))
    return P,U(out.difference(inn),bar,s),W
def N():
    P=Pen(); W=530; n=h+4; x0=26; vb=-34
    dg=Polygon([(-L_+14,H),(140,H),(W-n,150),(W,150),(W,vb),(x0+n-2,H-262),(x0,H-190),(x0,H-50)])
    return P,U(box(x0,0,x0+n,H-120),box(W-n,140,W,H),dg,w4(P,x0,x0+n,0),w4(P,W-n,W,H,-1)),W
def M():
    P=Pen(); W=742; n=h+4; x0=26; vx=342; xr=W-S; vb=-34
    out=P.shape((-28,H),('b',vx,vb,-14),('b',xr+52,H,-14),(-28,H))
    inn=P.shape((128,H+1),('b',363,vb+268,-9),('b',xr-6,H+1,-11),(128,H+1))
    v=U(out.difference(inn).difference(box(-300,-99,x0,H+9)),Polygon([(-L_+14,H),(60,H),(60,H-90),(x0,H-90),(x0,H-50)]))
    return P,U(box(x0,0,x0+n,H-60),box(xr,0,W,H),v,w4(P,x0,x0+n,0),w4(P,xr,W,0),w4(P,xr,W,H,-1,0,L_)),W
if __name__=='__main__':
    from view import *
    L=[]
    for md in('wedge',):
        G=[M(),E(),R(),I(mode=md),D(),I(mode=md),A(),N()]
        gap=[156,112,112,152,116,146,142] if md=='wedge' else [142,100,70,130,84,100,112]
        x=0;it=[]
        for k,(P,g,w) in enumerate(G): it.append((P,g,x,0)); x+=w+(gap[k] if k<7 else 0)
        fn='../option2.svg' if md=='wedge' else 'c_blade.svg'
        W,HH,_=write(fn,it); look(fn,'c2.png')
