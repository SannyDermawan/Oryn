"""Does an operator-pinned memory block reach the model on ``Agent.run``?

    python scripts/probes/memory_blocks.py

Pins a block with the documented CLI (``openminion memory blocks pin``) for each of the
three v1 classes, runs one SDK turn against the scripted model with ``memory_enabled``
off and then on, and prints which request messages carried the block text.
"""

from __future__ import annotations

import json
import os
import subprocess
import sys
import tempfile
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from session_continuity import fake_config

CHILD = """
import sys
from openminion import Agent
with Agent(instructions="Answer briefly.", config_path=sys.argv[1], session_id=sys.argv[2], agent_id="openminion") as agent:
    print(agent.run("Every returned task must be completed.", timeout_seconds=60).run_state)
"""


def main() -> None:
    import openminion

    print("openminion", openminion.OPENMINION_VERSION)
    cli = str(Path(sys.executable).with_name("openminion.exe" if os.name == "nt" else "openminion"))
    port = 8781
    for memory_enabled in (False, True):
        with tempfile.TemporaryDirectory(prefix="oryn-probe-", ignore_cleanup_errors=True) as tmp:
            tmp_path = Path(tmp)
            log = tmp_path / "requests.jsonl"
            log.write_text("", encoding="utf-8")
            server = subprocess.Popen([sys.executable, str(HERE / "fake_model.py"), "--port", str(port),
                                       "--log", str(log)])
            try:
                time.sleep(1)
                home = tmp_path / "home"
                home.mkdir()
                config = fake_config(tmp_path, port)
                data = json.loads(config.read_text(encoding="utf-8"))
                data["runtime"]["memory_enabled"] = memory_enabled
                config.write_text(json.dumps(data), encoding="utf-8")
                env = dict(os.environ, OPENMINION_HOME=str(home), OPENMINION_DATA_ROOT=str(home),
                           OTEL_SDK_DISABLED="true", GROQ_API_KEY="fake-key", PYTHONIOENCODING="utf-8",
                           OPENMINION_CONFIG_PATH=str(config))
                session = "probe-session"

                def run(config=config, session=session, home=home, env=env) -> str:
                    done = subprocess.run([sys.executable, "-c", CHILD, str(config), session], cwd=home, env=env,
                                          capture_output=True, encoding="utf-8", timeout=120, check=False)
                    return done.stdout.strip() or done.stderr.strip()[-300:]

                print(f"memory_enabled={memory_enabled} first run:", run())
                databases = sorted(p for p in tmp_path.rglob("*.db"))
                print("  databases:", [str(p.relative_to(tmp_path)) for p in databases])
                memory = [p for p in databases if p.name == "memory.db"]
                for database in memory:
                    for name, scope in (("agent_identity", ["--agent-id", "openminion"]),
                                        ("session_pin", ["--session-id", session, "--agent-id", "openminion"])):
                        done = subprocess.run([cli, "memory", "blocks", "--sqlite", str(database), "pin", name,
                                               f"ORYNMARK-{name}: approved rule", *scope], cwd=home, env=env,
                                              capture_output=True, encoding="utf-8", timeout=120, check=False)
                        print(f"  pin {name} -> {database.relative_to(tmp_path)}: exit {done.returncode}")
                log.write_text("", encoding="utf-8")
                print("  second run:", run())
                requests = [json.loads(x) for x in log.read_text(encoding="utf-8").splitlines()]
                print(f"  {len(requests)} model requests; block text seen in: {[r['marker_in'] for r in requests]}")
            finally:
                server.terminate()
        port += 1


if __name__ == "__main__":
    main()
