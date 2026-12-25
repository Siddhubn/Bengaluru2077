"""Playwright verification of the City Signal release (plus optional real captures)."""
import argparse
import json
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

arg=argparse.ArgumentParser(description=__doc__)
arg.add_argument('--url',required=True)
arg.add_argument('--chromium')
arg.add_argument('--captures',type=Path)
cfg=arg.parse_args()
if cfg.captures:cfg.captures.mkdir(parents=True,exist_ok=True)
def snapshot(page,name):
    if cfg.captures:page.screenshot(path=cfg.captures/name,type='jpeg',quality=84,timeout=70000)
def seek(page,seconds):
    page.locator('#signal-time').evaluate('(e,t)=>{e.value=t;e.dispatchEvent(new Event("input",{bubbles:true}));}',seconds)
def body(page):
    return page.locator('body')
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=cfg.chromium,args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    page=browser.new_page(viewport={'width':1140,'height':740},reduced_motion='reduce',accept_downloads=True)
    page.set_default_timeout(50000)
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('console',lambda m:errors.append(m.text) if m.type=='error' else None)
    assert page.goto(cfg.url,timeout=70000).ok
    expect(page.locator('#signal-watch')).to_be_enabled(timeout=60000)
    page.wait_for_function("Number(document.body.dataset.renderTriangles)>10000",timeout=60000)
    print('COLD',json.dumps(body(page).evaluate('e=>({...e.dataset})')),flush=True)
    snapshot(page,'signal-title.jpg')
    page.locator('#signal-watch').click()
    for time,name,index in [(6,'acquisition',0),(17,'reconstruction',1),(32,'whitefield',2),(44,'mg-road',3),(54,'metro-xray',4),(68,'network',5),(84,'ulsoor',6),(107,'vidhana-soudha',7),(123,'final-reveal',8)]:
        seek(page,time)
        expect(page.locator('#signal-chapters button').nth(index)).to_have_attribute('aria-current','step',timeout=60000)
        expect(page.locator('#signal-state')).to_have_text('Paused',timeout=60000)
        assert abs(float(page.locator('#signal-time').input_value())-time)<.1
        snapshot(page,f'signal-{name}.jpg')
    page.locator('#signal-hud').click()
    expect(body(page)).to_have_attribute('data-signal-hud','hidden')
    page.locator('#signal-hud').click()
    with page.expect_download(timeout=60000) as photo:
        page.locator('#signal-frame').click()
    assert Path(photo.value.path()).read_bytes().startswith(b'\x89PNG')
    page.locator('#signal-explore').click()
    expect(body(page)).to_have_attribute('data-signal','explore')
    page.locator('button[data-mode=signal]').click()
    expect(body(page)).to_have_attribute('data-mode','signal')
    page.locator('#search').fill('Vidhana Soudha')
    page.locator('#results').get_by_role('button',name='Vidhana Soudha · ವಿಧಾನ ಸೌಧ',exact=True).click()
    expect(page.locator('#inspector h3')).to_have_text('Vidhana Soudha')
    page.locator('#search').fill('Glass House')
    page.locator('#results button').first.click()
    expect(page.locator('#inspector h3')).to_contain_text('Glass House')
    page.wait_for_timeout(700)
    snapshot(page,'signal-glasshouse.jpg')
    assert not errors,errors
    print('PASS nine chapters, deterministic seeking, HUD, PNG, atlas handoff, search and scan mode',flush=True)
    page.set_viewport_size({'width':390,'height':844});page.goto(cfg.url)
    expect(page.locator('#signal-watch')).to_be_enabled(timeout=60000)
    assert page.evaluate('document.documentElement.scrollWidth')==390
    page.locator('#signal-watch').click()
    expect(page.locator('#signal-play')).to_have_text('Next still')
    assert page.evaluate('document.documentElement.scrollWidth')==390
    snapshot(page,'signal-mobile.jpg')
    print('PASS 390px and reduced motion',flush=True)
    page.close()
    live=browser.new_page(viewport={'width':900,'height':640})
    live.goto(cfg.url)
    expect(live.locator('#signal-watch')).to_be_enabled(timeout=60000)
    live.locator('#signal-watch').click()
    live.wait_for_function("Number(document.querySelector('#signal-time').value)>1.5",timeout=60000)
    live.locator('#signal-play').click()
    expect(live.locator('#signal-play')).to_have_text('Play')
    stopped=live.locator('#signal-time').input_value()
    live.wait_for_timeout(550)
    assert stopped==live.locator('#signal-time').input_value()
    seek(live,95)
    expect(live.locator('#signal-sector')).to_have_text('Bengaluru Heritage',timeout=60000)
    live.locator('#signal-play').click()
    live.wait_for_function("Number(document.querySelector('#signal-time').value)>100",timeout=60000)
    print('PLAYBACK',json.dumps(body(live).evaluate('e=>({...e.dataset})')),flush=True)
    live.locator('#signal-replay').click()
    live.wait_for_function("Number(document.querySelector('#signal-time').value)<5",timeout=60000)
    live.keyboard.press('Escape')
    expect(body(live)).to_have_attribute('data-signal','explore')
    print('PASS playback, pause, restart, Escape',flush=True)
    bad=browser.new_page(viewport={'width':800,'height':600})
    bad.add_init_script("""const c=HTMLCanvasElement.prototype.getContext;
         HTMLCanvasElement.prototype.getContext=function(k,...args){return k==='webgl2'?null:c.call(this,k,...args)};""")
    bad.goto(cfg.url)
    expect(bad.locator('#fallback')).to_be_visible(timeout=60000)
    bad.locator('#search').fill('Cubbon')
    bad.locator('#results button').first.click()
    expect(bad.locator('#inspector h3')).to_contain_text('Cubbon')
    print('PASS unavailable-WebGL fallback and search',flush=True)
    browser.close()
