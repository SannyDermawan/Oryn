import json
import time
from pathlib import Path

import pytest

from oryn.evaluator import Invalid, check_snapshot, compare, describe, exact, kind, parse_json, pointer, report

BEFORE = [{"id": 41, "completed": True}, {"id": 42, "completed": True}]
AFTER = [{"id": 41, "completed": True}, {"id": 42, "completed": False}]
RULE = {"op": "equals", "field": "completed", "value": True}


def test_task_42_regression_and_evidence():
    result = compare(BEFORE, AFTER, RULE)
    assert result["verdict"] == "Regression detected"
    assert (result["before"]["passed"], result["before"]["total"]) == (2, 2)
    assert (result["after"]["passed"], result["after"]["total"]) == (1, 2)
    ev = result["after"]["evidence"][0]
    assert ev == {"index": 1, "path": "/1/completed", "reason": "value mismatch",
                  "expected": True, "actual": False, "id": 42}


def test_task_42_report_matches_prd():
    text = report(compare(BEFORE, AFTER, RULE))
    assert "Regression detected | completed equals true" in text
    assert "Before: 2 of 2 passed. After: 1 of 2 passed." in text
    assert "After /1/completed (id 42): expected true, got false." in text


def test_fix_and_rerun_preserves_expectation():
    fixed = [dict(AFTER[0]), {"id": 42, "completed": True}]
    result = compare(BEFORE, fixed, RULE)
    assert result["verdict"] == "Expectation preserved"
    assert result["before"]["passed"] == result["after"]["passed"] == 2


@pytest.mark.parametrize("before,after,verdict", [
    ([{"a": 1}], [{"a": 1}], "Expectation preserved"),
    ([{"a": 2}], [{"a": 1}], "Issue resolved"),
    ([{"a": 1}], [{"a": 2}], "Regression detected"),
    ([{"a": 2}], [{"a": 3}], "Fails in both versions"),
    ([], [{"a": 2}], "Inconclusive"),
    ([{"a": 1}], [], "Inconclusive"),
])
def test_all_five_verdicts(before, after, verdict):
    result = compare(before, after, {"op": "equals", "field": "a", "value": 1})
    assert result["verdict"] == verdict


def test_inconclusive_still_shows_filled_side_evidence():
    result = compare([], [{"a": 2}], {"op": "equals", "field": "a", "value": 1})
    assert result["before"]["status"] == "No data"
    assert result["after"]["evidence"][0]["path"] == "/0/a"


def test_missing_differs_from_null():
    rows = [{"x": None}, {}]
    ex = compare(rows, rows, {"op": "exists", "field": "x"})["after"]
    assert ex["passed"] == 1 and ex["evidence"][0]["reason"] == "missing"
    assert "actual" not in ex["evidence"][0]
    eq = compare(rows, rows, {"op": "equals", "field": "x", "value": None})["after"]
    assert eq["passed"] == 1


def test_false_zero_and_string_false_are_distinct():
    rows = [{"v": False}, {"v": 0}, {"v": "false"}]
    result = compare(rows, rows, {"op": "equals", "field": "v", "value": False})["after"]
    assert result["passed"] == 1 and result["failed"] == 2


def test_one_equals_one_point_zero_but_bool_is_not_number():
    rows = [{"v": 1}, {"v": 1.0}, {"v": True}]
    result = compare(rows, rows, {"op": "equals", "field": "v", "value": 1})["after"]
    assert result["passed"] == 2
    typed = compare(rows, rows, {"op": "type", "field": "v", "type": "number"})["after"]
    assert typed["passed"] == 2 and typed["evidence"][0]["actualType"] == "boolean"
    assert kind(True) == "boolean" and kind(0) == "number"


def test_duplicate_ids_order_and_length_do_not_change_meaning():
    a = [{"id": 1, "ok": True}, {"id": 1, "ok": True}]
    b = [{"ok": True}, {"id": 9, "ok": True}, {"id": 1, "ok": True}]
    assert compare(a, b, {"op": "equals", "field": "ok", "value": True})["verdict"] == "Expectation preserved"


def test_more_than_twenty_failures_truncates_evidence_but_counts_all():
    rows = [{"id": i, "ok": False} for i in range(57)]
    side = compare(rows, rows, {"op": "equals", "field": "ok", "value": True})["after"]
    assert side["failed"] == 57 and len(side["evidence"]) == 20 and side["truncated"] == 37
    assert "37 more failing item(s) not shown" in report(compare(rows, rows, {"op": "equals", "field": "ok", "value": True}))


def test_pointer_escaping():
    assert pointer(3, "a/b~c") == "/3/a~1b~0c"


def test_501_items_rejected():
    with pytest.raises(Invalid) as exc:
        check_snapshot([{"a": 1}] * 501, "after")
    assert exc.value.field == "after"


def test_129_kib_rejected_with_413():
    big = [{"blob": "x" * 1000} for _ in range(132)]
    with pytest.raises(Invalid) as exc:
        check_snapshot(big, "before")
    assert exc.value.status == 413


def test_duplicate_keys_rejected_before_parser_drops_them():
    with pytest.raises(Invalid, match="Duplicate key"):
        parse_json('[{"id":1,"id":2}]')


def test_invalid_json_reports_line_and_column():
    with pytest.raises(Invalid) as exc:
        parse_json('[\n {"id": 1,}\n]')
    assert exc.value.status == 400 and exc.value.line == 2


def test_nested_and_wrong_top_level_rejected():
    with pytest.raises(Invalid, match="flat"):
        check_snapshot([{"a": {"b": 1}}], "before")
    with pytest.raises(Invalid, match="top-level"):
        check_snapshot({"a": 1}, "before")
    with pytest.raises(Invalid):
        parse_json("[NaN]")


def test_more_than_100_fields_rejected():
    row = {f"f{i}": 1 for i in range(101)}
    with pytest.raises(Invalid, match="100 distinct"):
        compare([row], [row], {"op": "exists", "field": "f1"})


def test_rule_shape_is_strict():
    for bad in ({"op": "equals", "field": "a"}, {"op": "gt", "field": "a", "value": 1},
                {"op": "type", "field": "a", "type": "object"},
                {"op": "exists", "field": "a", "extra": 1}, {"op": "equals", "field": "a", "value": [1]}):
        with pytest.raises(Invalid):
            compare([], [], bad)


def test_orders_fixture_with_different_field_names():
    before = json.loads(Path("fixtures/orders/before.json").read_text())
    after = json.loads(Path("fixtures/orders/after.json").read_text())
    result = compare(before, after, {"op": "equals", "field": "status", "value": "paid"})
    assert result["verdict"] == "Regression detected"
    assert result["after"]["evidence"][0]["path"] == "/1/status"
    assert result["after"]["evidence"][0]["actual"] == "pending"


def test_describe_and_exact():
    assert describe(RULE) == 'Every item must have "completed" equal to true.'
    assert exact(RULE) == "completed equals true"


def test_evaluator_under_500ms_for_500_items_per_side():
    rows = [{"id": i, "completed": i % 2 == 0, "title": f"task {i}"} for i in range(500)]
    samples = []
    for _ in range(10):
        start = time.perf_counter()
        compare(rows, rows, RULE)
        samples.append(time.perf_counter() - start)
    assert max(samples) < 0.5
