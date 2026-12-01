"""Optional browser acceptance suite. Requires playwright and a running Oryn server."""

import os
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


BASE = os.getenv("ORYN_TEST_URL", "http://127.0.0.1:8080")
RULE = {"op": "equals", "field": "completed", "value": True}


def fixture_proposal(route):
    data = route.request.post_data_json
    route.fulfill(
        json={
            "kind": "rule",
            "summary": "Every item must have completed equal to true.",
            "rule": RULE,
            "revision": data["revision"],
            "requestId": "ui-test",
        }
    )


def layouts(page, name):
    for width in (360, 390, 768, 1440):
        page.set_viewport_size({"width": width, "height": 900})
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), (
            name,
            width,
        )
        directory = os.getenv("ORYN_SCREENSHOT_DIR")
        if directory:
            Path(directory).mkdir(parents=True, exist_ok=True)
            page.screenshot(
                path=str(Path(directory) / f"{name}-{width}.png"), full_page=True
            )


with sync_playwright() as playwright:
    browser = playwright.chromium.launch()
    page = browser.new_page()
    page.goto(BASE)
    expect(page.get_by_role("heading", level=1)).to_contain_text(
        "Your API returns 200."
    )
    layouts(page, "landing")
    page.get_by_role("link", name="Try live example").first.click()
    expect(page.locator("#afterSource")).to_contain_text("HTTP 200")
    layouts(page, "workspace")
    page.locator("#continue").click()
    page.route("**/api/interpret", fixture_proposal)
    page.get_by_role("button", name="Interpret rule").click()
    page.get_by_role("button", name="Confirm & run").press("Enter")
    expect(page.locator("#verdict")).to_have_text("Regression detected")
    expect(page.locator("#verdict")).to_be_focused()
    expect(page.locator("#output")).to_contain_text("/1/completed")
    page.evaluate(
        "Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async()=>{throw Error('denied')}}})"
    )
    page.get_by_role("button", name="Copy report").click()
    expect(page.locator("#manual")).to_have_value(
        __import__("re").compile("Regression detected")
    )
    page.locator("#modify").click()
    page.locator("#after").fill(page.locator("#before").input_value())
    expect(page.get_by_role("button", name="Copy report")).to_be_disabled()
    expect(page.locator("#afterSource")).to_have_text("Edited sample")
    page.locator("#continue").click()
    page.locator("#interpret").click()
    page.locator("#run").click()
    expect(page.locator("#verdict")).to_have_text("Expectation preserved")
    page.goto(BASE + "/app?mode=paste")
    expect(page.locator("#before")).to_be_empty()
    expect(page.locator("#interpret")).to_be_disabled()
    page.locator("#before").fill('[{"status":"paid","status":null}]')
    expect(page.locator("#beforeError")).to_contain_text("Duplicate key")
    page.route(
        "**/api/demo/tasks/after",
        lambda route: route.fulfill(status=503, body="Unavailable"),
    )
    page.once("dialog", lambda dialog: dialog.accept())
    page.locator("#load").click()
    expect(page.get_by_role("button", name="Retry load")).to_be_visible()
    page.unroute("**/api/demo/tasks/after")
    page.get_by_role("button", name="Retry load").click()
    expect(page.locator("#beforeSource")).to_contain_text("HTTP 200")
    browser.close()
    print("Browser fixture acceptance passed.")
