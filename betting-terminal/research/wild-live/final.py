import json, sys
from collections import Counter
from edge import lab
L = lab.live(); G = {g["id"]: g for g in lab.games()}; CUT = lab.cutoff("kalshi")
mid = lambda q: (q[0] + q[1]) / 2
from edge import espn
PER_DAY = Counter(g["day"] for g in espn.season_games("nba", lab.SEASON))
skip = Counter()
def mk(name, g, j, home, brk=False):
    k = j if brk else j + 1
    if k >= len(g["mins"]): skip[name] += 1; return []
    q = g["mins"][k]["q"]
    c = lab.buy(q, "yes" if home else "no")
    if c is None or q[1] - q[0] > .10 + 1e-9: skip[name] += 1; return []
    return [lab.bet(g["day"], g["id"], c, g["won"] if home else 1 - g["won"], k=k, home=home)]
def before(g, left):            # last minute with at least this much time left
    k = [j for j, m in enumerate(g["mins"]) if m["left"] >= left and m["per"] <= 4]
    return k[-1] if k else None
def t1(g):
    hi = {True: 0, False: 0}
    for j, m in enumerate(g["mins"]):
        for h in (True, False):
            x = m["lead"] if h else -m["lead"]; hi[h] = max(hi[h], x)
            if m["per"] == 4 and m["left"] >= 2 and m["left"] < 12 and hi[h] >= 20 and 5 <= x <= 12: return j, h
def t2(g):
    for b, l in (("q1", 38), ("q3", 14)):
        a, k = g["at"].get(b), before(g, l)
        if a is None or k is None or k >= a: continue
        d = mid(g["mins"][a]["q"]) - mid(g["mins"][k]["q"])
        if abs(d) >= .06 - 1e-9: return a, d < 0
def t3(g):
    a, b = g["at"].get("q1"), g["at"].get("half")
    if a is None or b is None: return
    d = g["mins"][b]["lead"] - g["mins"][a]["lead"]
    if abs(d) >= 12: return b, d < 0
def t4(g):
    a = g["at"].get("q1")
    if a is None: return
    for j in range(a + 1, len(g["mins"])):
        m = g["mins"][j]
        if m["left"] < 31: return
        d = m["lead"] - g["mins"][a]["lead"]
        if abs(d) >= 7: return j, d < 0
def t5(g):
    p = mid(g["pre"])
    if .4 < p < .6: return
    for j, m in enumerate(g["mins"]):
        if m["per"] > 1 or m["left"] <= 36: return
        if (m["lead"] if p > .5 else -m["lead"]) >= 10: return j, p < .5
def t6(g):
    a = g["at"].get("half"); p = mid(g["pre"])
    if a is not None and PER_DAY[g["day"]] <= 4 and p != .5: return a, p < .5
def t7(g):
    a = g["at"].get("half")
    if a is not None and -10 <= g["mins"][a]["lead"] <= -1: return a, False
def t8(g):
    a, r = g["at"].get("q3"), G.get(g["id"])
    if a is None or not r: return
    l = g["mins"][a]["lead"]; hb, ab = r["home_rest"] == 1, r["away_rest"] == 1
    if l > 0 and hb and not ab: return a, False
    if l < 0 and ab and not hb: return a, True
def t9(g):
    lo = {True: 0, False: 0}
    for j, m in enumerate(g["mins"]):
        for h in (True, False):
            x = m["lead"] if h else -m["lead"]; lo[h] = min(lo[h], x)
            if m["per"] in (3, 4) and 3 <= m["left"] < 24 and lo[h] <= -12 and x >= 0: return j, not h
def t10(g):
    a = g["at"].get("q3")
    if a is None: return
    s = [m["lead"] > 0 for m in g["mins"][:a + 1] if m["lead"]]
    if sum(x != y for x, y in zip(s, s[1:])) >= 8: return a, mid(g["mins"][a]["q"]) < .5
BRK = {t2, t3, t6, t7, t8, t10}
NAMES = ['Garbage-time scare: back the team that let a 20-point lead shrink', 'Late swing in a quarter: buy the side that just fell', 'Halftime overreaction: fade the team that crushed the 2nd quarter', 'Bench minutes: buy the team that got outscored while starters sat', 'Favorite up 10+ in the 1st quarter: buy the underdog', 'Quiet nights (4 games or fewer): buy the underdog at halftime', 'Road team up 1 to 10 at halftime: buy the road team', 'Tired leader: bet against a leader on a back-to-back entering the 4th', 'Comeback already spent: bet against the team that just caught up', 'See-saw game: buy the cheaper side entering the 4th']
LISTED = list(zip(NAMES, (t1, t2, t3, t4, t5, t6, t7, t8, t9, t10)))
def run(name, f):
    out = []
    for g in L:
        r = f(g)
        if r: out += mk(name, g, r[0], r[1], f in BRK)
    return out
def o1(g):
    a = g["at"].get("q3")
    if a is not None and -10 <= g["mins"][a]["lead"] <= -1: return a, False
def o2(g):
    r = t4(g)
    return r and (r[0], not r[1])
def o3(g):
    a = g["at"].get("half")
    if a is not None and 1 <= g["mins"][a]["lead"] <= 10: return a, True
BRK |= {o1, o3}
OWN = [("Road team up 1 to 10 after three quarters: buy the road team", o1), ("Bench minutes: buy the team that won them", o2), ("Home team up 1 to 10 at halftime: buy the home team", o3)]
if __name__ == "__main__":
    res = []
    for n, f in LISTED + OWN:
        b = run(n, f); s = lab.score(b, "kalshi"); s.pop("cut", None); res.append(dict(name=n, **s))
        if "-v" in sys.argv:
            print(n, "skipped", skip[n], *(f"\n   {k} {s[k]}" for k in ("all", "early", "late")), file=sys.stderr)
    print(json.dumps(res))
