"""PLATE: a gothic harness in one piece with the garment. Three lights in three channels: R = sky, G = ground, B = lamps. modes: beauty, id1, id2"""
import numpy as np, math, os, sys
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
FRAMES={p:dict(w=108.4,h=84.0,lens=1200) for p in('front','back')}
def LIGHTS(part,mode): return dict(preset='product',front=0,world=(0,0),key='#0000ff',left='#0000ff',top='#0000ff',right='#0000ff',rim='#0000ff',low='#0000ff',backl=0,backr=0)
def build(part,mode):
    import bpy as B, geo as G, shapely.geometry as sg
    ID=mode[:2]=='id'; rng=np.random.default_rng(12); g=lambda v:(v,v,v); CL=['steel','gilt','leather','mail','plack','x']
    def M(cls,name,**kw):
        if ID: i=CL.index(cls); on=i//3+1==int(mode[2]); return ('glow',dict(color=tuple(float(on and j==i%3) for j in range(3)),strength=1.0))
        return (name,kw)
    pol=M('steel','antique',color=g(.88),rough=.115,dark=.75,reach=.018,hand=.9,edge=.0010); plk=M('plack','antique',color=g(.88),rough=.115,dark=.75,reach=.018,hand=.9,edge=.0010); gil=M('gilt','antique',color=g(.92),rough=.12,dark=.8,reach=.010,edge=.0010); lea=M('leather','leather',color='#7a7a7a',rough=.4); mai=M('mail','polished',color=g(.95),rough=.2,edge=0); dk=M('mail','matte',color='#0c0c0c')
    F=FRAMES[part]; w,h=F['w']/2,F['h']/2; fr=mesh([[-w,-h,0],[w,-h,0],[w,h,0],[-w,h,0]],[[0,1,2,3]],'matte',None); fr.hide_render=True; V3=lambda X,Y,Z:np.stack([X,h-Y,Z],-1)
    def sheet(X,Y,Z,m,thick=.35,crease=50): return surface(V3(X,Y,Z),m,uv=False,thick=thick,crease=crease)
    def rope(P,r,m,turns=1.25,lobes=3,amp=.17):
        P=np.asarray(P); L=np.linalg.norm(np.diff(P,axis=0),axis=1).sum(); n=int(L/.10); s=np.r_[0,np.cumsum(np.linalg.norm(np.diff(P,axis=0),axis=1))]; u=np.linspace(0,s[-1],n); P=np.stack([np.interp(u,s,P[:,k]) for k in range(3)],1); t=np.linspace(0,2*math.pi,30,endpoint=False); rr=1-amp*2*(1-np.abs(np.cos(t*lobes/2)))**1.0; return tube(P,r,section=np.stack([rr*np.cos(t),rr*np.sin(t)],1),twist=360*L/(r*2*math.pi*turns)/1.0,caps=False,mat=m,crease=60)
    def rivet(x,y,z,r=.62): return put(turned([(0,.60*r),(.35*r,.56*r),(.70*r,.38*r),(.92*r,.12*r),(1.0*r,0),(1.12*r,-.02*r),(1.12*r,-.5*r),(0,-.5*r)],mat=gil,segs=40),x,h-y,z)
    if not ID:       # the world the steel mirrors: open sky over dark ground
        th=np.radians(np.linspace(-89.9,89.9,90)); ph=np.radians(np.linspace(0,360,181)); R=4000.; Pq=np.stack([R*np.cos(th)[:,None]*np.sin(ph)[None],R*np.sin(th)[:,None]*np.ones((1,181)),R*np.cos(th)[:,None]*np.cos(ph)[None]],-1); m=B.data.materials.new('sky'); m.use_nodes=True; t=m.node_tree; [t.nodes.remove(n) for n in list(t.nodes) if n.type=='BSDF_PRINCIPLED']; N=t.nodes.new; K=t.links.new
        c=N('ShaderNodeNewGeometry'); v=N('ShaderNodeVectorMath'); v.operation='NORMALIZE'; K(c.outputs['Position'],v.inputs[0]); s=N('ShaderNodeSeparateXYZ'); K(v.outputs[0],s.inputs[0])
        def ramp(sock,stops):
            r=N('ShaderNodeValToRGB'); e=r.color_ramp.elements; e[0].position=stops[0][0]; e[0].color=(*stops[0][1],1); e[1].position=stops[-1][0]; e[1].color=(*stops[-1][1],1)
            for p,q in stops[1:-1]: z=e.new(p); z.color=(*q,1)
            mr=N('ShaderNodeMapRange'); mr.inputs[1].default_value=-1; mr.inputs[2].default_value=1; K(sock,mr.inputs[0]); K(mr.outputs[0],r.inputs[0]); return r.outputs[0]
        col=ramp(s.outputs[1],[(0,(0,.55,0)),(.18,(0,.30,0)),(.37,(0,.10,0)),(.405,(.05,.03,0)),(.43,(1.0,0,0)),(.52,(.80,0,0)),(.68,(.48,0,0)),(.86,(.26,0,0)),(1,(.34,0,0))])
        n=N('ShaderNodeTexNoise'); n.inputs['Scale'].default_value=1.7; n.inputs['Detail'].default_value=5; sc=N('ShaderNodeVectorMath'); sc.operation='MULTIPLY'; sc.inputs[1].default_value=(1,2.6,1); K(v.outputs[0],sc.inputs[0]); K(sc.outputs[0],n.inputs['Vector']); q=N('ShaderNodeMapRange'); q.inputs[1].default_value=.44; q.inputs[2].default_value=.62; q.inputs[3].default_value=.62; q.inputs[4].default_value=1.75; K(n.outputs[0],q.inputs[0]); mx=N('ShaderNodeVectorMath'); mx.operation='SCALE'; K(col,mx.inputs[0]); K(q.outputs[0],mx.inputs['Scale']); em=N('ShaderNodeEmission'); K(mx.outputs[0],em.inputs[0]); em.inputs[1].default_value=1.55; o_=[n for n in t.nodes if n.type=='OUTPUT_MATERIAL'][0]; K(em.outputs[0],o_.inputs[0]); o=surface(Pq,m,uv=False); o['noframe']=1; o.visible_camera=False; o.visible_shadow=False
    # ------------------------------------------------ mail at the sides and under the arm
    put(box(108,84,.2,0,dk),0,0,-2.5); ring=tube([(.46*math.cos(a),.46*math.sin(a),0) for a in np.linspace(0,2*math.pi,20,endpoint=False)],.085,closed=True,sides=8,mat=mai); me=ring.data; B.data.objects.remove(ring)
    for sd in(-1,1):
        for r in range(78):
            for c in range(25):
                x=20.2+c*.66; y=28+r*.44; o=B.data.objects.new('r',me); B.context.scene.collection.objects.link(o); o.location=(sd*x+(.33 if r%2 else 0),h-y,1.2*math.sin((x-25)*.25)); o.rotation_euler=(math.radians(34 if r%2 else -34),math.radians(12),0)
    # ------------------------------------------------ breast or back plate
    yt=G.ytop(part); u=np.linspace(-1,1,1121); v=np.linspace(0,1,421); X=np.empty((421,1121)); Y=np.empty_like(X)
    for k in range(6):
        if k==0: Y=np.outer(v,np.ones(1121))*57
        X=np.outer(np.ones(421),u)*G.side(np.clip(Y,0,60)); T=yt(np.minimum(np.abs(X[0]),36)); Y=T+(58.5-T)*v[:,None]
    Z=G.zbreast(X,Y,part); sheet(X,Y,Z,pol)
    nk=G.neck_curve(part); nz=G.zbreast(nk[:,0],nk[:,1],part); rope(V3(nk[:,0],nk[:,1]+.35,nz+.35),.78,gil)
    for y in (42.5,50.5):                              # the straps that close the harness at the side
        for sd in(-1,1):
            e=float(G.side(y)); put(box(9,2.5,.45,.12,lea),sd*(e+2.4),h-y,2.2+3.0,ry=sd*14); bk=sg.box(-1.15,-1.9,1.15,1.9).buffer(.35).difference(sg.box(-.75,-1.45,.75,1.45)); put(solid(bk,.5,.16,6,mat=gil),sd*(e+2.0),h-y,6.0,ry=sd*14); put(tube([(-1.1,0,.55),(1.2,0,.62)],.17,mat=gil),sd*(e+2.0),h-y,6.0,ry=sd*14)
            for q in(0,1): rivet(sd*(e-1.1),y-.6+1.2*q,float(G.zbreast(np.array([e-1.1]),np.array([y]),part)[0])+.2,.32)
    # ------------------------------------------------ plackart
    u2=np.linspace(-28.2,28.2,1201); X=np.outer(np.ones(121),u2); T=G.placktop(np.abs(u2)); Y=T+(58.6-T)*np.linspace(0,1,121)[:,None]; Z=G.zplack(X,Y); sheet(X,Y,Z,plk); tube(V3(u2,T,G.zplack(u2,T)+.12),.34,mat=gil)
    for x in(9,17.5,25): 
        for sd in(-1,1): rivet(sd*x,G.placktop(x)+3.65,G.zplack(np.array([sd*x*1.]),np.array([G.placktop(x)+3.65]))[0]+.1,.55)
    # ------------------------------------------------ faulds: five lames
    x=np.linspace(-35,35,401); zb=lambda X:12.2*np.sqrt(np.clip(1-(np.abs(X)/38)**2.1,.02,1))+2.2*np.exp(-np.abs(X)/4.5)
    for i in range(4,-1,-1):
        y1=G.fauld_y(i,x); y0=(G.fauld_y(i-1,x) if i else np.full_like(x,57.))-2.4; v=np.linspace(0,1,50)[:,None]; Y=y0+(y1-y0)*v; Z=zb(x)[None]+.9*v+.75*np.sin(np.pi*v)-.25*i+.22*i*0; sheet(np.outer(np.ones(50),x),Y,Z,pol,.3); tube(V3(x,y1,Z[-1]+.05),.36,mat=gil)
        for sd in(-1,1):
            for q in (13.,26.5): yy=float(np.interp(sd*q,x,y1))-(5.0 if i==4 else 3.45); rivet(sd*q,yy,float(np.interp(sd*q,x,Z[21 if i==4 else 30]))+.12,.62)
    # ------------------------------------------------ pauldrons: a fluted shell and four lames down the arm
    b=np.linspace(-20.5,13.6,241)
    for sd in(-1,1):
        for i in range(5,0,-1):
            a1=G.pa_edge(i,b); a0=G.pa_edge(i-1,b)-2.2 if i>1 else -7.5+np.where(b>0,.112,.026)*b**2; v=np.linspace(0,1,150 if i==1 else 45)[:,None]; A=a0+(a1-a0)*v; P=G.O_+A[...,None]*G.AX+np.broadcast_to(b,A.shape)[...,None]*G.BX; cyl=9.5*np.sqrt(np.clip(1-((b+2.5)/20)**2,.02,1)); Z=(9.5 if i==1 else 7.6-.62*i)+cyl[None]*(.62 if i>1 else .62)+1.0*v+.7*np.sin(np.pi*v)
            if i==1:
                Z=Z-3.2*(1-v)**2.2*np.ones_like(A); an=np.arctan2(np.broadcast_to(b,A.shape),A+13.0); fl=1-np.sqrt(np.sin(an*8.5)**2+.012); Z=Z+1.25*fl*np.clip((A+4)/5,0,1)*np.clip((a1-3.9-A)/2.2,0,1)
            else: Z=Z+.55*np.exp(-np.abs(b)/1.6)
            sheet(P[...,0]*sd,P[...,1],Z,pol,.35); E=np.stack([P[-1,:,0]*sd,P[-1,:,1]],1)
            if i in(1,5): rope(V3(E[:,0],E[:,1],Z[-1]+.15),.62,gil)
            else: tube(V3(E[:,0],E[:,1],Z[-1]+.05),.34,mat=gil)
            if i==1: tube(V3(P[0,:,0]*sd,P[0,:,1],Z[0]+.1),.40,mat=gil)
            for q in(-12.5,8.8):
                aa=float(np.interp(q,b,a1))-(4.4 if i==1 else 3.35)-(1.4 if i==5 else 0); p=G.O_+aa*G.AX+q*G.BX; rivet(p[0]*sd,p[1],float(np.interp(q,b,Z[int(len(v)*.68)]))+.1,.60)
    for o in B.context.scene.objects:
        if o is not fr: o['noframe']=1
