"""PLATE: where every plate of the harness lies on the garment canvas. x from the centre line, y down from the top of the canvas, cm. Shared by the 3D scene and by the etcher."""
import numpy as np
from scipy.interpolate import PchipInterpolator as PI
CX=54.2; D0=dict(front=dict(w=108.4,h=84.0),back=dict(w=108.4,h=84.0))
def ytop(part):
    if part=='front': return PI([0,3,6,9.4,12,13.6,16,19,22,24.5,27,30,36],[18.7,16.6,14.1,10.6,6.4,1.0,-2,2,9,18,27,34,38])
    return PI([0,4,8,11.5,13.4,14.5,16,19,22,24.5,27,30,36],[6.6,6.4,5.6,3.6,1.6,-.5,-2,2,9,18,27,34,38])
WAIST=57.0
side=PI([0,20,38,48,57,64],[36,33,30.5,29,28.2,28.2])                  # half width of the breastplate against y
field=PI([10,18,24,34,42,47,52,57],[15,18.2,19.6,19.0,16.4,12.5,7.5,3.5])   # half width of the plain field that carries the number
placktop=PI([0,3,8,15,22,29],[46.2,48.4,51.0,53.0,53.8,53.2])               # pointed upper edge of the plackart
FAULD=[61.6,66.6,71.7,76.9,83.5]
def fauld_y(i,x): x=np.abs(x); return FAULD[i]+1.15*np.exp(-(x/3.0)**1.3)-.0011*x*x*(1+.25*i)-.0
def zbreast(X,Y,part):
    x=np.abs(X); d=11.5*np.sqrt(np.clip(1-(x/37)**2.1,.02,1))+(3.0 if part=='front' else 1.2)*np.exp(-x/5.0); bow=.80+.20*np.cos((Y-38)/40*np.pi*.9); z=d*bow
    if part=='back': z=z-2.2*np.exp(-(x/3.2)**2)*0
    f=field(np.clip(Y,10,57)); s=(x-f)/np.maximum(side(np.clip(Y,0,64))-f,2); fl=1-np.sqrt(np.sin(np.pi*3.5*np.clip(s,0,1.2))**2+.012); m=np.clip(s/.03,0,1)*np.clip((1.0-s)/.06,0,1); z=z+1.15*fl*m
    z=z+.55*np.exp(-((x-f)/.55)**2)                                         # the ridge that frames the field
    return z
def zplack(X,Y):
    x=np.abs(X); t=placktop(np.clip(x,0,29)); a=np.arctan2(X,66-Y); z=zbreast(X*.999,np.full_like(Y,57.),'plain')*0+11.5*np.sqrt(np.clip(1-(x/37)**2.1,.02,1))*.95+3.0*np.exp(-x/5.0)+1.3
    e=(Y-t); fl=1-np.sqrt(np.sin(a*11.5)**2+.012); z=z+1.05*fl*np.clip((e-1.6)/3.,0,1)*np.clip(x/1.6,0,1)*np.clip((28-x)/4,0,1); return z
# ---- pauldrons, in their own axes: a runs down the arm, b across it
TH=np.radians(44.5); AX=np.array([np.cos(TH),np.sin(TH)]); BX=np.array([-np.sin(TH),np.cos(TH)]); O_=np.array([19.5,8.5])
PA=[-6.0,14.2,19.9,25.4,30.8,39.8]
def pa_edge(i,b): return PA[i]+1.5*(1-(b/19)**2)+.9*np.exp(-np.abs(b)/2.0)-.5
def pauld(a,b,sd): P=O_+np.multiply.outer(a,AX)+np.multiply.outer(b,BX); return P*np.array([sd,1])
def offs(C,d):
    """curve moved d cm to its left-hand side"""
    t=np.gradient(C,axis=0); t/=np.linalg.norm(t,axis=1,keepdims=True); return C+np.stack([t[:,1],-t[:,0]],1)*d
def resample(C,step=.08):
    s=np.r_[0,np.cumsum(np.hypot(*np.diff(C,axis=0).T))]; n=max(8,int(s[-1]/step)); u=np.linspace(0,s[-1],n); return np.stack([np.interp(u,s,C[:,k]) for k in(0,1)],1),s[-1]
def neck_curve(part):
    yt=ytop(part); x=np.linspace(-13.5,13.5,600); return np.stack([x,yt(np.abs(x))],1)
def bands(part):
    """centre line and width of every etched border; each line runs left to right with the plate's edge below it"""
    B=[]; x=np.linspace(-33.6,33.6,500)
    for i in (0,2,4): B.append(dict(c=np.stack([x,fauld_y(i,x)-1.75-(.9 if i==4 else 0)],1),w=1.75,z=5+i,kind='fauld',i=i))
    for sd in (-1,1):
        for i in (1,3,5):
            b=np.linspace(-19.8,12.9,300); wd=2.3 if i==1 else 1.6; a=pa_edge(i,b)-(2.15 if i==1 else 1.55)-(1.6 if i==5 else 0); P=pauld(a*0,b*0,1)*0+O_+a[:,None]*AX+b[:,None]*BX; P=P*np.array([sd,1]); P=P if sd<0 else P[::-1]; P=P if P[0,0]<P[-1,0] else P[::-1]; B.append(dict(c=P,w=wd,z=20,kind='pauld',i=i,sd=sd))
    B.append(dict(c=offs(neck_curve(part),-2.75),w=2.3,z=1,kind='neck',i=0)); xx=np.linspace(-27.6,27.6,500); B.append(dict(c=np.stack([xx,placktop(np.abs(xx))+1.75],1),w=1.6,z=3,kind='plack',i=0)); return B
