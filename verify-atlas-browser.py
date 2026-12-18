"""Browser acceptance (Playwright with real WebGL2; start a static server first)."""
import argparse
import json
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from playwright.sync_api import sync_playwright

p = argparse.ArgumentParser(description=__doc__)
p.add_argument("--url", required=True)
p.add_argument("--chromium", help="Override Playwright's Chromium executable")
p.add_argument("--screens", type=Path, default=Path("captures"))
args = p.parse_args()
args.screens.mkdir(exist_ok=True, parents=True)

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=args.chromium, args=[
        "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader",
    ])
    ctx = browser.new_context(viewport={"width":1200,"height":820}, reduced_motion="reduce",
                              permissions=["clipboard-read","clipboard-write"], accept_downloads=True)
    page = ctx.new_page()
    page.set_default_timeout(35000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    assert page.goto(args.url, timeout=60000).ok
    page.wait_for_function("Number(document.body.dataset.renderTriangles)>10000",timeout=70000)
    page.wait_for_function("Number(document.body.dataset.tileCount)>=2",timeout=70000)
    sample = page.locator("body").evaluate("(e)=>({...e.dataset})")
    sample.update({k: page.locator("#stat-"+k).inner_text() for k in ("buildings","roads","metro","fps","draws","triangles")})
    print("COLD",json.dumps(sample), flush=True)
    assert page.locator("canvas").count() >= 2
    assert page.get_by_role("link",name="© OpenStreetMap contributors").is_visible()
    page.screenshot(path=args.screens/"atlas-after-dark.jpg",type="jpeg",quality=87,timeout=75000)
    for m in ("real","neon","hologram","intel","metro","roads","density","green","blueprint","natural"):
        page.locator(f'button[data-mode="{m}"]').click()
        assert page.locator(f'button[data-mode="{m}"]').get_attribute("aria-pressed") == "true"
        page.wait_for_function("(m)=>document.body.dataset.mode===m",arg=m)
    print("PASS all ten map styles",flush=True)
    page.wait_for_function("!document.querySelector('#surface-credit').hidden",timeout=35000)
    page.screenshot(path=args.screens/"atlas-natural.jpg",type="jpeg",quality=87,timeout=75000)
    page.locator("#search").fill("Cubbon")
    page.locator("#results button").first.click()
    assert "Cubbon" in page.locator("#inspector").inner_text()
    page.locator("#share").click()
    shared = page.evaluate("navigator.clipboard.readText()")
    qs = parse_qs(urlparse(shared).query)
    assert qs["mode"] == ["natural"] and {"lat","lon","az","polar","distance","hour"}.issubset(qs)
    page.locator("#measure").click()
    vp=page.locator("#viewport").bounding_box()
    page.mouse.click(vp["width"]*.50,vp["y"]+vp["height"]*.47)
    page.mouse.click(vp["width"]*.53,vp["y"]+vp["height"]*.49)
    assert "Last segment" in page.locator("#inspector").inner_text(),page.locator("#inspector").inner_text()
    page.locator("#measure").click()
    page.mouse.click(vp["width"]*.52,vp["y"]+vp["height"]*.50)
    page.locator('button[data-mode="metro"]').click()
    page.locator("#tour").locator("..").locator("summary").click()
    page.locator("#tour").select_option(index=1)
    page.locator("#tour-toggle").click()
    assert "Stop tour" in page.locator("#tour-toggle").inner_text()
    page.keyboard.press("Escape")
    assert "Start tour" in page.locator("#tour-toggle").inner_text()
    with page.expect_download(timeout=65000) as captured:
        page.locator("#postcard").click()
    captured.value.save_as(args.screens/"atlas-postcard.png")
    assert (args.screens/"atlas-postcard.png").read_bytes().startswith(b'\x89PNG')
    print("PASS search, share, measure, tours, attributed PNG",flush=True)
    assert page.goto(shared,timeout=60000).ok
    page.wait_for_function("Number(document.body.dataset.cacheHits)>=1",timeout=65000)
    assert page.locator("body").get_attribute("data-mode")=="natural"
    print("PASS URL restoration and IndexedDB cache",flush=True)
    page.set_viewport_size({"width":390,"height":844})
    page.wait_for_function("window.innerWidth===390")
    assert page.evaluate("document.documentElement.scrollWidth") == 390
    page.screenshot(path=args.screens/"atlas-mobile.jpg",type="jpeg",quality=85,timeout=75000)
    assert not errors, errors
    ctx.close()
    fallback = browser.new_page(viewport={"width":900,"height":780})
    fallback.add_init_script("""const get=HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext=function(kind,...rest){
          return kind==='webgl2'?null:get.call(this,kind,...rest);
        };""")
    fallback.goto(args.url)
    assert fallback.locator("#fallback").is_visible(timeout=30000)
    fallback.locator("#search").fill("Cubbon")
    fallback.locator("#results button").first.click()
    assert "Cubbon" in fallback.locator("#inspector").inner_text()
    print("PASS mobile layout, attribution, WebGL fallback and fallback search",flush=True)
    browser.close()
