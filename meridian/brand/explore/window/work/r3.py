from r2 import *
def fang(g,X,s,leg,h,side='out',R=None):
    """cut both legs to a half lancet of height h; tip on outer edge or inner edge"""
    # arc tangent to the vertical at start: R from h: h^2 = R^2-(R-s)^2
    R=(h*h+s*s)/(2*s)
    return g.difference(U([halfcut(X-s,X,leg-h,R,'R' if side=='out' else 'L'),halfcut(-X,-X+s,leg-h,R,'L' if side=='out' else 'R')]))
def B(a,s,w,Rk,To,leg,tail,tipk=4,hole=0,hy=0,fh=0,side='out',slope=0,sdir=1):
    X=2*w+2*a+s-w
    L=leg
    g=M(a=a,s=s,w=w,Rk=Rk,To=To,leg=L,tail=tail,tipk=tipk,hole=hole,hy=hy)
    if fh: g=fang(g,X,s,L,fh,side)
    if slope:
        o,i=(L-slope,L) if sdir<0 else (L,L-slope)
        for q in(1,-1):
            g=g.difference(Polygon([(q*X*1.001,o),(q*(X-s*1.001),i),(q*(X-s*1.001),L+5),(q*X*1.001,L+5)]))
    return g
