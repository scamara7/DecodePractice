import collections, datetime, zoneinfo
from edge import lab
JUICE = 1.0476
G = {g["id"]: g for g in lab.games()}
B = [r for r in lab.board("nba") if r["kind"] in ("PTS", "REB", "AST", "3PT") and r["pid"]]
# lines far from even are stubs: with juice added the other side would cost over $1
L = [l for l in lab.lines() if .25 <= l["over"] <= .75]
S = lab.SEASON
ET = zoneinfo.ZoneInfo("America/New_York")

# what each player's earlier games say (only games before this one)
sched = collections.defaultdict(list)
for g in sorted(G.values(), key=lambda g: g["start"]):
    for s in ("home", "away"):
        sched[(g["season"], g[s])].append(g["id"])
pos = {(k[1], i): n for k, v in sched.items() for n, i in enumerate(v)}
hist, lastteam, F = collections.defaultdict(list), collections.defaultdict(dict), {}
for r in sorted(lab.players(), key=lambda r: G[r["id"]]["start"]):
    h, st = hist[(r["season"], r["pid"])], G[r["id"]]["start"]
    if r["season"] == S:
        p = h[-1] if h else None
        same = p and p["team"] == r["team"]
        re = [x for x in h if x["opp"] == r["opp"] and st - G[x["id"]]["start"] <= 21 * 86400]
        F[(r["id"], r["pid"])] = dict(
            r=r, old=lastteam[r["pid"]].get(S - 1),
            missed=pos[(r["team"], r["id"])] - pos[(p["team"], p["id"])] - 1 if same else 0,
            up=sum(x["MIN"] for x in h[-3:]) / 3 - r["proj"]["MIN"] if len(h) >= 3 else 0,
            tired=bool(p and st - G[p["id"]]["start"] < 1.4 * 86400 and p["MIN"] >= 38),
            torched=bool(re and re[-1]["PTS"] - re[-1]["proj"]["PTS"] >= 5))
    h.append(r)
    lastteam[r["pid"]][r["season"]] = r["team"]

ok = lambda q, w=.10: bool(q) and 0 < q[0] < q[1] < 1 and q[1] - q[0] <= w + 1e-9
mid = lambda q: (q[0] + q[1]) / 2

def main_lines(h=1):
    best = {}
    for m in B:
        q = m["q"][h]
        if ok(q) and .35 <= mid(q) <= .65:
            k = (m["id"], m["pid"], m["kind"])
            if k not in best or abs(mid(q) - .5) < abs(mid(best[k]["q"][h]) - .5):
                best[k] = m
    return list(best.values())
MAIN = main_lines()
hour = {i: datetime.datetime.fromtimestamp(g["start"], ET).hour for i, g in G.items()}

def kal(m, side, h=1):
    c = lab.buy(m["q"][h], side)
    return c and lab.bet(m["day"], m["id"], c, m["won"] if side == "yes" else 1 - m["won"], who=m["ticker"] + " " + side, pid=m["pid"])
def dk(l, side):
    p = l["over"] if side == "yes" else 1 - l["over"]
    w = l["did"] > l["line"]
    return lab.bet(l["day"], l["id"], p * JUICE, w if side == "yes" else not w, who=(l["pid"], l["stat"], l["line"], side), pid=l["pid"])

def rule(stat, side, test):
    """test(features, game id, home?) -> bet or not. Returns Kalshi bets, DK bets."""
    f = lambda i, p, home: test(F.get((i, p)), i, home)
    return ([b for m in MAIN if m["kind"] == stat and f(m["id"], m["pid"], m["home"]) for b in [kal(m, side)] if b],
            [dk(l, side) for l in L if l["stat"] == stat and l["id"] in G and f(l["id"], l["pid"], l["home"])])

def disagree(gap=.03, h=0):
    D = {(l["id"], l["pid"], l["stat"], l["line"]): l for l in L}
    a, b = [], []
    for m in B:
        l = D.get((m["id"], m["pid"], m["kind"], m["strike"]))
        if not l or not ok(m["q"][h]):
            continue
        for side in ("yes", "no"):
            p = l["over"] if side == "yes" else 1 - l["over"]
            c = lab.buy(m["q"][h], side)
            if c and p - c >= gap - 1e-9:
                a.append(kal(m, side, h))
            k = mid(m["q"][h]) if side == "yes" else 1 - mid(m["q"][h])
            if k - p * JUICE >= gap - 1e-9:
                b.append(dk(l, side))
    return a, b

def listed():
    rn = [b for m in B if m["kind"] == "PTS" and m["strike"] in (9.5, 19.5, 29.5) and ok(m["q"][1]) and .10 <= mid(m["q"][1]) <= .90 for b in [kal(m, "no")] if b]
    return {
        "round": (rn, [dk(l, "no") for l in L if l["stat"] == "PTS" and l["line"] in (9.5, 19.5, 29.5)]),
        "book": disagree(),
        "revenge": rule("PTS", "yes", lambda f, i, h: f and f["old"] and f["old"] == f["r"]["opp"] and f["old"] != f["r"]["team"]),
        "rust": rule("PTS", "no", lambda f, i, h: f and f["missed"] >= 3),
        "role": rule("PTS", "yes", lambda f, i, h: f and f["up"] >= 4),
        "tired": rule("PTS", "no", lambda f, i, h: f and f["tired"]),
        "air": rule("PTS", "no", lambda f, i, h: not h and not G[i]["neutral"] and G[i]["home"] in ("DEN", "UTAH", "UTA")),
        "matinee": rule("3PT", "no", lambda f, i, h: hour[i] < 17),
        "scorer": rule("AST", "yes", lambda f, i, h: h),
        "rematch": rule("PTS", "no", lambda f, i, h: f and f["torched"]),
    }
