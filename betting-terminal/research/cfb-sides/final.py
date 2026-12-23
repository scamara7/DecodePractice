import json, sys
from base import *

OWN = [
    ("Fade a team coming off a win by 21 or more", "ats", lambda r: r["olast"] is not None and r["olast"] >= 21 and r["orest"] <= 10),
    ("Big underdogs in low-scoring games", "ats", lambda r: r["sp"] >= 7 and r["total"] is not None and r["total"] <= 48),
    ("Favorites of 85% or more to win", "real", lambda r: r["p"] >= .85),
]


def run():
    out = []
    for n, k, q in LISTED + OWN:
        rs = [r for r in R if q(r)]
        s = score(ats(rs) if k == "ats" else win(rs, k == "real"))
        out.append(dict(name=n, **{x: s[x] for x in ("all", "early", "late")}))
    return out


if __name__ == "__main__":
    print(json.dumps(run(), indent=1))
