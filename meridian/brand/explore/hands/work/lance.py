from final import *
# lancet counters: circle notch 45, counters = pointed arches between needle and crescent
def lanc(ap=AP,top=.02,px=.40,rx=.60,nwb=.16,tip=-1.24,cutdeg=15,tk=.04,half=45,up=.62):
    T=t(half);O=Point(0,0).buffer(1,quad_segs=180);we=P((0,ap),(-3*T,ap+3),(3*T,ap+3))
    a=radians(cutdeg);r=1-tk
    # outer edge of counter: circle arc through apex (px,up) and tip point (r sin a,-r cos a) bulging to x=rx
    p=np.array([px,up]);q=np.array([r*sin(a),-r*cos(a)])
    from scipy.optimize import brentq
    def cir(cx): 
        # center (cx,cy) equidistant
        mid=(p+q)/2;d=q-p; cy=mid[1]-(cx-mid[0])*d[0]/d[1]; return cy,np.hypot(cx-p[0],cy-p[1])
    cx=brentq(lambda c:c+cir(c)[1]-rx,-6,.25); cy,R=cir(cx)
    C=Point(cx,cy).buffer(R,quad_segs=400)
    # inner edge: straight needle flank from (nwb,y) to tip ; counter apex to needle straight along line
    n0=np.array([.019,tip]);  
    inner=P(tuple(p),(.019,tip),(3,tip),(3,up))
    c=C.intersection(inner).intersection(box(0,-3,3,up))
    gap=P((0,0),(-3*tan(a),-3),(3*tan(a),-3)).difference(P(tuple(p),(.019,tip),(-.019,tip),(-p[0],p[1])))
    return O.union(P((-.1,-.9),(.1,-.9),(.019,tip),(-.019,tip)).intersection(P(tuple(p),(.019,tip),(-.019,tip),(-p[0],p[1])))).difference(we).difference(mir(c)).difference(gap)
