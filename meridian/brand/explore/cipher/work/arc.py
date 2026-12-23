from kit import *
B=lambda s,g: s.buffer(g,join_style=2,mitre_limit=4,cap_style=2)
def leg(x,y0,H,w,fl,fh):
    """vertical stem, entasis flare at foot: fl each side over fh"""
    if fl<=0: return box(x-w/2,y0,x+w/2,H)
    L=bez((x-w/2,H-fh),(x-w/2,H-fh*.35),(x-w/2-fl,H),n=40)
    return poly([(x-w/2,y0)],L,[(x+w/2+fl,H)],np.c_[2*x-L[::-1,0],L[::-1,1]],[(x+w/2,y0)])
def build(sp=560,ov=236,w=112,g=30,H=1000,hy=400,RR=1.0,thin=.9,fl=14,fh=170,over=26,b=56,barY=690,py=590,bars=1,cut=1,centre=0):
    a0,a1=0,sp; p0=sp-ov; p1=p0+sp; r=sp/2; o=type('o',(),{})()
    # pointed arch: outer & inner arcs separately so crown can thin
    def lan(xa,xb,R,y):
        s=xb-xa; h=math.sqrt(R*R-(R-s/2)**2); a=math.degrees(math.atan2(-h,-(R-s/2)))%360
        L=arc(xa+R,y,R,180,a); return L,np.c_[xa+xb-L[::-1,0],L[::-1,1]],y-h
    Ro=(sp+w)*RR; L,Rr,to=lan(a0-w/2,a1+w/2,Ro,hy)
    li,ri,ti=lan(a0+w/2,a1-w/2,Ro-w*.55,hy)
    outer=poly([(a0-w/2,hy+1)],L,Rr,[(a1+w/2,hy+1)]); inner=poly([(a0+w/2,hy+2)],li,ri,[(a1-w/2,hy+2)])
    A=U([outer.difference(inner),leg(a0,hy,H,w,fl,fh),leg(a1,hy,H,w,fl,fh)])
    # round arch
    ro=(sp+w)/2; pt=to+over; cy=pt+ro; ryi=ro-w*thin; rxi=ro-w
    k=1.0
    P=U([poly(arc(p0+r,cy,ro,180,360),[(p1+w/2,cy+1),(p0-w/2,cy+1)]).difference(poly(arc(p0+r,cy,rxi,180,360,ry=ryi),[(p1-w/2,cy+2),(p0+w/2,cy+2)])),leg(p0,cy,H,w,fl,fh),leg(p1,cy,H,w,fl,fh)])
    X=box(p0-w,-999,a1+w,cy+260)
    A2=A.difference(B(P,g).intersection(X)); G=[A2,P]
    if bars:
        ba=box(a0,barY-b/2,p0 if not centre else a1,barY+b/2)
        # P bowl: returns from the right leg, elliptical, into A's leg
        x1=p1+w/2; x0=a1
        e_o=poly([(x0,py-300),(x1,py-300)],arc(p0+r+20,py-230,x1-(p0+r+20),0,90,ry=230+b/2),[(x0,py+b/2)])
        ci=poly([(x0,py-300-5),(x1-w,py-300-5)],arc(p0+r+20,py-230,x1-w-(p0+r+20),0,90,ry=230-b/2),[(x0,py-b/2)])
        pb=e_o.difference(ci).intersection(box(x0,py-240,x1+9,py+99))
        G+= [ba,pb]
        if bars==2:  # weave bars under neighbours with gaps
            pass
        G=U(G)
        if cut:
            # knife between bowl and M's last leg, following the bowl's outer curve
            band=box(p1-w,py-240,p1+w,py+b/2+2)
            oc=arc(p0+r+20,py-230,x1-(p0+r+20),0,90,ry=230+b/2)
            strip=LineString(np.c_[oc[:,0],oc[:,1]]).buffer(g,cap_style=2,resolution=32).difference(e_o)
            G=G.difference(strip.intersection(box(p1-w/2-1,py-400,p1+w,H)))
            G=G.difference(poly([(p1-w/2-1,py-230)],oc[::1],[(p0+r,py+b/2)],[(p1-w/2-1,py+b/2)]).difference(e_o)) if False else G
        return G
    return U(G)
def dodec(R): return Polygon([(R*math.cos(math.radians(15+30*k)),R*math.sin(math.radians(15+30*k))) for k in range(12)])
def counter(G,R=760,s=.92,rim=24):
    x0,y0,x1,y1=G.bounds; G=AF.scale(AF.translate(G,-(x0+x1)/2,-(y0+y1)/2),s,s,origin=(0,0))
    D=dodec(R); dk=D.intersection(box(0,-9999,9999,9999)); rm=D.difference(B(D,-rim))
    return U([rm,G.intersection(box(-9999,-9999,0,9999)),dk.difference(G)])
if __name__=='__main__':
    gs=[build(bars=0),build(),build(cut=0),build(bars=0,w=126,ov=260,fl=0),counter(build(bars=0)),counter(build())]
    save('arc.png',contact([tile(g,440) for g in gs]+[on(resize(tile(g,32),32,32),'#fff') for g in gs],6))
