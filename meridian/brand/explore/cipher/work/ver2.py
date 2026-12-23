from kit import *
from ver import B,feet
def lanc(xa,xb,spring,apex,bul,run,slope):
    m=(xa+xb)/2; s=xb-xa; h=spring-apex
    L=bez((xa,spring),(xa,spring-h*bul),(m-s*run,apex+s*run*slope),(m,apex),n=200)
    return np.vstack([L,np.c_[2*m-L[::-1,0],L[::-1,1]]])
def ver(sp=640,ov=250,w=150,g=34,H=1160,crown=78,acr=150,sA=620,over=100,fl=20,fh=230,bul=.55,run=.2,slope=1.05,slopei=None,bars=0,b=44,barY=760,py=640,asy=0,parts=False,small=0):
    a0,a1=0,sp; p0=sp-ov; p1=p0+sp; r=(sp+w)/2
    o=lanc(a0-w/2,a1+w/2,sA,0,bul,run,slope); i=lanc(a0+w/2,a1-w/2,sA,acr,bul,run,slopei or slope)
    A=U([poly([(a0-w/2,H)],o,[(a1+w/2,H),(a1-w/2,H)],i[::-1],[(a0+w/2,H)]),feet(a0,w,H,fl,fh),feet(a1,w,H,fl,fh)])
    cy=over+r; c=p0+sp/2
    oo=arc(c,cy,r,180,360); ii=arc(c,cy,r-w,180,360,ry=cy-over-crown)
    P=U([poly([(p0-w/2,H)],oo,[(p1+w/2,H),(p1-w/2,H)],ii[::-1],[(p0+w/2,H)]),feet(p0,w,H,fl,fh),feet(p1,w,H,fl,fh)])
    if parts=='raw': return A,P
    X=box(p0-w,-999,a1+w,cy+200)
    A2=A.difference(B(P,g).intersection(X)); G=[A2,P]
    if bars:
        G.append(box(a0,barY-b/2,p0,barY+b/2))
        # bowl return: outer from last leg's outside, inner from its inside, both landing on A's leg
        x0=a1; X1=p1+w/2; X2=p1-w/2; ys=cy+60
        co=np.vstack([bez((X1,ys),(X1,ys+(py-ys)*.62),(X1-(X1-x0)*.42,py+b/2),(x0,py+b/2))])
        ci=np.vstack([bez((X2,ys),(X2,ys+(py-ys)*.62),(X2-(X2-x0)*.42,py-b/2),(x0,py-b/2))])
        bowl=poly(co,ci[::-1]); under=poly(co,[(x0,H+9),(X1,H+9)])
        G=[A2,P.difference(LineString(co).buffer(g,cap_style=2).intersection(under).intersection(box(X2-1,0,X1+99,H))) if bars==2 else P,G[2],bowl.difference(A2)]
    return U(G)
if __name__=='__main__':
    v=[dict(),dict(bars=1),dict(bars=2),dict(slope=1.4,acr=190,sA=680,over=130,run=.17,bul=.5,w=150),dict(slope=1.2,acr=165,over=120,fl=34,fh=170,crown=66,w=146),dict(slope=1.2,acr=165,over=120,fl=34,fh=170,crown=66,w=146,bars=2,b=40,py=680,barY=800)]
    gs=[ver(**k) for k in v]
    save('ver2.png',contact([tile(g,620) for g in gs]+[on(resize(tile(g,k),k,k),'#fff') for k in (48,24) for g in gs],6))
