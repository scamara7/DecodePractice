from rules import *
def nearest(rows, side):
    out = []
    for v in groups([r for r in rows if ok(r["q"][0], .35, .65)], lambda r: (r["id"], r["kind"], r["name"], r["home"])).values():
        out.append(mk(min(v, key=lambda r: abs(mid(r["q"][0]) - .5)), side))
    return out
def surge(B, side, lo=3, hi=1e9, kinds=PROPS):
    v = c.defaultdict(float); day = {}
    for r in B:
        if r["kind"] in PROPS and r["pid"]: v[r["pid"], r["id"]] += r["vol"]; day[r["id"]] = r["day"]
    past, hot = c.defaultdict(list), set()
    for (p, g), x in sorted(v.items(), key=lambda kv: day[kv[0][1]]):
        h = past[p]
        if len(h) >= 3 and sum(h) > 0 and lo <= x / (sum(h) / len(h)) < hi: hot.add((p, g))
        h.append(x)
    return nearest([r for r in B if r["kind"] in kinds and (r["pid"], r["id"]) in hot], side)
def unsure(B, side):
    return [mk(r, side) for r in B if ok(r["q"][0]) and r["q"][0][1] - r["q"][0][0] >= .05 - 1e-9]
def quiet(B, how):
    out = []
    for v in groups(pairs(B), lambda p: p[0]["day"]).values():
        if len(v) < 4: continue
        p = min(v, key=lambda p: p[0]["vol"] + p[1]["vol"])
        r = min(p, key=lambda r: mid(r["q"][0])) if how == "dog" else max(p, key=lambda r: mid(r["q"][0])) if how == "fav" else next(r for r in p if r["home"])
        if ok(r["q"][0], .1, .9): out.append(mk(r, "yes"))
    return out
