"""Per-client and daily interpretation quotas, persisted in SQLite.

Atomic reservation survives restarts and applies across worker processes.
"""

from __future__ import annotations

import os
import sqlite3
import tempfile
import time
from contextlib import closing
from pathlib import Path


def _path() -> str:
    return os.getenv("ORYN_QUOTA_DB", str(Path(tempfile.gettempdir()) / "oryn-quota.sqlite"))


def reserve(client: str, bucket: str = "interpret") -> int:
    """Reserve one call. Returns 0 when allowed, otherwise seconds until retry."""
    per_minute = int(os.getenv("ORYN_PER_MINUTE", "6"))
    daily_limit = int(os.getenv("ORYN_DAILY_LIMIT", "100"))
    if bucket == "anchor":
        per_minute = int(os.getenv("ORYN_ANCHOR_PER_MINUTE", "2"))
        daily_limit = int(os.getenv("ORYN_ANCHOR_DAILY_LIMIT", "50"))
    now = int(time.time())
    day = now // 86400
    with closing(sqlite3.connect(_path(), isolation_level="IMMEDIATE", timeout=5)) as db, db:
        db.execute("CREATE TABLE IF NOT EXISTS uses (bucket TEXT, client TEXT, at INTEGER)")
        db.execute("DELETE FROM uses WHERE at < ?", (min(day * 86400, now - 60),))
        recent = db.execute(
            "SELECT count(*) FROM uses WHERE bucket=? AND client=? AND at>?",
            (bucket, client, now - 60),
        ).fetchone()[0]
        daily = db.execute(
            "SELECT count(*) FROM uses WHERE bucket=? AND at>=?", (bucket, day * 86400)
        ).fetchone()[0]
        if recent >= per_minute:
            return 60
        if daily >= daily_limit:
            return (day + 1) * 86400 - now
        db.execute("INSERT INTO uses VALUES (?, ?, ?)", (bucket, client, now))
    return 0
