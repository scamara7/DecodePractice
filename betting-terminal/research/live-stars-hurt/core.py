from statistics import median
from edge import lab
G = lab.live()
def prep(g):
    rows = [dict(q=g["pre"], lead=0, left=48.0, per=1, points=0, vol=None, min=0.0)] + g["mins"]     # row 0 = last quote before the tip
    for r in rows: r["mid"] = (r["q"][0] + r["q"][1]) / 2
    p = min(.99, max(.01, rows[0]["mid"]))
    for r in rows: r["ch"] = lab.chance(p, r["lead"], 2.5 if r["per"] > 4 else r["left"])
    return rows
R = {g["id"]: prep(g) for g in G}
def in_break(g):
    """row number -> which break it sits in (score and clock frozen from there until play starts again)"""
    M, out = R[g["id"]], {}
    for name, k in g["at"].items():
        e = k + 1; j = e
        while j > 0 and (M[j]["left"], M[j]["points"], M[j]["per"]) == (M[e]["left"], M[e]["points"], M[e]["per"]):
            out[j] = name; j -= 1
    return out
B = {g["id"]: in_break(g) for g in G}
def run(signal, against=False, hold=None):
    """signal(g, rows, j) -> +1 home price jumped, -1 it fell, 0 nothing. First time per game and direction; pay the next minute."""
    bets = []
    for g in G:
        M, seen = R[g["id"]], set()
        for j in range(1, len(M) - 1):
            s = signal(g, M, j)
            if not s or s in seen: continue
            q = M[j+1]["q"]
            if q[1] - q[0] > .10001: continue
            side = "yes" if (s > 0) != against else "no"
            c = lab.buy(q, side)
            seen.add(s)
            if c is None: continue
            won = g["won"] if side == "yes" else 1 - g["won"]
            if hold and j + 1 + hold < len(M):
                won = lab.sell(M[j+1+hold]["q"], side) or 0
            bets.append(lab.bet(g["day"], g["id"], c, won, j=j, side=side, s=s, left=M[j]["left"], per=M[j]["per"]))
    return bets
def sgn(x, t): return 1 if x >= t - 1e-9 else -1 if x <= -t + 1e-9 else 0
def jump(t, back=3, slack=2, ok=lambda g, M, j: True):
    return lambda g, M, j: sgn(M[j]["mid"] - M[j-back]["mid"], t) if j >= back and abs(M[j]["lead"] - M[j-back]["lead"]) <= slack and ok(g, M, j) else 0
def brk(t):
    return lambda g, M, j: sgn(M[j]["mid"] - M[j-3]["mid"], t) if j >= 3 and j in B[g["id"]] and B[g["id"]].get(j-3) == B[g["id"]][j] else 0
def drift(t):
    return lambda g, M, j: sgn((M[j]["mid"] - M[j-10]["mid"]) - (M[j]["ch"] - M[j-10]["ch"]), t) if j >= 10 else 0
def first5(g, M, j):
    return sgn(M[j]["mid"] - M[0]["mid"], .05) if M[j]["min"] >= 4.5 > M[j-1]["min"] else 0
def heavy(g, M, j):
    return sgn(M[j]["mid"] - M[j-1]["mid"], .03) if j > 10 and M[j]["vol"] >= 5 * median(r["vol"] for r in M[1:j]) else 0
half1 = lambda g, M, j: M[j]["per"] <= 2
LISTED = {
 "jump6": jump(.06), "jump10": jump(.10), "half1": jump(.06, ok=half1), "break6": brk(.06), "drift": drift(.05), "first5": first5, "heavy": heavy}
