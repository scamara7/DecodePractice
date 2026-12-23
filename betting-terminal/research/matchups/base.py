"""Matchups. Each defense is ranked, every morning, only on this season's games from EARLIER days."""
import collections as C, numpy as np
from edge import lab
S27 = lab.SEASON; ST = ("PTS", "REB", "AST", "3PT"); MIN_GAMES = 5; VIG = .5238 / .5
G = {g["id"]: g for g in lab.games() if g["season"] == S27}
P = [p for p in lab.players() if p["season"] == S27]
days = sorted({g["day"] for g in G.values()})
byday = C.defaultdict(list)
for g in G.values(): byday[g["day"]].append(g)
rot = C.defaultdict(list)
for p in P: rot[p["id"], p["opp"]].append(p)          # what each defense's opponents did
top_reb = {}                                           # big-man stand-in: his team's highest projected rebounder
for p in P:
    k = p["id"], p["home"]
    if k not in top_reb or p["proj"]["REB"] > top_reb[k]["proj"]["REB"]: top_reb[k] = p
TOPREB = {(p["id"], p["pid"]) for p in top_reb.values()}

# rank[day][measure] = teams from most allowed to least; cuts[day] = (bottom fifth, top fifth) of earlier totals
rank, cuts, hist, tots = {}, {}, C.defaultdict(lambda: C.defaultdict(list)), []
for d in days:
    r = {}
    for m in list(ST) + ["points"] + ["x" + s for s in ST]:
        v = {t: np.mean(h) if m[0] != "x" else sum(a for a, _ in h) / sum(b for _, b in h) for t, h in hist[m].items() if len(h) >= MIN_GAMES}
        r[m] = sorted(v, key=lambda t: -v[t]) if len(v) == 30 else None
    rank[d], cuts[d] = r, (np.percentile(tots, [20, 80]) if len(tots) >= 30 else None)
    for g in byday[d]:
        tots.append(g["total"])
        for t, allowed in ((g["home"], g["as_"]), (g["away"], g["hs"])):
            hist["points"][t].append(allowed)
            ps = rot[g["id"], t]
            if ps:
                for s in ST:
                    a = sum(p[s] for p in ps); hist[s][t].append(a); hist["x" + s][t].append((a, sum(p["proj"][s] for p in ps)))

def mid(q): return (q[0] + q[1]) / 2
def ok(q): return bool(q) and 0 < q[0] < q[1] < 1 and q[1] - q[0] <= .1 + 1e-9
B = lab.board("nba")
ktot = {}
for b in B:
    if b["kind"] == "TOTAL" and ok(b["q"][1]):
        k = abs(mid(b["q"][1]) - .5)
        if b["id"] not in ktot or k < ktot[b["id"]][0]: ktot[b["id"]] = (k, b["strike"])

def row(src, gid, home, pid, stat, line, over, under, won, total):
    g = G[gid]; return dict(src=src, id=gid, day=g["day"], opp=g["away" if home else "home"], pid=pid, stat=stat, line=line, over=over, under=under, won=won, total=total)
DK = [row("DK", l["id"], l["home"], l["pid"], l["stat"], l["line"], l["over"] * VIG, (1 - l["over"]) * VIG, float(l["did"] > l["line"]), G[l["id"]]["total"])
      for l in lab.lines() if l["id"] in G and .3 <= l["over"] <= .7]
main = {}
for b in B:
    if b["kind"] in ST and ok(b["q"][1]) and .3 <= mid(b["q"][1]) <= .7:
        k = b["id"], b["name"], b["kind"]
        if k not in main or abs(mid(b["q"][1]) - .5) < abs(mid(main[k]["q"][1]) - .5): main[k] = b
KX = [row("KX", b["id"], b["home"], b["pid"], b["kind"], b["strike"], lab.buy(b["q"][1]), lab.buy(b["q"][1], "no"), b["won"], ktot.get(b["id"], (0, None))[1]) for b in main.values()]

def make(rows, side, test):
    return [lab.bet(r["day"], r["id"], r[side], r["won"] if side == "over" else 1 - r["won"], r=r) for r in rows if r[side] and test(r)]
def most(m, stat, n=5): return lambda r: r["stat"] == stat and rank[r["day"]][m] is not None and r["opp"] in rank[r["day"]][m][:n]
def least(m, stat, n=5): return lambda r: r["stat"] == stat and rank[r["day"]][m] is not None and r["opp"] in rank[r["day"]][m][-n:]
def hi(stat): return lambda r: r["stat"] == stat and r["total"] and cuts[r["day"]] is not None and r["total"] >= cuts[r["day"]][1]
def lo(stat): return lambda r: r["stat"] == stat and r["total"] and cuts[r["day"]] is not None and r["total"] <= cuts[r["day"]][0]
LISTED = [
 ("Rebounds over vs five teams allowing the most", "over", most("REB", "REB")),
 ("Assists over vs five teams allowing the most", "over", most("AST", "AST")),
 ("Threes over vs five teams allowing the most", "over", most("3PT", "3PT")),
 ("Points over vs the five worst defenses", "over", most("points", "PTS")),
 ("Points under vs the five best defenses", "under", least("points", "PTS")),
 ("Points over when the total is in the top fifth", "over", hi("PTS")),
 ("Points under when the total is in the bottom fifth", "under", lo("PTS")),
 ("Top rebounder over when the game total is low", "over", lambda r: lo("REB")(r) and (r["id"], r["pid"]) in TOPREB)]
