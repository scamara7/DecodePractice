"""Main line = for each player and stat, the strike whose 1-hour midpoint is nearest 50c, among quotes 10c wide or less."""
from edge import lab
STATS = ("PTS", "REB", "AST", "3PT", "PRA")
ROUND = {("PTS", 9.5), ("PTS", 19.5), ("PTS", 29.5), ("REB", 9.5), ("AST", 9.5)}
def ok(q): return bool(q) and 0 < q[0] < q[1] < 1 and q[1] - q[0] <= .1001
def mains(h=1):
    P = {(x["id"], x["pid"]): x for x in lab.players()}
    best = {}
    for r in lab.board("nba"):
        if r["kind"] not in STATS or not ok(r["q"][h]): continue
        b, a = r["q"][h]
        k = (round(abs((a + b) / 2 - .5), 4), round(a - b, 4), r["strike"])
        key = (r["id"], r["kind"], r["home"], r["name"])
        if key not in best or k < best[key][0]: best[key] = (k, r)
    out, days = [], {}
    for _, r in best.values():
        x = P.get((r["id"], r["pid"])) if r["pid"] else None
        r = dict(r, mid=(r["q"][h][0] + r["q"][h][1]) / 2, h=h, me=x, rank=x["rank"] if x else None)
        if x: r["proj"] = sum(x["proj"][s] for s in ("PTS", "REB", "AST")) if r["kind"] == "PRA" else x["proj"][r["kind"]]
        out.append(r); days.setdefault(r["day"], []).append(r)
    for v in days.values():                 # volume fifths within the day, so no later day is used
        v.sort(key=lambda r: (r["vol"], r["ticker"]))
        for i, r in enumerate(v): r["fifth"] = i * 5 // len(v)
    return out
def bets(rows, side, h=None):
    out = []
    for r in rows:
        q = r["q"][r["h"] if h is None else h]
        c = lab.buy(q, side) if ok(q) else None
        if c: out.append(lab.bet(r["day"], r["id"], c, r["won"] if side == "yes" else 1 - r["won"], r=r))
    return out
NICE = dict(PTS="points", REB="rebounds", AST="assists", PRA="points+rebounds+assists"); NICE["3PT"] = "threes"
def listed(M):
    T = []
    for w, s in (("over", "yes"), ("under", "no")):
        T += [(f"Bet every {NICE[k]} {w}", [r for r in M if r["kind"] == k], s) for k in STATS]
    R = [r for r in M if (r["kind"], r["strike"]) in ROUND]
    T += [("Overs at round numbers (10+, 20+, 30+)", R, "yes"), ("Unders at round numbers (10+, 20+, 30+)", R, "no")]
    B, Q = [r for r in M if r["fifth"] == 4], [r for r in M if r["fifth"] == 0]
    T += [("Overs in the busiest fifth of player props", B, "yes"), ("Unders in the busiest fifth of player props", B, "no"),
          ("Overs in the quietest fifth of player props", Q, "yes"), ("Unders in the quietest fifth of player props", Q, "no")]
    T += [("Unders on each team's top three players", [r for r in M if r["rank"] and r["rank"] <= 3], "no"),
          ("Unders on players ranked 6th or lower on their team", [r for r in M if r["rank"] and r["rank"] >= 6], "no")]
    return T
