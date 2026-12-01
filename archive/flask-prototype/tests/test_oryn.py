import json
import os
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from evaluator import Invalid, compare, parse
from server import app, ROOT

RULE = {"op": "equals", "field": "completed", "value": True}
BEFORE, AFTER = [
    json.loads((ROOT / "fixtures" / (k + ".json")).read_text())
    for k in ("before", "after")
]


class EvaluatorTests(unittest.TestCase):
    def test_task_42_and_repair(self):
        r = compare(BEFORE, AFTER, RULE)
        self.assertEqual(
            (r["verdict"], r["before"]["passed"], r["after"]["passed"]),
            ("Regression detected", 2, 1),
        )
        self.assertEqual(
            r["after"]["evidence"],
            [
                dict(
                    index=1,
                    id=42,
                    path="/1/completed",
                    expected=True,
                    actual=False,
                    reason="value mismatch",
                )
            ],
        )
        self.assertEqual(
            compare(BEFORE, BEFORE, RULE)["verdict"], "Expectation preserved"
        )

    def test_matrix(self):
        for before, after, verdict in [
            (AFTER, BEFORE, "Issue resolved"),
            (AFTER, AFTER, "Fails in both versions"),
            ([], AFTER, "Inconclusive"),
            (BEFORE, [], "Inconclusive"),
            ([], [], "Inconclusive"),
        ]:
            self.assertEqual(compare(before, after, RULE)["verdict"], verdict)

    def test_types_and_missing(self):
        rows = [{"x": v} for v in [None, False, 0, "false", 1.0, True, ""]] + [{}]
        for op, extra, passed in [
            ("exists", {}, 7),
            ("type", {"type": "number"}, 2),
            ("equals", {"value": False}, 1),
            ("equals", {"value": 1}, 1),
            ("equals", {"value": None}, 1),
            ("equals", {"value": ""}, 1),
        ]:
            r = compare(rows, [], dict(op=op, field="x", **extra))["before"]
            self.assertEqual(r["passed"], passed)
            self.assertNotIn("actual", r["evidence"][-1])

    def test_evidence_limits_and_pointer(self):
        s = compare([], [{"id": 42}] * 500, {"op": "exists", "field": "~/a"})["after"]
        self.assertEqual(
            (s["failed"], len(s["evidence"]), s["truncated"]), (500, 20, 480)
        )
        self.assertEqual(s["evidence"][19]["path"], "/19/~0~1a")

    def test_paid_orders(self):
        r = compare(
            [{"status": "paid"}],
            [{"status": "pending"}, {"status": "paid"}],
            {"field": "status", "op": "equals", "value": "paid"},
        )
        self.assertEqual(r["after"]["evidence"][0]["actual"], "pending")

    def test_bad_snapshots(self):
        for value in (
            {},
            [1],
            [{"x": []}],
            [{}] * 501,
            [{"x": "x" * 131072}],
            [{str(i): i for i in range(101)}],
        ):
            with self.assertRaises(Invalid):
                compare(value, [], RULE)

    def test_bad_rules(self):
        for r in [
            {},
            dict(RULE, value=[]),
            dict(RULE, extra=True),
            dict(op="type", field="x", type="array"),
        ]:
            with self.assertRaises(Invalid):
                compare([], [], r)

    def test_duplicate_decoded_key(self):
        with self.assertRaises(Invalid):
            parse(r'[{"x":1,"\u0078":2}]')


class ApiTests(unittest.TestCase):
    def test_snapshot_wire_size_and_duplicate_location(self):
        for raw, status, side in [
            (
                '{"before":[' + " " * 131072 + '],"after":[],"revision":1}',
                413,
                "before",
            ),
            ('{"after":[{"id":1,"id":2}],"revision":1}', 422, "after"),
        ]:
            response = self.client.post(
                "/api/run", data=raw, content_type="application/json"
            )
            self.assertEqual(
                (response.status_code, response.json["field"]), (status, side)
            )

    def setUp(self):
        self.client = app.test_client()
        self.query = dict(
            revision=7,
            expectation="Every returned task must be completed.",
            fields=[dict(name="completed", types=["boolean"])],
        )

    def test_public_routes(self):
        for url in ["/", "/app", "/assets/main.js", "/assets/style.css", "/healthz"]:
            with self.client.get(url) as r:
                self.assertEqual(r.status_code, 200)
        for k, rows in zip(("before", "after"), (BEFORE, AFTER)):
            with self.client.get("/api/demo/tasks/" + k) as r:
                self.assertEqual(r.json, rows)

    def test_run(self):
        r = self.client.post(
            "/api/run", json=dict(before=BEFORE, after=AFTER, rule=RULE, revision=3)
        )
        self.assertEqual(r.json["revision"], 3)
        self.assertEqual(r.json["verdict"], "Regression detected")
        self.assertTrue(r.json["requestId"])

    def test_invalid_body(self):
        for raw, status in [(b"{}", 422), (b"{", 400), (b"x" * 310000, 413)]:
            r = self.client.post("/api/run", data=raw, content_type="application/json")
            self.assertEqual(r.status_code, status)
            self.assertIn("requestId", r.json)

    def test_provider_offline(self):
        with patch("server.configured", return_value=False):
            self.assertEqual(
                self.client.post("/api/interpret", json=self.query).status_code, 503
            )
            self.assertEqual(self.client.get("/readyz").status_code, 503)

    def test_raw_rows_forbidden_in_interpretation(self):
        self.assertEqual(
            self.client.post(
                "/api/interpret", json=dict(self.query, before=BEFORE)
            ).status_code,
            422,
        )

    def test_timeout_quota_and_malformed(self):
        with (
            tempfile.TemporaryDirectory() as tmp,
            patch.dict(
                os.environ,
                {
                    "ORYN_AGENT_CONFIG": "test.json",
                    "ORYN_QUOTA_DB": str(Path(tmp) / "quota.db"),
                    "ORYN_PER_MINUTE": "2",
                },
            ),
            patch("server.configured", return_value=True),
        ):
            with patch(
                "server.subprocess.run", side_effect=subprocess.TimeoutExpired([], 1)
            ):
                self.assertEqual(
                    self.client.post("/api/interpret", json=self.query).status_code, 504
                )
            with patch(
                "server.subprocess.run",
                return_value=subprocess.CompletedProcess([], 0, "garbage"),
            ):
                self.assertEqual(
                    self.client.post("/api/interpret", json=self.query).status_code, 503
                )
            r = self.client.post("/api/interpret", json=self.query)
            self.assertEqual((r.status_code, r.json["retryAfter"]), (429, 60))
