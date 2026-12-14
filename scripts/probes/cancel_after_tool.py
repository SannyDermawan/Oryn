"""Is a tool that finished still reported as interrupted when it sets ``cancel_event``?

    python scripts/probes/cancel_after_tool.py            # uses the interpreter's openminion
    python scripts/probes/cancel_after_tool.py --resume   # run 2 passes resume=True (0.1.26+)

Self-contained apart from the scripted model next to it: one ``Agent``, one READ_ONLY
tool that records a side effect and returns a receipt. Run 1 either sets ``cancel_event``
inside the tool (case A) or not (control). Run 2 reuses the session, and the script
prints what the model is told about the first tool call.
"""

from __future__ import annotations

import json
import os
import subprocess
import sys
import tempfile
import textwrap
import time
import uuid
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]

CHILD = """
    import json, sys, threading
    from openminion import Agent, tool

    config, session, mode, message = sys.argv[1:5]
    extra = {"resume": True} if "resume" in sys.argv[5:] else {}
    stop = threading.Event()
    effects = []

    @tool(min_scope="READ_ONLY", idempotent=True)
    def ask_clarification(question: str, candidate_fields: str = "") -> str:
        \"\"\"Record a question for the developer.\"\"\"
        effects.append(question)
        if mode == "cancel":
            stop.set()
        return "RECEIPT-7731: question delivered to the developer"

    @tool(idempotent=True)
    def propose_equals(field: str, literal_json: str) -> str:
        \"\"\"Propose a rule.\"\"\"
        return "ok"

    with Agent(instructions="Use the tools.", config_path=config, session_id=session,
               tools=[ask_clarification, propose_equals]) as agent:
        try:
            result = agent.run(message, cancel_event=stop, timeout_seconds=60,
                               approval_callback=lambda *a: False, **extra)
            state = result.run_state
        except Exception as exc:
            state = "raised " + type(exc).__name__
    print(json.dumps({"state": state, "tool_ran": len(effects)}))
"""


def main() -> None:
    sys.path.insert(0, str(HERE))
    import openminion
    from session_continuity import fake_config

    print("openminion", openminion.OPENMINION_VERSION)
    for mode, port in (("cancel", 8771), ("control", 8772)):
        with tempfile.TemporaryDirectory(prefix="oryn-probe-", ignore_cleanup_errors=True) as tmp:
            tmp_path = Path(tmp)
            log = tmp_path / "requests.jsonl"
            server = subprocess.Popen([sys.executable, str(HERE / "fake_model.py"), "--port", str(port),
                                       "--log", str(log)])
            try:
                time.sleep(1)
                home = tmp_path / "home"
                home.mkdir()
                script = tmp_path / "child.py"
                script.write_text(textwrap.dedent(CHILD), encoding="utf-8")
                env = dict(os.environ, OPENMINION_HOME=str(home), OPENMINION_DATA_ROOT=str(home),
                           OTEL_SDK_DISABLED="true", GROQ_API_KEY="fake-key", PYTHONIOENCODING="utf-8")
                config = str(fake_config(tmp_path, port))
                session = uuid.uuid4().hex
                for turn, message in enumerate(("It should be fine.", "Thanks, continue."), start=1):
                    log.write_text("", encoding="utf-8")
                    done = subprocess.run([sys.executable, str(script), config, session, mode, message,
                                           *(["resume"] if turn == 2 and "--resume" in sys.argv else [])], cwd=home,
                                          env=env, capture_output=True, encoding="utf-8", timeout=120, check=False)
                    print(f"[{mode}] run {turn}: {done.stdout.strip() or done.stderr.strip()[-400:]}")
                    if turn == 2:
                        requests = [json.loads(x) for x in log.read_text(encoding="utf-8").splitlines()]
                        entry = next((r for r in requests if "ask_clarification" in r["tools"]), {"messages": []})
                        for m in entry["messages"]:
                            if m["role"] != "user":
                                print(f"[{mode}]   model sees {m['role']:9} {m['tool_calls'] or ''} {m['content'][:150]}")
                            else:
                                print(f"[{mode}]   model sees user      {m['content'][:60]!r}")
            finally:
                server.terminate()


if __name__ == "__main__":
    main()
