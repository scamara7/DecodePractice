import json
from core import *
BAR={"wins":"Favorite wins + ","covers":"Favorite covers + "}
def everything():
    S={}
    for ev in BAR:
        for n,f in PART.items(): S[BAR[ev]+n]=dict(link(rows(ev,f)),kind="link")
    S["Favorite wins + its clear best player over in points"]=dict(link(rows("wins",player("PTS",gap=4))),kind="link")
    S["OWN Favorite covers + the underdog's team total under"]=dict(link(rows("covers",team(False,True))),kind="link")
    S["OWN Favorite covers + underdog star's pts+reb+ast under"]=dict(link(rows("covers",player("PRA",opp=True,under=True))),kind="link")
    # the three strongest links in the EARLY seasons, then the popular build, then own ideas
    P=[("Kalshi: favorite covers + underdog star's points under",dict(ev="covers",kind="PTS",opp=True,side="no")),
       ("Kalshi: favorite wins + underdog star's points under",dict(ev="wins",kind="PTS",opp=True,side="no")),
       ("Kalshi: favorite covers + 6th-8th players' points over",dict(ev="covers",kind="PTS",ranks=(6,7,8))),
       ("Kalshi: favorite wins + clear best player points over",dict(ev="wins",kind="PTS",gap=4)),
       ("OWN Kalshi: favorite covers + dog's team total under",dict(ev="covers",kind="TEAMTOTAL",opp=True,side="no")),
       ("OWN Kalshi: favorite covers + dog star's PRA under",dict(ev="covers",kind="PRA",opp=True,side="no"))]
    M=((1.0,", no markup"),(1.11,", 11% added"))
    for n,k in P:
        for m,t in M: S[n+t]=dict(scored(price(mark=m,**k)),kind="price")
    st=[r for r in lab.stars() if not r["dog"] and r["gap"]>=4 and 0<r["bid"]<r["ask"]<1 and r["ask"]-r["bid"]<=.10+1e-9]
    for m,t in M:
        b=[]
        for r in st:
            e=r["ml"] or 1/r["pays"]; p=e*r["ask"]*m
            b.append(lab.bet(r["day"],r["id"],p+unit_fee(p),r["won"]*r["over"],w=r["won"],leg=r["over"],ae=e,al=r["ask"]))
        S["Two seasons: favorite wins + clear star points over"+t]=dict(scored(b,STAR_CUT),kind="price")
    c=[r for r in lab.combos() if r["fav"]]
    s=lab.score([lab.bet(r["day"],r["day"],r["cost"],r["won"]) for r in c]); s.pop("cut")
    s.update(multiplied=round(float(np.mean([r["alone"] for r in c])),4),actual=round(float(np.mean([r["won"] for r in c])),4),kind="real",x=dict(paid=np.mean([r["price"] for r in c]),fair=np.mean([r["p"] for r in c]),legs=np.mean([r["n"] for r in c])))
    S["OWN Real bought combos with favorite + its best player over"]=s
    return S
if __name__=="__main__":
    print(json.dumps([dict(name=n.removeprefix("OWN "),**{k:s[k] for k in("all","early","late","multiplied","actual")}) for n,s in everything().items()],indent=1))
