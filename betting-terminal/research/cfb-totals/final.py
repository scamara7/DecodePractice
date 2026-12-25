"""College football totals at DraftKings' close, -110. Prints name, all, early (2025), late (2026) for every theory."""
import datetime as dt, json, sys
from pathlib import Path
from zoneinfo import ZoneInfo
sys.path.insert(0, str(Path(__file__).parent))
from base import G, bets, lab, last3, rate
ET = ZoneInfo("America/New_York")
hour = lambda g: dt.datetime.fromtimestamp(g["start"], ET).hour
L3, R = last3(), rate(8, 4)       # ridge 8, four games played: lowest miss on 2025 totals
u = lambda f: (lambda g: "under" if f(g) else None)
o = lambda f: (lambda g: "over" if f(g) else None)
def model(g):
    d = R[g["id"]] - g["total"] if g["id"] in R else 0
    return "over" if d >= 5 else "under" if d <= -5 else None
T = {
 "Bet every under": u(lambda g: True),
 "Under when the total is 60 or more": u(lambda g: g["total"] >= 60),
 "Over when the total is 42 or less": o(lambda g: g["total"] <= 42),
 "Unders in November": u(lambda g: g["day"][5:7] == "11"),
 "Overs in September": o(lambda g: g["day"][5:7] == "09"),
 "Under when both teams are ranked": u(lambda g: g["home_rank"] and g["away_rank"]),
 "Under when the spread is 21 or more": u(lambda g: abs(g["spread"]) >= 21),
 "Over when both teams' last 3 games ran 8+ above the total": o(lambda g: g["id"] in L3 and min(L3[g["id"]]) >= g["total"] + 8),
 "Our own scoring rating disagrees with the total by 5+": model,
 "Under at neutral sites": u(lambda g: g["neutral"]),
 "Under in early kickoffs (before 2 pm Eastern)": u(lambda g: hour(g) < 14),
 "Under when the total is 45 or less": u(lambda g: g["total"] <= 45),
}
if __name__ == "__main__":
    print(json.dumps([dict(name=k, **{x: y for x, y in lab.score(bets(f), "cfb").items() if x != "cut"}) for k, f in T.items()], indent=1))
