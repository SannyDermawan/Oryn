"""Owner-operated real provider smoke test. Run against your local or deployed service."""

import argparse
import json
import statistics
import time
from urllib.error import HTTPError
from urllib.request import Request, urlopen


def call(base, path, payload=None):
    data = None if payload is None else json.dumps(payload).encode()
    request = Request(
        base.rstrip("/") + path, data=data, headers={"Content-Type": "application/json"}
    )
    try:
        with urlopen(request, timeout=45) as response:
            return json.load(response)
    except HTTPError as exc:
        error = json.load(exc)
        raise SystemExit(
            f"{exc.code}: {error.get('code')} | request {error.get('requestId')} | retry {error.get('retryAfter', '-')}"
        ) from None


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base", default="http://127.0.0.1:8080")
    parser.add_argument("--samples", type=int, choices=(1, 10), default=1)
    args = parser.parse_args()
    base = args.base
    call(base, "/readyz")
    before, after = [call(base, "/api/demo/tasks/" + k) for k in ("before", "after")]
    durations = []
    for revision in range(args.samples):
        if revision:
            time.sleep(11)
        start = time.perf_counter()
        result = call(
            base,
            "/api/interpret",
            dict(
                revision=revision,
                expectation="Every returned task must be completed.",
                fields=[
                    dict(name="id", types=["number"]),
                    dict(name="completed", types=["boolean"]),
                ],
            ),
        )
        durations.append(time.perf_counter() - start)
        assert result["kind"] == "rule" and result["rule"] == {
            "op": "equals",
            "field": "completed",
            "value": True,
        }
        # The canonical condition is explicitly approved by this fixture check.
        run = call(
            base,
            "/api/run",
            dict(before=before, after=after, rule=result["rule"], revision=revision),
        )
        assert (
            run["verdict"] == "Regression detected"
            and run["after"]["evidence"][0]["path"] == "/1/completed"
        )
        print(
            f"{result['requestId']} | propose_equals | {durations[-1]:.3f}s | {run['verdict']}"
        )
    print(
        f"n={len(durations)}, median={statistics.median(durations):.3f}s, max={max(durations):.3f}s"
    )
