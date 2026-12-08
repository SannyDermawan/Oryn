"""One provider-matrix run in an isolated process. Used by scripts/provider_matrix.py.

Reads the worker payload as JSON on stdin and prints one JSON object: the outcome of
``oryn.agent_worker.propose`` plus a trace of every model HTTP call. The production
worker is not modified; tracing wraps ``httpx.Client.send`` and ``Agent.run`` here.

Never recorded: request headers, API keys, prompts. Recorded per model call: status,
offered tool names and schema size, returned tool calls, token usage, request id.
"""

from __future__ import annotations

import contextlib
import json
import logging
import os
import re
import sys
import time

CALLS: list[dict] = []
RUNS: list[dict] = []
_SECRETISH = re.compile(r"(org_[A-Za-z0-9]+|proj_[A-Za-z0-9]+|gsk_[A-Za-z0-9]+|sk-[A-Za-z0-9_-]{8,}|Bearer\s+\S+)")


def scrub(text: str, limit: int = 600) -> str:
    return _SECRETISH.sub("<redacted>", text or "")[:limit]


def _tool_calls(message: dict) -> list[dict]:
    out = []
    for call in message.get("tool_calls") or []:
        fn = call.get("function") or {}
        out.append({"name": fn.get("name"), "arguments": scrub(fn.get("arguments") or "", 800)})
    return out


def _record(request, response) -> None:
    call: dict = {"status": response.status_code, "host": request.url.host, "path": request.url.path}
    try:
        body = json.loads(request.content or b"{}")
    except ValueError:
        body = {}
    tools = body.get("tools") or []
    call["offered_tools"] = [(t.get("function") or t).get("name") for t in tools]
    call["tool_schema_chars"] = len(json.dumps(tools)) if tools else 0
    call["task_update_offered"] = "task_update" in json.dumps(tools)
    # The SDK's text fallback instruction, sent next to native tools under the "hybrid" strategy.
    call["json_contract_in_prompt"] = "Tool-calling contract" in json.dumps(body.get("messages") or [])
    for header in ("x-request-id", "retry-after"):
        if response.headers.get(header):
            call[header.replace("x-", "").replace("-", "_")] = response.headers[header]
    raw = response.read()  # cached by httpx, so the SDK can still read it
    if response.status_code >= 400:
        call["error"] = scrub(raw.decode("utf-8", "replace"))
    else:
        try:
            data = json.loads(raw)
        except ValueError:
            data = {}
        choice = (data.get("choices") or [{}])[0]
        message = choice.get("message") or {}
        call["finish_reason"] = choice.get("finish_reason")
        call["tool_calls"] = _tool_calls(message)
        content = message.get("content") or ""
        call["text"] = scrub(content, 300)
        # The model wrote the tool call into the reply text instead of using native tool calls.
        call["text_tool_call"] = not call["tool_calls"] and '"tool_calls"' in content
        call["task_update_in_reply"] = "task_update" in content or any(
            "task_update" in c["arguments"] for c in call["tool_calls"])
        usage = data.get("usage") or {}
        call["input_tokens"] = usage.get("prompt_tokens")
        call["output_tokens"] = usage.get("completion_tokens")
    CALLS.append(call)


def instrument() -> None:
    import httpx
    from openminion import Agent

    send = httpx.Client.send

    def traced_send(self, request, *args, **kwargs):
        response = send(self, request, *args, **kwargs)
        if request.method == "POST" and request.url.path.endswith(("/chat/completions", "/completions", "/responses")):
            with contextlib.suppress(Exception):
                _record(request, response)
        return response

    run = Agent.run

    def traced_run(self, *args, **kwargs):
        try:
            result = run(self, *args, **kwargs)
        except Exception as exc:
            RUNS.append({"raised": type(exc).__name__, "output_text": scrub(str(exc), 300)})
            raise
        output = getattr(result, "output_text", None) or getattr(result, "output", None) or ""
        RUNS.append({"run_state": getattr(result, "run_state", None), "output_text": scrub(str(output), 300)})
        return result

    httpx.Client.send = traced_send
    Agent.run = traced_run


def main() -> None:
    logging.disable(logging.CRITICAL)
    started = time.perf_counter()
    out: dict = {}
    with contextlib.redirect_stdout(sys.stderr):
        try:
            import openminion
            from openminion import OPENMINION_VERSION  # noqa: F401

            from oryn import agent_worker

            instrument()
            out["sdk_version"] = openminion.OPENMINION_VERSION
            if os.getenv("ORYN_MATRIX_HARDENING") == "off":
                agent_worker.tolerate_stray_task_update = lambda: False
                out["hardening"] = "off"
            else:
                applied = agent_worker.tolerate_stray_task_update
                state: dict = {}

                def apply() -> bool:
                    state["applied"] = applied()
                    return state["applied"]

                agent_worker.tolerate_stray_task_update = apply
                out["hardening"] = "on"
            out["result"] = agent_worker.propose(json.load(sys.stdin))
        except Exception as exc:  # noqa: BLE001 - the matrix classifies every failure
            out["exception"] = {"type": type(exc).__name__, "message": scrub(str(exc))}
    out["seconds"] = round(time.perf_counter() - started, 2)
    out["calls"] = CALLS
    out["runs"] = RUNS
    sys.stdout.write(json.dumps(out))


if __name__ == "__main__":
    main()
