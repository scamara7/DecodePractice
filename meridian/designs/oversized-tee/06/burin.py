"""Burin: engraving as real vector strokes laid along lofted muscle surfaces. All cm, resolution independent."""
import sys; sys.path.insert(0,(__import__('os').environ.get('MERIDIAN') or __import__('os').getcwd()))
from atelier import *
from atelier import engrave as E
from scipy.interpolate import CubicSpline, PchipInterpolator
from scipy.ndimage import gaussian_filter1d as g1, map_coordinates
def spl(p, n):
    p=np.asarray(p,float); t=np.r_[0,np.cumsum(np.maximum(np.linalg.norm(np.diff(p,axis=0),axis=1),1e-6))]; f=CubicSpline(t,p) if len(p)>2 else (lambda s: np.stack([np.interp(s,t,p[:,k]) for k in (0,1)],-1))
    q=f(np.linspace(0,t[-1],n*4)); s=np.r_[0,np.cumsum(np.linalg.norm(np.diff(q,axis=0),axis=1))]; g=np.linspace(0,s[-1],n); return np.stack([np.interp(g,s,q[:,k]) for k in (0,1)],-1)
def loft(guides, nu=360, nv=150):
    G=np.stack([spl(g,nv) for g in guides]); d=np.linalg.norm(np.diff(G,axis=0),axis=2).mean(1); t=np.r_[0,np.cumsum(d)]; t/=t[-1]
    return PchipInterpolator(t,G,axis=0)(np.linspace(0,1,nu)).transpose(1,0,2)      # [v,u,2]
def fascicles(wcm, r, size=1.15):
    """bundle map along u: (n,) hump 0..1 and signed edges"""
    e=[0.]
    while e[-1]<wcm: e.append(e[-1]+size*r.uniform(.62,1.45))
    return np.array(e)/e[-1]
def hump(u, e, p=.62):
    i=np.clip(np.searchsorted(e,u,'right')-1,0,len(e)-2); q=(u-e[i])/(e[i+1]-e[i]); return np.clip(4*q*(1-q),0,1)**p, i, q
def bil(img, x, y, pp): return map_coordinates(img, [np.clip(y*pp-.5,0,img.shape[0]-1), np.clip(x*pp-.5,0,img.shape[1]-1)], order=1, mode='nearest')
def minw(w, mn):
    t=np.clip((w/mn-.30)/.70,0,1); return np.where(w>=mn, w, mn*np.sqrt(t*t*(3-2*t)))
def dash(P, w, eps=.02):
    """split a stroke where width is zero; returns list of Nx3"""
    on=w>eps; out=[]; n=len(w); i=0
    while i<n:
        if not on[i]: i+=1; continue
        j=i
        while j<n and on[j]: j+=1
        a,b=max(i-1,0),min(j+1,n)
        if b-a>=4 and np.linalg.norm(np.diff(P[a:b],axis=0),axis=1).sum()>.28:
            q=np.c_[P[a:b],w[a:b]]; q[0,2]*=.0; q[-1,2]*=.0; out.append(q)
        i=j
    return out
