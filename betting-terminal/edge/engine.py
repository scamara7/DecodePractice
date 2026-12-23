"""Keeps every source fresh in the background and turns them into fair prices and signals."""
import json
import logging
import threading
import time
from datetime import datetime

from . import arb, config, espn, funnel, futures, http, kalshi, polymarket, ratings, store
from .names import NBA, norm
from .pricing import (expit, kelly, logit, margin_mu_for, margin_pmf, p_margin_over, p_total_over, phi, pool, scaled_sigma,
                      unit_fee, walk)

import numpy as np

log = logging.getLogger("edge")
RAW: dict = {}              # latest payload from each job
REG: dict[str, dict] = {}   # ticker -> what we know about it, used to validate orders
JOBS: dict[str, dict] = {}
FUT_AT: dict[tuple, float] = {}  # when each futures series last loaded


def backtest(league):
    f = config.DATA / f"backtest_{league}.json"
    if f.exists():
        return json.loads(f.read_text())
    log.warning("no backtest for %s: spread and total signals stay off until you run edge.backtest", league)
    flat = dict(s=14.5, g=0.0, line=100.0, z=[-9, 9])
    return dict(lam=0.0, sigma_margin_model=14.5, margin_shape=flat, total_shape=flat, key_numbers=None, unproven=True)


BT = {lg: backtest(lg) for lg in config.LEAGUES}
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
    """Each series stands alone, so one failure doesn't throw away the rest."""
    have, failed = dict(RAW.get(f"futures_{lg}", {})), None
    for k, series in config.FUTURES[lg].items():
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


def job_paper():
    fills = store.rows(open_only=True)
    for t in {f["ticker"] for f in fills}:
        q = REG.get(t)
        if q and q.get("mid") and not q["live"]:
            store.mark_close(t, q["mid"])


def job_scan():
    state()
    scan_bands()


def job_settle():
    open_ = sorted({f["ticker"] for f in store.rows(open_only=True)})
    for t, m in (kalshi.markets(open_) if open_ else {}).items():
        if m.get("status") in ("finalized", "settled") or m.get("settlement_ts"):
            v = m.get("settlement_value_dollars")
            v = float(v) if v not in (None, "") else {"yes": 1.0, "no": 0.0}.get(m.get("result"))
            if v is not None:
                store.settle(t, v)


def _set(key, fn, *a):
    RAW[key] = fn(*a)


def schedule():
    jobs = [("injuries", 600, lambda: _set("injuries", espn.injuries)), ("paper", 20, job_paper), ("settle", 90, job_settle),
            ("scan", 30, job_scan)]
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


def register(q, label, event, fair, start, live, ok=False):
    """ok: the fair price rests on fresh outside quotes, so EV computed from it means something."""
    REG[q["ticker"]] = dict(ok=bool(ok), label=label, event=event, fair=fair, start=start, live=live, mid=kalshi.mid(q), quote=q)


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
    if qh and qa:
        register(qh, f"{h['name']} to win", event, fair, g["start"], live, usable)
        register(qa, f"{a['name']} to win", event, 1 - fair if fair else None, g["start"], live, usable)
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
        raw = p_total_over(q["strike"], dk["total"], bt["total_shape"]) if fair and dk and dk.get("total") else None
        out["totals"].append(rung(q, f"Over {q['strike']:g} ({a['abbr']}-{h['abbr']})", raw, "total"))
    out["totals"].sort(key=lambda r: r["strike"])
    if not over:
        out["arbs"] += arb.ladder(f"{title}: total", out["totals"])
    out["signals"].sort(key=lambda s: -s["ev"])
    return out


# ---------------------------------------------------------------- futures


def _fut(q, team, model, group, label, logo=None):
    register(q, label, group, model, None, False)
    md = kalshi.mid(q)
    return dict(ticker=q["ticker"], team=team, label=label, model=round(model, 4), bid=q["bid"], ask=q["ask"],
                bid_size=q["bid_size"], ask_size=q["ask_size"], mid=md, gap=round(model - md, 4) if md else None, volume=q["volume"])


def near_misses(games, n=12):
    """Best available price in each upcoming game, whether or not it clears the bar."""
    best = {}
    names = {g["id"]: f"{g['away']['abbr']} @ {g['home']['abbr']}" for g in games if not g["live"] and not g["over"]}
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


def scan_bands(per_band=6):
    """Best EV on the board inside each of the funnel's price bands."""
    out, now = {k: [] for k in funnel.PHASES}, time.time()
    for t, r in list(REG.items()):
        q = r["quote"]
        if not r["ok"] or r["live"] or not r["start"] or r["start"] < now or not (q["bid"] and q["ask"]):
            continue
        for side, price, size, fair in (("yes", q["ask"], q["ask_size"], r["fair"]), ("no", 1 - q["bid"], q["bid_size"], 1 - r["fair"])):
            roi = fair / (price + unit_fee(price)) - 1
            for k, b in funnel.PHASES.items():
                if b["lo"] - 1e-9 <= price <= b["hi"] + 1e-9:
                    out[k].append(dict(ticker=t, side=side, phase=k, label=r["label"] if side == "yes" else "Not: " + r["label"],
                                       price=round(price, 4), fair=round(fair, 4), roi=round(roi, 4), size=int(size),
                                       start=r["start"], event=r["event"]))
    counts = {k: len(v) for k, v in out.items()}
    for v in out.values():
        v.sort(key=lambda p: -p["roi"])
    store.saw([p for v in out.values() for p in v if p["roi"] >= funnel.MIN_ROI])
    return dict(best={k: v[:per_band] for k, v in out.items()}, counts=counts)


def groups():
    """The 50 groups, rebuilt from the paper ledger every time so state can't drift."""
    by = {}
    for f in reversed(store.rows()):
        if f["grp"] is not None:
            by.setdefault(f["grp"], []).append(f)
    out = []
    for i in range(1, funnel.GROUPS + 1):
        fs = by.get(i, [])
        cost = lambda f: f["count"] * f["price"] + f["fee"]
        g = funnel.next_bet([(cost(f), f["payout"]) for f in fs if f["payout"] is not None])
        op = next((f for f in fs if f["payout"] is None), None)
        g.update(id=i, bets=len(fs), open=dict(label=op["label"], cost=round(cost(op), 2), pays=op["count"], event=op["event"]) if op else None)
        out.append(g)
    return out


_funnel_lock = threading.Lock()


def funnel_bet(ticker, side, phase):
    """Places the next waiting group in `phase` on this contract, at the plan's stake, on paper."""
    with _funnel_lock:
        q, band, now = REG.get(ticker), funnel.PHASES.get(phase), time.time()
        if not q or not band or side not in ("yes", "no"):
            raise Rejected("That market isn't on the board.")
        if store.flag("halt") == "1":
            raise Rejected("Trading is halted. Turn it back on in the Account tab.")
        if not q["ok"] or q["live"] or not q["start"] or q["start"] < now:
            raise Rejected("There is no fresh fair price for that market, so its EV can't be checked.")
        gs = groups()
        if any(g["open"] and g["open"]["event"] == q["event"] for g in gs):
            raise Rejected("Another group already has this game. Groups that share a game win and lose together, "
                           "which defeats the point of having 50.")
        g = next((g for g in gs if g["phase"] == phase and not g["open"]), None)
        if not g:
            raise Rejected(f"No group is waiting for a bet in the {band['name'].lower()} stage.")
        book = kalshi.orderbook(ticker)["buy_yes" if side == "yes" else "buy_no"]
        if not book:
            raise Rejected("Nobody is offering that side right now.")
        price, fair = book[0][0], q["fair"] if side == "yes" else 1 - q["fair"]
        unit = price + unit_fee(price)
        if not band["lo"] - 1e-9 <= price <= band["hi"] + 1e-9:
            raise Rejected(f"The price is now {price * 100:.0f}¢, outside this stage's range.")
        roi = fair / unit - 1
        if roi < funnel.MIN_ROI:
            raise Rejected(f"That is {roi:+.1%} EV at the current price. The floor is +{funnel.MIN_ROI:.0%}.")
        stake = g["stake"]
        if phase == "favorite":                      # don't risk more than the last gate needs
            stake = min(stake, (funnel.GATES[-1][1] - g["balance"]) / (1 / unit - 1))
        count = int(stake / unit)
        if count < 1 or book[0][1] < count:
            raise Rejected(f"This needs {count:,} contracts and only {int(book[0][1]):,} are offered at {price * 100:.0f}¢.")
        label = q["label"] if side == "yes" else "Not: " + q["label"]
        store.record(ticker, q["event"], label, side, count, price, fair, q["start"], g["id"])
        return dict(group=g["id"], count=count, price=price, cost=round(count * unit, 2), roi=round(roi, 4))


def funnel_state():
    state()                                          # makes sure the board has been priced
    return dict(funnel.table(), scan=scan_bands(), groups=groups(), seen=store.seen())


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
        sig = sorted((dict(s, league=lg, game=g["id"], match=f"{g['away']['abbr']} @ {g['home']['abbr']}", start=g["start"])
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
    open_ = [f for f in store.rows(open_only=True) if f["grp"] is None]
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
    fills, value = [f for f in store.rows() if f["grp"] is None], 0.0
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
