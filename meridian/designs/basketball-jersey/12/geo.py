"""RELIQUARY geometry. cm, y UP inside (canvas y = -Y). Shared by the Blender scene and by art.py"""
import sys; sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
import numpy as np, math, functools, shapely, shapely.geometry as sg, shapely.affinity as sa, shapely.ops as so
BOX=dict(front=(6.,17.,58.,75.),back=(8.,14.,56.,62.))
CX=32.; A=17.4; BW=4.2; SPR=49.3; RISE=27.; RO=(A*A+RISE*RISE)/(2*A); OFF=RO-A; FOOT=68.8
STONE=.60; COL=2.0        # pave stone, big cabochon radius
def arch(inset,foot=FOOT):
    """pointed arch with straight jambs, offset inwards by inset"""
    r=RO-inset; a=A-inset; h=math.sqrt(r*r-OFF*OFF); t=np.linspace(0,math.acos(OFF/r),160)
    R=np.stack([-OFF+r*np.cos(t),r*np.sin(t)],1); L=R[::-1]*[-1,1]; P=np.vstack([[[a,-(foot-SPR)]],R,L[1:],[[-a,-(foot-SPR)]]]); return sg.Polygon(P+[CX,-SPR])
def on_arch(inset,th,side):
    r=RO-inset; x=-OFF+r*math.cos(th); y=r*math.sin(th); n=np.array([math.cos(th),math.sin(th)]); s=1 if side>0 else -1; return np.array([CX+s*x,-SPR+y]),n*[s,1]
THM=math.acos(OFF/(RO-BW/2))
def digit(ch,h,sx=.77):
    from atelier.three import outline_text
    g=outline_text(ch,'GrenzeGotisch-900',10); b=g.bounds; g=sa.translate(g,-(b[0]+b[2])/2,-(b[1]+b[3])/2); k=h/(b[3]-b[1]); return sa.scale(g,k*sx,k,origin=(0,0)).buffer(.12).buffer(-.12)
def digits(panel):
    """[(shape, [cabochon centres])]"""
    h,cy,gap=(22.4,-57.0,1.1) if panel=='front' else (34.,-38.,1.6)
    sx=.73 if panel=='front' else .785; a,b=digit('1',h,sx),digit('2',h,sx); wa=a.bounds[2]-a.bounds[0]; wb=b.bounds[2]-b.bounds[0]; W=wa+wb+gap; x=CX-W/2
    a=sa.translate(a,x+wa/2,cy); b=sa.translate(b,x+wa+gap+wb/2,cy); return a,b
def cabs(panel):
    """widest places of the strokes, where a goldsmith would put the big stones"""
    out=[]; a,b=digits(panel); k=1. if panel=='front' else 1.55
    for i,g in enumerate((a,b)):
        x0,y0,x1,y1=g.bounds; H=y1-y0; bands=[(.0,.34),(.66,1.)] if i==0 else [(.0,.36),(.62,1.)]
        for lo,hi in bands:
            c=shapely.maximum_inscribed_circle(g.intersection(sg.box(x0,y0+lo*H,x1,y0+hi*H)),tolerance=.02); p=c.coords[0]; r=c.length; out.append((p[0],p[1],min(COL*k,r-.95*(1 if panel=='front' else 1.2))))
    return out
OCU=(CX,-(SPR-12.3),7.4,2.7)      # rose above the numerals: x, y, radius, stone
@functools.lru_cache(4)
def stones(panel):
    """pave positions [x,y,angle], locked at one layout resolution"""
    import cv2
    import hashlib,os; f=os.path.dirname(os.path.abspath(__file__))+f"/cache/stones_{panel}_{hashlib.md5(open(os.path.abspath(__file__),'rb').read()).hexdigest()[:8]}.npz"
    if os.path.exists(f): z=np.load(f); return z['P'],float(z['s'])
    q=20; x0,y0,x1,y1=BOX[panel]; W,H=round((x1-x0)*q),round((y1-y0)*q); m=np.zeros((H*2,W*2),np.uint8); s=STONE*(1. if panel=='front' else 1.3); bez=.62*(1. if panel=='front' else 1.35)
    for g in digits(panel):
        g=g.buffer(-bez)
        for c in cabs(panel): g=g.difference(sg.Point(c[0],c[1]).buffer(c[2]+.62*(1 if panel=='front' else 1.3)))
        for p in getattr(g,'geoms',[g]):
            if p.is_empty: continue
            fx=lambda r:np.round((np.array(r.coords)*[1,-1]-[x0,y0])*2*q).astype(np.int32); cv2.fillPoly(m,[fx(p.exterior)]+[fx(r) for r in p.interiors],255)
    m=cv2.resize(m,(W,H),interpolation=cv2.INTER_AREA).astype(np.float32)/255
    # packed like a setter packs: stones touch the wall, then settle against each other
    from scipy.spatial import cKDTree
    d=cv2.distanceTransform((m>.5).astype(np.uint8),cv2.DIST_L2,5)/q; out=[]; n_,lab=cv2.connectedComponents((m>.5).astype(np.uint8)); rng=np.random.default_rng(12)
    for c in range(1,n_):
        core=(lab==c)&(d>=s*.5); yx=np.argwhere(core).astype(float)/q; full=np.argwhere(lab==c).astype(float)/q; dens=len(full); full=full[rng.random(len(full))<min(1,16.*len(full)/q/q*.845/(math.pi*s*s/4)*1.6/len(full))]
        if len(yx)<4: continue
        n=max(1,int(round(dens/q/q*.845/(math.pi*s*s/4)))); T=cKDTree(yx); best=None
        lo,hi=yx.min(0)-1,yx.max(0)+1; pt=s*1.035
        for ox in np.linspace(0,1,7)[:-1]:            # try the honeycomb in several positions, keep the fullest
            for oy in np.linspace(0,1,7)[:-1]:
                for flip in (0,1):
                    I,J=np.mgrid[0:int((hi[0]-lo[0])/pt*1.3)+3,0:int((hi[1]-lo[1])/pt*1.3)+3]; h_=np.stack([I*pt*.866+oy*pt,(J+.5*(I%2))*pt+ox*pt],-1).reshape(-1,2); h_=h_[:,::-1] if flip else h_; h_=h_+lo-pt; dd,_=T.query(h_); h_=h_[dd<.24*s]
                    if best is None or len(h_)>len(best): best=h_
        p=best; n=len(p)
        if n<3: p=yx[rng.choice(len(yx),max(1,n),replace=False)]; n=len(p)
        for it in range(14):
            _,i=cKDTree(p).query(full); cnt=np.bincount(i,minlength=n)[:,None]; mean=np.stack([np.bincount(i,full[:,k],minlength=n) for k in (0,1)],1)/np.maximum(cnt,1); p=p+(mean-p)*.8
            for _ in range(6):
                pr=cKDTree(p).query_pairs(s*1.0,output_type='ndarray')
                if len(pr): v=p[pr[:,0]]-p[pr[:,1]]; l=np.linalg.norm(v,axis=1,keepdims=True)+1e-6; u=v/l*(s-l)*.5; np.add.at(p,pr[:,0],u); np.add.at(p,pr[:,1],-u)
            p=yx[T.query(p)[1]]
        out.append(p)
    P=np.vstack(out); P=np.c_[P[:,1]+x0,-(P[:,0]+y0),rng.uniform(0,.8,len(P))]; np.savez(f,P=P,s=s); return P,s
