"""Does a clarification answer in a new process see the question it answers?

    python scripts/probes/session_continuity.py [--python .venv-next/Scripts/python.exe]

Runs Oryn's worker twice with the same ``session_id`` and ``OPENMINION_HOME`` (two
processes, as the server does) against the scripted model, then prints the non-system
messages the model received on turn 2. Related upstream: openminion#941.
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import tempfile
import time
import uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def fake_config(directory: Path, port: int) -> Path:
    config = json.loads((ROOT / "deploy" / "agents.json").read_text(encoding="utf-8"))
    url = f"http://127.0.0.1:{port}/openai/v1"
    config["providers"]["groq"]["base_url"] = url
    for connection in config["agents"]["openminion"]["model_connections"].values():
        connection["provider_config_overrides"]["base_url"] = url
    path = directory / "agents.json"
    path.write_text(json.dumps(config), encoding="utf-8")
    return path


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--python", default=sys.executable)
    parser.add_argument("--port", type=int, default=8765)
    args = parser.parse_args()
    python = str((ROOT / args.python).resolve()) if not Path(args.python).is_absolute() else args.python

    with tempfile.TemporaryDirectory(prefix="oryn-probe-", ignore_cleanup_errors=True) as tmp:
        tmp_path = Path(tmp)
        log = tmp_path / "requests.jsonl"
        server = subprocess.Popen([sys.executable, str(ROOT / "scripts" / "probes" / "fake_model.py"),
                                   "--port", str(args.port), "--log", str(log)])
        try:
            time.sleep(1)
            home = tmp_path / "home"
            home.mkdir()
            env = dict(os.environ, OPENMINION_HOME=str(home), OPENMINION_DATA_ROOT=str(home),
                       OTEL_SDK_DISABLED="true", PYTHONPATH=str(ROOT), GROQ_API_KEY="fake-key",
                       ORYN_AGENT_CONFIG=str(fake_config(tmp_path, args.port)), ORYN_AGENT_MODEL="qwen/qwen3.8-27b")
            payload = {"fields": [{"name": "id", "types": ["number"]}, {"name": "completed", "types": ["boolean"]}],
                       "expectation": "It should be fine.", "sessionId": uuid.uuid4().hex, "revision": 0}
            for turn, extra in enumerate(({}, {"answer": "completed"}), start=1):
                log.write_text("", encoding="utf-8")
                done = subprocess.run([python, "-m", "oryn.agent_worker"], cwd=home, env=env, capture_output=True,
                                      encoding="utf-8", timeout=90, check=False,
                                      input=json.dumps({**payload, **extra, "requestId": uuid.uuid4().hex[:16]}))
                print(f"turn {turn} result: {done.stdout[:200]}")
                requests = [json.loads(line) for line in log.read_text(encoding="utf-8").splitlines()]
                entry = next((r for r in requests if "ask_clarification" in r["tools"]), None)
                print(f"turn {turn}: {len(requests)} model requests; messages in the tool request:")
                for message in (entry or {}).get("messages", []):
                    print(f"   {message['role']:9} {message['tool_calls'] or ''} {message['content'][:110]!r}")
        finally:
            server.terminate()


if __name__ == "__main__":
    main()
