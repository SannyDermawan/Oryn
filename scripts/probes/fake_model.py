"""A scripted OpenAI-compatible model on localhost, for reproducing SDK behaviour without a key.

    python scripts/probes/fake_model.py --port 8765 --log requests.jsonl

Point an agents.json provider ``base_url`` at ``http://127.0.0.1:8765/openai/v1``. Every
request is appended to the log (messages and offered tool names only; no headers).
Replies: the forced ``submit_output`` classifier gets a neutral answer; otherwise the
first offered Oryn tool that fits the last user message is called.
"""

from __future__ import annotations

import argparse
import itertools
import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

CLASSIFIER = {"answer_mode": "local_only", "confidence": 0.9, "domain": "other", "intent": "local",
              "needs_exact_date": False, "needs_live_data": False, "needs_sources": False,
              "reason": "local", "time_sensitive": False}
IDS = itertools.count(1)


def reply(body: dict) -> dict:
    names = [t["function"]["name"] for t in body.get("tools") or []]
    last = next((str(m.get("content")) for m in reversed(body["messages"]) if m.get("role") == "user"), "")
    if names == ["submit_output"]:
        name, args = "submit_output", CLASSIFIER
    elif "propose_equals" in names and ("answered your clarifying question" in last or "must be completed" in last):
        name, args = "propose_equals", {"field": "completed", "literal_json": "true"}
    elif "ask_clarification" in names:
        name, args = "ask_clarification", {"question": "Which field should every item be checked on?",
                                           "candidate_fields": "completed,id"}
    else:
        return {"role": "assistant", "content": "ok"}
    call = {"id": f"call_{next(IDS)}", "type": "function", "function": {"name": name, "arguments": json.dumps(args)}}
    return {"role": "assistant", "content": None, "tool_calls": [call]}


class Handler(BaseHTTPRequestHandler):
    log_path: Path

    def log_message(self, *args) -> None:
        pass

    def do_POST(self) -> None:
        body = json.loads(self.rfile.read(int(self.headers.get("content-length", 0))) or b"{}")
        message = reply(body)
        with self.log_path.open("a", encoding="utf-8") as handle:
            handle.write(json.dumps({
                "tools": [t["function"]["name"] for t in body.get("tools") or []],
                # roles of messages that carry the probe marker, system prompt included
                "marker_in": [m.get("role") for m in body.get("messages", []) if "ORYNMARK" in str(m.get("content"))],
                "messages": [{"role": m.get("role"), "content": str(m.get("content"))[:300],
                              "tool_calls": [c["function"]["name"] + " " + c["function"].get("arguments", "")[:160]
                                            for c in m.get("tool_calls") or []]}
                             for m in body.get("messages", []) if m.get("role") != "system"],
            }) + "\n")
        data = json.dumps({
            "id": "fake", "object": "chat.completion", "model": body.get("model"),
            "choices": [{"index": 0, "message": message,
                         "finish_reason": "tool_calls" if message.get("tool_calls") else "stop"}],
            "usage": {"prompt_tokens": 10, "completion_tokens": 5, "total_tokens": 15},
        }).encode()
        self.send_response(200)
        self.send_header("content-type", "application/json")
        self.send_header("content-length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--log", default="fake-model-requests.jsonl")
    args = parser.parse_args()
    Handler.log_path = Path(args.log).resolve()
    ThreadingHTTPServer(("127.0.0.1", args.port), Handler).serve_forever()


if __name__ == "__main__":
    main()
