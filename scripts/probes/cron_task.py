"""What does ``openminion cron`` execute, and can it reach an SDK-defined tool?

    python scripts/probes/cron_task.py

Creates a task with the documented CLI, triggers it once with ``cron run`` and prints
which model requests (and which tools) it produced against the scripted model.
"""

from __future__ import annotations

import json
import os
import re
import subprocess
import sys
import tempfile
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from session_continuity import fake_config


def main() -> None:
    import openminion

    print("openminion", openminion.OPENMINION_VERSION)
    cli = str(Path(sys.executable).with_name("openminion.exe" if os.name == "nt" else "openminion"))
    with tempfile.TemporaryDirectory(prefix="oryn-probe-", ignore_cleanup_errors=True) as tmp:
        tmp_path = Path(tmp)
        log = tmp_path / "requests.jsonl"
        log.write_text("", encoding="utf-8")
        server = subprocess.Popen([sys.executable, str(HERE / "fake_model.py"), "--port", "8791", "--log", str(log)])
        try:
            time.sleep(1)
            home = tmp_path / "home"
            home.mkdir()
            config = fake_config(tmp_path, 8791)
            env = dict(os.environ, OPENMINION_HOME=str(home), OPENMINION_DATA_ROOT=str(home),
                       OTEL_SDK_DISABLED="true", GROQ_API_KEY="fake-key", PYTHONIOENCODING="utf-8",
                       OPENMINION_CONFIG_PATH=str(config))

            def om(*args: str) -> str:
                try:
                    done = subprocess.run([cli, "--config", str(config), *args], cwd=home, env=env,
                                          capture_output=True, encoding="utf-8", timeout=90, check=False)
                except subprocess.TimeoutExpired:
                    return "timed out after 90s"
                return f"exit {done.returncode}: {(done.stdout or done.stderr).strip()}"

            created = om("cron", "create", "--instruction", "Every returned task must be completed.",
                         "--every-ms", "3600000", "--name", "oryn-check", "--json")
            found = re.search(r'"(?:task_id|job_id)":\s*"([^"]+)"', created)
            task_id = found.group(1) if found else ""
            note = re.search(r'"scheduler_note":\s*"([^"]+)"', created)
            print(f"create -> {created[:12]} task_id={task_id!r} note={note.group(1) if note else None!r}")
            print("status ->", om("cron", "status")[:500])
            if task_id:
                print("run ->", om("cron", "run", "--job-id", task_id)[:900])
                time.sleep(5)
            requests = [json.loads(x) for x in log.read_text(encoding="utf-8").splitlines()]
            print(f"{len(requests)} model requests; tools offered: {[r['tools'][:8] for r in requests]}")
        finally:
            server.terminate()


if __name__ == "__main__":
    main()
