"""Resting live bids. Prints every theory's score. Rules live in core.py beside this file."""
import json,os,sys
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from core import THEORIES,lab
out=[]
for name,f in THEORIES:
    s=lab.score(f()[0],"kalshi")
    out.append(dict(name=name,all=s["all"],early=s["early"],late=s["late"]))
print(json.dumps(out,indent=1))
