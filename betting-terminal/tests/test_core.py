import base64
import math

import numpy as np
import pytest
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ed25519, padding, rsa

from edge import arb, config, engine, funnel, futures, kalshi, pricing as px, ratings, store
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
        engine.REG[t] = dict(label=t, event=e, fair=.5, start=4e9, live=False, mid=.4, ok=True, quote=q(.39, .40, t))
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


W, L = lambda s, m: (s, s * m), lambda s: (s, 0.0)


def test_funnel_rules():
    n = funnel.next_bet
    assert n([])["phase"] == "opener" and n([])["stake"] == 240
    a = n([L(240)]); assert (a["phase"], a["stake"]) == ("rescue", 160)
    assert n([L(240), L(160)])["phase"] == "out"
    a = n([L(240), W(160, 6)]); assert (a["phase"], a["stake"]) == ("roll", 960)
    g = [W(240, 5.2)]                                      # 160 + 1248 = 1408
    a = n(g); assert (a["phase"], a["stake"]) == ("grind", 176)
    a = n(g + [L(176)]); assert a["stake"] == 352
    a = n(g + [L(176), L(352)]); assert a["stake"] == 704
    assert n(g + [L(176), L(352), L(704)])["phase"] == "out"
    assert n(g + [L(176), W(352, 2)])["losses"] == 0
    assert n(g + [(176, 100.0)])["losses"] == 0            # voided bet isn't a loss


def test_funnel_sim_respects_the_break_even_limit():
    s = funnel.simulate(0.0, n=100_000)
    assert s["mean_final"] == pytest.approx(20_000, rel=.15)
    assert s["gates"][-1] <= 400 / 100_000 + .001
    assert funnel.simulate(.15, 20_000)["p_group"] > funnel.simulate(.05, 20_000)["p_group"]


def test_funnel_bet_enforces_floor_band_and_one_group_per_game(desk, monkeypatch):
    book = dict(buy_yes=[(.20, 5000)], buy_no=[(.81, 5000)])
    monkeypatch.setattr(kalshi, "orderbook", lambda t, demo=False: book)
    engine.REG["A"]["fair"] = .22                          # 3.8% after fees: below the floor
    with pytest.raises(engine.Rejected, match="floor"):
        desk.funnel_bet("A", "yes", "opener")
    engine.REG["A"]["fair"] = .25
    r = desk.funnel_bet("A", "yes", "opener")
    assert r["group"] == 1 and r["cost"] <= 240 and r["roi"] == pytest.approx(.25 / .2112 - 1, abs=1e-3)
    engine.REG["B"]["fair"] = .25
    with pytest.raises(engine.Rejected, match="already has this game"):
        desk.funnel_bet("B", "yes", "opener")
    with pytest.raises(engine.Rejected, match="No group"):
        engine.REG["C"]["fair"] = .25
        desk.funnel_bet("C", "yes", "rescue")
    engine.REG["C"]["ok"] = False
    with pytest.raises(engine.Rejected, match="fresh"):
        desk.funnel_bet("C", "yes", "opener")
    assert store.summary()["cash"] == config.PAPER_BANKROLL   # separate from the main paper account
    store.settle("A", 0.0)
    assert engine.groups()[0]["phase"] == "rescue"
