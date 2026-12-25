"""Run Explorer regression checks on the actual static application with Chromium."""
import argparse
import json
from pathlib import Path
from urllib.parse import parse_qs, urlparse
from playwright.sync_api import expect, sync_playwright

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--url', required=True)
parser.add_argument('--chromium')
parser.add_argument('--captures', type=Path)
cfg = parser.parse_args()
if cfg.captures: cfg.captures.mkdir(parents=True, exist_ok=True)

def capture(page, name):
    if cfg.captures:
        page.screenshot(path=cfg.captures / (name + '.jpg'), type='jpeg', quality=86, timeout=60000)

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=cfg.chromium, args=[
        '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    context = browser.new_context(viewport={'width':1140,'height':740}, reduced_motion='reduce',
        accept_downloads=True, permissions=['clipboard-read','clipboard-write'])
    page = context.new_page()
    page.set_default_timeout(35000)
    errors, weather = [], []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('request', lambda r: weather.append(r.url) if 'api.open-meteo.com' in r.url else None)
    page.route('https://api.open-meteo.com/**', lambda r: r.fulfill(
        json={'utc_offset_seconds':19800, 'current':{'time':'2026-12-19T10:45','temperature_2m':25,
        'precipitation':0,'weather_code':1,'cloud_cover':20,'wind_speed_10m':6,'wind_direction_10m':45,'interval':900}}))
    assert page.goto(cfg.url+'?view=explore', timeout=60000).ok
    page.wait_for_function("Number(document.body.dataset.renderTriangles)>10000", timeout=60000)
    assert not weather
    expect(page.locator('body')).to_have_attribute('data-camera','orbit')
    for name in ['Camera & lighting','Measure & discover','Neighbourhood comparison','Scenario sketch','Bengaluru now']:
        page.get_by_text(name, exact=True).click()
    page.locator('#camera-mode').select_option('map')
    page.locator('#search').fill('12.974, 77.590')
    page.get_by_role('button',name='Go to 12.97400, 77.59000').click()
    expect(page.locator('#inspector h3')).to_have_text('Custom location')
    expect(page.locator('#compass-heading')).to_have_text('0°')
    expect(page.locator('body')).to_have_attribute('data-camera','map')
    page.locator('input[data-layer=water]').uncheck()
    page.locator('#share').click()
    url = page.evaluate('navigator.clipboard.readText()')
    params = parse_qs(urlparse(url).query)
    assert params['camera']==['map'] and 'water' not in params['layers'][0].split(','), params
    page.goto(url)
    expect(page.locator('body')).to_have_attribute('data-camera','map')
    expect(page.locator('input[data-layer=water]')).not_to_be_checked()
    page.wait_for_function("Number(document.body.dataset.renderTriangles)>10000", timeout=60000)
    page.locator('input[data-layer=water]').check()
    page.locator('button[data-mode=real]').click()
    page.locator('#confidence').check()
    capture(page,'digital-twin-confidence')
    page.locator('#confidence').uncheck()
    page.get_by_text('Camera & lighting', exact=True).click()
    page.locator('#camera-mode').select_option('drone')
    expect(page.locator('#altitude-control')).to_be_visible()
    page.locator('#camera-altitude').fill('900')
    page.locator('#camera-altitude').press('Tab')
    page.locator('#camera-mode').select_option('street')
    expect(page.locator('body')).to_have_attribute('data-camera','street')
    page.locator('#viewport').focus()
    page.keyboard.down('w'); page.wait_for_timeout(500); page.keyboard.up('w')
    page.locator('#camera-mode').select_option('map')
    page.locator('#camera-fov').fill('50')
    page.locator('#quality').select_option('battery')
    assert page.evaluate("localStorage.getItem('bluru2077-quality')")=='battery'
    page.locator('#quality').select_option('auto')
    page.get_by_text('Measure & discover', exact=True).click()
    page.locator('#discover-run').click()
    expect(page.locator('#discover-list li').first).to_be_visible()
    page.locator('#measure-kind').select_option('area')
    page.locator('#measure-start').click()
    for x,y in [(506,325),(655,325),(634,431)]:
        page.mouse.click(x,y)
    expect(page.locator('#inspector')).to_contain_text('Polygon area')
    with page.expect_download() as outfile: page.locator('#measure-export').click()
    assert json.loads(Path(outfile.value.path()).read_text())['geometry']['type']=='Polygon'
    page.locator('#measure-start').click()
    page.get_by_text('Neighbourhood comparison', exact=True).click()
    page.locator('#sector-compare').click()
    expect(page.locator('#sector-result')).to_contain_text('Comparison ready.',timeout=60000)
    expect(page.locator('.twin-compare')).to_contain_text('Whitefield')
    page.get_by_text('Scenario sketch', exact=True).click()
    page.locator('#scenario-kind').select_option('park')
    page.locator('#scenario-draw').click()
    for x,y in [(511,311),(654,311),(646,426)]:
        page.mouse.click(x,y)
    page.locator('#scenario-add').click()
    expect(page.locator('#scenario-badge')).to_be_visible()
    page.locator('#scenario-visible').uncheck()
    expect(page.locator('#scenario-badge')).to_be_hidden()
    page.locator('#scenario-visible').check()
    page.locator('#scenario-undo').click()
    expect(page.locator('#scenario-badge')).to_be_hidden()
    page.locator('#scenario-redo').click()
    expect(page.locator('#scenario-badge')).to_be_visible()
    with page.expect_download() as outfile: page.locator('#scenario-export').click()
    assert json.loads(Path(outfile.value.path()).read_text())['features'][0]['properties']['classification']=='Hypothetical'
    capture(page,'digital-twin-scenario')
    page.get_by_text('Bengaluru now', exact=True).click()
    expect(page.locator('#city-clock')).to_contain_text('IST')
    page.locator('#sun-sync').check()
    assert not weather
    page.locator('#weather-fetch').click()
    expect(page.locator('#weather-result')).to_contain_text('25.0 °C')
    expect(page.locator('#weather-result')).to_contain_text('model, not a live sensor')
    assert len(weather)==1
    page.locator('#weather-fetch').click()
    assert len(weather)==1
    assert not errors,errors
    print('PASS map, camera share/restore, drone/street, search, battery, confidence, measure/export, discovery, compare, scenario edit/export, opt-in weather',flush=True)

    mobile=browser.new_page(viewport={'width':390,'height':844}, reduced_motion='reduce',has_touch=True,is_mobile=True)
    mobile.add_init_script("""const base=HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext=function(k,...args){return k==='webgl2'?null:base.call(this,k,...args)};""")
    downloaded=[]
    mobile.on('request',lambda r:downloaded.append(r.url) if 'signal-clip.mp4' in r.url else None)
    mobile.goto(cfg.url)
    expect(mobile.locator('#fallback')).to_be_visible()
    expect(mobile.get_by_text('Watch a brief City Signal excerpt',exact=False)).to_have_attribute('href','./signal-clip.mp4')
    assert not downloaded
    assert mobile.evaluate('document.documentElement.scrollWidth')==390
    print('PASS mobile no-WebGL fallback with lazy clip',flush=True)
    browser.close()
