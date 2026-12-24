"""Blender render of the metalwork, neutral silver; colour is added later through the id pass.
 python3 scene3d.py beauty|id px samples [tile n]   -> cache/<mode>_<px>_<tile>.npy (linear premultiplied)"""
import sys, os; HERE=os.path.dirname(os.path.abspath(__file__)); sys.path[:0]=[HERE,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd())]
import numpy as np
LENS=190.; FIT=.985
def scene(mode='beauty',tile=None,part='full'):
    import sys; sys.path.insert(0,HERE_); import geo as g, math, random
    import bpy as B
    rnd=random.Random(12); ID=mode=='id'
    def M(kind,name,**k):
        if ID: return ('glow',dict(color=(1. if kind=='f' else 0.,1. if kind=='g' else 0.,1. if kind=='b' else 0.),strength=1.0))
        return (name,k)
    lin=lambda v:(v,v,v)
    pol=M('f','polished',rough=.10,color=lin(.78),edge=.0016,hand=.6); dark=M('f','antique',color=lin(.60),rough=.20,reach=.018,dark=.9,edge=.0016,hand=.8)
    brush=lambda a:M('f','brushed',color=lin(.62),rough=.30,angle=a,edge=.0012); gp=M('g','polished',rough=.09,color=lin(.86),edge=.0014,hand=.5); gs=M('g','snailed',color=lin(.80),rough=.22,edge=.0012)
    st=M('f','sunray',color=lin(.70),rough=.24,edge=.0012); sil=M('f','polished',color=lin(.80),rough=.08,edge=.0014); bl=M('b','polished',color=lin(.85),rough=.09,edge=.0012); rb=M('r','ruby') if not ID else M('r','glow')
    rubm=('enamel',dict(color='#c4c4c4',rough=.03)) if not ID else rb
    def ring(shape,prof,**k): return solid(shape,rings=prof,**k)
    if part=='full':
        # low layer: tracery, carved like stone mouldings
        put(solid(g.tracery(),.55,.20,8,profile='round',mat=dark,floor_mat=M('f','antique',color=lin(.50),rough=.30,reach=.02,edge=.0016)),z=0)
        put(solid(g.track(),.75,.10,6,profile='chamfer',mat=pol,floor_mat=M('f','snailed',color=lin(.55),rough=.27,edge=.0012)),z=.1)
        put(solid(g.rim(),1.25,.16,8,profile='round',mat=pol,floor_mat=st),z=0)
        put(solid(g.ann(23.72,24.02),1.0,.13,8,profile='round',mat=pol),z=0)
        ws,ps,_=g.phases()
        P=solid(g.pinion(),.52,.055,5,profile='chamfer',mat=sil,floor_mat=M('f','snailed',color=lin(.72),rough=.2,edge=.0012))
        for i in range(12):
            W=solid(g.wheel(i%3),.34,.075,6,profile='chamfer',mat=gp,floor_mat=gs); x,y=g.pol(g.RA,15+30*i); put(W,x,y,.72,rz=-(15+30*i+ws))
            h=turned([(0,.52),(.62,.52),(.70,.45),(.72,.3),(0,.3)],mat=gp,segs=128); put(h,x,y,.72)
            p=clone(P) if i else P; x,y=g.pol(g.RB,30*i); put(p,x,y,.66,rz=-(30*i+ps))
            put(turned([(0,.12),(.40,.12),(.46,.07),(.46,0),(0,0)],mat=gp,segs=96),x,y,1.16)
            put(screw(.33,rnd.uniform(0,180),bl),x,y,1.22)
        for i in range(12):
            a=15+30*i; b=g.bridge().difference(g.disc(.60,0,g.RA)); put(solid(b,.42,.105,8,profile='chamfer',mat=pol,floor_mat=M('f','brushed',color=lin(.60),rough=.28,angle=90,edge=.0012)),z=1.30,rz=-a)
            x,y=g.pol(g.RA,a); put(jewel(.415,True,rubm,gp),x,y,1.68)
            x,y=g.pol(7.98,a); put(screw(.27,rnd.uniform(0,180),bl),x,y,1.66)
        # the centre: chapter ring and balance
        put(solid(g.dial_ring(),.62,.09,6,profile='chamfer',mat=pol,floor_mat=M('f','snailed',color=lin(.62),rough=.24,edge=.0012)),z=.9)
        put(turned([(5.74,.0),(5.74,1.30),(5.66,1.38),(5.56,1.38),(5.50,1.30),(5.50,0)],mat=pol,segs=512),z=0)
    if part=='roundel':
        put(solid(g.dial_ring(),.62,.09,6,profile='chamfer',mat=pol,floor_mat=M('f','snailed',color=lin(.62),rough=.24,edge=.0012)),z=.9)
        put(turned([(5.74,.0),(5.74,1.30),(5.66,1.38),(5.56,1.38),(5.50,1.30),(5.50,0)],mat=pol,segs=512),z=0)
        t=np.linspace(0,2*np.pi,2880,endpoint=False); rr=7.5+.055*np.cos(t*96); import shapely.geometry as sg
        put(solid(sg.Polygon(np.stack([rr*np.cos(t),rr*np.sin(t)],1)).difference(g.disc(6.80)),1.75,.20,8,profile='round',mat=pol,floor_mat=st),z=0)
    bal(gp,gs,sil,bl,rubm,M)
    s=B.context.scene
    if tile is not None:
        n,k=tile; e=.006; s.render.use_border=True; s.render.use_crop_to_border=False; cx,cy=k%n,k//n
        s.render.border_min_x=max(0,cx/n-e); s.render.border_max_x=min(1,(cx+1)/n+e); s.render.border_min_y=max(0,cy/n-e); s.render.border_max_y=min(1,(cy+1)/n+e)
def bal(gp,gs,sil,bl,rubm,M,z0=.55):
    """free-sprung balance: three curved arms, 12 timing screws, blued overcoil spring, ruby roller"""
    import geo as g, math
    import shapely.geometry as sg, shapely.ops as so
    r=4.80; rim_=g.ann(r*.86,r); hub=g.disc(.62); arm=sg.Polygon(np.vstack([np.stack([.16+.10*np.linspace(0,1,40)**6+.12*np.linspace(1,0,40)**5,np.linspace(.3,r*.9,40)],1),np.stack([-(.16+.10*np.linspace(0,1,40)**6+.12*np.linspace(1,0,40)**5),np.linspace(.3,r*.9,40)],1)[::-1]]))
    s=so.unary_union([rim_,hub]+[g.rot(arm,120*i) for i in range(3)]).buffer(-.1).buffer(.2).buffer(-.1); put(solid(s,.46,.085,6,profile='chamfer',mat=gp,floor_mat=gs),z=z0)
    for i in range(12):
        a=30*i+15; L=lathe([(0,.52),(.13,.52),(.20,.46),(.20,.08),(.10,.08),(.10,-.12),(0,-.12)],48,mat=gp if False else sil); x,y=g.pol(r,a); t=math.radians(a); L.matrix_world=_mat4(np.array([[math.cos(t),math.sin(t),0],[-math.sin(t),math.cos(t),0],[0,0,1.]]),np.array([x,y,z0+.24]))
    T=7.; th=np.linspace(0,T*2*pi,int(T*110)); rr=.72+(3.35-.72)*th/th[-1]; z=np.full_like(th,z0+.80); u=np.clip((th-(th[-1]-1.5*pi))/(1.5*pi),0,1); q=np.clip(u*5,0,1); z=z+.30*q*q*(3-2*q); rr=np.where(u>0,rr*(1-.30*u**1.5),rr)
    put(tube(np.stack([rr*np.cos(th),rr*np.sin(th),z],1),1.0,section=np.array([[1,.45],[-1,.45],[-1,-.45],[1,-.45]])*.082,mat=bl,up=(0,0,1),crease=30))
    put(turned([(0,.72),(.40,.72),(.60,.66),(.72,.60),(.72,.40),(0,.40)],mat=gp,segs=160),z=z0+.36); put(jewel(.40,False,rubm,gp),z=z0+1.14); put(turned([(.40,.02),(.44,.10),(.52,.12),(.58,.06),(.60,-.1),(.40,-.1)],mat=gp,segs=160),z=z0+1.12)
if __name__=='__main__':
    from atelier.three import *
    from atelier import three as T
    HERE_=HERE
    mode,px,smp=sys.argv[1],int(sys.argv[2]),int(sys.argv[3]); tile=(int(sys.argv[4]),int(sys.argv[5])) if len(sys.argv)>5 else None; part=os.environ.get('PART','full')
    L=dict(preset='product',front=1.0,key=1.15,left=.9,right=1.3,low=1.2)
    T.render(scene,px,px,samples=smp,cam=dict(preset='front',lens=LENS),lights=L,fit=FIT,args=dict(mode=mode,tile=tile,part=part),max_mp=40,cache=True,verbose=True)
    # keep the linear data
    import glob; f=max(glob.glob(T.CACHE+'/*.npy'),key=os.path.getmtime); a=np.load(f); assert a.shape==(px,px,4); np.save(f'{HERE}/cache/{part}_{mode}_{px}'+(f'_{tile[0]}_{tile[1]}' if tile else '')+'.npy',a)
