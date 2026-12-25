import collections as c, sys
from edge import lab
PROPS = ("PTS", "REB", "AST", "3PT", "PRA")

def ok(q, lo=.2, hi=.8):
    return bool(q) and 0 < q[0] < q[1] < 1 and q[1] - q[0] <= .1001 and lo <= sum(q) / 2 <= hi

def mid(q): return sum(q) / 2

def mk(r, side, h=0):
    k = lab.buy(r["q"][h], side)
    return None if k is None else lab.bet(r["day"], r["id"], k, r["won"] if side == "yes" else 1 - r["won"], r=r, side=side, h=h)

def no(rows, h=0): return [b for b in (mk(r, "no", h) for r in rows if ok(r["q"][h])) if b]

def groups(rows, key):
    g = c.defaultdict(list)
    for r in rows: g[key(r)].append(r)
    return g

def pairs(B): return [v for v in groups([r for r in B if r["kind"] == "GAME"], lambda r: r["id"]).values() if len(v) == 2]

def busiest(B):
    return no([max(v, key=lambda r: r["vol"]) for v in groups(B, lambda r: (r["id"], r["kind"])).values() if len(v) >= 3 and max(r["vol"] for r in v) > 0])
def ghost(B): return no([r for r in B if r["vol"] == 0])
def rounds(B): return no([r for r in B if r["kind"] in PROPS + ("TOTAL", "TEAMTOTAL") and r["strike"] is not None and abs((r["strike"] + .5) % 10) < 1e-6])
def doors(B):
    out = []
    for v in pairs(B):
        for a, b in (v, v[::-1]):
            if ok(a["q"][0]) and ok(b["q"][0]) and lab.buy(b["q"][0], "no") <= lab.buy(a["q"][0], "yes") - .01 + 1e-9: out.append(mk(b, "no"))
    return out
def penny(B): return [mk(r, "yes" if mid(r["q"][0]) >= .5 else "no") for r in B if ok(r["q"][0]) and r["q"][0][1] - r["q"][0][0] <= .0101]
def quoted(q): return bool(q) and 0 < q[0] < q[1] < 1
def latelist(B):
    out = []
    for r in B:
        if any(quoted(r["q"][h]) for h in (24, 12, 6)): continue
        h = 3 if quoted(r["q"][3]) else 1
        if ok(r["q"][h]): out.append(mk(r, "no", h))
    return out
def small(B, n):
    s = c.Counter(d for _, d in {(r["id"], r["day"]) for r in B})
    return no([r for r in B if r["kind"] not in ("GAME", "SPREAD") and s[r["day"]] <= n])
def cousin(B):
    mv = {(r["id"], r["home"]): mid(r["q"][1]) - mid(r["q"][6]) for r in B if r["kind"] == "GAME" and quoted(r["q"][6]) and quoted(r["q"][1])}
    out = []
    for r in B:
        m = mv.get((r["id"], r["home"])) if r["kind"] == "SPREAD" else None
        if m is not None and abs(m) >= .04 - 1e-9 and ok(r["q"][1]) and ok(r["q"][6], .01, .99) and abs(mid(r["q"][1]) - mid(r["q"][6])) <= .01 + 1e-9:
            out.append(mk(r, "yes" if m > 0 else "no", 1))
    return out
def darling(B):
    out = []
    for v in pairs(B):
        hi, lo = sorted(v, key=lambda r: -r["vol"])
        if hi["vol"] + lo["vol"] >= 1000 and hi["vol"] >= 3 * lo["vol"] and ok(lo["q"][0]): out.append(mk(lo, "yes"))
    return out
def human(B):
    out, ten = [], lambda x: abs(x * 10 - round(x * 10)) < 1e-6
    for r in B:
        q = r["q"][0]
        if ok(q) and ten(q[0]) != ten(q[1]): out.append(mk(r, "yes" if ten(q[1]) else "no"))
    return out

LISTED = [("Bet against the busiest market in each game", busiest), ("Bet NO where nobody has traded", ghost),
          ("Bet NO on round-number targets like 10+, 20+, 30+", rounds), ("Buy the team through the cheaper of its two doors", doors),
          ("Likelier side when the quote is a penny wide", penny), ("Bet NO on markets listed in the last few hours", latelist),
          ("Bet unders on nights with few games", None), ("Spread that hasn't caught up with the winner price", cousin),
          ("Bet against the team everyone is trading", darling), ("Take a price sitting on an exact 10-cent mark", human)]

def listed(lg):
    B, by = lab.board(lg), "kalshi" if lg == "nba" else "cfb-kalshi"
    for name, f in LISTED:
        yield f"{'NBA' if lg == 'nba' else 'College'}: {name}", (f(B) if f else small(B, 4 if lg == "nba" else 5)), by
