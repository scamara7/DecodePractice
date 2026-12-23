import json,os,sys,warnings;warnings.filterwarnings("ignore");sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from model import *
P=table();B=markets(P,fit(P),fit(P,True));cut=lab.cutoff()
out=[]
def add(n,b):z=lab.score(b);out.append(dict(name=n,all=z["all"],early=z["early"],late=z["late"]))
for s,n in(("REB","Rebounds"),("AST","Assists"),("3PT","Threes"),("PRA","Points + rebounds + assists")):
    D=B[B.kind==s];add(f"{n}: bet when the projection says 10%+ edge",pick(D,D.p,.1))
add("All four stats, but only 20%+ edges",pick(B,B.p,.2))
add("Average the projection with Kalshi, bet 5%+ edges",pick(B,(B.p+B.m1)/2,.05))
add("Unders only at 10%+ edge",pick(B,B.p,.1,side="under"))
add("Overs only at 10%+ edge",pick(B,B.p,.1,side="over"))
o=B[B.ok1];f=lambda d:dict(n=len(d),games=d.id.nunique())
out.append(dict(name="Who is more accurate, the projection or Kalshi?",all=f(o),early=f(o[o.day<cut]),late=f(o[o.day>=cut])))
add("Projection that also counts missing teammates, 10%+ edge",pick(B,B.pm,.1))
F=B[B.m1.between(.3,.7)];add("Same, but only near coin-flip prices (30-70 cents)",pick(F,F.pm,.1))
lo=lambda p:np.log(p/(1-p));e=o[o.day<cut];X=lambda d:np.column_stack([np.ones(len(d)),lo(d.m1.clip(.005,.995)),lo(d.pm)]);b=np.zeros(3)
for _ in range(10):
    q=1/(1+np.exp(-X(e)@b));b+=np.linalg.solve((X(e)*(q*(1-q))[:,None]).T@X(e),X(e).T@(e.won-q))
add("Best mix of Kalshi and projection, bet any 2%+ edge",pick(o,pd.Series(1/(1+np.exp(-X(o)@b)),o.index),.02))
if __name__=="__main__":
    print(json.dumps(out,indent=1))
    print("mix",b.round(3),file=sys.stderr)
    for s in ST:
        for n,d in(("all",o),("early",o[o.day<cut]),("late",o[o.day>=cut])):
            d=d[d.kind==s];x=((d.p-d.won)**2-(d.m1-d.won)**2);g=x.groupby(d.id).agg(["sum","count"]).values;i=np.random.default_rng(1).integers(0,len(g),(2000,len(g)));t=g[i].sum(1);t=t[:,0]/t[:,1]
            print(s,n,len(d),"kalshi",((d.m1-d.won)**2).mean().round(4),"mine",((d.p-d.won)**2).mean().round(4),"diff 90%",np.percentile(t,[5,95]).round(4),file=sys.stderr)
