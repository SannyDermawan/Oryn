"""Judging and aggregation of the provider matrix, on hand-written outcomes (no model calls)."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))

from matrix_child import scrub
from matrix_report import judge, render_markdown, summarize

RULE = {"kind": "rule", "op": "equals", "field": "completed", "value": True}


def proposal(value=True, field="completed"):
    return {"result": {"kind": "rule", "rule": {"op": "equals", "field": field, "value": value}}, "calls": []}


def test_judge_rule_is_type_strict():
    assert judge(RULE, proposal()) == (True, "")
    assert judge(RULE, proposal(value=1)) == (False, "wrong_rule")
    assert judge(RULE, proposal(value="true")) == (False, "wrong_rule")


def test_judge_kind_mismatches():
    assert judge(RULE, {"result": {"kind": "clarify"}}) == (False, "asked_instead_of_proposing")
    assert judge({"kind": "clarify"}, proposal()) == (False, "proposed_instead_of_asking")
    assert judge({"kind": "clarify"}, {"result": {"kind": "clarify"}}) == (True, "")


def test_judge_explains_missing_proposals():
    call = {"status": 200, "tool_calls": [], "text": "Sure!"}
    assert judge(RULE, {"calls": [call]})[1] == "plain_text_no_tool"
    assert judge(RULE, {"calls": [{"status": 429}]})[1] == "http_429"
    bad = {"status": 400, "error": '{"code":"tool_use_failed"}'}
    assert judge(RULE, {"calls": [bad]})[1] == "http_400_tool_validation"
    canned = {"calls": [{"status": 200, "tool_calls": [{"name": "propose_equals"}]}],
              "runs": [{"output_text": "I could not safely update the task conditions. Please restate."}]}
    assert judge(RULE, canned)[1] == "canned_restate"
    called = {"calls": [{"status": 200, "tool_calls": [{"name": "propose_equals"}]}]}
    assert judge(RULE, called)[1] == "tool_called_but_not_run"
    assert judge(RULE, {"timed_out": True})[1] == "timeout"
    routing_only = {"calls": [{"status": 200, "tool_calls": []}, {"status": 200, "tool_calls": [{"name": "submit_output"}]}]}
    assert judge(RULE, routing_only)[1] == "plain_text_no_tool"
    empty = {"calls": [{"status": 200}], "runs": [{"output_text": "EMPTY_PROVIDER_RESPONSE: nothing usable"}]}
    assert judge(RULE, empty)[1] == "empty_response"
    assert judge(RULE, {"calls": [], "exception": {"type": "ValueError", "message": "x"}})[1] == "error_before_model_call"


def run(passed, failure="", seconds=2.0, tokens=100, status=200, case="task42"):
    return {"target": "m", "case": case, "passed": passed, "failure": failure, "seconds": seconds,
            "calls": [{"status": status, "input_tokens": tokens}]}


def test_summarize_excludes_rate_limits_from_scores():
    rows = summarize([run(True, seconds=1.0), run(False, "wrong_rule", seconds=5.0, status=400),
                      run(False, "http_429", status=429)])
    assert rows == [{"target": "m", "case": "task42", "passed": 1, "scored": 2, "rate_limited": 1,
                     "median_s": 3.0, "max_s": 5.0, "model_calls": 1.0, "input_tokens": 100,
                     "text_tool_calls": 0, "http_400": 1, "failures": {"wrong_rule": 1}}]


def test_markdown_lists_rows_and_untested():
    text = render_markdown({"samples": 1, "not_tested": {"Portal": "no key"}, "cases": {"task42": "x"}}, [run(True)])
    assert "| m | task42 | 1/1 |" in text and "**Portal**: no key" in text


def test_scrub_removes_account_ids_and_keys():
    text = scrub("Rate limit for organization org_01abcDEF with gsk_secretsecret and Bearer abc.def")
    assert "org_" not in text and "gsk_" not in text and "abc.def" not in text
