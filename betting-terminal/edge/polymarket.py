"""Polymarket: public moneyline quotes, used as an independent price source only."""
import json
from datetime import datetime

from . import config, http
from .names import norm

G = "https://gamma-api.polymarket.com"


def moneylines(league: str) -> list[dict]:
    """[{teams: {normalised name: prob}, start, bid/ask of first outcome, liquidity}]"""
    out = []
    for m in http.get("poly", f"{G}/markets", dict(tag_id=config.LEAGUES[league]["poly_tag"], limit=100,
                                                   sports_market_types="moneyline", closed="false")):
        try:
            names, bid, ask = json.loads(m["outcomes"]), m.get("bestBid"), m.get("bestAsk")
            if len(names) != 2 or not bid or not ask or ask - bid > 0.06 or ask >= 1:
                continue
            p = (bid + ask) / 2
            start = datetime.fromisoformat(m["gameStartTime"].replace(" ", "T").replace("+00", "+00:00")).timestamp()
            out.append(dict(teams={norm(names[0]): p, norm(names[1]): 1 - p}, start=start, bid=bid, ask=ask,
                            liquidity=m.get("liquidityNum") or 0, slug=m.get("slug")))
        except (KeyError, ValueError, TypeError):
            continue
    return out


def find(rows: list[dict], home: str, away: str, start: float) -> dict | None:
    h, a = norm(home), norm(away)
    for r in rows:
        if abs(r["start"] - start) < 20 * 3600 and h in r["teams"] and a in r["teams"]:
            return dict(p_home=r["teams"][h], liquidity=r["liquidity"], width=r["ask"] - r["bid"], slug=r["slug"])
    return None
