"""Owner-operated real-model smoke test against a running Oryn server.

    python scripts/live_check.py                 # one interpretation of Task #42
    python scripts/live_check.py --samples 10    # median / max of 10 separate interpretations
    python scripts/live_check.py --base https://your-host

Prints request id, tool, duration and verdict for each sample, keeps going after a
failed sample, and ends with a success count. Uses provider quota.
"""

import argparse
import json
import statistics
import time
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

FIELDS = [{"name": "id", "types": ["number"]}, {"name": "completed", "types": ["boolean"]}]
CANONICAL = {"op": "equals", "field": "completed", "value": True}


class CallError(Exception):
    pass


def call(base, path, payload=None):
    data = None if payload is None else json.dumps(payload).encode()
    req = Request(base.rstrip("/") + path, data=data, headers={"Content-Type": "application/json"})
    try:
        with urlopen(req, timeout=45) as res:
            return json.load(res)
    except HTTPError as exc:
        body = json.load(exc)
        raise CallError(f"{exc.code} {body.get('code')}: {body.get('message')} (request {body.get('requestId')})") from None
    except URLError as exc:
        raise SystemExit(f"Server unreachable at {base}: {exc.reason}") from None


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--base", default="http://127.0.0.1:8080")
    parser.add_argument("--samples", type=int, default=1)
    parser.add_argument("--pause", type=float, default=65.0, help="seconds between samples (free tiers allow ~1/min)")
    args = parser.parse_args()
    before = call(args.base, "/api/demo/tasks/before")
    after = call(args.base, "/api/demo/tasks/after")
    durations, ok = [], 0
    for revision in range(args.samples):
        if revision:
            time.sleep(args.pause)
        start = time.perf_counter()
        try:
            result = call(args.base, "/api/interpret", {"expectation": "Every returned task must be completed.",
                                                         "fields": FIELDS, "revision": revision})
        except CallError as exc:
            print(f"sample {revision + 1} | failed after {time.perf_counter() - start:.2f}s | {exc}")
            continue
        durations.append(time.perf_counter() - start)
        if result["kind"] != "rule":
            print(f"{result['requestId']} | {result.get('tool')} | {durations[-1]:.2f}s | clarify: {result['question']}")
            continue
        canonical = result["rule"] == CANONICAL
        run = call(args.base, "/api/run", {"before": before, "after": after, "rule": result["rule"], "revision": revision})
        ok += canonical and run["verdict"] == "Regression detected"
        print(f"{result['requestId']} | {result.get('tool')} | {durations[-1]:.2f}s | "
              f"rule {'canonical' if canonical else json.dumps(result['rule'])} | {run['verdict']}")
    if durations:
        print(f"n={args.samples} canonical_regression={ok} answered={len(durations)} "
              f"median={statistics.median(durations):.2f}s max={max(durations):.2f}s")
    else:
        print(f"n={args.samples} answered=0")


if __name__ == "__main__":
    main()
