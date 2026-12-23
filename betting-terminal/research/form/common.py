from edge import lab
def rows():
    """One row per team per game: how it came in, its price, its spread."""
    met, out = {}, []
    for g in lab.games():
        k = (g["season"],) + tuple(sorted((g["home"], g["away"])))
        past = met.setdefault(k, [])
        for s, o, sg in (("home", "away", 1), ("away", "home", -1)):
            rec = [(h["start"], h["margin"] * (1 if h["home"] == g[s] else -1)) for h in past]
            out.append(dict(g=g, day=g["day"], id=g["id"], team=g[s], home=s == "home", last=g[s + "_last"], streak=g[s + "_streak"], rest=g[s + "_rest"],
                            olast=g[o + "_last"], ostreak=g[o + "_streak"], played=g[s + "_played"], wins=g[s + "_wins"], playoffs=g["playoffs"], pays=g["pays_" + s],
                            p=g["p"] if sg == 1 else 1 - g["p"], m=sg * g["margin"], sp=None if g["spread"] is None else sg * g["spread"],
                            meet=[m for t, m in rec if g["start"] - t <= 30 * 86400]))
        past.append(g)
    return out
def ml(rs): return [lab.bet(r["day"], r["id"], 1 / r["pays"], r["m"] > 0) for r in rs]
def ats(rs): return [lab.bet(r["day"], r["id"], .5238, r["m"] + r["sp"] > 0) for r in rs if r["sp"] is not None and r["m"] + r["sp"] != 0]
