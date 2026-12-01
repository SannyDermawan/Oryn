"""Tune an OpenMinion agents.json for Oryn's stateless, single-decision interpreter.

    python scripts/harden_agent_config.py <path/to/agents.json>

Oryn asks the model for exactly one tool call per request and keeps no history, so
memory, self-improvement notes, the complex-request planner and long agent loops only
add tokens. On small rate limits (e.g. Groq free tier: 8,000 tokens/minute) the
defaults exhaust the budget in a single interpretation. Secrets are never touched.
"""

import json
import sys
from pathlib import Path

RUNTIME = {
    "memory_enabled": False,
    "memory_dynamic_retrieval_enabled": False,
    "session_summary_enrichment_enabled": False,
    "complex_request_plan_policy": "off",
    "agent_loop_max_steps": 12,
    "provider_retry_max_attempts": 2,
    "debug_enabled": False,
    "debug_api_enabled": False,
    "debug_chat_enabled": False,
    "debug_cli_enabled": False,
    "debug_module_probes_enabled": False,
}


def harden(path: Path) -> list[str]:
    data = json.loads(path.read_text(encoding="utf-8"))
    changed = []
    runtime = data.setdefault("runtime", {})
    for key, value in RUNTIME.items():
        if runtime.get(key) != value:
            runtime[key] = value
            changed.append(f"runtime.{key}={value}")
    selection = runtime.setdefault("tool_selection", {})
    if selection.get("schema_exposure") != "full":  # stub_first costs an extra round trip
        selection["schema_exposure"] = "full"
        changed.append("runtime.tool_selection.schema_exposure=full")
    si = data.setdefault("self_improvement", {})
    if si.get("enabled") is not False:
        si["enabled"] = False
        changed.append("self_improvement.enabled=False")
    path.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")
    return changed


if __name__ == "__main__":
    target = Path(sys.argv[1])
    for line in harden(target) or ["already tuned"]:
        print(line)
