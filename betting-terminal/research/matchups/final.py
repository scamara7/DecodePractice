"""PYTHONPATH=. python3 final.py   (from betting-terminal). Prints every theory at both prices."""
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from base import *
pj = {(p["id"], p["pid"]): p for p in P}
T = lambda r: r["stat"] == "REB" and (r["id"], r["pid"]) in TOPREB
OWN = [("Inside big man rebounds over when the total is low", "over", lambda r: T(r) and lo("REB")(r) and pj[r["id"], r["pid"]]["proj"]["3PT"] < 1),
       ("Top rebounder over vs five worst rebounding defenses", "over", lambda r: T(r) and most("REB", "REB")(r)),
       ("Assists under vs defenses that choke passing", "under", least("xAST", "AST"))]
out = []
for n, side, t in LISTED + OWN:
    for R, tag in ((DK, "DraftKings"), (KX, "Kalshi")):
        s = lab.score(make(R, side, t)); out.append({"name": f"{n} ({tag})", "all": s["all"], "early": s["early"], "late": s["late"]})
print(json.dumps(out))
