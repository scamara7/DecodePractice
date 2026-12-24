import numpy as np, cv2, sys, os, functools
from numba import njit
R_=(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()); sys.path.insert(0,R_)
import importlib.util
HERE=os.path.dirname(os.path.abspath(__file__)); k='scrap18_mill'
if k not in sys.modules: s_=importlib.util.spec_from_file_location(k,f'{HERE}/mill.py'); sys.modules[k]=importlib.util.module_from_spec(s_); s_.loader.exec_module(sys.modules[k])
m=sys.modules[k]; lin=m.lin; mx=m.mixh
# ------------------------------------------------------------------ cloths. P = the mood's dye book
C={}
def cloth(f): C[f.__name__]=f; return f
@cloth
def sail(U,V,P,s): return m.weave(U,V,.055,m.PLAIN,[(P['w'],1)],[(P['w'],1)],.55,.35,0,s)
@cloth
def linen(U,V,P,s): return m.weave(U,V,.075,m.PLAIN,[(P['l'],1)],[(mx(P['l'],P['w'],.5),1)],.75,.7,0,s)
@cloth
def chambray(U,V,P,s): return m.weave(U,V,.055,m.PLAIN,[(P['m'],1)],[(P['w'],1)],.7,.45,0,s)
@cloth
def drill(U,V,P,s): return m.weave(U,V,.075,m.TW31,[(P['a'],1)],[(mx(P['a'],P['k'],.35),1)],.8,.35,0,s)
@cloth
def denim(U,V,P,s): return m.weave(U,V,.08,m.TW31,[(P['d'],1)],[(mx(P['d'],P['w'],.7),1)],.8,.6,0,s)
@cloth
def madras(U,V,P,s):
    a,b,c,w,d,k=P['a'],P['b'],P['c'],P['w'],P['d'],P['k']; q=[(a,34),(w,3),(a,8),(k,5),(b,40),(d,14),(w,2),(d,6),(c,26),(w,10),(k,3),(w,10),(b,12)]; r=[(b,30),(k,4),(b,8),(w,3),(a,36),(c,16),(w,2),(c,5),(d,22),(w,12),(a,3),(w,8)]
    return m.weave(U,V,.055,m.PLAIN,q,r,.55,.8,0,s)
@cloth
def madras2(U,V,P,s):
    a,b,c,w,d=P['b'],P['c'],P['a'],P['w'],P['d']; q=m.mirror([(w,26),(a,10),(w,4),(b,16),(c,4),(b,6),(d,12),(w,3)]); r=m.mirror([(w,20),(b,12),(w,3),(a,18),(d,5),(a,5),(c,10),(w,4)]); return m.weave(U,V,.05,m.PLAIN,q,r,.55,.8,0,s)
@cloth
def tartan(U,V,P,s):
    q=m.mirror([(P['d'],22),(P['k'],4),(P['d'],4),(P['k'],20),(P['b'],3),(P['k'],3),(P['a'],14),(P['w'],2)]); return m.weave(U,V,.085,m.TW22,q,q,.75,.3,0,s)
@cloth
def seer(U,V,P,s): return m.seersucker(U,V,P['w'],P['m'],.36,.05,s)
@cloth
def seer2(U,V,P,s): return m.seersucker(U,V,P['w'],P['b'],.5,.05,s)
@cloth
def hound(U,V,P,s): q=[(P['k'],4),(P['w'],4)]; return m.weave(U,V,.15,m.TW22,q,q,.75,.35,0,s)
@cloth
def bighound(U,V,P,s): q=[(P['d'],8),(P['l'],8)]; return m.weave(U,V,.17,np.kron(m.TW22,np.ones((2,2),int)),q,q,.7,.35,0,s)
@cloth
def tatter(U,V,P,s): q=[(P['w'],20),(P['a'],3),(P['w'],20),(P['d'],3)]; return m.weave(U,V,.055,m.PLAIN,q,q,.55,.25,0,s)
@cloth
def herring(U,V,P,s): return m.weave(U,V,.12,m.HERR(10),[(P['d'],1)],[(mx(P['l'],P['m'],.4),1)],.8,.5,0,s)
@cloth
def gingham(U,V,P,s): q=[(P['b'],16),(P['w'],16)]; return m.weave(U,V,.055,m.PLAIN,q,q,.55,.25,0,s)
@cloth
def tick(U,V,P,s): return m.weave(U,V,.06,m.TW22,[(P['w'],14),(P['k'],2),(P['w'],2),(P['k'],8),(P['w'],2),(P['k'],2)],[(P['w'],1)],.7,.3,0,s)
@cloth
def pin(U,V,P,s): return m.weave(U,V,.06,m.TW22,[(P['k'],24),(P['l'],1)],[(mx(P['k'],P['d'],.3),1)],.7,.35,0,s)
@cloth
def window(U,V,P,s): q=[(P['d'],40),(P['b'],2),(P['d'],2),(P['b'],2)]; return m.weave(U,V,.075,m.TW22,q,q,.75,.35,0,s)
@cloth
def donegal(U,V,P,s):
    o=m.weave(U,V,.13,m.TW22,[(P['m'],1),(mx(P['m'],P['d'],.35),1)],[(mx(P['m'],P['k'],.3),1)],.8,.6,0,s); i=np.floor(U/.16).astype(np.int64); j=np.floor(V/.13).astype(np.int64); h=np.modf(np.sin(i*127.1+j*311.7+s)*43758.5)[0]; h=np.abs(h)
    for t,cc in ((.962,P['w']),(.975,P['a']),(.988,P['b'])): z=(h>t)&(h<t+.013); o[z]=lin(cc)*(o[z].mean(-1,keepdims=True)/np.maximum(o.mean(),1e-3))*.9
    return o
@cloth
def cord(U,V,P,s): return m.corduroy(U,V,P['b'],.36,s)
@cloth
def cord2(U,V,P,s): return m.corduroy(U,V,P['c'],.56,s)
@cloth
def foulard(U,V,P,s): return m.printed(U,V,m.foulard_tile('sun'),[P['a'],P['w'],P['c']],0,.034,.8,m.SATIN,.3,s)
@cloth
def foulard2(U,V,P,s): return m.printed(U,V,m.foulard_tile('d'),[P['k'],P['b'],P['w']],0,.034,.8,m.SATIN,.3,s)
@cloth
def garden(U,V,P,s): return m.printed(U,V,m.floral_tile(4,9.,.95),[P['w'],P['leaf'],P['a'],P['b'],P['c'],P['k'],P['leaf']],0,.042,0,m.PLAIN,.35,s)
@cloth
def chintz(U,V,P,s): return m.printed(U,V,m.floral_tile(11,15.,2.3),[P['k'],P['leaf'],P['a'],P['l'],P['c'],P['w'],P['leaf']],0,.05,0,m.PLAIN,.35,s)
# ------------------------------------------------------------------ colorways
def pal(w,l,m_,d,k,a,b,c,leaf): return dict(w=w,l=l,m=m_,d=d,k=k,a=a,b=b,c=c,leaf=leaf)
COLORS=[
 dict(lat='66N',name='Linen Closet',garment='#eef1f0',trim='#dfe7ea',swatch=['#ffffff','#a9c4da','#33527c','#e2552f'],thread='#2b4a78',mend='#e2552f',num='#2b4a78',
  P=pal('#f7f6f0','#dfe6e8','#a3c0d8','#5b83ad','#2b4672','#bcd3e2','#8fb0cf','#e9dcc2','#7ba3a6'),swap={'drill':'linen','cord':'sail','foulard2':'garden','chintz':'linen','window':'seer','tartan':'tatter'}),
 dict(lat='23N',name='Madras Summer',garment='#f1e4c8',trim='#22477a',swatch=['#f2663b','#f7b52c','#1fa39a','#22477a'],thread='#f7efdc',mend='#f7efdc',num='#c9341f',
  P=pal('#fbf3de','#f3dfb4','#79b7c4','#2263a0','#1d2f56','#f0613a','#f6b22b','#17a08f','#3e8a4c'),swap={}),
 dict(lat='0',name='Every Red We Had',garment='#d81e3a',trim='#ff7fa6',swatch=['#d81e3a','#ff7fa6','#ff5a1f','#5c0a1c'],thread='#ffd9df',mend='#fff3ee',num='#d81e3a',
  P=pal('#ffe9e6','#ffb3c4','#ff7fa6','#b3122c','#56091b','#e4202f','#ff5a24','#f6397f','#c21f5e'),swap={'denim':'drill','linen':'foulard2','foulard2':'linen','chambray':'cord','cord':'chambray','seer':'cord2','cord2':'seer'},flip=1),
 dict(lat='23S',name='Tobacco and Olive',garment='#6a4a2a',trim='#33301c',swatch=['#8a5a2c','#6c6b33','#d9b877','#2a2417'],thread='#e8cf98',mend='#efe2c2',num='#3a2413',
  P=pal('#e6d5ae','#c9ad78','#a07d4a','#57552b','#2a2316','#a2531f','#7a7434','#c98a2e','#7d8144'),swap={'chambray':'donegal','donegal':'drill','linen':'herring','herring':'linen','seer':'cord','cord':'seer','tick':'pin','pin':'tick'}),
 dict(lat='66S',name='Black on Black',garment='#141417',trim='#0e0e10',swatch=['#0e0e10','#2c2c33','#5b5b66','#e9e4d6'],thread='#8b8b96',mend='#e9e4d6',num='#e9e4d6',
  P=pal('#6b6b76','#44444e','#2f2f37','#1c1c22','#0f0f12','#26262d','#33333c','#1f1f26','#3a3f42'),swap={'garden':'chintz','linen':'cord2'},flip=1)]
# ------------------------------------------------------------------ the cutting table: cloth, box in cm, grain, tilt. later lies on top
LAY=dict(front=[
 # wearer's right leg
 ('drill',(-1,4,25,34),0,0),('madras',(23,3,40,19),0,-1.5),('hound',(24,17.5,40,34),90,1.2),('garden',(-1,32,12.5,52),0,-1),('linen',(11,33,40,57),0,1),('cord',(-1,50.5,17,70),90,1.5),('seer',(15.5,55.5,28,75),0,-1.2),('foulard2',(27,45,40,61),0,1.5),
 ('tartan',(26.5,60,40,79),0,-1),('denim',(-1,68.5,17.5,94),0,-.8),('tatter',(16,74,28.5,88),0,1.6),('pin',(27,77.5,40,99),0,.6),('chintz',(15,87,29,101),0,-1.4),('madras2',(-1,93,16.5,111),90,1),('cord2',(15,99.5,40,111),90,-1),('foulard',(3,24,15,37),0,-3.2),('tartan',(17,36.5,23.5,43.5),0,5),('tick',(8.5,63,15.8,92),0,-1.6),('gingham',(19.5,63,25.5,69),45,-6),
 # wearer's left leg
 ('tick',(37,3,51,21),0,1),('cord2',(50,3,79,20),0,-1.2),('window',(37,19.5,47,51),0,.8),('sail',(45.5,18.5,68,49.5),0,-2.2),('seer2',(67,18.5,79,47),0,1),('herring',(37,48.5,55,67),0,-1.4),('madras',(53.5,47.5,79,64.5),0,1.2),('foulard',(37,65,50,82),0,1),
 ('chambray',(48.5,62.5,79,86),0,-1),('hound',(66,74,79,92),45,1.4),('gingham',(37,80.5,52.5,97),0,-1.2),('denim',(51,84.5,67.5,111),0,1),('garden',(66,90.5,79,111),0,-1),('donegal',(37,95.5,52.5,111),0,.8),('bighound',(60,57,70,69),0,4),('garden',(50.5,71.5,57.5,79),0,-5),('tartan',(55,97,61,104),0,3)],
 back=[
 ('denim',(-1,3,28,27),0,1),('seer2',(26.5,3,40,22),90,-1.2),('tartan',(-1,25,16,47),0,-1),('cord',(14.5,25.5,40,45),0,1.3),('tatter',(-1,45,14,66),0,1),('foulard',(12.5,43.5,27,57),0,-1.5),('chambray',(12,55,40,78),0,.8),('madras2',(26,44,40,60),0,1.8),
 ('herring',(-1,64.5,14,86),90,-1.3),('chintz',(12.5,76,40,93),0,-.8),('hound',(-1,84,19,99),0,1),('seer',(17.5,91,40,111),90,-1),('drill',(-1,97.5,19,111),0,.9),('gingham',(5,37,14,48),0,3.5),('chintz',(22,30,30,38),0,-4),('madras',(16,64,22.5,71),0,5),('tick',(27,58,33,90),0,1.3),
 ('madras',(37,3,58,24),0,-1),('linen',(56.5,3,79,33),0,1),('hound',(37,22,50,40),0,1.4),('garden',(48.5,22.5,64,45),0,-1.2),('cord2',(62.5,31.5,79,57),90,.8),('pin',(37,38.5,54,64),0,-.8),('tick',(52.5,43.5,64.5,62),90,1.3),('foulard2',(63,55.5,79,72),0,-1.5),
 ('donegal',(37,62.5,60,85),0,1),('seer2',(58.5,60.5,70,84),0,-1),('drill',(68,70.5,79,97),0,1),('madras2',(37,83.5,54,98),0,-1.4),('window',(52,82.5,70,111),0,.8),('foulard',(37,96.5,53.5,111),0,1),('cord',(68,95.5,79,111),0,-1.2),('foulard',(43,48,50,55.5),0,5),('gingham',(63,14,70,21),0,-4)])
MEND=dict(front=[('cross',(4,9,17,20)),('rice',(56,66,66,76)),('rows',(17.5,46,30,54)),('cross',(53.5,87,64,95)),('rice',(70,6,77,16))],
          back=[('cross',(8,8,20,20)),('rows',(14,72,25,76)),('rice',(60,8,72,24)),('rows',(41,67,52,80)),('cross',(56,90,66,104))])
@njit(cache=True,fastmath=True)
def _stitch(im,S,col,q,w):
    """thread lying on cloth: capsule, twist, dimple at each end, small shadow. S = x0 y0 x1 y1 cm"""
    H,W,_=im.shape
    for n in range(S.shape[0]):
        x0,y0,x1,y1=S[n]; L=np.sqrt((x1-x0)**2+(y1-y0)**2)+1e-6; tx=(x1-x0)/L; ty=(y1-y0)/L; m_=w*2.2
        for y in range(max(0,int((min(y0,y1)-m_)*q)),min(H,int((max(y0,y1)+m_)*q)+2)):
            for x in range(max(0,int((min(x0,x1)-m_)*q)),min(W,int((max(x0,x1)+m_)*q)+2)):
                X=(x+.5)/q-x0; Y=(y+.5)/q-y0; t=X*tx+Y*ty; s=-X*ty+Y*tx; tc=min(max(t,0.),L); d=np.sqrt((t-tc)**2+s*s); ds=np.sqrt((t-tc-.02)**2+(s-.0)**2+0*.1)
                sx=X-.03; sy=Y-.045; t2=sx*tx+sy*ty; s2=-sx*ty+sy*tx; tc2=min(max(t2,0.),L); d2=np.sqrt((t2-tc2)**2+s2*s2); sh=1.-.5*min(1.,max(0.,(w*.95-d2)/(w*.6)))
                e=min(1.,max(0.,(w*.5-d)*q+.5)); u=s/(w*.5); lit=(.55+.55*np.sqrt(max(0.,1-u*u*.95)))*(1.-.22*(s*(tx-ty*.6)/(w*.5)))*(.86+.16*np.sin((t/w*1.1+u*.8)*6.283))*(1.-.35*np.exp(-min(t,L-t)/.03) if 0<t<L else .7)
                for k in range(3): im[y,x,k]=im[y,x,k]*sh*(1-e)+col[k]*lit*e
def run(p0,p1,rs,st_=.32,gap=.10,wob=.012):
    d=np.hypot(*(p1-p0)); n=max(1,int(d/(st_+gap))); o=[]; t=(p1-p0)/d; nn=np.array([-t[1],t[0]]); w=(d)/n
    for i in range(n): a=p0+t*(i*w+gap*.5)+nn*rs.normal(0,wob); b=p0+t*((i+1)*w-gap*.5)+nn*rs.normal(0,wob); o.append(np.r_[a,b])
    return o
def mend(kind,b,rs):
    x0,y0,x1,y1=b; o=[]
    if kind=='rows':
        for i,y in enumerate(np.arange(y0,y1,.62)): a=x0+rs.random()*.9; e=x1-rs.random()*1.3; y+=rs.normal(0,.03); o+=run(np.array([a+(i%2)*.3,y]),np.array([e,y+rs.normal(0,.12)]),rs,.44,.24,.02)
    if kind=='cross':
        for i,y in enumerate(np.arange(y0,y1,1.0)):
            for j,x in enumerate(np.arange(x0,x1,1.0)):
                X=x+rs.normal(0,.025); Y=y+rs.normal(0,.025); h=.31; o+=[np.array([X-h,Y,X+h,Y]),np.array([X,Y-h,X,Y+h])]
    if kind=='rice':
        for i,y in enumerate(np.arange(y0,y1,.6)):
            for j,x in enumerate(np.arange(x0+(i%2)*.6,x1,1.2)): X=x+rs.normal(0,.03); Y=y+rs.normal(0,.03); o+=[np.array([X-.27,Y,X+.27,Y]),np.array([X+.6,Y+.3-.23,X+.6,Y+.3+.23])]
    return o
@functools.lru_cache(4)
def num_poly():
    """12 cut by hand in stencil board: tall racing-sail figures with bridges, unit height"""
    from fontTools.ttLib import TTFont; from fontTools.pens.recordingPen import DecomposingRecordingPen
    t=TTFont(m.F+'SairaStencilOne-400.ttf'); gs=t.getGlyphSet(); cm=t.getBestCmap(); x=0; out=[]
    for ch,kern in (('1',-.0),('2',0)):
        g=gs[cm[ord(ch)]]; pen=DecomposingRecordingPen(gs); g.draw(pen); cur=[]
        for op,a in pen.value:
            if op=='moveTo': cur=[a[0]]
            elif op=='lineTo': cur.append(a[0])
            elif op=='qCurveTo':
                q=list(a); p0=np.array(cur[-1],float)
                for i in range(len(q)-1):
                    c_=np.array(q[i],float); e=np.array(q[i+1],float) if i==len(q)-2 else (np.array(q[i],float)+np.array(q[i+1],float))/2
                    cur+=[tuple((1-u)**2*p0+2*u*(1-u)*c_+u*u*e) for u in np.linspace(0,1,12)[1:]]; p0=e
            elif op=='curveTo': p0,c1,c2,e=[np.array(v,float) for v in (cur[-1],)+tuple(a)]; cur+=[tuple((1-u)**3*p0+3*u*(1-u)**2*c1+3*u*u*(1-u)*c2+u**3*e) for u in np.linspace(0,1,12)[1:]]
            elif op=='closePath': out.append(np.array(cur,float)*[1,-1]+[x,0])
        x+=g.width*1.01
    al=np.concatenate(out); lo,hi=al.min(0),al.max(0); return [(o-(lo+hi)/2)/(hi[1]-lo[1]) for o in out]
def sew(panel,c,W,H,pp):
    k=1 if pp>=34 else 2 if pp>=11 else 3; q=pp*k; WW,HH=W*k,H*k; im=np.empty((HH,WW,3),np.float32); im[:]=lin(c['garment'])*.6; P=c['P']; th=lin(c['thread']); sw=c['swap']
    def patch(i,name,box,grain,tilt):
        rs=np.random.default_rng(1000*(panel=='back')+i*17+3); x0,y0,x1,y1=box; cx,cy=(x0+x1)/2,(y0+y1)/2; p=np.array([[x0,y0],[x1,y0],[x1,y1],[x0,y1]],float)+rs.uniform(-.35,.35,(4,2)); a=np.radians(tilt); R=np.array([[np.cos(a),-np.sin(a)],[np.sin(a),np.cos(a)]]); p=(p-[cx,cy])@R.T+[cx,cy]
        fl=.55; X0,Y0=np.maximum(np.floor((p.min(0)-fl-.4)*q),0).astype(int); X1,Y1=np.minimum(np.ceil((p.max(0)+fl+.4)*q),[WW,HH]).astype(int)
        if X1<=X0 or Y1<=Y0: return
        Y,X=np.mgrid[Y0:Y1,X0:X1].astype(np.float32); X=(X+.5)/q; Y=(Y+.5)/q; D=np.full(X.shape,99.,np.float32); E=np.zeros_like(D); N=np.zeros(X.shape,np.int8); nl=[]
        for e in range(4):
            A,B=p[e],p[(e+1)%4]; t=(B-A)/np.hypot(*(B-A)); n=np.array([-t[1],t[0]]); u=(X-A[0])*t[0]+(Y-A[1])*t[1]; d=(X-A[0])*n[0]+(Y-A[1])*n[1]+.07*np.sin(u*.9+rs.random()*6)+.04*np.sin(u*2.7+rs.random()*6); z=d<D; D[z]=d[z]; E[z]=u[z]; N[z]=e; nl.append(-(n[0]*-.55+n[1]*-.83))
        sh=np.clip(1-(-D)/.42,0,1)*(D<0); off=np.array(nl,np.float32)[N]; sub=im[Y0:Y1,X0:X1]; sub*=(1-sh**1.6*(.30+.34*np.clip(-off,0,1)))[...,None]
        g=np.radians(grain+tilt+rs.uniform(-.8,.8)); ox,oy=rs.random(2)*20+30; U=(X-cx)*np.cos(g)+(Y-cy)*np.sin(g)+ox; V=-(X-cx)*np.sin(g)+(Y-cy)*np.cos(g)+oy; bow=.10*np.sin(V*.21+i)+.07*np.sin(V*.5+i*2); U=(U+bow).astype(np.float32); V=(V+.09*np.sin(U*.23+i*1.3)).astype(np.float32)
        o=C[sw.get(name,name)](U,V,P,i+5)
        if name=='sail': o=sailnum(o,X,Y,cx,cy,a,c)
        big=.95+.05*np.sin(X*.31+i)*np.sin(Y*.23+i*2.1)+.03*np.sin(X*1.1+Y*.7+i); pk=np.sin(E*5.1+1.6*np.sin(E*1.7+i))*np.exp(-((D-.45)/.42)**2)*.13; rim=np.exp(-np.maximum(D,0)/.055)*off*.34; o=o*(big+pk+rim)[...,None]
        pit=.075; j=np.floor(E/pit); r1=np.abs(np.modf(np.sin(j*91.7+i*13+N*7)*43758.5)[0]); r2=np.abs(np.modf(np.sin(j*37.3+i*5+N*3)*24634.6)[0]); fr=(E+.05*np.sin(D*14+r2*6)*np.clip(-D/.3,0,1))/pit; f2=np.abs(fr-np.floor(fr)-.5); L=fl*(.12+.88*r1**1.7); fa=np.clip((.40-f2)*pit*q+.5,0,1)*np.clip((L+D)*q*.5+.5,0,1); a_=np.where(D>0,1.,fa).astype(np.float32); a_=np.where((D<=0),fa,1.)
        o=np.where((D<0)[...,None],o*(.66+.62*(.5-f2)*1.5)[...,None],o); sub[:]=sub*(1-a_[...,None])+o*a_[...,None]
        S=[]
        for ins in ((.55,) if i%3 else (.45,.8)):
            for e in range(4):
                A,B=p[e],p[(e+1)%4]; t=(B-A)/np.hypot(*(B-A)); n=np.array([-t[1],t[0]]); S+=run(A+n*ins+t*ins*(1-.5*(e%2)),B+n*ins-t*ins*.6,rs)
        _stitch(im,np.array(S),th*(1 if name!='sail' else 1),q,.062)
    fl_=c.get('flip')
    for i,(n,b,g,t) in enumerate(LAY[panel]):
        if fl_: b=(77-b[2],b[1],77-b[0],b[3]); t=-t
        patch(i+(40 if panel=='back' else 0),n,b,g,t)
    rs=np.random.default_rng(9)
    for kd,b in MEND[panel]:
        if fl_: b=(77-b[2],b[1],77-b[0],b[3])
        _stitch(im,np.array(mend(kd,b,rs)),lin(c['mend']),q,.105)
    im=np.clip(im,0,1.2)
    if k>1: im=cv2.resize(im,(W,H),interpolation=cv2.INTER_AREA)
    return np.clip(im*1.06,0,1)**(1/2.2)
def sailnum(o,X,Y,cx,cy,a,c):
    """old sail: two panel seams with a zigzag, and its race number, sprayed through board, worn by salt"""
    h=19.6; x=(X-cx)*np.cos(a)+(Y-cy)*np.sin(a); y=-(X-cx)*np.sin(a)+(Y-cy)*np.cos(a); H,W=X.shape; mk=np.zeros((H*2,W*2),np.uint8); q=W/(X[0,-1]-X[0,0]+1e-6); ca,sa=np.cos(a),np.sin(a)
    for p in num_poly():
        px=p[:,0]*h*.80; py=p[:,1]*h+.1; gx=px*ca-py*sa+cx; gy=px*sa+py*ca+cy; cv2.fillPoly(mk,[np.round(np.c_[(gx-X[0,0])*q*2,(gy-Y[0,0])*q*2]*16).astype(np.int32)],255,cv2.LINE_AA,4)
    mk=cv2.resize(mk,(W,H),interpolation=cv2.INTER_AREA).astype(np.float32)/255; wear=cv2.resize(np.random.default_rng(3).random((22,17)).astype(np.float32),(W,H),interpolation=cv2.INTER_CUBIC); fine=np.abs(np.modf(np.sin(np.floor(X/.07)*12.98+np.floor(Y/.07)*78.2)*43758.5)[0]); mk=mk*np.clip(1.0-.8*(fine>1-.16*np.clip(wear-.4,0,1))-.05*wear,0,1)
    L=o.mean(-1,keepdims=True)/np.maximum(o.mean(),1e-4); o=o*(1-mk[...,None]*.96)+lin(c['num'])*np.clip(L,.4,1.4)*mk[...,None]*.96
    for ys in (-12.6,12.0):
        d=y-ys-.12*np.sin(x*.2); o=o*(1-.34*np.exp(-(d/.05)**2)+.10*np.exp(-((d-.12)/.08)**2)-.08*(np.abs(d-.8)<.8))[...,None]; z=np.abs(((x/.62)%1)-.5)*2*.7+.45; o=np.where((np.abs(d-z)<.045)[...,None],lin(c['num'])*.8+.12,o)
    return o
