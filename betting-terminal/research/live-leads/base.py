from edge import lab
SIZES = [(1,5),(6,10),(11,15),(16,99)]
G = lab.live()
def ok(q): return q and 0 < q[0] < q[1] < 1 and q[1]-q[0] <= .10001
def take(g, quote, side, **m):
    """side: 1 = buy the home team, -1 = the away team"""
    c = lab.buy(quote, "yes" if side == 1 else "no") if ok(quote) else None
    return None if c is None else lab.bet(g["day"], g["id"], c, g["won"] if side == 1 else 1-g["won"], side=side, **m)
def at_break(b, who, lo=1, hi=99, cond=None):
    out = []
    for g in G:
        if b not in g["at"]: continue
        m = g["mins"][g["at"][b]]
        if not lo <= abs(m["lead"]) <= hi: continue
        s = (1 if m["lead"] > 0 else -1) * who
        if cond and not cond(g, m, s): continue
        x = take(g, m["q"], s, lead=m["lead"], q=m["q"], left=m["left"])
        if x: out.append(x)
    return out
def fourth(lo, hi, leader):
    """first fourth-quarter minute a team's asking price is lo..hi; pay the next minute's price"""
    out = []
    for g in G:
        for s in (1, -1):
            for j, m in enumerate(g["mins"][:-1]):
                if m["per"] != 4 or not ok(m["q"]): continue
                a = m["q"][1] if s == 1 else 1-m["q"][0]
                if not lo-1e-6 <= a <= hi+1e-6 or (leader and m["lead"]*s <= 0): continue
                x = take(g, g["mins"][j+1]["q"], s, lead=m["lead"], q=m["q"], q2=g["mins"][j+1]["q"], left=m["left"])
                if x: out.append(x)
                else: MISS.append((leader, m["q"], g["mins"][j+1]["q"], g["won"]==(s==1)))
                break
    return out
MISS = []
