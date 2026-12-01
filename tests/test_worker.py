"""oryn.agent_worker.propose with a fake OpenMinion Agent (no network, no provider)."""

from types import SimpleNamespace

import openminion
import pytest

from oryn import agent_worker
from oryn.evaluator import Invalid

FIELDS = [{"name": "id", "types": ["number"]}, {"name": "completed", "types": ["boolean"]}]
PROPOSALS = {"propose_exists", "propose_type", "propose_equals"}


def fake_agent(script, seen):
    """Agent stand-in. `script(call, cancel_event)` decides which tools the "model" calls.

    `call(name, **args)` mimics OpenMinion's action policy: proposal tools (no READ_ONLY
    scope) go through the approval callback first and only run if it returns True;
    ask_clarification (READ_ONLY) runs directly.
    """

    class FakeAgent:
        def __init__(self, *, tools, session_id, **_):
            self.tools = {t.__name__: t for t in tools}
            seen["session_id"] = session_id

        def __enter__(self):
            return self

        def __exit__(self, *exc):
            return False

        def run(self, message, *, timeout_seconds=None, cancel_event=None, approval_callback=None):
            assert timeout_seconds and timeout_seconds < 30
            seen["message"] = message

            def call(name, **args):
                if name in PROPOSALS:
                    seen["approved"] = approval_callback(name, args, "appr_1")
                    if not seen["approved"]:
                        return "denied"
                return self.tools[name](**args)

            script(call, cancel_event)
            return SimpleNamespace(run_state="completed", run_id="run_1",
                                   stats={"llm_calls": 2, "tool_calls": 0, "input_tokens": 5600, "secret": "x"})

    return FakeAgent


@pytest.fixture
def run(monkeypatch, tmp_path):
    monkeypatch.setenv("ORYN_AGENT_CONFIG", str(tmp_path / "agents.json"))
    seen: dict = {}

    def go(script, **extra):
        monkeypatch.setattr(openminion, "Agent", fake_agent(script, seen), raising=False)
        out = agent_worker.propose({"expectation": "Every returned task must be completed.",
                                    "fields": FIELDS, "requestId": "t1", "confirmedField": None, **extra})
        return out, seen
    return go


def test_proposal_is_held_at_the_approval_gate(run):
    def script(call, cancel):
        assert call("propose_equals", field="completed", literal_json="true") == "denied"
        assert cancel.is_set()  # the worker ends the turn once the proposal is held

    out, seen = run(script)
    assert out["kind"] == "rule" and out["rule"] == {"op": "equals", "field": "completed", "value": True}
    assert seen["approved"] is False  # the model never executes anything; the human confirms later
    assert out["agent"]["approvalGate"] == "held" and out["agent"]["approvalId"] == "appr_1"
    assert out["agent"]["stats"] == {"llm_calls": 2, "tool_calls": 0, "input_tokens": 5600}  # only known keys


def test_cancel_exception_after_proposal_is_a_success(run):
    def script(call, cancel):
        call("propose_exists", field="id")
        raise RuntimeError("turn cancelled")

    out, _ = run(script)
    assert out["rule"] == {"op": "exists", "field": "id"} and out["agent"]["runState"] == "cancelled_after_proposal"


def test_failure_before_any_proposal_propagates(run):
    def script(call, cancel):
        raise TimeoutError("Turn execution timed out")

    with pytest.raises(TimeoutError):
        run(script)


def test_bare_word_literal_becomes_string(run):
    out, _ = run(lambda call, cancel: call("propose_equals", field="completed", literal_json="paid"))
    assert out["rule"]["value"] == "paid"


def test_only_the_first_proposal_is_held(run):
    def script(call, cancel):
        call("propose_exists", field="id")
        call("propose_exists", field="completed")

    out, _ = run(script)
    assert out["rule"] == {"op": "exists", "field": "id"}


def test_two_executed_proposals_are_rejected(run, monkeypatch):
    def script(call, cancel):
        call("ask_clarification", question="a?")
        call("ask_clarification", question="b?")

    with pytest.raises(Invalid):
        run(script)


def test_clarification_runs_without_approval_and_keeps_known_fields(run):
    out, seen = run(lambda call, cancel: call("ask_clarification", question="Which flag?", candidate_fields="completed, nope"))
    assert out["kind"] == "clarify" and out["options"] == ["completed"] and "approved" not in seen
    assert out["agent"]["approvalGate"] == "not_used" and out["agent"]["session"] == "new"


def test_answer_continues_the_session(run):
    out, seen = run(lambda call, cancel: call("propose_equals", field="completed", literal_json="true"),
                    sessionId="a" * 32, answer="completed")
    assert seen["session_id"] == "a" * 32
    assert "answered your clarifying question" in seen["message"] and "propose_equals" in seen["message"]
    assert out["agent"]["session"] == "continued"


def test_to_rule_maps_gate_arguments():
    assert agent_worker.to_rule("propose_type", {"field": "v", "json_type": "number"}) == {"op": "type", "field": "v", "type": "number"}
    assert agent_worker.to_rule("propose_equals", {"field": "v", "literal_json": "null"}) == {"op": "equals", "field": "v", "value": None}
    assert agent_worker.to_rule("delete_everything", {"field": "v"}) is None
    assert agent_worker.to_rule("propose_exists", {}) is None


def test_task_update_is_not_offered_on_oryn_tools(monkeypatch):
    from openminion.modules.brain.loop.context import task_context, task_entry

    monkeypatch.setattr(task_context, "with_task_update_schema", lambda spec, *, required: ("injected", spec.name))
    monkeypatch.setattr(task_entry, "resolve_entry_task_update", lambda *a, **k: None)
    agent_worker.tolerate_stray_task_update()
    ours = SimpleNamespace(name="propose_equals")
    other = SimpleNamespace(name="web_fetch")
    assert task_context.with_task_update_schema(ours, required=False) is ours
    assert task_context.with_task_update_schema(other, required=False) == ("injected", "web_fetch")
    assert task_context.with_task_update_schema(ours, required=True) == ("injected", "propose_equals")


def test_stray_task_update_is_dropped_on_first_input(monkeypatch):
    from openminion.modules.brain.loop.context import task_entry

    def strict(state, response, *, user_input, clarify, recovery_only=False):
        if any("task_update" in c.arguments for c in response.tool_calls):
            raise ValueError("bad quote")
        return "verbatim"

    monkeypatch.setattr(task_entry, "resolve_entry_task_update", strict)
    assert agent_worker.tolerate_stray_task_update() is True
    call = SimpleNamespace(arguments={"field": "status", "literal_json": "paid", "task_update": {"x": 1}}, raw_arguments="{}")
    out = task_entry.resolve_entry_task_update(SimpleNamespace(resolved_task_context=None),
                                               SimpleNamespace(tool_calls=[call]), user_input="u", clarify=False)
    assert out == "verbatim" and call.arguments == {"field": "status", "literal_json": "paid"}

    # An active task context keeps the SDK's strict behaviour.
    call2 = SimpleNamespace(arguments={"field": "a", "task_update": {}}, raw_arguments="{}")
    with pytest.raises(ValueError):
        task_entry.resolve_entry_task_update(SimpleNamespace(resolved_task_context=object()),
                                             SimpleNamespace(tool_calls=[call2]), user_input="u", clarify=False)


def test_echoed_or_tiny_questions_are_replaced(run):
    out, _ = run(lambda call, cancel: call("ask_clarification", question="Every returned task must be completed.`}"))
    assert out["question"] == agent_worker.DEFAULT_QUESTION
    good, _ = run(lambda call, cancel: call("ask_clarification", question="Should completed be true for every task?"))
    assert good["question"] == "Should completed be true for every task?"


def test_answer_turn_keeps_active_task_for_oryn_tools(monkeypatch):
    from openminion.modules.brain.loop.context import task_entry

    def strict(state, response, *, user_input, clarify, recovery_only=False):
        raise ValueError("Missing task_update for a clarification or active request")

    monkeypatch.setattr(task_entry, "resolve_entry_task_update", strict)
    agent_worker.tolerate_stray_task_update()
    active = object()
    ours = SimpleNamespace(name="propose_equals", arguments={"field": "completed", "literal_json": "true"}, raw_arguments="{}")
    assert task_entry.resolve_entry_task_update(SimpleNamespace(resolved_task_context=active),
                                                SimpleNamespace(tool_calls=[ours]), user_input="u", clarify=False) is active
    foreign = SimpleNamespace(name="web_fetch", arguments={}, raw_arguments="{}")
    with pytest.raises(ValueError):
        task_entry.resolve_entry_task_update(SimpleNamespace(resolved_task_context=active),
                                             SimpleNamespace(tool_calls=[foreign]), user_input="u", clarify=False)
