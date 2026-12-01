"""Strict, deterministic evaluation of flat JSON snapshots."""

import json
import math

TYPES = ("string", "number", "boolean", "null")
LIMIT = 128 * 1024


class Invalid(ValueError):
    def __init__(self, message, field=None, status=422):
        super().__init__(message)
        self.field = field
        self.status = status


def unique(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise Invalid(f"Duplicate key {key[:80]!r}.")
        result[key] = value
    return result


def parse(raw):
    try:
        return json.loads(
            raw, object_pairs_hook=unique, parse_constant=lambda _: reject()
        )
    except Invalid:
        raise
    except (RecursionError, UnicodeError, ValueError) as exc:
        raise Invalid("Invalid JSON: " + str(exc), status=400) from exc


def reject():
    raise Invalid("Expected a finite JSON value.")


def parse_payload(raw):
    """Retain top-level value boundaries to enforce limits before normalizing JSON."""
    try:
        source = raw.decode("utf-8")
    except UnicodeDecodeError as exc:
        raise Invalid("Request must use UTF-8.", status=400) from exc
    decoder = json.JSONDecoder(
        object_pairs_hook=unique, parse_constant=lambda _: reject()
    )

    def skip(index):
        while index < len(source) and source[index] in " \n\r\t":
            index += 1
        return index

    pos = skip(0)
    if source[pos : pos + 1] != "{":
        parse(raw)
        raise Invalid("Expected a JSON request object.")
    result = {}
    pos = skip(pos + 1)
    try:
        while source[pos : pos + 1] != "}":
            key, pos = decoder.raw_decode(source, pos)
            pos = skip(pos)
            if not isinstance(key, str) or source[pos : pos + 1] != ":":
                raise Invalid("Expected a JSON object key and colon.", status=400)
            if key in result:
                raise Invalid("Duplicate request field.", key)
            start = skip(pos + 1)
            try:
                value, end = decoder.raw_decode(source, start)
            except Invalid as exc:
                exc.field = key
                raise
            if key in ("before", "after") and len(source[start:end].encode()) > LIMIT:
                raise Invalid("Snapshot exceeds 128 KiB.", key, 413)
            result[key] = value
            pos = skip(end)
            if source[pos : pos + 1] == "}":
                break
            if source[pos : pos + 1] != ",":
                raise Invalid("Expected a comma or closing brace.", status=400)
            pos = skip(pos + 1)
            if source[pos : pos + 1] == "}":
                raise Invalid("Unexpected trailing comma.", status=400)
        if skip(pos + 1) != len(source):
            raise Invalid("Unexpected data after request.", status=400)
    except Invalid:
        raise
    except (ValueError, RecursionError) as exc:
        raise Invalid("Invalid JSON: " + str(exc), status=400) from exc
    return result


def kind(value):
    if value is None:
        return "null"
    if isinstance(value, bool):
        return "boolean"
    if isinstance(value, str):
        return "string"
    if isinstance(value, int) or isinstance(value, float) and math.isfinite(value):
        return "number"
    raise Invalid("Use flat objects containing only JSON scalars.")


def snapshot(value, side):
    try:
        if not isinstance(value, list) or len(value) > 500:
            raise Invalid("Expected an array of up to 500 flat objects.")
        if (
            len(json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode())
            > LIMIT
        ):
            raise Invalid("Snapshot exceeds 128 KiB.", status=413)
        for item in value:
            if not isinstance(item, dict):
                raise Invalid("Each item must be a flat object.")
            for scalar in item.values():
                kind(scalar)
    except UnicodeEncodeError as exc:
        raise Invalid("Snapshot contains an unpaired Unicode surrogate.", side) from exc
    except Invalid as exc:
        exc.field = side
        raise
    return value


def rule_check(rule):
    if not isinstance(rule, dict) or not isinstance(rule.get("field"), str):
        raise Invalid("A rule needs a field name.")
    op = rule.get("op")
    keys = {"op", "field"}
    if op == "type":
        keys.add("type")
        if rule.get("type") not in TYPES:
            raise Invalid("Unsupported JSON type.")
    elif op == "equals":
        keys.add("value")
        kind(rule.get("value"))
    elif op != "exists":
        raise Invalid("Choose exists, type, or equals.")
    if set(rule) != keys:
        raise Invalid("Invalid rule arguments.")
    return rule


def evaluate(items, rule):
    field, op = rule["field"], rule["op"]
    expected = {
        "exists": "present",
        "type": rule.get("type"),
        "equals": rule.get("value"),
    }[op]
    failed, evidence = 0, []
    for index, item in enumerate(items):
        actual = item.get(field)
        if field not in item:
            reason = "missing"
        elif op == "type" and kind(actual) != expected:
            reason = "wrong type"
        elif op == "equals" and (kind(actual) != kind(expected) or actual != expected):
            reason = "value mismatch"
        else:
            continue
        failed += 1
        if len(evidence) < 20:
            entry = dict(
                index=index,
                path=f"/{index}/" + field.replace("~", "~0").replace("/", "~1"),
                reason=reason,
                expected=expected,
            )
            if field in item:
                entry["actual"] = actual
            if "id" in item:
                entry["id"] = item["id"]
            evidence.append(entry)
    return dict(
        total=len(items),
        passed=len(items) - failed,
        failed=failed,
        evidence=evidence,
        truncated=failed - len(evidence),
        status="Fail" if failed else "Pass" if items else "No data",
    )


def compare(before, after, rule):
    rule_check(rule)
    before, after = snapshot(before, "before"), snapshot(after, "after")
    if len({key for rows in (before, after) for row in rows for key in row}) > 100:
        raise Invalid("At most 100 distinct fields across both snapshots.")
    a, b = evaluate(before, rule), evaluate(after, rule)
    verdict = {
        ("Pass", "Pass"): "Expectation preserved",
        ("Fail", "Pass"): "Issue resolved",
        ("Pass", "Fail"): "Regression detected",
        ("Fail", "Fail"): "Fails in both versions",
    }
    return dict(
        rule=rule,
        before=a,
        after=b,
        verdict=verdict.get((a["status"], b["status"]), "Inconclusive"),
    )
