"""oryn.agent_worker.propose with a fake OpenMinion Agent (no network, no provider)."""

import openminion
import pytest

from oryn import agent_worker
from oryn.evaluator import Invalid

FIELDS = [{"name": "id", "types": ["number"]}, {"name": "completed", "types": ["boolean"]}]


def fake_agent(script):
    """Agent stand-in: `script(tools, cancel_event)` decides which tools to call."""

    class FakeAgent:
        def __init__(self, *, tools, **_):
            self.tools = {t.__name__: t for t in tools}

        def __enter__(self):
            return self

        def __exit__(self, *exc):
            return False

        def run(self, message, *, timeout_seconds=None, cancel_event=None):
            assert timeout_seconds and timeout_seconds < 30
            return script(self.tools, cancel_event)

    return FakeAgent


@pytest.fixture
def run(monkeypatch, tmp_path):
    monkeypatch.setenv("ORYN_AGENT_CONFIG", str(tmp_path / "agents.json"))

    def go(script):
        monkeypatch.setattr(openminion, "Agent", fake_agent(script), raising=False)
        return agent_worker.propose({"expectation": "Every returned task must be completed.",
                                     "fields": FIELDS, "requestId": "t1", "confirmedField": None})
    return go


def test_proposal_then_cancel_is_a_success(run):
    def script(tools, cancel):
        tools["propose_equals"](field="completed", literal_json="true")
        assert cancel.is_set()  # the worker stops the turn right after the proposal
        raise RuntimeError("turn cancelled")

    out = run(script)
    assert out["kind"] == "rule" and out["rule"] == {"op": "equals", "field": "completed", "value": True}


def test_failure_before_any_proposal_propagates(run):
    def script(tools, cancel):
        raise TimeoutError("Turn execution timed out")

    with pytest.raises(TimeoutError):
        run(script)


def test_bare_word_literal_becomes_string(run):
    out = run(lambda tools, cancel: tools["propose_equals"](field="completed", literal_json="paid"))
    assert out["rule"]["value"] == "paid"


def test_two_proposals_are_rejected(run):
    def script(tools, cancel):
        tools["propose_exists"](field="id")
        tools["propose_exists"](field="completed")

    with pytest.raises(Invalid):
        run(script)


def test_clarification_keeps_only_known_fields(run):
    out = run(lambda tools, cancel: tools["ask_clarification"](question="Which flag?", candidate_fields="completed, nope"))
    assert out == {"kind": "clarify", "question": "Which flag?", "options": ["completed"], "tool": "ask_clarification"}


def test_stray_task_update_is_dropped_on_first_input(monkeypatch):
    from types import SimpleNamespace

    from openminion.modules.brain.loop.context import task_entry

    seen = []

    def strict(state, response, *, user_input, clarify, recovery_only=False):
        seen.append([dict(c.arguments) for c in response.tool_calls])
        if any("task_update" in c.arguments for c in response.tool_calls):
            raise ValueError("bad quote")
        return "verbatim"

    monkeypatch.setattr(task_entry, "resolve_entry_task_update", strict)
    assert agent_worker.tolerate_stray_task_update() is True
    call = SimpleNamespace(arguments={"field": "status", "literal_json": "paid", "task_update": {"x": 1}}, raw_arguments="{}")
    state = SimpleNamespace(resolved_task_context=None)
    out = task_entry.resolve_entry_task_update(state, SimpleNamespace(tool_calls=[call]), user_input="u", clarify=False)
    assert out == "verbatim" and call.arguments == {"field": "status", "literal_json": "paid"}

    # An active task context keeps the SDK's strict behaviour.
    call2 = SimpleNamespace(arguments={"field": "a", "task_update": {}}, raw_arguments="{}")
    with pytest.raises(ValueError):
        task_entry.resolve_entry_task_update(SimpleNamespace(resolved_task_context=object()),
                                             SimpleNamespace(tool_calls=[call2]), user_input="u", clarify=False)
