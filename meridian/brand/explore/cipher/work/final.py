from kit import *
from ver import B,feet
from ver3 import lanc
def M(sp=640,ov=236,w=148,wi=140,g=34,H=1190,crown=78,acr=134,sA=742,over=118,fl=22,fh=230):
    a0,a1=0,sp; p0=sp-ov; p1=p0+sp; r=(sp+w)/2; e=w/2
    A=U([poly([(a0-e,H)],lanc(a0-e,a1+e,sA,0),[(a1+e,H),(a1+e-wi,H)],lanc(a0+e,a1+e-wi,sA,acr)[::-1],[(a0+e,H)]),feet(a0,w,H,fl,fh),feet(a1+(w-wi)/2,wi,H,fl,fh)])
    cy=over+r; c=p0+sp/2; xi=p0-e+wi; ci=(xi+p1-e)/2; ri=(p1-e-xi)/2
    P=U([poly([(p0-e,H)],arc(c,cy,r,180,360),[(p1+e,H),(p1-e,H)],arc(ci,cy,ri,180,360,ry=cy-over-crown)[::-1],[(xi,H)]),feet(p0-(w-wi)/2,wi,H,fl,fh),feet(p1,w,H,fl,fh)])
    X=box(p0-w,-999,a1+w,cy+220)
    return U([A.difference(B(P,g).intersection(X)),P]), (xi+a1+e-wi)/2
# ---------- seal lettering: cap 100, drawn stem by stem
def stem(x,w,y0=0,y1=100,f=3.2,d=26,top=True,bot=True):
    ft=f if top else 0; fb=f if bot else 0; h=w/2
    L=np.vstack([bez((x-h-ft,y0),(x-h,y0+d*.6),(x-h,y0+d),n=16),bez((x-h,y1-d),(x-h,y1-d*.6),(x-h-fb,y1),n=16)])
    return poly(L,np.c_[2*x-L[::-1,0],L[::-1,1]])
def arm(x0,x1,y,t,f=4,d=22,up=1,dn=1):
    """horizontal arm growing a wedge at its free end x1"""
    s=1 if x1>x0 else -1; T=bez((x1-s*d,y-t/2),(x1-s*d*.45,y-t/2),(x1,y-t/2-f*up),n=16); D=bez((x1,y+t/2+f*dn),(x1-s*d*.45,y+t/2),(x1-s*d,y+t/2),n=16)
    return poly([(x0,y-t/2)],T,D,[(x0,y+t/2)])
def var(segs,ws,n=60):
    C=[];W=[]
    for k,s in enumerate(segs): 
        q=bez(*s,n=n); t=np.linspace(0,1,n); t=t*t*(3-2*t); C.append(q[(k>0):]); W.append((ws[k]*(1-t)+ws[k+1]*t)[(k>0):])
    C=np.vstack(C);W=np.concatenate(W); d=np.gradient(C,axis=0); d/=np.hypot(*d.T)[:,None]; N=np.c_[-d[:,1],d[:,0]]
    return U([Polygon([C[i]+N[i]*W[i]/2,C[i+1]+N[i+1]*W[i+1]/2,C[i+1]-N[i+1]*W[i+1]/2,C[i]-N[i]*W[i]/2]).buffer(.05) for i in range(len(C)-1)])
def glyph(ch,s=20,t=11):
    if ch=='A': return U([poly([(0,80)],lanc(0,82,66,-4),[(82,80),(82-s,80)],lanc(s-4,82-s,66,15)[::-1],[(s-4,80)]),stem(s/2-2,s-4,60,100,top=False),stem(82-s/2,s,60,100,top=False),box(8,60,72,60+t)])
    if ch=='N': return U([stem(7,13),stem(77,13,bot=False),poly([(0,0),(20,0),(83.5,97),(83.5,100),(64,100)])]).intersection(box(-9,0,99,100))
    if ch=='T': return U([stem(39,s,top=False),arm(39,0,t/2,t,up=0,f=7),arm(39,78,t/2,t,up=0,f=7)])
    if ch=='E': return U([stem(s/2+2,s),arm(10,60,t/2,t,up=0,f=7),arm(10,52,48,t,f=4),arm(10,63,100-t/2,t,dn=0,f=8)])
    if ch=='P': 
        o=poly([(12,0),(38,0)],arc(38,29,30,-90,90,ry=29),[(12,58)]); i=poly([(12,t),(35,t)],arc(35,29,13.5,-90,90,ry=29-t),[(12,58-t)])
        return U([stem(s/2+2,s),o.difference(i)])
    if ch=='O': return Polygon(arc(45,50,46,0,360,ry=52.5)).difference(Polygon(arc(45,50,46-s-.5,0,360,ry=52.5-t+1)))
    if ch=='S': return var([((63,24),(58,10),(48,5),(36,5)),((36,5),(20,5),(11,14),(11,27)),((11,27),(11,44),(26,46),(37,51)),((37,51),(52,57),(65,60),(65,75)),((65,75),(65,88),(52,95),(36,95)),((36,95),(20,95),(10,87),(6,73))],[14,10.5,17,21,18,10.5,15])
def dodec(ap): 
    R=ap/math.cos(math.radians(15)); return Polygon([(R*math.cos(math.radians(15+30*k)),R*math.sin(math.radians(15+30*k))) for k in range(12)])
def seal(cap=164,rl=806,rim=36,ri=730,line=0,ms=.99,dx=-9,letters=True,idx=False,dy=50):
    D=dodec(966); parts=[]
    G,ax=M(); b=G.bounds; my=(b[1]+b[3])/2; s=ms*(1000/1190)
    G=AF.scale(AF.translate(G,-(b[0]+b[2])/2,-my),s,s,origin=(0,0))
    axis=(ax+dx-(b[0]+b[2])/2)*s; G=AF.translate(G,-axis,dy)
    ink=[G]
    def putf(g,hr):  # upright at 12 then rotate to hour
        x0,_,x1,_=g.bounds; g=AF.translate(g,-(x0+x1)/2,-50); g=AF.scale(g,cap/100,cap/100,origin=(0,0)); return AF.rotate(AF.translate(g,0,-rl),hr*30,origin=(0,0))
    if letters:
        for ch,h in zip('ANTEPOST',(8,9,10,11,1,2,3,4)): ink.append(putf(glyph(ch),h))
    if idx:
        for h in (12,5,6,7):
            q=poly(bez((0,0),(13,22),(20,100),n=40),bez((20,100),(27,22),(40,0),n=40)); q=AF.scale(q,1.15,1,origin=(20,50)); ink.append(putf(q,h))
    ln=dodec(ri).difference(dodec(ri-line)) if line else Polygon()
    fig=U(ink+[ln]); L=box(-2000,-2000,0,2000); Rr=box(0,-2000,2000,2000)
    rm=D.difference(dodec(966-rim))
    return U([rm,fig.intersection(L),D.intersection(Rr).difference(fig)])
def coin(ms=1.13,rim=52):
    # small-use cut of the seal: no lettering, heavier rim
    D=dodec(966); G,ax=M(g=44,w=156,wi=146,ov=250,crown=92); b=G.bounds; s=ms*(1190/1190)
    G=AF.scale(AF.translate(G,-(b[0]+b[2])/2,-(b[1]+b[3])/2),s,s,origin=(0,0)); G=AF.translate(G,-(ax-9-(b[0]+b[2])/2)*s,-10)
    L=box(-2000,-2000,0,2000); Rr=box(0,-2000,2000,2000)
    return U([D.difference(dodec(966-rim)),G.intersection(L),D.intersection(Rr).difference(G)])
def block(stem=158,aw=330,pier=150,pw=92,pr=150,rgt=118,notch=455,nl=205,nr=150,H=1000,atop=165,ptop=330,inn=96,cx=58,itop=430,ctr=0):
    xa,xb=stem,stem+aw; xp=xb+pier; bx=26; Wd=xp+pw+bx+pr+rgt; c=xb+cx
    body=poly([(0,0),(c-nl,0),(c,notch),(c+nr,0),(Wd,0),(Wd,H),(0,H)])
    A=poly([(xa,H+1)],lanc(xa,xb,H-210,atop),[(xb,H+1)])
    if inn: A=A.difference(poly([(xa+inn,H+2)],lanc(xa+inn,xb-inn,H-150,atop+itop),[(xb-inn,H+2)]))
    ry=pr*1.06; q=ptop+ry
    P=U([box(xp,ptop,xp+pw,H+1),poly([(xp,ptop),(xp+pw+bx,ptop)],arc(xp+pw+bx,q,pr,-90,90,ry=ry),[(xp,ptop+2*ry)])])
    if ctr: P=P.difference(poly([(xp+pw,q-ctr),(xp+pw+bx-6,q-ctr)],arc(xp+pw+bx-6,q,ctr,-90,90),[(xp+pw,q+ctr)]))
    return body.difference(U([A,P]))
if __name__=='__main__':
    m,_=M(); m=AF.translate(m,-m.bounds[0],-m.bounds[1]); O=dict(option1=m,option2=seal(),option2_small=coin(),option3=block())
    import re
    for n,g in O.items():
        g=AF.scale(g,.5,.5,origin=(0,0)) if n.startswith('option2') else AF.scale(g,.8,.8,origin=(0,0))
        g=g.simplify(.004); x0,y0,x1,y1=g.bounds; q=max(x1-x0,y1-y0)*.06; g=AF.translate(g,-x0+q,-y0+q); w,h=x1-x0+2*q,y1-y0+2*q
        g=U([p for p in getattr(g,'geoms',[g]) if p.area>3]); p=topath(g,err=.08)
        open(f'../{n}.svg','w').write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w:.2f} {h:.2f}"><path fill="#000" fill-rule="evenodd" d="{p}"/></svg>\n')
        W=1200;Hh=round(1200*h/w); a=path_mask(p,W,Hh,(0,0,w,h),rule='evenodd'); b=path_mask(rawpath(g),W,Hh,(0,0,w,h),rule='evenodd')
        print(n,'cmds',len(re.findall('[A-Z]',p)),'maxdiff',float(np.abs(a-b).max()),'px>.3:',int((np.abs(a-b)>.3).sum()),'bytes',len(p))
        save(f'v_{n}.png',on(ink(a,'#000'),'#fff'))
