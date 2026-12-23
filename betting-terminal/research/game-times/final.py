"""Clock and schedule theories. Prints JSON: name, all, early, late for each theory. Run with PYTHONPATH=. from betting-terminal."""
import json, os, sys, time
os.environ["TZ"] = "EST5EDT,M3.2.0,M11.1.0"; time.tzset()          # US Eastern (no tz database on this machine)
from collections import Counter
from edge import lab, espn, dogdata

EAST_TZ = set("ATL BOS BKN CHA CLE DET IND MIA NYK ORL PHI TOR WAS".split())
EAST_CONF = EAST_TZ | {"CHI", "MIL"}
CENTRAL = set("CHI MIL MIN MEM NOP OKC DAL HOU SAS".split())
WEST = set("LAL LAC GSW SAC POR".split())
PACIFIC = WEST
OFF = {**{t: 0 for t in EAST_TZ}, **{t: -1 for t in CENTRAL}, **{t: -2 for t in ("DEN", "UTA", "PHX")}, **{t: -3 for t in WEST}}
C = 110 / 210

venue = {g["id"]: g["venue"] for s in dogdata.SEASONS for g in espn.season_games("nba", s)}
G = lab.games()
night = Counter(g["day"] for g in G)
last, season = {}, None
for g in G:
    if g["season"] != season: last, season = {}, g["season"]
    t = time.localtime(g["start"])
    g["et"], g["dow"], g["night"], g["venue"] = t.tm_hour + t.tm_min / 60, t.tm_wday, night[g["day"]], venue[g["id"]]
    g["local"] = g["et"] + OFF[g["home"]]
    g["ph"], g["pa"] = last.get(g["home"]), last.get(g["away"])
    last[g["home"]] = last[g["away"]] = g

def spread(g, side):
    if g["spread"] is None or (g["spread"] < -2 and g["p"] < .45) or (g["spread"] > 2 and g["p"] > .55): return None   # four broken lines
    m = (g["margin"] + g["spread"]) * (1 if side == "home" else -1)
    return None if m == 0 else lab.bet(g["day"], g["id"], C, m > 0)
def total(g, side):
    if g["total"] is None or g["total"] < 150: return None                                                       # one broken total
    m = (g["points"] - g["total"]) * (1 if side == "over" else -1)
    return None if m == 0 else lab.bet(g["day"], g["id"], C, m > 0)
def ml(g, side):
    return lab.bet(g["day"], g["id"], 1 / g["pays_" + side], (g["margin"] > 0) == (side == "home"))
def run(f): return [b for b in map(f, G) if b]

dog = lambda g: "home" if g["p"] < .5 else "away"
other = {"home": "away", "away": "home"}
def west_noon(g):
    h, a = g["home"] in WEST, g["away"] in WEST
    return spread(g, "away" if h else "home") if h != a and 12 <= g["et"] <= 14 else None
def rematch(g, bet=spread, po=False):
    x = g["ph"]
    if not x or x is not g["pa"] or x["venue"] != g["venue"] or g["playoffs"] != po: return None
    loser = x["home"] if x["margin"] < 0 else x["away"]
    return bet(g, "home" if g["home"] == loser else "away")

LISTED = {
 "Unders in games starting before 4pm Eastern": lambda g: total(g, "under") if g["et"] < 16 else None,
 "East road teams at 10pm Eastern or later, with the points": lambda g: spread(g, "away") if g["et"] >= 22 and g["away"] in EAST_TZ else None,
 "Overs on nights with 12 or more games": lambda g: total(g, "over") if g["night"] >= 12 else None,
 "Underdogs to win on nights with 3 games or fewer": lambda g: ml(g, dog(g)) if g["night"] <= 3 and g["p"] != .5 else None,
 "Home teams to win on Sundays": lambda g: ml(g, "home") if g["dow"] == 6 else None,
 "Against West coast teams playing at noon to 2pm Eastern": west_noon,
 "Back the loser in the rematch at the same arena": rematch,
}
CHECKS = {   # other fair readings of the listed theories; not reported as separate theories
 "2 with Eastern Conference": lambda g: spread(g, "away") if g["et"] >= 22 and g["away"] in EAST_CONF else None,
 "4 dogs spread": lambda g: spread(g, dog(g)) if g["night"] <= 3 and g["p"] != .5 else None,
 "5 home sunday spread": lambda g: spread(g, "home") if g["dow"] == 6 else None,
 "4 regular only": lambda g: ml(g, dog(g)) if g["night"] <= 3 and g["p"] != .5 and not g["playoffs"] else None,
 "7 loser ml": lambda g: rematch(g, ml),
 "7 playoffs": lambda g: rematch(g, spread, True),
}
def slept(g, side):   # hours between tip-offs
    x = g["p" + side[0]]
    return (g["start"] - x["start"]) / 3600 if x else 999
def tz(g): return OFF[g["home"]] - OFF[g["away"]]
IDEAS = {
 "late 10pm unders": lambda g: total(g, "under") if g["et"] >= 22 else None,
 "local start before 2pm: road": lambda g: spread(g, "away") if g["local"] < 14 else None,
 "local start before 2pm: dog": lambda g: spread(g, dog(g)) if g["local"] < 14 else None,
 "Pacific team in Eastern city, 7pm+ : back road": lambda g: spread(g, "away") if g["away"] in WEST and g["home"] in EAST_TZ and g["et"] >= 19 else None,
 "short turnaround <23h, opp not: fade": lambda g: (lambda h, a: spread(g, "away" if h else "home") if h != a else None)(slept(g, "home") < 23, slept(g, "away") < 23),
 "single game night: under": lambda g: total(g, "under") if g["night"] == 1 else None,
 "single game night reg season: home": lambda g: spread(g, "home") if g["night"] <= 2 and not g["playoffs"] else None,
 "rematch same arena: under": lambda g: total(g, "under") if rematch(g) else None,
 "road team crossed 2+ zones east since last game": lambda g: spread(g, "home") if g["pa"] and not g["playoffs"] and OFF[g["home"]] - OFF[g["pa"]["home"]] >= 2 else None,
 "both teams played matinee before 4 on sunday over": lambda g: total(g, "over") if g["et"] < 16 and g["dow"] == 6 else None,
}
IDEAS["short turnaround: back the tired team"] = lambda g: (lambda h, a: spread(g, "home" if h else "away") if h != a else None)(slept(g, "home") < 23, slept(g, "away") < 23)
OWN = {   # the three picked on the early seasons only
 "Pacific road teams in Eastern cities, 7pm or later, with the points": "Pacific team in Eastern city, 7pm+ : back road",
 "Home teams with the points on 1 or 2 game nights, regular season": "single game night reg season: home",
 "Back the team on under 23 hours between tip-offs, with the points": "short turnaround: back the tired team",
}
if __name__ == "__main__":
    if "scan" in sys.argv:
        for k, f in LISTED.items(): print(k, *[f"\n   {a} {b}" for a, b in lab.score(run(f), "seasons").items()])
        for k, f in CHECKS.items(): print("CHECK", k, *[f"\n   {a} {b}" for a, b in lab.score(run(f), "seasons").items()])
        for k, f in IDEAS.items(): print("IDEA early only", k, lab.score(run(f), "seasons")["early"])
    else:
        print(json.dumps([dict(name=k, **{a: b for a, b in lab.score(run(f), "seasons").items() if a != "cut"}) for k, f in {**LISTED, **{k: IDEAS[v] for k, v in OWN.items()}}.items()], indent=1))
