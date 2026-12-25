"""The theory lab: how a rule is judged, and the pieces that turn raw downloads into bets."""
import importlib.util
import json
import re

import pytest

from edge import boarddata, combodata, combotest, config, costs, dogdata, lab, ladder, livedata, pairs, propexam, props, theories
from edge.pricing import unit_fee


def row(**k):
    return dict(dict(prices="Kalshi", n=400, roi=.08, early=.05, late=.12, p=.001, check="holds"), **k)


def test_the_bar_rises_with_the_number_of_tries():
    assert theories.bar([.001] + [.5] * 9) == .001 and theories.bar([.001] + [.5] * 199) == 0       # one lucky hit in 200 means nothing
    assert theories.bar([.01, .02, .03, .9]) == .03 and theories.bar([]) == 0


@pytest.mark.parametrize("what, r", [
    ("works", row()), ("watch", row(p=.03)), ("watch", row(check="shaky")), ("watch", row(n=80)), ("watch", row(check=None)),
    ("fell", row(check="broken")), ("fell", row(fresh=dict(n=90, roi=-.01, p=.6))), ("watch", row(p=.03, fresh=dict(n=20, roi=-.5, p=.9))),       # 20 new games settle nothing
    ("fell", row(p=.03, fresh=dict(n=38, roi=-.31, hi=-.08, p=.99))), ("watch", row(p=.03, fresh=dict(n=38, roi=-.31, hi=.05, p=.9))),               # unless luck can't explain the loss
    ("watch", row(p=.03, fresh=dict(n=5, roi=-1, hi=-1, p=1))),                                                      # five straight losses are only a bad week
    ("works", row(p=.03, fresh=dict(n=90, roi=.09, p=.02))), ("watch", row(p=.03, fresh=dict(n=90, roi=.09, p=.2))),
    ("unclear", row(late=-.02)), ("unclear", row(p=.4)), ("lost", row(roi=-.01, p=.6)), ("few", row(n=59)), ("few", row(n=0, roi=None)),
    ("fact", row(prices="No price, link only")), ("fact", row(prices="Estimated combo price", roi=.5)), ("fact", row(roi=None, p=None))])
def test_every_theory_gets_the_call_it_earned(what, r):
    assert theories.call(r, .001) == what


def test_the_summary_counts_what_it_says():
    rows = [dict(row(p=.2, fresh=dict(n=100, roi=x, p=.3)), family="a") for x in (.1, -.1, -.2)] + [dict(row(roi=-.05, p=.9), family="b")]
    d = theories.judge(dict(rows=rows))
    assert d["exam"] == dict(up=3, again=1, sure=0, first=.08, then=-.1)
    assert d["count"]["fell"] == 2 and d["count"]["lost"] == 1 and d["families"] == 2 and d["priced"] == 4 and d["bar"] == 0
    assert sum(d["count"].values()) == d["tested"] == 4


def test_the_best_supported_theories_come_first():
    once, twice, back = row(p=.02), row(p=.02, fresh=dict(n=200, roi=.1, p=.05)), row(p=.02, fresh=dict(n=200, roi=-.1, p=.9))
    assert theories.proof(twice) > theories.proof(once) > theories.proof(back) and theories.proof(row(p=None)) < theories.proof(back)
    assert theories.proof(row(p=.02, fresh=dict(n=9, roi=1, p=.0001))) == theories.proof(once)              # nine bets are not a second test


def test_the_saved_theories_are_whole():
    d = theories.load()
    assert d["tested"] > 1000 and {"name", "rule", "why", "family", "group", "prices"} <= set.intersection(*(set(r) for r in d["rows"]))
    assert all(x["do"] and x["why"] for x in d["lessons"]) and d["pairs"]["rows"]
    assert d["real"] + d["count"]["fact"] == d["tested"] and d["exam"]["up"] <= d["made"] < d["priced"] <= d["real"]
    assert not [r["name"] for r in d["rows"] for k in ("name", "rule", "why", "reason", "could") if re.search(r"\b(I|I'm|I've|My|my|Mine)\b", r.get(k) or "")]        # a reader can't know who "I" is
    raw = theories.FILE.read_text()
    assert not re.search(r"/tmp/|/home/|scratchpad|\bnan\b", raw)
    for r in d["rows"]:
        if r["call"] in ("works", "watch", "fell", "lost", "unclear"):
            assert r["lo"] <= r["roi"] <= r["hi"] and 0 <= r["p"] <= 1 and r["n"] >= theories.FEW, r["name"]


def test_selling_costs_the_bid_and_a_fee():
    assert lab.sell([.40, .42]) == pytest.approx(.40 - unit_fee(.40)) and lab.sell([.40, .42], "no") == pytest.approx(.58 - unit_fee(.58))
    assert lab.sell([0, .42]) is None and lab.sell(None) is None
    assert lab.sell([.40, .42]) < .40 < .42 < lab.buy([.40, .42])            # in and out again always loses


def test_live_chance_follows_the_score():
    assert lab.chance(.6, 0, 48) == pytest.approx(.6, abs=.001)
    assert lab.chance(.5, 10, 24) > lab.chance(.5, 10, 40) > .5 > lab.chance(.5, -10, 24) and lab.chance(.5, 3, .5) > .9


def test_older_seasons_are_put_back_after_the_exam():
    before = (dogdata.SEASONS, dogdata.ODDS, dogdata.LOGS, lab.SPLIT)
    with pytest.raises(ZeroDivisionError), lab.older():
        assert dogdata.SEASONS == dogdata.OLD and lab.SPLIT["seasons"] == 2019
        1 / 0
    assert (dogdata.SEASONS, dogdata.ODDS, dogdata.LOGS, lab.SPLIT) == before


def candle(end, bid, ask, low=None, high=None, new=True):
    k = "_dollars" if new else ""
    return {"end_period_ts": end, "yes_bid": {"close" + k: str(bid), "high" + k: str(high or bid)}, "yes_ask": {"close" + k: str(ask), "low" + k: str(low or ask)}, **({"volume_fp": "3.00"} if new else {"volume": "3.00"})}


def test_board_snapshots_never_look_ahead():
    tip = 1_000_000
    at = lambda h, *a, **k: candle(tip - h * 3600, *a, **k)
    for new in (True, False):                                                 # live and archived candles name things differently
        q, low, high, vol = boarddata.shape([at(20, .30, .40, new=new), at(5, .33, .37, low=.31, high=.36, new=new), at(1, .50, .55, new=new), at(-1, .90, .95, low=.01, high=.99, new=new)], tip)
        assert q == [None, [.30, .40], [.30, .40], [.33, .37], [.50, .55], [.50, .55]]        # 24, 12, 6, 3, 1 and 0 hours before
        assert (low, high, vol) == (.31, .50, 9)                              # the last six hours only, and nothing after the tip
    assert boarddata.shape([at(-1, .5, .6)], tip) is None


def test_live_prices_read_the_same_from_the_archive():
    new, old = candle(60, .4, .42), candle(60, .4, .42, new=False)
    assert livedata.tidy([new]) == livedata.tidy([old]) == [[60, .4, .42, 3]]
    assert livedata.clock("11:42") == 702 and livedata.clock("8.4") == pytest.approx(8.4)


def test_a_resting_bid_only_counts_when_someone_sells_to_it():
    r = dict(day="2026-01-05", id="g", won=1, q={6: [.92, .95]}, low=.93)
    assert propexam.rest(r) is None and propexam.rest(dict(r, low=None)) is None
    b = propexam.rest(dict(r, low=.92))
    assert b["cost"] == pytest.approx(.92 + .0175 * .92 * .08) and b["won"] == 1


def test_strikes_are_picked_next_to_the_number_expected(monkeypatch):
    v = [[f"T-{k}", k, f"{n}: {k}+", 0] for n in ("Nikola Jokić", "Jamal Murray") for k in (14.5, 19.5, 24.5, 29.5)]
    v = [[f"{r[2][0]}{r[0]}", *r[1:]] for r in v] + [["none", None, "Nikola Jokić", 0]]
    monkeypatch.setattr(propexam, "archive", lambda: {("KXNBAPTS", "g"): v})
    assert propexam.near("KXNBAPTS", "g", 26, "Nikola Jokic") == ["NT-24.5", "NT-29.5"]        # accents don't matter
    assert propexam.near("KXNBAPTS", "g", 15, "Jamal Murray", 1) == ["JT-14.5"] and propexam.near("KXNBAPTS", "other", 15) == []


def test_scratched_players_are_found_from_who_played(monkeypatch, tmp_path):
    from edge import espn
    monkeypatch.setattr(config, "CACHE", tmp_path)
    monkeypatch.setattr(dogdata, "LOGS", tmp_path / "logs.json")
    g = dict(id="1", day="2026-12-01", home=dict(abbr="DEN"), away=dict(abbr="MEM"))
    monkeypatch.setattr(espn, "season_games", lambda *a: [g])
    dogdata.LOGS.write_text(json.dumps({str(config.LEAGUES["nba"]["season"]): {"9": ["Ja Morant", [["1", False, 34, 20, 4, 8, 1]]], "8": ["Bench Guy", [["1", False, 0, 0, 0, 0, 0]]]}}))
    (tmp_path / "nba_box.json").write_text("[]")
    boarddata.path("nba").write_text("{}")
    leg = lambda who: f"KXNBAPTS-26DEC01MEMDEN-{who}-15"
    on = combotest.played([dict(won=0, legs=[[leg("MEMSOUT1"), "yes"]]), dict(won=1, legs=[[leg("DENNJOKIC15"), "yes"]])])
    assert combotest.man(leg("MEMJMORANT12")) in on and combotest.man(leg("DENNJOKIC15")) in on       # a combo that won had everyone playing
    assert combotest.man(leg("MEMSOUT1")) not in on and combotest.man(leg("MEMBGUY3")) not in on


def test_box_scores_keep_player_names(monkeypatch, tmp_path):
    """Everything that turns ESPN's player numbers into names reads the file this saves."""
    athlete = lambda i, n, pts, **k: dict(athlete=dict(id=i, displayName=n), stats=[str(pts), "4"], **k)
    summary = dict(boxscore=dict(players=[dict(team=dict(id="1"), statistics=[dict(names=["PTS", "REB"], athletes=[athlete("7", "Luka Dončić Jr.", 31), athlete("8", "Al Horford", 0, didNotPlay=True)])])]))
    prop = lambda odds: {"type": {"name": "Total Points"}, "athlete": {"$ref": "http://x/athletes/7?x"}, "current": {"target": {"value": 29.5}, "over": {}}, "odds": {"american": {"value": odds}}}
    monkeypatch.setattr(combodata.http, "get", lambda src, url, *a, **k: summary if "summary" in url else dict(items=[prop("-110"), prop("-110")]))
    monkeypatch.setattr(combodata.espn, "season_games", lambda *a: [dict(id="g", done=True, day="2026-12-01", home=dict(id="1", score=110), away=dict(id="2", score=100))])
    monkeypatch.setattr(config, "CACHE", tmp_path)
    monkeypatch.setattr(props, "_names", {})
    monkeypatch.setattr(props, "parse", lambda items: {("7", "Total Points", 29.5): dict(close=.5)})
    combodata.box()
    assert json.loads((tmp_path / "nba_names.json").read_text()) == {"7": "luka doncic", "8": "al horford"}
    assert json.loads((tmp_path / "nba_box.json").read_text())[0]["rows"] == [["7", True, "PTS", 29.5, .5, 31.0]]


def test_research_output_is_found_after_other_printing():
    spec = importlib.util.spec_from_file_location("research_run", config.ROOT / "research" / "run.py")
    run = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(run)
    assert run.listed('series [3] left out\n[\n  {"name": "a"}]') == [{"name": "a"}]
    with pytest.raises(RuntimeError, match="nothing"):
        run.listed("no list", "nothing")
    assert run.moved(dict(n=10, roi=.05), dict(n=11, roi=.05)) and not run.moved(dict(n=10, roi=.05), dict(n=10, roi=.051)) and not run.moved(dict(n=5), dict(n=5))


def test_research_scripts_carry_no_private_paths():
    bad = [str(f) for f in (config.ROOT / "research").rglob("*") if f.is_file() and f.suffix in (".py", ".md") and re.search(r"/tmp/|/home/|scratchpad|@gmail|api[_-]?key", f.read_text(), re.I)]
    assert not bad


def test_a_changed_number_is_noticed():
    spec = importlib.util.spec_from_file_location("research_run", config.ROOT / "research" / "run.py")
    run = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(run)
    r = dict(family="combo-value", n=88, roi=-.4, real=0.0, alone=.03)
    got = run.fresh(r, dict(all=dict(n=88, roi=-.4, hit=.02), multiplied=.03, actual=.018))
    assert run.moved(r, got) == ["real"] and run.moved(r, dict(got, real=0.0)) == [] and run.moved(r, dict(got, n=90, real=0.0)) == ["n"]
    assert run.fresh(dict(r, family="dog-star"), dict(all=dict(n=88, hit=.02), actual=.018))["real"] == .02


def test_an_exam_waits_for_every_download(monkeypatch, tmp_path):
    """Half a download once made a rule look proven. The whole one didn't."""
    f = tmp_path / "board.json"
    monkeypatch.setattr(propexam, "OUT", f)
    monkeypatch.setattr(propexam, "want", lambda: {"triple": ["a", "b"], "quarter": ["c"], "half": []})
    monkeypatch.setattr(propexam.lab, "games", lambda: [dict(id=i, playoffs=False) for i in ("1", "2")])
    bets = [dict(day="2026-10-30", game="1", cost=.5, won=1), dict(day="2026-11-02", game="2", cost=.5, won=1)]
    monkeypatch.setattr(propexam, "rules", lambda: {("double-doubles", "Triple-double NO, every player"): bets, ("halves", "First-quarter total: bet the under"): bets})
    f.write_text(json.dumps({"a": 1, "c": 1}))
    assert [k[0] for k in propexam.score()] == ["halves"]
    assert propexam.progress() == {"triple": (1, 2), "quarter": (1, 1)}
    f.write_text(json.dumps({"a": 1, "b": 1, "c": 1}))
    got = propexam.score()
    assert len(got) == 2 and got["halves", "First-quarter total: bet the under"]["what"] == "Kalshi prices from October to November 2026"
    monkeypatch.setattr(propexam, "want", lambda: {"triple": [str(i) for i in range(400)]})
    f.write_text(json.dumps({str(i): 1 for i in range(398)}))
    assert propexam.finished() == {"triple"}                                        # two markets that never answer don't hide the other 398


def test_every_exam_rule_is_a_theory_we_listed():
    named = re.findall(r'\("([a-z-]+)", "([^"]+)"\): ', (config.ROOT / "edge" / "propexam.py").read_text())
    known = {(r["family"], r["name"]) for r in json.loads(theories.FILE.read_text())["rows"]}
    assert len(named) == 12 and set(named) <= known


def test_the_ladder_cost_table_adds_up():
    d = json.loads(costs.FILE.read_text())
    assert [(r["step"], r["what"]) for r in d["rows"]] == [(s, w) for s in ladder.SHOTS for w in ("one contract", "combo")] + [("climb", "one contract")]
    for r in d["rows"]:
        assert r["lo"] <= r["ret"] <= r["hi"] and abs(r["hit"] / r["cost"] - 1 - r["ret"]) < .02, r
    for (step, (_, pays)), r in zip(ladder.SHOTS.items(), d["rows"][::2]):
        assert pays * .9 < 1 / r["cost"] < pays * 1.15, step                      # the prices really are the ones that step buys at


def test_pairs_that_help_each_other_say_by_how_much():
    d = json.loads(pairs.FILE.read_text())
    assert len(d["rows"]) == len(pairs.PAIRS)
    for r in d["rows"]:
        assert r["boost"] == pytest.approx(r["real"] / r["alone"], abs=.01) and min(r["old"], r["new"]) - .02 <= r["boost"] <= max(r["old"], r["new"]) + .02, r["name"]
