"""Exercise the SDK adapter boundary with a test-only tool dispatcher."""

import os
import sys
import unittest
from types import SimpleNamespace
from unittest.mock import patch

from agent_worker import propose
from evaluator import Invalid


class AgentBoundary(unittest.TestCase):
    def dispatch(self, calls, confirmed=None):
        class ScriptedAgent:
            def __init__(self, **kwargs):
                self.tools = {fn.__name__: fn for fn in kwargs["tools"]}

            def __enter__(self):
                return self

            def __exit__(self, *args):
                pass

            def run(self, prompt):
                for name, args in calls:
                    self.tools[name](*args)

        fake = SimpleNamespace(tool=lambda **kwargs: lambda fn: fn, Agent=ScriptedAgent)
        data = {
            "requestId": "test",
            "expectation": "Every order is paid.",
            "fields": [{"name": "status", "types": ["string"]}],
            "confirmedField": confirmed,
        }
        with (
            patch.dict(sys.modules, openminion=fake),
            patch.dict(os.environ, ORYN_AGENT_CONFIG="test.json"),
        ):
            return propose(data)

    def test_tool_arguments_survive(self):
        rule = self.dispatch([("propose_equals", ("status", '"paid"'))])
        self.assertEqual(
            rule["rule"], {"op": "equals", "field": "status", "value": "paid"}
        )
        self.assertEqual(
            self.dispatch([("propose_type", ("status", "string"))])["rule"]["type"],
            "string",
        )
        self.assertEqual(
            self.dispatch([("propose_exists", ("status",))])["rule"]["op"], "exists"
        )

    def test_one_callback_required(self):
        for calls in ([], [("propose_exists", ("status",))] * 2):
            with self.assertRaises(Invalid):
                self.dispatch(calls)

    def test_missing_field_confirmation(self):
        calls = [("propose_exists", ("currency",))]
        self.assertEqual(self.dispatch(calls)["kind"], "clarify")
        self.assertEqual(self.dispatch(calls, "currency")["kind"], "rule")

    def test_question_lists_known_fields(self):
        result = self.dispatch(
            [("ask_clarification", ("Which field should be checked?",))]
        )
        self.assertEqual(result["options"], ["status"])

    def test_rejects_invalid_tool_value(self):
        with self.assertRaises(Invalid):
            self.dispatch([("propose_equals", ("status", "{}"))])
