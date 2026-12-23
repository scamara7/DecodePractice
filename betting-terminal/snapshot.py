"""Freezes the running terminal into one HTML file for a phone: python snapshot.py. Prices stay as they were; the bet tracker still saves."""
import json
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import requests

from edge import engine, ladder

ROOT, BASE = Path(__file__).parent, "http://127.0.0.1:8787"
FEEDS = [name for name, *_ in engine.schedule() if name not in ("paper", "settle", "scan", "tracker")]
ABOUT = ("A bet tracker and betting terminal for the NBA and college football on Kalshi. Log bets, see profit, return and expected wins, and follow a $1,000 ladder. "
         "Also prices combos with correlation, lists underdogs with a clear best player, compares Kalshi, DraftKings and Polymarket, and shows how each betting "
         "theory tested on real prices. Prices are from the last update; the bet log saves. Dark trading-desk look.")


def late(state: dict) -> list[str]:
    """Feeds that haven't loaded even once. The page would show their markets as if there were none."""
    return [f for f in FEEDS if not (state["jobs"].get(f) or {}).get("at")]


def main(minutes=10):
    end = time.time() + 60 * minutes
    while late(state := requests.get(BASE + "/api/state", timeout=30).json()):
        if time.time() > end:
            sys.exit(f"Nothing written. These never loaded: {', '.join(late(state))}. Kalshi may be limiting requests, so try again in a while.")
        time.sleep(5)
    snap, want = {"/api/state": state}, [f"/api/book/{s['ticker']}" for s in state["signals"][:12]]
    for d in state["desks"].values():
        games = [g for g in d["games"] if g["k"] and not g["over"]]
        for g in sorted(games, key=lambda g: "Playoff" not in g["notes"])[:14]:
            want += [f"/api/history/{g['k']['home']['ticker']}", f"/api/book/{g['k']['home']['ticker']}"]

    def fetch(path):
        try:
            r = requests.get(BASE + path, timeout=12)
            return path, r.json() if r.ok else None
        except requests.RequestException:
            return path, None                        # the page says when something wasn't included

    with ThreadPoolExecutor(6) as ex:
        snap.update({k: v for k, v in ex.map(fetch, want) if v})
    print(len(snap) - 1, "of", len(want), "books and charts included")
    for path in ("/api/combos", "/api/dogs", "/api/theories"):
        snap[path] = requests.get(BASE + path, timeout=60).json()
    snap["/api/plays"] = dict(requests.get(BASE + "/api/plays?climbs=1", timeout=60).json(), run=ladder.next_step([]), runs=1, bets=[], open=None)
    p = {"paper": {"cash": 10000, "open_cost": 0, "realized": 0, "settled": 0, "clv": None, "clv_n": 0, "equity": 10000, "fills": []}}
    snap["/api/portfolio"] = p                       # never publish the real account
    out = ROOT / "snapshot"
    out.mkdir(exist_ok=True)
    (out / "index.html").write_text(page(snap))
    print(out / "index.html", f"{(out / 'index.html').stat().st_size / 1e6:.1f} MB")


def page(snap: dict) -> str:
    """The whole terminal as one HTML file with this data baked in."""
    data = json.dumps(snap, separators=(",", ":")).replace("<", "\\u003c")
    html = (ROOT / "web/index.html").read_text()
    html = html.replace('<link rel="stylesheet" href="style.css">', "<style>" + (ROOT / "web/style.css").read_text() + "</style>")
    html = html.replace("<title>Edge Desk</title>", '<title>Edge Desk</title>\n<meta name="claude:search" content="' + ABOUT + '">')
    js = "<script>window.SNAPSHOT=" + data + "</script>"
    for f in ("bets.js", "price.js", "app.js"):
        tag = f'<script src="{f}"></script>'
        assert tag in html, f
        html = html.replace(tag, js + "\n<script>" + (ROOT / "web" / f).read_text() + "</script>")
        js = ""
    return html


if __name__ == "__main__":
    main()
