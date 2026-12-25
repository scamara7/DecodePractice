"""Kalshi against Polymarket. Shared rules for final.py and explore.py."""
from edge import config, espn, lab
START = {g["id"]: g["start"] for g in espn.season_games("nba", config.LEAGUES["nba"]["season"])}
E = 1e-6
P = lab.poly("nba")
late_min = lambda r: int(START[r["id"]]) % 3600 // 60          # Kalshi's stored quote is this many minutes older than the moment asked for
ok = lambda q: bool(q) and 0 < q[0] < q[1] < 1 and q[1] - q[0] <= .10 + E
mid = lambda q: (q[0] + q[1]) / 2

def gap(r, h, c):
    q, p = r["q"][h], r["poly"][h]
    if not ok(q) or p is None: return None
    return "yes" if q[1] <= p - c + E else "no" if q[0] >= p + c - E else None

def feegap(r, h, c):
    q, p = r["q"][h], r["poly"][h]
    if not ok(q) or p is None: return None
    y, n = lab.buy(q, "yes"), lab.buy(q, "no")
    return "yes" if y and y <= p - c + E else "no" if n and n <= 1 - p - c + E else None

def moved(r, who):
    a, b, p, s = r["q"][6], r["q"][1], r["poly"][6], r["poly"][1]
    if not ok(a) or not ok(b) or p is None or s is None: return None
    k, m = mid(b) - mid(a), s - p
    if who == "kalshi": return ("no" if k > 0 else "yes") if abs(k) >= .03 - E and abs(m) < .01 - E else None
    return ("yes" if m > 0 else "no") if abs(m) >= .03 - E and abs(k) < .01 - E else None

def run(pick, hours, keep=lambda r: True, pay_next=False):
    """First of `hours` at which pick(r, h) names a side; one bet per market. Kalshi lists a moneyline twice (once per team): same bet, so keep the cheaper."""
    out = {}
    for r in P:
        if not keep(r): continue
        for h in hours:
            s = pick(r, h)
            if not s: continue
            ph = lab.HOURS[lab.HOURS.index(h) + 1] if pay_next else h
            c = lab.buy(r["q"][ph], s) if ok(r["q"][ph]) else None
            if c:
                k = (r["id"], (s == "yes") == r["home"]) if r["kind"] == "GAME" else r["ticker"]
                b = lab.bet(r["day"], r["id"], c, r["won"] if s == "yes" else 1 - r["won"], h=h, side=s, r=r)
                if k not in out or h > out[k]["h"] or h == out[k]["h"] and c < out[k]["cost"]: out[k] = b
            break
    return list(out.values())
