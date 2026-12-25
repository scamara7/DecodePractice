from edge import lab
PROPS = ("PTS", "REB", "AST", "3PT", "PRA")

def quote(r, h, side):
    """(price before fee, all-in cost) or None. Skips quotes wider than 10 cents."""
    q = r["q"][h]
    c = lab.buy(q, side)
    if c is None or q[1] - q[0] > .1001:
        return None
    return (q[1] if side == "yes" else 1 - q[0]), c

def run(h, sides, lo, hi, keep=lambda r: True):
    out = []
    for r in lab.board("nba"):
        if not keep(r):
            continue
        for s in sides:
            x = quote(r, h, s)
            if x and lo - 1e-9 <= x[0] <= hi + 1e-9:
                out.append(lab.bet(r["day"], r["id"], x[1], r["won"] if s == "yes" else 1 - r["won"], price=x[0], ticker=r["ticker"], side=s, kind=r["kind"]))
    return out

def no_longshot(h, lo, hi, keep):
    """NO, chosen by what YES costs (its ask)."""
    out = []
    for r in lab.board("nba"):
        x = quote(r, h, "no") if keep(r) else None
        if x and lo - 1e-9 <= r["q"][h][1] <= hi + 1e-9:
            out.append(lab.bet(r["day"], r["id"], x[1], 1 - r["won"], price=x[0], ticker=r["ticker"], side="no", kind=r["kind"]))
    return out

prop = lambda r: r["kind"] in PROPS
LISTED = {
 "1": lambda: run(1, ("yes", "no"), .90, .97),
 "2": lambda: run(6, ("yes", "no"), .90, .97),
 "3": lambda: no_longshot(1, .03, .10, prop),
 "4": lambda: run(1, ("yes",), .85, .95, prop),
 "5": lambda: run(1, ("no",), .85, .97, lambda r: r["kind"] == "SPREAD" and r["strike"] >= 14.5),
 "6": lambda: run(1, ("yes", "no"), .85, .97, lambda r: r["kind"] in ("TOTAL", "TEAMTOTAL")),
 "7": lambda: run(1, ("yes",), .85, .99, lambda r: r["kind"] == "GAME"),
}
