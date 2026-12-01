from contextlib import closing
import importlib.util
import json
import logging
import os
from pathlib import Path
import sqlite3
import subprocess
import sys
import tempfile
import time
import uuid

from flask import Flask, g, jsonify, request, send_from_directory
from werkzeug.exceptions import RequestEntityTooLarge

from evaluator import Invalid, TYPES, compare, parse_payload

ROOT = Path(__file__).resolve().parent
app = Flask(__name__, static_folder="web", static_url_path="/assets")
app.config["MAX_CONTENT_LENGTH"] = 300 * 1024


@app.before_request
def request_id():
    g.request_id = uuid.uuid4().hex


@app.after_request
def headers(response):
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["Content-Security-Policy"] = (
        "default-src 'self'; style-src 'self'; script-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"
    )
    if request.path.startswith("/api"):
        response.headers["Cache-Control"] = "no-store"
    return response


def error(code, message, status, field=None, retry=None):
    data = dict(code=code, message=message, requestId=g.request_id)
    if field:
        data["field"] = field
    if retry:
        data["retryAfter"] = retry
    response = jsonify(data)
    response.status_code = status
    if retry:
        response.headers["Retry-After"] = str(retry)
    return response


@app.errorhandler(Invalid)
def invalid(exc):
    return error("invalid_input", str(exc), exc.status, exc.field)


@app.errorhandler(RequestEntityTooLarge)
def oversized(exc):
    return error("too_large", "Request exceeds 300 KiB.", 413)


@app.get("/")
@app.get("/app")
def page():
    return send_from_directory(ROOT / "web", "index.html")


@app.get("/healthz")
def health():
    return jsonify(status="ok")


def configured():
    config = os.getenv("ORYN_AGENT_CONFIG")
    return bool(
        config and Path(config).is_file() and importlib.util.find_spec("openminion")
    )


@app.get("/readyz")
def ready():
    return (
        (jsonify(status="configured"), 200)
        if configured()
        else error("provider_unavailable", "Model configuration required.", 503)
    )


@app.get("/api/demo/tasks/<side>")
def demo(side):
    if side not in ("before", "after"):
        return error("not_found", "Unknown snapshot.", 404)
    return send_from_directory(
        ROOT / "fixtures", side + ".json", mimetype="application/json"
    )


def payload(allowed):
    if not request.is_json:
        raise Invalid("Send application/json.", status=400)
    data = parse_payload(request.get_data())
    if not isinstance(data, dict) or set(data) - set(allowed) - {"revision"}:
        raise Invalid("Unexpected request fields.")
    if type(data.get("revision")) is not int or data["revision"] < 0:
        raise Invalid("Expected a nonnegative revision.")
    return data


@app.post("/api/run")
def run():
    data = payload(("before", "after", "rule"))
    result = compare(data.get("before"), data.get("after"), data.get("rule"))
    return jsonify(**result, revision=data["revision"], requestId=g.request_id)


def reserve(client):
    # Atomic reservation survives restarts and applies across server workers.
    now = int(time.time())
    day = now // 86400
    path = os.getenv(
        "ORYN_QUOTA_DB", str(Path(tempfile.gettempdir()) / "oryn-quota.sqlite")
    )
    with closing(sqlite3.connect(path, isolation_level="IMMEDIATE")) as db, db:
        db.execute("CREATE TABLE IF NOT EXISTS uses (client TEXT, at INTEGER)")
        db.execute("DELETE FROM uses WHERE at < ?", (min(day * 86400, now - 60),))
        recent = db.execute(
            "SELECT count(*) FROM uses WHERE client=? AND at>?", (client, now - 60)
        ).fetchone()[0]
        daily = db.execute(
            "SELECT count(*) FROM uses WHERE at>=?", (day * 86400,)
        ).fetchone()[0]
        if recent >= int(os.getenv("ORYN_PER_MINUTE", "6")):
            return 60
        if daily >= int(os.getenv("ORYN_DAILY_LIMIT", "100")):
            return (day + 1) * 86400 - now
        db.execute("INSERT INTO uses VALUES (?, ?)", (client, now))
    return 0


@app.post("/api/interpret")
def interpret():
    data = payload(("expectation", "fields", "confirmedField"))
    fields, expectation = data.get("fields"), data.get("expectation")
    if not isinstance(expectation, str) or not 1 <= len(expectation.strip()) <= 500:
        raise Invalid("Enter an expectation of 1–500 characters.", "expectation")
    if not isinstance(fields, list) or len(fields) > 100:
        raise Invalid("Use up to 100 fields.")
    names = set()
    for field in fields:
        if (
            not isinstance(field, dict)
            or set(field) != {"name", "types"}
            or not isinstance(field["name"], str)
        ):
            raise Invalid("Invalid field summary.")
        types = field["types"]
        if (
            field["name"] in names
            or not isinstance(types, list)
            or not types
            or any(t not in TYPES for t in types)
        ):
            raise Invalid("Invalid field summary.")
        names.add(field["name"])
    if "confirmedField" in data and not isinstance(data["confirmedField"], str):
        raise Invalid("Invalid field confirmation.")
    if not configured():
        return error(
            "provider_unavailable",
            "Model unavailable. Configure the server provider, then retry.",
            503,
        )
    retry = reserve(request.remote_addr)
    if retry:
        return error("quota", "Interpretation quota reached.", 429, retry=retry)
    start = time.monotonic()
    data["requestId"] = g.request_id
    try:
        with tempfile.TemporaryDirectory(prefix="oryn-agent-") as directory:
            env = dict(
                os.environ,
                OPENMINION_HOME=directory,
                OPENMINION_DATA_ROOT=directory,
                OTEL_SDK_DISABLED="true",
                PYTHONIOENCODING="utf-8",
            )
            env["ORYN_AGENT_CONFIG"] = str(Path(env["ORYN_AGENT_CONFIG"]).resolve())
            task = subprocess.run(
                [sys.executable, str(ROOT / "agent_worker.py")],
                cwd=directory,
                env=env,
                input=json.dumps(data),
                capture_output=True,
                encoding="utf-8",
                timeout=int(os.getenv("ORYN_TIMEOUT", "30")),
                check=True,
            )
            reply = json.loads(task.stdout)
        if reply.get("error") == "timeout":
            raise TimeoutError
        if reply.get("error") == "quota":
            return error("quota", "Provider quota reached.", 429, retry=60)
        if "error" in reply:
            raise ValueError
    except (subprocess.TimeoutExpired, TimeoutError):
        return error(
            "timeout", "The model timed out. Retry interpretation.", 504, retry=1
        )
    except (OSError, ValueError, subprocess.SubprocessError):
        return error(
            "provider_unavailable",
            "No valid tool proposal received. Retry interpretation.",
            503,
        )
    logging.info(
        "request=%s tool=%s duration_ms=%d",
        g.request_id,
        "propose_" + reply["rule"]["op"]
        if reply["kind"] == "rule"
        else "ask_clarification",
        (time.monotonic() - start) * 1000,
    )
    return jsonify(**reply, revision=data["revision"], requestId=g.request_id)


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    app.run(host="127.0.0.1", port=int(os.getenv("PORT", "8080")), debug=False)
