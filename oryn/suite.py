"""Rule suites: keep the rules you confirmed for an endpoint and rerun them without a model.

    python -m oryn.suite run   examples/suites/tasks.json [--report]
    python -m oryn.suite add   my.json --op equals --field status --value '"paid"'
    python -m oryn.suite watch examples/suites/tasks.json --every 60 --count 10

A suite names a baseline and a current response (file or URL), an optional JSON Pointer
to the array or object inside them, and the confirmed rules. Only the fields the rules
name (plus ``id``) are read; history records counts and JSON paths, never values.

Local tool by design: it fetches whatever URL the suite names, so it is not exposed by
the web server.

Exit code: 0 all rules hold on the current response, 1 at least one fails, 2 no verdict.
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import sys
import time
from pathlib import Path
from typing import Any

import httpx

from oryn.evaluator import SNAPSHOT_LIMIT, Invalid, check_rule, compare, exact, parse_json, report

MIN_REMOTE_INTERVAL = 30  # seconds; be polite to the endpoint being watched


def load_suite(path: Path) -> dict[str, Any]:
    suite = parse_json(path.read_bytes(), "suite")
    if not isinstance(suite, dict) or not all(isinstance(suite.get(k), str) and suite[k] for k in ("baseline", "current")):
        raise Invalid('A suite needs "baseline" and "current" (file path or URL).', "suite")
    rules = suite.get("rules")
    if not isinstance(rules, list) or not rules:
        raise Invalid('A suite needs a non-empty "rules" list.', "suite")
    for rule in rules:
        check_rule(rule)
    return suite


def is_url(source: str) -> bool:
    return source.startswith(("http://", "https://"))


def fetch(source: str, base: Path) -> bytes:
    if is_url(source):
        with httpx.stream("GET", source, timeout=20, follow_redirects=False,
                          headers={"accept": "application/json", "user-agent": "oryn-suite"}) as response:
            if response.status_code != 200:
                raise Invalid(f"{source} answered HTTP {response.status_code}.", "source")
            body = b""
            for chunk in response.iter_bytes():
                body += chunk
                if len(body) > SNAPSHOT_LIMIT:
                    raise Invalid("Response exceeds 128 KiB.", "source")
            return body
    path = Path(source)
    return (path if path.is_absolute() else base / path).read_bytes()


def select(value: Any, pointer: str) -> Any:
    """Resolve an RFC 6901 JSON Pointer."""
    if not pointer:
        return value
    if not pointer.startswith("/"):
        raise Invalid('"select" must be a JSON Pointer such as "/data".', "suite")
    for token in pointer[1:].split("/"):
        token = token.replace("~1", "/").replace("~0", "~")
        try:
            value = value[int(token)] if isinstance(value, list) else value[token]
        except (KeyError, IndexError, ValueError, TypeError) as exc:
            raise Invalid(f'Nothing at "{pointer}" in the response.', "source") from exc
    return value


def snapshot(raw: bytes, pointer: str, rules: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """The selected array (an object counts as one item), reduced to the fields under test."""
    value = select(parse_json(raw, "source"), pointer)
    items = [value] if isinstance(value, dict) else value
    if not isinstance(items, list) or not all(isinstance(item, dict) for item in items):
        raise Invalid("Expected an object or an array of objects to check.", "source")
    wanted = {rule["field"] for rule in rules} | {"id"}
    return [{k: v for k, v in item.items() if k in wanted and (k != "id" or not isinstance(v, (dict, list)))}
            for item in items]


def run_suite(suite: dict[str, Any], base: Path) -> list[dict[str, Any]]:
    rules, pointer = suite["rules"], suite.get("select", "")
    before = snapshot(fetch(suite["baseline"], base), pointer, rules)
    after = snapshot(fetch(suite["current"], base), pointer, rules)
    return [compare(before, after, rule) for rule in rules]


def exit_code(results: list[dict[str, Any]]) -> int:
    statuses = {r["after"]["status"] for r in results}
    if "Fail" in statuses:
        return 1
    return 0 if statuses == {"Pass"} else 2


def history_entry(results: list[dict[str, Any]], now: dt.datetime) -> dict[str, Any]:
    return {"at": now.isoformat(timespec="seconds"), "rules": [
        {"rule": exact(r["rule"]), "verdict": r["verdict"], "passed": r["after"]["passed"],
         "total": r["after"]["total"], "paths": [e["path"] for e in r["after"]["evidence"]]}
        for r in results]}


def describe_run(results: list[dict[str, Any]]) -> str:
    lines = []
    for r in results:
        paths = ", ".join(e["path"] for e in r["after"]["evidence"][:5])
        lines.append(f"{r['verdict']:24} {exact(r['rule'])}   {r['after']['passed']}/{r['after']['total']}"
                     + (f"   {paths}" if paths else ""))
    return "\n".join(lines)


def add_rule(path: Path, rule: dict[str, Any], baseline: str | None, current: str | None) -> bool:
    """Append a confirmed rule, creating the suite if needed. False when it is already there."""
    suite = parse_json(path.read_bytes(), "suite") if path.is_file() else {"baseline": "", "current": "", "rules": []}
    suite["baseline"] = baseline or suite.get("baseline", "")
    suite["current"] = current or suite.get("current", "")
    check_rule(rule)
    if any(json.dumps(r, sort_keys=True) == json.dumps(rule, sort_keys=True) for r in suite["rules"]):
        return False
    suite["rules"].append(rule)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(suite, indent=2) + "\n", encoding="utf-8")
    return True


def watch(suite: dict[str, Any], base: Path, every: float, count: int | None, history: Path,
          sleep=time.sleep) -> int:
    if is_url(suite["current"]) and every < MIN_REMOTE_INTERVAL:
        print(f"Interval raised to {MIN_REMOTE_INTERVAL}s for a remote endpoint.")
        every = MIN_REMOTE_INTERVAL
    history.parent.mkdir(parents=True, exist_ok=True)
    done, code, previous = 0, 2, None
    while count is None or done < count:
        if done:
            sleep(every)
        done += 1
        now = dt.datetime.now(dt.UTC)
        try:
            results = run_suite(suite, base)
        except (Invalid, httpx.HTTPError, OSError) as exc:
            print(f"{now:%H:%M:%S}Z  could not check: {exc}", flush=True)
            code = 2
            continue
        code = exit_code(results)
        with history.open("a", encoding="utf-8") as handle:
            handle.write(json.dumps(history_entry(results, now)) + "\n")
        print(f"{now:%H:%M:%S}Z\n{describe_run(results)}", flush=True)
        # Print the PR report once when the current response starts failing, not on every tick.
        if code == 1 and previous != 1:
            print("".join("\n" + report(r) for r in results if r["after"]["status"] == "Fail"), flush=True)
        previous = code
    return code


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="python -m oryn.suite", description=__doc__,
                                     formatter_class=argparse.RawDescriptionHelpFormatter)
    commands = parser.add_subparsers(dest="command", required=True)
    run_p = commands.add_parser("run", help="check once")
    run_p.add_argument("suite", type=Path)
    run_p.add_argument("--report", action="store_true", help="print the Markdown report of each rule")
    watch_p = commands.add_parser("watch", help="check on an interval")
    watch_p.add_argument("suite", type=Path)
    watch_p.add_argument("--every", type=float, default=300, help="seconds between checks")
    watch_p.add_argument("--count", type=int, help="stop after this many checks")
    watch_p.add_argument("--history", type=Path, default=Path(".oryn") / "history.jsonl")
    add_p = commands.add_parser("add", help="save a confirmed rule")
    add_p.add_argument("suite", type=Path)
    add_p.add_argument("--op", required=True, choices=("exists", "type", "equals"))
    add_p.add_argument("--field", required=True)
    add_p.add_argument("--type", dest="json_type")
    add_p.add_argument("--value", help='JSON literal, e.g. true, 3 or "paid"')
    add_p.add_argument("--baseline")
    add_p.add_argument("--current")
    args = parser.parse_args(argv)

    try:
        if args.command == "add":
            rule: dict[str, Any] = {"op": args.op, "field": args.field}
            if args.op == "type":
                rule["type"] = args.json_type
            if args.op == "equals":
                if args.value is None:
                    raise Invalid("equals needs --value.", "rule")
                rule["value"] = parse_json(args.value, "value")
            added = add_rule(args.suite, rule, args.baseline, args.current)
            print(f"{'Saved' if added else 'Already saved'}: {exact(rule)}")
            return 0
        suite = load_suite(args.suite)
        base = Path.cwd()
        if args.command == "watch":
            return watch(suite, base, args.every, args.count, args.history)
        results = run_suite(suite, base)
        print(describe_run(results))
        if args.report:
            print("".join("\n" + report(r) for r in results))
        return exit_code(results)
    except (Invalid, httpx.HTTPError, OSError) as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 2
    except KeyboardInterrupt:
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
