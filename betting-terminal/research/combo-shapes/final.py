import sys,os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from base import *
OWN=[("4 or 5 legs costing 2 to 5 cents",lambda r:4<=r['n']<=5 and .02<=r['cost']<.05),
("Costs over 25 cents, bought more than an hour early",lambda r:r['cost']>=.25 and r['gap']>60),
("Busiest fifth by contracts in the first five minutes",lambda r:r['first5']>=F80)]
def rows():
    out=[]
    for i,(n,f) in enumerate(LISTED+OWN):
        x=[r for r in C if f(r)]; s=sc(x)
        out.append(dict(name=n,own=i>=len(LISTED),all=s['all'],early=s['early'],late=s['late'],multiplied=round(float(np.mean([r['alone'] for r in x])),4),actual=round(float(np.mean([r['won'] for r in x])),4)))
    return out
if __name__=='__main__': print(json.dumps(rows(),indent=1))
