from edge import lab
JUICE = 110 / 210
G = lab.games()
def ok(g):  # four games have a spread pointing the opposite way to the moneyline
    s = g["spread"]
    return s is not None and not (s < -2 and g["p"] < .48 or s > 2 and g["p"] > .52)
def ml(g, side):
    m = g["margin"] if side == "home" else -g["margin"]
    return lab.bet(g["day"], g["id"], 1 / g["pays_" + side], m > 0)
def ats(g, side):
    if not ok(g): return None
    c = g["margin"] + g["spread"]
    if c == 0: return None
    return lab.bet(g["day"], g["id"], JUICE, (c > 0) == (side == "home"))
def tot(g, over):
    if not g["total"] or g["total"] < 150 or g["points"] == g["total"]: return None
    return lab.bet(g["day"], g["id"], JUICE, (g["points"] > g["total"]) == over)
OTHER = dict(home="away", away="home")
def off(g, s):  # full days off before this game; 0 = second night of a back-to-back
    r = g[s + "_rest"]; return None if r is None else r - 1
def b2b(g, s): return off(g, s) == 0
def rested(g, s, k): return off(g, s) is not None and off(g, s) >= k
def run(f):  # f(g, side) -> bet or None, side = the team we back
    return [b for g in G for s in ("home", "away") if (b := f(g, s))]
def fresh_ml(k): return run(lambda g, s: ml(g, s) if b2b(g, OTHER[s]) and rested(g, s, k) else None)
def fresh_ats(k): return run(lambda g, s: ats(g, s) if b2b(g, OTHER[s]) and rested(g, s, k) else None)
def home_rest(k): return run(lambda g, s: ml(g, s) if s == "home" and rested(g, s, k) else None)
LISTED = {
 "Fade a back-to-back team vs a rested team, to win": lambda: fresh_ml(2),
 "Fade a back-to-back team vs a rested team, on the spread": lambda: fresh_ats(2),
 "Fade a team playing its third game in four nights, spread": lambda: run(lambda g, s: ats(g, s) if g[OTHER[s] + "_in4"] >= 3 and g[s + "_in4"] < 3 else None),
 "Back a home team with 3 or more days off, to win": lambda: home_rest(3),
 "Fade tired road teams in Denver or Utah, spread": lambda: run(lambda g, s: ats(g, s) if s == "home" and g["home"] in ("DEN", "UTA") and not g["neutral"] and b2b(g, "away") else None),
 "Under when both teams played last night": lambda: [b for g in G if b2b(g, "home") and b2b(g, "away") and (b := tot(g, False))],
 "Underdog to win when the favorite played last night": lambda: run(lambda g, s: ml(g, s) if b2b(g, OTHER[s]) and (g["p"] if s == "home" else 1 - g["p"]) < .5 else None),
}
VAR = {
 "1 ml, 1+ full day off": lambda: fresh_ml(1), "2 ats, 1+ full day off": lambda: fresh_ats(1), "4 home, 2+ full days off": lambda: home_rest(2),
 "3 incl both tired (both sides)": lambda: run(lambda g, s: ats(g, s) if g[OTHER[s] + "_in4"] >= 3 else None),
}
