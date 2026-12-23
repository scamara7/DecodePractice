from kit import *
from ver import B,feet
def lanc(xa,xb,spring,apex):
    """two circular haunches tangent to the legs at the spring line, meeting at apex"""
    s=xb-xa; h=spring-apex; R=(h*h+s*s/4)/s; a=math.degrees(math.atan2(-h,-(R-s/2)))%360
    L=arc(xa+R,spring,R,180,a,n=220); return np.vstack([L,np.c_[xa+xb-L[::-1,0],L[::-1,1]]])
def ver(sp=640,ov=236,w=138,g=34,H=1150,crown=86,acr=128,sA=640,over=70,fl=16,fh=260,parts=False,s2=None):
    a0,a1=0,sp; p0=sp-ov; p1=p0+sp; r=(sp+w)/2
    o=lanc(a0-w/2,a1+w/2,sA,0); i=lanc(a0+w/2,a1-w/2,s2 or sA,acr)
    A=U([poly([(a0-w/2,H)],o,[(a1+w/2,H),(a1-w/2,H)],i[::-1],[(a0+w/2,H)]),feet(a0,w,H,fl,fh),feet(a1,w,H,fl,fh)])
    cy=over+r; c=p0+sp/2
    P=U([poly([(p0-w/2,H)],arc(c,cy,r,180,360),[(p1+w/2,H),(p1-w/2,H)],arc(c,cy,r-w,180,360,ry=cy-over-crown)[::-1],[(p0+w/2,H)]),feet(p0,w,H,fl,fh),feet(p1,w,H,fl,fh)])
    if parts: return A,P
    X=box(p0-w,-999,a1+w,cy+200)
    return U([A.difference(B(P,g).intersection(X)),P])
if __name__=='__main__':
    v=[dict(),dict(sA=700,over=100,acr=140),dict(sA=700,over=100,w=152,ov=252,crown=80,acr=136,H=1160),dict(sA=660,over=80,w=150,ov=240,fl=0,crown=90,acr=136,g=38),dict(sA=700,over=90,w=138,ov=226,crown=70,acr=118,fl=30,fh=200,sp=660),dict(sA=760,over=130,w=146,ov=236,crown=80,acr=140,H=1200,fl=18)]
    gs=[ver(**k) for k in v]
    save('ver3.png',contact([tile(g,620) for g in gs]+[on(resize(tile(g,k),k,k),'#fff') for k in (32,) for g in gs[:3]],3))
