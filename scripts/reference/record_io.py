"""Record hoppscotch.io app: load, hover, click Send, capture response transition frames."""
import json
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

OUT = Path(sys.argv[1]); OUT.mkdir(parents=True, exist_ok=True)
with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={"width": 1440, "height": 900}, record_video_dir=str(OUT / "video"), record_video_size={"width": 1440, "height": 900}, color_scheme="dark")
    pg = ctx.new_page()
    pg.goto("https://hoppscotch.io/", wait_until="domcontentloaded")
    pg.wait_for_timeout(9000)
    pg.screenshot(path=str(OUT / "app_loaded.png"))
    send = pg.locator("text=Send").first
    try:
        send.hover(); pg.wait_for_timeout(200); pg.screenshot(path=str(OUT / "send_hover.png"))
        send.click()
        for i in range(14):
            pg.screenshot(path=str(OUT / f"send_{i:02d}.png")); pg.wait_for_timeout(110)
    except Exception as e:  # noqa: BLE001
        print("send fail", e)
    pg.wait_for_timeout(1500)
    pg.screenshot(path=str(OUT / "after_send.png"))
    css = pg.evaluate("""() => { const v = getComputedStyle(document.documentElement); const out = {}; for (const n of [...document.styleSheets].flatMap(s => { try { return [...s.cssRules] } catch { return [] } }).filter(r => r.selectorText && /:root|\\.dark|\\[data-theme/.test(r.selectorText)).flatMap(r => [...r.style])) if (n.startsWith('--')) out[n] = v.getPropertyValue(n).trim(); return out }""")
    (OUT / "vars.json").write_text(json.dumps(css, indent=1))
    ctx.close(); b.close()
