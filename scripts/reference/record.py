"""Record hoppscotch reference: video, frame strips, CSS motion data, DOM outline."""
import json
import sys
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

URL = sys.argv[1]
OUT = Path(sys.argv[2]); OUT.mkdir(parents=True, exist_ok=True)
W, H = int(sys.argv[3]), int(sys.argv[4])

MOTION_JS = r"""
() => {
  const out = {keyframes: {}, rules: [], sheetsBlocked: []};
  for (const s of document.styleSheets) {
    let rules; try { rules = s.cssRules } catch(e) { out.sheetsBlocked.push(s.href); continue }
    const walk = (rs) => { for (const r of rs) {
      if (r.type === 7) out.keyframes[r.name] = r.cssText.slice(0, 1500);
      else if (r.cssRules) walk(r.cssRules);
      else if (r.style && (r.style.transition || r.style.animation || r.style.animationName || r.style.transitionProperty))
        out.rules.push((r.selectorText||'') + ' { transition:' + r.style.transition + '; animation:' + r.style.animation + ' }');
    }};
    walk(rules);
  }
  return out;
}"""

OUTLINE_JS = r"""
() => {
  const pick = (el) => { const cs = getComputedStyle(el); const r = el.getBoundingClientRect();
    return {tag: el.tagName, cls: (el.className && el.className.baseVal === undefined ? el.className : '').toString().slice(0,160),
      text: (el.innerText||'').trim().slice(0,140).replace(/\s+/g,' '), y: Math.round(r.top+scrollY), h: Math.round(r.height), w: Math.round(r.width), x: Math.round(r.left),
      font: cs.fontFamily.slice(0,60), size: cs.fontSize, weight: cs.fontWeight, lh: cs.lineHeight, ls: cs.letterSpacing, color: cs.color, bg: cs.backgroundColor,
      radius: cs.borderRadius, border: cs.border, shadow: cs.boxShadow.slice(0,120), trans: cs.transition.slice(0,160), anim: cs.animationName + ' ' + cs.animationDuration, bgimg: cs.backgroundImage.slice(0,200)} };
  const sel = 'header, nav, section, footer, h1, h2, h3, h4, p, a, button, img, video, svg, canvas, input, [class*=card], [class*=grid]';
  return [...document.querySelectorAll(sel)].filter(e => { const r = e.getBoundingClientRect(); return r.width > 8 && r.height > 8 }).slice(0, 700).map(pick);
}"""

ANIMS_JS = r"""() => document.getAnimations().map(a => ({name: a.animationName || a.transitionProperty || a.id || 'waapi', target: a.effect && a.effect.target ? (a.effect.target.tagName + '.' + String(a.effect.target.className).slice(0,60)) : '', dur: a.effect && a.effect.getTiming().duration, delay: a.effect && a.effect.getTiming().delay, easing: a.effect && a.effect.getTiming().easing, iter: a.effect && a.effect.getTiming().iterations, kf: a.effect && a.effect.getKeyframes ? JSON.stringify(a.effect.getKeyframes()).slice(0,400) : ''})).slice(0,80)"""

with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={"width": W, "height": H}, record_video_dir=str(OUT / "video"), record_video_size={"width": W, "height": H}, device_scale_factor=1)
    pg = ctx.new_page()
    t0 = time.time()
    pg.goto(URL, wait_until="commit")
    # Intro frames: every ~120ms for 3.6s
    for i in range(30):
        pg.screenshot(path=str(OUT / f"intro_{i:02d}.png"))
        pg.wait_for_timeout(120)
    pg.wait_for_load_state("networkidle")
    (OUT / "anims_load.json").write_text(json.dumps(pg.evaluate(ANIMS_JS), indent=1))
    (OUT / "motion_css.json").write_text(json.dumps(pg.evaluate(MOTION_JS), indent=1))
    # Fetch blocked sheets text to scan for keyframes/transitions
    css_txt = []
    for href in pg.evaluate("[...document.querySelectorAll('link[rel=stylesheet]')].map(l=>l.href)"):
        try: css_txt.append(f"/* {href} */\n" + pg.request.get(href).text())
        except Exception as e:  # noqa: BLE001
            css_txt.append(f"/* fail {href} {e} */")
    (OUT / "all.css").write_text("\n".join(css_txt), encoding="utf-8")
    (OUT / "outline.json").write_text(json.dumps(pg.evaluate(OUTLINE_JS), indent=0), encoding="utf-8")
    (OUT / "html.html").write_text(pg.content(), encoding="utf-8")
    full_h = pg.evaluate("document.documentElement.scrollHeight")
    # Slow scroll, frames at each step + mid-scroll frames for scroll-triggered motion
    y, i = 0, 0
    while y < full_h:
        pg.mouse.wheel(0, H * 0.5)
        pg.wait_for_timeout(90)
        pg.screenshot(path=str(OUT / f"scroll_{i:03d}a.png"))
        pg.wait_for_timeout(600)
        pg.screenshot(path=str(OUT / f"scroll_{i:03d}b.png"))
        y = pg.evaluate("scrollY") + H
        i += 1
        if i > 60: break
    (OUT / "anims_scrolled.json").write_text(json.dumps(pg.evaluate(ANIMS_JS), indent=1))
    pg.screenshot(path=str(OUT / "full.png"), full_page=True)
    ctx.close(); b.close()
    print("height", full_h, "steps", i, "secs", round(time.time() - t0, 1))
