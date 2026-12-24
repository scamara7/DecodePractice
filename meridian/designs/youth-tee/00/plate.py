"""lays the seven figures on the chart and saves flat separations at 100 and 28 px/cm. python3 plate.py"""
import sys,os; HERE=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,HERE); sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
from atelier import *; from atelier import lettering as L, engrave as E
from shapely.geometry import Polygon
S=40.; Q=100; N=int(S*Q); RO,RI=19.3,17.35
# x, y of figure centre from the pole, turn, scale (1 = as rendered)
LAY=dict(phones=(-6.0,-10.2,-8,1.2),mic=(6.7,-9.9,4,1.2),pad=(-11.8,-1.3,-12,1.12),slice=(13.1,6.4,12,1.12),board=(6.0,10.6,2,1.06),sneaker=(-6.0,9.5,6,1.07),dog=(1.9,-.2,-5,1.22))
LAB=[('AVRICVLARIA','the headphones',-5.95,-11.3,0,.86),('VOX','the microphone',12.7,-5.9,0,1.),('MODERATOR','the controller',-12.5,4.0,0,.92),('CANIS','the dog',2.3,5.3,0,1.),('SEGMENTVM','the slice',13.1,-.55,0,.86),('CALCEVS','the sneaker',-3.5,15.15,0,.86),('TABVLA','the skateboard',7.25,13.75,-20,.84)]
def aff(k,shape):
    x,y,a,s=LAY[k]; h,w=shape; M=cv2.getRotationMatrix2D((w/2,h/2),-a,s); M[:,2]+=[S/2*Q+x*Q-w/2,S/2*Q+y*Q-h/2]; return M
def main():
    y,x=(np.mgrid[0:N,0:N].astype(np.float32)+.5)/Q-S/2; r=np.hypot(x,y); th=np.arctan2(x,-y); aa=lambda d:np.clip(d*Q+.5,0,1); ring=lambda R,w,c=(0,0):aa(w/2-np.abs(np.hypot(x-c[0],y-c[1])-R)) ; bx=(-S/2,-S/2,S/2,S/2)
    Z=lambda:np.zeros((N,N),np.float32); m=dict(ink=Z(),light=Z(),rim=Z(),sil=Z(),wash=Z(),link=Z(),star=Z(),halo=Z())
    pts=[]
    for k in LAY:
        z=np.load(f'{HERE}/cache/fig_{k}.npz'); M=aff(k,z['sil'].shape); W={q:cv2.warpAffine(z[q],M,(N,N),flags=cv2.INTER_AREA).astype(np.float32)/255 for q in('ink','light','rim','sil','wash')}; o=1-blur(grow(W['sil'],.09*Q),1); s=W['sil']
        for q in('ink','light','rim','wash','sil'): m[q]=np.maximum(m[q]*(1-s),W[q])
        z=dict(stars=z['stars'].copy(),links=z['links'])
        if k=='dog': z['stars'][1]=(16.35,1.5,2)
        sl=slice(0,7) if k=='mic' else slice(None); z=dict(stars=z['stars'][sl],links=z['links'][sl])
        P=np.c_[z['stars'][:,:2]*80,np.ones(len(z['stars']))]@M.T; P=P/Q-S/2; pts.append((k,P,z['stars'][:,2],z['links']))
    dia={0:1.12,1:.68,2:.50,3:.38,4:.34}; st,hl,lk=[],[],[]
    from shapely.geometry import Point,LineString; from shapely.ops import unary_union
    def star(px,py,mg):
        d=dia[int(mg)] if mg<4 else .24
        if mg==0:
            t=np.radians(np.arange(16)*22.5-90); rr=np.where(np.arange(16)%4==0,d*.74,np.where(np.arange(16)%2==0,d*.5,d*.27)); return Polygon(np.c_[px+rr*np.cos(t),py+rr*np.sin(t)])
        return Point(px,py).buffer(d/2)
    for k,P,mg,ln in pts:
        S_=[star(*p,g) for p,g in zip(P,mg)]; hs=[s.buffer(.085,join_style=2) for s in S_]; st+=S_; hl+=hs
        for a,b in ln: lk.append(LineString([P[a],P[b]]).buffer(.042,cap_style=2).difference(unary_union([Point(*P[i]).buffer(dia[int(mg[i])]/2*(1.5 if mg[i]==0 else 1)+.2) for i in(a,b)])))
    rs=np.random.default_rng(12); fld=[]; occ=grow(m['sil'],.7*Q); 
    while len(fld)<46:
        a,b=rs.uniform(-16.5,16.5,2)
        if np.hypot(a,b)>16.4 or occ[int((b+S/2)*Q),int((a+S/2)*Q)]>.1 or any(np.hypot(a-u,b-v)<1.5 for u,v,_ in fld) or any(np.hypot(a-X,(b-Y)*1.6)<2.6 for _,_,X,Y,_,_ in LAB): continue
        fld.append((a,b,3 if rs.random()<.2 else 4))
    st+=[star(*p) for p in fld]; R=lambda g:L.raster(L.shape(unary_union(g)),Q,bx); m['star'],m['halo'],m['link']=R(st),R(hl),R(lk)
    # chart: polar stereographic, pole at the centre, 12h at the top, hours run anticlockwise as they do in the sky
    K=RI/np.tan(np.radians((90+35)/2)); rad=lambda dec:K*np.tan(np.radians((90-dec)/2)); g=Z()
    for d in(60,30,-15): g=np.maximum(g,ring(rad(d),.032))
    g=np.maximum(g,ring(rad(0),.075)); spoke=np.abs(((th/(np.pi/6)+.5)%1-.5)*np.pi/6*r); g=np.maximum(g,aa(.017-spoke)*(r>rad(80)))
    a,b=rad(23.44),rad(-23.44); c=((a-b)/2,0.); re=(a+b)/2      # ecliptic: 18h lies left
    for q_ in(-.17,.17): g=np.maximum(g,ring(re+q_,.032,c))
    te=np.arctan2(y,x-c[0]); g=np.maximum(g,aa(.17-np.abs(np.hypot(x-c[0],y)-re))*((te/(2*np.pi)*72)%1<.5))
    g*=(r<RI); n=noise(N//10,N//10,60,5,4); n=cv2.resize(n,(N,N),interpolation=cv2.INTER_CUBIC); u=x*.62+y*.78+1.2*np.sin(x*.25)+3.*(n-.5); dens=np.exp(-(u/3.0)**2)*np.clip(.35+1.1*(n-.3),0,1); mw=E.stipple(1-np.clip(dens*.42,0,.6)*(r<RI-.1),Q,dot_mm=(.34,.6),density=.8); g=np.maximum(g,mw)
    keep=1-grow(m['sil'],.10*Q); g*=keep
    lab=[]; la2=[]
    for t,s,X,Y,an,k in LAB:
        o=L.outline(t,'IMFellDWPicaSC',400,1.12,tracking=.16); p=L.outline(s,'IMFellEnglish',400,.86,tracking=.03); 
        for u,dy in((o,0),(p,.80)): b=u.at(0,dy); lab.append(L.map_points(b,lambda a,b,c=np.cos(np.radians(an)),q=np.sin(np.radians(an)),X=X,Y=Y,k=k:(X+k*(a*c-b*q),Y+k*(a*q+b*c))))
    lm=L.raster(L.join(*lab),Q,bx); g*=1-np.clip(blur(grow(lm,.13*Q),2),0,1)*(r<RI); g=np.maximum(g,lm)
    # the graduated edge
    for R0,w in((RI,.09),(RI+.32,.035),(RO-.02,.13),(RO-.24,.035)): g=np.maximum(g,ring(R0,w))
    deg=th/(2*np.pi)*360; f=lambda p,w,r0,r1:aa(w/2-np.abs(((deg/p+.5)%1-.5)*np.radians(p)*r))*aa(r-r0)*aa(r1-r)
    g=np.maximum.reduce([g,f(1,.032,RI+.32,RI+.52),f(5,.045,RI+.32,RI+.68),aa(r-RI)*aa(RI+.32-r)*((deg/10)%1<.5)])
    ROM=['XXIV','I','II','III','IV','V','VI','VII','VIII','IX','X','XI','XII','XIII','XIV','XV','XVI','XVII','XVIII','XIX','XX','XXI','XXII','XXIII']; num=[L.arc(L.outline(t,'IMFellDWPicaSC',400,.98,tracking=.1),RI+.93,180-i*15) for i,t in enumerate(ROM)]; g=np.maximum(g,L.raster(L.join(*num),Q,bx))
    m['grid']=np.clip(g*(1-m['halo']),0,1); m['disc']=aa(RO+.045-r); 
    for Qs in(100,28):
        n=int(S*Qs); np.savez_compressed(f'{HERE}/cache/plate_{Qs}.npz',**{k:(np.clip(cv2.resize(v,(n,n),interpolation=cv2.INTER_AREA) if Qs!=100 else v,0,1)*255+.5).astype(np.uint8) for k,v in m.items()})
main()
