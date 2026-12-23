from kit import *
def outer(x,s,a,T,B,hair,xc,run=None,k=.7):
    """right outer stem at x: connector rises 45deg from xc; diamond head & outward foot"""
    h=s/2; run=(s+a)*k
    # head
    top=(x+h-(s+a-run),T)          # apex
    tr_=(x+h,T+(s+a-run))
    Lx=x-h-a; Ly=T+(top[0]-Lx)
    jy=Ly+(Lx-xc)
    # foot
    rc=(x+h+a,B-run); bc=(x+h+a-run,B); lc=(x-h,B-(bc[0]-(x-h)))
    pts=[(xc,jy),top,tr_,(x+h,rc[1]-a),rc,bc,lc,(x-h,Ly+a),(Lx+hair/2,Ly+hair/2),(xc,jy+hair)]
    return P(*pts),jy
def sym(sp=186,s=100,a=46,T=-250,B=250,hair=34,bt=-250,bb=600,bw=52,wy=-90,k1=6,k2=8,ocu=28,oy=-90,kf=.7,cap=None):
    o,jy=outer(sp,s,a,T,B,hair,10,k=kf)
    if cap=='gable': top=[(0,bt),(bw,bt+bw)]
    else: top=[(0,bt),bow((0,bt),(bw,wy),k1)]
    bl=path(*top,(bw,wy),bow((bw,wy),(0,bb),k2)); bl=U(bl,M(bl))
    g=S(U(bl,o))
    if ocu: g=g.difference(Point(0,oy).buffer(ocu))
    return g
def void(sp=206,s=104,a=46,T=-250,B=250,cw=78,oy=-130,r=34,bb=520,vw=17,open_=False):
    o,jy=outer(sp,s,a,T,B,40,10)
    bl=path((0,-250),(cw,-250+cw),(cw,150),bow((cw,150),(0,bb),4))
    g=S(U(o,bl))
    v=path((0,oy),(vw,oy),bow((vw,oy),(0,bb-120),3)); v=S(v)
    return g.difference(U(v,Point(0,oy).buffer(r)))
row([sym(cap='gable'),sym(bt=-470,oy=-110),sym(cap='gable',bt=-300,hair=60,a=40,bw=58,bb=520)],'s3a.png',560)
row([void(),void(oy=-160,r=26,vw=26),sym(sp=150,bw=40,s=84,a=34,bt=-420,bb=640,hair=30,ocu=20,oy=-90)],'s3b.png',560)
