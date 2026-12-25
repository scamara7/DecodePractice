import base64
import math

import numpy as np
import pytest
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ed25519, padding, rsa

from edge import arb, combo, config, engine, futures, http, kalshi, ladder, pricing as px, props, ratings, store
from edge.names import norm


def test_devig_sums_to_one_and_trims_longshots_more():
    h, a = px.american("-285"), px.american("+230")
    p = px.devig(h, a)
    assert p + px.devig(a, h) == pytest.approx(1, abs=1e-9)
    assert p > h / (h + a)                       # favourite keeps more than under proportional scaling
    assert px.american("EVEN") == 0.5 and px.american("OFF") is None and px.american(None) is None


def test_fee_matches_kalshi_schedule():
    assert px.fee(0.5, 100) == pytest.approx(1.75)
    assert px.fee(0.5, 100, maker=True) == pytest.approx(0.4375)
    assert px.fee(0.1, 1) == pytest.approx(0.0063)


def test_kelly():
    assert px.kelly(0.5, 0.5) == 0               # fair coin at fair price loses the fee
    cost = 0.4 + px.unit_fee(0.4)
    assert px.kelly(0.6, 0.4) == pytest.approx((0.6 - cost) / (1 - cost))


def test_pool_ignores_missing_venues():
    assert px.pool({"kalshi": 0.6, "dk": None}, config.VENUE_WEIGHTS) == pytest.approx(0.6)
    assert px.pool({"kalshi": None}, config.VENUE_WEIGHTS) is None


def test_margin_curve_agrees_with_win_probability():
    keys = np.ones(91); keys[0] = 0; keys[3] = 3; keys[7] = 2
    mu = px.margin_mu_for(0.63, 15, keys)
    pmf = px.margin_pmf(mu, 15, keys)
    assert px.p_margin_over(pmf, 0) == pytest.approx(0.63, abs=1e-6)
    assert px.p_margin_over(pmf, 2.5) > px.p_margin_over(pmf, 3.5)
    assert px.p_margin_over(pmf, 2.5) - px.p_margin_over(pmf, 3.5) > 1.9 * (px.p_margin_over(pmf, 3.5) - px.p_margin_over(pmf, 4.5))


def test_walk_respects_limit_and_depth():
    lv = [(0.40, 10), (0.42, 10), (0.50, 100)]
    assert px.walk(lv, 15, 0.45) == (15, pytest.approx((4 + 2.1) / 15))
    assert px.walk(lv, 50, 0.45)[0] == 20
    assert px.walk(lv, 5, 0.30) == (0, None)


def test_names():
    assert norm("Miami (FL)") == norm("Miami") != norm("Miami (OH)")
    assert norm("Boise St.") == norm("Boise State") and norm("Hawai'i") == norm("Hawaii")
    assert norm("Texas A&M") == "texas a&m"


def q(bid, ask, t="T", size=100, strike=None):
    return dict(ticker=t, label=t, bid=bid, ask=ask, bid_size=size, ask_size=size, strike=strike, status="active")


def test_arbs_only_when_profitable_after_fees():
    assert not arb.two_way("g", q(.49, .50), q(.48, .49))          # 1c gross, fees eat it
    t = arb.two_way("g", q(.44, .45), q(.44, .45))[0]
    assert t["profit"] == pytest.approx(1 - .9 - 2 * px.unit_fee(.45), abs=1e-4)
    assert not arb.two_way("g", q(None, .45), q(.44, None))


def test_ladder_arb():
    rungs = [q(.50, .52, "o1", strike=1), q(.60, .62, "o3", strike=3)]    # harder number costs more: broken
    t = arb.ladder("x", rungs)[0]
    assert [l["side"] for l in t["legs"]] == ["yes", "no"] and t["legs"][0]["ticker"] == "o1"
    assert not arb.ladder("x", [q(.60, .62, strike=1), q(.50, .52, strike=3)])


def test_exclusive():
    t = arb.exclusive("x", [q(.4, .42), q(.4, .42), q(.4, .42)])[0]        # bids sum to 1.2
    assert t["payout"] == 2 and t["profit"] > .1
    assert not arb.exclusive("x", [q(.3, .32)] * 3)


def test_bracket_is_coherent():
    qs = [dict(seed=s, a=f"a{s}", b=f"b{s}", p_a=p) for s, p in ((1, .9), (4, .4), (2, .5), (3, .8))]
    r = futures.cfp(qs, lambda x, y: .5 if x[0] == y[0] else (.6 if x[0] == "a" else .4))
    assert sum(r["semi"].values()) == pytest.approx(4)
    assert sum(r["final"].values()) == pytest.approx(2)
    assert sum(r["title"].values()) == pytest.approx(1)
    assert sum(r["matchup"].values()) == pytest.approx(1) and sum(r["outcome"].values()) == pytest.approx(1)
    assert all(r["title"][t] <= r["final"][t] <= r["semi"][t] for t in r["title"])
    assert ("a1", "a4") not in r["matchup"] and ("a1", "a3") in r["matchup"]


def test_nba_sim_totals():
    teams = [f"E{i}" for i in range(15)] + [f"W{i}" for i in range(15)]
    r = futures.nba_season(teams, set(teams[:15]), {t: 20 for t in teams}, [("E0", "W0", False)] * 5,
                           {t: 8 - i % 15 for i, t in enumerate(teams)}, 2.5, 12, sims=2000)
    assert sum(r["title"].values()) == pytest.approx(1)
    assert sum(r["conf"][t] for t in teams[:15]) == pytest.approx(1)
    assert sum(r["playoffs"].values()) == pytest.approx(16)
    assert r["wins_mean"]["E0"] + r["wins_mean"]["W0"] == pytest.approx(45)


def test_ratings_recover_known_strengths_without_peeking():
    rng, true = np.random.default_rng(1), {str(i): i - 4.5 for i in range(10)}
    games, day = [], 86400
    for k in range(600):
        h, a = rng.choice(10, 2, replace=False)
        m = true[str(h)] - true[str(a)] + 3 + rng.normal(0, 5)
        games.append(dict(id=k, league="nba", start=k * day / 5, done=True, neutral=False,
                          home=dict(id=str(h), score=110 + m / 2), away=dict(id=str(a), score=110 - m / 2)))
    R = ratings.fit(games, "nba", 120 * day)
    m, t = R.predict("9", "0")
    assert abs(m - 12) < 2.5 and abs(t - 220) < 3
    cut = 60 * day
    before = ratings.fit(games, "nba", cut).beta
    for g in games:
        if g["start"] >= cut:
            g["home"]["score"] = 999
    assert np.allclose(before, ratings.fit(games, "nba", cut).beta)


def test_signatures_verify_for_both_key_types():
    msg = b"1700000000000GET/trade-api/v2/portfolio/balance"
    pem = lambda k: k.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption())
    e, r = ed25519.Ed25519PrivateKey.generate(), rsa.generate_private_key(65537, 2048)
    args = ("1700000000000", "GET", "/trade-api/v2/portfolio/balance")
    e.public_key().verify(base64.b64decode(kalshi.sign(pem(e), *args)), msg)
    r.public_key().verify(base64.b64decode(kalshi.sign(pem(r), *args)), msg,
                          padding.PSS(padding.MGF1(hashes.SHA256()), padding.PSS.DIGEST_LENGTH), hashes.SHA256())


def test_order_body_converts_no_to_yes_price():
    b = kalshi.order_body("T", "no", 5, 0.37, "good_till_canceled")
    assert (b["side"], b["price"], b["count"]) == ("ask", "0.6300", "5.00")
    assert kalshi.order_body("T", "yes", 5, 0.37, "good_till_canceled")["side"] == "bid"


def test_no_production_trading_host():
    src = "".join(p.read_text() for p in (config.ROOT / "edge").glob("*.py"))
    assert "https://external-api.kalshi.com" not in src and "api.elections" not in src
    assert "demo" in config.KALSHI_DEMO_TRADE and "demo" in config.KALSHI_DEMO_READ


@pytest.fixture
def desk(tmp_path, monkeypatch):
    monkeypatch.setattr(store, "DB", tmp_path / "t.db")
    book = dict(buy_yes=[(.40, 50), (.41, 1000)], buy_no=[(.61, 1000)])
    monkeypatch.setattr(kalshi, "orderbook", lambda t, demo=False: book)
    engine.REG.clear()
    for t, e in (("A", "g1"), ("B", "g1"), ("C", "g2")):
        engine.REG[t] = dict(label=t, event=e, fair=.5, start=4e9, live=False, mid=.4, ok=True, kind="moneyline", src={}, quote=q(.39, .40, t))
    return engine


def test_paper_fill_settle_and_clv(desk):
    r = desk.order("paper", "A", "yes", 100, .41)
    assert r["filled"] == 100 and r["price"] == pytest.approx(.405)
    store.mark_close("A", .45)
    store.settle("A", 1.0)
    s = store.summary()
    assert s["realized"] == pytest.approx(100 - 40.5 - r["fee"])
    assert s["cash"] == pytest.approx(config.PAPER_BANKROLL + s["realized"])
    assert store.rows()[0]["close_mid"] == .45


def test_no_side_settles_the_other_way(desk):
    desk.order("paper", "A", "no", 10, .61)
    store.settle("A", 0.0)
    assert store.rows()[0]["payout"] == 10


def test_risk_limits(desk):
    with pytest.raises(engine.Rejected, match="one order"):
        desk.order("paper", "A", "yes", 1000, .41)
    desk.order("paper", "A", "yes", 450, .41); desk.order("paper", "B", "yes", 450, .41)
    with pytest.raises(engine.Rejected, match="one game"):
        desk.order("paper", "A", "yes", 450, .41)
    desk.order("paper", "C", "yes", 100, .41)
    for bad in ((0, .4), (1.5, .4), (1, 0), (1, 1)):
        with pytest.raises(engine.Rejected):
            desk.order("paper", "C", "yes", *bad)
    with pytest.raises(engine.Rejected, match="nothing filled"):
        desk.order("paper", "C", "yes", 1, .30)
    store.flag("halt", "1")
    with pytest.raises(engine.Rejected, match="halted"):
        desk.order("paper", "C", "yes", 1, .41)


def test_signal_is_net_of_fees():
    s = engine.signal(q(.39, .40), "yes", .45, "x", "g", {"dk": .46, "poly": .44})
    assert s["ev"] == pytest.approx(.05 - px.unit_fee(.4), abs=1e-4) and s["grade"] == "strong"
    assert engine.signal(q(.39, .40), "yes", .42, "x", "g") is None
    assert engine.signal(q(.01, .02), "yes", .5, "x", "g") is None


def test_server_refuses_other_sites():
    from fastapi.testclient import TestClient
    from edge.server import app
    ok = f"http://127.0.0.1:{config.PORT}"
    c = TestClient(app, base_url=ok)
    assert c.get("/").status_code == 200
    assert c.get("/", headers={"host": "evil.example"}).status_code == 403
    assert c.post("/api/halt", json={"on": True}, headers={"origin": "https://evil.example"}).status_code == 403
    assert c.post("/api/halt", content="{}", headers={"content-type": "text/plain"}).status_code == 415


def test_ladder_steps():
    n, L = ladder.next_step, lambda s: (s, 0.0)
    hit = (250.0, 2500.0)
    assert (n([])["step"], n([])["stake"]) == ("first", 250)
    assert n([hit])["step"] == "second" and n([hit])["balance"] == 3250
    a = n([L(250)] * 3 + [hit]); assert (a["step"], a["stake"]) == ("top_up", 2500) and a["payout"] == pytest.approx(1.3)
    assert n([L(250)] * 4)["step"] == "out"
    b = [hit]
    assert n(b + [L(500)] * 6)["stake"] == 250 and n(b + [L(500)] * 6 + [L(250)])["step"] == "out"
    a = n(b + [(500, 6000)]); assert (a["step"], a["target"], a["stake"]) == ("climb", 12500, 8750)
    assert n(b + [L(500)] * 6 + [(250, 3000)])["target"] == 7500
    assert n(b + [(500, 6000), L(8750)])["step"] == "out"
    assert n(b + [(500, 6000), (8750, 100_000)])["step"] == "done"
    assert n([(250, 240.0)])["step"] == "first"              # voided bet isn't a loss


def test_the_ladder_never_asks_for_a_bet_that_cannot_clear_its_bar():
    """A bet paying 1.08x returns 8% at best, so asking for +15% would leave the ladder stuck."""
    n, L = ladder.next_step, lambda s: (s, 0.0)
    a = n([L(250), (250, 2500)]); assert (a["step"], a["balance"], a["stake"], a["skip"]) == ("second", 3000, 500, 3250)
    assert n([L(250), (250, 2500), L(500)])["skip"] is None                                         # said once, right after the hit
    b = n([(250, 2500)] + [L(500)] * 3 + [(500, 6000)]); assert (b["balance"], b["target"], b["skip"]) == (7250, 12500, 7500)
    c = n([L(250), (250, 2500), (3000, 3250)]); assert (c["step"], c["balance"]) == ("second", 3250)   # someone who made the small bet anyway
    assert n([(250, 2500), (500, 6000), (8750, 95_000)])["step"] == "done"
    for first in range(4):
        for second in range(-1, 7):
            r = [L(250)] * first + [(250, 2500)]
            if n(r)["step"] == "top_up":
                r.append((n(r)["stake"], 3250.0))
            shots = 0
            while second >= 0 and n(r)["step"] == "second":
                s = n(r)["stake"]
                r.append((s, 12 * s) if shots == second else L(s))
                shots += 1
            s = n(r)
            assert s["step"] == "out" or s["payout"] >= ladder.SMALL, (first, second, s)


def test_ladder_odds_are_exact():
    z = ladder.odds(0.0)
    assert z["rungs"][-1] == pytest.approx(.01) and z["mean"] == pytest.approx(1000)      # no edge, no free money
    assert z["first"] == pytest.approx(1 - .9 ** 4)
    every = ladder.odds(0.0, small=1)                        # making every top-up, however small
    assert every["rungs"][0] == pytest.approx(.1259912, abs=1e-6) and every["rungs"][-1] == pytest.approx(z["rungs"][-1])
    assert ladder.odds(.15)["rungs"][-1] > z["rungs"][-1] > ladder.odds(-.1)["rungs"][-1]
    steps = lambda *e: ladder.odds(dict(zip(("first", "second", "climb"), e)))
    assert steps(.1, .1, .1)["rungs"] == ladder.odds(.1)["rungs"] and steps(.1, 0, 0)["first"] == ladder.odds(.1)["first"]
    assert steps(0, 0, -.1)["second"] < z["second"] and steps(0, -.1, 0)["base"] == z["base"]             # topping up is priced like the climb
    lo, hi = ladder.band(10)
    assert lo < ladder.price_for(10) < hi and 1 / (ladder.price_for(10) + px.unit_fee(ladder.price_for(10))) == pytest.approx(10)


def test_ev_bar():
    two, split = {"dk": .60, "poly": .58}, {"dk": .60, "poly": .48}
    assert ladder.bar("moneyline", .50, "yes", two)[0] == .10
    assert ladder.bar("moneyline", .50, "yes", split)[0] == ladder.bar("moneyline", .50, "no", two)[0] == .15
    assert ladder.bar("moneyline", .09, "yes", {"dk": .2, "poly": .2}, "first")[0] == .15
    assert ladder.bar("ladder", .50, "yes", {})[0] == .15


def test_ladder_bet_enforces_the_plan(desk, monkeypatch):
    book = dict(buy_yes=[(.094, 9000)], buy_no=[(.91, 9000)])
    monkeypatch.setattr(kalshi, "orderbook", lambda t, demo=False: book)
    engine.REG["A"]["fair"] = .105                         # about 5% after the fee
    with pytest.raises(engine.Rejected, match="needs .15%"):
        desk.ladder_bet("A", "yes")
    with pytest.raises(engine.Rejected, match="payout near"):
        desk.ladder_bet("A", "no")
    engine.REG["A"]["fair"] = .13
    r = desk.ladder_bet("A", "yes")
    assert 249 < r["cost"] <= 250 and r["pays"] > 2400
    engine.REG["C"]["fair"] = .13
    with pytest.raises(engine.Rejected, match="already has a bet open"):
        desk.ladder_bet("C", "yes")
    assert store.summary()["cash"] == config.PAPER_BANKROLL and not store.rows()      # separate money
    store.settle("A", 1.0)
    assert engine.current_run()[1]["step"] == "second"
    book["buy_yes"] = [(.078, 100)]
    with pytest.raises(engine.Rejected, match="only 100 are offered"):
        desk.ladder_bet("C", "yes")


def _prop(aid, stat, line, odds, opened=None):
    return dict(athlete={"$ref": f"http://x/athletes/{aid}?lang=en"}, type=dict(name=stat), current=dict(target=dict(value=line)),
                open=dict(target=dict(value=line)), odds=dict(american=dict(value=odds, open=opened or odds)))


def test_prop_lines_need_both_sides_and_put_the_over_first():
    r = props.parse([_prop(1, "Total Points", 17.5, "-150"), _prop(1, "Total Points", 17.5, "+120"),
                     _prop(2, "Total Points", 9.5, "-110"), _prop(3, "Points Milestones", 20, "+200")])
    assert list(r) == [("1", "Total Points", 17.5)] and r[("1", "Total Points", 17.5)]["close"] > .55
    assert not props.parse([_prop(1, "Total Points", 17.5, "-110"), _prop(1, "Total Points", 18.5, "-110")])
    assert props.who("Luka Dončić") == "luka doncic" and props.who("Jaren Jackson Jr.") == "jaren jackson"


def test_prop_replay_scores_both_sides():
    row = dict(game="g", bid=.38, ask=.40, fair=.50, won=1.0)
    (claimed, got, _), = props.bets([row], .10)
    assert claimed == pytest.approx(.5 / (.4 + px.unit_fee(.4)) - 1) and got > 0
    (_, lost, _), = props.bets([dict(row, fair=.25, won=1.0)], .10)       # buys No, Yes happens
    assert lost == -1


def _leg(var, p, game="g", over=True, **k):
    return dict(dict(var=var, game=game, p=p, over=over, home=True, fav=1.0), **k)


def test_combo_links_raise_and_lower_the_joint_chance():
    tb = {"same player|PTS|3PT": {"r": .66}, "team margin|PTS": {"r": .14}}
    a, b = _leg("stat", .5, stat="PTS", player="x"), _leg("stat", .5, stat="3PT", player="x")
    want = .25 + math.asin(.66) / (2 * math.pi)                       # exact answer for two even legs
    assert combo.price([a, b], tb)["p"] == pytest.approx(want, abs=.004)
    assert combo.price([a, dict(b, over=False)], tb)["p"] == pytest.approx(.5 - want, abs=.004)
    assert combo.price([a, dict(b, game="other")], tb)["p"] == pytest.approx(.25)
    m = _leg("margin", .5, home=False)
    assert combo.matrix([a, m], tb)[0, 1] == pytest.approx(-.14)       # his team losing hurts his points


def test_combo_nested_and_impossible_legs():
    a, b = _leg("total", .6), _leg("total", .4)
    assert combo.price([a, b], {})["p"] == pytest.approx(.4, abs=.004)                       # over 210 and over 220
    assert combo.price([_leg("margin", .4), _leg("margin", .4, home=False)], {})["p"] == 0       # both teams winning
    z = np.random.default_rng(1).standard_normal((1_000_000, 2))
    for p, q, r in ((.28, .39, .18), (.05, .04, .7), (.9, .6, -.5)):                          # the exact answer against brute force
        both = (z[:, 0] < combo.N.inv_cdf(p)) & (r * z[:, 0] + (1 - r * r) ** .5 * z[:, 1] < combo.N.inv_cdf(q))
        assert combo.pair_up(p, q, r) == pytest.approx(both.mean(), abs=.0015)


def test_combo_reads_tickers_and_quotes_terms():
    x = combo.leg("KXNBAPTS-26DEC19PORCHA-PORJMORANT1-15", "no", .6)
    assert (x["stat"], x["home"], x["over"], x["player"]) == ("PTS", False, False, "PORJMORANT1") and x["p"] == pytest.approx(.4)
    assert combo.leg("KXNBASPREAD-26DEC23GSWLAC-LAC9", "yes", .4)["home"] and combo.leg("KXNHLGAME-X", "yes", .5) is None
    t = combo.terms(.115)
    assert t["pays"] == pytest.approx(10) and t["american"] == 900
    for p in np.linspace(.02, .9, 60):                                 # whatever it says to take must really clear the bar
        t = combo.terms(p)
        a = t["american"]
        assert p * t["pays"] >= 1.15 - 1e-9 and p * (1 + a / 100 if a > 0 else 1 - 100 / a) >= 1.15 - 1e-9 and p * (t["pays"] - .02) < 1.15


def test_combo_as_a_ladder_bet_settles(desk, monkeypatch):
    legs = [dict(_leg("stat", None, stat=s, player="x"), ticker=s, p=.3, label=s, league="nba") for s in ("PTS", "3PT")]
    monkeypatch.setattr(engine, "combo_games", lambda: [dict(id="g", start=4e9, legs=legs)])
    monkeypatch.setattr(engine, "CORR", {"nba": {"same player|PTS|3PT": {"r": .3}}})
    picks = [("PTS", "yes"), ("3PT", "yes")]
    with pytest.raises(engine.Rejected, match="payout near"):
        engine.ladder_combo(picks, 5.0)
    r = engine.ladder_combo(picks, 10.0)
    assert r["stake"] == 250 and r["pays"] == 2500 and store.rows(ladder=True)[0]["fee"] == 0
    name, res = store.rows(ladder=True)[0]["ticker"], {"PTS": dict(status="finalized", settlement_value_dollars="1.0"), "3PT": dict(status="active")}
    monkeypatch.setattr(kalshi, "markets", lambda ts: res)
    engine.settle_combos([name])
    assert store.rows(ladder=True)[0]["payout"] is None                # one leg still to play
    res["3PT"] = dict(status="finalized", settlement_value_dollars="1.0")
    engine.settle_combos([name])
    assert engine.current_run()[1]["balance"] == 3250


def test_a_refused_connection_is_not_used_again(monkeypatch):
    """On a shared address other people can use up Kalshi's limit, and a connection that stays open never leaves that address."""
    class Session:
        calls = closed = 0

        def get(self, *a, **k):
            self.calls += 1
            busy = self.closed == 0
            return type("R", (), dict(status_code=429 if busy else 200, json=lambda self: {"fine": 1}))()

        def close(self):
            self.closed += 1

    s = Session()
    monkeypatch.setattr(http, "session", lambda: s)
    monkeypatch.setattr(http.time, "sleep", lambda t: None)
    assert http.get("kalshi", "https://x.test") == {"fine": 1} and (s.calls, s.closed) == (2, 1)
