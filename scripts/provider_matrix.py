"""Run Oryn's canonical cases across providers/models and publish a comparison table.

    python scripts/provider_matrix.py                       # every target with a key
    python scripts/provider_matrix.py --only qwen --samples 1
    python scripts/provider_matrix.py --report-only docs/matrix/2026-12-08.json

Runs are paced to each target's tokens-per-minute budget, wait for Retry-After on 429,
and a target is skipped after three rate limits in a row. Results are saved after every
run, and rerunning on the same day resumes instead of repeating.
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import platform
import subprocess
import sys
import tempfile
import time
import tomllib
import uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

from matrix_report import judge, render_markdown

TASK_FIELDS = [{"name": "id", "types": ["number"]}, {"name": "completed", "types": ["boolean"]}]
ORDER_FIELDS = [{"name": "orderId", "types": ["string"]}, {"name": "status", "types": ["string"]},
                {"name": "total", "types": ["number"]}]
TASK42 = {"expectation": "Every returned task must be completed.", "fields": TASK_FIELDS}
VAGUE = {"expectation": "It should be fine.", "fields": TASK_FIELDS}
COMPLETED_TRUE = {"kind": "rule", "op": "equals", "field": "completed", "value": True}

CASES: dict[str, dict] = {
    "task42": {"desc": "`completed equals true`", "turns": [(TASK42, COMPLETED_TRUE)]},
    "orders": {"desc": '`status equals "paid"`', "turns": [(
        {"expectation": 'Every order must have status equal to "paid".', "fields": ORDER_FIELDS},
        {"kind": "rule", "op": "equals", "field": "status", "value": "paid"})]},
    "vague": {"desc": "asks one clarifying question", "turns": [(VAGUE, {"kind": "clarify"})]},
    "two-conditions": {"desc": "asks the user to pick one condition", "turns": [(
        {"expectation": "Every task must be completed and have an id.", "fields": TASK_FIELDS}, {"kind": "clarify"})]},
    "continuation": {"desc": "turn 2 of the same session proposes a rule on `completed`", "turns": [
        (VAGUE, {"kind": "clarify"}),
        ({**VAGUE, "answer": "completed"}, {"kind": "rule", "field": "completed"})]},
    "task42-no-hardening": {"desc": "`completed equals true` with Oryn's `task_update` workaround off",
                            "turns": [(TASK42, COMPLETED_TRUE)], "hardening": "off"},
}


def load_env() -> dict[str, str]:
    env = dict(os.environ)
    path = ROOT / ".env"
    if path.is_file():
        for line in path.read_text(encoding="utf-8-sig").splitlines():
            key, sep, value = line.partition("=")
            if sep and key.strip() and not key.strip().startswith("#"):
                env.setdefault(key.strip(), value.strip())
    return env


def run_turn(python: str, target: dict, payload: dict, home: str, hardening: str, timeout: float, env: dict) -> dict:
    child_env = dict(env, OPENMINION_HOME=home, OPENMINION_DATA_ROOT=home, OTEL_SDK_DISABLED="true",
                     PYTHONIOENCODING="utf-8", PYTHONPATH=str(ROOT), ORYN_MATRIX_HARDENING=hardening,
                     ORYN_AGENT_CONFIG=str((ROOT / target["config"]).resolve()), ORYN_AGENT_MODEL=target["model"],
                     ORYN_TIMEOUT=str(timeout))
    try:
        done = subprocess.run([python, str(ROOT / "scripts" / "matrix_child.py")], cwd=home, env=child_env,
                              input=json.dumps(payload), capture_output=True, encoding="utf-8",
                              timeout=timeout + 30, check=False)
        return json.loads(done.stdout) if done.stdout.strip() else {
            "exception": {"type": "ChildCrash", "message": f"exit {done.returncode}"}, "calls": []}
    except subprocess.TimeoutExpired:
        return {"timed_out": True, "seconds": timeout + 30, "calls": []}


def run_case(python: str, target: dict, name: str, case: dict, sample: int, timeout: float, env: dict) -> dict:
    """Run every turn of a case in one private home; the record describes the last turn run."""
    session = uuid.uuid4().hex
    with tempfile.TemporaryDirectory(prefix="oryn-matrix-", ignore_cleanup_errors=True) as home:
        record: dict = {}
        for turn, (payload, expect) in enumerate(case["turns"], start=1):
            request_id = uuid.uuid4().hex[:16]
            data = {**payload, "requestId": request_id, "revision": 0, "sessionId": session}
            outcome = run_turn(python, target, data, home, case.get("hardening", "on"), timeout, env)
            passed, failure = judge(expect, outcome)
            record = {"target": target["name"], "model": target["model"], "case": name, "sample": sample,
                      "turn": turn, "requestId": request_id, "passed": passed, "failure": failure,
                      "seconds": outcome.get("seconds"), "hardening": case.get("hardening", "on"), **{
                          k: outcome.get(k) for k in ("result", "exception", "calls", "runs", "sdk_version")}}
            if not passed:
                break
            if turn < len(case["turns"]):
                time.sleep(pace(outcome, target))
        return record


def pace(record: dict, target: dict) -> float:
    used = sum((c.get("input_tokens") or 0) + (c.get("output_tokens") or 0) for c in record.get("calls") or [])
    return min(90.0, max(5.0, (used or 4000) / target.get("tokens_per_minute", 6000) * 60))


def retry_after(record: dict) -> float:
    for call in reversed(record.get("calls") or []):
        if call.get("retry_after"):
            try:
                return min(120.0, float(call["retry_after"]) + 2)
            except ValueError:
                break
    return 60.0


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--config", default=str(ROOT / "scripts" / "matrix.toml"))
    parser.add_argument("--samples", type=int)
    parser.add_argument("--only", help="substring of the target name")
    parser.add_argument("--cases", help="comma-separated case names")
    parser.add_argument("--out")
    parser.add_argument("--report-only", help="re-judge a saved JSON file and rebuild the Markdown")
    parser.add_argument("--report", default=str(ROOT / "docs" / "PROVIDER-MATRIX.md"))
    args = parser.parse_args()
    report = Path(args.report)

    if args.report_only:
        source = Path(args.report_only)
        saved = json.loads(source.read_text(encoding="utf-8"))
        for run in saved["runs"]:
            if run["failure"] != "timeout":
                run["passed"], run["failure"] = judge(CASES[run["case"]]["turns"][run["turn"] - 1][1], run)
        source.write_text(json.dumps(saved, indent=1), encoding="utf-8")
        report.write_text(render_markdown(saved["meta"], saved["runs"]), encoding="utf-8")
        return

    config = tomllib.loads(Path(args.config).read_text(encoding="utf-8"))
    samples = args.samples or config.get("samples", 3)
    python = str((ROOT / config.get("python", sys.executable)).resolve())
    wanted = args.cases.split(",") if args.cases else list(CASES)
    env = load_env()
    out = Path(args.out) if args.out else ROOT / "docs" / "matrix" / f"{dt.date.today().isoformat()}.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    saved = json.loads(out.read_text(encoding="utf-8")) if out.is_file() else {"meta": {}, "runs": []}
    runs: list[dict] = saved["runs"]
    done = {(r["target"], r["case"], r["sample"]) for r in runs if r.get("failure") != "http_429"}

    not_tested = dict(config.get("not_tested", {}))
    targets = []
    for target in config["target"]:
        if args.only and args.only not in target["name"]:
            continue
        if not env.get(target["key_env"]):
            not_tested[target["name"]] = f"no {target['key_env']} available"
        elif not (ROOT / target["config"]).is_file():
            not_tested[target["name"]] = f"no agent config at {target['config']}"
        else:
            targets.append(target)

    config_path = Path(args.config).resolve()
    shown = config_path.relative_to(ROOT).as_posix() if config_path.is_relative_to(ROOT) else config_path.name
    meta = {"date": dt.date.today().isoformat(), "python": platform.python_version(), "config": shown,
            "os": f"{platform.system()} {platform.release()}", "samples": samples, "not_tested": not_tested,
            "cases": {name: CASES[name]["desc"] for name in CASES}}

    def save() -> None:
        meta["sdk"] = ", ".join(sorted({r["sdk_version"] for r in runs if r.get("sdk_version")})) or "unknown"
        out.write_text(json.dumps({"meta": meta, "runs": runs}, indent=1), encoding="utf-8")
        report.write_text(render_markdown(meta, runs), encoding="utf-8")

    limited = {t["name"]: 0 for t in targets}
    # Interleave targets so each model's per-minute budget recovers while others run.
    for sample in range(1, samples + 1):
        for name in wanted:
            for target in targets:
                if (target["name"], name, sample) in done or limited[target["name"]] >= 3:
                    continue
                record = run_case(python, target, name, CASES[name], sample,
                                  config.get("timeout_seconds", 60), env)
                if record["failure"] == "http_429":
                    time.sleep(retry_after(record))
                    record = run_case(python, target, name, CASES[name], sample,
                                      config.get("timeout_seconds", 60), env)
                limited[target["name"]] = limited[target["name"]] + 1 if record["failure"] == "http_429" else 0
                if limited[target["name"]] >= 3:
                    meta["not_tested"][target["name"] + " (stopped early)"] = "rate limited three times in a row"
                runs.append(record)
                save()
                print(f"{target['name']:24} {name:20} #{sample} {'PASS' if record['passed'] else record['failure']:28} "
                      f"{record.get('seconds')}s calls={len(record.get('calls') or [])}", flush=True)
                time.sleep(pace(record, target) / max(1, len(targets)))
    save()


if __name__ == "__main__":
    main()
