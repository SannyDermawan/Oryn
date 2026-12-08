"""The real SDK against a scripted local model: the tool is held, never executed."""

from __future__ import annotations

import json
import sys
import threading
from decimal import Decimal
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import pytest

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(HERE))

import approval_gated_proposer as example

CLASSIFIER = {"answer_mode": "local_only", "confidence": 0.9, "domain": "other", "intent": "local",
              "needs_exact_date": False, "needs_live_data": False, "needs_sources": False,
              "reason": "local", "time_sensitive": False}


class Model(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers["content-length"])))
        names = [t["function"]["name"] for t in body.get("tools") or []]
        if names == ["submit_output"]:
            name, args = "submit_output", CLASSIFIER
        else:
            name, args = "propose_refund", {"order_id": "A-104", "amount": "25.00"}
        message = {"role": "assistant", "content": None, "tool_calls": [
            {"id": "call_1", "type": "function", "function": {"name": name, "arguments": json.dumps(args)}}]}
        data = json.dumps({"id": "x", "object": "chat.completion", "model": body["model"],
                           "choices": [{"index": 0, "message": message, "finish_reason": "tool_calls"}],
                           "usage": {"prompt_tokens": 1, "completion_tokens": 1, "total_tokens": 2}}).encode()
        self.send_response(200)
        self.send_header("content-type", "application/json")
        self.send_header("content-length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)


@pytest.fixture
def config(tmp_path, monkeypatch):
    server = ThreadingHTTPServer(("127.0.0.1", 0), Model)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    data = json.loads((ROOT / "deploy" / "agents.json").read_text(encoding="utf-8"))
    url = f"http://127.0.0.1:{server.server_port}/openai/v1"
    data["providers"]["groq"]["base_url"] = url
    for connection in data["agents"]["openminion"]["model_connections"].values():
        connection["provider_config_overrides"]["base_url"] = url
    path = tmp_path / "agents.json"
    path.write_text(json.dumps(data), encoding="utf-8")
    for name in ("OPENMINION_HOME", "OPENMINION_DATA_ROOT"):
        monkeypatch.setenv(name, str(tmp_path))
    monkeypatch.setenv("GROQ_API_KEY", "fake-key")
    monkeypatch.chdir(tmp_path)
    yield str(path)
    server.shutdown()


def test_proposal_is_held_and_runs_only_after_yes(config, capsys):
    assert example.main(["--config", config], ask=lambda _: "y") == 0
    assert "refunded 25.00 on order A-104" in capsys.readouterr().out


def test_declined_proposal_does_nothing(config, capsys):
    assert example.main(["--config", config], ask=lambda _: "") == 0
    out = capsys.readouterr().out
    assert "not approved" in out and "refunded" not in out


@pytest.mark.parametrize("arguments", [
    {"order_id": "A-104", "amount": "-1"},
    {"order_id": "A-104", "amount": "9999"},
    {"order_id": "A-104", "amount": "NaN"},
    {"order_id": "A-104", "amount": "1.005"},
    {"order_id": "../etc", "amount": "1"},
    {},
])
def test_unsafe_arguments_never_reach_the_person(arguments):
    with pytest.raises(example.InvalidProposal):
        example.parse_proposal(arguments)


def test_valid_arguments():
    assert example.parse_proposal({"order_id": "A-1", "amount": 3}) == example.Refund("A-1", Decimal(3))
