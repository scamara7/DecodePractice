"""Small HTTP layer: throttled, retried, and it remembers how healthy each source is."""
import os
import random
import threading
import time

import requests

HEALTH: dict[str, dict] = {}
_local = threading.local()


class Bucket:
    """Token bucket, kept slightly under each API's real limit. Kalshi's public limit is 200
    tokens/s with a 600 burst, charging 100 for a list call and 50 for candlesticks
    whatever their size, so ask for full pages and big batches."""

    def __init__(self, rate: float, cap: float):
        self.rate, self.cap, self.tokens, self.at = rate, cap, cap, time.monotonic()
        self.lock = threading.Lock()

    def wait(self, cost: float):
        with self.lock:
            now = time.monotonic()
            self.tokens = min(self.cap, self.tokens + (now - self.at) * self.rate) - cost
            self.at = now
            pause = -self.tokens / self.rate
        if pause > 0:
            time.sleep(pause)


BUCKETS = {"kalshi": Bucket(float(os.environ.get("KALSHI_RATE", 140)), 400),       # set KALSHI_RATE lower when two programs share the limit
            "demo": Bucket(50, 100), "espn": Bucket(25, 25), "poly": Bucket(5, 10)}


def session() -> requests.Session:
    if not hasattr(_local, "s"):
        _local.s = requests.Session()
        _local.s.headers["User-Agent"] = "edge-desk/1.0"
    return _local.s


def get(source: str, url: str, params: dict | None = None, tries: int = 14, timeout: float = 25,
        cost: float | None = None):
    """GET JSON. Retries 429/5xx/network errors with backoff, then raises."""
    err, bucket = None, BUCKETS[source]
    cost = cost or (10 if source in ("kalshi", "demo") else 1)
    for attempt in range(tries):
        bucket.wait(cost)
        t0, limited = time.time(), False
        try:
            r = session().get(url, params=params, timeout=timeout)
            if r.status_code == 200:
                body = r.json()
                HEALTH[source] = {"ok": True, "ms": round((time.time() - t0) * 1000), "at": time.time(), "error": None}
                return body
            err = f"HTTP {r.status_code}"
            limited = r.status_code == 429
            if not limited and (r.status_code < 500 or attempt >= 4):
                break
        except (requests.RequestException, ValueError) as e:
            err = type(e).__name__
            if attempt >= 4:
                break
        if limited:
            # 429s are per IP address, which may be shared. A connection left open stays on one address, so if other people have
            # that one maxed out, every retry on it fails too. Bucket keeps our own rate under the limit whichever address we get.
            session().close()
        if attempt < tries - 1:
            time.sleep(min(6, 0.5 * 2 ** attempt) * random.uniform(0.6, 1.2))
    prev = HEALTH.get(source, {})
    HEALTH[source] = {"ok": False, "ms": None, "at": prev.get("at"), "error": err}
    raise RuntimeError(f"{source}: {err} for {url}")
