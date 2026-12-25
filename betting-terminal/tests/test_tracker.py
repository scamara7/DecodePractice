"""The bet tracker, the underdog-and-star builds, and the lab that scores theories."""
import json
import random
import shutil
import subprocess
import time

import numpy as np
import pytest

from edge import combo, config, dogtest, engine, lab, ladder, links, store, tracker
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
                status=rng.choice(["open", "won", "lost", "void", "cashed", "?"]), back=round(rng.uniform(0, 900), 2), done=MS + i, ladder=rng.random() < .3, paper=rng.random() < .2, note=" a  b ",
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
            res.append((s["stake"], round(s["stake"] * s["payout"] * rng.uniform(.95, 1.1), 2) if rng.random() < .55 else s["stake"] if rng.random() < .1 else 0.0))
        runs.append(res)
    for a, r in zip(node(f"console.log(JSON.stringify({json.dumps(runs)}.map(r=>B.step(r))))"), runs):
        b = ladder.next_step(r)
        assert a["step"] == b["step"], r
        assert a["balance"] == pytest.approx(b["balance"], abs=.02) and a["stake"] == pytest.approx(b["stake"] or 0, abs=.02)
        assert (a["target"] or 0) == (b["target"] or 0) and a["skip"] == b["skip"]
    assert {ladder.next_step(r)["skip"] for r in runs} >= {None, 3250, 7500}                   # both kinds of skip came up


def test_reading_odds():
    got = node('console.log(JSON.stringify(["+900","900","-110","−110","10x","10"," 9¢","9c","+50","1","abc","","$5","1,200"].map(B.odds)))')
    nine = 1 / (.09 + unit_fee(.09))
    want = [10, 10, 1 + 100 / 110, 1 + 100 / 110, 10, 10, nine, nine, None, None, None, None, None, 13]
    assert [g if g is None else round(g, 6) for g in got] == [w if w is None else round(w, 6) for w in want]


def test_bets_read_in_plain_words():
    nots = ["Not: Over 63.5 (ALA-IND)", "Not: Utah −11.5", "Not: Utah -3", "Not: Utah to win", "Not: Ja Morant 20+ points", "Not: Ja Morant 1+ threes", "Not: something new", "Over 5.5"]
    legs = ["Memphis to win", "Ja Morant 25+ points", "Ja Morant 5+ assists", "Ja Morant under 6 rebounds", "Under 215.5 (DAL-SAC)"]
    plain, one, two = node(f"console.log(JSON.stringify([{json.dumps(nots)}.map(B.plain),B.join({json.dumps(legs)}),B.join(['Utah to lose','Ja Morant with no threes'])]))")
    assert plain == ["Under 63.5 (ALA-IND)", "Utah not to win by 12 or more", "Utah not to win by 4 or more", "Utah to lose", "Ja Morant under 20 points", "Ja Morant with no threes", "Not: something new", "Over 5.5"]
    assert one == "Memphis to win + Ja Morant 25+ points, 5+ assists and under 6 rebounds + Under 215.5 (DAL-SAC)" and two == "Utah to lose + Ja Morant with no threes"


def test_tracker_totals():
    rows = [bet(id="bet-aaa1", status="won", done=MS, p=.5), bet(id="bet-aaa2", status="lost", done=MS, p=.4, close=.5), bet(id="bet-aaa3", status="void", done=MS),
            bet(id="bet-aaa4", status="cashed", back=130, done=MS, p=.4), bet(id="bet-aaa5", ladder=True)]
    t = node(f"const r={json.dumps(rows)}.map(b=>B.clean(b));console.log(JSON.stringify([B.totals(r),B.ladder(r)]))")
    t, L = t
    assert (t["n"], t["won"], t["lost"], t["void"], t["cashed"], t["open"]) == (3, 1, 1, 1, 1, 1)
    assert t["profit"] == pytest.approx(150 - 100 + 30) and t["roi"] == pytest.approx(80 / 300) and t["risk"] == 100
    assert t["known"] == 2 and t["wins"] == pytest.approx(.9) and t["hits"] == 1 and t["clv"] == pytest.approx(.25)
    assert L["used"] and L["open"]["id"] == "bet-aaa5" and L["balance"] == 1000


def test_practice_bets_never_move_the_ladder():
    lost = bet(id="bet-aaa6", status="lost", done=MS, stake=250, pays=10, ladder=True, paper=True)
    real = bet(id="bet-aaa7", status="won", done=MS, stake=250, pays=10, ladder=True)
    a, b = node(f"const r={json.dumps([lost, real])}.map(b=>B.clean(b));console.log(JSON.stringify([B.ladder(r),B.ladder(r.slice(0,1))]))")
    assert a["balance"] == 3250 and a["step"] == "second" and not b["used"] and b["balance"] == 1000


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
    t = {"same player|PTS|REB|fav 1": dict(r=.08), "same player|PTS|REB": dict(r=.23), "total|PTS|dog 1": dict(r=.23), "total|PTS": dict(r=.15),
         "teammates|PTS|AST|dog 2|dog 1": dict(r=.12), "teammates|PTS|AST|dog 1|dog 2": dict(r=.09), "teammates|PTS|AST": dict(r=.05), "opponents|PTS|PTS|dog 1|fav 1": dict(r=.1)}
    s = lambda stat, role, player="x", home=True: dict(var="stat", game="g", home=home, over=True, p=.5, stat=stat, player=player, **({"role": role} if role else {}))
    m = lambda a, b: combo.matrix([a, b], t)[0, 1]
    assert m(s("PTS", "fav 1"), s("REB", "fav 1")) == .08 and m(s("REB", "dog 3"), s("PTS", "dog 3")) == .23
    assert m(s("PTS", "dog 1"), dict(var="total", game="g", over=True, p=.5)) == .23
    passer, scorer = s("AST", "dog 1"), s("PTS", "dog 2", "y")   # who passes and who scores matters, not which leg was picked first
    assert m(passer, scorer) == m(scorer, passer) == .12 and m(s("PTS", "dog 1"), s("AST", "dog 2", "y")) == .09
    assert m(s("PTS", "fav 1"), s("PTS", "dog 1", "y", False)) == .1 and m(s("PTS", None), s("AST", None, "y")) == .05


def test_link_math():
    a, b = np.array([.4, -.2, 1.0]), np.array([0.0, .7, -.5])
    c = lambda x: np.array([dogtest.N.cdf(-v) for v in x])
    assert dogtest.both_over(a, b, 0.0) == pytest.approx(c(a) * c(b))
    assert dogtest.both_over(np.zeros(1), np.zeros(1), .5)[0] == pytest.approx(1 / 3, abs=1e-6)      # known exactly: 1/4 + asin(r)/2π
    rng = np.random.default_rng(1)
    z = rng.multivariate_normal([0, 0], [[1, .25], [.25, 1]], 9000)
    p = np.clip(rng.uniform(.15, .5, 9000), .02, .98)
    f = links.fit(links.wins(p, z[:, 0] > np.array([-dogtest.N.inv_cdf(v) for v in p]), z[:, 1]))
    assert f["r"] == pytest.approx(.25, abs=.03)
    assert links.fit(links.overs(z[:, 0], z[:, 1]))["r"] == pytest.approx(.25, abs=3 * f["se"])


def test_link_levels_come_from_the_sharper_lines():
    long = {f"same player|PTS|REB|{r}": dict(r=v, se=.01, n=9000) for r, v in (("dog 1", .24), ("fav 1", .17), ("dog 3", .39))} | {"total|PTS|dog 1": dict(r=.23, se=.01, n=9000)}
    short = {k: dict(r=v["r"] - .1, se=.05, n=400) for k, v in long.items() if k.startswith("same")} | {"total|PTS|dog 1": dict(r=.231, se=.05, n=400)}
    t = links.table(long, short)
    assert t["same player|PTS|REB|dog 3"]["r"] - t["same player|PTS|REB|fav 1"]["r"] == pytest.approx(.22, abs=.005)      # the gap between roles stays
    assert t["same player|PTS|REB|dog 1"]["r"] == pytest.approx(.148, abs=.003)          # .24, moved most of the way down by the .1 the sharper lines show
    assert t["total|PTS|dog 1"]["r"] == pytest.approx(.23, abs=.002)                    # they agree here, so it stays
    assert links.table(long)["same player|PTS|REB|dog 1"]["r"] == pytest.approx(.24, abs=.001)


def test_links_are_measured_from_each_side():
    rng, rows = np.random.default_rng(4), []
    for i in range(1500):
        home, m = .3 if i % 2 else .7, rng.normal()              # the underdog's star rides on the margin; nobody else does
        star = lambda dog: {"PTS": (.8 * m * (1 if home < .5 else -1) + .6 * rng.normal()) if dog else rng.normal(), "REB": rng.normal()}
        rows.append((2026, home, m * 12, m * 12, rng.normal(), [star(home < .5)], [star(home > .5)]))
    got = links.measure(links.pack(rows))
    assert got["team margin|PTS|dog 1"]["r"] == pytest.approx(.8, abs=.06) and abs(got["team margin|PTS|fav 1"]["r"]) < .1
    assert abs(got["same player|PTS|REB|dog 1"]["r"]) < .1 and abs(got["opponents|PTS|PTS|dog 1|fav 1"]["r"]) < .1 and "same player|PTS|AST|dog 1" not in got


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


def test_a_retry_only_asks_for_what_failed(monkeypatch):
    asked, down = [], {"KXNBAREB"}

    def events(series):
        asked.append(series)
        if series in down:
            raise RuntimeError("HTTP 429")
        return []

    monkeypatch.setattr(engine.kalshi, "events", events)
    assert engine.PROP_LISTS == {}                               # nothing else may live in here
    monkeypatch.setattr(engine, "PROP_LISTS", {})
    monkeypatch.setattr(engine, "FUT_AT", {})
    monkeypatch.setattr(engine, "LATE", set())
    monkeypatch.setattr(engine, "RAW", {})
    older = lambda s: engine.PROP_LISTS.update({k: (t - s, v) for k, (t, v) in engine.PROP_LISTS.items()}) or engine.FUT_AT.update({k: t - s for k, t in engine.FUT_AT.items()})
    with pytest.raises(RuntimeError):
        engine.job_props_kalshi()
    assert "props_index" not in engine.RAW                       # half a list is not a list
    older(300)                                                   # a slow try, but what it got still counts
    down.clear()
    engine.job_props_kalshi()
    assert asked.count("KXNBAPTS") == 1 and asked.count("KXNBAREB") == 2 and engine.RAW["props_index"] == {}
    older(300)
    engine.job_props_kalshi()
    assert asked.count("KXNBAPTS") == 2                          # nothing failed last time, so now it's simply due

    down.add("KXNCAAFSF")
    with pytest.raises(RuntimeError):
        engine.job_futures("cfb")
    older(300)
    down.clear()
    engine.job_futures("cfb")
    assert asked.count("KXNCAAF") == 1 and asked.count("KXNCAAFSF") == 2 and set(engine.RAW["futures_cfb"]) == set(engine.config.FUTURES["cfb"])


def test_builds_follow_the_prices(monkeypatch):
    """A build is found every two minutes. By the time it's shown its legs may cost something else, or be gone."""
    g, picks = _game(), [("KXNBAGAME-X-MEM", "yes"), ("KXNBAPTS-X-JA-25", "yes")]
    monkeypatch.setattr(engine, "combo_games", lambda: [g])
    first = dict(engine.combo_price(picks, [g]), picks=picks, game="Denver at Memphis")
    monkeypatch.setitem(engine.RAW, "builds", {"10": [first]})
    assert engine.combo_state()["builds"]["10"] == [first]                   # nothing moved, so it isn't priced again
    star = next(x for x in g["legs"] if x["ticker"] == picks[1][0])
    star["p"] /= 2
    now, = engine.combo_state()["builds"]["10"]
    assert now["p"] < first["p"] * .7 and now["need"]["pays"] > first["need"]["pays"] and now["game"] == first["game"]
    g["legs"].remove(star)
    assert engine.combo_state()["builds"]["10"] == []


def test_the_phone_page_gets_climb_prices_for_every_rung(desk, monkeypatch):
    monkeypatch.setattr(engine, "state", lambda: None)
    monkeypatch.setattr(engine, "REG", {f"T-{c}-{i}": dict(ok=True, kind="winner", src={}, label=f"Team {c}-{i} to win", event="e", fair=c / 100 + i / 500, start=time.time() + 9e4, live=False,
                                                          quote=dict(ticker=f"T-{c}-{i}", bid=c / 100 - .01, ask=c / 100, bid_size=50, ask_size=50)) for c in range(5, 98, 4) for i in range(6)})
    d = engine.plays(climbs=True)
    assert "climbs" not in engine.plays() and all(.15 <= p["price"] <= .97 for p in d["climbs"])
    by = {}
    for p in d["climbs"]:
        by.setdefault(int(p["price"] * 100), []).append(p["roi"])
    assert len(by) > 15 and all(len(v) == 4 and v == sorted(v, reverse=True) for v in by.values())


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



def test_a_lucky_run_of_near_certain_bets_is_not_proof():
    """Resampling 83 wins and 3 losses never shows more than a few losses, though about 7 would be break-even."""
    bets = lambda n, lost, cost: [lab.bet("2026-11-01", str(i), cost, float(i >= lost)) for i in range(n)]
    s = lab._roi(bets(86, 3, .92))
    assert .07 < s["p"] < .09 and s["lo"] < 0 < s["roi"] < s["hi"]
    s = lab._roi(bets(36, 0, .94))                                                             # never lost: that's still about 1 in 9 by luck
    assert .10 < s["p"] < .12 and s["lo"] < 0 and s["hi"] == s["roi"]
    s = lab._roi(bets(60, 60, .05))                                                            # never won
    assert s["roi"] == s["lo"] == -1 and -.1 < s["hi"] < 0 and s["p"] == 1
    rng, inside = np.random.default_rng(8), 0
    for _ in range(200):                                                                       # a 90% range should hold the truth about 90% of the time
        s = lab._roi([lab.bet("2026-11-01", str(i), .95, float(rng.random() < .95)) for i in range(150)], draws=400)
        inside += s["lo"] <= 0 <= s["hi"]
    assert inside >= 174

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
        assert abs(js["p"] - py["p"]) < 1e-4 + 4 * (2 * py["p"] * (1 - py["p"]) / 200_000) ** .5, s       # two simulations of 200,000 draws each
        assert js["alone"] == pytest.approx(py["alone"], abs=1e-4) and [x["label"] for x in js["legs"]] == [x["label"] for x in py["legs"]]
        assert sorted(abs(x[0]) for x in js["pairs"]) == pytest.approx(sorted(abs(x[0]) for x in py["pairs"]), abs=.002)
        assert js["need"]["pays"] == pytest.approx(combo.terms(js["p"])["pays"], abs=.011)
