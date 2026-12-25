"""College sides: every game as two team rows with last result, days of rest, and both win-price estimates."""
from edge import espn, lab

VIG, ATS = 1.045, 0.5238


def real_price(p):
    """lab's no-vig chance came from the power method, so undo that same method at a 4.5% hold."""
    lo, hi = 0.5, 1.0
    for _ in range(60):
        x = (lo + hi) / 2
        lo, hi = (x, hi) if p ** x + (1 - p) ** x > VIG else (lo, x)
    return p ** x


def rows():
    prev, last = {}, {}
    for s in (2025, 2026):
        last.clear()
        for g in sorted(espn.season_games("cfb", s), key=lambda g: g["start"]):
            if not g["done"] or g["home"]["score"] is None:
                continue
            m = g["home"]["score"] - g["away"]["score"]
            for side, sg in (("home", 1), ("away", -1)):
                t = g[side]["id"]
                prev[g["id"], side] = last.get(t)
                last[t] = (g["start"], m * sg)
    out = []
    for r in lab.cfb():
        for side, opp, sg in (("home", "away", 1), ("away", "home", -1)):
            a, b = prev[r["id"], side], prev[r["id"], opp]
            out.append(dict(id=r["id"], day=r["day"], start=r["start"], team=r[side], opp=r[opp], home=side == "home", neutral=r["neutral"], post=r["post"],
                            rank=r[f"{side}_rank"], orank=r[f"{opp}_rank"], sp=r["spread"] * sg, m=r["margin"] * sg,
                            p=r["p"] if sg == 1 else 1 - r["p"], total=r["total"],
                            rest=round((r["start"] - a[0]) / 86400) if a else None, last=a[1] if a else None,
                            orest=round((r["start"] - b[0]) / 86400) if b else None, olast=b[1] if b else None))
    return out


def ats(rs):
    return [lab.bet(r["day"], r["id"], ATS, r["m"] + r["sp"] > 0) for r in rs if r["m"] + r["sp"] != 0]


def win(rs, real=False):
    return [lab.bet(r["day"], r["id"], real_price(r["p"]) if real else min(r["p"] * VIG, .999), r["m"] > 0) for r in rs]


def score(b):
    return lab.score(b, by="cfb")


R = rows()
ranked = lambda x: x is not None
dog = lambda r: r["p"] < .5
bye = lambda r: r["rest"] is not None and r["orest"] is not None and 12 <= r["rest"] <= 17 and r["orest"] <= 10
LISTED = [
    ("Every underdog to win", "win", dog),
    ("Home underdogs to win", "win", lambda r: dog(r) and r["home"] and not r["neutral"]),
    ("Underdogs getting 3 to 7 points", "ats", lambda r: 3 <= r["sp"] <= 7),
    ("Bet against favorites of 21 or more", "ats", lambda r: r["sp"] >= 21),
    ("Road favorites on the spread", "ats", lambda r: r["sp"] < 0 and not r["home"] and not r["neutral"]),
    ("Ranked favorites against unranked teams", "ats", lambda r: r["sp"] < 0 and ranked(r["rank"]) and not ranked(r["orank"])),
    ("Unranked home underdogs against ranked teams, with the points", "ats", lambda r: r["sp"] > 0 and r["home"] and not r["neutral"] and not ranked(r["rank"]) and ranked(r["orank"])),
    ("Unranked home underdogs against ranked teams, to win", "win", lambda r: dog(r) and r["home"] and not r["neutral"] and not ranked(r["rank"]) and ranked(r["orank"])),
    ("Teams that lost last week by 21 or more", "ats", lambda r: r["last"] is not None and r["last"] <= -21 and r["rest"] <= 10),
    ("Teams with an extra week of rest", "ats", bye),
]
