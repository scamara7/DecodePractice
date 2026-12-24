"""Meridian wildcard marks: exact Bezier outlines. y down, units arbitrary."""
import math,sys
sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
f2=lambda v:('%.3f'%v).rstrip('0').rstrip('.').replace('-0','-0') if abs(v)>5e-4 else '0'
SC=10
pt=lambda p:f2(p[0]*SC)+' '+f2(p[1]*SC)
def hermite(fn,t0,t1,n=8):
    """fn(t)->(x,y); C1 cubic chain. returns list of cubic (c1,c2,p)"""
    h=(t1-t0)/n; e=1e-5; D=lambda t:tuple((a-b)/(2*e) for a,b in zip(fn(t+e),fn(t-e))); out=[]
    for i in range(n):
        a,b=t0+i*h,t0+(i+1)*h; A,B,dA,dB=fn(a),fn(b),D(a),D(b)
        out.append(((A[0]+dA[0]*h/3,A[1]+dA[1]*h/3),(B[0]-dB[0]*h/3,B[1]-dB[1]*h/3),B))
    return out
def rev(start,segs):
    """reverse a cubic chain starting at start"""
    pts=[start]+[s[2] for s in segs]; return [(s[1],s[0],pts[i]) for i,s in reversed(list(enumerate(segs)))]
cub=lambda segs:' '.join('C'+pt(a)+' '+pt(b)+' '+pt(c) for a,b,c in segs)
mirp=lambda p:(-p[0],p[1])
mirs=lambda S:[tuple(mirp(p) for p in s) for s in S]
def arch(R=50,leg=61,ax=18.5,ay=-35.5,ct=7,tip=2,cw=2,a0=6,a1=70,k=.565,taper=0):
    T=lambda a:math.tan(math.radians(a)); g=lambda q:(T(a0+(a1-a0)*q)-T(a0))/(T(a1)-T(a0))
    xl=R-taper-tip
    leg_=hermite(lambda q:(ax+(xl-ax)*q,ay+(leg-ay)*g(q)),0,1)      # apex -> leg tip
    th=hermite(lambda q:(ax-(ax-cw/2)*q,ay+(ct-ay)*g(q)),0,1)       # apex -> noon tip
    A=(ax,ay); q1=[((k*R,-R),(R,-k*R),(R,0))]
    d='M'+pt((0,-R))+' '+cub(q1)
    d+=' C'+pt((R,leg*.35))+' '+pt((R-taper*.6,leg*.65))+' '+pt((R-taper,leg))+' L'+pt((xl,leg))+' '
    d+=cub(rev(A,leg_))+' '+cub(th)+' L'+pt((-cw/2,ct))+' '
    d+=cub(rev(mirp(A),mirs(th)))+' '+cub(mirs(leg_))+' L'+pt((-(R-taper),leg))
    d+=' C'+pt((-(R-taper*.6),leg*.65))+' '+pt((-R,leg*.35))+' '+pt((-R,0))
    d+=' '+cub(rev((0,-R),mirs(q1)))+' Z'
    return d,(-R,-R,R,leg)
def halfM(W,H,s,tm,tc,top,hours):
    a=math.radians(15*hours); xe=W-top; K=(2*H-tc)/math.tan(a)
    u=lambda x:H-tc-K*math.tan(a*x/xe); xi=W-s
    up=hermite(lambda x:(x,u(x)),0,xe,8)
    lo=hermite(lambda x:(x,u(x)+tc+(tm-tc)*x/xi),0,xi,6)
    return up,lo,u(xi)+tm,xi,xe
def whiteM(W,H,s,tm,tc,top,hours,br):
    # same curve; its noon end is pinched by br top and bottom so the black halves fuse into one casting
    a=math.radians(15*hours); xe=W-top; K=(2*H-tc+br)/math.tan(a)
    u=lambda x:H-tc+br-K*math.tan(a*x/xe); xi=W-s; w=tc-2*br
    up=hermite(lambda x:(x,u(x)),0,xe,8)
    lo=hermite(lambda x:(x,u(x)+w+(tm-w)*(x/xi)**.85 if x>0 else u(x)+w),0,xi,6)
    lo=hermite(lambda x:(x,u(x)+w+(tm-w)*x/xi),0,xi,6)
    return up,lo,u(xi)+tm,xi,xe
def swap(W=48,H=54,s=19.5,tm=24.5,tc=8.5,top=2.2,hours=4.15,irr=.5,br=3.0,m=6.5,cap=6.5,shut=False):
    # as swap(), but the night half is a true slab: a rim of m closes the white leg on the outside
    up,lo,yc,xi,xe=halfM(W,H,s,tm,tc,top,hours)
    L='M'+pt((-W,H))+' L'+pt((-W,-H))+' L'+pt((-xe,-H))+' '+cub(rev((0,H-tc),mirs(up)))
    up,lo2,yc,xi2,xe=halfM(W,H,s-irr,tm-irr,tc,top,hours); up,lo2,yc,xi2,xe=whiteM(W,H-0,s-irr,tm-irr,tc,top,hours,br)
    # squeeze white letter vertically so its tip stops 'cap' below the slab's top
    base=H; f=lambda p:(p[0],base-(base-p[1])*(2*H-cap)/(2*H)); F=lambda S:[tuple(f(p) for p in q) for q in S]
    up,lo2=F(up),F(lo2); a0=f((0,H-tc+br)); b0=f((0,H-br))
    L+=' L0 '+f2(-H*SC)+' L'+pt((W+m,-H))+' L'+pt((W+m,H))
    b=H-m if shut else H
    L+=(' L'+pt((W,H)) if not shut else ' L'+pt((0,H)))
    if not shut:
        L+=' L'+pt((W,-H+cap))+' L'+pt((xe,-H+cap))+' '+cub(rev(a0,up))+' L'+pt(b0)+' '+cub(lo2)+' L'+pt((xi2,H))+' L'+pt((0,H))
    L+=' '+cub(mirs(lo))+' L'+pt((-xi,H))+' Z'
    return L,(-W,-H,W+m,H)
def thorn(W=48,H=54,s=20,tm=25,tc=9,top=1.9,hours=4.0,ov=1.2):
    up,lo,yc,xi,xe=halfM(W,H,s,tm,tc,top,hours)
    sh=lambda S:[tuple((p[0],p[1]) for p in q) for q in S]
    d='M'+pt((-W,H-ov))+' L'+pt((-W,-H))+' L'+pt((-xe,-H))+' '+cub(rev((0,H-tc),mirs(up)))+' '+cub(up)+' L'+pt((W,-H))+' L'+pt((W,H-ov))+' L'+pt((xi,H-ov))+' L'+pt((xi,yc))+' '+cub(rev((0,H),lo))+' '+cub(mirs(lo))+' L'+pt((-xi,H-ov))+' Z'
    return d,(-W,-H,W,H)
def noon(W=50,s=21.5,H=50,D=25,rise=58,ov=1.4):
    i=W-s; y=H-D
    d='M'+' L'.join(map(pt,[(-i,y-rise),(0,y+ov),(i,y-rise),(i,H-rise),(0,H+ov),(-i,H-rise)]))+' Z'
    for a,b in ((-W,-i),(i,W)): d+=' M'+' L'.join(map(pt,[(a,y),(b,y),(b,H),(a,H)]))+' Z'
    return d,(-W,y-rise,W,H+ov)
def src(m,fill='#000',bg=None,pad=.06,sq=False):
    d,bb=m; x0,y0,x1,y1=[SC*v for v in bb]; w,h=x1-x0,y1-y0; k=pad*max(w,h); x0-=k;y0-=k;w+=2*k;h+=2*k
    if sq: s=max(w,h);x0-=(s-w)/2;y0-=(s-h)/2;w=h=s
    b=f'<rect x="{x0}" y="{y0}" width="{w}" height="{h}" fill="{bg}"/>' if bg else ''
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{f2(x0)} {f2(y0)} {f2(w)} {f2(h)}">{b}<path fill="{fill}" d="{d}"/></svg>\n'
