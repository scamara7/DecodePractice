"""python3 scene3d.py front|back pxcm samples  -> cache/<panel>_<pxcm>.npy  linear premultiplied neutral silver, registered to the panel"""
import sys, os; HERE=os.path.dirname(os.path.abspath(__file__)); sys.path[:0]=[HERE,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd())]
import numpy as np
BOX=dict(front=(18.,-10.,98.,74.),back=(3.,-10.,83.,74.))      # cm region rendered
def scene(panel='front',v=0):
    import sys; sys.path.insert(0,HERE_); import geo as g, math
    import shapely.geometry as sg, shapely.affinity as sa, shapely.ops as so
    import bpy as B
    lin=lambda v:(v,v*.995,v*.98); E=.0011
    cast=('antique',dict(color=lin(.86),rough=.10,reach=.016,dark=1.0,edge=E,hand=1.7)); ropem=('antique',dict(color=lin(.84),rough=.12,reach=.010,dark=.9,edge=E*.6,hand=.6))
    pol=('polished',dict(color=lin(.88),rough=.08,edge=E,hand=.7)); low=('antique',dict(color=lin(.42),rough=.30,reach=.012,dark=1.,edge=E,hand=.6))
    def glyph(ch,size):
        """Metamorphous capitals; its uncial E reads as a C at arm's length, so ours is drawn from its own L"""
        if ch!='E': return outline_text(ch,'Metamorphous-400',size)
        L_=outline_text('L','Metamorphous-400',size); x0,y0,x1,y1=L_.bounds; F_=sa.scale(L_,1,-1,origin=(0,(y0+y1)/2)); w_=x1-x0; ym=(y0+y1)/2; s_=.075*size; xs=x0+.22*w_
        arm=sg.Polygon([(xs,ym-s_*.5),(x0+.74*w_,ym-s_*.5),(x0+.80*w_,ym-s_*1.7),(x0+.88*w_,ym-s_*1.7),(x0+.88*w_,ym+s_*1.7),(x0+.80*w_,ym+s_*1.7),(x0+.74*w_,ym+s_*.5),(xs,ym+s_*.5)]); return so.unary_union([L_,F_,arm])
    k=g.K
    # ---- the lancet link: two gothic arches foot to foot, ridge-cut, thorns grown out of the edge
    def mand(L,W,p=1.0):            # pointed oval: intersection of two circles
        a,b=L/2,W/2; R=(a*a+b*b)/(2*b); return sg.Point(0,R-b).buffer(R,360).intersection(sg.Point(0,-(R-b)).buffer(R,360))
    outer=mand(13.3,10.4); inner=mand(8.1,4.5)
    def thorn(x,sgn,lean,l=1.8,w=1.35):
        a,b=6.65,5.2; R=(a*a+b*b)/(2*b); y=math.sqrt(R*R-x*x)-(R-b); n=np.array([x,y+(R-b)])/R; t=np.array([n[1],-n[0]])
        s=np.linspace(0,1,26); c=np.array([x,y])-n*.45+n*(l+.45)*s[:,None]+t*lean*(s[:,None]**2.0); ww=w*.5*(1-s)**1.15+.03; ww[:6]+=np.linspace(.42,0,6)**1.6
        nn=np.gradient(c,axis=0); nn/=np.linalg.norm(nn,axis=1)[:,None]; q=np.stack([-nn[:,1],nn[:,0]],1); P=sg.Polygon(np.vstack([c+q*ww[:,None],(c-q*ww[:,None])[::-1]])).buffer(0)
        return P if sgn>0 else sa.scale(P,1,-1,origin=(0,0))
    th=[thorn(-2.35,1,-.75),thorn(1.05,1,-.85,2.1,1.5),thorn(2.35,-1,.75),thorn(-1.05,-1,.85,2.1,1.5)]
    body=outer.difference(inner); full=so.unary_union([body]+th).buffer(-.10).buffer(.10).buffer(.10).buffer(-.10)
    def flat_link():
        import shapely; rg=[(0,0),(.27,.26),(.33,.12),(.43,.12),(.49,.34)]+[(t_,.34+(t_-.49)*.80) for t_ in np.linspace(.49,2.6,48)[1:]]; a=solid(full,2.4,rings=rg,mat=cast,crease=13); b=put(clone(a),rx=180); return a,b
    A=flat_link(); me=A[0].data; [B.data.objects.remove(o) for o in A]
    # ---- the rope link: three strands laid round an oval
    LB,WB,w=9.1,5.9,.62; n=900; t=np.linspace(0,2*np.pi,n,endpoint=False); st=LB/2-WB/2
    def oval(t):
        x=np.where(np.cos(t)>=0,st,-st)*1.0; q=np.linspace(0,1,n,endpoint=False); per=4*st+np.pi*WB*.5*2*.83; return None
    rr=WB/2-1.06; cpts=np.vstack([np.stack([st+.0+rr*np.cos(u),rr*np.sin(u)],1) for u in [np.linspace(-np.pi/2,np.pi/2,90)]]+[np.stack([-st+rr*np.cos(u),rr*np.sin(u)],1) for u in [np.linspace(np.pi/2,3*np.pi/2,90)]])
    cl=np.vstack([cpts,cpts[:1]]); s=np.r_[0,np.cumsum(np.linalg.norm(np.diff(cl,axis=0),axis=1))]; u=np.linspace(0,s[-1],n,endpoint=False); C=np.stack([np.interp(u,s,cl[:,0]),np.interp(u,s,cl[:,1])],1); T=np.roll(C,-1,0)-np.roll(C,1,0); T/=np.linalg.norm(T,axis=1)[:,None]; Nn=np.stack([-T[:,1],T[:,0]],1); turns=9
    mes=[]
    for j in range(3):
        ph=2*np.pi*(turns*u/s[-1]+j/3); P=np.c_[C+Nn*(.67*np.cos(ph))[:,None],.67*np.sin(ph)]; o=tube(P,w,closed=True,sides=26,mat=ropem); mes.append(o.data); B.data.objects.remove(o)
        ph=2*np.pi*(turns*u/s[-1]+j/3+1/6); P=np.c_[C+Nn*(1.07*np.cos(ph))[:,None],1.07*np.sin(ph)]; o=tube(P,.15,closed=True,sides=12,mat=ropem); mes.append(o.data); B.data.objects.remove(o)      # a fine wire laid in each groove
    rng=np.random.default_rng(5)
    def place3(m,x,y,z,ang,roll,pitch=0,s=1):
        o=B.data.objects.new('l',m); B.context.scene.collection.objects.link(o); c,si=math.cos(ang),math.sin(ang); Rz=np.array([[c,-si,0],[si,c,0],[0,0,1.]]); r=math.radians(roll); Rx=np.array([[1,0,0],[0,math.cos(r),-math.sin(r)],[0,math.sin(r),math.cos(r)]]); p=math.radians(pitch); Ry=np.array([[math.cos(p),0,math.sin(p)],[0,1,0],[-math.sin(p),0,math.cos(p)]])
        o.matrix_world=_mat4(Rz@Ry@Rx*s,np.array([x,y,z])); return o
    for kind,i,x,y,dx,dy in g.links(panel):
        r=np.random.default_rng(100+i%24); a=math.atan2(-dy,dx)+math.radians(r.normal(0,1.3)); 
        if kind==0:
            place3(me,x,-y,0,a,-10+r.normal(0,3),r.normal(0,1.5),k); place3(me,x,-y,0,a,170+r.normal(0,.01)-0,0,k) if False else None
            o=place3(me,x,-y,0,a,-10,0,k); o.scale=(k,k,-k) if False else o.scale
        else:
            for m in mes: place3(m,x,-y,0,a,62+r.normal(0,5),0,k)
    if panel=='front':
        lx,ly=g.LOCK; W=g.LOCKR
        ring=turned([(3.02-.0,0),(3.02,.0)],mat=pol) if False else None
        # ring over the lower rail
        rx,ry=g.RING; 
        for m in mes: place3(m,rx,-ry,.1,math.radians(-90),74,0,.80)
        dod=ngon(W,12,0); 
        put(solid(dod,2.4,rings=[(0,0),(.16,.24),(.36,.34),(.60,.30),(.70,.10),(.86,.10),(.92,.22),(1.05,.26),(1.16,.20),(1.20,-.16)],mat=pol,floor_mat=low),lx,-ly,-1.2,rx=0,ry=0)
        # rope moulding
        # notched chapter: letters raised, twelve o'clock is a gold lancet
        for j,ch in enumerate('OPENSATNOON'):
            h=(j+1)*30; T_=glyph(ch,1.72); q=T_.bounds; T_=sa.translate(T_,-(q[0]+q[2])/2,-(q[1]+q[3])/2).buffer(.055); L=solid(T_,.42,.09,6,profile='chamfer',mat=pol); a=math.radians(h); R_=W-2.42; put(L,lx+R_*math.sin(a),-ly+R_*math.cos(a),.90,rz=-h)
        for j in range(12):
            h=j*30+15; a=math.radians(h); R_=W-2.35; put(sphere(.17,pol),lx+R_*math.sin(a),-ly+R_*math.cos(a),1.02)
        put(solid(sa.translate(lancet(1.0,1.95,0,-.95,1.15),0,0),.5,None,profile='chisel',slope=.9,mat=pol),lx,-ly+W-2.42,.90)
        # inner boss: sunburst flutes falling into the keyhole
        inn=W-3.75; put(turned([(inn,0),(inn,.42),(inn-.10,.54),(inn-.26,.56),(inn-.36,.46),(inn-.40,.30),(0,.30)],mat=pol,segs=240),lx,-ly,.72)
        kh=lancet(1.35,2.7,0,-1.55,1.1); esc=kh.buffer(.62,join_style='mitre',mitre_limit=6)
        fl=so.unary_union([sa.rotate(sg.Polygon([(-.0,.2),(-.30,inn-.62),(0,inn-.50),(.30,inn-.62)]),15*i,origin=(0,0)) for i in range(24)]).intersection(disc(inn-.5)).difference(esc.buffer(.12)); put(solid(fl,.40,None,profile='chisel',slope=.8,mat=pol),lx,-ly,.90)
        put(solid(esc.difference(kh),.72,None,profile='chisel',slope=1.0,mat=pol),lx,-ly,1.0)
        put(solid(kh.buffer(.05),.03,0,mat=('glow',dict(color='#000000',strength=0))),lx,-ly,1.06)
        # shackle: a plain polished bow, two collars
        R=W*.56; t=np.linspace(0,np.pi,120); top=W*.985; sy=g.SHY; P=np.vstack([[R,W*.7,0]]+[[R*math.cos(q),top+sy+R*.92*math.sin(q),0] for q in t]+[[-R,W*.7,0]]); P=smooth_path(P,300); put(tube(P,.98,mat=pol,sides=64),lx,-ly,-.25)
        for sx in (1,-1): put(lathe([(.94,-.9),(1.16,-.9),(1.16,-.2),(1.34,-.1),(1.42,.1),(1.34,.3),(1.18,.38),(1.28,.48),(1.30,.66),(1.14,.82),(.94,.84)],96,mat=pol),lx+sx*R,-ly+W*.985-.55,-.25)
    x0,y0,x1,y1=BOX_[panel]
    for x,y in ((x0,y0),(x1,y0),(x0,y1),(x1,y1)): mesh([[x,-y,0],[x+.001,-y,0],[x,-y+.001,0]],[[0,1,2]],pol,None)
if __name__=='__main__':
    from atelier.three import *
    from atelier import three as T
    HERE_=HERE; BOX_=BOX
    panel,q,smp=sys.argv[1],float(sys.argv[2]),int(sys.argv[3]); x0,y0,x1,y1=BOX[panel]; w,h=round((x1-x0)*q),round((y1-y0)*q); v=os.path.getmtime(HERE+'/geo.py')
    L=dict(preset='product',front=1.0,key=1.2,left=.95,right=1.3,low=1.2)
    T.CACHE=HERE+'/cache/tmp'; T.render(scene,w,h,samples=smp,cam=dict(preset='front',lens=700),lights=L,fit=1.0,args=dict(panel=panel,v=v),max_mp=60,cache=True,verbose=True)
    import glob; f=max(glob.glob(T.CACHE+'/*.npy'),key=os.path.getmtime); a=np.load(f); assert a.shape==(h,w,4); np.save(f'{HERE}/cache/{panel}_{q:g}.npy',a); os.remove(f)
    from atelier import save, on
    save(f'{HERE}/cache/{panel}_look.png',np.clip(on(T.grade(a.astype(np.float32)),'#15161a'),0,1),q)
