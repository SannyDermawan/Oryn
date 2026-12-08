import datetime as dt
import json
from pathlib import Path

import pytest

from oryn import suite
from oryn.evaluator import Invalid

ROOT = Path(__file__).resolve().parents[1]
RULE = {"op": "equals", "field": "completed", "value": True}


def write(path: Path, value) -> str:
    path.write_text(json.dumps(value), encoding="utf-8")
    return str(path)


def make_suite(tmp_path, before, after, rules=(RULE,), select=""):
    return {"baseline": write(tmp_path / "before.json", before), "current": write(tmp_path / "after.json", after),
            "select": select, "rules": list(rules)}


def test_run_reports_regression_with_path(tmp_path):
    spec = make_suite(tmp_path, [{"id": 42, "completed": True}], [{"id": 42, "completed": False}])
    results = suite.run_suite(spec, tmp_path)
    assert results[0]["verdict"] == "Regression detected"
    assert results[0]["after"]["evidence"][0]["path"] == "/0/completed"
    assert suite.exit_code(results) == 1


def test_select_pointer_and_nested_fields_not_under_test(tmp_path):
    body = {"data": [{"id": "m", "owned_by": "x", "meta": {"nested": [1]}}]}
    spec = make_suite(tmp_path, body, body, rules=[{"op": "type", "field": "owned_by", "type": "string"}],
                      select="/data")
    assert suite.exit_code(suite.run_suite(spec, tmp_path)) == 0


def test_single_object_counts_as_one_item_and_empty_is_no_verdict(tmp_path):
    spec = make_suite(tmp_path, {"completed": True}, {"completed": True})
    assert suite.run_suite(spec, tmp_path)[0]["after"]["total"] == 1
    spec = make_suite(tmp_path, [], [])
    assert suite.exit_code(suite.run_suite(spec, tmp_path)) == 2


def test_missing_pointer_is_an_error(tmp_path):
    spec = make_suite(tmp_path, {"a": 1}, {"a": 1}, select="/data")
    with pytest.raises(Invalid):
        suite.run_suite(spec, tmp_path)


def test_add_creates_then_deduplicates_type_strictly(tmp_path):
    path = tmp_path / "s.json"
    assert suite.add_rule(path, RULE, "b.json", "a.json")
    assert not suite.add_rule(path, dict(RULE), None, None)
    assert suite.add_rule(path, {"op": "equals", "field": "completed", "value": 1}, None, None)
    saved = suite.load_suite(path)
    assert len(saved["rules"]) == 2 and saved["baseline"] == "b.json"


def test_history_holds_paths_and_counts_but_no_values(tmp_path):
    spec = make_suite(tmp_path, [{"id": "secret-id", "completed": True}], [{"id": "secret-id", "completed": "nope"}])
    entry = json.dumps(suite.history_entry(suite.run_suite(spec, tmp_path), dt.datetime.now(dt.UTC)))
    assert "/0/completed" in entry and "secret-id" not in entry and "nope" not in entry


def test_watch_records_each_tick_and_reports_once(tmp_path, capsys):
    spec = make_suite(tmp_path, [{"completed": True}], [{"completed": True}])
    current = Path(spec["current"])
    ticks = []

    def sleep(_):
        ticks.append(1)
        write(current, [{"completed": False}])

    code = suite.watch(spec, tmp_path, 1, 3, tmp_path / "h" / "history.jsonl", sleep=sleep)
    out = capsys.readouterr().out
    assert code == 1 and len(ticks) == 2
    assert len((tmp_path / "h" / "history.jsonl").read_text(encoding="utf-8").splitlines()) == 3
    assert out.count("#### Oryn · Regression detected") == 1


def test_watch_raises_interval_for_remote_endpoints(tmp_path, monkeypatch, capsys):
    waits = []
    monkeypatch.setattr(suite, "run_suite", lambda *_: [])
    spec = {"baseline": "x.json", "current": "https://example.invalid/health", "rules": [RULE]}
    suite.watch(spec, tmp_path, 1, 2, tmp_path / "history.jsonl", sleep=waits.append)
    assert waits == [suite.MIN_REMOTE_INTERVAL]


@pytest.mark.parametrize("name", ["tasks", "cortensor-gateway"])
def test_example_suites_load(name):
    suite.load_suite(ROOT / "examples" / "suites" / f"{name}.json")


def test_task_example_catches_the_regression(monkeypatch):
    monkeypatch.chdir(ROOT)
    assert suite.main(["run", "examples/suites/tasks.json"]) == 1
