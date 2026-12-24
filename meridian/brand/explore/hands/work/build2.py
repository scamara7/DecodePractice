import sys; sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd())+'/brand/explore/hands/work')
from final import *
from scipy.optimize import brentq
import shutil
OUT=(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd())+'/brand/explore/hands/'
S=500
f=lambda p:f'{p[0]*S+0:.2f} {-p[1]*S+0:.2f}'.replace('-0.00','0.00')
m=lambda p:(-p[0],p[1])
def wrap(d,b,name,title):
    x0,y0,x1,y1=[v*S for v in b]; k=max(x1-x0,y1-y0)*.06
    vb=f'{x0-k:.2f} {-y1-k:.2f} {x1-x0+2*k:.2f} {y1-y0+2*k:.2f}'
    open(OUT+name,'w').write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vb}"><title>{title}</title><path fill="#000" d="{d}"/></svg>\n')
# crescents: circle, notch from the pivot through the 11 and 1 points, one straight-sided hand
px,up,rx,tip,tb,tk=.365,.465,.635,-1.23,.017,.042
a=radians(15); r=1-tk; p=np.array([px,up]); q=np.array([r*sin(a),-r*cos(a)])
def cir(cx): mid=(p+q)/2;d=q-p; cy=mid[1]-(cx-mid[0])*d[0]/d[1]; return cy,np.hypot(cx-p[0],cy-p[1])
cx=brentq(lambda c:c+cir(c)[1]-rx,-6,.25); cy,R=cir(cx)
c0=(sin(a),-cos(a)); p1=hr(1)
d=(f'M0 0L{f(m(p1))}A{S} {S} 0 0 0 {f(m(c0))}L{f(m(q))}A{R*S:.2f} {R*S:.2f} 0 0 1 {f(m(p))}L{f((-tb,tip))}L{f((tb,tip))}'
   f'L{f(p)}A{R*S:.2f} {R*S:.2f} 0 0 1 {f(q)}L{f(c0)}A{S} {S} 0 0 0 {f(p1)}Z')
print('crescent R',R,'bridge',px*cos(radians(30))-up*sin(radians(30)))
wrap(d,(-1,tip,1,p1[1]),'option2.svg','Meridian: noon on the wall dial')
# seal, with a castable point
g=seal(legx=.466); g=g.difference(box(-1,-3,1,g.bounds[1]+.03)); g=g.simplify(1e-6)
print('seal',g.bounds,g.is_valid,g.geom_type)
def polyd(g): return ''.join('M'+'L'.join(f(p) for p in list(q.exterior.coords)[:-1])+'Z' for q in parts(g.simplify(1e-6)))
wrap(polyd(g),g.bounds,'option1.svg','Meridian: the noon hour removed')
rim=LineString([hr(.5),hr(1.5)]); ax=-(.25/sin(radians(15)))-.035
print('seal bridge',Point(.466,ax+.466/tan(radians(15))).distance(rim))
h=doors(); h=h.difference(box(-9,-9,9,0-1e-9)) if False else h
wrap(polyd(h),h.bounds,'option3.svg','Meridian: the doors')
shutil.copy(OUT+'option1.svg',OUT+'best.svg')
