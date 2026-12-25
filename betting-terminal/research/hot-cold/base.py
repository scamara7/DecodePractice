"""Form going into each game, from raw game logs. Everything about game i uses only games before i in the same season."""
import json, bisect
import numpy as np
from edge import lab, dogdata
ST = ("PTS","REB","AST","3PT"); COL = dict(zip(ST,(3,4,5,6)))
VIG = 1.06                    # DraftKings' two prop sides usually add to about 106%; the file only has the vig-free chance
G = {g["id"]: g for g in lab.games()}
START = {}                    # season, team -> start times of its games
for g in G.values():
    for t in ("home","away"): START.setdefault((g["season"],g[t]),[]).append(g["start"])
for v in START.values(): v.sort()
PL = {(r["id"],str(r["pid"])): r for r in lab.players()}
def form():
    out, team0 = {}, {}
    for s, ppl in json.loads(dogdata.LOGS.read_text()).items():
        for pid,(name,rows) in ppl.items():
            rows = sorted((r for r in rows if r[0] in G and r[2] > 0), key=lambda r: G[r[0]]["start"])
            tm = [G[r[0]]["home" if r[1] else "away"] for r in rows]; st = [G[r[0]]["start"] for r in rows]
            back = None                                     # game number since he came back from missing 3+ team games
            for i,r in enumerate(rows):
                T = START[int(s),tm[i]]; prev = tm[i-1] if i else team0.get(pid)
                miss = bisect.bisect_left(T,st[i]) - (bisect.bisect_right(T,st[i-1]) if i else 0)
                if prev == tm[i] and miss >= 3: back = 1
                elif back: back += 1
                f = dict(name=name,back=back,miss=miss,n=i,season=int(s),day=G[r[0]]["day"],pts1=rows[i-1][3] if i else None,
                         dmin=np.mean([x[2] for x in rows[i-3:i]])-np.mean([x[2] for x in rows[:i-3]]) if i>=8 else None,   # 5+ games in "before that"
                         hot={},cold={},worst={},best={},rat={},pre={},avg3={},avg={})
                L3 = [PL.get((x[0],pid)) for x in rows[i-3:i]] if i>=3 else [None]
                for k in ST:
                    if all(L3):
                        a = [x[k] for x in L3]; p = [x["proj"][k] for x in L3]
                        f["hot"][k] = all(u>=1.25*v for u,v in zip(a,p)); f["cold"][k] = all(u<=.75*v for u,v in zip(a,p))
                        f["rat"][k] = sum(a)/max(sum(p),.3); f["pre"][k] = p[0]; f["avg3"][k] = sum(a)/3
                    if i>=10:
                        w = [x[COL[k]] for x in rows[i-10:i]]
                        f["worst"][k] = w[-1] < min(w[:-1]); f["best"][k] = w[-1] > max(w[:-1])
                    if i>=5: f["avg"][k] = np.mean([x[COL[k]] for x in rows[:i]])
                f["did"] = {k:r[COL[k]] for k in ST}; f["proj"] = PL[r[0],pid]["proj"] if (r[0],pid) in PL else None
                out[r[0],pid] = f
            if tm: team0[pid] = tm[-1]
    return out
F = form()
def dk():
    out, seen = [], set()
    for x in lab.lines():
        f = F.get((x["id"],x["pid"])); k = (x["id"],x["pid"],x["stat"])
        if not f or k in seen or not .25<=x["over"]<=.75 or x["did"]==x["line"]: continue
        seen.add(k)
        out.append(dict(id=x["id"],day=x["day"],pid=x["pid"],k=x["stat"],line=x["line"],mid=x["over"],over=float(x["did"]>x["line"]),did=x["did"],cost=dict(yes=x["over"]*VIG,no=(1-x["over"])*VIG),f=f))
    return out
def kx(h=1):
    best = {}
    for r in lab.board("nba"):
        q = r["q"][h]
        if r["kind"] not in ST or not r["pid"] or not q or not 0<q[0]<q[1]<1 or q[1]-q[0]>.1001: continue
        k = (round(abs(sum(q)/2-.5),4), round(q[1]-q[0],4), r["strike"]); key = (r["id"],r["pid"],r["kind"])
        if key not in best or k < best[key][0]: best[key] = (k,r)
    out = []
    for (g,pid,kind),(_,r) in best.items():
        f = F.get((g,pid))
        if f: out.append(dict(id=g,day=r["day"],pid=pid,k=kind,line=r["strike"],mid=sum(r["q"][h])/2,over=float(r["won"]),did=f["did"][kind],q=r["q"][h],cost=dict(yes=lab.buy(r["q"][h]),no=lab.buy(r["q"][h],"no")),f=f))
    return out
def bets(M, cond, side):
    return [lab.bet(r["day"],r["id"],r["cost"][side],r["over"] if side=="yes" else 1-r["over"],r=r) for r in M if r["cost"][side] and cond(r)]
RULES = [("Under on a player who's been red hot three games running", lambda r: r["f"]["hot"].get(r["k"]), "no"),
 ("Over on a player who's been ice cold three games running", lambda r: r["f"]["cold"].get(r["k"]), "yes"),
 ("Points under the game after he scored 40+", lambda r: r["k"]=="PTS" and r["f"]["n"] and r["f"]["pts1"]>=40, "no"),
 ("Over right after his worst game in ten", lambda r: r["f"]["worst"].get(r["k"]), "yes"),
 ("Over when his minutes just jumped 5+", lambda r: r["f"]["dmin"] is not None and r["f"]["dmin"]>=5, "yes"),
 ("Under when his minutes just dropped 5+", lambda r: r["f"]["dmin"] is not None and r["f"]["dmin"]<=-5, "no"),
 ("Over in his 2nd or 3rd game back from missing 3+", lambda r: r["f"]["back"] in (2,3), "yes"),
 ("Under in his 2nd or 3rd game back from missing 3+", lambda r: r["f"]["back"] in (2,3), "no")]
