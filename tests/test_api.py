import json
import subprocess

import pytest
from fastapi.testclient import TestClient

from oryn import agent_worker
from oryn import app as appmod
from oryn.agent_worker import normalize
from oryn.evaluator import Invalid

client = TestClient(appmod.app)
FIELDS = [{"name": "id", "types": ["number"]}, {"name": "completed", "types": ["boolean"]}]
RULE = {"op": "equals", "field": "completed", "value": True}


@pytest.fixture(autouse=True)
def isolated_quota(tmp_path, monkeypatch):
    monkeypatch.setenv("ORYN_QUOTA_DB", str(tmp_path / "quota.sqlite"))


@pytest.fixture
def provider(monkeypatch, tmp_path):
    cfg = tmp_path / "agents.json"
    cfg.write_text("{}")
    monkeypatch.setenv("ORYN_AGENT_CONFIG", str(cfg))
    monkeypatch.setattr(appmod, "provider_ready", lambda: True)

    def use(reply):
        def fake(payload, timeout, home=None):
            assert {"expectation", "fields", "requestId", "confirmedField", "sessionId"} <= set(payload)
            if isinstance(reply, Exception):
                raise reply
            return reply(payload) if callable(reply) else reply
        monkeypatch.setattr(appmod, "run_worker", fake)
    return use


def post(path, payload, **kw):
    return client.post(path, content=json.dumps(payload), headers={"content-type": "application/json"}, **kw)


def test_health_and_demo_endpoints():
    assert client.get("/healthz").json() == {"status": "ok"}
    before = client.get("/api/demo/tasks/before")
    after = client.get("/api/demo/tasks/after")
    assert before.status_code == after.status_code == 200
    assert before.headers["content-type"].startswith("application/json")
    assert before.json() == [{"id": 41, "completed": True}, {"id": 42, "completed": True}]
    assert after.json() == [{"id": 41, "completed": True}, {"id": 42, "completed": False}]
    assert client.get("/api/demo/tasks/middle").status_code == 404


def test_readyz_never_leaks_secrets(monkeypatch):
    monkeypatch.setenv("ORYN_ANCHOR_PRIVATE_KEY", "0x" + "ab" * 32)
    text = client.get("/readyz").text + client.get("/api/config").text
    assert "abab" not in text


def test_run_task_42_end_to_end():
    before = client.get("/api/demo/tasks/before").json()
    after = client.get("/api/demo/tasks/after").json()
    res = post("/api/run", {"before": before, "after": after, "rule": RULE, "revision": 3})
    data = res.json()
    assert res.status_code == 200
    assert data["verdict"] == "Regression detected" and data["revision"] == 3
    assert data["after"]["evidence"][0]["path"] == "/1/completed"
    assert "After /1/completed (id 42): expected true, got false." in data["report"]
    assert data["reportHash"].startswith("0x") and len(data["reportHash"]) == 66
    assert data["requestId"]


@pytest.mark.parametrize("raw,status,code", [
    ('{"before": [', 400, "malformed_json"),
    ('{"before":[],"after":[],"rule":{"op":"exists","field":"a"},"revision":1,"revision":2}', 422, "invalid_input"),
    ('{"before":{},"after":[],"rule":{"op":"exists","field":"a"},"revision":1}', 422, "invalid_input"),
    ('{"before":[],"after":[],"rule":{"op":"exists","field":"a"},"revision":"1"}', 422, "invalid_input"),
    ('{"before":[],"after":[],"rule":{"op":"exists","field":"a"},"revision":1,"x":1}', 422, "invalid_input"),
])
def test_run_error_contract(raw, status, code):
    res = client.post("/api/run", content=raw, headers={"content-type": "application/json"})
    assert res.status_code == status and res.json()["code"] == code and res.json()["requestId"]


def test_run_rejects_oversized_snapshot_with_413():
    rows = [{"blob": "x" * 1000} for _ in range(132)]
    res = post("/api/run", {"before": rows, "after": [], "rule": RULE, "revision": 1})
    assert res.status_code == 413 and res.json()["field"] == "before"


def test_run_rejects_body_over_limit():
    res = client.post("/api/run", content=b"[" + b" " * (301 * 1024) + b"]",
                      headers={"content-type": "application/json"})
    assert res.status_code == 413


def test_interpret_without_provider_is_503():
    res = post("/api/interpret", {"expectation": "Every returned task must be completed.", "fields": FIELDS, "revision": 1})
    assert res.status_code == 503 and res.json()["code"] == "provider_unavailable"


def test_interpret_rule(provider):
    provider({"kind": "rule", "rule": RULE, "summary": "Every item must have \"completed\" equal to true.",
              "tool": "propose_equals"})
    res = post("/api/interpret", {"expectation": "Every returned task must be completed.", "fields": FIELDS, "revision": 7})
    data = res.json()
    assert res.status_code == 200 and data["kind"] == "rule" and data["rule"] == RULE and data["revision"] == 7


def test_interpret_clarify(provider):
    provider({"kind": "clarify", "question": "Which field?", "options": ["id", "completed"], "tool": "ask_clarification"})
    data = post("/api/interpret", {"expectation": "It must be done", "fields": FIELDS, "revision": 2}).json()
    assert data["kind"] == "clarify" and data["options"] == ["id", "completed"]


@pytest.mark.parametrize("reply,status,code", [
    (subprocess.TimeoutExpired("x", 30), 504, "timeout"),
    ({"error": "timeout"}, 504, "timeout"),
    ({"error": "quota"}, 429, "quota"),
    ({"error": "schema"}, 503, "provider_unavailable"),
    ({"kind": "banana"}, 503, "provider_unavailable"),
    ({}, 503, "provider_unavailable"),
])
def test_interpret_failures_keep_contract(provider, reply, status, code):
    provider(reply)
    res = post("/api/interpret", {"expectation": "x", "fields": FIELDS, "revision": 1})
    assert res.status_code == status and res.json()["code"] == code


def test_interpret_quota_429(provider, monkeypatch):
    monkeypatch.setenv("ORYN_PER_MINUTE", "2")
    provider({"kind": "rule", "rule": RULE, "summary": "s", "tool": "propose_equals"})
    codes = [post("/api/interpret", {"expectation": "x", "fields": FIELDS, "revision": i}).status_code for i in range(3)]
    assert codes == [200, 200, 429]


def test_interpret_validates_expectation_length(provider):
    provider({"kind": "rule", "rule": RULE, "summary": "s"})
    assert post("/api/interpret", {"expectation": " ", "fields": FIELDS, "revision": 1}).status_code == 422
    assert post("/api/interpret", {"expectation": "x" * 501, "fields": FIELDS, "revision": 1}).status_code == 422


def test_normalize_accepts_exactly_one_proposal():
    fields = ["id", "completed"]
    assert normalize([RULE], fields)["kind"] == "rule"
    with pytest.raises(Invalid):
        normalize([], fields)
    with pytest.raises(Invalid):
        normalize([RULE, RULE], fields)
    absent = normalize([{"op": "exists", "field": "done"}], fields)
    assert absent["kind"] == "clarify" and absent["options"] == fields
    assert normalize([{"op": "exists", "field": "done"}], fields, "done")["kind"] == "rule"
    clar = normalize([{"question": "Which one?", "options": ["completed", "nope"]}], fields)
    assert clar["options"] == ["completed"]


def test_anchor_disabled_by_default():
    res = post("/api/anchor", {"reportHash": "0x" + "0" * 64})
    assert res.status_code == 503 and res.json()["code"] == "anchor_unavailable"


def test_anchor_calldata_layout():
    pytest.importorskip("eth_account")
    from oryn import anchor
    result = post("/api/run", {"before": [{"a": 1}], "after": [{"a": 2}],
                               "rule": {"op": "equals", "field": "a", "value": 1}, "revision": 1}).json()
    data = anchor.calldata(result)
    assert len(data) == 4 + 32 * 7
    assert data[4:36].hex() == result["reportHash"][2:]
    assert int.from_bytes(data[68:100], "big") == 0  # Regression detected


def test_unknown_api_route_is_json_404():
    res = client.get("/api/nope")
    assert res.status_code == 404 and res.json()["code"] == "not_found"


def test_worker_module_importable():
    assert "exactly one" in agent_worker.INSTRUCTIONS


def test_anchor_send_signs_with_lowercase_contract(monkeypatch):
    pytest.importorskip("eth_account")
    import asyncio

    from oryn import anchor
    from oryn.evaluator import compare

    monkeypatch.setenv("ORYN_ANCHOR_CONTRACT", "0x5617ca05a778dd09d7181cdf016569036d454c0f")
    monkeypatch.setenv("ORYN_ANCHOR_RPC", "http://rpc.invalid")
    monkeypatch.setenv("ORYN_ANCHOR_PRIVATE_KEY", "0x" + "11" * 32)
    sent = {}

    async def fake_rpc(client, url, method, params):
        sent[method] = params
        return {"eth_getTransactionCount": "0x0", "eth_estimateGas": "0x5208", "eth_gasPrice": "0x5f5e100",
                "eth_sendRawTransaction": "0x" + "ab" * 32, "eth_call": "0x" + "00" * 32}[method]

    monkeypatch.setattr(anchor, "_rpc", fake_rpc)
    result = compare([{"a": 1}], [{"a": 2}], {"op": "equals", "field": "a", "value": 1})
    receipt = asyncio.run(anchor.send(result))
    assert receipt["txHash"] == "0x" + "ab" * 32
    assert receipt["explorerUrl"].endswith(receipt["txHash"])
    assert sent["eth_sendRawTransaction"][0].startswith("0x02")  # EIP-1559 typed tx


def test_anchor_points_to_existing_receipt(monkeypatch):
    pytest.importorskip("eth_account")
    import asyncio

    from oryn import anchor
    from oryn.evaluator import compare

    monkeypatch.setenv("ORYN_ANCHOR_CONTRACT", "0x5617ca05a778dd09d7181cdf016569036d454c0f")
    monkeypatch.setenv("ORYN_ANCHOR_RPC", "http://rpc.invalid")
    monkeypatch.setenv("ORYN_ANCHOR_PRIVATE_KEY", "0x" + "11" * 32)
    methods = []

    async def fake_rpc(client, url, method, params):
        methods.append(method)
        return {"eth_call": "0x" + "00" * 31 + "01", "eth_getLogs": [{"transactionHash": "0x" + "cd" * 32}]}[method]

    monkeypatch.setattr(anchor, "_rpc", fake_rpc)
    result = compare([{"a": 1}], [{"a": 2}], {"op": "equals", "field": "a", "value": 1})
    receipt = asyncio.run(anchor.send(result))
    assert receipt["alreadyAnchored"] is True and receipt["txHash"] == "0x" + "cd" * 32
    assert "eth_sendRawTransaction" not in methods


def test_clarification_continues_the_same_agent_session(provider, monkeypatch):
    calls = []

    def fake(payload, timeout, home=None):
        calls.append((dict(payload), home))
        if "answer" not in payload:
            return {"kind": "clarify", "question": "Which flag?", "options": ["done", "completed"], "tool": "ask_clarification"}
        return {"kind": "rule", "rule": {"op": "equals", "field": payload["answer"], "value": True},
                "summary": "s", "tool": "propose_equals", "agent": {"session": "continued"}}

    monkeypatch.setattr(appmod, "run_worker", fake)
    fields = [{"name": "done", "types": ["boolean"]}, {"name": "completed", "types": ["boolean"]}]
    first = post("/api/interpret", {"expectation": "It should be fine", "fields": fields, "revision": 1}).json()
    assert first["kind"] == "clarify" and len(first["sessionId"]) == 32
    home = calls[0][1]
    assert home and __import__("os").path.isdir(home)  # kept while the question is open

    second = post("/api/interpret", {"expectation": "It should be fine", "fields": fields, "revision": 1,
                                     "sessionId": first["sessionId"], "answer": "completed"}).json()
    assert second["kind"] == "rule" and second["rule"]["field"] == "completed"
    assert calls[1][0]["sessionId"] == first["sessionId"] and calls[1][1] == home
    assert not __import__("os").path.exists(home)  # deleted once the rule exists
    assert first["sessionId"] not in appmod._SESSIONS


def test_expired_session_falls_back_to_a_fresh_request(provider, monkeypatch):
    seen = []

    def fake(payload, timeout, home=None):
        seen.append(payload)
        return {"kind": "rule", "rule": {"op": "exists", "field": "done"}, "summary": "s", "tool": "propose_exists"}

    monkeypatch.setattr(appmod, "run_worker", fake)
    res = post("/api/interpret", {"expectation": "It should be fine", "fields": [{"name": "done", "types": ["boolean"]}],
                                  "revision": 1, "sessionId": "0" * 32, "answer": "done"})
    assert res.status_code == 200
    assert "answer" not in seen[0] and 'Clarification: use the field "done"' in seen[0]["expectation"]
