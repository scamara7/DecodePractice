"""Keeps every source fresh in the background and turns them into fair prices and signals."""
import json
import logging
import threading
import time
from datetime import datetime

from . import arb, combo, config, espn, futures, http, kalshi, ladder, polymarket, props, ratings, store, tracker
from .names import NBA, norm
from .pricing import (expit, kelly, logit, margin_mu_for, margin_pmf, p_margin_over, p_total_over, phi, pool, scaled_sigma,
                      unit_fee, walk)

import numpy as np

log = logging.getLogger("edge")
RAW: dict = {}              # latest payload from each job
REG: dict[str, dict] = {}   # ticker -> what we know about it, used to validate orders
JOBS: dict[str, dict] = {}
FUT_AT: dict[tuple, float] = {}  # when each futures series last loaded
PROP_LISTS: dict[str, tuple] = {}  # {series: (when it loaded, its markets)}
LATE: set[str] = set()            # jobs whose last try stopped partway: what they did get is kept longer, or a slow day would never finish


def backtest(league):
    f = config.DATA / f"backtest_{league}.json"
    if f.exists():
        return json.loads(f.read_text())
    log.warning("no backtest for %s: spread and total signals stay off until you run edge.backtest", league)
    flat = dict(s=14.5, g=0.0, line=100.0, z=[-9, 9])
    return dict(lam=0.0, sigma_margin_model=14.5, margin_shape=flat, total_shape=flat, key_numbers=None, unproven=True)


BT = {lg: backtest(lg) for lg in config.LEAGUES}
_props = config.DATA / "backtest_props.json"
PROPS = json.loads(_props.read_text()) if _props.exists() else None
PROP_WEIGHT = PROPS["weight"] if PROPS else 0.0      # how far DraftKings' line has earned the right to move Kalshi's price
_corr = json.loads(combo.FILE.read_text()) if combo.FILE.exists() else {}
CORR = {lg: combo.links(lg) if lg in _corr else {} for lg in config.LEAGUES}
_ROLES = {k: v for k, v in json.loads(combo.ROLE_FILE.read_text()).items() if k != "table"} if combo.ROLE_FILE.exists() else {}
_dt = config.DATA / "backtest_dogs.json"
DOG_TEST = json.loads(_dt.read_text()) if _dt.exists() else None
_ct = config.DATA / "backtest_combos.json"
COMBO_TEST = json.loads(_ct.read_text()) if _ct.exists() else None
_costs = config.DATA / "costs.json"
COSTS = json.loads(_costs.read_text()) if _costs.exists() else None
LEGS: dict[str, dict] = {}  # ticker -> how it moves with the rest of its game
KEYS = {lg: np.array(b["key_numbers"]) if b.get("key_numbers") else None for lg, b in BT.items()}


# ---------------------------------------------------------------- jobs


def job_ratings(lg):
    season = config.LEAGUES[lg]["season"]
    games = espn.season_games(lg, season - 1) + espn.season_games(lg, season)
    ratings.flag_b2b(games)
    keep = ratings.fbs_ids(games) if lg == "cfb" else None
    b2b = {g["id"]: (g["home_b2b"], g["away_b2b"]) for g in games}
    RAW[f"ratings_{lg}"] = dict(R=ratings.fit(games, lg, time.time(), keep), b2b=b2b)
    try:
        RAW[f"power_{lg}"] = espn.power_index(lg)
    except RuntimeError as e:
        log.warning("power index: %s", e)
    if lg == "nba":
        sim_nba([g for g in games if g["start"] > time.time() - 300 * 86400 and g["season_type"] == 2
                 and g["start"] > datetime(season - 1, 9, 1).timestamp()])


def strength(lg, tid):
    """Average of our rating and ESPN's index when both exist."""
    R, p = RAW[f"ratings_{lg}"]["R"], RAW.get(f"power_{lg}", {}).get(tid)
    return (R.net(tid) + p) / 2 if p is not None else R.net(tid)


def sim_nba(games):
    ids = {g[s]["abbr"]: g[s]["id"] for g in games for s in ("home", "away")}
    wins, losses, left = dict.fromkeys(NBA, 0), dict.fromkeys(NBA, 0), []
    for g in games:
        if "Cup Championship" in g["notes"]:      # doesn't count in the standings
            continue
        h, a = g["home"]["abbr"], g["away"]["abbr"]
        if g["done"] and g["home"]["score"] is not None:
            w, l = (h, a) if g["home"]["score"] > g["away"]["score"] else (a, h)
            wins[w] += 1
            losses[l] += 1
        elif g["start"] > time.time() - 6 * 3600 and not g["done"]:
            left.append((h, a, g["neutral"]))
    east = set("ATL BOS BKN CHA CHI CLE DET IND MIA MIL NYK ORL PHI TOR WAS".split())
    R = RAW["ratings_nba"]["R"]
    sim = futures.nba_season(sorted(NBA), east, wins, left, {t: strength("nba", ids[t]) for t in NBA},
                             2 * float(R.beta[-3]), BT["nba"]["sigma_margin_model"])
    sim.update(record={t: f"{wins[t]}-{losses[t]}" for t in NBA}, games_left=len(left),
               net={t: strength("nba", ids[t]) for t in NBA}, east=sorted(east))
    RAW["sim_nba"] = sim


def job_live(lg):
    out = {}
    for g in RAW.get(f"slate_{lg}", []):
        if g["state"] == "in":
            out[g["id"]] = espn.live_wp(lg, g["id"])
    RAW[f"live_{lg}"] = out


def job_futures(lg):
    """Each series stands alone, so one failure doesn't throw away the rest, and trying again asks only for what's missing."""
    have, failed, keep = dict(RAW.get(f"futures_{lg}", {})), None, 900 if lg in LATE else 240
    LATE.add(lg)
    for k, series in config.FUTURES[lg].items():
        if time.time() - FUT_AT.get((lg, k), 0) < keep:
            continue
        try:
            have[k] = kalshi.events(series)
            FUT_AT[(lg, k)] = time.time()
        except RuntimeError as e:
            if time.time() - FUT_AT.get((lg, k), 0) > 900:      # slow markets, but not 15 minutes slow
                have.pop(k, None)
            failed = e
        RAW[f"futures_{lg}"] = dict(have)
    if failed:
        raise failed
    LATE.discard(lg)


def job_paper():
    fills = store.rows(open_only=True) + store.rows(open_only=True, ladder=True)
    for t in {f["ticker"] for f in fills}:
        q = REG.get(t)
        if q and q.get("mid") and not q["live"]:
            store.mark_close(t, q["mid"])


def job_props_kalshi():
    """Four long lists. When one fails, trying again asks only for that one."""
    keep = 600 if "props" in LATE else 120
    LATE.add("props")
    for s, stat in props.SERIES.items():
        if time.time() - PROP_LISTS.get(s, (0,))[0] > keep:
            PROP_LISTS[s] = (time.time(), props.index(kalshi.events(s), stat))
    LATE.discard("props")
    RAW["props_index"] = {k: m for _, got in PROP_LISTS.values() for k, m in got.items()}


def job_props_dk():
    now, have = time.time(), {}
    for g in RAW.get("slate_nba", []):
        if g["state"] == "pre" and now < g["start"] < now + 30 * 3600:
            try:
                have[g["id"]] = props.draftkings(g["id"])
            except RuntimeError as e:                # not posted yet
                log.info("props %s: %s", g["id"], e)
    if have:
        props.save_names()
    RAW["props_dk"] = have


def job_scan():
    state()
    scan()


def outcomes(tickers):
    """{ticker: what YES paid} for the markets that are over."""
    out = {}
    for t, m in (kalshi.markets(sorted(tickers)) if tickers else {}).items():
        if m.get("status") in ("finalized", "settled") or m.get("settlement_ts"):
            v = m.get("settlement_value_dollars")
            v = float(v) if v not in (None, "") else {"yes": 1.0, "no": 0.0}.get(m.get("result"))
            if v is not None:
                out[t] = v
    return out


def job_settle():
    open_ = {f["ticker"] for f in store.rows(open_only=True) + store.rows(open_only=True, ladder=True)}
    settle_combos(sorted(t for t in open_ if t.startswith("COMBO:")))
    for t, v in outcomes({t for t in open_ if not t.startswith("COMBO:")}).items():
        store.settle(t, v)


def job_tracker():
    """Grades tracked bets whose legs are Kalshi markets, and notes what each was worth at tip-off."""
    legs = {x["ticker"] for b in tracker.every() if b["status"] == "open" for x in b["legs"]}
    if not legs:
        return
    games = combo_games()
    known = {x["ticker"]: x for g in games for x in g["legs"]}

    def chance(b):
        if any(x["ticker"] not in known for x in b["legs"]):
            return None
        return combo.price([_take(known[x["ticker"]], x["side"]) for x in b["legs"]], CORR, 60_000)["p"]

    tracker.settle(outcomes(legs), chance)


def settle_combos(tickers):
    """A combo loses as soon as one leg does and wins when all have. If a leg is voided the stake comes back."""
    for t in tickers:
        picks = [x.rsplit("=", 1) for x in t[6:].split("&")]
        got, done = kalshi.markets([a for a, _ in picks]), []
        for a, side in picks:
            m = got.get(a) or {}
            v = m.get("settlement_value_dollars")
            over = m.get("status") in ("finalized", "settled") or m.get("settlement_ts")
            done.append(None if not over or v in (None, "") else float(v) if side == "yes" else 1 - float(v))
        if any(v == 0 for v in done):
            store.settle(t, 0.0)
        elif all(v is not None for v in done):
            f = next(f for f in store.rows(open_only=True, ladder=True) if f["ticker"] == t)
            store.settle(t, 1.0 if all(v == 1 for v in done) else f["price"])


def _set(key, fn, *a):
    RAW[key] = fn(*a)


def schedule():
    jobs = [("injuries", 600, lambda: _set("injuries", espn.injuries)), ("paper", 20, job_paper), ("settle", 90, job_settle),
            ("scan", 30, job_scan), ("tracker", 90, job_tracker)]
    jobs += [("props_kalshi", 150, job_props_kalshi), ("builds", 120, job_builds)]
    if PROP_WEIGHT:                                  # DraftKings' props only matter if they've earned a say in the price
        jobs.append(("props_dk", 90, job_props_dk))
    for lg, c in config.LEAGUES.items():
        jobs += [(f"slate_{lg}", 20, lambda lg=lg: _set(f"slate_{lg}", espn.slate, lg)),
                 (f"game_{lg}", 20, lambda lg=lg, c=c: _set(f"game_{lg}", kalshi.events, c["game"])),
                 (f"poly_{lg}", 30, lambda lg=lg: _set(f"poly_{lg}", polymarket.moneylines, lg)),
                 (f"live_{lg}", 30, lambda lg=lg: job_live(lg)),
                 (f"spread_{lg}", 60, lambda lg=lg, c=c: _set(f"spread_{lg}", kalshi.events, c["spread"])),
                 (f"total_{lg}", 60, lambda lg=lg, c=c: _set(f"total_{lg}", kalshi.events, c["total"])),
                 (f"futures_{lg}", 300, lambda lg=lg: job_futures(lg)),
                 (f"ratings_{lg}", 3600, lambda lg=lg: job_ratings(lg))]
    return jobs


def _loop(name, every, fn):
    while True:
        try:
            fn()
            JOBS[name] = dict(at=time.time(), every=every, error=None)
        except Exception as e:                      # one bad payload must not kill the feed
            log.warning("%s: %s", name, e)
            JOBS[name] = dict(at=JOBS.get(name, {}).get("at"), every=every, error=str(e)[:160])
            time.sleep(min(every, 15))
            continue
        time.sleep(every)


def start():
    store.flag("since") or store.flag("since", str(time.time()))
    for n, e, f in schedule():
        threading.Thread(target=_loop, args=(n, e, f), daemon=True, name=n).start()


def fresh(name):
    """A job's data may drive signals only if it succeeded recently."""
    j = JOBS.get(name)
    return bool(j and j["at"] and time.time() - j["at"] < max(90, 3 * j["every"]))


# ---------------------------------------------------------------- pricing the slate


def _index(lg):
    """Kalshi events by (Eastern date, team) so ESPN games can find them."""
    out = {}
    for kind in ("game", "spread", "total"):
        for e in RAW.get(f"{kind}_{lg}", []):
            head = e["event_ticker"].split("-")[1]
            try:
                day = datetime.strptime(head[:7], "%y%b%d").date().isoformat()
            except ValueError:
                continue
            teams = [norm(x) for x in e["title"].split(":")[0].split(" vs ")] if lg == "cfb" else [head[7:][:3], head[7:][3:6]]
            out[(kind, day, frozenset(teams))] = e
    return out


def signal(q, side, fair_yes, label, event, sources=None, derived=False):
    """Expected value of buying `side` at the best ask, after the taker fee."""
    price = q["ask"] if side == "yes" else (1 - q["bid"] if q["bid"] else None)
    size = q["ask_size"] if side == "yes" else q["bid_size"]
    if not price or not config.MIN_PRICE <= price <= config.MAX_PRICE or size < 1:
        return None
    p = fair_yes if side == "yes" else 1 - fair_yes
    ev = p - price - unit_fee(price)
    if ev < config.MIN_EDGE:
        return None
    agree = [k for k, v in (sources or {}).items()
             if v is not None and (v if side == "yes" else 1 - v) - price - unit_fee(price) > 0]
    f = min(kelly(p, price) * config.KELLY_FRACTION, config.MAX_ORDER_PCT)
    count = min(int(config.PAPER_BANKROLL * f / (price + unit_fee(price))), int(size))
    if count < 1:
        return None
    return dict(ticker=q["ticker"], label=label, side=side, price=round(price, 4), fair=round(p, 4), fee=round(unit_fee(price), 4),
                ev=round(ev, 4), roi=round(ev / (price + unit_fee(price)), 4), count=count, depth=int(size), event=event,
                grade="derived" if derived else "strong" if len(agree) >= 2 else "lean", agree=agree)


def register(q, label, event, fair, start, live, ok=False, kind="ladder", src=None):
    """ok: the fair price rests on fresh outside quotes, so EV computed from it means something.
    src: each outside source's own YES probability."""
    REG[q["ticker"]] = dict(ok=bool(ok), kind=kind, src=src or {}, label=label, event=event, fair=fair, start=start, live=live, mid=kalshi.mid(q), quote=q)


def build_game(g, lg, idx, poly):
    bt, keys, h, a = BT[lg], KEYS[lg], g["home"], g["away"]
    key = frozenset((h["abbr"], a["abbr"])) if lg == "nba" else frozenset((norm(h["name"]), norm(a["name"])))
    find = lambda kind: idx.get((kind, g["day"], key))
    is_home = lambda m, name: (m["ticker"].rsplit("-", 1)[1][:3] == h["abbr"]) if lg == "nba" else norm(name) == norm(h["name"])
    live, over, event = g["state"] == "in", g["state"] == "post", g["id"]
    out = dict(g, live=live, over=over, signals=[], arbs=[], k=None, spreads=[], totals=[])

    R = RAW.get(f"ratings_{lg}")
    model = None
    if R and R["R"]:
        hb, ab = R["b2b"].get(g["id"], (False, False))
        m, t = R["R"].predict(h["id"], a["id"], g["neutral"], hb, ab)
        model = dict(margin=round(m, 1), total=round(t, 1), p=phi(m / bt["sigma_margin_model"]), home_b2b=hb, away_b2b=ab)
    out["model"] = model

    ev, qh, qa = find("game"), None, None
    for m in ev["markets"] if ev else []:
        q = kalshi.quote(m)
        if is_home(m, q["label"]):
            qh = q
        else:
            qa = q
    mids = [x for x in (kalshi.mid(qh), 1 - kalshi.mid(qa) if kalshi.mid(qa) else None) if x]
    if qh and qa:
        out["k"] = dict(home=qh, away=qa, p=sum(mids) / len(mids) if mids else None, event=ev["event_ticker"])
    pm = polymarket.find(poly, h["nick"] if lg == "nba" else h["name"], a["nick"] if lg == "nba" else a["name"], g["start"])
    out["poly"] = pm
    dk = g["odds"] if not live and not over else None
    src = dict(kalshi=out["k"]["p"] if out["k"] else None, dk=dk["p_home"] if dk else None, poly=pm["p_home"] if pm else None)
    out["src"] = src
    cons = pool(src, config.VENUE_WEIGHTS)
    fair = None
    if cons and not live and not over:
        fair = expit(logit(cons) + (bt["lam"] * (logit(model["p"]) - logit(cons)) if model else 0))
    out["fair"], out["live_wp"] = fair, RAW.get(f"live_{lg}", {}).get(g["id"])

    outside = {k: v for k, v in src.items() if k != "kalshi"}
    usable = fair and not over and g["start"] > time.time() and fresh(f"game_{lg}") and \
        ((src["dk"] and fresh(f"slate_{lg}")) or (src["poly"] and fresh(f"poly_{lg}")))
    fav = float(np.sign(fair - .5)) if fair else 0.0
    link = lambda q, var, home=None, win=False: LEGS.update({q["ticker"]: dict(league=lg, game=event, var=var, home=home, fav=fav, win=win)})
    if qh and qa:
        link(qh, "margin", True, True)
        link(qa, "margin", False, True)
        register(qh, f"{h['name']} to win", event, fair, g["start"], live, usable, "moneyline", outside)
        register(qa, f"{a['name']} to win", event, 1 - fair if fair else None, g["start"], live, usable, "moneyline",
                 {k: 1 - v if v is not None else None for k, v in outside.items()})
        if not over:
            out["arbs"] += arb.two_way(f"{a['name']} at {h['name']}", qh, qa)
        if usable:
            flip = {k: 1 - v if v is not None else None for k, v in outside.items()}
            for team, opts in ((h, [(qh, "yes", fair, outside), (qa, "no", 1 - fair, flip)]),
                               (a, [(qa, "yes", 1 - fair, flip), (qh, "no", fair, outside)])):
                s = [x for x in (signal(q, sd, p, f"{team['name']} to win", event, o) for q, sd, p, o in opts) if x]
                if s:
                    out["signals"].append(max(s, key=lambda x: x["ev"]))

    title = f"{a['name']} at {h['name']}"
    if fair:
        sigma = scaled_sigma(bt["margin_shape"], dk.get("total") if dk else None)
        mu = margin_mu_for(fair, sigma, keys)
        if dk and dk.get("spread") is not None:
            mu = (mu - dk["spread"]) / 2
        pmf = margin_pmf(mu, sigma, keys)
        out["proj_margin"] = round(mu, 1)
    ladder_ok = usable and not bt.get("unproven")

    def rung(q, label, raw, kind):
        """Half our curve, half the market: a ladder rung is priced off a fitted shape, not observed."""
        md = kalshi.mid(q)
        p = expit((logit(raw) + logit(md)) / 2) if raw is not None and md else None
        ok = ladder_ok and fresh(f"{kind}_{lg}") and p and q["ask"] - q["bid"] <= 0.04
        register(q, label, event, p, g["start"], live, ok)
        if ok:
            out["signals"] += [s for s in (signal(q, sd, p, label if sd == "yes" else "Not: " + label, event, derived=True)
                                           for sd in ("yes", "no")) if s]
        return dict(q, fair=p, curve=raw)

    sp = find("spread")
    groups = {True: [], False: []}
    for m in sp["markets"] if sp else []:
        q = kalshi.quote(m)
        if q["strike"] is None or not (q["bid"] or q["ask"]):
            continue
        home = is_home(m, q["label"].split(" wins by")[0])
        raw = None
        if fair:
            raw = p_margin_over(pmf, q["strike"]) if home else p_margin_over(pmf[::-1], q["strike"])
        team = h if home else a
        link(q, "margin", home)
        groups[home].append(dict(rung(q, f"{team['name']} -{q['strike']:g}", raw, "spread"), home=home))
    for rows in groups.values():
        rows.sort(key=lambda r: r["strike"])
        if not over:
            out["arbs"] += arb.ladder(f"{title}: spread", rows)
    out["spreads"] = [r for rows in groups.values() for r in rows]

    tt = find("total")
    for m in tt["markets"] if tt else []:
        q = kalshi.quote(m)
        if q["strike"] is None or not (q["bid"] or q["ask"]):
            continue
        link(q, "total")
        raw = p_total_over(q["strike"], dk["total"], bt["total_shape"]) if fair and dk and dk.get("total") else None
        out["totals"].append(rung(q, f"Over {q['strike']:g} ({a['abbr']}-{h['abbr']})", raw, "total"))
    out["totals"].sort(key=lambda r: r["strike"])
    if not over:
        out["arbs"] += arb.ladder(f"{title}: total", out["totals"])
    if lg == "nba" and not over and PROP_WEIGHT:
        price_props(g, live, out)
    out["signals"].sort(key=lambda s: -s["ev"])
    return out


def price_props(g, live, out):
    """Player props: DraftKings' two-way line with the vig removed, against the same number on Kalshi."""
    day = datetime.fromisoformat(g["day"]).strftime("%y%b%d").upper()
    teams, listed = frozenset((g["home"]["abbr"], g["away"]["abbr"])), RAW.get("props_index", {})
    ok = not live and g["start"] > time.time() and fresh("props_kalshi") and fresh("props_dk")
    for key, v in RAW.get("props_dk", {}).get(g["id"], {}).items():
        m, dk = listed.get((day, teams, *key)), v.get("close")
        q = kalshi.quote(m) if m else None
        md = kalshi.mid(q)
        if not md or not dk:
            continue
        p = expit(logit(md) + PROP_WEIGHT * (logit(dk) - logit(md)))
        good = ok and q["bid"] and q["ask"] and q["ask"] - q["bid"] <= 0.10
        label = m["title"].replace(": ", " ")
        register(q, label, g["id"], p, g["start"], live, good, "prop", {"dk": dk})
        if good:
            out["signals"] += [s for s in (signal(q, sd, p, label if sd == "yes" else "Not: " + label, g["id"], {"dk": dk})
                                           for sd in ("yes", "no")) if s]


# ---------------------------------------------------------------- futures


def _fut(q, team, model, group, label, logo=None):
    register(q, label, group, model, None, False)
    md = kalshi.mid(q)
    return dict(ticker=q["ticker"], team=team, label=label, model=round(model, 4), bid=q["bid"], ask=q["ask"],
                bid_size=q["bid_size"], ask_size=q["ask_size"], mid=md, gap=round(model - md, 4) if md else None, volume=q["volume"])


def near_misses(games, n=12):
    """Best available price in each upcoming game, whether or not it clears the bar."""
    best = {}
    names = {g["id"]: f"{g['away']['name']} at {g['home']['name']}" for g in games if not g["live"] and not g["over"]}
    for r in REG.values():
        q, p = r["quote"], r["fair"]
        if r["event"] not in names or p is None or not (q["bid"] and q["ask"]):
            continue
        for side, price, fair in (("yes", q["ask"], p), ("no", 1 - q["bid"], 1 - p)):
            if config.MIN_PRICE <= price <= config.MAX_PRICE:
                x = dict(label=r["label"] if side == "yes" else "Not: " + r["label"], side=side, price=round(price, 4), fair=round(fair, 4),
                         ev=round(fair - price - unit_fee(price), 4), match=names[r["event"]])
                if x["ev"] > best.get(r["event"], {"ev": -9})["ev"]:
                    best[r["event"]] = x
    return sorted(best.values(), key=lambda x: -x["ev"])[:n]


# ---------------------------------------------------------------- the $1,000 ladder


def current_run():
    """The latest attempt, rebuilt from the paper ledger every time so its state can't drift."""
    fs = store.rows(ladder=True)[::-1]
    n = max([f["run"] for f in fs], default=1)
    cost = lambda f: round(f["count"] * f["price"] + f["fee"], 2)
    at = lambda k: ladder.next_step([(cost(f), f["payout"]) for f in fs if f["run"] == k and f["payout"] is not None])
    run = at(n)
    if run["step"] in ("out", "done"):
        n, run = n + 1, at(n + 1)
    mine = [dict(f, cost=cost(f)) for f in fs if f["run"] == n]
    return n, run, mine


def _offers():
    """Every pregame price with a trustworthy fair value, both sides."""
    now = time.time()
    for t, r in list(REG.items()):
        q = r["quote"]
        if not r["ok"] or r["live"] or not r["start"] or r["start"] < now or not (q["bid"] and q["ask"]):
            continue
        for side, price, size, fair in (("yes", q["ask"], q["ask_size"], r["fair"]), ("no", 1 - q["bid"], q["bid_size"], 1 - r["fair"])):
            yield t, r, side, round(price, 4), int(size), fair


def _row(t, r, side, price, size, fair, step):
    roi, (need, why) = fair / (price + unit_fee(price)) - 1, ladder.bar(r["kind"], price, side, r["src"], step)
    return dict(ticker=t, side=side, label=r["label"] if side == "yes" else "Not: " + r["label"], price=price, fair=round(fair, 4), roi=round(roi, 4),
                size=size, need=need, why=why, play=roi >= need, start=r["start"], event=r["event"], kind=r["kind"])


def scan(per_band=6):
    """Best EV on the board for each kind of bet the ladder makes."""
    first, second = ladder.band(10), ladder.band(12)
    bands = {"first": first, "second": second, "climb": (ladder.band(1.75)[0], ladder.band(1.28)[1])}
    out = {k: [] for k in bands}
    for t, r, side, price, size, fair in _offers():
        for k, (lo, hi) in bands.items():
            if lo <= price <= hi:
                out[k].append(_row(t, r, side, price, size, fair, k))
    for k, v in out.items():
        v.sort(key=lambda p: -p["roi"])
        store.saw([dict(p, phase=k) for p in v if p["play"]])
    return {k: dict(band=bands[k], n=len(v), best=v[:per_band]) for k, v in out.items()}


_run_lock = threading.Lock()


def ladder_bet(ticker, side):
    """Places the ladder's next bet on this contract, on paper, at the stake the plan calls for."""
    with _run_lock:
        q, now = REG.get(ticker), time.time()
        if not q or side not in ("yes", "no"):
            raise Rejected("That market isn't on the board.")
        if store.flag("halt") == "1":
            raise Rejected("Trading is halted. Turn it back on in the Account tab.")
        if not q["ok"] or q["live"] or not q["start"] or q["start"] < now:
            raise Rejected("There is no fresh fair price for that market, so its EV can't be checked.")
        n, run, mine = current_run()
        if any(f["payout"] is None for f in mine):
            raise Rejected("The ladder already has a bet open. The next one depends on how it finishes.")
        book = kalshi.orderbook(ticker)["buy_yes" if side == "yes" else "buy_no"]
        if not book:
            raise Rejected("Nobody is offering that side right now.")
        (price, size), fair, (lo, hi) = book[0], q["fair"] if side == "yes" else 1 - q["fair"], run["band"]
        unit = price + unit_fee(price)
        if not lo <= price <= hi:
            raise Rejected(f"This step needs a payout near {run['payout']:.2f}x, so {lo * 100:.1f}¢ to {hi * 100:.1f}¢. The price is {price * 100:.1f}¢.")
        need, _ = ladder.bar(q["kind"], price, side, q["src"], run["step"])
        roi, count = fair / unit - 1, int(run["stake"] / unit)
        if roi < need:
            raise Rejected(f"That is {roi:+.1%} EV at the current price. This bet needs +{need:.0%}.")
        if count < 1 or size < count:
            raise Rejected(f"This needs {count:,} contracts and only {int(size):,} are offered at {price * 100:.1f}¢.")
        label = q["label"] if side == "yes" else "Not: " + q["label"]
        store.record(ticker, q["event"], label, side, count, price, fair, q["start"], n)
        return dict(count=count, price=price, cost=round(count * unit, 2), pays=count, roi=round(roi, 4))


# ---------------------------------------------------------------- combos


def combo_games():
    """Upcoming games and every leg that can go in a combo, at Kalshi's own midpoint."""
    st, out, props_by = state(), [], {}
    for (day, teams, *_), m in RAW.get("props_index", {}).items():
        props_by.setdefault((day, teams), []).append(m)
    for lg, d in st["desks"].items():
        for g in d["games"]:
            if g["live"] or g["over"] or g["start"] < time.time():
                continue
            legs = []
            for t, r in list(REG.items()):
                if r["event"] == g["id"] and t in LEGS and r["kind"] != "prop":
                    legs.append(dict(LEGS[t], q=r["quote"], label=r["label"], group="Winner and spread" if LEGS[t]["var"] == "margin" else "Total"))
            if lg == "nba":
                key = (datetime.fromisoformat(g["day"]).strftime("%y%b%d").upper(), frozenset((g["home"]["abbr"], g["away"]["abbr"])))
                for m in props_by.get(key, []):
                    x = combo.leg(m["ticker"], "yes", .5)
                    if x:
                        name = m["title"].split(":")[0]
                        legs.append(dict(league=lg, game=g["id"], var="stat", home=x["home"], stat=x["stat"], player=x["player"], fav=0.0,
                                         q=kalshi.quote(m), label=m["title"].replace(": ", " "), group=name))
            ok = []
            for x in legs:
                q = x.pop("q")
                p = kalshi.mid(q)
                if p and q["ask"] - q["bid"] <= .06 and .03 < p < .97:
                    ok.append(dict(x, ticker=q["ticker"], p=round(p, 4), strike=q["strike"]))
            if ok:
                out.append(dict(id=g["id"], league=lg, name=f"{g['away']['name']} at {g['home']['name']}", start=g["start"], legs=ok,
                                points=roles(ok, g["fair"] or (g["k"] or {}).get("p")) if lg == "nba" else {}))
    return out


def roles(legs, p_home):
    """Marks each player as his team's best, second or third, or one of the rest, by his points line. Returns those lines."""
    out = {}
    for home in (True, False):
        by: dict = {}
        for x in legs:
            if x["var"] == "stat" and x["home"] == home and x["stat"] == "PTS":
                by.setdefault(x["player"], []).append((x["strike"], x["p"]))
        pts = {k: round(combo.middle(v), 1) for k, v in by.items()}
        if not p_home or not pts:
            continue
        underdog = (p_home if home else 1 - p_home) < .5
        role = combo.rank(pts, underdog)
        for x in legs:
            if x["var"] == "stat" and x["home"] == home:
                x["role"] = role.get(x["player"], ("dog" if underdog else "fav") + " 3")
        out["home" if home else "away"] = pts
    return out


def _take(x, side):
    return dict(x, over=side == "yes", side=side, p=x["p"] if side == "yes" else 1 - x["p"])


def combo_price(picks, games=None):
    if not 2 <= len(picks) <= 10:
        raise Rejected("Pick from 2 to 10 legs.")
    known = {x["ticker"]: x for g in games or combo_games() for x in g["legs"]}
    if any(t not in known or side not in ("yes", "no") for t, side in picks):
        raise Rejected("One of those legs isn't on the board any more. Take it out and try again.")
    if len({t for t, _ in picks}) < len(picks):
        raise Rejected("The same leg is in there twice.")
    legs = [_take(known[t], side) for t, side in picks]
    r = combo.price(legs, CORR)
    if r["p"] < 1e-4:
        raise Rejected("Those legs can't realistically all happen together.")
    names, c = [x["label"] if x["over"] else "Not: " + x["label"] for x in legs], combo.matrix(legs, CORR)
    pairs = sorted(((round(float(c[i, j]), 3), names[i], names[j]) for i in range(len(legs)) for j in range(i) if abs(c[i, j]) >= .01),
                   key=lambda v: -abs(v[0]))
    return dict(p=round(r["p"], 5), alone=round(r["alone"], 5), lift=round(r["lift"], 3), legs=[dict(label=n, p=round(x["p"], 4)) for n, x in zip(names, legs)],
                pairs=pairs[:8], need=combo.terms(r["p"]))


def job_builds():
    """For each shot size, the combos where the links help most: true chance far above what multiplying gives."""
    if not RAW.get("props_index"):
        raise RuntimeError("waiting for props")          # retried in seconds instead of minutes
    rng, found = np.random.default_rng(), {"10": [], "12": []}
    for g in combo_games():
        if g["league"] != "nba" or g["start"] > time.time() + 36 * 3600:
            continue
        by: dict = {}
        for x in g["legs"]:
            if x["var"] == "stat" and .2 <= x["p"] <= .85:
                by.setdefault(x["player"], {}).setdefault(x["stat"], []).append(x)
        extra = [x for x in g["legs"] if x["var"] != "stat" and .2 <= x["p"] <= .85]
        stars = [v for v in by.values() if len(v) >= 2]
        for _ in range(500 if stars else 0):
            who, side = stars[int(rng.integers(len(stars)))], "yes" if rng.random() < .75 else "no"
            stats = rng.permutation(list(who))[:int(rng.integers(2, 4))]
            legs = [_take(who[k][int(rng.integers(len(who[k])))], side) for k in stats]
            if extra and rng.random() < .6:
                x = extra[int(rng.integers(len(extra)))]
                mine = x["var"] == "total" or x["home"] == legs[0]["home"]
                legs.append(_take(x, side if mine else "no" if side == "yes" else "yes"))
            if not .03 < np.prod([x["p"] for x in legs]) < .13:
                continue
            r = combo.price(legs, CORR, 20_000)
            for k in found:
                if 1.05 <= r["p"] * float(k) <= 1.3 and r["lift"] >= 1.15:
                    found[k].append((r["lift"], legs, g))
    out = {}
    for k, v in found.items():
        used, out[k] = set(), []
        for _, legs, g in sorted(v, key=lambda x: -x[0]):
            if legs[0]["player"] in used:
                continue
            used.add(legs[0]["player"])
            try:
                out[k].append(dict(combo_price([(x["ticker"], x["side"]) for x in legs], [g]), game=g["name"], start=g["start"],
                                   picks=[[x["ticker"], x["side"]] for x in legs]))
            except Rejected:
                continue
            if len(out[k]) == 5:
                break
    RAW["builds"] = out


DOG_CLEAR = DOG_TEST["clear"] if DOG_TEST else 4.0     # points ahead of the next teammate


def dog_plays():
    """Every upcoming NBA underdog with a clear best player: the team to win plus his points, priced as one bet."""
    out = []
    for g in combo_games():
        if g["league"] != "nba":
            continue
        win = {x["home"]: x for x in g["legs"] if x.get("win")}
        for home, x in win.items():
            pts = sorted(g["points"].get("home" if home else "away", {}).items(), key=lambda v: -v[1])
            if x["p"] >= .5 or len(pts) < 2 or pts[0][1] - pts[1][1] < DOG_CLEAR:
                continue
            opts, star = [], sorted((y for y in g["legs"] if y["var"] == "stat" and y["stat"] == "PTS" and y["player"] == pts[0][0]), key=lambda y: y["strike"])
            for y in star:
                r = combo.price([_take(x, "yes"), _take(y, "yes")], CORR)
                if r["p"] >= .01:
                    opts.append(dict(points=int(y["strike"] + .5), over=y["p"], p=round(r["p"], 4), alone=round(r["alone"], 4), need=combo.terms(r["p"]),
                                     legs=[dict(ticker=z["ticker"], side="yes", label=z["label"]) for z in (x, y)]))
            if opts:
                out.append(dict(game=g["name"], start=g["start"], team=x["label"].replace(" to win", ""), win=x["p"], player=star[0]["group"], line=pts[0][1],
                                gap=round(pts[0][1] - pts[1][1], 1), opts=opts))
    return sorted(out, key=lambda v: v["start"])


def dog_state():
    return dict(plays=dog_plays(), test=DOG_TEST, waiting=not RAW.get("props_index"), clear=DOG_CLEAR,
                real=next((r for r in (COMBO_TEST or {}).get("groups", []) if r["name"].startswith("Underdog +")), None))


def combo_state():
    games = combo_games()
    known = {x["ticker"]: x for g in games for x in g["legs"]}

    def current(b):
        """Builds are found every two minutes. Prices move faster than that, and legs come off the board."""
        if any(t not in known for t, _ in b["picks"]):
            return None
        if all(abs(_take(known[t], side)["p"] - x["p"]) < 1e-4 for (t, side), x in zip(b["picks"], b["legs"])):
            return b
        try:
            return dict(b, **combo_price(b["picks"], games))
        except Rejected:
            return None

    return dict(games=games, builds={k: [x for x in map(current, v) if x] for k, v in RAW.get("builds", {}).items()}, test=COMBO_TEST, corr={lg: dict(dict(games=v.get("games")) if lg != "nba" else _ROLES, table=CORR[lg])
                for lg, v in _corr.items() if isinstance(v, dict)})


def ladder_combo(picks, pays):
    """Uses a combo as the ladder's next bet, on paper, at the total payout the user was offered."""
    with _run_lock:
        n, run, mine = current_run()
        if store.flag("halt") == "1":
            raise Rejected("Trading is halted. Turn it back on in the Account tab.")
        if any(f["payout"] is None for f in mine):
            raise Rejected("The ladder already has a bet open. The next one depends on how it finishes.")
        games = combo_games()
        r = combo_price(picks, games)
        if not run["payout"] * .95 <= pays <= run["payout"] * 1.10:
            raise Rejected(f"This step needs a payout near {run['payout']:.2f}x. These odds pay {pays:.2f}x.")
        ev, tickers = r["p"] * pays - 1, {t for t, _ in picks}
        if ev < .15:
            raise Rejected(f"That is {ev:+.1%} EV. Combos need +15%, so at least {r['need']['pays']:.2f}x.")
        count, start = round(run["stake"] * pays, 2), min(g["start"] for g in games if tickers & {x["ticker"] for x in g["legs"]})
        name = "COMBO:" + "&".join(f"{t}={s}" for t, s in picks)
        store.record(name, "combo", " + ".join(x["label"] for x in r["legs"]), "yes", count, 1 / pays, r["p"], start, n, free=True)
        return dict(stake=run["stake"], pays=count, ev=round(ev, 4))


def plays(climbs=False):
    """The ladder's next step and the best prices for it. climbs adds the best few prices at every cent, for a page that can't ask again."""
    state()                                          # makes sure the board has been priced
    n, run, mine = current_run()
    lo, hi = run.get("band") or (1, 0)
    now = sorted((_row(*x, run["step"]) for x in _offers() if lo <= x[3] <= hi), key=lambda p: -p["roi"])
    out = dict(ladder.table(COSTS), run=run, runs=n, bets=mine, open=next((f for f in mine if f["payout"] is None), None),
               now=now[:8], now_n=len(now), scan=scan(), seen=store.seen(), since=float(store.flag("since") or time.time()), props=PROPS, costs=COSTS,
               cheap=next((f for f in (COMBO_TEST or {}).get("floors", []) if f["floor"] == 0 and f["n"] >= 30 and f["ret"] < 0), None))
    if climbs:
        by: dict = {}
        for x in _offers():
            if .15 <= x[3] <= .97:
                by.setdefault(int(x[3] * 100), []).append(_row(*x, "climb"))
        out["climbs"] = [p for v in by.values() for p in sorted(v, key=lambda p: -p["roi"])[:4]]
    return out


def build_cfp(games):
    R = RAW.get("ratings_cfb")
    if not R or not R["R"]:
        return None
    po = [g for g in games if "College Football Playoff" in g["notes"]]
    qf = [g for g in po if "Quarterfinal" in g["notes"]]
    if len(qf) != 4 or any(g["home"]["rank"] not in futures.SEMI_OF_SEED or g["away"]["id"].startswith("-") for g in qf):
        return dict(first=[g["id"] for g in po if "First Round" in g["notes"]], ready=False)

    def p_home(g):
        if g["over"] or g["done"]:
            return 1.0 if g["home"]["winner"] else 0.0
        return g["fair"] or g["live_wp"] or (g["src"]["kalshi"] or (g["model"]["p"] if g["model"] else 0.5))

    info = {g[s]["id"]: g[s] for g in qf for s in ("home", "away")}
    known = {}
    for g in po:
        if ("Semifinal" in g["notes"] or "National Championship" in g["notes"]) and not g["home"]["id"].startswith("-") \
                and not g["away"]["id"].startswith("-"):
            p = p_home(g)
            known[(g["home"]["id"], g["away"]["id"])], known[(g["away"]["id"], g["home"]["id"])] = p, 1 - p
    sd = (BT["cfb"]["sigma_margin_model"] ** 2 + 2 * 3.0 ** 2) ** 0.5
    beats = lambda x, y: known.get((x, y), phi((strength("cfb", x) - strength("cfb", y)) / sd))
    qs = [dict(seed=g["home"]["rank"], a=g["home"]["id"], b=g["away"]["id"], p_a=p_home(g), game=g["id"]) for g in qf]
    r = futures.cfp(qs, beats)

    names, tables, arbs = {norm(t["name"]): i for i, t in info.items()}, {}, []
    F = RAW.get("futures_cfb", {})
    quotes = {}
    for key, dist, verb in (("title", r["title"], "wins the title"), ("final", r["final"], "makes the final"),
                            ("semi", r["semi"], "makes the semifinals")):
        rows = []
        for m in (F.get(key) or [{"markets": []}])[0]["markets"]:
            q = kalshi.quote(m)
            tid = names.get(norm(q["label"]))
            if tid and (q["bid"] or q["ask"]):
                quotes[(key, tid)] = q
                rows.append(_fut(q, tid, dist[tid], f"cfp-{key}", f"{info[tid]['name']} {verb}"))
        tables[key] = sorted(rows, key=lambda x: -x["model"])
        arbs += arb.exclusive(f"CFP {key}", [quotes[k] for k in quotes if k[0] == key], dict(title=1, final=2, semi=4)[key])
    rows = []
    for m in (F.get("matchup") or [{"markets": []}])[0]["markets"]:
        q = kalshi.quote(m)
        pair = [names.get(norm(x)) for x in q["label"].split(" vs ")]
        if len(pair) == 2 and all(pair) and (q["bid"] or q["ask"]):
            p = r["matchup"].get(tuple(pair), r["matchup"].get(tuple(pair[::-1])))
            if p:
                rows.append(_fut(q, "", p, "cfp-matchup", f"{q['label']} final"))
    tables["matchup"] = sorted(rows, key=lambda x: -x["model"])
    for tid, t in info.items():
        for narrow, broad, why in (("title", "final", "Winning the title means making the final."),
                                   ("final", "semi", "Making the final means making the semifinals."),
                                   ("title", "semi", "Winning the title means making the semifinals.")):
            if (narrow, tid) in quotes and (broad, tid) in quotes:
                arbs += arb.implies(f"{t['name']}: {narrow} vs {broad}", why, quotes[(narrow, tid)], quotes[(broad, tid)])
    teams = [dict(id=i, name=t["name"], abbr=t["abbr"], color=t["color"], seed=t["rank"], semi=r["semi"][i], final=r["final"][i],
                  title=r["title"][i], strength=round(strength("cfb", i), 1)) for i, t in info.items()]
    return dict(ready=True, quarters=qs, teams=teams, tables=tables, arbs=arbs,
                first=[g["id"] for g in po if "First Round" in g["notes"]],
                later=[dict(id=g["id"], notes=g["notes"], status=g["status"], start=g["start"]) for g in po
                       if "Semifinal" in g["notes"] or "National Championship" in g["notes"]])


def build_nba_futures():
    sim = RAW.get("sim_nba")
    if not sim:
        return None
    F, tables, quotes, arbs = RAW.get("futures_nba", {}), {}, {}, []
    for key, dist, verb in (("title", sim["title"], "wins the title"), ("east", sim["conf"], "wins the East"),
                            ("west", sim["conf"], "wins the West"), ("playoffs", sim["playoffs"], "makes the playoffs")):
        rows = []
        for m in (F.get(key) or [{"markets": []}])[0]["markets"]:
            q, t = kalshi.quote(m), m["ticker"].rsplit("-", 1)[1]
            if t in dist and (q["bid"] or q["ask"]):
                quotes[(key, t)] = q
                rows.append(_fut(q, t, dist[t], f"nba-{key}", f"{q['label']} {verb}"))
        tables[key] = sorted(rows, key=lambda x: -x["model"])
        if key != "playoffs":
            arbs += arb.exclusive(f"NBA {key}", [quotes[k] for k in quotes if k[0] == key])
    rows = []
    for e in F.get("wins", []):
        t = e["event_ticker"].split("-")[1][2:]
        hist, rungs = sim["wins_hist"].get(t), []
        for m in e["markets"]:
            q = kalshi.quote(m)
            if hist and q["strike"] is not None and (q["bid"] or q["ask"]):
                k = int(q["strike"])
                rungs.append(q)
                rows.append(_fut(q, t, sum(hist[k:]) / sim["sims"], f"nba-wins-{t}", f"{t} {k}+ wins"))
        arbs += arb.ladder(f"{t} season wins", sorted(rungs, key=lambda q: q["strike"]))
    tables["wins"] = sorted((r for r in rows if r["bid"] and r["ask"] and r["ask"] - r["bid"] <= 0.06 and 0.04 < r["mid"] < 0.96),
                            key=lambda r: -abs(r["gap"]))
    for t in NBA:
        conf = "east" if t in sim["east"] else "west"
        for narrow, broad, why in (("title", conf, "The champion has to win its conference."),
                                   (conf, "playoffs", "A conference winner has to make the playoffs.")):
            if (narrow, t) in quotes and (broad, t) in quotes:
                arbs += arb.implies(f"{t}: {narrow} vs {broad}", why, quotes[(narrow, t)], quotes[(broad, t)])
    teams = [dict(abbr=t, record=sim["record"][t], net=round(sim["net"][t], 1), wins=round(sim["wins_mean"][t], 1),
                  playoffs=sim["playoffs"][t], conf=sim["conf"][t], title=sim["title"][t], east=t in sim["east"]) for t in NBA]
    return dict(teams=sorted(teams, key=lambda t: -t["net"]), tables=tables, arbs=arbs, sims=sim["sims"], games_left=sim["games_left"])


# ---------------------------------------------------------------- the state the UI reads

_state, _state_at, _state_lock = None, 0.0, threading.Lock()


def state():
    global _state, _state_at
    with _state_lock:
        if _state and time.time() - _state_at < 3:
            return _state
        desks = {}
        for lg in config.LEAGUES:
            idx, poly = _index(lg), RAW.get(f"poly_{lg}", [])
            games = []
            for g in RAW.get(f"slate_{lg}", []):
                if g["home"]["id"].startswith("-") or g["away"]["id"].startswith("-"):
                    g = dict(g, tbd=True)
                try:
                    games.append(build_game(g, lg, idx, poly))
                except Exception:
                    log.exception("pricing %s", g["id"])
            desks[lg] = dict(games=sorted(games, key=lambda g: (g["over"], g["start"])))
        desks["cfb"]["cfp"] = build_cfp(desks["cfb"]["games"])
        desks["nba"]["futures"] = build_nba_futures()
        desks["nba"]["injuries"] = RAW.get("injuries", {})
        for d in desks.values():
            d["games"] = [g for g in d["games"] if not g.get("tbd")]
        arbs = [a for lg in desks for g in desks[lg]["games"] for a in g["arbs"]]
        for x in (desks["cfb"]["cfp"], desks["nba"]["futures"]):
            arbs += (x or {}).get("arbs", [])
        sig = sorted((dict(s, league=lg, game=g["id"], match=f"{g['away']['name']} at {g['home']['name']}", start=g["start"])
                      for lg in desks for g in desks[lg]["games"] for s in g["signals"]), key=lambda s: -s["ev"])
        _state = dict(at=time.time(), desks=desks, signals=sig, near=near_misses([g for d in desks.values() for g in d["games"]]),
                      arbs=sorted(arbs, key=lambda a: -a["profit"]),
                      health=http.HEALTH, jobs=JOBS, backtest={k: {x: y for x, y in v.items() if x not in ("key_numbers", "margin_shape", "total_shape")} for k, v in BT.items()},
                      has_key=kalshi.has_key(), halted=store.flag("halt") == "1", limits=dict(
                          bankroll=config.PAPER_BANKROLL, order=config.MAX_ORDER_PCT, event=config.MAX_EVENT_PCT,
                          total=config.MAX_TOTAL_PCT, kelly=config.KELLY_FRACTION))
        _state_at = time.time()
        return _state


# ---------------------------------------------------------------- orders


class Rejected(Exception):
    pass


def _limits(cost, bankroll, open_cost, event_cost):
    for spent, pct, what in ((cost, config.MAX_ORDER_PCT, "one order"), (event_cost + cost, config.MAX_EVENT_PCT, "one game"),
                             (open_cost + cost, config.MAX_TOTAL_PCT, "everything open")):
        if spent > pct * bankroll + 1e-6:
            raise Rejected(f"That would put ${spent:,.2f} on {what}. The limit is ${pct * bankroll:,.2f} ({pct:.0%} of bankroll).")


def order(venue, ticker, side, count, price):
    q = REG.get(ticker)
    if not q:
        raise Rejected("That market isn't on the board.")
    if store.flag("halt") == "1":
        raise Rejected("Trading is halted. Turn it back on in the Account tab.")
    if side not in ("yes", "no") or not 0.01 <= price <= 0.99 or not 1 <= count <= 100_000 or count != int(count):
        raise Rejected("Check the order: whole contracts, and a price from 1 to 99 cents.")
    cost = count * (price + unit_fee(price))
    if venue == "demo":
        b = kalshi.demo("GET", "/portfolio/balance")
        cash, held = float(b["balance_dollars"]), float(b.get("portfolio_value_dollars") or 0)
        pos = kalshi.demo("GET", "/portfolio/positions", dict(limit=200)).get("market_positions", [])
        same = sum(float(p["market_exposure_dollars"]) for p in pos if (REG.get(p["ticker"]) or {}).get("event") == q["event"])
        _limits(cost, cash + held, sum(float(p["market_exposure_dollars"]) for p in pos), same)
        r = kalshi.demo_order(ticker, side, count, price)
        got = float(r["fill_count"])
        return dict(venue="demo", id=r["order_id"], filled=got, resting=float(r["remaining_count"]))
    s = store.summary()
    if cost > s["cash"]:
        raise Rejected(f"That costs ${cost:,.2f} and the paper account has ${s['cash']:,.2f}.")
    open_ = store.rows(open_only=True)
    _limits(cost, config.PAPER_BANKROLL, s["open_cost"], sum(f["count"] * f["price"] + f["fee"] for f in open_ if f["event"] == q["event"]))
    book = kalshi.orderbook(ticker)
    filled, avg = walk(book["buy_yes" if side == "yes" else "buy_no"], count, price)
    filled = int(filled)
    if filled < 1:
        raise Rejected(f"Nobody is offering at {price * 100:.0f}¢ or better right now, so nothing filled.")
    fair = q["fair"] if side == "yes" or q["fair"] is None else 1 - q["fair"]
    label = q["label"] if side == "yes" else "Not: " + q["label"]
    f = store.record(ticker, q["event"], label, side, filled, avg, fair, q["start"])
    return dict(venue="paper", filled=filled, price=avg, fee=f, resting=0)


def portfolio():
    fills, value = store.rows(), 0.0
    for f in fills:
        q = REG.get(f["ticker"])
        f["mark"] = None
        if f["payout"] is None:
            # value at what we could sell for now, not at the midpoint
            if q and q["quote"]["bid"] and q["quote"]["ask"]:
                f["mark"] = q["quote"]["bid"] if f["side"] == "yes" else 1 - q["quote"]["ask"]
            value += f["count"] * (f["mark"] if f["mark"] is not None else f["price"])
    s = store.summary()
    out = dict(paper=dict(s, equity=s["cash"] + value, fills=fills), demo=None, demo_error=None)
    if kalshi.has_key():
        try:
            pos = kalshi.demo("GET", "/portfolio/positions", dict(limit=200)).get("market_positions", [])
            out["demo"] = dict(balance=kalshi.demo("GET", "/portfolio/balance"),
                               orders=kalshi.demo("GET", "/portfolio/orders", dict(status="resting", limit=100)).get("orders", []),
                               positions=[p for p in pos if float(p["position_fp"])])
        except Exception as e:
            out["demo_error"] = str(e)[:300]
    return out
