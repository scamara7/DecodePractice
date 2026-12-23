"""Runs the scripts behind the Theories tab again and says where a number moved. Ends with an error if a script fails or a theory is missing.

    python research/run.py                 # all of them, a few minutes
    python research/run.py form calendar   # just these
    python research/run.py --save          # also puts the new numbers into data/theories.json
"""
import json
import os
import re
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

HERE, REPO = Path(__file__).resolve().parent, Path(__file__).resolve().parent.parent
FILE = REPO / "data" / "theories.json"


def final(family) -> list[dict]:
    """What a family's final.py prints: every theory's score."""
    r = subprocess.run([sys.executable, str(HERE / family / "final.py")], cwd=REPO, env=dict(os.environ, PYTHONPATH=str(REPO), PYTHONDONTWRITEBYTECODE="1"),
                       capture_output=True, text=True, timeout=900)
    return listed(r.stdout, f"{family} printed no results. {r.stderr[-300:]}")


def listed(text, sorry="") -> list[dict]:
    """The JSON list in what a script printed, whatever it printed before that."""
    at = re.search(r"\[\s*\{", text)
    if not at:
        raise RuntimeError(sorry)
    return json.loads(text[at.start():])


def fresh(row, x) -> dict:
    """What a script's result says for a row of data/theories.json, for every number the row keeps."""
    a = x.get("all") or {}
    out = {k: a[k] for k in ("n", "hit", "cost", "roi", "lo", "hi", "p") if a.get(k) is not None}
    out.update({k: x[k]["roi"] for k in ("early", "late") if (x.get(k) or {}).get("roi") is not None})
    real = a.get("hit") if row["family"] == "dog-star" else x.get("actual", a.get("hit"))    # some scripts only call it the hit rate
    return dict(out, **{k: v for k, v in (("alone", x.get("multiplied")), ("real", real)) if v is not None and row.get(k) is not None})


def moved(row, new) -> list[str]:
    """The numbers that changed. Ranges and halves move a little on every run, so only the headline ones are compared."""
    return [k for k in ("n", "roi", "alone", "real") if row.get(k) is not None and (new.get(k) is None or abs(row[k] - new[k]) > (0 if k == "n" else .002))]


if __name__ == "__main__":
    d = json.loads(FILE.read_text())
    want = [a for a in sys.argv[1:] if not a.startswith("-")] or sorted({r["family"] for r in d["rows"]})

    def one(f):
        t = time.time()
        try:
            return f, {r["name"].lower(): r for r in final(f)}, time.time() - t
        except (RuntimeError, ValueError, subprocess.TimeoutExpired) as e:
            print(str(e)[:400], flush=True)
            return f, None, time.time() - t

    bad = 0
    with ThreadPoolExecutor(3) as ex:
        for f, got, took in ex.map(one, want):
            if got is None:
                bad += 1
                print(f"{f}: FAILED, nothing compared", flush=True)
                continue
            rows, n, gone = [r for r in d["rows"] if r["family"] == f], 0, []
            for r in rows:
                x = got.get(r["name"].lower())
                if not x:
                    gone.append(r["name"])
                    continue
                a = fresh(r, x)
                if diff := moved(r, a):
                    n += 1
                    print(f"  {r['name']}: " + ", ".join(f"{k} {r[k]} -> {a.get(k, 'not printed')}" for k in diff))
                if "--save" in sys.argv:
                    r.update(a)
            bad += bool(gone)
            print(f"{f}: {len(rows) - len(gone)} of {len(rows)} theories compared, {n} moved, {took:.0f} s{'. Not in the output: ' + ', '.join(gone) if gone else ''}", flush=True)
    if "--save" in sys.argv:
        FILE.write_text(json.dumps(d, separators=(",", ":")))
    sys.exit(bool(bad))
