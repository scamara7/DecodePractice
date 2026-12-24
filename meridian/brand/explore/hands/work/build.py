import sys; sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd())+'/brand/explore/hands/work')
from final import *
from scipy.optimize import brentq
OUT=(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd())+'/brand/explore/hands/'
S=500
f=lambda p:f'{p[0]*S:.2f} {-p[1]*S:.2f}'
m=lambda p:(-p[0],p[1])
def wrap(d,b,name,title):
    x0,y0,x1,y1=[v*S for v in b]; k=max(x1-x0,y1-y0)*.06
    vb=f'{x0-k:.2f} {-y1-k:.2f} {x1-x0+2*k:.2f} {y1-y0+2*k:.2f}'
    open(OUT+name,'w').write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vb}"><title>{title}</title><path fill="#000" fill-rule="nonzero" d="{d}"/></svg>\n')
def moon_svg(st=.19,rx=.585,cy=-.045,nw=.185,tip=-1.23,tb=.019,tk=.040):
    a2=AP-st*sqrt(2); a=radians(15); r=1-tk
    ry=(r*cos(a)+cy)/sqrt(1-(r*sin(a)/rx)**2)
    p11=hr(11); c0=(-sin(a),-cos(a)); c1=(r*c0[0],r*c0[1])
    x=brentq(lambda x:(x/rx)**2+((a2+x-cy)/ry)**2-1,.2,rx-.01); i=(-x,a2+x); s=(-nw,a2+nw)
    d=f'M{f((0,AP))}L{f(p11)}A{S} {S} 0 0 0 {f(c0)}L{f(c1)}A{rx*S:.2f} {ry*S:.2f} 0 0 1 {f(i)}L{f(s)}L{f((-tb,tip))}L{f((tb,tip))}L{f(m(s))}L{f(m(i))}A{rx*S:.2f} {ry*S:.2f} 0 0 1 {f(m(c1))}L{f(m(c0))}A{S} {S} 0 0 0 {f(m(p11))}Z'
    return d,(-1,tip,1,p11[1]),dict(ry=ry,i=i,s=s,maxw=1-rx)
def polyd(g):
    d=''
    for q in parts(g.simplify(1e-6)): d+='M'+'L'.join(f(p) for p in list(q.exterior.coords)[:-1])+'Z'
    return d,g.bounds
A_=moon_svg(); print(A_[2])
wrap(A_[0],A_[1],'option1.svg','Meridian: noon on the wall dial')
B_=polyd(seal()); wrap(*B_,'option2.svg','Meridian: the noon hour removed')
C_=polyd(doors()); wrap(*C_,'option3.svg','Meridian: the doors')
