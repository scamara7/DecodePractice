"""MERIDIAN living wordmark. wordmark_path(hour, height=100) -> (svg_path_d, width)
Hand-computed parametric capitals. Units: cap height H=100, y up; flipped on output."""
import math, os, sys
sys.path.append(os.path.join(os.path.dirname(os.path.abspath(__file__)),'vendor'))
import pathops
H=100.; EQ=46.            # cap height; the one latitude every joint sits on
TOTAL=440.                # the word is the same length at every hour
WORD="MERIDIAN"
STEM=12.4; THIN=5.4; FL=2.8; FH=47.; CUP=.9; MV=34.; ABAR=31.

# ---------- pen ----------
class P:
    def __init__(s): s.p=pathops.Path()
    def M(s,x,y): s.p.moveTo(x,y); return s
    def L(s,x,y): s.p.lineTo(x,y); return s
    def C(s,*a): s.p.cubicTo(*a); return s
    def Z(s): s.p.close(); return s
def poly(*pts):
    q=P().M(*pts[0])
    for p in pts[1:]: q.L(*p)
    return q.Z().p
def join(*ps):
    r=pathops.Path()
    for p in ps: r=pathops.op(r,p,pathops.PathOp.UNION)
    return r
def cut(a,b): return pathops.op(a,b,pathops.PathOp.DIFFERENCE)

# ---------- shared strokes ----------
def stem(x,s,bl=None,br=None,tl=None,tr=None,cb=None,ct=None,k=0.):
    """A meridian. Full-height entasis: thinnest at the waist, opening on one long
    curve into cupped, knife-pointed ends. k shears it (legs of A, R)."""
    bl,br,tl,tr=[FL if v is None else v for v in (bl,br,tl,tr)]
    cb=CUP if cb is None else cb; ct=CUP if ct is None else ct
    X=lambda x,y:(x+k*y,y)
    def side(q,x0,f,up):   # half side waist<->tip. f signed
        yt=H if up else 0; d=1 if up else -1
        yw=yt-d*FH
        a=X(x0,yt-d*FH*.42); b=X(x0+f*.34,yt-d*FH*.13); t=X(x0+f,yt); w=X(x0,yw)
        return a,b,t,w
    q=P(); a,b_,t,w=side(q,x,-tl,True); q.M(*w).C(*a,*b_,*t)
    r=side(q,x+s,tr,True); q.C(*X(x+s*.25,H-ct),*X(x+s*.75,H-ct),*r[2]); q.C(*r[1],*r[0],*r[3])
    r=side(q,x+s,br,False); q.L(*r[3]).C(*r[0],*r[1],*r[2])
    r=side(q,x,-bl,False); q.C(*X(x+s*.75,cb),*X(x+s*.25,cb),*r[2]); q.C(*r[1],*r[0],*r[3])
    return q.Z().p
def arm(x0,x1,y,t,drop,sgn,lean):
    """horizontal blade ending in a triangular wedge; sgn -1 hangs from y, +1 stands on y"""
    L=x1-x0; r=min(L*.55,19)
    q=P().M(x0,y).L(x1,y).L(x1+lean,y+sgn*(t+drop))
    q.C(x1-r*.16,y+sgn*(t+drop*.36), x1-r*.50,y+sgn*t, x1-r,y+sgn*t)
    return q.L(x0,y+sgn*t).Z().p
def midarm(x0,x1,y,t):
    r=min((x1-x0)*.62,20); d=3.8; h=t/2
    return P().M(x0,y+h).L(x1-r,y+h).C(x1-r*.5,y+h,x1-r*.16,y+h+d*.36,x1,y+h+d).L(x1,y-h-d).C(x1-r*.16,y-h-d*.36,x1-r*.5,y-h,x1-r,y-h).L(x0,y-h).Z().p
def bowl(x,x1,xr,yt,yb,s,t,k=.585,ky=.57):
    """half-round thrown from the stem. returns ring, counter"""
    h=yt-yb; ym=(yt+yb)/2; r=min(xr-x1,h*.72); xs=xr-r
    xi=xr-s; ri=min(xi-x,max(r-s*.72,4)); xsi=xi-ri; hi=h/2-t
    o=P().M(x,yt).L(xs,yt).C(xs+r*k,yt,xr,ym+h/2*ky,xr,ym).C(xr,ym-h/2*ky,xs+r*k,yb,xs,yb).L(x,yb).Z().p
    i=P().M(x,yt-t).L(xsi,yt-t).C(xsi+ri*k,yt-t,xi,ym+hi*ky,xi,ym).C(xi,ym-hi*ky,xsi+ri*k,yb+t,xsi,yb+t).L(x,yb+t).Z().p
    def under(px):                      # height of the outer curve's lower half at px
        if px<=xs: return yb
        lo,hi_=0.,1.
        for _ in range(30):
            u=(lo+hi_)/2; v=1-u
            if v**3*xs+3*v*v*u*(xs+r*k)+3*v*u*u*xr+u**3*xr<px: lo=u
            else: hi_=u
        return v**3*yb+3*v*v*u*yb+3*v*u*u*(ym-h/2*ky)+u**3*ym
    return cut(o,i),i,under
def hw(t,dx,dy): return t*math.hypot(dx,dy)/abs(dy)   # true thickness -> horizontal width

# ---------- letters: f(open, s) -> (path, width). x=0 at first stem's straight side ----------
def L_I(o,s):
    f=FL+o*.9; return stem(0,s,f,f,f,f),s
def L_M(o,s):                      # mirror-symmetric: dawn stem, dusk stem, noon point
    w=2*s+o; m=w/2; vy=MV; xa=s*.80; t=s*.75
    a=stem(0,s,FL,FL,FL,-s*.5,ct=0); b=stem(w-s,s,FL,FL,-s*.5,FL,ct=0)
    W=hw(t,m-xa,H-vy-14); sl=(H-vy)/(m-(xa-W)); vt=H-(m-xa)*sl
    yL=H-W*sl if xa-W<0 else H
    v=P().M(xa-W,H).L(xa,H).L(m,vt).L(w-xa,H).L(w-xa+W,H).L(m,vy).Z().p
    guard=poly((-FL-1,H+1),(0,H-30),(0,-5),(w,-5),(w,H-30),(w+FL+1,H+1))
    v=pathops.op(v,poly((0,H),(0,-5),(w,-5),(w,H)),pathops.PathOp.INTERSECTION)
    return join(a,b,v),w
def L_N(o,s):                      # point-symmetric: turn it 180 and it is itself
    w=2*s+o; xa=s*.86; t=s*.76
    a=stem(0,s,FL,FL,FL,-s*.5,ct=0); b=stem(w-s,s,-s*.5,FL,FL,FL,cb=0)
    W=hw(t,w-2*xa,H)
    for _ in range(6): W=hw(t,w-2*xa+W,H)
    dg=poly((xa-W,H),(xa,H),(w-xa+W,0),(w-xa,0))
    dg=pathops.op(dg,poly((0,H),(0,0),(w,0),(w,H)),pathops.PathOp.INTERSECTION)
    return join(a,b,dg),w
def L_E(o,s):
    w=s+o
    return join(stem(0,s,FL,0,FL,0,0,0),
        arm(s*.4,w-o*.05,H,THIN,8,-1,1.6), arm(s*.4,w-1,0,THIN,9.5,1,2.4), midarm(s*.4,w-o*.18,EQ,THIN)),w
def L_D(o,s):
    w=s+o
    return join(stem(0,s,FL,0,FL,0,0,0),bowl(s*.5,s*.95,w,H,0,s*1.08,THIN)[0]),w
def L_R(o,s):
    w=s+o; bw=w-o*.13; yb=EQ-THIN/2
    b,ctr,under=bowl(s*.5,s*.95,bw,H,yb,s*1.04,THIN)
    ls=s*1.0; x1=w-ls+1; x0=min(s+(bw-s)*.20,bw*.90-ls)   # leg foot / leg at waist
    k=(x0-x1)/yb; yj=yb
    for _ in range(12): yj=under(x1+ls+k*yj)+.6
    leg=pathops.op(stem(x1,ls,FL*.2,FL*1.5,k=k),poly((-50,-5),(200,-5),(200,yj),(-50,yj)),pathops.PathOp.INTERSECTION)
    leg=cut(leg,ctr)
    leg=cut(leg,poly((-50,-5),(s,-5),(s,60),(-50,60)))
    return join(stem(0,s,FL,FL,FL,0,CUP,0),b,leg),w
def L_A(o,s):
    w=s*1.3+o; tl=s*.50; tr=s*1.04; top=H+2.6
    ax=w*.5-s*.10; kl=ax/top; kr=(ax-w)/top
    Wl=hw(tl,ax,top); Wr=hw(tr,w-ax,top)
    big=poly((-60,-5),(-60,46),(46*kl-.01,46),(ax,top),(w+46*kr,46),(w+60,46),(w+60,-5))
    l=stem(0,Wl,FL*.85,FL*.7,0,0,k=kl); r=stem(w-Wr,Wr,FL*.7,FL*.85,0,0,k=kr)
    # run both legs past the apex, then let the outer silhouette sharpen it
    l=join(l,poly((40*kl,40),(ax,top),(ax+Wl,top),(Wl+40*kl,40))); r=join(r,poly((w-Wr+40*kr,40),(ax-Wr,top),(ax,top),(w+40*kr,40)))
    by=ABAR
    bar=poly((by*kl+Wl*.5,by+THIN/2),(w+by*kr-Wr*.5,by+THIN/2),(w+by*kr-Wr*.5,by-THIN/2),(by*kl+Wl*.5,by-THIN/2))
    return pathops.op(join(l,r,bar),big,pathops.PathOp.INTERSECTION),w
FN=dict(M=L_M,E=L_E,R=L_R,I=L_I,D=L_D,A=L_A,N=L_N)
OPEN=dict(M=(5,38),E=(3,31),R=(9,31),I=(0,.9),D=(9,34),A=(7,42),N=(5,41))   # air inside each letter: fixed + dilating
AIR=14.2; CAP=9.5; MINGAP=4.7   # equal mean air between letters, notches counted to CAP deep
_YS=[.3+99.4*i/47 for i in range(48)]
def profile(path):
    """left/right ink edge at 48 heights -- the spacing engine reads shapes, not a table"""
    lo=[1e9]*48; hi=[-1e9]*48
    def seg(p,q):
        (x0,y0),(x1,y1)=p,q
        if y0>y1: x0,y0,x1,y1=x1,y1,x0,y0
        for j,y in enumerate(_YS):
            if y0<=y<=y1 and y1>y0:
                x=x0+(x1-x0)*(y-y0)/(y1-y0); lo[j]=min(lo[j],x); hi[j]=max(hi[j],x)
    cur=st=None
    path=pathops.Path(path); path.convertConicsToQuads()
    for n,pts in path.segments:
        if n=='moveTo': cur=st=pts[0]
        elif n=='closePath': seg(cur,st); cur=st
        elif n=='lineTo': seg(cur,pts[0]); cur=pts[0]
        else:
            P0=[cur,*pts]; prev=cur
            for i in range(1,13):
                t=i/12; Q=P0
                while len(Q)>1: Q=[((1-t)*a[0]+t*b[0],(1-t)*a[1]+t*b[1]) for a,b in zip(Q,Q[1:])]
                seg(prev,Q[0]); prev=Q[0]
            cur=pts[-1]
    return lo,hi
def fit(pa,pb,air):
    """x-advance that puts `air` of mean white between two shapes, never closer than MINGAP"""
    hi=pa[1]; lo=pb[0]; A=max(hi); B=min(lo)
    ra=[min(A-v,CAP) for v in hi]; lb=[min(v-B,CAP) for v in lo]
    gap=air-(sum(ra)+sum(lb))/48
    m=min(A-u+v-B for u,v in zip(hi,lo))
    return A-B+max(gap,MINGAP*(air/AIR)**.5-m)


def _lobe(i,hour):
    """12 h carries noon from M to N: 1.714 h (25.7 deg) a letter; 24 h is one full turn.
    value = share of the facing hemisphere, (1+cos)/2 -- the phase of a globe."""
    lam=math.radians(-90+i*180/7)-math.radians((hour-12)*15)
    return (1+math.cos(lam))/2
FLOOR=.38; AMP=1.55; POW=3.0
def layout(hour):
    g=[FLOOR+AMP*_lobe(i,hour)**POW for i in range(8)]
    def build(k):
        x=0;out=[];pp=None
        for i,c in enumerate(WORD):
            gi=g[i]*k; s=STEM*(1+(.34 if gi<1 else .05)*max(-1,min(1,gi-1)))
            p,w=FN[c](OPEN[c][0]+OPEN[c][1]*gi,s); q=profile(p)
            if i: x+=fit(pp,q,AIR*((g[i-1]*g[i])**.5*k)**.42)+(1.6 if WORD[i-1]=='E' else 0)
            out.append((c,x,p,w)); pp=q
        return out,x+w
    lo,hi=.3,3
    for _ in range(16):
        m=(lo+hi)/2
        if build(m)[1]<TOTAL: lo=m
        else: hi=m
    return build(m)[0]
def _d(path,tx,ty,k):
    out=[]; f=lambda v:('%.2f'%v).rstrip('0').rstrip('.') or '0'
    pt=lambda p:f(p[0]*k+tx)+' '+f(-p[1]*k+ty)
    path=pathops.Path(path); path.convertConicsToQuads()
    for n,pts in path.segments:
        if n=='moveTo': out.append('M'+pt(pts[0]))
        elif n=='lineTo': out.append('L'+pt(pts[0]))
        elif n=='curveTo': out.append('C'+' '.join(map(pt,pts)))
        elif n=='qCurveTo': out.append('Q'+' '.join(map(pt,pts)))
        elif n in('closePath','endPath'): out.append('Z')
    return ''.join(out)
# Optical cut for anything under ~60 mm / 160 px wide: sturdier blades, wider air, blunter flare.
_CUTS=dict(display={},small=dict(THIN=8.0,STEM=12.8,FL=2.3,CUP=.4,MINGAP=8.2,AIR=17.5,TOTAL=474.,MV=36.))
def wordmark_path(hour,height=100,cut="display"):
    """hour 0-24 -> (svg_path_d, width). y=0 cap line, y=height baseline; the A's apex rises
    to y=-2.6% of height. x=0 is the left tip. cut="small" for embroidery, etching, UI."""
    G=globals(); keep={n:G[n] for n in _CUTS[cut]}; G.update(_CUTS[cut])
    try: lay=layout(hour%24)
    finally: G.update(keep)
    k=height/H
    x0=min(p.bounds[0]+x for _,x,p,_ in lay); x1=max(p.bounds[2]+x for _,x,p,_ in lay)
    return ''.join(_d(p,(x-x0)*k,height,k) for _,x,p,_ in lay),(x1-x0)*k
def wordmark_svg(hour,fill="#000",cut="display",margin=.06):
    d,w=wordmark_path(hour,100,cut); m=margin*102.6+0; top=-2.6
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{-m:.2f} {top-m:.2f} {w+2*m:.2f} {102.6+2*m:.2f}">'
            f'<path fill="{fill}" d="{d}"/></svg>\n')
if __name__=="__main__":
    here=os.path.dirname(os.path.abspath(__file__))
    for n,h,c in(("option1",12,"display"),("option2",6,"display"),("option3",18,"display"),("best",12,"display"),("best_small",12,"small")):
        open(os.path.join(here,n+".svg"),"w").write(wordmark_svg(h,cut=c))
