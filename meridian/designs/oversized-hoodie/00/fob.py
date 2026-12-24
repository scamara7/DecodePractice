"""the room key: moulded plastic fob, foil-stamped, on a split ring with one brass key"""
import sys; sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
from atelier import *; from atelier import light as Lt, lettering as L; import importlib; K=importlib.import_module('atelier.ink')
import shapely, shapely.geometry as sg, shapely.affinity as sa
W,H=10.,13.
def fob(c,pp):
    box=(0,0,W,H); w,h=int(W*pp),int(H*pp); m=lambda g:np.pad(q:=L.raster(g if isinstance(g,L.Lettering) else L.shape(g),pp,box)[:h,:w],((0,h-q.shape[0]),(0,w-q.shape[1])))
    p=c['fob']; out=np.zeros((h,w,3),np.float32); al=np.zeros((h,w),np.float32); fine=K.fbm(W,H,pp,.05,3); sm=K.fbm(W,H,pp,1.2,4); scr=K.fbm(W,H,pp,(2.2,.02),6,angle=63); X,Y=grid(w,h,pp,False)
    def put(rgb,a): out[:]=out*(1-a[...,None])+rgb*a[...,None]; al[:]=al*(1-a)+a
    def drop(a,dx,dy,b,k): out[:]*=(1-k*blur(cv2.warpAffine(a,np.float32([[1,0,dx*pp],[0,1,dy*pp]]),(w,h)),b*pp))[...,None]
    def brass(a,bev,flat=.0,stops=('#241405','#6b4414','#b98932','#efcf7a','#fff6d2')):
        d=cv2.distanceTransform((a>.5).astype(np.uint8),2,5)/pp; t=np.clip(d/bev,0,1); hgt=np.sqrt(np.clip(1-(1-t)**2,0,1))*bev; hgt=blur(hgt,.028*pp)+scr*.0016+sm*.012; gx,gy=cv2.Sobel(hgt,cv2.CV_32F,1,0,scale=pp/8),cv2.Sobel(hgt,cv2.CV_32F,0,1,scale=pp/8); n=1/np.sqrt(1+gx**2+gy**2); l=-(gx*.55+gy*.83)*n
        v=.40+.42*np.tanh(l*1.7)+.22*np.sin(l*5+1.2*sm*2)*.6+.10*(scr-.5)+.10*(sm-.5)+.12*np.cos(Y*1.3+X*.7); return ramp(np.clip(v,0,1),list(stops))**2.2
    # key, behind
    bow=sg.Point(0,0).buffer(1.25,64).union(sg.Point(-.75,.35).buffer(.8,64)).union(sg.Point(.75,.35).buffer(.8,64)).difference(sg.Point(0,-.62).buffer(.33,48)); shaft=sg.box(-.36,.9,.36,5.6).union(sg.Polygon([(-.36,5.6),(.36,5.6),(.02,6.05)])); bl=[(.36,2.0)]
    cuts=shapely.union_all([sg.Polygon([(.5,y-.32),(.5,y+.32),(.36-dp,y+.05),(.36-dp,y-.05)]) for y,dp in ((2.4,.24),(2.95,.36),(3.5,.18),(4.05,.40),(4.6,.27),(5.15,.33))]); key=bow.union(sg.box(-.62,.9,.62,1.55).buffer(.1)).union(shaft).difference(cuts)
    T=lambda g,r,x,y:sa.translate(sa.rotate(g,r,origin=(0,-.62)),x,y+.62); key=T(key,-31,5.25,2.0); a=m(key); put(brass(a,.13,stops=p.get('key',('#241405','#6b4414','#b98932','#efcf7a','#fff6d2'))),a); gr=m(T(sg.box(-.13,1.7,-.02,5.5),-31,5.25,2.0)); out[:]*=(1-.6*gr)[...,None]; e=m(T(sg.box(-.02,1.7,.03,5.5),-31,5.25,2.0)); out[:]+=(.25*e)[...,None]*np.float32([1,.85,.5])
    num=L.outline('12','Oswald',600,1).fit(h=.5).at(0,0); q=m(L.shape(T(shapely.make_valid(num.geom),0,0,0) if False else sa.translate(sa.rotate(shapely.make_valid(num.geom),-31,origin=(0,0)),5.25+.52,2.0+.62+.42))); out[:]*=(1-.65*q)[...,None]
    # fob
    F=sg.Polygon([(0,-4.7),(3.1,0.3),(0,5.3),(-3.1,.3)]).buffer(-.55).buffer(1.0,48).buffer(-.05); hole=sg.Point(0,-3.95).buffer(.36,48); ang=9; P=lambda g:sa.translate(sa.rotate(g,ang,origin=(0,-3.95)),4.75,6.2)
    a=m(P(F.difference(hole))); drop(a,.10,.22,.16,.65)
    d=cv2.distanceTransform((a>.5).astype(np.uint8),2,5)/pp; t=np.clip(d/.30,0,1); hgt=np.sqrt(np.clip(1-(1-t)**2,0,1))*.22; ins=m(P(F.buffer(-.42))); hgt=hgt-.045*blur(ins,.03*pp); hgt=blur(hgt,.04*pp)+sm*.018; gx,gy=cv2.Sobel(hgt,cv2.CV_32F,1,0,scale=pp/8),cv2.Sobel(hgt,cv2.CV_32F,0,1,scale=pp/8); l=-(gx*.55+gy*.83)/np.sqrt(1+gx**2+gy**2)
    col=Lt.lin(p['plastic']); deep=col**1.35*.55; body=col*(.62+.30*sm)[...,None]; edge=np.exp(-d/.22); body=body*(1+.55*edge*(l<.1))[...,None]; body=body*(1+.8*np.clip(l,-.75,1))[...,None]+(np.clip(l-.38,0,1)**1.4*1.5)[...,None]*np.float32([1,.98,.95])
    u=(X-4.75)*.8+(Y-6.6)*.6; gl=smoothstep(-1.9,-1.75,u)*smoothstep(-.55,-.75,u)+.6*smoothstep(-.3,-.22,u)*smoothstep(.05,-.03,u); body=body+(gl*.075*(ins*.8+.2)*(1-.5*smoothstep(6,10,Y)))[...,None]; body+= (np.clip(scr-.66,0,1)*.35*ins)[...,None]
    put(np.maximum(body,0).astype(np.float32),a)
    # foil
    mk=[]; big=L.outline('12','AlfaSlabOne',400,3,.01).fit(h=2.45).at(0,.62); mk.append(shapely.make_valid(big.geom)); th=L.outline('THE','Oswald',500,1,.12).fit(h=.36).at(0,-2.05); me=L.outline('MERIDIAN','Oswald',600,1,.08).fit(h=.50).at(0,-1.38); mo=L.outline('MOTEL','Oswald',600,1,.12).fit(h=.46).at(0,2.55); dr=L.outline('DROP IN','Oswald',500,1,.10).fit(h=.27).at(0,3.38); an=L.outline('ANY MAILBOX','Oswald',500,1,.06).fit(h=.0+.25).at(0,3.80)
    an=L.outline('ANY','Oswald',500,1,.10).fit(h=.27).at(0,3.78); ml=L.outline('MAILBOX','Oswald',500,1,.05).fit(h=.25).at(0,4.17)
    mk+= [shapely.make_valid(o.geom) for o in (th,me,mo)]; fr=F.buffer(-.55); mk.append(fr.difference(fr.buffer(-.065)))
    f=m(P(shapely.union_all(mk))); wear=smoothstep(.76,.67,fine*.45+sm*.45+scr*.12); f*=.12+.88*wear; ed=blur(f,.02*pp); r=cv2.Sobel(ed,cv2.CV_32F,0,1,scale=.5)+cv2.Sobel(ed,cv2.CV_32F,1,0,scale=.3); fc=Lt.lin(p['foil'])*(.78+.35*np.sin(u*1.5+sm*3)*.5+.2*fine)[...,None]; out[:]=out*(1-f[...,None])+np.clip(fc+(r*.6)[...,None],0,1.2)*f[...,None]
    # split ring through both
    yy=np.linspace(0,2*np.pi,200); R=sg.Polygon(np.c_[5.02+1.02*np.cos(yy),1.42+1.02*np.sin(yy)]); ring=R.buffer(.115).difference(R.buffer(-.115)); a=m(ring); fm=m(P(F.difference(hole))); front=a*(1-fm*(X<4.85)); drop(front,.05,.12,.07,.55); put(brass(a,.115,stops=('#14161a','#4c525a','#98a0a8','#dfe5ea','#ffffff')),front)
    x=np.maximum(out,0); x=x/(1+np.maximum(x.max(-1,keepdims=True)-.8,0)); return np.dstack([np.clip(x,0,1)**(1/2.2),al.clip(0,1)]).astype(np.float32)
