from edge import lab

def path(r):
    """The minutes, with the tip itself (0-0, last quote before it) in front."""
    m = r["mins"]
    return [dict(m[0], min=0.0, t=m[0]["t"] - 60, q=r["pre"], lead=0, points=0, left=48.0, per=1)] + m

mid = lambda x: (x["q"][0] + x["q"][1]) / 2

def run(k, n, against=True, extra=None):
    """Lead changed by n+ over the last k rows. Returns the side to buy, or None."""
    def f(r, M, j):
        if j < k: return None
        d = M[j]["lead"] - M[j - k]["lead"]
        if abs(d) < n or (extra and not extra(r, M, j, k, d)): return None
        return ("no" if d > 0 else "yes") if against else ("yes" if d > 0 else "no")
    return f

def move(k, c, against=True, quiet=None):
    def f(r, M, j):
        if j < k: return None
        d = mid(M[j]) - mid(M[j - k])
        if abs(d) < c - 1e-9 or (quiet is not None and abs(M[j]["lead"] - M[j - k]["lead"]) > quiet): return None
        return ("no" if d > 0 else "yes") if against else ("yes" if d > 0 else "no")
    return f

def lost_lead(k, n, against=True):
    def ex(r, M, j, k, d):
        a, b = M[j - k]["lead"], M[j]["lead"]
        return (a > 0 and b <= 0) or (a < 0 and b >= 0)
    return run(k, n, against, ex)

def bets(f, most=3, apart=20, hold=None, games=None):
    out = []
    for r in games or lab.live():
        M, last, got = path(r), -1e9, 0
        for j in range(len(M) - 1):
            if got >= most: break
            if M[j]["t"] - last < apart * 60: continue
            s = f(r, M, j)
            if not s: continue
            q = M[j + 1]["q"]                       # act one minute after seeing it
            if q[1] - q[0] > .10 + 1e-9: continue
            c = lab.buy(q, s)
            if c is None: continue
            w = r["won"] if s == "yes" else 1 - r["won"]
            if hold and j + 1 + hold < len(M):
                w = lab.sell(M[j + 1 + hold]["q"], s) or 0.0
            out.append(lab.bet(r["day"], r["id"], c, w, j=j, side=s, left=M[j]["left"], lead=M[j]["lead"], q=q))
            last, got = M[j]["t"], got + 1
    return out

LISTED = [("8+ run in 3 min, buy outscored", run(3, 8)), ("10+ in 4, buy outscored", run(4, 10)), ("12+ in 5, buy outscored", run(5, 12)),
 ("8+ in 3, buy hot", run(3, 8, False)), ("10+ in 4, buy hot", run(4, 10, False)), ("12+ in 5, buy hot", run(5, 12, False)),
 ("price 10c in 3, against", move(3, .10)), ("price 10c in 3, with", move(3, .10, False)), ("price 10c, lead<=4, with", move(3, .10, False, 4)),
 ("10+ run erases lead, buy loser of lead", lost_lead(4, 10))]

def fav60(r, M, j, k, d):
    """The team that got outscored was 60%+ to win before the tip (middle of the last quote)."""
    p = mid(M[0])
    return (1 - p if d > 0 else p) >= .6

def first_half(r, M, j, k, d):
    return M[j]["left"] >= 24

OWN = [("own hot 1st half", run(3, 8, False, first_half), None), ("own outscored fav", run(3, 8, True, fav60), None), ("own flip 20", run(4, 10), 20)]
