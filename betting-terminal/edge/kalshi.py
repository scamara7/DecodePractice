"""Kalshi: public production market data, and a signed client that can only reach demo."""
import base64
import os
import re
import time
import uuid
from urllib.parse import urlsplit

from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ed25519, padding, rsa

from . import config, http

K = config.KALSHI_READ


def events(series: str, status: str = "open", tries: int = 14) -> list[dict]:
    out, cursor = [], ""
    while True:
        j = http.get("kalshi", f"{K}/events", dict(series_ticker=series, status=status, with_nested_markets="true",
                                                   limit=200, **({"cursor": cursor} if cursor else {})), cost=100, tries=tries)
        out += j.get("events", [])
        cursor = j.get("cursor")
        if not cursor:
            return [e for e in out if e.get("markets")]


def quote(m: dict) -> dict:
    """A market reduced to what the terminal uses. Null prices mean nobody is quoting that side."""
    f = lambda k: float(m.get(k) or 0)
    bid, ask = f("yes_bid_dollars"), f("yes_ask_dollars")
    bid = bid if 0 < bid < 1 else None
    ask = ask if 0 < ask < 1 else None
    return dict(ticker=m["ticker"], label=m.get("yes_sub_title") or m.get("title") or m["ticker"], bid=bid, ask=ask,
                bid_size=f("yes_bid_size_fp"), ask_size=f("yes_ask_size_fp"), last=f("last_price_dollars") or None,
                volume=f("volume_24h_fp"), oi=f("open_interest_fp"), strike=m.get("floor_strike"),
                status=m.get("status"))


def mid(q: dict | None) -> float | None:
    return (q["bid"] + q["ask"]) / 2 if q and q["bid"] and q["ask"] else None


def orderbook(ticker: str, demo: bool = False) -> dict:
    """Both sides as asks a buyer can lift, best first: [[price, size], ...]."""
    src, base = ("demo", config.KALSHI_DEMO_READ) if demo else ("kalshi", K)
    b = http.get(src, f"{base}/markets/{ticker}/orderbook", tries=3)["orderbook_fp"]
    lv = lambda k: [(float(p), float(s)) for p, s in (b.get(k) or [])]
    yes, no = lv("yes_dollars"), lv("no_dollars")
    return dict(yes_bids=sorted(yes, reverse=True), no_bids=sorted(no, reverse=True),
                buy_yes=sorted((round(1 - p, 4), s) for p, s in no), buy_no=sorted((round(1 - p, 4), s) for p, s in yes))


def markets(tickers: list[str]) -> dict[str, dict]:
    out = {}
    for i in range(0, len(tickers), 50):
        for m in http.get("kalshi", f"{K}/markets", dict(tickers=",".join(tickers[i:i + 50]), limit=100), cost=100)["markets"]:
            out[m["ticker"]] = m
    return out


def history(ticker: str, hours: int = 96) -> list[dict]:
    now = int(time.time())
    j = http.get("kalshi", f"{K}/markets/candlesticks", dict(market_tickers=ticker, start_ts=now - hours * 3600,
                                                             end_ts=now, period_interval=60), cost=50)
    rows = []
    for c in (j["markets"][0]["candlesticks"] if j.get("markets") else []):
        b, a = c["yes_bid"].get("close_dollars"), c["yes_ask"].get("close_dollars")
        if b and a and float(b) > 0 and float(a) < 1:
            rows.append(dict(t=c["end_period_ts"], bid=float(b), ask=float(a), vol=float(c["volume_fp"])))
    return rows


# ---------------------------------------------------------------- demo trading


def _credentials():
    key_id = os.environ.get("KALSHI_DEMO_KEY_ID")
    path = os.environ.get("KALSHI_DEMO_PRIVATE_KEY_PATH")
    if key_id and path and os.path.exists(path):
        return key_id, open(path, "rb").read()
    f_id, f_key = config.SECRETS / "demo_key_id", config.SECRETS / "demo_key.pem"
    if f_id.exists() and f_key.exists():
        return f_id.read_text().strip(), f_key.read_bytes()
    return None


def has_key() -> bool:
    return _credentials() is not None


def save_key(key_id: str, pem: str):
    """Validates, then stores with owner-only permissions in the gitignored secrets/ folder."""
    if not re.fullmatch(r"[A-Za-z0-9-]{8,80}", key_id):
        raise ValueError("That key ID doesn't look right. It should be a UUID from Kalshi's API Keys page.")
    pem = pem.strip() + "\n"
    try:
        key = serialization.load_pem_private_key(pem.encode(), None)
    except Exception:
        raise ValueError("That isn't a readable private key. Paste the whole file, including the BEGIN and END lines.")
    if not isinstance(key, (ed25519.Ed25519PrivateKey, rsa.RSAPrivateKey)):
        raise ValueError("Kalshi keys are Ed25519 or RSA; this is another type.")
    config.SECRETS.mkdir(mode=0o700, exist_ok=True)
    for name, text in (("demo_key_id", key_id), ("demo_key.pem", pem)):
        fd = os.open(config.SECRETS / name, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        with os.fdopen(fd, "w") as f:
            f.write(text)


def sign(pem: bytes, ts: str, method: str, path: str) -> str:
    key, msg = serialization.load_pem_private_key(pem, None), (ts + method + path).encode()
    if isinstance(key, ed25519.Ed25519PrivateKey):
        sig = key.sign(msg)
    else:
        sig = key.sign(msg, padding.PSS(mgf=padding.MGF1(hashes.SHA256()), salt_length=padding.PSS.DIGEST_LENGTH),
                       hashes.SHA256())
    return base64.b64encode(sig).decode()


def demo(method: str, path: str, params: dict | None = None, body: dict | None = None) -> dict:
    creds = _credentials()
    if not creds:
        raise RuntimeError("No Kalshi demo key saved. Add one under Account.")
    base = config.KALSHI_DEMO_READ if method == "GET" else config.KALSHI_DEMO_TRADE
    url, ts = base + path, str(int(time.time() * 1000))
    http.BUCKETS["demo"].wait(10)
    r = http.session().request(method, url, params=params, json=body, timeout=15, headers={
        "KALSHI-ACCESS-KEY": creds[0], "KALSHI-ACCESS-TIMESTAMP": ts,
        "KALSHI-ACCESS-SIGNATURE": sign(creds[1], ts, method, urlsplit(url).path)})
    if r.status_code == 401:
        raise RuntimeError("Kalshi demo didn't accept that key. Check that the key ID matches, and that it was made on demo.kalshi.co, "
                           "not the real site.")
    if r.status_code >= 400:
        try:
            e = r.json().get("error", r.json())
            msg = e.get("details") or e.get("message") or e.get("code") or r.text[:200]
        except (ValueError, AttributeError):
            msg = r.text[:200]
        raise RuntimeError(f"Kalshi demo refused it ({r.status_code}): {msg}")
    return r.json() if r.content else {}


def order_body(ticker: str, side: str, count: int, price: float, tif: str) -> dict:
    """V2 orders quote the YES price on a single book, so buying NO at q is an ask at 1 - q."""
    yes_price = price if side == "yes" else 1 - price
    return dict(ticker=ticker, client_order_id=str(uuid.uuid4()), side="bid" if side == "yes" else "ask",
                count=f"{count:.2f}", price=f"{yes_price:.4f}", time_in_force=tif,
                self_trade_prevention_type="taker_at_cross", cancel_order_on_pause=True)


def demo_order(ticker, side, count, price, tif="good_till_canceled"):
    return demo("POST", "/portfolio/events/orders", body=order_body(ticker, side, count, price, tif))
