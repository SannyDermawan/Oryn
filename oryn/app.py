"""Oryn HTTP service: FastAPI + Pydantic, serving the React build from the same origin."""

from __future__ import annotations

import asyncio
import contextlib
import importlib.util
import json
import logging
import os
import shutil
import subprocess
import sys
import tempfile
import time
import uuid
from collections import OrderedDict
from pathlib import Path
from typing import Any, Literal

from fastapi import FastAPI, Request
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, ConfigDict, Field, StrictInt, StrictStr, ValidationError

from oryn import anchor, quota
from oryn.evaluator import Invalid, compare, parse_json, report

ROOT = Path(__file__).resolve().parent.parent
FIXTURES = ROOT / "fixtures"
DIST = Path(os.getenv("ORYN_WEB_DIST", ROOT / "frontend" / "dist"))
MAX_BODY = 300 * 1024
SDK_VERSION = "0.1.24"

log = logging.getLogger("oryn")
app = FastAPI(title="Oryn", version="1.0.0", docs_url=None, redoc_url=None, openapi_url=None)

# Results of recent runs, kept only in memory so a receipt can be anchored on request.
_RECENT: OrderedDict[str, tuple[float, dict[str, Any]]] = OrderedDict()


# ---------------------------------------------------------------- schemas ----
class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class FieldSummary(Strict):
    name: StrictStr = Field(min_length=1, max_length=200)
    types: list[Literal["string", "number", "boolean", "null"]] = Field(min_length=1, max_length=4)


class InterpretIn(Strict):
    expectation: StrictStr
    fields: list[FieldSummary] = Field(max_length=100)
    revision: StrictInt = Field(ge=0)
    confirmedField: StrictStr | None = None
    sessionId: StrictStr | None = Field(default=None, pattern=r"^[0-9a-f]{32}$")
    answer: StrictStr | None = Field(default=None, min_length=1, max_length=200)


class RunIn(Strict):
    before: Any
    after: Any
    rule: Any
    revision: StrictInt = Field(ge=0)


class AnchorIn(Strict):
    reportHash: StrictStr = Field(pattern=r"^0x[0-9a-f]{64}$")


# ---------------------------------------------------------------- plumbing ---
def rid(request: Request) -> str:
    return request.state.request_id


def error(request: Request, code: str, message: str, status: int, field: str | None = None,
          retry: int | None = None, **extra: Any) -> JSONResponse:
    body: dict[str, Any] = {"code": code, "message": message, "requestId": rid(request), **extra}
    headers = {}
    if field:
        body["field"] = field
    if retry:
        body["retryAfter"] = retry
        headers["Retry-After"] = str(retry)
    return JSONResponse(body, status_code=status, headers=headers)


@app.middleware("http")
async def envelope(request: Request, call_next):
    request.state.request_id = uuid.uuid4().hex[:16]
    if request.method == "POST":
        length = request.headers.get("content-length")
        if length and length.isdigit() and int(length) > MAX_BODY:
            return error(request, "too_large", "Request exceeds 300 KiB.", 413)
    response: Response = await call_next(request)
    response.headers["X-Request-Id"] = request.state.request_id
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["X-Frame-Options"] = "DENY"
    if request.url.path.startswith("/api"):
        response.headers["Cache-Control"] = "no-store"
    return response


@app.exception_handler(Invalid)
async def invalid_handler(request: Request, exc: Invalid):
    extra = {}
    if exc.line is not None:
        extra = {"line": exc.line, "column": exc.column}
    code = {400: "malformed_json", 413: "too_large"}.get(exc.status, "invalid_input")
    return error(request, code, str(exc), exc.status, exc.field, **extra)


async def body(request: Request, model: type[Strict]) -> Any:
    if "application/json" not in request.headers.get("content-type", ""):
        raise Invalid("Send application/json.", status=400)
    raw = await request.body()
    if len(raw) > MAX_BODY:
        raise Invalid("Request exceeds 300 KiB.", status=413)
    data = parse_json(raw)  # rejects duplicate keys before any parser drops them
    if not isinstance(data, dict):
        raise Invalid("Expected a JSON request object.")
    try:
        return model.model_validate(data)
    except ValidationError as exc:
        first = exc.errors()[0]
        where = ".".join(str(p) for p in first.get("loc", ()))
        raise Invalid(f"{where or 'request'}: {first.get('msg', 'invalid')}.", where or None) from exc


def provider_ready() -> bool:
    config = os.getenv("ORYN_AGENT_CONFIG")
    return bool(config and Path(config).is_file() and importlib.util.find_spec("openminion"))


# ---------------------------------------------------------------- health -----
@app.get("/healthz")
async def healthz():
    return {"status": "ok"}


@app.get("/readyz")
async def readyz(request: Request):
    checks = {"sdk": bool(importlib.util.find_spec("openminion")),
              "providerConfig": provider_ready(), "web": (DIST / "index.html").is_file(),
              "anchor": anchor.settings()["enabled"]}
    ok = checks["sdk"] and checks["providerConfig"] and checks["web"]
    return JSONResponse({"status": "ready" if ok else "degraded", "checks": checks},
                        status_code=200 if ok else 503)


@app.get("/api/config")
async def config():
    a = anchor.settings()
    return {
        "model": {"configured": provider_ready(), "sdk": f"openminion {SDK_VERSION}",
                  "provider": os.getenv("ORYN_PROVIDER_LABEL") or None,
                  "name": os.getenv("ORYN_MODEL_LABEL") or None},
        "anchor": a,
        "limits": {"bytes": 128 * 1024, "items": 500, "fields": 100, "expectation": 500},
    }


# ---------------------------------------------------------------- demo -------
DEMOS = {"tasks", "orders"}


@app.get("/api/demo/{name}/{side}")
async def demo(request: Request, name: str, side: str):
    path = FIXTURES / name / f"{side}.json"
    if name not in DEMOS or side not in ("before", "after") or not path.is_file():
        return error(request, "not_found", "Unknown demo snapshot.", 404)
    return Response(path.read_bytes(), media_type="application/json")


# ---------------------------------------------------------------- run --------
def _remember(digest: str, result: dict[str, Any]) -> None:
    now = time.time()
    _RECENT[digest] = (now, result)
    _RECENT.move_to_end(digest)
    while len(_RECENT) > 256 or (_RECENT and now - next(iter(_RECENT.values()))[0] > 3600):
        _RECENT.popitem(last=False)


@app.post("/api/run")
async def run(request: Request):
    data: RunIn = await body(request, RunIn)
    started = time.perf_counter()
    result = compare(data.before, data.after, data.rule)
    elapsed = round((time.perf_counter() - started) * 1000, 2)
    digest = anchor.report_hash(result)
    _remember(digest, result)
    return {**result, "revision": data.revision, "requestId": rid(request),
            "report": report(result), "reportHash": digest, "durationMs": elapsed}


# ---------------------------------------------------------------- interpret --
SESSION_TTL = 600  # seconds a clarification session stays open
_SESSIONS: dict[str, tuple[float, str]] = {}  # sessionId -> (expires_at, OPENMINION_HOME)


def _drop_session(session_id: str) -> None:
    entry = _SESSIONS.pop(session_id, None)
    if entry:
        shutil.rmtree(entry[1], ignore_errors=True)


def _purge_sessions() -> None:
    now = time.time()
    for sid in [s for s, (expires, _) in _SESSIONS.items() if expires < now]:
        _drop_session(sid)


def run_worker(payload: dict[str, Any], timeout: float, home: str | None = None) -> dict[str, Any]:
    """Run the OpenMinion worker in an isolated child process with a hard timeout.

    ``home`` is the session's private OPENMINION_HOME while a clarification is open;
    otherwise a throwaway directory is used and deleted afterwards.
    """
    with contextlib.ExitStack() as stack:
        directory = home or stack.enter_context(tempfile.TemporaryDirectory(prefix="oryn-agent-"))
        env = dict(os.environ, OPENMINION_HOME=directory, OPENMINION_DATA_ROOT=directory,
                   OTEL_SDK_DISABLED="true", PYTHONIOENCODING="utf-8", PYTHONPATH=str(ROOT))
        env["ORYN_AGENT_CONFIG"] = str(Path(env["ORYN_AGENT_CONFIG"]).resolve())
        task = subprocess.run(
            [sys.executable, "-m", "oryn.agent_worker"], cwd=directory, env=env,
            input=json.dumps(payload), capture_output=True, encoding="utf-8",
            timeout=timeout, check=False,
        )
        return json.loads(task.stdout or "{}")


@app.post("/api/interpret")
async def interpret(request: Request):
    data: InterpretIn = await body(request, InterpretIn)
    text = data.expectation.strip()
    if not 1 <= len(text) <= 500:
        raise Invalid("Enter an expectation of 1–500 characters.", "expectation")
    names = [f.name for f in data.fields]
    if len(set(names)) != len(names):
        raise Invalid("Field names must be unique.", "fields")
    if not provider_ready():
        return error(request, "provider_unavailable",
                     "The model provider is not configured on this server. Choose the rule manually or retry later.", 503)
    client = request.client.host if request.client else "unknown"
    wait = quota.reserve(client)
    if wait:
        return error(request, "quota", "Interpretation quota reached. Try again shortly.", 429, retry=wait)
    timeout = float(os.getenv("ORYN_TIMEOUT", "30"))
    _purge_sessions()
    payload: dict[str, Any] = {"expectation": text, "fields": [f.model_dump() for f in data.fields],
                               "requestId": rid(request), "confirmedField": data.confirmedField}
    session_id, home = None, None
    if data.answer and data.sessionId in _SESSIONS:
        # Continue the agent session that asked the question (OpenMinion sessions).
        session_id, home = data.sessionId, _SESSIONS[data.sessionId][1]
        payload.update(sessionId=session_id, answer=data.answer)
    elif data.answer:
        # The session expired: start over, carrying the answer in the expectation.
        payload["expectation"] = f'{text}\nClarification: use the field "{data.answer}".'[:600]
        payload["confirmedField"] = data.confirmedField or data.answer
    if session_id is None:
        session_id, home = uuid.uuid4().hex, tempfile.mkdtemp(prefix="oryn-session-")
        payload["sessionId"] = session_id
    started = time.perf_counter()
    try:
        reply = await asyncio.to_thread(run_worker, payload, timeout, home)
    except subprocess.TimeoutExpired:
        return error(request, "timeout", "The model did not answer within 30 seconds. Your draft is kept; retry.", 504, retry=1)
    except (OSError, ValueError):
        reply = {"error": "provider"}
    duration = int((time.perf_counter() - started) * 1000)
    if isinstance(reply, dict) and reply.get("kind") == "clarify":
        _SESSIONS[session_id] = (time.time() + SESSION_TTL, home)  # keep for the answer
    else:
        _SESSIONS[session_id] = (0, home)
        _drop_session(session_id)  # nothing left to continue; delete the session state
    failure = reply.get("error") if isinstance(reply, dict) else "provider"
    if failure == "timeout":
        return error(request, "timeout", "The model timed out. Your draft is kept; retry.", 504, retry=1)
    if failure == "quota":
        return error(request, "quota", "The provider quota is exhausted. Retry later.", 429, retry=60)
    if failure or reply.get("kind") not in ("rule", "clarify"):
        return error(request, "provider_unavailable",
                     "No valid tool proposal came back from the model. Your draft is kept; retry.", 503)
    # Metadata only: never log the expectation, field names or values.
    log.info("interpret request=%s tool=%s kind=%s duration_ms=%d", rid(request),
             reply.get("tool"), reply["kind"], duration)
    extra = {"sessionId": session_id} if reply["kind"] == "clarify" else {}
    return {**reply, **extra, "revision": data.revision, "requestId": rid(request), "durationMs": duration,
            "model": os.getenv("ORYN_MODEL_LABEL") or None}


# ---------------------------------------------------------------- anchor -----
@app.post("/api/anchor")
async def anchor_receipt(request: Request):
    data: AnchorIn = await body(request, AnchorIn)
    if not anchor.settings()["enabled"]:
        return error(request, "anchor_unavailable", "On-chain anchoring is not configured on this server.", 503)
    entry = _RECENT.get(data.reportHash)
    if not entry:
        return error(request, "unknown_report", "Run the check again before anchoring; receipts expire after an hour.", 404)
    client = request.client.host if request.client else "unknown"
    wait = quota.reserve(client, "anchor")
    if wait:
        return error(request, "quota", "Anchoring quota reached. Try again shortly.", 429, retry=wait)
    try:
        receipt = await anchor.send(entry[1])
    except anchor.AnchorError as exc:
        return error(request, "anchor_failed", str(exc), exc.status)
    except Exception:  # noqa: BLE001 - network or signing failure; no secret in the message
        return error(request, "anchor_failed", "Could not reach the chain. Retry.", 502)
    log.info("anchor request=%s tx=%s", rid(request), receipt["txHash"])
    return {**receipt, "requestId": rid(request)}


# ---------------------------------------------------------------- web --------
@app.get("/README.md")
async def readme():
    path = ROOT / "README.md"
    if not path.is_file():
        return JSONResponse({"message": "README not found."}, status_code=404)
    return Response(path.read_bytes(), media_type="text/markdown; charset=utf-8")


@app.api_route("/api/{rest:path}", methods=["GET", "POST", "PUT", "DELETE", "PATCH"])
async def api_404(request: Request, rest: str):
    return error(request, "not_found", "Unknown API route.", 404)


if (DIST / "assets").is_dir():
    app.mount("/assets", StaticFiles(directory=DIST / "assets"), name="assets")


@app.get("/{path:path}")
async def spa(path: str):
    candidate = (DIST / path).resolve()
    if path and candidate.is_file() and DIST.resolve() in candidate.parents:
        return FileResponse(candidate)
    index = DIST / "index.html"
    if index.is_file():
        return FileResponse(index, headers={"Cache-Control": "no-cache"})
    return JSONResponse({"message": "Frontend not built. Run `npm run build` in frontend/."}, status_code=503)


def load_env(path: Path = ROOT / ".env") -> None:
    """Load KEY=VALUE lines into os.environ without overriding real environment values."""
    if not path.is_file():
        return
    for line in path.read_text(encoding="utf-8-sig").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        if value.strip():
            os.environ.setdefault(key.strip(), value.strip())
    # Testnet convenience: the deployer key doubles as the anchoring key when none is set.
    if not os.getenv("ORYN_ANCHOR_PRIVATE_KEY") and os.getenv("ORYN_ANCHOR_CONTRACT") and os.getenv("DEPLOYER_PRIVATE_KEY"):
        os.environ["ORYN_ANCHOR_PRIVATE_KEY"] = os.environ["DEPLOYER_PRIVATE_KEY"]


def main() -> None:
    import uvicorn

    load_env()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
    uvicorn.run(app, host=os.getenv("HOST", "127.0.0.1"), port=int(os.getenv("PORT", "8080")),
                access_log=False, log_level="info")


if __name__ == "__main__":
    main()
