"""python3 scene3d.py front|back beauty|id pxcm samples -> cache/<panel>_<mode>_<pxcm>.npy, registered to the panel. id: r first metal, g second metal, b enamel"""
import sys, os; HERE=os.path.dirname(os.path.abspath(__file__)); sys.path[:0]=[(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd())]
import numpy as np
BOX=dict(front=(-6.,-4.,36.,48.),back=(52.,-4.,88.,48.))
def bez(P,n=1500):
    from scipy.interpolate import CubicHermiteSpline
    P=np.asarray(P,float); s=np.r_[0,np.cumsum(np.linalg.norm(np.diff(P[:,:2],axis=0),axis=1)*1.05)]; return CubicHermiteSpline(s,P[:,:2],P[:,2:])(np.linspace(0,s[-1],n))
XS=[17.55+3.55*i for i in range(5)]; DY=1.3; SEAM=29.5
def scene(panel='front',mode='beauty',box=None):
    import math, shapely, shapely.geometry as sg, shapely.affinity as sa, shapely.ops as so
    import bpy as B
    ID=mode=='id'; rgb=dict(a=(1.,0.,0.),b=(0.,1.,0.),e=(0.,0.,1.))
    def M(k,name,**kw): return ('glow',dict(color=rgb[k],strength=1.)) if ID else (name,kw)
    lin=lambda v:(v,v*.995,v*.985); E=.0011
    s1=M('a','antique',color=lin(.88),rough=.09,reach=.014,dark=.9,edge=E,hand=1.); p1=M('a','polished',color=lin(.90),rough=.07,edge=E,hand=.8); b1=M('a','brushed',color=lin(.62),rough=.26,angle=90,edge=E)
    s2=M('b','antique',color=lin(.88),rough=.10,reach=.014,dark=.95,edge=E,hand=1.); p2=M('b','polished',color=lin(.90),rough=.07,edge=E,hand=.8)
    en=M('e','enamel',color=(.62,.62,.62),rough=.04)
    torus=lambda r,w,m:tube(np.c_[r*np.cos(np.linspace(0,2*np.pi,120,endpoint=False)),r*np.sin(np.linspace(0,2*np.pi,120,endpoint=False))],w,closed=True,sides=32,mat=m)
    drop=lambda x,y0,y1,z=.45:chain([(x,-y0,z),(x,-y1,z)],'cable',wire=.19,mat=p1,up=(0,0,1))
    def plate(x,ch,m=p1):
        L=sa.scale(lancet(3.8,8.4,0,-8.0,1.35),1,-1,origin=(0,-4.)) if False else sa.scale(lancet(3.46,8.6,0,0,1.3),1,-1,origin=(0,0))
        put(solid(L,.95,rings=[(0,0),(.10,.16),(.22,.20),(.34,.14),(.40,.02),(.50,.02),(.56,-.16)],mat=m,floor_mat=en),x,.4-DY,0)
        if ch:
            T_=outline_text(ch,'GrenzeGotisch-700',2.95); q=T_.bounds; T_=sa.translate(T_,-(q[0]+q[2])/2,-(q[1]+q[3])/2); put(solid(sa.scale(T_,.95,.95,origin=(0,0)),.46,.10,8,profile='chamfer',mat=p2),x,-3.95-DY,.62)
        put(torus(.52,.17,m),x,-8.72-DY,.40,ry=40)
    def rail(x0,x1): 
        t=np.linspace(x0,x1,260)
        for j in range(3):
            ph=2*np.pi*(t/2.1+j/3); put(tube(np.c_[t,.30*np.cos(ph),.30*np.sin(ph)],.27,mat=p1,sides=20),0,-1.55-DY,1.05)
        for x in (x0,x1): put(sphere(.62,p1),x,-1.55-DY,1.05)
    def whistle():
        c=(0,-3.4); y=-9.1; body=so.unary_union([disc(2.35,*c),sg.Polygon([(-.35,-3.4),(2.35,-3.4),(2.2,y+.25),(2.1,y),(.20,y),(.10,y+.25),(.25,-5.0)])]).buffer(-.2).buffer(.2).buffer(.25).buffer(-.25); slot=sg.Polygon([(1.55,-5.85),(2.9,-5.35),(2.9,-6.0)])
        solid_=solid(body,2.0,.42,10,mat=p1); o=[solid_, put(turned([(1.92,0),(1.92,.10),(1.85,.17),(1.76,.17),(1.68,.10),(1.68,0)],mat=p1),*c,2.0), put(turned([(1.05,0),(1.05,.08),(.98,.13),(.12,.05),(0,.05)],mat=p1),*c,2.0), put(torus(.62,.2,p1),0,-.62,1.0,ry=35)]
        o.append(put(solid(sg.box(.30,y+.45,2.0,y+.70).union(sg.box(.30,y+.95,2.0,y+1.20)),.14,.06,mat=p1),0,0,1.95)); sl=sg.box(.42,-6.75,1.88,-6.15).buffer(.12); o.append(put(solid(sl.buffer(.20).difference(sl),.22,.09,mat=p1),0,0,1.93)); o.append(put(solid(sl,.05,0,mat=M('a','matte',color='#050506')),0,0,1.96)); return group(o)
    def carkey():
        bow=ngon(3.0,12,0,0,-3.9).difference(disc(.55,0,-1.95)); neck=sg.box(-1.05,-8.2,1.05,-6.4); o=[solid(bow.union(neck).buffer(-.12).buffer(.12),.8,rings=[(0,0),(.10,.14),(.22,.18),(.34,.14),(.38,.02),(.44,.02),(.48,.12)],mat=p1,floor_mat=b1)]
        o.append(put(solid(ngon(2.05,12,0,0,-4.35).difference(disc(.95,0,-1.95)),.30,rings=[(0,0),(.08,.10),(.20,.10),(.26,-.10)],mat=p1,floor_mat=en),0,0,.75))
        xs=[.80]; ys=[-8.0]; cuts=[.80,.35,.62,.15,.48,.05,.55,.28,.66,.40]; pts=[(-.80,-8.0),(.80,-8.0)]
        for i,c in enumerate(cuts): y=-8.7-i*.80; pts+= [(c,y),(c,y-.30)]
        yb=pts[-1][1]; pts+=[(.10,yb-.75),(-.25,yb-.95),(-.80,yb-.55)]; bl=sg.Polygon(pts).buffer(0); o.append(solid(bl,.46,.07,6,profile='chamfer',mat=p1)); o[-1].location.z=.17
        gr=sg.box(-.62,yb+.1,-.30,-8.0); o.append(put(solid(gr,.10,.09,mat=p1),0,0,.60)); 
        o.append(put(solid(sa.translate(lancet(.72,2.0,0,-1.0,1.2),0,-4.45),.34,None,profile='chisel',slope=.8,mat=p2),0,0,.78)); return group(o)
    def fob():
        d=ngon(3.35,12,0,0,-4.3); o=[solid(d,.95,rings=[(0,0),(.12,.18),(.26,.22),(.42,.16),(.50,.0),(.60,.0),(.66,-.18)],mat=p1,floor_mat=en),put(torus(.62,.2,p1),0,-.62,.5,ry=35)]
        T_=outline_text('12','AbrilFatface-400',3.05); q=T_.bounds; T_=sa.translate(T_,-(q[0]+q[2])/2,-(q[1]+q[3])/2); o.append(put(solid(T_,.40,.13,8,mat=p2),0,-4.3,.62))
        for i in range(12): a=math.radians(30*i); o.append(put(sphere(.10,p1),2.5*math.sin(a),-4.3+2.5*math.cos(a),.80))
        return group(o)
    def charm():
        from atelier import ornament as orn
        w=orn.window(w=3.9,h=7.4,lights=2,bar=.36); f=lambda g_:sa.scale(g_,1,-1,origin=(0,0)); bar=f(w.geom('bar')).buffer(.03); x0,y0,x1,y1=bar.bounds; full=so.unary_union([sg.Polygon(p.exterior) for p in getattr(bar,'geoms',[bar]) if p.geom_type=='Polygon']); k=-1.1-y1
        rim=full.buffer(.34,join_style='mitre',mitre_limit=3).difference(full.buffer(-.10)); o=[put(solid(full.buffer(.1),.30,0,mat=en),0,k,0),put(solid(bar,.62,None,profile='chisel',slope=.9,mat=p1),0,k,.12),put(solid(rim,.90,.20,8,mat=p1),0,k,0),put(torus(.60,.19,p1),0,-.6,.45,ry=35)]
        cu=[g_ for g_ in [w.geom('cusp')] if not g_.is_empty] if 'cusp' in str(w.roles()) else []
        for c in cu: o.append(put(solid(f(c),.46,.06,mat=p1),0,k,.12))
        return group(o)
    def hang(g_,x,y,z,r=0): return put(g_,x,-y,z,rz=r)
    def ck(l,m,teeth): return group(key(l,mat=m,teeth=teeth))
    if panel=='front':
        for x,ch in zip(XS,'VALET'): plate(x,ch)
        rail(XS[0]-1.95,XS[4]+1.95); top=9.35+DY
        t_=np.linspace(0,2*np.pi,90,endpoint=False)
        for x_ in (XS[1],XS[3]): put(tube(np.c_[.42*np.cos(t_),.95*np.sin(t_)],.17,closed=True,sides=24,mat=p1),x_,-11.0,.45,ry=68)
        # items; each hangs dead plumb on its own chain
        y=21.6; drop(XS[0],top,y+.1); put(whistle(),XS[0]+.15,-y,0,rx=2,ry=5,rz=4,s=.9)
        y=10.0+DY; put(fob(),XS[1],-y+.1,0,rx=3,ry=5,rz=-1.5,s=.90)
        y=21.2; drop(XS[2],top,y+.4); hang(ck(23.0,s2,'XII'),XS[2],y+11.5,1.1)
        y=10.0+DY; hang(charm(),XS[3],y-.1,.1,1.5)
        y=22.0; drop(XS[4],top,y+1.65); put(carkey(),XS[4],-y,.3,rx=3,ry=-9,rz=-4,s=.92)
        p=bez([(XS[0]-2.1,2.4+DY,-.75,.9),(7.2,18.,-.42,1.),(1.0,SEAM,-.93,.38)]); p=np.vstack([p,p[-1]+np.array([-.93,.33])/1.*np.linspace(.05,5.5,40)[:,None]]); chain(np.c_[p[:,0],-p[:,1],0*p[:,0]+.2],'curb',wire=.45,mat=p1)
    else:
        X=61.; plate(X,None); put(tube(np.c_[np.linspace(X-2.2,X+2.2,60),0*np.linspace(0,1,60),0*np.linspace(0,1,60)],.42,mat=p1),0,-1.55-DY,.95)
        sun=turned([(0,.30),(.55,.24),(.72,.10),(.76,0)],mat=p2); put(sun,X,-3.6-DY,.80); put(solid(strip([(0,-4.8),(0,-6.7)],.22),.2,.09,mat=p2),X,-DY,.76)
        drop(X,9.35+DY,14.2); hang(ck(18.,s1,'lancet'),X,13.9+9.,.5,0)
        p=bez([(80.1,SEAM,-.93,.38),(72.5,30.2,-.93,-.42),(64.2,14.,-.35,-1.),(X+1.4,3.0+DY,-.4,-1.)]); a=np.array([.93,-.38])*np.linspace(5.5,.05,40)[:,None]; p=np.vstack([p[0]+a,p]); chain(np.c_[p[:,0],-p[:,1],0*p[:,0]+.2],'curb',wire=.45,mat=p1)
    x0,y0,x1,y1=box
    for x,y in ((x0,y0),(x1,y0),(x0,y1),(x1,y1)): mesh([[x,-y,0],[x+.001,-y,0],[x,-y+.001,0]],[[0,1,2]],p1,None)
if __name__=='__main__':
    from atelier.three import *
    from atelier import three as T, on, save
    panel,mode,q,smp=sys.argv[1],sys.argv[2],float(sys.argv[3]),int(sys.argv[4]); x0,y0,x1,y1=BOX[panel]; w,h=round((x1-x0)*q),round((y1-y0)*q)
    L=dict(preset='product',front=1.0,key=1.2,left=.95,right=1.3,low=1.2)
    T.CACHE=HERE+f'/cache/tmp_{panel}_{mode}'; T.render(scene,w,h,samples=smp,cam=dict(preset='front',lens=700),lights=L,fit=1.0,args=dict(panel=panel,mode=mode,box=BOX[panel]),max_mp=60,cache=True,verbose=True)
    import glob; f=max(glob.glob(T.CACHE+'/*.npy'),key=os.path.getmtime); a=np.load(f); assert a.shape==(h,w,4); np.save(f'{HERE}/cache/{panel}_{mode}_{q:g}.npy',a); os.remove(f)
