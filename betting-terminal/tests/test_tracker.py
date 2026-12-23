"""The bet tracker, the underdog-and-star builds, and the lab that scores theories."""
import json
import random
import shutil
import subprocess
import time

import numpy as np
import pytest

from edge import combo, config, dogtest, engine, lab, ladder, store, tracker
from edge.pricing import unit_fee

MS = 1_797_000_000_000


def bet(**k):
    return dict(dict(id="bet-0001", what="Memphis to win", stake=100, pays=2.5, at=MS), **k)


@pytest.fixture
def desk(tmp_path, monkeypatch):
    monkeypatch.setattr(store, "DB", tmp_path / "t.db")


def node(code):
    if not shutil.which("node"):
        pytest.skip("node isn't installed")
    r = subprocess.run(["node", "-e", f"const B=require({json.dumps(str(config.ROOT / 'web/bets.js'))});{code}"], capture_output=True, text=True, timeout=30)
    assert r.returncode == 0, r.stderr
    return json.loads(r.stdout)


# ---------------------------------------------------------------- tracker


def test_bet_returns():
    assert tracker.clean(bet(status="won", done=MS))["back"] == 250
    assert tracker.clean(bet(status="lost", done=MS))["back"] == 0
    assert tracker.clean(bet(status="void", done=MS))["back"] == 100
    assert tracker.clean(bet(status="cashed", back=140, done=MS))["back"] == 140
    o = tracker.clean(bet(status="open", done=MS, back=99))
    assert o["back"] is None and o["done"] is None


def test_bad_bets_are_refused():
    for k in (dict(stake=0), dict(stake=-5), dict(stake="100"), dict(stake=float("nan")), dict(stake=True), dict(pays=1), dict(pays=None), dict(what="  "), dict(id="x"),
              dict(id="a/b/c/d/e"), dict(p=1.2), dict(at=5), dict(status="cashed"), dict(status="cashed", back=-1)):
        with pytest.raises(ValueError):
            tracker.clean(bet(**k))
    odd = tracker.clean(bet(type="nope", status="nope", legs=[dict(ticker="<b>", side="yes"), dict(ticker="KXNBAGAME-1", side="maybe"), "x", dict(ticker="KXNBAGAME-1", side="no")]))
    assert odd["type"] == "other" and odd["status"] == "open" and [x["side"] for x in odd["legs"]] == ["no"]


def test_grading():
    legs = [dict(ticker="AAAA", side="yes"), dict(ticker="BBBB", side="no")]
    g = lambda **v: tracker.grade(tracker.clean(bet(legs=legs)), v.get)
    assert g()["status"] == "open"
    assert g(AAAA=1.0)["status"] == "open" and g(AAAA=1.0)["legs"][0]["won"] == 1
    assert g(AAAA=0.0)["status"] == "lost"                       # one miss is enough
    assert g(BBBB=1.0)["status"] == "lost"
    assert g(AAAA=1.0, BBBB=0.0)["status"] == "won"
    assert g(AAAA=1.0, BBBB=.4)["status"] == "open"              # a voided leg is left for the person to decide


def test_settling_keeps_the_closing_chance(desk):
    legs = [dict(ticker="AAAA", side="yes")]
    soon = time.time() + 600
    tracker.save([bet(legs=legs, start=soon), bet(id="bet-0002", what="By hand")])
    tracker.settle({}, lambda b: .52)
    assert tracker.every()[1]["close"] == .52 or tracker.every()[0]["close"] == .52
    done = tracker.settle({"AAAA": 1.0}, lambda b: .9)
    assert [b["id"] for b in done] == ["bet-0001"] and done[0]["back"] == 250 and done[0]["close"] == .52
    assert {b["id"]: b["status"] for b in tracker.every()} == {"bet-0001": "won", "bet-0002": "open"}
    tracker.save([bet(stake=50)])
    assert len(tracker.every()) == 2                             # same id replaces, never duplicates
    with pytest.raises(ValueError):
        tracker.save([bet(id="bet-0003"), bet(id="bet-0004", stake=0)])
    assert len(tracker.every()) == 2                             # all or nothing
    tracker.remove("bet-0001")
    assert [b["id"] for b in tracker.every()] == ["bet-0002"]


def test_bets_over_the_api(desk):
    from fastapi.testclient import TestClient
    from edge.server import app
    c = TestClient(app, base_url=f"http://127.0.0.1:{config.PORT}")
    assert c.get("/api/bets").json() == []
    assert c.post("/api/bets", json={"bets": [bet()]}).json()[0]["what"] == "Memphis to win"
    assert len(c.get("/api/bets").json()) == 1
    assert c.post("/api/bets", json={"bets": []}).status_code == 400
    r = c.post("/api/bets", json={"bets": [bet(stake=0)]})
    assert r.status_code == 400 and "stake" in r.json()["detail"]
    assert c.post("/api/bets", json={"bets": [bet()]}, headers={"origin": "https://evil.example"}).status_code == 403
    c.post("/api/bets/delete", json={"id": "bet-0001"})
    assert c.get("/api/bets").json() == []


# ---------------------------------------------------------------- the page does the same math


def test_page_and_terminal_agree_on_every_bet():
    rng, rows = random.Random(4), []
    for i in range(300):
        b = bet(id=f"bet-{i:05}", stake=round(rng.uniform(.01, 5000), 2), pays=round(rng.uniform(1.01, 60), 4), type=rng.choice(["dog", "combo", "single", "??"]),
                status=rng.choice(["open", "won", "lost", "void", "cashed", "?"]), back=round(rng.uniform(0, 900), 2), done=MS + i, ladder=rng.random() < .3, note=" a  b ",
                p=rng.choice([None, "", .25]), legs=[dict(ticker="KXNBAGAME-26DEC23CLEWAS-WAS", side="yes", label="Washington", won=rng.choice([None, 0, 1, .5, 7]))])
        rows.append(b)
    js = node(f"console.log(JSON.stringify({json.dumps(rows)}.map(b=>B.clean(b))))")
    for a, b in zip(js, rows):
        c = tracker.clean(b)
        assert a.pop("back") == pytest.approx(c.pop("back"), abs=.011)
        assert a == c


def test_page_follows_the_same_ladder():
    rng, runs = random.Random(9), []
    for _ in range(400):
        res = []
        for _ in range(rng.randint(0, 14)):
            s = ladder.next_step(res)
            if s["step"] in ("out", "done"):
                break
            res.append((s["stake"], round(s["stake"] * s["payout"], 2) if rng.random() < .55 else s["stake"] if rng.random() < .1 else 0.0))
        runs.append(res)
    for a, r in zip(node(f"console.log(JSON.stringify({json.dumps(runs)}.map(r=>B.step(r))))"), runs):
        b = ladder.next_step(r)
        assert a["step"] == b["step"], r
        assert a["balance"] == pytest.approx(b["balance"], abs=.02) and a["stake"] == pytest.approx(b["stake"] or 0, abs=.02)
        assert (a["target"] or 0) == (b["target"] or 0)


def test_reading_odds():
    got = node('console.log(JSON.stringify(["+900","900","-110","−110","10x","10"," 9¢","9c","+50","1","abc","","$5","1,200"].map(B.odds)))')
    nine = 1 / (.09 + unit_fee(.09))
    want = [10, 10, 1 + 100 / 110, 1 + 100 / 110, 10, 10, nine, nine, None, None, None, None, None, 13]
    assert [g if g is None else round(g, 6) for g in got] == [w if w is None else round(w, 6) for w in want]


def test_tracker_totals():
    rows = [bet(id="bet-aaa1", status="won", done=MS, p=.5), bet(id="bet-aaa2", status="lost", done=MS, p=.4, close=.5), bet(id="bet-aaa3", status="void", done=MS),
            bet(id="bet-aaa4", status="cashed", back=130, done=MS, p=.4), bet(id="bet-aaa5", ladder=True)]
    t = node(f"const r={json.dumps(rows)}.map(b=>B.clean(b));console.log(JSON.stringify([B.totals(r),B.ladder(r)]))")
    t, L = t
    assert (t["n"], t["won"], t["lost"], t["void"], t["cashed"], t["open"]) == (3, 1, 1, 1, 1, 1)
    assert t["profit"] == pytest.approx(150 - 100 + 30) and t["roi"] == pytest.approx(80 / 300) and t["risk"] == 100
    assert t["known"] == 2 and t["wins"] == pytest.approx(.9) and t["hits"] == 1 and t["clv"] == pytest.approx(.25)
    assert L["used"] and L["open"]["id"] == "bet-aaa5" and L["balance"] == 1000


# ---------------------------------------------------------------- underdogs and their stars


def test_roles_change_the_link():
    r = combo.rank({"a": 25, "b": 18, "c": 12, "d": 9}, True)
    assert r == {"a": "dog 1", "b": "dog 2", "c": "dog 2", "d": "dog 3"}
    t = {"team wins|PTS|dog 1": dict(r=.24), "team wins|PTS|fav 1": dict(r=.08), "team margin|PTS": dict(r=.13)}
    win = dict(var="margin", game="g", home=True, over=True, p=.3, win=True)
    star = lambda role, home=True: dict(var="stat", game="g", home=home, over=True, p=.5, stat="PTS", player="x", **({"role": role} if role else {}))
    m = lambda x: combo.matrix([win, x], t)[0, 1]
    assert m(star("dog 1")) == .24 and m(star("fav 1")) == .08
    assert m(star("dog 1", home=False)) == -.24                  # he's on the other team
    assert m(star("dog 3")) == .13 and m(star(None)) == .13      # not measured: falls back to all players
    assert combo.price([win, star("dog 1")], t)["lift"] > combo.price([win, star("fav 1")], t)["lift"] > 1


def test_link_math():
    a, b = np.array([.4, -.2, 1.0]), np.array([0.0, .7, -.5])
    c = lambda x: np.array([dogtest.N.cdf(-v) for v in x])
    assert dogtest.both_over(a, b, 0.0) == pytest.approx(c(a) * c(b))
    assert dogtest.both_over(np.zeros(1), np.zeros(1), .5)[0] == pytest.approx(1 / 3, abs=1e-6)      # known exactly: 1/4 + asin(r)/2π
    rng = np.random.default_rng(1)
    z = rng.multivariate_normal([0, 0], [[1, .25], [.25, 1]], 9000)
    p = np.clip(rng.uniform(.15, .5, 9000), .02, .98)
    f = dogtest.fit(z[:, 0] > np.array([-dogtest.N.inv_cdf(v) for v in p]), p, z[:, 1])
    assert f["r"] == pytest.approx(.25, abs=.03)


def _game(star=25, second=18, win=.3):
    quote = lambda t, p: dict(ticker=t, bid=p - .01, ask=p + .01)
    leg = lambda k, p, **x: dict(dict(ticker=k, p=p, over=True, league="nba", game="g", strike=0), **x)
    legs = [leg("KXNBAGAME-X-MEM", win, var="margin", home=True, win=True, label="Memphis to win", fav=-1.0),
            leg("KXNBAGAME-X-DEN", 1 - win, var="margin", home=False, win=True, label="Denver to win", fav=-1.0)]
    for who, line, home in (("JA", star, True), ("JJJ", second, True), ("JOKIC", 28, False), ("MURRAY", 20, False)):
        for k in (15, 20, 25, 30):
            p = float(dogtest.N.cdf((line - k + .5) / 7))
            if .03 < p < .97:
                legs.append(leg(f"KXNBAPTS-X-{who}-{k}", p, var="stat", stat="PTS", home=home, player=who, strike=k - .5, group=who, label=f"{who} {k}+ points"))
    return dict(id="g", league="nba", name="Denver at Memphis", start=4e9, legs=legs, points=engine.roles(legs, win))


def test_dog_plays_need_an_underdog_with_a_clear_star(monkeypatch):
    plays = lambda g: (monkeypatch.setattr(engine, "combo_games", lambda: [g]), engine.dog_plays())[1]
    got = plays(_game())
    assert len(got) == 1 and got[0]["team"] == "Memphis" and got[0]["player"] == "JA"        # Denver's star doesn't count: they're favored
    for o in got[0]["opts"]:
        assert o["alone"] < o["p"] < .3 and o["need"]["pays"] == pytest.approx(1.15 / o["p"], rel=.01)
        assert o["legs"][0]["ticker"].startswith("KXNBAGAME") and o["legs"][1]["ticker"].startswith("KXNBAPTS")
    assert not plays(_game(star=20, second=19))                  # nobody stands out
    assert plays(_game(win=.7)) and plays(_game(win=.7))[0]["team"] == "Denver"


# ---------------------------------------------------------------- the lab


def test_lab_scores_honestly():
    assert lab.buy([.40, .42]) == pytest.approx(.42 + unit_fee(.42)) and lab.buy([.40, .42], "no") == pytest.approx(.60 + unit_fee(.60))
    assert lab.buy(None) is None and lab.buy([0, .5]) is None and lab.buy([.5, 1.0]) is None
    rng = np.random.default_rng(3)
    fair = [lab.bet(f"2026-11-{1 + i % 28:02}", str(i), .4, rng.random() < .4) for i in range(4000)]
    s = lab.score(fair, "2026-11-15")
    assert s["all"]["lo"] < 0 < s["all"]["hi"] and s["early"]["n"] + s["late"]["n"] == 4000
    good = lab.score([dict(b, won=float(rng.random() < .5)) for b in fair], "2026-11-15")
    assert good["all"]["p"] < .001 and good["early"]["roi"] > .1 and good["late"]["roi"] > .1
    twins = lab.score([b for b in fair for _ in range(5)], "2026-11-15")                       # copies of a bet add nothing
    assert twins["all"]["hi"] - twins["all"]["lo"] == pytest.approx(s["all"]["hi"] - s["all"]["lo"], rel=.1)


def test_phone_page_prices_combos_like_the_terminal(monkeypatch):
    g = _game()
    g["legs"] += [dict(ticker="KXNBATOTAL-X-220", p=.52, over=True, league="nba", game="g", var="total", label="Over 219.5", strike=219.5),
                  dict(ticker="KXNBAREB-X-JA-8", p=.41, over=True, league="nba", game="g", var="stat", stat="REB", home=True, player="JA", label="JA 8+ rebounds", strike=7.5, role="dog 1"),
                  dict(ticker="KXNBAGAME-Y-LAL", p=.61, over=True, league="nba", game="h", var="margin", home=True, win=True, fav=1.0, label="Lakers to win")]
    t = [x["ticker"] for x in g["legs"]]
    rng, sets = random.Random(2), [[("KXNBAGAME-X-MEM", "yes"), ("KXNBAPTS-X-JA-25", "yes")], [("KXNBAGAME-X-MEM", "yes"), ("KXNBAPTS-X-JA-25", "yes"), ("KXNBAREB-X-JA-8", "yes"), ("KXNBATOTAL-X-220", "no")]]
    while len(sets) < 14:
        s = [(x, rng.choice(["yes", "no"])) for x in rng.sample(t, rng.randint(2, 5))]
        try:
            engine.combo_price(s, [g])
            sets.append(s)
        except engine.Rejected:
            pass
    code = f"const P=require({json.dumps(str(config.ROOT / 'web/price.js'))});console.log(JSON.stringify({json.dumps(sets)}.map(s=>P.price(s,{json.dumps([g])},{json.dumps(engine.CORR)}))))"
    for s, js in zip(sets, node(code)):
        py = engine.combo_price(s, [g])
        assert js["p"] == pytest.approx(py["p"], abs=.004), s
        assert js["alone"] == pytest.approx(py["alone"], abs=1e-4) and [x["label"] for x in js["legs"]] == [x["label"] for x in py["legs"]]
        assert sorted(abs(x[0]) for x in js["pairs"]) == pytest.approx(sorted(abs(x[0]) for x in py["pairs"]), abs=.002)
        assert js["need"]["pays"] == pytest.approx(py["need"]["pays"], rel=.03)
