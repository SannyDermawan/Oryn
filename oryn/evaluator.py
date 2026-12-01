"""Strict, deterministic evaluation of flat JSON snapshots.

Pure functions only: no I/O, no model calls. The confirmed rule is applied to every
item of both snapshots independently, and the verdict compares the two sides.
"""

from __future__ import annotations

import json
import math
from typing import Any

TYPES = ("string", "number", "boolean", "null")
OPS = ("exists", "type", "equals")
SNAPSHOT_LIMIT = 128 * 1024  # bytes, UTF-8
MAX_ITEMS = 500
MAX_FIELDS = 100
MAX_EVIDENCE = 20

VERDICTS = {
    ("Pass", "Pass"): "Expectation preserved",
    ("Fail", "Pass"): "Issue resolved",
    ("Pass", "Fail"): "Regression detected",
    ("Fail", "Fail"): "Fails in both versions",
}


class Invalid(ValueError):
    """Input rejected. ``status`` maps to the HTTP code, ``field`` names the side."""

    def __init__(self, message: str, field: str | None = None, status: int = 422,
                 line: int | None = None, column: int | None = None):
        super().__init__(message)
        self.field = field
        self.status = status
        self.line = line
        self.column = column


def _unique(pairs: list[tuple[str, Any]]) -> dict[str, Any]:
    result: dict[str, Any] = {}
    for key, value in pairs:
        if key in result:
            raise Invalid(f"Duplicate key {key[:80]!r}.")
        result[key] = value
    return result


def _reject_constant(name: str) -> None:
    raise Invalid(f"{name} is not valid JSON.")


def parse_json(raw: str | bytes, field: str | None = None) -> Any:
    """Parse JSON while rejecting duplicate keys *before* the parser can drop them."""
    if isinstance(raw, bytes):
        try:
            raw = raw.decode("utf-8")
        except UnicodeDecodeError as exc:
            raise Invalid("Request must use UTF-8.", field, 400) from exc
    try:
        return json.loads(raw, object_pairs_hook=_unique, parse_constant=_reject_constant)
    except Invalid as exc:
        exc.field = exc.field or field
        raise
    except json.JSONDecodeError as exc:
        raise Invalid(f"Invalid JSON: {exc.msg}.", field, 400, exc.lineno, exc.colno) from exc
    except (RecursionError, ValueError) as exc:
        raise Invalid(f"Invalid JSON: {exc}", field, 400) from exc


def kind(value: Any) -> str:
    """JSON type of a scalar. Python bool is a subclass of int, so check it first."""
    if value is None:
        return "null"
    if isinstance(value, bool):
        return "boolean"
    if isinstance(value, str):
        return "string"
    if isinstance(value, int) or (isinstance(value, float) and math.isfinite(value)):
        return "number"
    raise Invalid("Use flat objects containing only JSON scalars (no nested objects or arrays).")


def same(actual: Any, expected: Any) -> bool:
    """Strict JSON equality: false != 0 != 'false', but 1 == 1.0."""
    return kind(actual) == kind(expected) and actual == expected


def check_snapshot(value: Any, side: str) -> list[dict[str, Any]]:
    try:
        if not isinstance(value, list):
            raise Invalid("Expected a top-level JSON array of flat objects.")
        if len(value) > MAX_ITEMS:
            raise Invalid(f"At most {MAX_ITEMS} items per side (got {len(value)}).")
        size = len(json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode())
        if size > SNAPSHOT_LIMIT:
            raise Invalid("Snapshot exceeds 128 KiB.", status=413)
        for index, item in enumerate(value):
            if not isinstance(item, dict):
                raise Invalid(f"Item {index} must be a flat object.")
            for scalar in item.values():
                try:
                    kind(scalar)
                except Invalid as exc:
                    raise Invalid(f"Item {index}: {exc}") from exc
    except UnicodeEncodeError as exc:
        raise Invalid("Snapshot contains an unpaired Unicode surrogate.", side) from exc
    except Invalid as exc:
        exc.field = side
        raise
    return value


def check_rule(rule: Any) -> dict[str, Any]:
    if not isinstance(rule, dict) or not isinstance(rule.get("field"), str) or not rule["field"]:
        raise Invalid("A rule needs a field name.", "rule")
    op = rule.get("op")
    keys = {"op", "field"}
    if op == "type":
        keys.add("type")
        if rule.get("type") not in TYPES:
            raise Invalid("Unsupported JSON type. Use string, number, boolean or null.", "rule")
    elif op == "equals":
        keys.add("value")
        if "value" not in rule:
            raise Invalid("equals needs a value.", "rule")
        kind(rule["value"])
    elif op != "exists":
        raise Invalid("Choose exists, type, or equals.", "rule")
    if set(rule) != keys:
        raise Invalid("Invalid rule arguments.", "rule")
    return rule


def pointer(index: int, field: str) -> str:
    """RFC 6901 JSON Pointer: '~' -> '~0' first, then '/' -> '~1'."""
    return f"/{index}/" + field.replace("~", "~0").replace("/", "~1")


def evaluate(items: list[dict[str, Any]], rule: dict[str, Any]) -> dict[str, Any]:
    field, op = rule["field"], rule["op"]
    expected = {"exists": "present", "type": rule.get("type"), "equals": rule.get("value")}[op]
    failed, evidence = 0, []
    for index, item in enumerate(items):
        if field not in item:
            reason = "missing"
        elif op == "type" and kind(item[field]) != expected:
            reason = "wrong type"
        elif op == "equals" and not same(item[field], expected):
            reason = "value mismatch"
        else:
            continue
        failed += 1
        if len(evidence) < MAX_EVIDENCE:
            entry: dict[str, Any] = {
                "index": index,
                "path": pointer(index, field),
                "reason": reason,
                "expected": expected,
            }
            if field in item:
                entry["actual"] = item[field]
                if op == "type":
                    entry["actualType"] = kind(item[field])
            if "id" in item:
                entry["id"] = item["id"]
            evidence.append(entry)
    return {
        "total": len(items),
        "passed": len(items) - failed,
        "failed": failed,
        "status": "Fail" if failed else ("Pass" if items else "No data"),
        "evidence": evidence,
        "truncated": failed - len(evidence),
    }


def field_union(*snapshots: list[dict[str, Any]]) -> dict[str, list[str]]:
    """Field name -> sorted JSON types observed across both sides."""
    seen: dict[str, set[str]] = {}
    for rows in snapshots:
        for row in rows:
            for key, value in row.items():
                seen.setdefault(key, set()).add(kind(value))
    if len(seen) > MAX_FIELDS:
        raise Invalid(f"At most {MAX_FIELDS} distinct fields across both snapshots.")
    return {k: sorted(v) for k, v in seen.items()}


def compare(before: Any, after: Any, rule: Any) -> dict[str, Any]:
    rule = check_rule(rule)
    before = check_snapshot(before, "before")
    after = check_snapshot(after, "after")
    field_union(before, after)
    a, b = evaluate(before, rule), evaluate(after, rule)
    return {
        "rule": rule,
        "verdict": VERDICTS.get((a["status"], b["status"]), "Inconclusive"),
        "before": a,
        "after": b,
    }


def describe(rule: dict[str, Any]) -> str:
    """Human-language summary of a rule."""
    label = json.dumps(rule["field"], ensure_ascii=False)
    detail = {
        "exists": "present",
        "type": f"of type {rule.get('type')}",
        "equals": "equal to " + json.dumps(rule.get("value"), ensure_ascii=False),
    }[rule["op"]]
    return f"Every item must have {label} {detail}."


def exact(rule: dict[str, Any]) -> str:
    """Compact exact form, e.g. ``completed equals true``."""
    if rule["op"] == "exists":
        return f"{rule['field']} exists"
    if rule["op"] == "type":
        return f"{rule['field']} type {rule['type']}"
    return f"{rule['field']} equals {json.dumps(rule['value'], ensure_ascii=False)}"


def report(result: dict[str, Any]) -> str:
    """Markdown report suitable for pasting into a pull request."""
    rule, a, b = result["rule"], result["before"], result["after"]
    lines = [
        f"#### Oryn · {result['verdict']} | {exact(rule)}",
        "",
        f"Before: {a['passed']} of {a['total']} passed. After: {b['passed']} of {b['total']} passed.",
        "",
    ]
    for side, data in (("Before", a), ("After", b)):
        for ev in data["evidence"]:
            lines.append(f"- {evidence_line(side, ev, rule)}")
        if data["truncated"]:
            lines.append(f"- {side}: {data['truncated']} more failing item(s) not shown.")
    if not a["evidence"] and not b["evidence"]:
        lines.append("- No failing items.")
    return "\n".join(lines).rstrip() + "\n"


def evidence_line(side: str, ev: dict[str, Any], rule: dict[str, Any]) -> str:
    ident = f" (id {json.dumps(ev['id'], ensure_ascii=False)})" if "id" in ev else ""
    if "actual" not in ev:
        got = "field missing"
    elif rule["op"] == "type":
        got = ev.get("actualType", kind(ev["actual"]))
    else:
        got = json.dumps(ev["actual"], ensure_ascii=False)
    want = json.dumps(ev["expected"], ensure_ascii=False) if rule["op"] == "equals" else ev["expected"]
    return f"{side} {ev['path']}{ident}: expected {want}, got {got}."
