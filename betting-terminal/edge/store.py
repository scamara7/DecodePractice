"""Paper account in SQLite: fills, settlement, closing-line value."""
import sqlite3
import threading
import time
from contextlib import contextmanager

from . import config
from .pricing import fee

_lock = threading.RLock()
DB = config.DATA / "desk.db"


@contextmanager
def db():
    with _lock:
        config.DATA.mkdir(exist_ok=True)
        c = sqlite3.connect(DB)
        c.row_factory = sqlite3.Row
        c.execute("""create table if not exists fills(id integer primary key, ts real, ticker text, event text, label text,
            side text, count real, price real, fee real, fair real, start real, close_mid real, payout real, settled real)""")
        if "grp" not in [r["name"] for r in c.execute("pragma table_info(fills)")]:
            c.execute("alter table fills add column grp integer")      # null = the main paper account
        c.execute("""create table if not exists seen(ticker text, side text, phase text, first real, price real, best_roi real,
            primary key(ticker, side, phase))""")
        c.execute("create table if not exists flags(k text primary key, v text)")
        try:
            with c:
                yield c
        finally:
            c.close()


def flag(k, v=None):
    with db() as c:
        if v is not None:
            c.execute("insert or replace into flags values(?,?)", (k, v))
            return v
        r = c.execute("select v from flags where k=?", (k,)).fetchone()
        return r["v"] if r else None


def record(ticker, event, label, side, count, price, fair, start, grp=None):
    with db() as c:
        f = fee(price, count)
        c.execute("insert into fills(ts,ticker,event,label,side,count,price,fee,fair,start,grp) values(?,?,?,?,?,?,?,?,?,?,?)",
                  (time.time(), ticker, event, label, side, count, price, f, fair, start, grp))
        return f


def rows(open_only=False):
    with db() as c:
        return [dict(r) for r in c.execute("select * from fills " + ("where payout is null " if open_only else "") +
                                           "order by ts desc")]


def mark_close(ticker, yes_mid):
    """Keeps overwriting until the game starts; what is left is the closing price."""
    with db() as c:
        c.execute("""update fills set close_mid = case side when 'yes' then ? else 1 - ? end
                     where ticker=? and payout is null and start is not null and start > ?""",
                  (yes_mid, yes_mid, ticker, time.time()))


def settle(ticker, yes_value):
    with db() as c:
        c.execute("update fills set payout = count * case side when 'yes' then ? else 1 - ? end, settled=? "
                  "where ticker=? and payout is null", (yes_value, yes_value, time.time(), ticker))


def saw(plays):
    """Remembers every price that met the EV floor: once per market and phase, with its best EV."""
    with db() as c:
        for p in plays:
            c.execute("""insert into seen values(?,?,?,?,?,?) on conflict do update
                         set best_roi = max(best_roi, excluded.best_roi)""",
                      (p["ticker"], p["side"], p["phase"], time.time(), p["price"], p["roi"]))


def seen():
    with db() as c:
        return {r["phase"]: r["n"] for r in c.execute("select phase, count(*) n from seen group by phase")}


def summary():
    r = [x for x in rows() if x["grp"] is None]
    spent = sum(x["count"] * x["price"] + x["fee"] for x in r)
    back = sum(x["payout"] or 0 for x in r)
    done = [x for x in r if x["payout"] is not None]
    clv = [x for x in r if x["close_mid"] is not None and x["start"] and x["start"] < time.time()]
    staked = sum(x["count"] * x["price"] for x in clv)
    return dict(cash=config.PAPER_BANKROLL + back - spent,
                open_cost=sum(x["count"] * x["price"] + x["fee"] for x in r if x["payout"] is None),
                realized=sum(x["payout"] - x["count"] * x["price"] - x["fee"] for x in done), settled=len(done),
                clv=sum(x["count"] * (x["close_mid"] - x["price"]) for x in clv) / staked if staked else None, clv_n=len(clv))
