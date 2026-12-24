"""python3 scene3d.py front|back beauty|id pxcm samples. id: r metal one (shrine), g metal two (numerals), b pave"""
import sys, os; HERE=os.path.dirname(os.path.abspath(__file__)); sys.path[:0]=[HERE,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd())]
import numpy as np
def scene(panel='front',mode='beauty',P=None,sz=.4,v=0):
    import sys, math; sys.path.insert(0,HERE_); import geo as g, shapely, shapely.geometry as sg, shapely.affinity as sa, shapely.ops as so
    import bpy as B
    ID=mode=='id'; rgb=dict(a=(1.,0.,0.),b=(0.,1.,0.),s=(0.,0.,1.))
    def M(k,name,**kw): return ('glow',dict(color=rgb[k],strength=1.)) if ID else (name,kw)
    lin=lambda v:(v,v*.995,v*.985); E=.0012; big=1. if panel=='front' else 1.35
    crk=None; s1=M('a','antique',color=lin(.84),rough=.11,reach=.016,dark=1.,edge=E,hand=1.3); p1=M('a','polished',color=lin(.88),rough=.08,edge=E,hand=.8); f1=M('a','antique',color=lin(.30),rough=.35,reach=.02,dark=1.,edge=E)
    p2=M('b','polished',color=lin(.90),rough=.07,edge=E,hand=.9); f2=M('b','antique',color=lin(.42),rough=.35,reach=.02,dark=1.,edge=E); st=M('s','polished',color=lin(.95),rough=.015,edge=0,hand=0); cab=M('b','enamel',color=(.45,.45,.45),rough=.02)
    def glyph(ch,size):
        """Metamorphous capitals; its uncial E reads as a C at arm's length, so ours is drawn from its own L"""
        if ch!='E': return outline_text(ch,'Metamorphous-400',size)
        L_=outline_text('L','Metamorphous-400',size); x0,y0,x1,y1=L_.bounds; F_=sa.scale(L_,1,-1,origin=(0,(y0+y1)/2)); w_=x1-x0; ym=(y0+y1)/2; s_=.075*size; xs=x0+.22*w_
        arm=sg.Polygon([(xs,ym-s_*.5),(x0+.74*w_,ym-s_*.5),(x0+.80*w_,ym-s_*1.7),(x0+.88*w_,ym-s_*1.7),(x0+.88*w_,ym+s_*1.7),(x0+.80*w_,ym+s_*1.7),(x0+.74*w_,ym+s_*.5),(xs,ym+s_*.5)]); return so.unary_union([L_,F_,arm])
    rng=np.random.default_rng(12)
    def inst(me,x,y,z,s=1.,R=np.eye(3)): o=B.data.objects.new('i',me); B.context.scene.collection.objects.link(o); o.matrix_world=_mat4(R*s,np.array([x,y,z])); return o
    def data(o): me=o.data; B.data.objects.remove(o); return me
    ball=lambda m:lathe([(math.cos(q),math.sin(q)) for q in np.radians(np.linspace(-90,90,13))],22,mat=m,crease=60); bead1=data(ball(p1)); bead2=data(ball(p2))
    def beads(shape,r,pitch,z,me):
        for p in getattr(shape,'geoms',[shape]):
            for ring in [p.exterior,*p.interiors]:
                n=max(6,int(ring.length/pitch))
                for i in range(n): c=ring.interpolate((i+.5)*ring.length/n); inst(me,c.x,c.y,z,r)
    # ---- brilliant: table, star facets, girdle. Foil-backed, so the facets are mirrors
    n=8; a=np.arange(n)*2*np.pi/n; T=np.c_[.52*np.cos(a),.52*np.sin(a),0*a+.40]; K=np.c_[.80*np.cos(a+np.pi/n),.80*np.sin(a+np.pi/n),0*a+.24]; G=np.c_[np.cos(np.arange(16)*np.pi/8),np.sin(np.arange(16)*np.pi/8),np.zeros(16)]; V=np.vstack([T,K,G,G-[0,0,.25]]); F=[list(range(8))]
    for i in range(8):
        j=(i+1)%8; k=(i-1)%8; F+=[[i,8+i,j],[i,8+k,16+2*i],[i,16+2*i,8+i],[8+i,16+2*i,16+2*i+1],[8+i,16+2*i+1,16+(2*i+2)%16]]
        F[-1:]=[[8+i,16+2*i+1,16+(2*i+2)%16]]; F+=[[8+i,16+(2*i+2)%16,j]]
    F+=[[16+i,32+i,32+(i+1)%16,16+(i+1)%16] for i in range(16)]; br=data(mesh(V.tolist(),F,st,1))
    def tilt(ax,ay,az): cx,sx,cy,sy,cz,s_=math.cos(ax),math.sin(ax),math.cos(ay),math.sin(ay),math.cos(az),math.sin(az); return np.array([[cz,-s_,0],[s_,cz,0],[0,0,1.]])@np.array([[cy,0,sy],[0,1,0],[-sy,0,cy]])@np.array([[1,0,0],[0,cx,-sx],[0,sx,cx]])
    # ---- numerals
    Z=.6
    for D in g.digits(panel):
        put(solid(D,1.5*big,rings=[(q*big,h*big) for q,h in [(0,0),(.07,.16),(.18,.27),(.30,.28),(.42,.20),(.50,.04),(.53,-.16)]],mat=p2,floor_mat=f2),z=Z)
        beads(D.buffer(.16*big),.19*big,.40*big,Z+.95*big,bead2)
    zt=Z+(1.5-.28-.16)*big
    for x,y,t in P: inst(br,x,y,zt+.10,sz/2*.99,tilt(*np.radians(rng.normal(0,5.,2)),t+rng.uniform(0,.3)))
    def cabochon(x,y,r,z,mt,claws=0):
        put(turned([(r+.52*big,0),(r+.52*big,.34),(r+.44*big,.50),(r+.32*big,.54),(r+.24*big,.46),(r+.20*big,.30),(r+.16*big,.62),(r+.06*big,.74),(r-.05,.66),(r-.08,.2),(0,.2)],mat=mt,segs=160),x,y,z)
        t=np.radians(np.linspace(90,0,26)); put(turned([(0.,.62*r+.35)]+[(r*math.cos(q),.62*r*math.sin(q)+.35) for q in t[1:]],mat=cab,segs=160),x,y,z)
        me=bead2 if mt is p2 else bead1; n=int(2*math.pi*(r+.36*big)/(.36*big))
        for i in range(n): q=2*math.pi*i/n; inst(me,x+(r+.37*big)*math.cos(q),y+(r+.37*big)*math.sin(q),z+.50,.135*big)
    for x,y,r in g.cabs(panel): cabochon(x,y,r,zt-.02,p2)
    if panel=='front':
        band=g.arch(0).difference(g.arch(g.BW,foot=90)); up=sg.box(0,-g.SPR,64,0); archv=band.intersection(up)
        put(solid(archv,1.5,rings=[(0,0),(.10,.20),(.26,.30),(.42,.28),(.52,.14),(.62,.10),(.70,.22),(.80,.26),(.90,.18),(.96,-.12)],mat=p1,floor_mat=f1),z=0)
        beads(g.arch(1.02).exterior.intersection(up.buffer(-.5)).buffer(.001),.12,.31,1.22,bead1); beads(g.arch(g.BW-1.02).exterior.intersection(up.buffer(-.5)).buffer(.001),.12,.31,1.22,bead1)
        for side,w in ((-1,'MERI'),(1,'NAID')):
            for i,ch in enumerate(w):
                th=g.THM*(.36+.168*i); p,nn=g.on_arch(g.BW/2,th,side); rot=math.degrees(math.atan2(nn[1],nn[0]))-90; T_=glyph(ch,2.75); b=T_.bounds; T_=sa.translate(T_,-(b[0]+b[2])/2,-(b[1]+b[3])/2).buffer(.075)
                put(solid(T_,.62,.13,8,profile='chamfer',mat=p2),p[0],p[1],1.0,rz=rot)
                if i<3: q,_=g.on_arch(g.BW/2,th+g.THM*.084,side); inst(br,q[0],q[1],1.2,.24); put(turned([(.36,0),(.36,.26),(.31,.32),(.25,.28),(.24,.1)],mat=p2,segs=48),q[0],q[1],1.0)
            for i,rr in enumerate((1.0,.82,.66,.50)):
                th=g.THM*(.055+.071*i-.004*i*i); q,_=g.on_arch(g.BW/2,th,side); inst(br,q[0],q[1],1.25,rr); put(turned([(rr+.22,0),(rr+.22,.34),(rr+.13,.42),(rr+.03,.38),(rr-.02,.1)],mat=p2,segs=64),q[0],q[1],.95)
        # apex stone
        q=g.on_arch(g.BW/2-.35,math.acos(g.OFF/(g.RO-g.BW/2+.35)),1)[0]; cabochon(g.CX,q[1]-.15,1.05,1.0,p2)
        # crockets and finial
        def hook():
            t=np.linspace(0,1,60); an=np.radians(88-215*np.clip((t-.22)/.78,0,1)**1.25); c=np.cumsum(np.c_[np.cos(an),np.sin(an)]*(2.9/60),0); r=.62*(1-t)**.8+.20
            lf_=so.unary_union([sg.Point(*p).buffer(q) for p,q in zip(c,r)]+[sg.Point(*c[-1]).buffer(.44)]+[sa.translate(sa.rotate(sa.scale(sg.Point(0,0).buffer(.5),.62,1.25),-50,origin=(0,0)),-.62,.72)]); return lf_.buffer(-.05).buffer(.05)
        hk=hook(); lf=data(solid(hk,1.05,.36,8,mat=s1)); lfm=data(solid(sa.scale(hk,-1,1,origin=(0,0)),1.05,.36,8,mat=s1))
        for side in (-1,1):
            for i in range(7):
                th=math.acos(g.OFF/g.RO)*(.16+.128*i); p,nn=g.on_arch(.25,th,side); a=math.atan2(nn[1],nn[0])-math.pi/2; inst(lfm if side>0 else lf,p[0],p[1],.0,.92,tilt(0,0,a))
        top=-g.SPR+math.sqrt(g.RO**2-g.OFF**2); put(lathe([(0,3.9),(.10,3.7),(.16,2.9),(.42,2.6),(.62,2.2),(.42,1.8),(.24,1.6),(.24,1.1),(.60,.8),(.72,.5),(.60,.2),(.35,0),(.35,-.8),(0,-.8)],64,mat=p1),g.CX,top-.4,.6,s=.72)
        # jambs: clustered shafts, capitals, bases
        x0=g.A-g.BW
        for side in (-1,1):
            for k,(dx,r) in enumerate(((.72,.72),(2.15,.95),(3.58,.72))):
                x=g.CX+side*(x0+dx); L=g.FOOT-g.SPR; f=lambda t,y,q:q*(1-.0*np.cos(8*t)); put(lathe([(r,-L+2.0),(r,-1.9)],64,mat=p1),x,-g.SPR,.3)
                put(lathe([(r+.36,-L),(r+.36,-L+.7),(r+.22,-L+.85),(r+.34,-L+1.15),(r+.30,-L+1.4),(r+.06,-L+1.55),(r+.18,-L+1.8),(r,-L+2.0)],64,mat=s1),x,-g.SPR,.3)
                put(lathe([(r,-L*.5-.35),(r+.20,-L*.5-.2),(r+.26,-L*.5),(r+.20,-L*.5+.2),(r,-L*.5+.35)],64,mat=p1),x,-g.SPR,.3)
                put(lathe([(r,-2.1),(r+.16,-2.0),(r+.16,-1.8),(r,-1.7),(r+.04,-1.2),(r+.30,-.55),(r+.34,-.3)],64,mat=s1),x,-g.SPR,.3)
                pass
            put(box(g.BW+.9,.62,2.9,.14,p1),g.CX+side*(x0+g.BW/2),-g.SPR-.02,.4)
            # pinnacle
            X=g.CX+side*(g.A+1.75); bot=-g.FOOT; put(put(lathe([(1.02,0),(1.02,17.6),(1.3,17.8),(1.3,18.3),(1.0,18.5),(1.0,22.6),(1.42,22.9),(1.42,23.5),(1.05,23.7),(.10,33.8),(0,33.8)],8,mat=s1,crease=10),ry=22.5),X,bot,.2) if False else put(lathe([(1.02,0),(1.02,17.6),(1.3,17.8),(1.3,18.3),(1.0,18.5),(1.0,22.6),(1.42,22.9),(1.42,23.5),(1.05,23.7),(.10,33.8),(0,33.8)],8,mat=s1,crease=10),X,bot,.2,ry=9)
            inst(bead1,X,bot+34.0,.2,.42)
            for i in range(4):
                for sd in (-1,1): yy=25.4+2.05*i; rr=1.05*(1-(yy-23.7)/10.2)+.05; inst(lfm if sd>0 else lf,X+sd*(rr-.12),bot+yy,-.1,.40,tilt(0,0,-sd*math.radians(74)))
            for yy in (2.2,): put(solid(lancet(.95,12.5,0,0,1.6),.2,.09,mat=f1),X,bot+yy,1.05)
        # plinth
        put(box(2*g.A+7.4,1.5,3.0,.22,s1),g.CX,-g.FOOT-.70,.1); put(solid(sg.box(-g.A-4.6,-.65,g.A+4.6,.65),2.2,.55,12,profile='ogee',mat=p1),g.CX,-g.FOOT-2.05,-.4)
        for i in range(27): inst(br,g.CX+(i-13)*1.42,-g.FOOT-.70,1.62,.36)
        # rose
        from atelier import ornament as orn
        X,Y,R,rs=g.OCU; w=orn.rose(R,[dict(kind='petals',to=.86,n=12,acute=1.25,foils=0,eyes=0)],bar=.40,rim=.7); bar=sa.scale(w.geom('bar'),1,-1,origin=(0,0)).difference(disc(rs+.2)); put(solid(bar.buffer(.02),1.1,None,profile='chisel',slope=.9,mat=s1),X,Y,.1)
        put(turned([(R+.05,0),(R+.05,1.0),(R-.05,1.3),(R-.25,1.42),(R-.45,1.3),(R-.55,1.0),(R-.55,0)],mat=p1,segs=300),X,Y,.1)
        cabochon(X,Y,rs,.7,p2)
        for i in range(12): q=math.radians(30*i); r_=R*.80; inst(br,X+r_*math.sin(q),Y+r_*math.cos(q),1.2,.30)
    x0,y0,x1,y1=g.BOX[panel]
    for x,y in ((x0,y0),(x1,y0),(x0,y1),(x1,y1)): mesh([[x,-y,0],[x+.001,-y,0],[x,-y+.001,0]],[[0,1,2]],p1,None)
if __name__=='__main__':
    from atelier.three import *
    from atelier import three as T
    import geo as g, glob
    HERE_=HERE; panel,mode,q,smp=sys.argv[1],sys.argv[2],float(sys.argv[3]),int(sys.argv[4]); x0,y0,x1,y1=g.BOX[panel]; w,h=round((x1-x0)*q),round((y1-y0)*q); P,sz=g.stones(panel)
    L=dict(preset='product',front=1.0,key=1.2,left=.95,right=1.3,low=1.3)
    T.CACHE=HERE+f'/cache/tmp_{panel}_{mode}'; T.render(scene,w,h,samples=smp,cam=dict(preset='front',lens=700),lights=L,fit=1.0,args=dict(panel=panel,mode=mode,P=P,sz=sz,v=os.path.getmtime(HERE+'/geo.py')),max_mp=60,cache=True,verbose=True)
    f=max(glob.glob(T.CACHE+'/*.npy'),key=os.path.getmtime); a=np.load(f); assert a.shape==(h,w,4); np.save(f'{HERE}/cache/{panel}_{mode}_{q:g}.npy',a); os.remove(f)
