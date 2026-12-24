"""the cable: a real 3D coil, over and under, two jack plugs. neutral passes, coloured later"""
import sys, math; sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
from atelier import *; from atelier.three import *
R=8.0; W,H=21.0,28.6                                                     # cm of cloth the picture covers
def path():
    P=[(-.27*R,-1.60*R,0),(-.33*R,-1.36*R,0),(-.52*R,-1.02*R,0),(-.78*R,-.66*R,0)]; a0,a1=198,-18-360*4; n=92
    for i in range(n+1):
        a=math.radians(a0+(a1-a0)*i/n); k=i/n*(a0-a1)/360; lo=int(k+.45)
        cx,cy=[(0,0),(.95,-.55),(-.85,.45),(.40,.80),(-.30,-.65),(0,0)][min(lo,5)]; r=R*(1+.018*math.sin(3*a+k*2.1)+[0,-.055,.045,-.03,.05,0][min(lo,5)]); P.append((cx+r*math.cos(a),cy*1.2+r*.985*math.sin(a),.78*k))
    z=P[-1][2]; P+=[(.83*R,-.70*R,z*.7),(.60*R,-1.05*R,z*.35),(.44*R,-1.30*R,.1),(.40*R,-1.42*R,0)]; return P
def scene(part='cord'):
    pts=smooth_path(path(),900)
    if part=='cord': tube(pts,.40,mat=('matte',dict(color='#8c8c8c',rough=.42)))
    if part=='plugs':
        for (a,b) in ((pts[0],pts[12]),(pts[-1],pts[-13])):
            dx,dy=a[0]-b[0],a[1]-b[1]; an=math.degrees(math.atan2(dy,dx))+90
            bar=lathe([(0,.9),(.50,.9),(.56,.78),(.56,.25),(.70,.12),(.74,-.05),(.74,-1.9),(.70,-2.05),(.60,-2.1),(.60,-2.35),(.40,-2.42),(.40,-2.5)],mat=('brushed',dict(rough=.28)))
            pin=lathe([(.33,-2.4),(.33,-3.7),(.30,-3.72),(.30,-3.84),(.33,-3.86),(.33,-4.45),(.27,-4.55),(.21,-4.75),(.26,-4.95),(.22,-5.15),(.06,-5.3),(0,-5.31)],mat='silver')
            g=group(bar,pin); put(g,a[0],a[1],a[2],0,0,an)
def frame(part='cord'):
    """two dots far apart keep both renders in the same frame"""
    scene(part)
    for x,y in ((-W/2,10.4),(W/2,10.4-H)): put(sphere(.02),x,y,0)
def passes(pp,samples=48):
    kw=dict(cam=dict(preset='front',lens=200),lights='product',floor=None,fit=1.0,samples=samples,max_mp=2.4); w,h=int(round(W*pp)),int(round(H*pp)); return render(frame,w,h,args=dict(part='cord'),**kw), render(frame,w,h,args=dict(part='plugs'),**kw)
if __name__=='__main__':
    pp=float(sys.argv[1]) if len(sys.argv)>1 else 20; a,b=passes(pp,int(sys.argv[2]) if len(sys.argv)>2 else 12); save('cache/coil_draft.png',on(over(a.copy(),b),'#c9a46a'),pp); print(a.shape,b.shape)
