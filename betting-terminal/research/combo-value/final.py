"""Is a real Kalshi combo a good buy when our tool says so? Prints every theory's score as JSON."""
import json,sys
import numpy as np
from edge import lab
C=lab.combos()
e=lambda c:c["p"]/c["cost"]-1
T=[("Buy when our tool says +5% or better",lambda c:e(c)>=.05),
("Buy when our tool says +10% or better",lambda c:e(c)>=.10),
("Buy when our tool says +15% or better",lambda c:e(c)>=.15),
("2 to 4 leg combos costing 7 to 11 cents",lambda c:.07<=c["cost"]<=.11 and 2<=c["n"]<=4),
("Combos sold for less than the legs multiplied",lambda c:c["price"]<c["alone"]),
("Same-game combos our tool says are +10%",lambda c:c["same"] and e(c)>=.10),
("Our price and the seller's agree within 5%",lambda c:abs(c["p"]/c["price"]-1)<=.05),
("Seller charges 2% or less over our price, but no big bargain",lambda c:c["p"]/c["price"]>=.98 and e(c)<.05),
("Legs that help each other a bit (10% to 50% lift)",lambda c:1.1<=c["lift"]<1.5),
("Combos of 20 cents or more that we price near break-even",lambda c:c["cost"]>=.2 and e(c)>=-.02)]
out=[]
for n,f in T:
    R=[c for c in C if f(c)];s=lab.score([lab.bet(c["day"],c["day"],c["cost"],c["won"]) for c in R])
    out.append(dict(name=n,all=s["all"],early=s["early"],late=s["late"],multiplied=round(float(np.mean([c["alone"] for c in R])),4),actual=round(float(np.mean([c["won"] for c in R])),4)))
print(json.dumps(out,indent=1))
