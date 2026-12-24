"""splines and tubes"""
import numpy as np
def spl(P,closed=True,n=14,corner=()):
    """Catmull-Rom (centripetal feel) through P; indices in `corner` stay sharp"""
    P=np.asarray(P,float); N=len(P); out=[]
    for i in range(N if closed else N-1):
        a,b=P[i],P[(i+1)%N]; p=P[(i-1)%N] if closed or i>0 else a; q=P[(i+2)%N] if closed or i<N-2 else b; L=np.linalg.norm(b-a)
        def tan(l,m,r):
            v=r-l; k=np.linalg.norm(v)+1e-9; return v/k
        ta=np.zeros(2) if i%N in corner else tan(p,a,b); tb=np.zeros(2) if (i+1)%N in corner else tan(a,b,q); ta=ta*L*.95; tb=tb*L*.95
        t=np.linspace(0,1,n,endpoint=False)[:,None]; out.append((2*t**3-3*t**2+1)*a+(t**3-2*t**2+t)*ta+(-2*t**3+3*t**2)*b+(t**3-t**2)*tb)
    if not closed: out.append(P[-1:])
    return np.concatenate(out)
def tube(P,w,n=16):
    """closed outline round an open spine with a width at every point"""
    C=spl(P,False,n); t=np.linspace(0,len(P)-1,len(C)); r=np.interp(t,np.arange(len(P)),w)/2; d=np.gradient(C,axis=0); d/=np.linalg.norm(d,axis=1)[:,None]+1e-9; m=np.stack([-d[:,1],d[:,0]],1)*r[:,None]
    return np.concatenate([C+m,(C-m)[::-1]])
