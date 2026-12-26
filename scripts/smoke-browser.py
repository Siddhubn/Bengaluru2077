#!/usr/bin/env python3
"""Bounded functional tests of the production build, on a disposable gated localhost.
No real notification or weather provider calls, credentials or production traffic.
A browser without WebGL must show the documented fallback, not claim a 3D pass.
"""
import argparse
import base64
import hashlib
import json
import math
from datetime import datetime, timezone
import os
import re
from pathlib import Path
import secrets
import socket
import subprocess
import tempfile
import time
from urllib.error import URLError
from urllib.parse import quote, urlsplit, parse_qs, urlencode
from urllib.request import urlopen

from playwright.sync_api import sync_playwright, expect, Error as BrowserError, TimeoutError as BrowserTimeout

ROOT = Path(__file__).resolve().parents[1]
TIMEOUT = 75_000


def b64(data):
    return base64.urlsafe_b64encode(data).decode().rstrip('=')


def start_server(passcode=None):
    with socket.socket() as sock:
        sock.bind(('127.0.0.1', 0))
        port = sock.getsockname()[1]
    base = f'http://127.0.0.1:{port}'
    code = passcode if passcode is not None else secrets.token_hex(18)
    salt = secrets.token_bytes(24)
    verifier = hashlib.scrypt(code.encode(), salt=salt, n=32768, r=8, p=1,
                              dklen=32, maxmem=96 * 1024 * 1024)
    env = {k: v for k, v in os.environ.items()
           if not k.startswith(('RIDE_ACCESS_', 'GAME_PUSH_', 'BLOB_', 'VERCEL'))
           and k not in {'CRON_SECRET', 'RIDE_BENCHMARK_PASSCODE'}}
    env.update(RIDE_ACCESS_REQUIRED='1', RIDE_ACCESS_VERIFIER=f'{b64(salt)}.{b64(verifier)}',
               RIDE_ACCESS_SIGNING_KEY=b64(secrets.token_bytes(32)), NODE_ENV='production')
    log = tempfile.TemporaryFile()
    server = subprocess.Popen(['node', 'node_modules/next/dist/bin/next', 'start',
                               '--hostname', '127.0.0.1', '--port', str(port)],
                              cwd=ROOT, env=env, stdout=log, stderr=subprocess.STDOUT)
    try:
        deadline = time.monotonic() + 30
        while time.monotonic() < deadline and server.poll() is None:
            try:
                with urlopen(base + '/access', timeout=1) as r:
                    if r.status == 200:
                        return server, log, base, code
            except (URLError, TimeoutError):
                time.sleep(.2)
        raise RuntimeError('Production fixture server did not become ready')
    except BaseException:
        stop_server(server, log)
        raise


def stop_server(server, log):
    server.terminate()
    try:
        server.wait(timeout=5)
    except subprocess.TimeoutExpired:
        server.kill()
        server.wait(timeout=5)
    log.close()


def is_local_blob(raw, base):
    """A blob URL carries its creator's origin; it is not external HTTP."""
    try:
        url = urlsplit(raw)
        if url.scheme != 'blob':
            return False
        creator = urlsplit(url.path)
        return creator.scheme in ('http', 'https') and f'{creator.scheme}://{creator.netloc}' == base
    except ValueError:
        return False


class Fixture:
    def __init__(self, browser, base, code, *, no_webgl=False, mobile=False, motion='reduce', user_agent=None):
        self.base, self.code = base, code
        self.context = browser.new_context(viewport={'width': 900, 'height': 420} if mobile else {'width': 1366, 'height': 850},
                                           has_touch=mobile,
                                           user_agent=user_agent or ('Mozilla/5.0 (Linux; Android 14; Mobile)' if mobile else None),
                                           service_workers='block', reduced_motion=motion)
        if no_webgl:
            self.context.add_init_script("""
                const original = HTMLCanvasElement.prototype.getContext;
                HTMLCanvasElement.prototype.getContext = function(type, ...args) {
                  if (type === 'webgl2' || type === 'webgl') return null;
                  return original.call(this, type, ...args);
                };
            """)
        self.page = self.context.new_page()
        self.page.set_default_timeout(TIMEOUT)
        self.errors = []
        self.console_errors = []
        self.failed_requests = []
        self.page.on('pageerror', lambda e: self.errors.append(str(e)))
        self.page.on('console', lambda msg: self.console_errors.append(msg.text[:500]) if msg.type == 'error' else None)
        self.page.on('requestfailed', lambda req: self.failed_requests.append((urlsplit(req.url).scheme, urlsplit(req.url).path, req.failure)))
        self.fault = None
        self.weather_response = None
        self.counts = {}
        # Some WebKit versions expose Blob.stream()'s internally generated
        # URLs to Playwright. Do not intercept blobs created by this exact
        # fixture origin; all external network requests remain denied.
        self.context.route(lambda raw: not is_local_blob(raw, self.base), self.route)

    def route(self, route):
        url = urlsplit(route.request.url)
        if f'{url.scheme}://{url.netloc}' != self.base:
            route.abort()
            return
        if url.path=='/api/ride-weather' and self.weather_response:
            self.counts[url.path]=self.counts.get(url.path,0)+1
            status,body=self.weather_response(url)
            route.fulfill(status=status,body=json.dumps(body),content_type='application/json',headers={'Retry-After':'60'} if status in (429,503) else {})
            return
        if url.path in {'/api/game-notifications', '/api/ride-weather'}:
            route.fulfill(status=503, body='Local test fixture: upstream disabled')
            return
        self.counts[url.path] = self.counts.get(url.path, 0) + 1
        status = self.fault(url) if self.fault else None
        if status:
            route.fulfill(status=status, body='Local test fixture: request failed')
        else:
            route.continue_()

    def enter(self, target):
        self.page.goto(self.base + '/access?next=' + quote(target, safe=''))
        self.submit()

    def submit(self):
        self.page.get_by_label('Passcode').fill(self.code)
        self.page.get_by_role('button', name='Enter the city').click()

    def close(self):
        self.context.close()
        assert not self.errors, f'Unexpected browser errors: {self.errors}'


def ride_ready(page, require_3d):
    page.wait_for_function("""() => {
      const button=document.querySelector('button[aria-label="Find a place"]');
      return (button && !button.disabled) ||
        Array.from(document.querySelectorAll('.ride-overlay h2')).some(e=>e.textContent.includes('WebGL 2 is unavailable'));
    }""", timeout=TIMEOUT)
    ready = page.get_by_role('button', name='Find a place').is_enabled()
    if not ready:
        assert not require_3d, 'Required WebGL ride did not initialize'
        assert page.get_by_text('WebGL 2 is unavailable.', exact=False).is_visible()
        return False
    canvas = page.locator('.ride-canvas')
    assert canvas.is_visible()
    camera=page.get_by_role('button', name='Camera:', exact=False)
    before=camera.inner_text()
    camera.click()
    page.wait_for_function("(before)=>!Array.from(document.querySelectorAll('.ride-tools button')).some(b=>b.textContent.trim()===before.trim())",arg=before,timeout=TIMEOUT)
    assert camera.inner_text()!=before
    return True


def test_access_keyboard(browser):
    # Representative touch viewport/user-agent flows in the browser engines,
    # not a claim to have exercised a physical Android/iOS software keyboard
    # or a native password-manager UI. All passwords are disposable.
    profiles={
        'Android':'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Mobile Safari/537.36',
        'iOS':'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1',
    }
    for profile,agent in profiles.items():
        for kind in ('numeric','mixed'):
            passcode='0'+''.join(str(secrets.randbelow(10)) for _ in range(9)) if kind=='numeric' else 'Aa'+secrets.token_hex(12)+' +&!#'
            server,log,base,code=start_server(passcode)
            f=Fixture(browser,base,code,mobile=True,user_agent=agent)
            try:
                page=f.page
                page.set_viewport_size({'width':390,'height':844})
                entry=base+'/access?next=%2F'
                page.goto(entry)
                field=page.get_by_label('Passcode',exact=True)
                button=page.get_by_role('button',name='Enter the city')
                assert page.evaluate('navigator.userAgent')==agent
                assert page.evaluate('innerWidth')==390 and page.evaluate('innerHeight')==844
                # Chromium exposes emulated touch hardware. Desktop Firefox
                # and WebKit may report no hardware even in a has_touch context;
                # still test the real mobile-profile HTML and all input paths.
                touch_reported=page.evaluate('navigator.maxTouchPoints')>0
                if browser.browser_type.name=='chromium':
                    assert touch_reported,'Chromium touch fixture not active'
                for attr,value in [('type','password'),('inputmode','text'),('autocomplete','current-password'),('autocapitalize','none'),('maxlength','128')]:
                    expect(field).to_have_attribute(attr,value)
                assert field.get_attribute('required') is not None
                assert field.get_attribute('pattern') is None
                # Empty input is natively invalid, wrong input gets a server
                # 401 without creating a session or revealing the verifier.
                assert not field.evaluate('(el)=>el.checkValidity()')
                field.fill('incorrect disposable fixture')
                with page.expect_response(lambda r:urlsplit(r.url).path=='/access' and r.request.method=='POST') as invalid:
                    button.click()
                assert invalid.value.status==401
                expect(page.get_by_role('alert')).to_have_text('Incorrect passcode.')
                assert not any(c['name'].startswith(('namooru_access','__Host-namooru_access')) for c in f.context.cookies())
                for method in ('type','insert','fill'):
                    page.goto(entry)
                    expect(field).to_be_visible()
                    field.focus()
                    if method=='type':
                        field.press_sequentially(code)
                    elif method=='insert':
                        if browser.browser_type.name=='chromium':
                            # Browser clipboard paste, isolated from real user
                            # data. Other engines use multi-character input.
                            f.context.grant_permissions(['clipboard-read','clipboard-write'])
                            page.evaluate('value=>navigator.clipboard.writeText(value)',code)
                            page.keyboard.press('Control+V')
                        else:
                            page.keyboard.insert_text(code)
                    else:
                        # Simulate a password manager inserting the complete
                        # value, not an actual native manager interaction.
                        field.fill(code)
                    assert field.input_value()==code,'password entry truncated or coerced'
                    with page.expect_response(lambda r:urlsplit(r.url).path=='/access' and r.request.method=='POST') as response:
                        button.click()
                    assert response.value.status==303
                    expect(page.get_by_role('heading',name='The city is your road.')).to_be_visible(timeout=TIMEOUT)
                print(f'access keyboard: {profile} mobile-profile ({'touch reported' if touch_reported else 'no touch hardware reported'}) {kind} login; typing, {"browser clipboard paste" if browser.browser_type.name=="chromium" else "multi-character insertion"}, fill and invalid rejection passed',flush=True)
            finally:
                f.close()
                stop_server(server,log)


def test_home(browser, base, code):
    f = Fixture(browser, base, code)
    try:
        f.enter('/')
        # A form click may return before Firefox commits the navigation.
        expect(f.page.get_by_role('heading', name='The city is your road.')).to_be_visible(timeout=TIMEOUT)
        expect(f.page.get_by_role('link', name='Start free ride', exact=False)).to_be_visible(timeout=TIMEOUT)
        print('home: gated landing and ride entry', flush=True)
    finally:
        f.close()


def test_ride(browser, base, code, world, require_3d):
    f = Fixture(browser, base, code)
    try:
        if world == 'central':
            f.fault = lambda u: 503 if u.path == '/ride/world.json' else None
        target = '/play' if world == 'city' else '/play?world=' + world
        f.enter(target)
        if world == 'central':
            f.page.get_by_role('button', name='Retry', exact=True).wait_for()
            f.fault = None
            f.page.get_by_role('button', name='Retry', exact=True).click()
        if ride_ready(f.page, require_3d):
            expect(f.page.get_by_test_id('ride-link-notice')).to_have_count(0)
            f.page.get_by_role('button',name='Street details',exact=True).click()
            panel=f.page.get_by_role('region',name='Street infrastructure')
            expect(panel).to_be_visible()
            stats=panel.get_by_test_id('street-stats')
            routes=panel.get_by_test_id('street-routes')
            if world=='city':
                snapshot=json.loads((ROOT/'data/ride-city/manifest.json').read_text())['stats']
                expect(stats).to_contain_text('Base city street snapshot')
                expect(stats).to_contain_text(f"{snapshot['signals']:,} mapped signal nodes")
                expect(stats).to_contain_text(f"{snapshot['structuresRuns']:,} mapped road/rail structure runs")
                assert '44 mapped signal nodes' not in stats.inner_text()
                expect(routes).to_contain_text('selected connected motor-road flyovers and underpasses')
                expect(routes).to_contain_text('Not every mapped grade is rideable')
                expect(routes).to_contain_text('not live schedules')
                expect(panel.get_by_role('heading',name='Inspect mapped structures in the city atlas')).to_be_visible()
            else:
                pilot=json.loads((ROOT/'public/ride'/('world.json' if world=='central' else 'world-west-stream.json')).read_text())
                rails=sum(s['kind']=='rail' and s.get('scope')!='nearby' for s in pilot['structures'])
                expect(stats).to_contain_text('Central pilot snapshot' if world=='central' else 'West expansion snapshot')
                expect(stats).to_contain_text(f"{rails} mapped metro segments")
                expect(stats).to_contain_text(f"{len(pilot['signals'])} mapped signal nodes")
                expect(routes).to_contain_text('playable surface network')
                expect(routes).to_contain_text('inspection, not driving')
                expect(panel.get_by_role('heading',name='Inspect mapped structures, including beyond this pilot')).to_be_visible()
            # Existing mapped-place and building-inspection actions are still available.
            expect(panel.get_by_role('link',name=re.compile(r'^Richmond Circle Flyover'))).to_be_visible()
            expect(panel.get_by_role('link',name='Explore the citywide building index',exact=False)).to_be_visible()
            panel.get_by_role('button',name='Close street details').click()
            expect(panel).to_be_hidden()
            print(f'ride {world}: correct Street details snapshot scope, route coverage and atlas links',flush=True)
            print(f'ride {world}: rendered and camera control works' +
                  (' after injected fetch failure/retry' if world == 'central' else ''), flush=True)
        else:
            print(f'ride {world}: WebGL unavailable; documented fallback verified (no 3D pass)', flush=True)
    finally:
        f.close()


def test_sadashivanagar_skywalk(browser,base,code,require_3d):
    # This is the public Bellary Road approach, not a relocated rider or a
    # pedestrian-only span. The render-only source profile must stream in.
    f=Fixture(browser,base,code)
    try:
        f.enter('/play?start=sadashivanagar-bellary-skywalk')
        page=f.page
        if not ride_ready(page,require_3d):
            print('Sadashivanagar skywalk: explicit WebGL fallback (no 3D pass)',flush=True)
            return
        expect(page.get_by_label('Start',exact=True)).to_have_value('sadashivanagar-bellary-skywalk')
        expect(page.get_by_test_id('ride-link-notice')).to_have_count(0)
        canvas=page.locator('.ride-canvas')
        def pose():
            return canvas.evaluate("el=>({x:Number(el.dataset.riderX),z:Number(el.dataset.riderZ),heading:Number(el.dataset.riderHeading),surface:el.dataset.rideSurface,crashed:el.dataset.crashed})")
        page.wait_for_function("()=>Number.isFinite(Number(document.querySelector('.ride-canvas')?.dataset.riderZ))")
        start_pose=pose()
        assert abs(start_pose['z']+4390)<2 and abs(start_pose['x']+1179.15)<2 and math.cos(start_pose['heading'])>.95, start_pose
        baseline=os.getenv('AREA_SKYWALK_BASELINE')=='1'
        if baseline:
            assert canvas.get_attribute('data-city-bellary-road-canopy') is None
        else:
            expect(canvas).to_have_attribute('data-city-bellary-road-canopy','true',timeout=TIMEOUT)
        if browser.browser_type.name=='chromium' and os.getenv('AREA_CAPTURE_COMPARE')=='1' and os.getenv('AREA_CAPTURE_SCOPE','sadashivanagar')=='sadashivanagar' and os.getenv('RUNNER_TEMP'):
            evidence=Path(os.environ['RUNNER_TEMP'])/'area-evidence'
            evidence.mkdir(exist_ok=True)
            tag='before' if baseline else 'after'
            page.get_by_role('button',name='Setup').click()
            page.get_by_label('Street life').select_option('Off')
            page.get_by_role('button',name='Close setup').click()
            page.screenshot(path=str(evidence/f'sadashivanagar-bellary-road-{tag}-start.png'),animations='disabled')
            start_pose=pose()
            # Actual rider input on the existing northbound Bellary Road
            # approach; no teleport, forced scene state or production calls.
            canvas.focus();page.keyboard.down('w')
            try:
                page.wait_for_function("z=>Number(document.querySelector('.ride-canvas')?.dataset.riderZ)<z-9",arg=start_pose['z'],timeout=45_000)
            except BrowserTimeout:
                page.screenshot(path=str(evidence/f'sadashivanagar-bellary-road-{tag}-blocked.png'),animations='disabled')
                print('Sadashivanagar approach timeout:',start_pose,pose(),flush=True)
                raise
            finally:
                page.keyboard.up('w')
            end_pose=pose()
            assert end_pose['z']<start_pose['z']-9 and abs(end_pose['x']-start_pose['x'])<3 and end_pose['crashed']=='false',end_pose
            page.screenshot(path=str(evidence/f'sadashivanagar-bellary-road-{tag}-approach.png'),animations='disabled')
            (evidence/f'sadashivanagar-bellary-road-{tag}-poses.json').write_text(json.dumps({'start':start_pose,'approach':end_pose},indent=2))
        print('Sadashivanagar skywalk: '+('baseline ride captured' if baseline else 'sourced canopy streamed from the existing Bellary Road ride start'),flush=True)
    finally:
        f.close()


def test_ashok_nagar_gate(browser,base,code,require_3d):
    # This is the public Brigade Road approach, not a relocated rider or
    # a private compound. The render-only source model must stream in.
    f=Fixture(browser,base,code)
    try:
        f.enter('/play?start=ashok-nagar-st-patricks')
        page=f.page
        if not ride_ready(page,require_3d):
            print('Ashok Nagar gate: explicit WebGL fallback (no 3D pass)',flush=True)
            return
        expect(page.get_by_label('Start',exact=True)).to_have_value('ashok-nagar-st-patricks')
        expect(page.get_by_test_id('ride-link-notice')).to_have_count(0)
        canvas=page.locator('.ride-canvas')
        def pose():
            return canvas.evaluate("el=>({x:Number(el.dataset.riderX),z:Number(el.dataset.riderZ),heading:Number(el.dataset.riderHeading),surface:el.dataset.rideSurface,crashed:el.dataset.crashed})")
        page.wait_for_function("()=>Number.isFinite(Number(document.querySelector('.ride-canvas')?.dataset.riderZ))")
        start_pose=pose()
        assert abs(start_pose['z']-125)<2 and abs(start_pose['x']-1316.76)<2 and math.cos(start_pose['heading'])<-.9, start_pose
        baseline=os.getenv('AREA_ST_PATRICK_BASELINE')=='1'
        if baseline:
            assert canvas.get_attribute('data-st-patrick-gate') is None
        else:
            expect(canvas).to_have_attribute('data-st-patrick-gate','1',timeout=TIMEOUT)
        if browser.browser_type.name=='chromium' and os.getenv('AREA_CAPTURE_COMPARE')=='1' and os.getenv('AREA_CAPTURE_SCOPE')=='ashok-nagar' and os.getenv('RUNNER_TEMP'):
            evidence=Path(os.environ['RUNNER_TEMP'])/'area-evidence'
            evidence.mkdir(exist_ok=True)
            tag='before' if baseline else 'after'
            page.get_by_role('button',name='Setup').click()
            page.get_by_label('Street life').select_option('Off')
            page.get_by_role('button',name='Close setup').click()
            page.screenshot(path=str(evidence/f'ashok-nagar-st-patricks-{tag}-start.png'),animations='disabled')
            start_pose=pose()
            # Actual rider input on the existing southbound Brigade Road
            # approach; no teleport, forced scene state or production calls.
            canvas.focus();page.keyboard.down('w')
            try:
                page.wait_for_function("z=>Number(document.querySelector('.ride-canvas')?.dataset.riderZ)>z+9",arg=start_pose['z'],timeout=45_000)
            except BrowserTimeout:
                page.screenshot(path=str(evidence/f'ashok-nagar-st-patricks-{tag}-blocked.png'),animations='disabled')
                print('Ashok Nagar approach timeout:',start_pose,pose(),flush=True)
                raise
            finally:
                page.keyboard.up('w')
            end_pose=pose()
            assert end_pose['z']>start_pose['z']+9 and end_pose['x']<start_pose['x'] and abs(end_pose['x']-start_pose['x'])<5 and end_pose['crashed']=='false',end_pose
            page.screenshot(path=str(evidence/f'ashok-nagar-st-patricks-{tag}-approach.png'),animations='disabled')
            (evidence/f'ashok-nagar-st-patricks-{tag}-poses.json').write_text(json.dumps({'start':start_pose,'approach':end_pose},indent=2))
        print('Ashok Nagar gate: '+('baseline ride captured' if baseline else 'sourced entrance streamed from the existing Brigade Road ride start'),flush=True)
    finally:
        f.close()


def test_mayo_hall(browser,base,code,require_3d):
    # This is the public Residency Road approach, not a relocated rider or
    # a private compound. The render-only source model must stream in.
    f=Fixture(browser,base,code)
    try:
        f.enter('/play?start=ashok-nagar-mayo-hall')
        page=f.page
        if not ride_ready(page,require_3d):
            print('Mayo Hall facade: explicit WebGL fallback (no 3D pass)',flush=True)
            return
        expect(page.get_by_label('Start',exact=True)).to_have_value('ashok-nagar-mayo-hall')
        expect(page.get_by_test_id('ride-link-notice')).to_have_count(0)
        canvas=page.locator('.ride-canvas')
        def pose():
            return canvas.evaluate("el=>({x:Number(el.dataset.riderX),z:Number(el.dataset.riderZ),heading:Number(el.dataset.riderHeading),surface:el.dataset.rideSurface,crashed:el.dataset.crashed})")
        page.wait_for_function("()=>Number.isFinite(Number(document.querySelector('.ride-canvas')?.dataset.riderZ))")
        start_pose=pose()
        assert abs(start_pose['z']+201.9)<2 and abs(start_pose['x']-1680)<2 and abs(start_pose['heading']-1.2297)<.05, start_pose
        baseline=os.getenv('AREA_MAYO_BASELINE')=='1'
        if baseline:
            assert canvas.get_attribute('data-mayo-hall-facade') is None
        else:
            expect(canvas).to_have_attribute('data-mayo-hall-facade','true',timeout=TIMEOUT)
        if browser.browser_type.name=='chromium' and os.getenv('AREA_CAPTURE_COMPARE')=='1' and os.getenv('AREA_CAPTURE_SCOPE')=='ashok-nagar-mayo' and os.getenv('RUNNER_TEMP'):
            evidence=Path(os.environ['RUNNER_TEMP'])/'area-evidence'
            evidence.mkdir(exist_ok=True)
            tag='before' if baseline else 'after'
            page.get_by_role('button',name='Setup').click()
            page.get_by_label('Street life').select_option('Off')
            page.get_by_role('button',name='Close setup').click()
            page.wait_for_function("()=>Number(document.querySelector('.ride-canvas')?.dataset.cityBuildings)>0",timeout=TIMEOUT)
            nudge=page.get_by_role('button',name='Not now',exact=True)
            if nudge.is_visible():
                nudge.click()
            page.screenshot(path=str(evidence/f'ashok-nagar-mayo-hall-{tag}-start.png'),animations='disabled')
            start_pose=pose()
            # Actual rider input on the existing eastbound Residency Road
            # approach; no teleport, forced scene state or production calls.
            canvas.focus();page.keyboard.down('w')
            try:
                page.wait_for_function("x=>Number(document.querySelector('.ride-canvas')?.dataset.riderX)>x+25",arg=start_pose['x'],timeout=60_000)
            except BrowserTimeout:
                page.screenshot(path=str(evidence/f'ashok-nagar-mayo-hall-{tag}-blocked.png'),animations='disabled')
                print('Mayo Hall approach timeout:',start_pose,pose(),flush=True)
                raise
            finally:
                page.keyboard.up('w')
            end_pose=pose()
            assert end_pose['x']>start_pose['x']+25 and end_pose['z']<start_pose['z']-7 and end_pose['surface']=='road' and end_pose['crashed']=='false',end_pose
            if nudge.is_visible():
                nudge.click()
            page.screenshot(path=str(evidence/f'ashok-nagar-mayo-hall-{tag}-approach.png'),animations='disabled')
            (evidence/f'ashok-nagar-mayo-hall-{tag}-poses.json').write_text(json.dumps({'start':start_pose,'approach':end_pose},indent=2))
        print('Mayo Hall facade: '+('baseline ride captured' if baseline else 'sourced street elevation streamed from the existing Residency Road ride start'),flush=True)
    finally:
        f.close()


def test_eva_mall(browser,base,code,require_3d):
    # This is the public Brigade Road approach, not a relocated rider or
    # a private compound. The render-only source model must stream in.
    f=Fixture(browser,base,code)
    try:
        f.enter('/play?start=ashok-nagar-eva-mall')
        page=f.page
        if not ride_ready(page,require_3d):
            print('EVA Mall facade: explicit WebGL fallback (no 3D pass)',flush=True)
            return
        expect(page.get_by_label('Start',exact=True)).to_have_value('ashok-nagar-eva-mall')
        expect(page.get_by_test_id('ride-link-notice')).to_have_count(0)
        canvas=page.locator('.ride-canvas')
        def pose():
            return canvas.evaluate("el=>({x:Number(el.dataset.riderX),z:Number(el.dataset.riderZ),heading:Number(el.dataset.riderHeading),surface:el.dataset.rideSurface,crashed:el.dataset.crashed})")
        page.wait_for_function("()=>Number.isFinite(Number(document.querySelector('.ride-canvas')?.dataset.riderZ))")
        start_pose=pose()
        assert abs(start_pose['z']+5)<2 and abs(start_pose['x']-1351.3)<2 and abs(start_pose['heading']+2.97774)<.05, start_pose
        baseline=os.getenv('AREA_EVA_BASELINE')=='1'
        if baseline:
            assert canvas.get_attribute('data-eva-mall-facade') is None
        else:
            expect(canvas).to_have_attribute('data-eva-mall-facade','true',timeout=TIMEOUT)
        if browser.browser_type.name=='chromium' and os.getenv('AREA_CAPTURE_COMPARE')=='1' and os.getenv('AREA_CAPTURE_SCOPE')=='ashok-nagar-eva' and os.getenv('RUNNER_TEMP'):
            evidence=Path(os.environ['RUNNER_TEMP'])/'area-evidence'
            evidence.mkdir(exist_ok=True)
            tag='before' if baseline else 'after'
            page.get_by_role('button',name='Setup').click()
            page.get_by_label('Street life').select_option('Off')
            page.get_by_role('button',name='Close setup').click()
            page.wait_for_function("()=>Number(document.querySelector('.ride-canvas')?.dataset.cityBuildings)>0",timeout=TIMEOUT)
            nudge=page.get_by_role('button',name='Not now',exact=True)
            if nudge.is_visible():
                nudge.click()
            page.screenshot(path=str(evidence/f'ashok-nagar-eva-mall-{tag}-start.png'),animations='disabled')
            start_pose=pose()
            # Actual rider input on the existing southbound Brigade Road
            # approach; no teleport, forced scene state or production calls.
            canvas.focus();page.keyboard.down('w')
            try:
                page.wait_for_function("z=>Number(document.querySelector('.ride-canvas')?.dataset.riderZ)>z+25",arg=start_pose['z'],timeout=60_000)
            except BrowserTimeout:
                page.screenshot(path=str(evidence/f'ashok-nagar-eva-mall-{tag}-blocked.png'),animations='disabled')
                print('EVA Mall approach timeout:',start_pose,pose(),flush=True)
                raise
            finally:
                page.keyboard.up('w')
            end_pose=pose()
            assert end_pose['z']>start_pose['z']+25 and end_pose['x']<start_pose['x'] and end_pose['surface']=='road' and end_pose['crashed']=='false',end_pose
            if nudge.is_visible():
                nudge.click()
            page.screenshot(path=str(evidence/f'ashok-nagar-eva-mall-{tag}-approach.png'),animations='disabled')
            (evidence/f'ashok-nagar-eva-mall-{tag}-poses.json').write_text(json.dumps({'start':start_pose,'approach':end_pose},indent=2))
        print('EVA Mall facade: '+('baseline ride captured' if baseline else 'sourced street elevation streamed from the existing Brigade Road ride start'),flush=True)
    finally:
        f.close()


def test_garuda_mall(browser,base,code,require_3d):
    # This is the public Commissariat Road approach, not a relocated rider or
    # a private compound. The render-only source model must stream in.
    f=Fixture(browser,base,code)
    try:
        f.enter('/play?start=ashok-nagar-garuda-mall')
        page=f.page
        if not ride_ready(page,require_3d):
            print('Garuda Mall facade: explicit WebGL fallback (no 3D pass)',flush=True)
            return
        expect(page.get_by_label('Start',exact=True)).to_have_value('ashok-nagar-garuda-mall')
        expect(page.get_by_test_id('ride-link-notice')).to_have_count(0)
        canvas=page.locator('.ride-canvas')
        def pose():
            return canvas.evaluate("el=>({x:Number(el.dataset.riderX),z:Number(el.dataset.riderZ),heading:Number(el.dataset.riderHeading),surface:el.dataset.rideSurface,crashed:el.dataset.crashed})")
        page.wait_for_function("()=>Number.isFinite(Number(document.querySelector('.ride-canvas')?.dataset.riderZ))")
        start_pose=pose()
        assert abs(start_pose['z']-68)<2 and abs(start_pose['x']-1710)<2 and abs(start_pose['heading']+2.93910433)<.05, start_pose
        baseline=os.getenv('AREA_GARUDA_BASELINE')=='1'
        if baseline:
            assert canvas.get_attribute('data-garuda-mall-facade') is None
        else:
            expect(canvas).to_have_attribute('data-garuda-mall-facade','true',timeout=TIMEOUT)
        if browser.browser_type.name=='chromium' and os.getenv('AREA_CAPTURE_COMPARE')=='1' and os.getenv('AREA_CAPTURE_SCOPE')=='ashok-nagar-garuda' and os.getenv('RUNNER_TEMP'):
            evidence=Path(os.environ['RUNNER_TEMP'])/'area-evidence'
            evidence.mkdir(exist_ok=True)
            tag='before' if baseline else 'after'
            page.get_by_role('button',name='Setup').click()
            page.get_by_label('Street life').select_option('Off')
            page.get_by_role('button',name='Close setup').click()
            page.wait_for_function("()=>Number(document.querySelector('.ride-canvas')?.dataset.cityBuildings)>0",timeout=TIMEOUT)
            nudge=page.get_by_role('button',name='Not now',exact=True)
            if nudge.is_visible():
                nudge.click()
            page.screenshot(path=str(evidence/f'ashok-nagar-garuda-mall-{tag}-start.png'),animations='disabled')
            start_pose=pose()
            # Actual rider input on the existing southward Commissariat Road
            # approach; no teleport, forced scene state or production calls.
            canvas.focus();page.keyboard.down('w')
            try:
                page.wait_for_function("z=>Number(document.querySelector('.ride-canvas')?.dataset.riderZ)>z+25",arg=start_pose['z'],timeout=60_000)
            except BrowserTimeout:
                page.screenshot(path=str(evidence/f'ashok-nagar-garuda-mall-{tag}-blocked.png'),animations='disabled')
                print('Garuda Mall approach timeout:',start_pose,pose(),flush=True)
                raise
            finally:
                page.keyboard.up('w')
            end_pose=pose()
            assert end_pose['z']>start_pose['z']+25 and end_pose['x']<start_pose['x'] and end_pose['surface']=='road' and end_pose['crashed']=='false',end_pose
            if nudge.is_visible():
                nudge.click()
            page.screenshot(path=str(evidence/f'ashok-nagar-garuda-mall-{tag}-approach.png'),animations='disabled')
            (evidence/f'ashok-nagar-garuda-mall-{tag}-poses.json').write_text(json.dumps({'start':start_pose,'approach':end_pose},indent=2))
        print('Garuda Mall facade: '+('baseline ride captured' if baseline else 'sourced street elevation streamed from the existing Commissariat Road ride start'),flush=True)
    finally:
        f.close()


def test_marksquare(browser,base,code,require_3d):
    # This is the public State Bank Road approach, not a relocated rider or
    # a private compound. The render-only source model must stream in.
    f=Fixture(browser,base,code)
    try:
        f.enter('/play?start=shanthala-nagar-marksquare')
        page=f.page
        if not ride_ready(page,require_3d):
            print('Marksquare facade: explicit WebGL fallback (no 3D pass)',flush=True)
            return
        expect(page.get_by_label('Start',exact=True)).to_have_value('shanthala-nagar-marksquare')
        expect(page.get_by_test_id('ride-link-notice')).to_have_count(0)
        canvas=page.locator('.ride-canvas')
        def pose():
            return canvas.evaluate("el=>({x:Number(el.dataset.riderX),z:Number(el.dataset.riderZ),heading:Number(el.dataset.riderHeading),surface:el.dataset.rideSurface,crashed:el.dataset.crashed})")
        page.wait_for_function("()=>Number.isFinite(Number(document.querySelector('.ride-canvas')?.dataset.riderZ))")
        start_pose=pose()
        assert abs(start_pose['z']+147)<2 and abs(start_pose['x']-840)<2 and abs(start_pose['heading']+1.5156457613)<.05, start_pose
        baseline=os.getenv('AREA_MARKSQUARE_BASELINE')=='1'
        if baseline:
            assert canvas.get_attribute('data-marksquare-south-facade') is None
        else:
            expect(canvas).to_have_attribute('data-marksquare-south-facade','true',timeout=TIMEOUT)
        if browser.browser_type.name=='chromium' and os.getenv('AREA_CAPTURE_COMPARE')=='1' and os.getenv('AREA_CAPTURE_SCOPE')=='shanthala-nagar-marksquare' and os.getenv('RUNNER_TEMP'):
            evidence=Path(os.environ['RUNNER_TEMP'])/'area-evidence'
            evidence.mkdir(exist_ok=True)
            tag='before' if baseline else 'after'
            page.get_by_role('button',name='Setup').click()
            page.get_by_label('Street life').select_option('Off')
            page.get_by_role('button',name='Close setup').click()
            page.wait_for_function("()=>Number(document.querySelector('.ride-canvas')?.dataset.cityBuildings)>0",timeout=TIMEOUT)
            nudge=page.get_by_role('button',name='Not now',exact=True)
            if nudge.is_visible():
                nudge.click()
            page.screenshot(path=str(evidence/f'shanthala-nagar-marksquare-{tag}-start.png'),animations='disabled')
            start_pose=pose()
            # Actual rider input on the existing westbound State Bank Road
            # approach; no teleport, forced scene state or production calls.
            canvas.focus();page.keyboard.down('w')
            try:
                page.wait_for_function("x=>Number(document.querySelector('.ride-canvas')?.dataset.riderX)<x-25",arg=start_pose['x'],timeout=60_000)
            except BrowserTimeout:
                page.screenshot(path=str(evidence/f'shanthala-nagar-marksquare-{tag}-blocked.png'),animations='disabled')
                print('Marksquare approach timeout:',start_pose,pose(),flush=True)
                raise
            finally:
                page.keyboard.up('w')
            end_pose=pose()
            assert end_pose['x']<start_pose['x']-25 and end_pose['z']<start_pose['z'] and end_pose['surface']=='road' and end_pose['crashed']=='false',end_pose
            if nudge.is_visible():
                nudge.click()
            page.screenshot(path=str(evidence/f'shanthala-nagar-marksquare-{tag}-approach.png'),animations='disabled')
            (evidence/f'shanthala-nagar-marksquare-{tag}-poses.json').write_text(json.dumps({'start':start_pose,'approach':end_pose},indent=2))
        print('Marksquare facade: '+('baseline ride captured' if baseline else 'sourced street elevation streamed from the existing State Bank Road ride start'),flush=True)
    finally:
        f.close()


def test_marksquare_north(browser,base,code,require_3d):
    # This is the mapped permissive service driveway, not a relocated rider or
    # a pedestrian path. The render-only source model must stream in.
    f=Fixture(browser,base,code)
    try:
        f.enter('/play?start=shanthala-nagar-marksquare-north')
        page=f.page
        if not ride_ready(page,require_3d):
            print('Marksquare north facade: explicit WebGL fallback (no 3D pass)',flush=True)
            return
        expect(page.get_by_label('Start',exact=True)).to_have_value('shanthala-nagar-marksquare-north')
        expect(page.get_by_test_id('ride-link-notice')).to_have_count(0)
        canvas=page.locator('.ride-canvas')
        def pose():
            return canvas.evaluate("el=>({x:Number(el.dataset.riderX),z:Number(el.dataset.riderZ),heading:Number(el.dataset.riderHeading),surface:el.dataset.rideSurface,crashed:el.dataset.crashed})")
        page.wait_for_function("()=>Number.isFinite(Number(document.querySelector('.ride-canvas')?.dataset.riderZ))")
        start_pose=pose()
        assert abs(start_pose['z']+276)<2 and abs(start_pose['x']-753)<2 and abs(start_pose['heading']-1.62684977094)<.05, start_pose
        baseline=os.getenv('AREA_MARKSQUARE_NORTH_BASELINE')=='1'
        if baseline:
            assert canvas.get_attribute('data-marksquare-north-facade') is None
        else:
            expect(canvas).to_have_attribute('data-marksquare-north-facade','true',timeout=TIMEOUT)
        if browser.browser_type.name=='chromium' and os.getenv('AREA_CAPTURE_COMPARE')=='1' and os.getenv('AREA_CAPTURE_SCOPE')=='shanthala-nagar-marksquare-north' and os.getenv('RUNNER_TEMP'):
            evidence=Path(os.environ['RUNNER_TEMP'])/'area-evidence'
            evidence.mkdir(exist_ok=True)
            tag='before' if baseline else 'after'
            page.get_by_role('button',name='Setup').click()
            page.get_by_label('Street life').select_option('Off')
            page.get_by_role('button',name='Close setup').click()
            page.wait_for_function("()=>Number(document.querySelector('.ride-canvas')?.dataset.cityBuildings)>0",timeout=TIMEOUT)
            nudge=page.get_by_role('button',name='Not now',exact=True)
            if nudge.is_visible():
                nudge.click()
            page.screenshot(path=str(evidence/f'shanthala-nagar-marksquare-north-{tag}-start.png'),animations='disabled')
            start_pose=pose()
            # Actual rider input on the existing eastbound service driveway
            # approach; no teleport, forced scene state or production calls.
            canvas.focus();page.keyboard.down('w')
            try:
                page.wait_for_function("x=>Number(document.querySelector('.ride-canvas')?.dataset.riderX)>x+25",arg=start_pose['x'],timeout=60_000)
            except BrowserTimeout:
                page.screenshot(path=str(evidence/f'shanthala-nagar-marksquare-north-{tag}-blocked.png'),animations='disabled')
                print('Marksquare north approach timeout:',start_pose,pose(),flush=True)
                raise
            finally:
                page.keyboard.up('w')
            end_pose=pose()
            assert end_pose['x']>start_pose['x']+25 and end_pose['z']>start_pose['z'] and end_pose['surface']=='road' and end_pose['crashed']=='false',end_pose
            if nudge.is_visible():
                nudge.click()
            page.screenshot(path=str(evidence/f'shanthala-nagar-marksquare-north-{tag}-approach.png'),animations='disabled')
            (evidence/f'shanthala-nagar-marksquare-north-{tag}-poses.json').write_text(json.dumps({'start':start_pose,'approach':end_pose},indent=2))
        print('Marksquare north facade: '+('baseline ride captured' if baseline else 'sourced street elevation streamed from the existing permissive driveway ride start'),flush=True)
    finally:
        f.close()


def test_umiya_landmark(browser,base,code,require_3d):
    # This is the mapped public Lavelle Road, not a relocated rider or
    # a pedestrian path. The render-only source model must stream in.
    f=Fixture(browser,base,code)
    try:
        f.enter('/play?start=shanthala-nagar-umiya-landmark')
        page=f.page
        if not ride_ready(page,require_3d):
            print('Umiya Landmark facade: explicit WebGL fallback (no 3D pass)',flush=True)
            return
        expect(page.get_by_label('Start',exact=True)).to_have_value('shanthala-nagar-umiya-landmark')
        expect(page.get_by_test_id('ride-link-notice')).to_have_count(0)
        canvas=page.locator('.ride-canvas')
        def pose():
            return canvas.evaluate("el=>({x:Number(el.dataset.riderX),z:Number(el.dataset.riderZ),heading:Number(el.dataset.riderHeading),surface:el.dataset.rideSurface,crashed:el.dataset.crashed})")
        page.wait_for_function("()=>Number.isFinite(Number(document.querySelector('.ride-canvas')?.dataset.riderZ))")
        start_pose=pose()
        assert abs(start_pose['z']+534)<2 and abs(start_pose['x']-518)<2 and abs(start_pose['heading']-2.7093873379)<.05, start_pose
        baseline=os.getenv('AREA_UMIYA_LANDMARK_BASELINE')=='1'
        if baseline:
            assert canvas.get_attribute('data-umiya-landmark-facade') is None
        else:
            expect(canvas).to_have_attribute('data-umiya-landmark-facade','true',timeout=TIMEOUT)
        if browser.browser_type.name=='chromium' and os.getenv('AREA_CAPTURE_COMPARE')=='1' and os.getenv('AREA_CAPTURE_SCOPE')=='shanthala-nagar-umiya-landmark' and os.getenv('RUNNER_TEMP'):
            evidence=Path(os.environ['RUNNER_TEMP'])/'area-evidence'
            evidence.mkdir(exist_ok=True)
            tag='before' if baseline else 'after'
            page.get_by_role('button',name='Setup').click()
            page.get_by_label('Street life').select_option('Off')
            page.get_by_role('button',name='Close setup').click()
            page.wait_for_function("()=>Number(document.querySelector('.ride-canvas')?.dataset.cityBuildings)>0",timeout=TIMEOUT)
            nudge=page.get_by_role('button',name='Not now',exact=True)
            if nudge.is_visible():
                nudge.click()
            page.screenshot(path=str(evidence/f'shanthala-nagar-umiya-landmark-{tag}-start.png'),animations='disabled')
            start_pose=pose()
            # Actual rider input on the existing southbound Lavelle Road
            # approach; no teleport, forced scene state or production calls.
            canvas.focus();page.keyboard.down('w')
            try:
                page.wait_for_function("z=>Number(document.querySelector('.ride-canvas')?.dataset.riderZ)>z+25",arg=start_pose['z'],timeout=60_000)
            except BrowserTimeout:
                page.screenshot(path=str(evidence/f'shanthala-nagar-umiya-landmark-{tag}-blocked.png'),animations='disabled')
                print('Umiya Landmark approach timeout:',start_pose,pose(),flush=True)
                raise
            finally:
                page.keyboard.up('w')
            end_pose=pose()
            assert end_pose['z']>start_pose['z']+25 and end_pose['x']>start_pose['x'] and end_pose['surface']=='road' and end_pose['crashed']=='false',end_pose
            if nudge.is_visible():
                nudge.click()
            page.screenshot(path=str(evidence/f'shanthala-nagar-umiya-landmark-{tag}-approach.png'),animations='disabled')
            (evidence/f'shanthala-nagar-umiya-landmark-{tag}-poses.json').write_text(json.dumps({'start':start_pose,'approach':end_pose},indent=2))
        print('Umiya Landmark facade: '+('baseline ride captured' if baseline else 'sourced street elevation streamed from the existing public Lavelle Road ride start'),flush=True)
    finally:
        f.close()


def test_st_marks_cathedral(browser,base,code,require_3d):
    # A supported building-view deep link observes the architecture while
    # the rider remains on public MG Road. Never spawn on a private drive.
    f=Fixture(browser,base,code)
    try:
        start='shanthala-nagar-st-marks-cathedral'
        f.enter('/play?start='+start+'&building=208745480')
        page=f.page
        page.wait_for_function("""() => {
          const b=document.querySelector('button[aria-label="Find a place"]');
          return (b && !b.disabled) || Array.from(document.querySelectorAll('.ride-overlay h2')).some(e=>e.textContent.includes('WebGL 2 is unavailable'));
        }""",timeout=TIMEOUT)
        if not page.get_by_role('button',name='Find a place').is_enabled():
            assert not require_3d,'Required WebGL ride did not initialize'
            assert page.get_by_text('WebGL 2 is unavailable.',exact=False).is_visible()
            print('St Marks Cathedral: explicit WebGL fallback',flush=True)
            return
        expect(page.get_by_label('Start',exact=True)).to_have_value(start)
        expect(page.get_by_test_id('ride-link-notice')).to_have_count(0)
        banner=page.get_by_role('region',name='Building view')
        expect(banner.get_by_role('heading',name="St. Mark's Cathedral")).to_be_visible()
        canvas=page.locator('.ride-canvas')
        ride=page.locator('.ride')
        def pose():
            return canvas.evaluate("el=>({x:Number(el.dataset.riderX),z:Number(el.dataset.riderZ),heading:Number(el.dataset.riderHeading),height:Number(el.dataset.riderHeight),surface:el.dataset.rideSurface,crashed:el.dataset.crashed})")
        page.wait_for_function("()=>Number.isFinite(Number(document.querySelector('.ride-canvas')?.dataset.riderZ))&&Number(document.querySelector('.ride-canvas')?.dataset.cityBuildings)>0",timeout=TIMEOUT)
        baseline=os.getenv('AREA_ST_MARKS_CATHEDRAL_BASELINE')=='1'
        if baseline:
            assert canvas.get_attribute('data-st-marks-cathedral') is None
        else:
            expect(canvas).to_have_attribute('data-st-marks-cathedral','true',timeout=TIMEOUT)
        start_pose=pose()
        assert abs(start_pose['x']-730)<2 and abs(start_pose['z']+548)<2 and abs(start_pose['heading']+1.53894613084)<.05,start_pose
        capture=browser.browser_type.name=='chromium' and os.getenv('AREA_CAPTURE_COMPARE')=='1' and os.getenv('AREA_CAPTURE_SCOPE')=='shanthala-nagar-st-marks-cathedral' and os.getenv('RUNNER_TEMP')
        if capture:
            evidence=Path(os.environ['RUNNER_TEMP'])/'area-evidence'
            evidence.mkdir(exist_ok=True)
            tag='before' if baseline else 'after'
            # Allow the normal inspection camera to settle. No custom scene
            # injection or force-position, and rider pose remains unchanged.
            page.wait_for_timeout(1200)
            page.screenshot(path=str(evidence/f'shanthala-nagar-st-marks-cathedral-{tag}-inspection.png'),animations='disabled')
        page.get_by_role('button',name='Back to the ride').click()
        expect(ride).to_have_attribute('data-return-phase','idle',timeout=TIMEOUT)
        expect(ride).to_have_attribute('data-paused','false')
        page.wait_for_timeout(400)
        returned=pose()
        assert all(abs(returned[k]-start_pose[k])<=v for k,v in [('x',.03),('z',.03),('heading',.001),('height',.05)]),(start_pose,returned)
        assert returned['surface']=='road' and returned['crashed']=='false',returned
        if capture:
            page.get_by_role('button',name='Setup').click()
            page.get_by_label('Street life').select_option('Off')
            page.get_by_role('button',name='Close setup').click()
            nudge=page.get_by_role('button',name='Not now',exact=True)
            if nudge.is_visible():
                nudge.click()
            page.screenshot(path=str(evidence/f'shanthala-nagar-st-marks-cathedral-{tag}-start.png'),animations='disabled')
            canvas.focus();page.keyboard.down('w')
            try:
                page.wait_for_function("x=>Number(document.querySelector('.ride-canvas')?.dataset.riderX)<x-25",arg=returned['x'],timeout=60_000)
            except BrowserTimeout:
                page.screenshot(path=str(evidence/f'shanthala-nagar-st-marks-cathedral-{tag}-blocked.png'),animations='disabled')
                raise
            finally:
                page.keyboard.up('w')
            end=pose()
            assert end['x']<returned['x']-25 and end['z']<returned['z'] and end['surface']=='road' and end['crashed']=='false',end
            page.screenshot(path=str(evidence/f'shanthala-nagar-st-marks-cathedral-{tag}-approach.png'),animations='disabled')
            (evidence/f'shanthala-nagar-st-marks-cathedral-{tag}-poses.json').write_text(json.dumps({'start':start_pose,'returned':returned,'approach':end},indent=2))
        print('St Marks Cathedral: '+('baseline inspection and ride captured' if baseline else 'mapped architectural model inspected; returned to unchanged public road pose'),flush=True)
    finally:
        f.close()

def test_prestige_minsk(browser,base,code,require_3d):
    # A supported building-view deep link observes the architecture while
    # the rider remains on mapped public Cubbon Road, not the private commercial site.
    f=Fixture(browser,base,code)
    try:
        start='vasanth-nagar-prestige-minsk-square'
        f.enter('/play?start='+start+'&building=1113115280')
        page=f.page
        page.wait_for_function("""() => {
          const b=document.querySelector('button[aria-label="Find a place"]');
          return (b && !b.disabled) || Array.from(document.querySelectorAll('.ride-overlay h2')).some(e=>e.textContent.includes('WebGL 2 is unavailable'));
        }""",timeout=TIMEOUT)
        if not page.get_by_role('button',name='Find a place').is_enabled():
            assert not require_3d,'Required WebGL ride did not initialize'
            assert page.get_by_text('WebGL 2 is unavailable.',exact=False).is_visible()
            print('Prestige Minsk Square: explicit WebGL fallback',flush=True)
            return
        expect(page.get_by_label('Start',exact=True)).to_have_value(start)
        notice=page.get_by_test_id('ride-link-notice')
        if notice.count():
            print('Prestige Minsk Square link diagnostic:',notice.inner_text(),flush=True)
        expect(notice).to_have_count(0)
        banner=page.get_by_role('region',name='Building view')
        expect(banner.get_by_role('heading',name="Prestige Minsk Square")).to_be_visible()
        canvas=page.locator('.ride-canvas')
        ride=page.locator('.ride')
        def pose():
            return canvas.evaluate("el=>({x:Number(el.dataset.riderX),z:Number(el.dataset.riderZ),heading:Number(el.dataset.riderHeading),height:Number(el.dataset.riderHeight),surface:el.dataset.rideSurface,crashed:el.dataset.crashed})")
        page.wait_for_function("()=>Number.isFinite(Number(document.querySelector('.ride-canvas')?.dataset.riderZ))&&Number(document.querySelector('.ride-canvas')?.dataset.cityBuildings)>0",timeout=TIMEOUT)
        baseline=os.getenv('AREA_PRESTIGE_MINSK_BASELINE')=='1'
        if baseline:
            assert canvas.get_attribute('data-prestige-minsk-facades') is None
        else:
            expect(canvas).to_have_attribute('data-prestige-minsk-facades','4',timeout=TIMEOUT)
        start_pose=pose()
        assert abs(start_pose['x']-242.5)<2 and abs(start_pose['z']+1064)<2 and abs(start_pose['heading']+1.236)<.05,start_pose
        vv_baseline=os.getenv('AREA_VV_TOWER_BASELINE')=='1'
        if vv_baseline or baseline:
            assert canvas.get_attribute('data-visvesvaraya-tower') is None
        else:
            expect(canvas).to_have_attribute('data-visvesvaraya-tower','true',timeout=TIMEOUT)
        scope=os.getenv('AREA_CAPTURE_SCOPE')
        capture=browser.browser_type.name=='chromium' and os.getenv('AREA_CAPTURE_COMPARE')=='1' and scope in ('vasanth-nagar-prestige-minsk-square','vasanth-nagar-visvesvaraya-tower') and os.getenv('RUNNER_TEMP')
        if capture:
            evidence=Path(os.environ['RUNNER_TEMP'])/'area-evidence'
            evidence.mkdir(exist_ok=True)
            tag='before' if baseline or vv_baseline else 'after'
            # Use the existing user-selectable Day environment and a wider
            # desktop viewport so the HUD does not cover the taller VV tower.
            # The exact same settings apply to the base and PR; no camera
            # injection, clock mocking or force-position.
            page.set_viewport_size({'width': 1600, 'height': 850})
            page.get_by_role('button',name='Setup').click()
            environment=page.get_by_label('Environment')
            environment.select_option('Day')
            expect(environment).to_have_value('Day')
            page.get_by_role('button',name='Close setup').click()
            expect(banner).to_be_visible()
            assert all(abs(pose()[k]-start_pose[k])<=v for k,v in [('x',.03),('z',.03),('heading',.001),('height',.05)])
            page.wait_for_timeout(1200)
            page.screenshot(path=str(evidence/f'{scope}-{tag}-inspection.png'),animations='disabled')
        page.get_by_role('button',name='Back to the ride').click()
        expect(ride).to_have_attribute('data-return-phase','idle',timeout=TIMEOUT)
        expect(ride).to_have_attribute('data-paused','false')
        page.wait_for_timeout(400)
        returned=pose()
        assert all(abs(returned[k]-start_pose[k])<=v for k,v in [('x',.03),('z',.03),('heading',.001),('height',.05)]),(start_pose,returned)
        assert returned['surface']=='road' and returned['crashed']=='false',returned
        if not baseline:
            page.get_by_role('button',name='Street details',exact=True).click()
            view=page.get_by_role('button',name="View Prestige Minsk Square in the ride")
            expect(view).to_be_visible()
            expect(view.locator('..').get_by_text('Photo-referenced exterior',exact=True)).to_be_visible()
            page.get_by_role('button',name='Close street details').click()
        if capture:
            page.get_by_role('button',name='Setup').click()
            page.get_by_label('Street life').select_option('Off')
            page.get_by_role('button',name='Close setup').click()
            nudge=page.get_by_role('button',name='Not now',exact=True)
            if nudge.is_visible():
                nudge.click()
            page.screenshot(path=str(evidence/f'{scope}-{tag}-start.png'),animations='disabled')
            canvas.focus();page.keyboard.down('w')
            try:
                page.wait_for_function("x=>Number(document.querySelector('.ride-canvas')?.dataset.riderX)<x-25",arg=returned['x'],timeout=60_000)
            except BrowserTimeout:
                page.screenshot(path=str(evidence/f'{scope}-{tag}-blocked.png'),animations='disabled')
                raise
            finally:
                page.keyboard.up('w')
            end=pose()
            assert end['x']<returned['x']-25 and end['z']<returned['z'] and end['surface']=='road' and end['crashed']=='false',end
            page.screenshot(path=str(evidence/f'{scope}-{tag}-approach.png'),animations='disabled')
            (evidence/f'{scope}-{tag}-poses.json').write_text(json.dumps({'start':start_pose,'returned':returned,'approach':end},indent=2))
        print('Minsk Square: '+('baseline inspection and ride captured' if baseline or vv_baseline else 'four Prestige source volumes and VV tower relief rendered; returned to unchanged mapped Cubbon Road pose'),flush=True)
    finally:
        f.close()

def test_fatima_block(browser,base,code,require_3d):
    # A supported building-view deep link observes the architecture while
    # the rider remains on mapped public Palace Road, not the private college campus.
    f=Fixture(browser,base,code)
    try:
        start='vasanth-nagar-mount-carmel-pu-college'
        f.enter('/play?start='+start+'&building=1064890968')
        page=f.page
        page.wait_for_function("""() => {
          const b=document.querySelector('button[aria-label="Find a place"]');
          return (b && !b.disabled) || Array.from(document.querySelectorAll('.ride-overlay h2')).some(e=>e.textContent.includes('WebGL 2 is unavailable'));
        }""",timeout=TIMEOUT)
        if not page.get_by_role('button',name='Find a place').is_enabled():
            assert not require_3d,'Required WebGL ride did not initialize'
            assert page.get_by_text('WebGL 2 is unavailable.',exact=False).is_visible()
            print('Fatima Block: explicit WebGL fallback',flush=True)
            return
        expect(page.get_by_label('Start',exact=True)).to_have_value(start)
        notice=page.get_by_test_id('ride-link-notice')
        if notice.count():
            print('Fatima Block link diagnostic:',notice.inner_text(),flush=True)
        expect(notice).to_have_count(0)
        banner=page.get_by_role('region',name='Building view')
        expect(banner.get_by_role('heading',name="Mount Carmel PU College · Fatima Block")).to_be_visible()
        canvas=page.locator('.ride-canvas')
        ride=page.locator('.ride')
        def pose():
            return canvas.evaluate("el=>({x:Number(el.dataset.riderX),z:Number(el.dataset.riderZ),heading:Number(el.dataset.riderHeading),height:Number(el.dataset.riderHeight),surface:el.dataset.rideSurface,crashed:el.dataset.crashed})")
        page.wait_for_function("()=>Number.isFinite(Number(document.querySelector('.ride-canvas')?.dataset.riderZ))&&Number(document.querySelector('.ride-canvas')?.dataset.cityBuildings)>0",timeout=TIMEOUT)
        baseline=os.getenv('AREA_FATIMA_BLOCK_BASELINE')=='1'
        if baseline:
            assert canvas.get_attribute('data-fatima-block') is None
        else:
            expect(canvas).to_have_attribute('data-fatima-block','true',timeout=TIMEOUT)
        start_pose=pose()
        assert abs(start_pose['x']+620)<2 and abs(start_pose['z']+2407)<2 and abs(start_pose['heading']-.331)<.05,start_pose
        scope='vasanth-nagar-mount-carmel-pu-college'
        capture=browser.browser_type.name=='chromium' and os.getenv('AREA_CAPTURE_COMPARE')=='1' and os.getenv('AREA_CAPTURE_SCOPE')==scope and os.getenv('RUNNER_TEMP')
        if capture:
            evidence=Path(os.environ['RUNNER_TEMP'])/'area-evidence'
            evidence.mkdir(exist_ok=True)
            tag='before' if baseline else 'after'
            # Use the existing user-selectable Day environment and a wider
            # desktop viewport so the HUD does not cover the entrance elevation.
            # The exact same settings apply to the base and PR; no camera
            # injection, clock mocking or force-position.
            page.set_viewport_size({'width': 1600, 'height': 850})
            page.get_by_role('button',name='Setup').click()
            environment=page.get_by_label('Environment')
            environment.select_option('Day')
            expect(environment).to_have_value('Day')
            page.get_by_role('button',name='Close setup').click()
            expect(banner).to_be_visible()
            assert all(abs(pose()[k]-start_pose[k])<=v for k,v in [('x',.03),('z',.03),('heading',.001),('height',.05)])
            page.wait_for_timeout(1200)
            page.screenshot(path=str(evidence/f'{scope}-{tag}-inspection.png'),animations='disabled')
        page.get_by_role('button',name='Back to the ride').click()
        expect(ride).to_have_attribute('data-return-phase','idle',timeout=TIMEOUT)
        expect(ride).to_have_attribute('data-paused','false')
        page.wait_for_timeout(400)
        returned=pose()
        assert all(abs(returned[k]-start_pose[k])<=v for k,v in [('x',.03),('z',.03),('heading',.001),('height',.05)]),(start_pose,returned)
        assert returned['surface']=='road' and returned['crashed']=='false',returned
        if not baseline:
            page.get_by_role('button',name='Street details',exact=True).click()
            view=page.get_by_role('button',name="View Mount Carmel PU College · Fatima Block in the ride")
            expect(view).to_be_visible()
            expect(view.locator('..').get_by_text('Photo-referenced exterior',exact=True)).to_be_visible()
            page.get_by_role('button',name='Close street details').click()
        if capture:
            page.get_by_role('button',name='Setup').click()
            page.get_by_label('Street life').select_option('Off')
            page.get_by_role('button',name='Close setup').click()
            nudge=page.get_by_role('button',name='Not now',exact=True)
            if nudge.is_visible():
                nudge.click()
            page.screenshot(path=str(evidence/f'{scope}-{tag}-start.png'),animations='disabled')
            canvas.focus();page.keyboard.down('w')
            try:
                page.wait_for_function("z=>Number(document.querySelector('.ride-canvas')?.dataset.riderZ)<z-25",arg=returned['z'],timeout=60_000)
            except BrowserTimeout:
                page.screenshot(path=str(evidence/f'{scope}-{tag}-blocked.png'),animations='disabled')
                raise
            finally:
                page.keyboard.up('w')
            end=pose()
            assert end['z']<returned['z']-25 and end['x']>returned['x'] and end['surface']=='road' and end['crashed']=='false',end
            page.screenshot(path=str(evidence/f'{scope}-{tag}-approach.png'),animations='disabled')
            (evidence/f'{scope}-{tag}-poses.json').write_text(json.dumps({'start':start_pose,'returned':returned,'approach':end},indent=2))
        print('Fatima Block: '+('baseline inspection and ride captured' if baseline else 'source-matched exterior rendered; returned to unchanged public Palace Road pose'),flush=True)
    finally:
        f.close()

def test_gopalan_arcade(browser,base,code,require_3d):
    # A supported building-view deep link observes the architecture while
    # the rider remains on mapped public Mysore Road, not the private mall forecourt.
    f=Fixture(browser,base,code)
    try:
        start='rajarajeshwari-nagar-gopalan-arcade'
        f.enter('/play?start='+start+'&building=632071918')
        page=f.page
        page.wait_for_function("""() => {
          const b=document.querySelector('button[aria-label="Find a place"]');
          return (b && !b.disabled) || Array.from(document.querySelectorAll('.ride-overlay h2')).some(e=>e.textContent.includes('WebGL 2 is unavailable'));
        }""",timeout=TIMEOUT)
        if not page.get_by_role('button',name='Find a place').is_enabled():
            assert not require_3d,'Required WebGL ride did not initialize'
            assert page.get_by_text('WebGL 2 is unavailable.',exact=False).is_visible()
            print('Gopalan Arcade: explicit WebGL fallback',flush=True)
            return
        expect(page.get_by_label('Start',exact=True)).to_have_value(start)
        notice=page.get_by_test_id('ride-link-notice')
        if notice.count():
            print('Gopalan Arcade link diagnostic:',notice.inner_text(),flush=True)
        expect(notice).to_have_count(0)
        banner=page.get_by_role('region',name='Building view')
        expect(banner.get_by_role('heading',name="Gopalan Arcade Mall · Mysore Road")).to_be_visible()
        canvas=page.locator('.ride-canvas')
        ride=page.locator('.ride')
        def pose():
            return canvas.evaluate("el=>({x:Number(el.dataset.riderX),z:Number(el.dataset.riderZ),heading:Number(el.dataset.riderHeading),height:Number(el.dataset.riderHeight),surface:el.dataset.rideSurface,crashed:el.dataset.crashed})")
        page.wait_for_function("()=>Number.isFinite(Number(document.querySelector('.ride-canvas')?.dataset.riderZ))&&Number(document.querySelector('.ride-canvas')?.dataset.cityBuildings)>0",timeout=TIMEOUT)
        baseline=os.getenv('AREA_GOPALAN_ARCADE_BASELINE')=='1'
        if baseline:
            assert canvas.get_attribute('data-gopalan-arcade') is None
        else:
            expect(canvas).to_have_attribute('data-gopalan-arcade','true',timeout=TIMEOUT)
        start_pose=pose()
        assert abs(start_pose['x']+8294)<2 and abs(start_pose['z']-3924.66)<2 and abs(start_pose['heading']+1.592)<.05,start_pose
        scope='rajarajeshwari-nagar-gopalan-arcade'
        capture=browser.browser_type.name=='chromium' and os.getenv('AREA_CAPTURE_COMPARE')=='1' and os.getenv('AREA_CAPTURE_SCOPE')==scope and os.getenv('RUNNER_TEMP')
        if capture:
            evidence=Path(os.environ['RUNNER_TEMP'])/'area-evidence'
            evidence.mkdir(exist_ok=True)
            tag='before' if baseline else 'after'
            # Use the existing user-selectable Day environment and a wider
            # desktop viewport so the HUD does not cover the entrance elevation.
            # The exact same settings apply to the base and PR; no camera
            # injection, clock mocking or force-position.
            page.set_viewport_size({'width': 1600, 'height': 850})
            page.get_by_role('button',name='Setup').click()
            environment=page.get_by_label('Environment')
            environment.select_option('Day')
            expect(environment).to_have_value('Day')
            page.get_by_role('button',name='Close setup').click()
            expect(banner).to_be_visible()
            assert all(abs(pose()[k]-start_pose[k])<=v for k,v in [('x',.03),('z',.03),('heading',.001),('height',.05)])
            page.wait_for_timeout(1200)
            page.screenshot(path=str(evidence/f'{scope}-{tag}-inspection.png'),animations='disabled')
        page.get_by_role('button',name='Back to the ride').click()
        expect(ride).to_have_attribute('data-return-phase','idle',timeout=TIMEOUT)
        expect(ride).to_have_attribute('data-paused','false')
        page.wait_for_timeout(400)
        returned=pose()
        assert all(abs(returned[k]-start_pose[k])<=v for k,v in [('x',.03),('z',.03),('heading',.001),('height',.05)]),(start_pose,returned)
        assert returned['surface']=='road' and returned['crashed']=='false',returned
        if not baseline:
            page.get_by_role('button',name='Street details',exact=True).click()
            view=page.get_by_role('button',name="View Gopalan Arcade Mall · Mysore Road in the ride")
            expect(view).to_be_visible()
            expect(view.locator('..').get_by_text('Photo-referenced exterior',exact=True)).to_be_visible()
            page.get_by_role('button',name='Close street details').click()
        if capture:
            page.get_by_role('button',name='Setup').click()
            page.get_by_label('Street life').select_option('Off')
            page.get_by_role('button',name='Close setup').click()
            nudge=page.get_by_role('button',name='Not now',exact=True)
            if nudge.is_visible():
                nudge.click()
            page.screenshot(path=str(evidence/f'{scope}-{tag}-start.png'),animations='disabled')
            canvas.focus();page.keyboard.down('w')
            try:
                page.wait_for_function("x=>Number(document.querySelector('.ride-canvas')?.dataset.riderX)<x-25",arg=returned['x'],timeout=60_000)
            except BrowserTimeout:
                page.screenshot(path=str(evidence/f'{scope}-{tag}-blocked.png'),animations='disabled')
                raise
            finally:
                page.keyboard.up('w')
            end=pose()
            assert end['x']<returned['x']-25 and abs(end['z']-returned['z'])<3 and end['surface']=='road' and end['crashed']=='false',end
            page.screenshot(path=str(evidence/f'{scope}-{tag}-approach.png'),animations='disabled')
            (evidence/f'{scope}-{tag}-poses.json').write_text(json.dumps({'start':start_pose,'returned':returned,'approach':end},indent=2))
        print('Gopalan Arcade: '+('baseline inspection and ride captured' if baseline else 'source-matched exterior rendered; returned to unchanged public Mysore Road pose'),flush=True)
    finally:
        f.close()

def test_royal_meenakshi(browser,base,code,require_3d):
    # A supported building-view deep link observes the architecture while
    # the rider remains on mapped public Bannerghatta Road, not the private mall forecourt.
    f=Fixture(browser,base,code)
    try:
        start='hulimavu-royal-meenakshi-mall'
        f.enter('/play?start='+start+'&building=668612930')
        page=f.page
        page.wait_for_function("""() => {
          const b=document.querySelector('button[aria-label="Find a place"]');
          return (b && !b.disabled) || Array.from(document.querySelectorAll('.ride-overlay h2')).some(e=>e.textContent.includes('WebGL 2 is unavailable'));
        }""",timeout=TIMEOUT)
        if not page.get_by_role('button',name='Find a place').is_enabled():
            assert not require_3d,'Required WebGL ride did not initialize'
            assert page.get_by_text('WebGL 2 is unavailable.',exact=False).is_visible()
            print('Royal Meenakshi: explicit WebGL fallback',flush=True)
            return
        expect(page.get_by_label('Start',exact=True)).to_have_value(start)
        notice=page.get_by_test_id('ride-link-notice')
        if notice.count():
            print('Royal Meenakshi link diagnostic:',notice.inner_text(),flush=True)
        expect(notice).to_have_count(0)
        banner=page.get_by_role('region',name='Building view')
        expect(banner.get_by_role('heading',name="Royal Meenakshi Mall · Bannerghatta Road")).to_be_visible()
        canvas=page.locator('.ride-canvas')
        ride=page.locator('.ride')
        def pose():
            return canvas.evaluate("el=>({x:Number(el.dataset.riderX),z:Number(el.dataset.riderZ),heading:Number(el.dataset.riderHeading),height:Number(el.dataset.riderHeight),surface:el.dataset.rideSurface,crashed:el.dataset.crashed})")
        page.wait_for_function("()=>Number.isFinite(Number(document.querySelector('.ride-canvas')?.dataset.riderZ))&&Number(document.querySelector('.ride-canvas')?.dataset.cityBuildings)>0",timeout=TIMEOUT)
        baseline=os.getenv('AREA_ROYAL_MEENAKSHI_BASELINE')=='1'
        if baseline:
            assert canvas.get_attribute('data-royal-meenakshi') is None
        else:
            expect(canvas).to_have_attribute('data-royal-meenakshi','true',timeout=TIMEOUT)
        start_pose=pose()
        assert abs(start_pose['x']-32.42)<2 and abs(start_pose['z']-10692.63)<2 and abs(start_pose['heading']-.1326)<.05,start_pose
        scope='hulimavu-royal-meenakshi-mall'
        capture=browser.browser_type.name=='chromium' and os.getenv('AREA_CAPTURE_COMPARE')=='1' and os.getenv('AREA_CAPTURE_SCOPE')==scope and os.getenv('RUNNER_TEMP')
        if capture:
            evidence=Path(os.environ['RUNNER_TEMP'])/'area-evidence'
            evidence.mkdir(exist_ok=True)
            tag='before' if baseline else 'after'
            # Use the existing user-selectable Day environment and a wider
            # desktop viewport so the HUD does not cover the entrance elevation.
            # The exact same settings apply to the base and PR; no camera
            # injection, clock mocking or force-position.
            page.set_viewport_size({'width': 1600, 'height': 850})
            page.get_by_role('button',name='Setup').click()
            environment=page.get_by_label('Environment')
            environment.select_option('Day')
            expect(environment).to_have_value('Day')
            page.get_by_role('button',name='Close setup').click()
            expect(banner).to_be_visible()
            assert all(abs(pose()[k]-start_pose[k])<=v for k,v in [('x',.03),('z',.03),('heading',.001),('height',.05)])
            page.wait_for_timeout(1200)
            page.screenshot(path=str(evidence/f'{scope}-{tag}-inspection.png'),animations='disabled')
        page.get_by_role('button',name='Back to the ride').click()
        expect(ride).to_have_attribute('data-return-phase','idle',timeout=TIMEOUT)
        expect(ride).to_have_attribute('data-paused','false')
        page.wait_for_timeout(400)
        returned=pose()
        assert all(abs(returned[k]-start_pose[k])<=v for k,v in [('x',.03),('z',.03),('heading',.001),('height',.05)]),(start_pose,returned)
        assert returned['surface']=='road' and returned['crashed']=='false',returned
        if not baseline:
            page.get_by_role('button',name='Street details',exact=True).click()
            view=page.get_by_role('button',name="View Royal Meenakshi Mall · Bannerghatta Road in the ride")
            expect(view).to_be_visible()
            expect(view.locator('..').get_by_text('Photo-referenced exterior',exact=True)).to_be_visible()
            page.get_by_role('button',name='Close street details').click()
        if capture:
            page.get_by_role('button',name='Setup').click()
            page.get_by_label('Street life').select_option('Off')
            page.get_by_role('button',name='Close setup').click()
            nudge=page.get_by_role('button',name='Not now',exact=True)
            if nudge.is_visible():
                nudge.click()
            page.screenshot(path=str(evidence/f'{scope}-{tag}-start.png'),animations='disabled')
            canvas.focus();page.keyboard.down('w')
            try:
                page.wait_for_function("z=>Number(document.querySelector('.ride-canvas')?.dataset.riderZ)<z-25",arg=returned['z'],timeout=60_000)
            except BrowserTimeout:
                page.screenshot(path=str(evidence/f'{scope}-{tag}-blocked.png'),animations='disabled')
                raise
            finally:
                page.keyboard.up('w')
            end=pose()
            assert end['z']<returned['z']-25 and end['x']>returned['x'] and end['surface']=='road' and end['crashed']=='false',end
            page.screenshot(path=str(evidence/f'{scope}-{tag}-approach.png'),animations='disabled')
            (evidence/f'{scope}-{tag}-poses.json').write_text(json.dumps({'start':start_pose,'returned':returned,'approach':end},indent=2))
        print('Royal Meenakshi: '+('baseline inspection and ride captured' if baseline else 'source-matched exterior rendered; returned to unchanged public Bannerghatta Road pose'),flush=True)
    finally:
        f.close()

def test_narayana_nethralaya(browser,base,code,require_3d):
    # A supported building-view deep link observes the architecture while
    # the rider remains on mapped public Bannerghatta Road, not the private hospital forecourt.
    f=Fixture(browser,base,code)
    try:
        start='hulimavu-narayana-nethralaya'
        f.enter('/play?start='+start+'&building=668612935')
        page=f.page
        page.wait_for_function("""() => {
          const b=document.querySelector('button[aria-label="Find a place"]');
          return (b && !b.disabled) || Array.from(document.querySelectorAll('.ride-overlay h2')).some(e=>e.textContent.includes('WebGL 2 is unavailable'));
        }""",timeout=TIMEOUT)
        if not page.get_by_role('button',name='Find a place').is_enabled():
            assert not require_3d,'Required WebGL ride did not initialize'
            assert page.get_by_text('WebGL 2 is unavailable.',exact=False).is_visible()
            print('Narayana Nethralaya: explicit WebGL fallback',flush=True)
            return
        expect(page.get_by_label('Start',exact=True)).to_have_value(start)
        notice=page.get_by_test_id('ride-link-notice')
        if notice.count():
            print('Narayana Nethralaya link diagnostic:',notice.inner_text(),flush=True)
        expect(notice).to_have_count(0)
        banner=page.get_by_role('region',name='Building view')
        expect(banner.get_by_role('heading',name="Narayana Nethralaya · Billava Bhavana")).to_be_visible()
        canvas=page.locator('.ride-canvas')
        ride=page.locator('.ride')
        def pose():
            return canvas.evaluate("el=>({x:Number(el.dataset.riderX),z:Number(el.dataset.riderZ),heading:Number(el.dataset.riderHeading),height:Number(el.dataset.riderHeight),surface:el.dataset.rideSurface,crashed:el.dataset.crashed})")
        page.wait_for_function("()=>Number.isFinite(Number(document.querySelector('.ride-canvas')?.dataset.riderZ))&&Number(document.querySelector('.ride-canvas')?.dataset.cityBuildings)>0",timeout=TIMEOUT)
        baseline=os.getenv('AREA_NARAYANA_NETHRALAYA_BASELINE')=='1'
        if baseline:
            assert canvas.get_attribute('data-narayana-nethralaya') is None
        else:
            expect(canvas).to_have_attribute('data-narayana-nethralaya','true',timeout=TIMEOUT)
        start_pose=pose()
        assert abs(start_pose['x']-12.81)<2 and abs(start_pose['z']-10775.2)<2 and abs(start_pose['heading']-.2755)<.05,start_pose
        scope='hulimavu-narayana-nethralaya'
        capture=browser.browser_type.name=='chromium' and os.getenv('AREA_CAPTURE_COMPARE')=='1' and os.getenv('AREA_CAPTURE_SCOPE')==scope and os.getenv('RUNNER_TEMP')
        if capture:
            evidence=Path(os.environ['RUNNER_TEMP'])/'area-evidence'
            evidence.mkdir(exist_ok=True)
            tag='before' if baseline else 'after'
            # Use the existing user-selectable Day environment and a wider
            # desktop viewport so the HUD does not cover the entrance elevation.
            # The exact same settings apply to the base and PR; no camera
            # injection, clock mocking or force-position.
            page.set_viewport_size({'width': 1600, 'height': 850})
            page.get_by_role('button',name='Setup').click()
            environment=page.get_by_label('Environment')
            environment.select_option('Day')
            expect(environment).to_have_value('Day')
            page.get_by_role('button',name='Close setup').click()
            expect(banner).to_be_visible()
            assert all(abs(pose()[k]-start_pose[k])<=v for k,v in [('x',.03),('z',.03),('heading',.001),('height',.05)])
            page.wait_for_timeout(1200)
            page.screenshot(path=str(evidence/f'{scope}-{tag}-inspection.png'),animations='disabled')
        page.get_by_role('button',name='Back to the ride').click()
        expect(ride).to_have_attribute('data-return-phase','idle',timeout=TIMEOUT)
        expect(ride).to_have_attribute('data-paused','false')
        page.wait_for_timeout(400)
        returned=pose()
        assert all(abs(returned[k]-start_pose[k])<=v for k,v in [('x',.03),('z',.03),('heading',.001),('height',.05)]),(start_pose,returned)
        assert returned['surface']=='road' and returned['crashed']=='false',returned
        if not baseline:
            page.get_by_role('button',name='Street details',exact=True).click()
            view=page.get_by_role('button',name="View Narayana Nethralaya · Billava Bhavana in the ride")
            expect(view).to_be_visible()
            expect(view.locator('..').get_by_text('Photo-referenced exterior',exact=True)).to_be_visible()
            page.get_by_role('button',name='Close street details').click()
        if capture:
            page.get_by_role('button',name='Setup').click()
            page.get_by_label('Street life').select_option('Off')
            page.get_by_role('button',name='Close setup').click()
            nudge=page.get_by_role('button',name='Not now',exact=True)
            if nudge.is_visible():
                nudge.click()
            page.screenshot(path=str(evidence/f'{scope}-{tag}-start.png'),animations='disabled')
            canvas.focus();page.keyboard.down('w')
            try:
                page.wait_for_function("z=>Number(document.querySelector('.ride-canvas')?.dataset.riderZ)<z-25",arg=returned['z'],timeout=60_000)
            except BrowserTimeout:
                page.screenshot(path=str(evidence/f'{scope}-{tag}-blocked.png'),animations='disabled')
                raise
            finally:
                page.keyboard.up('w')
            end=pose()
            assert end['z']<returned['z']-25 and end['x']>returned['x'] and end['surface']=='road' and end['crashed']=='false',end
            page.screenshot(path=str(evidence/f'{scope}-{tag}-approach.png'),animations='disabled')
            (evidence/f'{scope}-{tag}-poses.json').write_text(json.dumps({'start':start_pose,'returned':returned,'approach':end},indent=2))
        print('Narayana Nethralaya: '+('baseline inspection and ride captured' if baseline else 'source-matched exterior rendered; returned to unchanged public Bannerghatta Road pose'),flush=True)
    finally:
        f.close()

def test_parsec_jayanagar(browser,base,code,require_3d):
    # A supported building-view deep link observes the architecture while
    # the rider remains on mapped public 32nd Cross Road, not the museum courtyard.
    f=Fixture(browser,base,code)
    try:
        start='jayanagar-7th-block-parsec'
        f.enter('/play?start='+start+'&building=347487863')
        page=f.page
        page.wait_for_function("""() => {
          const b=document.querySelector('button[aria-label="Find a place"]');
          return (b && !b.disabled) || Array.from(document.querySelectorAll('.ride-overlay h2')).some(e=>e.textContent.includes('WebGL 2 is unavailable'));
        }""",timeout=TIMEOUT)
        if not page.get_by_role('button',name='Find a place').is_enabled():
            assert not require_3d,'Required WebGL ride did not initialize'
            assert page.get_by_text('WebGL 2 is unavailable.',exact=False).is_visible()
            print('PARSEC Jayanagar: explicit WebGL fallback',flush=True)
            return
        expect(page.get_by_label('Start',exact=True)).to_have_value(start)
        notice=page.get_by_test_id('ride-link-notice')
        if notice.count():
            print('PARSEC Jayanagar link diagnostic:',notice.inner_text(),flush=True)
        expect(notice).to_have_count(0)
        banner=page.get_by_role('region',name='Building view')
        expect(banner.get_by_role('heading',name="PARSEC · Jayanagar")).to_be_visible()
        canvas=page.locator('.ride-canvas')
        ride=page.locator('.ride')
        def pose():
            return canvas.evaluate("el=>({x:Number(el.dataset.riderX),z:Number(el.dataset.riderZ),heading:Number(el.dataset.riderHeading),height:Number(el.dataset.riderHeight),surface:el.dataset.rideSurface,crashed:el.dataset.crashed})")
        page.wait_for_function("()=>Number.isFinite(Number(document.querySelector('.ride-canvas')?.dataset.riderZ))&&Number(document.querySelector('.ride-canvas')?.dataset.cityBuildings)>0",timeout=TIMEOUT)
        baseline=os.getenv('AREA_PARSEC_JAYANAGAR_BASELINE')=='1'
        if baseline:
            assert canvas.get_attribute('data-parsec-jayanagar') is None
        else:
            expect(canvas).to_have_attribute('data-parsec-jayanagar','true',timeout=TIMEOUT)
        start_pose=pose()
        assert abs(start_pose['x']+1640)<2 and abs(start_pose['z']-4928)<2 and abs(start_pose['heading']+1.55257)<.05,start_pose
        scope='jayanagar-7th-block-parsec'
        capture=browser.browser_type.name=='chromium' and os.getenv('AREA_CAPTURE_COMPARE')=='1' and os.getenv('AREA_CAPTURE_SCOPE')==scope and os.getenv('RUNNER_TEMP')
        # Always exercise real moving road pixels on Chromium, including
        # the normal main gate. Artifacts are only written for scoped PRs.
        visual=browser.browser_type.name=='chromium'
        road_baseline=os.getenv('AREA_ROAD_RENDER_BASELINE')=='1'
        if visual:
            evidence=Path(os.environ['RUNNER_TEMP'])/'area-evidence' if capture else None
            if evidence: evidence.mkdir(exist_ok=True)
            tag='before' if baseline or road_baseline else 'after'
            # Use the existing user-selectable Day environment and a wider
            # desktop viewport so the HUD does not cover the entrance elevation.
            # The exact same settings apply to the base and PR; no camera
            # injection, clock mocking or force-position.
            page.set_viewport_size({'width': 1600, 'height': 850})
            page.get_by_role('button',name='Setup').click()
            environment=page.get_by_label('Environment')
            environment.select_option('Day')
            expect(environment).to_have_value('Day')
            page.get_by_role('button',name='Close setup').click()
            expect(banner).to_be_visible()
            assert all(abs(pose()[k]-start_pose[k])<=v for k,v in [('x',.03),('z',.03),('heading',.001),('height',.05)])
            page.wait_for_timeout(1200)
            if evidence: page.screenshot(path=str(evidence/f'{scope}-{tag}-inspection.png'),animations='disabled')
        page.get_by_role('button',name='Back to the ride').click()
        expect(ride).to_have_attribute('data-return-phase','idle',timeout=TIMEOUT)
        expect(ride).to_have_attribute('data-paused','false')
        page.wait_for_timeout(400)
        returned=pose()
        assert all(abs(returned[k]-start_pose[k])<=v for k,v in [('x',.03),('z',.03),('heading',.001),('height',.05)]),(start_pose,returned)
        assert returned['surface']=='road' and returned['crashed']=='false',returned
        if not baseline:
            page.get_by_role('button',name='Street details',exact=True).click()
            view=page.get_by_role('button',name="View PARSEC · Jayanagar in the ride")
            expect(view).to_be_visible()
            expect(view.locator('..').get_by_text('Photo-referenced exterior',exact=True)).to_be_visible()
            page.get_by_role('button',name='Close street details').click()
        if visual:
            page.get_by_role('button',name='Setup').click()
            page.get_by_label('Street life').select_option('Off')
            page.get_by_role('button',name='Close setup').click()
            nudge=page.get_by_role('button',name='Not now',exact=True)
            if nudge.is_visible():
                nudge.click()
            # Observe multiple moving frames and a settled camera on the
            # same mapped corridor. A previous paired capture showed a
            # momentary asphalt gap despite valid road contact (#1554).
            # Record actual positions around each screenshot; do not inject
            # poses or skip the moving screenshot that exposed the gap.
            frames={}
            images={}
            def capture_frame(label):
                before=pose()
                images[label]=page.screenshot(path=str(evidence/f'{scope}-{tag}-{label}.png') if evidence else None,animations='disabled')
                after=pose()
                assert all(p['surface']=='road' and p['crashed']=='false' for p in [before,after]),(before,after)
                frames[label]={'before':before,'after':after}
                if evidence: (evidence/f'{scope}-{tag}-poses.json').write_text(json.dumps({'start':start_pose,'returned':returned,'approach':frames.get('approach',{}).get('before'),'frames':frames},indent=2))
            capture_frame('start')
            canvas.focus();page.keyboard.down('w')
            try:
                page.wait_for_function("x=>Number(document.querySelector('.ride-canvas')?.dataset.riderX)<x-13",arg=returned['x'],timeout=60_000)
                capture_frame('mid-approach')
                page.wait_for_function("x=>Number(document.querySelector('.ride-canvas')?.dataset.riderX)<x-25",arg=returned['x'],timeout=60_000)
            except BrowserTimeout:
                if evidence: page.screenshot(path=str(evidence/f'{scope}-{tag}-blocked.png'),animations='disabled')
                raise
            finally:
                page.keyboard.up('w')
            end=pose()
            assert end['x']<returned['x']-25 and abs(end['z']-returned['z'])<3 and end['surface']=='road' and end['crashed']=='false',end
            capture_frame('approach')
            # A second moving frame can distinguish a transient rendering
            # glitch from a persistent missing strip, without changing controls.
            page.wait_for_timeout(150)
            capture_frame('approach-followup')
            page.get_by_role('button',name='Pause ride',exact=True).click()
            expect(ride).to_have_attribute('data-paused','true')
            page.wait_for_timeout(800)
            capture_frame('settled-approach')
            # No Pillow or colour inference from the canvas state: decode
            # the actual screenshots after the ride and sample a road patch
            # below the motorcycle, plus nearby visible green verge. The
            # controlled Day fixture has clear green-channel separation.
            contrasts={}
            decode_page=browser.new_page()
            try:
              for label,png in images.items():
                contrast=decode_page.evaluate("""async encoded => {
                  const im=new Image();im.src='data:image/png;base64,'+encoded;await im.decode();
                  const c=document.createElement('canvas');c.width=im.width;c.height=im.height;const ctx=c.getContext('2d');ctx.drawImage(im,0,0);
                  const med=(xs,ys)=>{const v=xs.flatMap(x=>ys.map(y=>ctx.getImageData(Math.floor(x*c.width),Math.floor(y*c.height),1,1).data[1])).sort((a,b)=>a-b);return v[Math.floor(v.length/2)];};
                  return med([.16,.18,.20],[.68,.72,.76])-med([.44,.46,.48,.52,.54,.56],[.80,.83,.86]);
                }""",base64.b64encode(png).decode('ascii'))
                contrasts[label]=contrast
            finally:
                decode_page.close()
            print('PARSEC road pixel contrasts (verge minus asphalt):',contrasts,flush=True)
            if evidence: (evidence/f'{scope}-{tag}-poses.json').write_text(json.dumps({'start':start_pose,'returned':returned,'approach':end,'frames':frames,'roadPixelContrasts':contrasts},indent=2))
            # The original regression was reproduced on an unchanged base.
            # Daylight sample contrast was ~50–60 for asphalt vs 0–2
            # when grass covered the road. Check every moving/paused frame.
            assert contrasts['start']>=25,contrasts
            if road_baseline:
                assert any(v<25 for k,v in contrasts.items() if k!='start'),('Original gap not reproduced in this run',contrasts)
            else:
                assert all(v>=25 for v in contrasts.values()),('Road visually disappears despite contact',contrasts)
        print('PARSEC Jayanagar: '+('baseline inspection and ride captured' if baseline else 'source-matched exterior rendered; returned to unchanged public 32nd Cross Road pose'),flush=True)
    finally:
        f.close()

def test_royal_meenakshi_west(browser,base,code,require_3d):
    # A supported building-view deep link observes the architecture while
    # the rider remains on mapped public Bannerghatta Road, not the private mall forecourt.
    f=Fixture(browser,base,code)
    try:
        start='hulimavu-royal-meenakshi-mall-west'
        f.enter('/play?start='+start+'&building=668612930')
        page=f.page
        page.wait_for_function("""() => {
          const b=document.querySelector('button[aria-label="Find a place"]');
          return (b && !b.disabled) || Array.from(document.querySelectorAll('.ride-overlay h2')).some(e=>e.textContent.includes('WebGL 2 is unavailable'));
        }""",timeout=TIMEOUT)
        if not page.get_by_role('button',name='Find a place').is_enabled():
            assert not require_3d,'Required WebGL ride did not initialize'
            assert page.get_by_text('WebGL 2 is unavailable.',exact=False).is_visible()
            print('Royal Meenakshi west: explicit WebGL fallback',flush=True)
            return
        expect(page.get_by_label('Start',exact=True)).to_have_value(start)
        notice=page.get_by_test_id('ride-link-notice')
        if notice.count():
            print('Royal Meenakshi link diagnostic:',notice.inner_text(),flush=True)
        expect(notice).to_have_count(0)
        banner=page.get_by_role('region',name='Building view')
        expect(banner.get_by_role('heading',name="Royal Meenakshi Mall · Bannerghatta Road")).to_be_visible()
        canvas=page.locator('.ride-canvas')
        ride=page.locator('.ride')
        def pose():
            return canvas.evaluate("el=>({x:Number(el.dataset.riderX),z:Number(el.dataset.riderZ),heading:Number(el.dataset.riderHeading),height:Number(el.dataset.riderHeight),surface:el.dataset.rideSurface,crashed:el.dataset.crashed})")
        page.wait_for_function("()=>Number.isFinite(Number(document.querySelector('.ride-canvas')?.dataset.riderZ))&&Number(document.querySelector('.ride-canvas')?.dataset.cityBuildings)>0",timeout=TIMEOUT)
        expect(canvas).to_have_attribute('data-royal-meenakshi','true',timeout=TIMEOUT)
        baseline=os.getenv('AREA_ROYAL_MEENAKSHI_WEST_BASELINE')=='1'
        if baseline:
            assert canvas.get_attribute('data-royal-meenakshi-west') is None
        else:
            expect(canvas).to_have_attribute('data-royal-meenakshi-west','true',timeout=TIMEOUT)
        start_pose=pose()
        assert abs(start_pose['x']-36.53)<2 and abs(start_pose['z']-10661.84)<2 and abs(start_pose['heading']-.1326)<.05,start_pose
        scope='hulimavu-royal-meenakshi-mall-west'
        capture=browser.browser_type.name=='chromium' and os.getenv('AREA_CAPTURE_COMPARE')=='1' and os.getenv('AREA_CAPTURE_SCOPE')==scope and os.getenv('RUNNER_TEMP')
        if capture:
            evidence=Path(os.environ['RUNNER_TEMP'])/'area-evidence'
            evidence.mkdir(exist_ok=True)
            tag='before' if baseline else 'after'
            # Use the existing user-selectable Day environment and a wider
            # desktop viewport so the HUD does not cover the entrance elevation.
            # The exact same settings apply to the base and PR; no camera
            # injection, clock mocking or force-position.
            page.set_viewport_size({'width': 1600, 'height': 850})
            page.get_by_role('button',name='Setup').click()
            environment=page.get_by_label('Environment')
            environment.select_option('Day')
            expect(environment).to_have_value('Day')
            page.get_by_role('button',name='Close setup').click()
            expect(banner).to_be_visible()
            assert all(abs(pose()[k]-start_pose[k])<=v for k,v in [('x',.03),('z',.03),('heading',.001),('height',.05)])
            page.wait_for_timeout(1200)
            page.screenshot(path=str(evidence/f'{scope}-{tag}-inspection.png'),animations='disabled')
        page.get_by_role('button',name='Back to the ride').click()
        expect(ride).to_have_attribute('data-return-phase','idle',timeout=TIMEOUT)
        expect(ride).to_have_attribute('data-paused','false')
        page.wait_for_timeout(400)
        returned=pose()
        assert all(abs(returned[k]-start_pose[k])<=v for k,v in [('x',.03),('z',.03),('heading',.001),('height',.05)]),(start_pose,returned)
        assert returned['surface']=='road' and returned['crashed']=='false',returned
        if not baseline:
            page.get_by_role('button',name='Street details',exact=True).click()
            view=page.get_by_role('button',name="View Royal Meenakshi Mall · Bannerghatta Road in the ride")
            expect(view).to_be_visible()
            expect(view.locator('..').get_by_text('Photo-referenced exterior',exact=True)).to_be_visible()
            page.get_by_role('button',name='Close street details').click()
        if capture:
            page.get_by_role('button',name='Setup').click()
            page.get_by_label('Street life').select_option('Off')
            page.get_by_role('button',name='Close setup').click()
            nudge=page.get_by_role('button',name='Not now',exact=True)
            if nudge.is_visible():
                nudge.click()
            page.screenshot(path=str(evidence/f'{scope}-{tag}-start.png'),animations='disabled')
            canvas.focus();page.keyboard.down('w')
            try:
                page.wait_for_function("z=>Number(document.querySelector('.ride-canvas')?.dataset.riderZ)<z-25",arg=returned['z'],timeout=60_000)
            except BrowserTimeout:
                page.screenshot(path=str(evidence/f'{scope}-{tag}-blocked.png'),animations='disabled')
                raise
            finally:
                page.keyboard.up('w')
            end=pose()
            assert end['z']<returned['z']-25 and end['x']>returned['x'] and end['surface']=='road' and end['crashed']=='false',end
            page.screenshot(path=str(evidence/f'{scope}-{tag}-approach.png'),animations='disabled')
            (evidence/f'{scope}-{tag}-poses.json').write_text(json.dumps({'start':start_pose,'returned':returned,'approach':end},indent=2))
        print('Royal Meenakshi west: '+('baseline inspection and ride captured' if baseline else 'source-matched exterior rendered; returned to unchanged public Bannerghatta Road pose'),flush=True)
    finally:
        f.close()

def test_gopalan_arcade_east(browser,base,code,require_3d):
    # A supported building-view deep link observes the architecture while
    # the rider remains on mapped public Kenchenahalli Main Road, not the private mall forecourt.
    f=Fixture(browser,base,code)
    try:
        start='rajarajeshwari-nagar-gopalan-arcade-east'
        f.enter('/play?start='+start+'&building=632071918')
        page=f.page
        page.wait_for_function("""() => {
          const b=document.querySelector('button[aria-label="Find a place"]');
          return (b && !b.disabled) || Array.from(document.querySelectorAll('.ride-overlay h2')).some(e=>e.textContent.includes('WebGL 2 is unavailable'));
        }""",timeout=TIMEOUT)
        if not page.get_by_role('button',name='Find a place').is_enabled():
            assert not require_3d,'Required WebGL ride did not initialize'
            assert page.get_by_text('WebGL 2 is unavailable.',exact=False).is_visible()
            print('Gopalan Arcade east: explicit WebGL fallback',flush=True)
            return
        expect(page.get_by_label('Start',exact=True)).to_have_value(start)
        notice=page.get_by_test_id('ride-link-notice')
        if notice.count():
            print('Gopalan Arcade link diagnostic:',notice.inner_text(),flush=True)
        expect(notice).to_have_count(0)
        banner=page.get_by_role('region',name='Building view')
        expect(banner.get_by_role('heading',name="Gopalan Arcade Mall · Mysore Road")).to_be_visible()
        canvas=page.locator('.ride-canvas')
        ride=page.locator('.ride')
        def pose():
            return canvas.evaluate("el=>({x:Number(el.dataset.riderX),z:Number(el.dataset.riderZ),heading:Number(el.dataset.riderHeading),height:Number(el.dataset.riderHeight),surface:el.dataset.rideSurface,crashed:el.dataset.crashed})")
        page.wait_for_function("()=>Number.isFinite(Number(document.querySelector('.ride-canvas')?.dataset.riderZ))&&Number(document.querySelector('.ride-canvas')?.dataset.cityBuildings)>0",timeout=TIMEOUT)
        expect(canvas).to_have_attribute('data-gopalan-arcade','true',timeout=TIMEOUT)
        baseline=os.getenv('AREA_GOPALAN_ARCADE_EAST_BASELINE')=='1'
        if baseline:
            assert canvas.get_attribute('data-gopalan-arcade-east') is None
        else:
            expect(canvas).to_have_attribute('data-gopalan-arcade-east','true',timeout=TIMEOUT)
        start_pose=pose()
        assert abs(start_pose['x']+8307.4)<2 and abs(start_pose['z']-4060)<2 and abs(start_pose['heading']-.485)<.05,start_pose
        scope='rajarajeshwari-nagar-gopalan-arcade-east'
        capture=browser.browser_type.name=='chromium' and os.getenv('AREA_CAPTURE_COMPARE')=='1' and os.getenv('AREA_CAPTURE_SCOPE')==scope and os.getenv('RUNNER_TEMP')
        if capture:
            evidence=Path(os.environ['RUNNER_TEMP'])/'area-evidence'
            evidence.mkdir(exist_ok=True)
            tag='before' if baseline else 'after'
            # Use the existing user-selectable Day environment and a wider
            # desktop viewport so the HUD does not cover the entrance elevation.
            # The exact same settings apply to the base and PR; no camera
            # injection, clock mocking or force-position.
            page.set_viewport_size({'width': 1600, 'height': 850})
            page.get_by_role('button',name='Setup').click()
            environment=page.get_by_label('Environment')
            environment.select_option('Day')
            expect(environment).to_have_value('Day')
            page.get_by_role('button',name='Close setup').click()
            expect(banner).to_be_visible()
            assert all(abs(pose()[k]-start_pose[k])<=v for k,v in [('x',.03),('z',.03),('heading',.001),('height',.05)])
            page.wait_for_timeout(1200)
            page.screenshot(path=str(evidence/f'{scope}-{tag}-inspection.png'),animations='disabled')
        page.get_by_role('button',name='Back to the ride').click()
        expect(ride).to_have_attribute('data-return-phase','idle',timeout=TIMEOUT)
        expect(ride).to_have_attribute('data-paused','false')
        page.wait_for_timeout(400)
        returned=pose()
        assert all(abs(returned[k]-start_pose[k])<=v for k,v in [('x',.03),('z',.03),('heading',.001),('height',.05)]),(start_pose,returned)
        assert returned['surface']=='road' and returned['crashed']=='false',returned
        if not baseline:
            page.get_by_role('button',name='Street details',exact=True).click()
            view=page.get_by_role('button',name="View Gopalan Arcade Mall · Mysore Road in the ride")
            expect(view).to_be_visible()
            expect(view.locator('..').get_by_text('Photo-referenced exterior',exact=True)).to_be_visible()
            page.get_by_role('button',name='Close street details').click()
        if capture:
            page.get_by_role('button',name='Setup').click()
            page.get_by_label('Street life').select_option('Off')
            page.get_by_role('button',name='Close setup').click()
            nudge=page.get_by_role('button',name='Not now',exact=True)
            if nudge.is_visible():
                nudge.click()
            page.screenshot(path=str(evidence/f'{scope}-{tag}-start.png'),animations='disabled')
            canvas.focus();page.keyboard.down('w')
            try:
                page.wait_for_function("z=>Number(document.querySelector('.ride-canvas')?.dataset.riderZ)<z-23",arg=returned['z'],timeout=60_000)
            except BrowserTimeout:
                page.screenshot(path=str(evidence/f'{scope}-{tag}-blocked.png'),animations='disabled')
                raise
            finally:
                page.keyboard.up('w')
            end=pose()
            assert end['z']<returned['z']-23 and end['x']>returned['x'] and (end['x']-returned['x'])**2+(end['z']-returned['z'])**2>=625 and end['surface']=='road' and end['crashed']=='false',end
            page.screenshot(path=str(evidence/f'{scope}-{tag}-approach.png'),animations='disabled')
            (evidence/f'{scope}-{tag}-poses.json').write_text(json.dumps({'start':start_pose,'returned':returned,'approach':end},indent=2))
        print('Gopalan Arcade east: '+('baseline inspection and ride captured' if baseline else 'source-matched exterior rendered; returned to unchanged public Kenchenahalli Main Road pose'),flush=True)
    finally:
        f.close()

def test_shantinagar_ttmc(browser,base,code,require_3d):
    # A supported building-view deep link observes the architecture while
    # the rider remains on mapped public BTS Main Road, not the terminal bus bays.
    f=Fixture(browser,base,code)
    try:
        start='shanti-nagar-ttmc-b-block'
        f.enter('/play?start='+start+'&building=1455412266')
        page=f.page
        page.wait_for_function("""() => {
          const b=document.querySelector('button[aria-label="Find a place"]');
          return (b && !b.disabled) || Array.from(document.querySelectorAll('.ride-overlay h2')).some(e=>e.textContent.includes('WebGL 2 is unavailable'));
        }""",timeout=TIMEOUT)
        if not page.get_by_role('button',name='Find a place').is_enabled():
            assert not require_3d,'Required WebGL ride did not initialize'
            assert page.get_by_text('WebGL 2 is unavailable.',exact=False).is_visible()
            print('Shantinagara TTMC B Block: explicit WebGL fallback',flush=True)
            return
        expect(page.get_by_label('Start',exact=True)).to_have_value(start)
        notice=page.get_by_test_id('ride-link-notice')
        if notice.count():
            print('Shantinagara TTMC B Block link diagnostic:',notice.inner_text(),flush=True)
        expect(notice).to_have_count(0)
        banner=page.get_by_role('region',name='Building view')
        expect(banner.get_by_role('heading',name="Shantinagara Bus Station · TTMC B Block")).to_be_visible()
        canvas=page.locator('.ride-canvas')
        ride=page.locator('.ride')
        def pose():
            return canvas.evaluate("el=>({x:Number(el.dataset.riderX),z:Number(el.dataset.riderZ),heading:Number(el.dataset.riderHeading),height:Number(el.dataset.riderHeight),surface:el.dataset.rideSurface,crashed:el.dataset.crashed})")
        page.wait_for_function("()=>Number.isFinite(Number(document.querySelector('.ride-canvas')?.dataset.riderZ))&&Number(document.querySelector('.ride-canvas')?.dataset.cityBuildings)>0",timeout=TIMEOUT)
        baseline=os.getenv('AREA_SHANTINAGAR_TTMC_BASELINE')=='1'
        if baseline:
            assert canvas.get_attribute('data-shantinagar-ttmc') is None
        else:
            expect(canvas).to_have_attribute('data-shantinagar-ttmc','true',timeout=TIMEOUT)
        start_pose=pose()
        assert abs(start_pose['x']+210)<2 and abs(start_pose['z']-1806.26)<2 and abs(start_pose['heading']-2.24)<.05,start_pose
        east_baseline=os.getenv('AREA_SHANTINAGAR_BMTC_EAST_BASELINE')=='1'
        if baseline or east_baseline:
            assert canvas.get_attribute('data-shantinagar-bmtc-east') is None
        else:
            expect(canvas).to_have_attribute('data-shantinagar-bmtc-east','true',timeout=TIMEOUT)
        scope=os.getenv('AREA_CAPTURE_SCOPE')
        capture=browser.browser_type.name=='chromium' and os.getenv('AREA_CAPTURE_COMPARE')=='1' and scope in ('shanti-nagar-ttmc-b-block','shanti-nagar-bmtc-east') and os.getenv('RUNNER_TEMP')
        if capture:
            evidence=Path(os.environ['RUNNER_TEMP'])/'area-evidence'
            evidence.mkdir(exist_ok=True)
            tag='before' if baseline or east_baseline else 'after'
            # Use the existing user-selectable Day environment and a wider
            # desktop viewport so the HUD does not cover the entrance elevation.
            # The exact same settings apply to the base and PR; no camera
            # injection, clock mocking or force-position.
            page.set_viewport_size({'width': 1600, 'height': 850})
            page.get_by_role('button',name='Setup').click()
            environment=page.get_by_label('Environment')
            environment.select_option('Day')
            expect(environment).to_have_value('Day')
            page.get_by_role('button',name='Close setup').click()
            expect(banner).to_be_visible()
            assert all(abs(pose()[k]-start_pose[k])<=v for k,v in [('x',.03),('z',.03),('heading',.001),('height',.05)])
            page.wait_for_timeout(1200)
            page.screenshot(path=str(evidence/f'{scope}-{tag}-inspection.png'),animations='disabled')
        page.get_by_role('button',name='Back to the ride').click()
        expect(ride).to_have_attribute('data-return-phase','idle',timeout=TIMEOUT)
        expect(ride).to_have_attribute('data-paused','false')
        page.wait_for_timeout(400)
        returned=pose()
        assert all(abs(returned[k]-start_pose[k])<=v for k,v in [('x',.03),('z',.03),('heading',.001),('height',.05)]),(start_pose,returned)
        assert returned['surface']=='road' and returned['crashed']=='false',returned
        if not baseline:
            page.get_by_role('button',name='Street details',exact=True).click()
            view=page.get_by_role('button',name="View Shantinagara Bus Station · TTMC B Block in the ride")
            expect(view).to_be_visible()
            expect(view.locator('..').get_by_text('Photo-referenced exterior',exact=True)).to_be_visible()
            page.get_by_role('button',name='Close street details').click()
        if capture:
            page.get_by_role('button',name='Setup').click()
            page.get_by_label('Street life').select_option('Off')
            page.get_by_role('button',name='Close setup').click()
            nudge=page.get_by_role('button',name='Not now',exact=True)
            if nudge.is_visible():
                nudge.click()
            page.screenshot(path=str(evidence/f'{scope}-{tag}-start.png'),animations='disabled')
            canvas.focus();page.keyboard.down('w')
            try:
                page.wait_for_function("p=>{const d=document.querySelector('.ride-canvas')?.dataset;return Math.hypot(Number(d.riderX)-p.x,Number(d.riderZ)-p.z)>=25}",arg=returned,timeout=60_000)
            except BrowserTimeout:
                page.screenshot(path=str(evidence/f'{scope}-{tag}-blocked.png'),animations='disabled')
                raise
            finally:
                page.keyboard.up('w')
            end=pose()
            assert math.hypot(end['x']-returned['x'],end['z']-returned['z'])>=25 and end['z']>returned['z'] and end['x']>returned['x'] and end['surface']=='road' and end['crashed']=='false',end
            page.screenshot(path=str(evidence/f'{scope}-{tag}-approach.png'),animations='disabled')
            (evidence/f'{scope}-{tag}-poses.json').write_text(json.dumps({'start':start_pose,'returned':returned,'approach':end},indent=2))
        print('Shantinagara TTMC B Block: '+('baseline inspection and ride captured' if baseline or east_baseline else 'source-matched B and east C exteriors rendered; returned to unchanged public BTS Main Road pose'),flush=True)
    finally:
        f.close()

def test_shantinagar_bmtc_hq(browser,base,code,require_3d):
    # A supported building-view deep link observes the architecture while
    # the rider remains on mapped public KH Road outside the TTMC complex.
    f=Fixture(browser,base,code)
    try:
        start='shanti-nagar-bmtc-head-office'
        f.enter('/play?start='+start+'&building=1455412267')
        page=f.page
        page.wait_for_function("""() => {
          const b=document.querySelector('button[aria-label="Find a place"]');
          return (b && !b.disabled) || Array.from(document.querySelectorAll('.ride-overlay h2')).some(e=>e.textContent.includes('WebGL 2 is unavailable'));
        }""",timeout=TIMEOUT)
        if not page.get_by_role('button',name='Find a place').is_enabled():
            assert not require_3d,'Required WebGL ride did not initialize'
            assert page.get_by_text('WebGL 2 is unavailable.',exact=False).is_visible()
            print('BMTC Head Office C Block: explicit WebGL fallback',flush=True)
            return
        expect(page.get_by_label('Start',exact=True)).to_have_value(start)
        notice=page.get_by_test_id('ride-link-notice')
        if notice.count():
            print('BMTC Head Office C Block link diagnostic:',notice.inner_text(),flush=True)
        expect(notice).to_have_count(0)
        banner=page.get_by_role('region',name='Building view')
        expect(banner.get_by_role('heading',name="BMTC head office · TTMC C Block")).to_be_visible()
        canvas=page.locator('.ride-canvas')
        ride=page.locator('.ride')
        def pose():
            return canvas.evaluate("el=>({x:Number(el.dataset.riderX),z:Number(el.dataset.riderZ),heading:Number(el.dataset.riderHeading),height:Number(el.dataset.riderHeight),surface:el.dataset.rideSurface,crashed:el.dataset.crashed})")
        page.wait_for_function("()=>Number.isFinite(Number(document.querySelector('.ride-canvas')?.dataset.riderZ))&&Number(document.querySelector('.ride-canvas')?.dataset.cityBuildings)>0",timeout=TIMEOUT)
        baseline=os.getenv('AREA_SHANTINAGAR_BMTC_HQ_BASELINE')=='1'
        if baseline:
            assert canvas.get_attribute('data-shantinagar-bmtc-hq') is None
        else:
            expect(canvas).to_have_attribute('data-shantinagar-bmtc-hq','true',timeout=TIMEOUT)
        start_pose=pose()
        assert abs(start_pose['x']+327.2)<2 and abs(start_pose['z']-1900)<2 and abs(start_pose['heading']-.346)<.05,start_pose
        scope='shanti-nagar-bmtc-head-office'
        capture=browser.browser_type.name=='chromium' and os.getenv('AREA_CAPTURE_COMPARE')=='1' and os.getenv('AREA_CAPTURE_SCOPE')==scope and os.getenv('RUNNER_TEMP')
        if capture:
            evidence=Path(os.environ['RUNNER_TEMP'])/'area-evidence'
            evidence.mkdir(exist_ok=True)
            tag='before' if baseline else 'after'
            # Use the existing user-selectable Day environment and a wider
            # desktop viewport so the HUD does not cover the entrance elevation.
            # The exact same settings apply to the base and PR; no camera
            # injection, clock mocking or force-position.
            page.set_viewport_size({'width': 1600, 'height': 850})
            page.get_by_role('button',name='Setup').click()
            environment=page.get_by_label('Environment')
            environment.select_option('Day')
            expect(environment).to_have_value('Day')
            page.get_by_role('button',name='Close setup').click()
            expect(banner).to_be_visible()
            assert all(abs(pose()[k]-start_pose[k])<=v for k,v in [('x',.03),('z',.03),('heading',.001),('height',.05)])
            page.wait_for_timeout(1200)
            page.screenshot(path=str(evidence/f'{scope}-{tag}-inspection.png'),animations='disabled')
        page.get_by_role('button',name='Back to the ride').click()
        expect(ride).to_have_attribute('data-return-phase','idle',timeout=TIMEOUT)
        expect(ride).to_have_attribute('data-paused','false')
        page.wait_for_timeout(400)
        returned=pose()
        assert all(abs(returned[k]-start_pose[k])<=v for k,v in [('x',.03),('z',.03),('heading',.001),('height',.05)]),(start_pose,returned)
        assert returned['surface']=='road' and returned['crashed']=='false',returned
        if not baseline:
            page.get_by_role('button',name='Street details',exact=True).click()
            view=page.get_by_role('button',name="View BMTC head office · TTMC C Block in the ride")
            expect(view).to_be_visible()
            expect(view.locator('..').get_by_text('Photo-referenced exterior',exact=True)).to_be_visible()
            page.get_by_role('button',name='Close street details').click()
        if capture:
            page.get_by_role('button',name='Setup').click()
            page.get_by_label('Street life').select_option('Off')
            page.get_by_role('button',name='Close setup').click()
            nudge=page.get_by_role('button',name='Not now',exact=True)
            if nudge.is_visible():
                nudge.click()
            page.screenshot(path=str(evidence/f'{scope}-{tag}-start.png'),animations='disabled')
            canvas.focus();page.keyboard.down('w')
            try:
                page.wait_for_function("p=>{const d=document.querySelector('.ride-canvas')?.dataset;return Math.hypot(Number(d.riderX)-p.x,Number(d.riderZ)-p.z)>=25}",arg=returned,timeout=60_000)
            except BrowserTimeout:
                page.screenshot(path=str(evidence/f'{scope}-{tag}-blocked.png'),animations='disabled')
                raise
            finally:
                page.keyboard.up('w')
            end=pose()
            assert math.hypot(end['x']-returned['x'],end['z']-returned['z'])>=25 and end['z']<returned['z'] and end['x']>returned['x'] and end['surface']=='road' and end['crashed']=='false',end
            page.screenshot(path=str(evidence/f'{scope}-{tag}-approach.png'),animations='disabled')
            (evidence/f'{scope}-{tag}-poses.json').write_text(json.dumps({'start':start_pose,'returned':returned,'approach':end},indent=2))
        print('BMTC Head Office C Block: '+('baseline inspection and ride captured' if baseline else 'source-matched exterior rendered; returned to unchanged public KH Road pose'),flush=True)
    finally:
        f.close()

def test_childrens_library(browser,base,code,require_3d):
    # A supported building-view deep link observes the architecture while
    # the rider remains on the mapped service road, never the footway.
    f=Fixture(browser,base,code)
    try:
        start='sampangirama-nagar-childrens-library'
        f.enter('/play?start='+start+'&building=52059624')
        page=f.page
        page.wait_for_function("""() => {
          const b=document.querySelector('button[aria-label="Find a place"]');
          return (b && !b.disabled) || Array.from(document.querySelectorAll('.ride-overlay h2')).some(e=>e.textContent.includes('WebGL 2 is unavailable'));
        }""",timeout=TIMEOUT)
        if not page.get_by_role('button',name='Find a place').is_enabled():
            assert not require_3d,'Required WebGL ride did not initialize'
            assert page.get_by_text('WebGL 2 is unavailable.',exact=False).is_visible()
            print('Children’s Library: explicit WebGL fallback',flush=True)
            return
        expect(page.get_by_label('Start',exact=True)).to_have_value(start)
        notice=page.get_by_test_id('ride-link-notice')
        if notice.count():
            print('Children’s Library link diagnostic:',notice.inner_text(),flush=True)
        expect(notice).to_have_count(0)
        banner=page.get_by_role('region',name='Building view')
        expect(banner.get_by_role('heading',name="Indira Priyadarshini Children's Library")).to_be_visible()
        canvas=page.locator('.ride-canvas')
        ride=page.locator('.ride')
        def pose():
            return canvas.evaluate("el=>({x:Number(el.dataset.riderX),z:Number(el.dataset.riderZ),heading:Number(el.dataset.riderHeading),height:Number(el.dataset.riderHeight),surface:el.dataset.rideSurface,crashed:el.dataset.crashed})")
        page.wait_for_function("()=>Number.isFinite(Number(document.querySelector('.ride-canvas')?.dataset.riderZ))&&Number(document.querySelector('.ride-canvas')?.dataset.cityBuildings)>0",timeout=TIMEOUT)
        baseline=os.getenv('AREA_CHILDRENS_LIBRARY_BASELINE')=='1'
        if baseline:
            assert canvas.get_attribute('data-childrens-library') is None
        else:
            expect(canvas).to_have_attribute('data-childrens-library','true',timeout=TIMEOUT)
        start_pose=pose()
        assert abs(start_pose['x']+483.1)<2 and abs(start_pose['z']+445.24)<2 and abs(start_pose['heading']+.305201)<.05,start_pose
        capture=browser.browser_type.name=='chromium' and os.getenv('AREA_CAPTURE_COMPARE')=='1' and os.getenv('AREA_CAPTURE_SCOPE')=='sampangirama-nagar-childrens-library' and os.getenv('RUNNER_TEMP')
        if capture:
            evidence=Path(os.environ['RUNNER_TEMP'])/'area-evidence'
            evidence.mkdir(exist_ok=True)
            tag='before' if baseline else 'after'
            # Allow the normal inspection camera to settle. No custom scene
            # injection or force-position, and rider pose remains unchanged.
            page.wait_for_timeout(1200)
            page.screenshot(path=str(evidence/f'sampangirama-nagar-childrens-library-{tag}-inspection.png'),animations='disabled')
        page.get_by_role('button',name='Back to the ride').click()
        expect(ride).to_have_attribute('data-return-phase','idle',timeout=TIMEOUT)
        expect(ride).to_have_attribute('data-paused','false')
        page.wait_for_timeout(400)
        returned=pose()
        assert all(abs(returned[k]-start_pose[k])<=v for k,v in [('x',.03),('z',.03),('heading',.001),('height',.05)]),(start_pose,returned)
        assert returned['surface']=='road' and returned['crashed']=='false',returned
        if not baseline:
            page.get_by_role('button',name='Street details',exact=True).click()
            view=page.get_by_role('button',name="View Indira Priyadarshini Children's Library in the ride")
            expect(view).to_be_visible()
            expect(view.locator('..').get_by_text('Photo-referenced exterior',exact=True)).to_be_visible()
            page.get_by_role('button',name='Close street details').click()
        if capture:
            page.get_by_role('button',name='Setup').click()
            page.get_by_label('Street life').select_option('Off')
            page.get_by_role('button',name='Close setup').click()
            nudge=page.get_by_role('button',name='Not now',exact=True)
            if nudge.is_visible():
                nudge.click()
            page.screenshot(path=str(evidence/f'sampangirama-nagar-childrens-library-{tag}-start.png'),animations='disabled')
            canvas.focus();page.keyboard.down('w')
            try:
                page.wait_for_function("z=>Number(document.querySelector('.ride-canvas')?.dataset.riderZ)<z-10",arg=returned['z'],timeout=60_000)
            except BrowserTimeout:
                page.screenshot(path=str(evidence/f'sampangirama-nagar-childrens-library-{tag}-blocked.png'),animations='disabled')
                raise
            finally:
                page.keyboard.up('w')
            end=pose()
            assert end['z']<returned['z']-10 and end['x']<returned['x'] and end['surface']=='road' and end['crashed']=='false',end
            page.screenshot(path=str(evidence/f'sampangirama-nagar-childrens-library-{tag}-approach.png'),animations='disabled')
            (evidence/f'sampangirama-nagar-childrens-library-{tag}-poses.json').write_text(json.dumps({'start':start_pose,'returned':returned,'approach':end},indent=2))
        print('Children’s Library: '+('baseline inspection and ride captured' if baseline else 'mapped architectural model inspected; returned to unchanged mapped service-road pose'),flush=True)
    finally:
        f.close()

def test_cubbon_woodland(browser,base,code,require_3d):
    # A supported building-view deep link observes the architecture while
    # the rider remains on the mapped service road, never the footway.
    f=Fixture(browser,base,code)
    try:
        start='sampangirama-nagar-childrens-library'
        f.enter('/play?start='+start+'&building=52059624')
        page=f.page
        page.wait_for_function("""() => {
          const b=document.querySelector('button[aria-label="Find a place"]');
          return (b && !b.disabled) || Array.from(document.querySelectorAll('.ride-overlay h2')).some(e=>e.textContent.includes('WebGL 2 is unavailable'));
        }""",timeout=TIMEOUT)
        if not page.get_by_role('button',name='Find a place').is_enabled():
            assert not require_3d,'Required WebGL ride did not initialize'
            assert page.get_by_text('WebGL 2 is unavailable.',exact=False).is_visible()
            print('Cubbon Woodland: explicit WebGL fallback',flush=True)
            return
        expect(page.get_by_label('Start',exact=True)).to_have_value(start)
        notice=page.get_by_test_id('ride-link-notice')
        if notice.count():
            print('Children’s Library link diagnostic:',notice.inner_text(),flush=True)
        expect(notice).to_have_count(0)
        banner=page.get_by_role('region',name='Building view')
        expect(banner.get_by_role('heading',name="Indira Priyadarshini Children's Library")).to_be_visible()
        canvas=page.locator('.ride-canvas')
        ride=page.locator('.ride')
        def pose():
            return canvas.evaluate("el=>({x:Number(el.dataset.riderX),z:Number(el.dataset.riderZ),heading:Number(el.dataset.riderHeading),height:Number(el.dataset.riderHeight),surface:el.dataset.rideSurface,crashed:el.dataset.crashed})")
        page.wait_for_function("()=>Number.isFinite(Number(document.querySelector('.ride-canvas')?.dataset.riderZ))&&Number(document.querySelector('.ride-canvas')?.dataset.cityBuildings)>0",timeout=TIMEOUT)
        baseline=os.getenv('AREA_CUBBON_WOODLAND_BASELINE')=='1'
        expect(canvas).to_have_attribute('data-childrens-library','true',timeout=TIMEOUT)
        if baseline:
            assert canvas.get_attribute('data-cubbon-woodland-trees') is None
        else:
            expect(canvas).to_have_attribute('data-cubbon-woodland-trees','68',timeout=TIMEOUT)
        start_pose=pose()
        assert abs(start_pose['x']+483.1)<2 and abs(start_pose['z']+445.24)<2 and abs(start_pose['heading']+.305201)<.05,start_pose
        capture=browser.browser_type.name=='chromium' and os.getenv('AREA_CAPTURE_COMPARE')=='1' and os.getenv('AREA_CAPTURE_SCOPE')=='sampangirama-nagar-woodland' and os.getenv('RUNNER_TEMP')
        if capture:
            evidence=Path(os.environ['RUNNER_TEMP'])/'area-evidence'
            evidence.mkdir(exist_ok=True)
            tag='before' if baseline else 'after'
            # Allow the normal inspection camera to settle. No custom scene
            # injection or force-position, and rider pose remains unchanged.
            page.wait_for_timeout(1200)
            page.screenshot(path=str(evidence/f'sampangirama-nagar-woodland-{tag}-inspection.png'),animations='disabled')
        page.get_by_role('button',name='Back to the ride').click()
        expect(ride).to_have_attribute('data-return-phase','idle',timeout=TIMEOUT)
        expect(ride).to_have_attribute('data-paused','false')
        page.wait_for_timeout(400)
        returned=pose()
        assert all(abs(returned[k]-start_pose[k])<=v for k,v in [('x',.03),('z',.03),('heading',.001),('height',.05)]),(start_pose,returned)
        assert returned['surface']=='road' and returned['crashed']=='false',returned
        if capture:
            page.get_by_role('button',name='Setup').click()
            page.get_by_label('Street life').select_option('Off')
            page.get_by_role('button',name='Close setup').click()
            nudge=page.get_by_role('button',name='Not now',exact=True)
            if nudge.is_visible():
                nudge.click()
            page.screenshot(path=str(evidence/f'sampangirama-nagar-woodland-{tag}-start.png'),animations='disabled')
            canvas.focus();page.keyboard.down('w')
            try:
                page.wait_for_function("z=>Number(document.querySelector('.ride-canvas')?.dataset.riderZ)<z-10",arg=returned['z'],timeout=60_000)
            except BrowserTimeout:
                page.screenshot(path=str(evidence/f'sampangirama-nagar-woodland-{tag}-blocked.png'),animations='disabled')
                raise
            finally:
                page.keyboard.up('w')
            end=pose()
            assert end['z']<returned['z']-10 and end['x']<returned['x'] and end['surface']=='road' and end['crashed']=='false',end
            page.screenshot(path=str(evidence/f'sampangirama-nagar-woodland-{tag}-approach.png'),animations='disabled')
            (evidence/f'sampangirama-nagar-woodland-{tag}-poses.json').write_text(json.dumps({'start':start_pose,'returned':returned,'approach':end},indent=2))
        print('Cubbon Woodland: '+('baseline inspection and ride captured' if baseline else '68 representative crowns streamed inside two mapped woodland parcels; unchanged service-road pose'),flush=True)
    finally:
        f.close()

def test_national_flag_park(browser,base,code,require_3d):
    # This is the public eastbound State Bank Road approach, not a relocated rider or
    # a pedestrian path. The render-only civic fixtures must stream in.
    f=Fixture(browser,base,code)
    try:
        f.enter('/play?start=shanthala-nagar-national-flag-park')
        page=f.page
        if not ride_ready(page,require_3d):
            print('National Flag Park: explicit WebGL fallback (no 3D pass)',flush=True)
            return
        expect(page.get_by_label('Start',exact=True)).to_have_value('shanthala-nagar-national-flag-park')
        expect(page.get_by_test_id('ride-link-notice')).to_have_count(0)
        canvas=page.locator('.ride-canvas')
        def pose():
            return canvas.evaluate("el=>({x:Number(el.dataset.riderX),z:Number(el.dataset.riderZ),heading:Number(el.dataset.riderHeading),surface:el.dataset.rideSurface,crashed:el.dataset.crashed})")
        page.wait_for_function("()=>Number.isFinite(Number(document.querySelector('.ride-canvas')?.dataset.riderZ))")
        start_pose=pose()
        assert abs(start_pose['z']+167)<2 and abs(start_pose['x']-666)<2 and abs(start_pose['heading']-1.61128410396)<.05, start_pose
        baseline=os.getenv('AREA_NATIONAL_FLAG_PARK_BASELINE')=='1'
        if baseline:
            assert canvas.get_attribute('data-national-flag-fountains') is None
            assert canvas.get_attribute('data-national-flag-masts') is None
        else:
            expect(canvas).to_have_attribute('data-national-flag-fountains','1',timeout=TIMEOUT)
            expect(canvas).to_have_attribute('data-national-flag-masts','1',timeout=TIMEOUT)
        if browser.browser_type.name=='chromium' and os.getenv('AREA_CAPTURE_COMPARE')=='1' and os.getenv('AREA_CAPTURE_SCOPE')=='shanthala-nagar-national-flag-park' and os.getenv('RUNNER_TEMP'):
            evidence=Path(os.environ['RUNNER_TEMP'])/'area-evidence'
            evidence.mkdir(exist_ok=True)
            tag='before' if baseline else 'after'
            page.get_by_role('button',name='Setup').click()
            page.get_by_label('Street life').select_option('Off')
            page.get_by_role('button',name='Close setup').click()
            page.wait_for_function("()=>Number(document.querySelector('.ride-canvas')?.dataset.cityBuildings)>0",timeout=TIMEOUT)
            nudge=page.get_by_role('button',name='Not now',exact=True)
            if nudge.is_visible():
                nudge.click()
            page.screenshot(path=str(evidence/f'shanthala-nagar-national-flag-park-{tag}-start.png'),animations='disabled')
            start_pose=pose()
            # Actual rider input on the existing eastbound State Bank Road
            # approach; no teleport, forced scene state or production calls.
            canvas.focus();page.keyboard.down('w')
            try:
                page.wait_for_function("x=>Number(document.querySelector('.ride-canvas')?.dataset.riderX)>x+25",arg=start_pose['x'],timeout=60_000)
            except BrowserTimeout:
                page.screenshot(path=str(evidence/f'shanthala-nagar-national-flag-park-{tag}-blocked.png'),animations='disabled')
                print('National Flag Park approach timeout:',start_pose,pose(),flush=True)
                raise
            finally:
                page.keyboard.up('w')
            end_pose=pose()
            assert end_pose['x']>start_pose['x']+25 and end_pose['z']>start_pose['z'] and end_pose['surface']=='road' and end_pose['crashed']=='false',end_pose
            if nudge.is_visible():
                nudge.click()
            page.screenshot(path=str(evidence/f'shanthala-nagar-national-flag-park-{tag}-approach.png'),animations='disabled')
            (evidence/f'shanthala-nagar-national-flag-park-{tag}-poses.json').write_text(json.dumps({'start':start_pose,'approach':end_pose},indent=2))
        print('National Flag Park: '+('baseline ride captured' if baseline else 'civic fountain and mast streamed from the existing public road start'),flush=True)
    finally:
        f.close()


def test_st_patrick_church(browser,base,code,require_3d):
    # This is the mapped permissive church court, not a relocated rider or
    # a pedestrian path. The render-only source model must stream in.
    f=Fixture(browser,base,code)
    try:
        f.enter('/play?start=ashok-nagar-st-patricks-church')
        page=f.page
        if not ride_ready(page,require_3d):
            print('St Patrick church facade: explicit WebGL fallback (no 3D pass)',flush=True)
            return
        expect(page.get_by_label('Start',exact=True)).to_have_value('ashok-nagar-st-patricks-church')
        expect(page.get_by_test_id('ride-link-notice')).to_have_count(0)
        canvas=page.locator('.ride-canvas')
        def pose():
            return canvas.evaluate("el=>({x:Number(el.dataset.riderX),z:Number(el.dataset.riderZ),heading:Number(el.dataset.riderHeading),surface:el.dataset.rideSurface,crashed:el.dataset.crashed})")
        page.wait_for_function("()=>Number.isFinite(Number(document.querySelector('.ride-canvas')?.dataset.riderZ))")
        start_pose=pose()
        assert abs(start_pose['z']-141.8)<2 and abs(start_pose['x']-1233.5)<2 and abs(start_pose['heading']+2.7513573)<.05, start_pose
        baseline=os.getenv('AREA_CHURCH_BASELINE')=='1'
        if baseline:
            assert canvas.get_attribute('data-st-patrick-church-facade') is None
        else:
            expect(canvas).to_have_attribute('data-st-patrick-church-facade','true',timeout=TIMEOUT)
        if browser.browser_type.name=='chromium' and os.getenv('AREA_CAPTURE_COMPARE')=='1' and os.getenv('AREA_CAPTURE_SCOPE')=='ashok-nagar-church' and os.getenv('RUNNER_TEMP'):
            evidence=Path(os.environ['RUNNER_TEMP'])/'area-evidence'
            evidence.mkdir(exist_ok=True)
            tag='before' if baseline else 'after'
            page.get_by_role('button',name='Setup').click()
            page.get_by_label('Street life').select_option('Off')
            page.get_by_role('button',name='Close setup').click()
            page.wait_for_function("()=>Number(document.querySelector('.ride-canvas')?.dataset.cityBuildings)>0",timeout=TIMEOUT)
            nudge=page.get_by_role('button',name='Not now',exact=True)
            if nudge.is_visible():
                nudge.click()
            page.screenshot(path=str(evidence/f'ashok-nagar-st-patricks-church-{tag}-start.png'),animations='disabled')
            # Existing chase and overhead camera modes give additional
            # context for the tall twin towers, without free-camera hacks.
            camera=page.get_by_role('button',name='Camera:',exact=False)
            camera.click()
            expect(camera).to_contain_text('Map view',timeout=TIMEOUT)
            page.evaluate("()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))")
            page.screenshot(path=str(evidence/f'ashok-nagar-st-patricks-church-{tag}-map.png'),animations='disabled')
            camera.click()
            expect(camera).to_contain_text('Chase',timeout=TIMEOUT)
            page.evaluate("()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))")
            page.screenshot(path=str(evidence/f'ashok-nagar-st-patricks-church-{tag}-chase.png'),animations='disabled')
            camera.click()
            expect(camera).to_contain_text('Rider',timeout=TIMEOUT)
            page.evaluate("()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))")
            start_pose=pose()
            # Actual rider input on the existing one-way permissive court driveway
            # approach; no teleport, forced scene state or production calls.
            canvas.focus();page.keyboard.down('w')
            try:
                page.wait_for_function("z=>Number(document.querySelector('.ride-canvas')?.dataset.riderZ)>z+2.5",arg=start_pose['z'],timeout=60_000)
            except BrowserTimeout:
                page.screenshot(path=str(evidence/f'ashok-nagar-st-patricks-church-{tag}-blocked.png'),animations='disabled')
                print('St Patrick church approach timeout:',start_pose,pose(),flush=True)
                raise
            finally:
                page.keyboard.up('w')
            end_pose=pose()
            assert end_pose['z']>start_pose['z']+2.5 and end_pose['x']<start_pose['x'] and end_pose['surface']=='road' and end_pose['crashed']=='false',end_pose
            if nudge.is_visible():
                nudge.click()
            page.screenshot(path=str(evidence/f'ashok-nagar-st-patricks-church-{tag}-approach.png'),animations='disabled')
            (evidence/f'ashok-nagar-st-patricks-church-{tag}-poses.json').write_text(json.dumps({'start':start_pose,'approach':end_pose},indent=2))
        print('St Patrick church facade: '+('baseline ride captured' if baseline else 'sourced street elevation streamed from the existing permissive court drive'),flush=True)
    finally:
        f.close()


def test_ride_deep_links(browser,base,code,require_3d):
    # Old canonical-looking start and untrusted building parameter. The
    # notice must identify the actual safe default, not echo either input.
    f=Fixture(browser,base,code)
    try:
        f.enter('/play?start=grade-999999900&building='+quote('<svg/onload=alert(1)>',safe=''))
        page=f.page
        if not ride_ready(page,require_3d):
            print('ride deep links: explicit WebGL fallback (no 3D pass)',flush=True)
            return
        notice=page.get_by_test_id('ride-link-notice')
        expect(notice).to_contain_text('Linked start and building view are unavailable.')
        expect(notice).to_contain_text('Your ride started at Vidhana Soudha.')
        assert '999999900' not in notice.inner_text() and '<svg' not in notice.inner_text()
        expect(page.get_by_label('Start',exact=True)).to_have_value('vidhana')
        expect(notice.get_by_role('link',name='Explore buildings')).to_have_attribute('href','/buildings')
        # Use the actual notice action and trigger re-entry while the chosen
        # valid destination is priming. The URL must use only that canonical ID.
        def whitefield_fault(url,status):
            tile=parse_qs(url.query).get('tile',[''])[0]
            return status if url.path=='/api/ride-city' and re.match(r'^2[789]_',tile) else None
        f.fault=lambda url:whitefield_fault(url,401)
        notice.get_by_role('button',name='Find another place').click()
        picker=page.get_by_role('dialog',name='Find a place')
        expect(picker).to_be_visible()
        field=picker.get_by_label('Search locations')
        field.fill('whitefield')
        field.press('Enter')
        renewal=page.get_by_role('alertdialog',name='Ride access expired')
        expect(renewal).to_be_visible(timeout=TIMEOUT)
        link=renewal.get_by_role('link',name='Re-enter passcode')
        target=parse_qs(urlsplit(link.get_attribute('href')).query)['next'][0]
        assert target=='/play?start=whitefield',target
        f.fault=None
        link.click()
        f.submit()
        assert ride_ready(page,require_3d)
        expect(page.get_by_label('Start',exact=True)).to_have_value('whitefield')
        expect(page.get_by_test_id('ride-link-notice')).to_have_count(0)
        print('ride deep links: stale start and invalid building show safe default, Find a place and canonical re-entry work',flush=True)
    finally:
        f.close()

    # Valid requested start that cannot be loaded may fall back only when the
    # default area successfully primes, and the user's location is disclosed.
    f=Fixture(browser,base,code)
    try:
        f.fault=lambda url:whitefield_fault(url,503)
        f.enter('/play?start=whitefield')
        assert ride_ready(f.page,require_3d)
        notice=f.page.get_by_test_id('ride-link-notice')
        expect(notice).to_contain_text('Linked start could not load.')
        expect(notice).to_contain_text('Your ride started at Vidhana Soudha.')
        expect(f.page.get_by_label('Start',exact=True)).to_have_value('vidhana')
        notice.get_by_role('button',name='Dismiss link notice').click()
        expect(notice).to_have_count(0)
        print('ride deep links: unavailable known start uses independently primed default with explicit notice',flush=True)
    finally:
        f.close()

    f=Fixture(browser,base,code)
    try:
        f.enter('/play?building=999999900')
        assert ride_ready(f.page,require_3d)
        expect(f.page.get_by_test_id('ride-link-notice')).to_contain_text('Linked building view is unavailable. Your ride started at Vidhana Soudha.')
        expect(f.page.get_by_label('Start',exact=True)).to_have_value('vidhana')
        expect(f.page.get_by_role('region',name='Building view')).to_have_count(0)
        print('ride deep links: unknown building alone stays in normal ride with feedback',flush=True)
    finally:
        f.close()

    f=Fixture(browser,base,code)
    try:
        # The existing camera smoke would exit the building banner, so
        # observe the actual deep-linked view directly before using controls.
        grade='grade-172895661-alternate-1'
        f.enter('/play?start='+grade+'&building=5284317')
        page=f.page
        expect(page.get_by_role('button',name='Find a place')).to_be_enabled(timeout=TIMEOUT)
        expect(page.get_by_label('Start',exact=True)).to_have_value(grade)
        expect(page.get_by_role('region',name='Building view').get_by_role('heading',name='Vidhana Soudha')).to_be_visible(timeout=TIMEOUT)
        expect(page.get_by_test_id('ride-link-notice')).to_have_count(0)
        print('ride deep links: exact alternate grade and valid building view remain intact',flush=True)
    finally:
        f.close()


def test_ride_return(browser,base,code,require_3d):
    # Real Whitefield to the central Vidhana Soudha inspection. In the cold
    # case only the disposable fixture's initial local building tile is
    # enlarged with distant, off-camera buildings to exceed the existing
    # CPU warm-cache weight budget (without changing the production cache).
    for cold in (False,True):
        f=Fixture(browser,base,code)
        requests={'tile':0,'fail':False,'delay':False}
        try:
            if cold:
                def building_tile(route):
                    requests['tile']+=1
                    if requests['fail']:
                        time.sleep(.7)
                        route.fulfill(status=503,body='Disposable cold return failure')
                        return
                    res=route.fetch()
                    if requests['tile']==1:
                        payload=res.json()
                        assert payload['id']=='14_-2'
                        ring=[[17970,-2390],[17971,-2390],[17971,-2391],[17970,-2391],[17970,-2390]]
                        # 20k small far-corner footprints cost >15MB in the
                        # existing conservative retained-geometry budget.
                        payload['buildings'] += [{'id':9000000000+i,'type':'way','h':2,'basis':'estimated','rings':[ring]} for i in range(20000)]
                        assert len(payload['buildings'])<25000
                        route.fulfill(response=res,json=payload)
                    else:
                        if requests['delay']:time.sleep(.7)
                        route.fulfill(response=res)
                f.context.route('**/api/buildings?tile=14_-2',building_tile)
            f.enter('/play?start=whitefield&benchmark=1')
            page=f.page
            if not ride_ready(page,require_3d):
                print('ride return: explicit WebGL fallback (no 3D pass)',flush=True)
                return
            canvas=page.locator('.ride-canvas')
            ride=page.locator('.ride')
            page.wait_for_function("""() => {
              const d=document.querySelector('.ride-canvas').dataset;
              return Number(d.riderX)>16000 && Number(d.cityRoadTiles)>0 && Number(d.cityBuildings)>0;
            }""",timeout=TIMEOUT)
            pose=lambda:canvas.evaluate("(c)=>[c.dataset.riderX,c.dataset.riderZ,c.dataset.riderHeight,c.dataset.riderHeading]")
            page.get_by_role('button',name='Street details',exact=True).click()
            page.get_by_role('button',name=re.compile(r'View .*Vidhana Soudha.* in the ride',re.I)).click()
            expect(page.get_by_role('region',name='Building view')).to_be_visible()
            before=pose()
            page.wait_for_function("""()=> {
              const b=window.__namooruRideBenchmark.snapshot().counters;
              return b['street.evicted']>0&&b['buildings.evicted']>0;
            }""",timeout=TIMEOUT)
            assert pose()==before
            if cold: requests['fail']=True
            page.get_by_role('button',name='Back to the ride').click()
            if cold:
                page.keyboard.down('w')
                expect(ride).to_have_attribute('data-return-phase','failed',timeout=TIMEOUT)
                expect(ride).to_have_attribute('data-paused','true')
                assert pose()==before,'failed re-prime changed the rider position/grade/heading'
                assert requests['tile']>=2,'required building tile was not re-requested'
                requests['fail']=False;requests['delay']=True
                page.keyboard.up('w')
                page.get_by_role('button',name='Retry return').click()
                page.keyboard.down('w')
            expect(ride).to_have_attribute('data-return-phase','idle',timeout=TIMEOUT)
            expect(ride).to_have_attribute('data-paused','false')
            page.wait_for_timeout(400)
            after=pose()
            assert all(abs(float(a)-float(b))<=tol for a,b,tol in zip(before,after,[.03,.03,.05,.001])),'return consumed stale throttle or altered the rider pose'
            page.keyboard.up('w')
            if cold:
                assert requests['tile']>=3,'explicit retry did not fetch the cold tile'
            else:
                counters=page.evaluate("window.__namooruRideBenchmark.snapshot().counters")
                assert counters.get('street.warmHits',0)>0,'warm rider street was not restored'
            page.keyboard.down('w')
            page.wait_for_function("()=>window.__namooruRideBenchmark.snapshot().gauges['ride.inputThrottle']?.last===1",timeout=TIMEOUT)
            page.keyboard.up('w')
            print('ride return: real Whitefield inspection; '+('cold tile failure, explicit retry' if cold else 'warm tile restoration')+'; position, height, heading and input preserved',flush=True)
            if not cold:
                # Explicit start selection from inspection must retain normal relocation.
                page.get_by_role('button',name='Street details',exact=True).click()
                page.get_by_role('button',name=re.compile(r'View .*Vidhana Soudha.* in the ride',re.I)).click()
                expect(page.get_by_role('region',name='Building view')).to_be_visible()
                page.get_by_label('Start',exact=True).select_option('egl-bmtc')
                page.wait_for_function("()=>{const d=document.querySelector('.ride-canvas').dataset;return Math.abs(Number(d.riderX)-4880.45)<80&&Math.abs(Number(d.riderZ)-2269.99)<80}",timeout=TIMEOUT)
                expect(ride).to_have_attribute('data-return-phase','idle',timeout=TIMEOUT)
                expect(ride).to_have_attribute('data-paused','false')
                print('ride return: explicit new start from inspection preserved',flush=True)

        finally:
            f.close()


def test_weather_freshness(browser,base,code,require_3d):
    f=Fixture(browser,base,code)
    try:
        # Only the isolated weather API returns synthetic samples. No provider
        # call or device geolocation. Advance the two clocks used by the client
        # without advancing physics steps or waiting for real 45-minute ages.
        f.context.add_init_script("""
            const wall=Date.now.bind(Date),mono=performance.now.bind(performance);
            window.weatherClock={offset:0};
            Date.now=()=>wall()+window.weatherClock.offset;
            Object.defineProperty(performance,'now',{value:()=>mono()+window.weatherClock.offset});
        """)
        offset=0
        mode={'status':200,'wet':True}
        cells=[]
        def response(url):
            query=parse_qs(url.query)
            assert set(query)=={'cell'} and len(query['cell'])==1
            cell=query['cell'][0]
            assert re.fullmatch(r'-?[0-8]_-?[0-8]',cell)
            cells.append(cell)
            if mode['status']!=200:
                return mode['status'],{'error':'fixture unavailable'}
            wet=mode['wet']
            return 200,{'cellId':cell,'observedAt':datetime.fromtimestamp(time.time()+offset/1000,timezone.utc).isoformat(),
                        'intervalSeconds':900,'temperatureC':23,'cloudCoverPct':90 if wet else 0,
                        'precipitationMm':1 if wet else 0,'rainMm':1 if wet else 0,'weatherCode':61 if wet else 0,
                        'windKph':6,'windDirectionDeg':90,'relativeHumidityPct':80,'visibilityM':10000,
                        'condition':'rain' if wet else 'clear','isWet':wet,'isFoggy':False,'source':'Open-Meteo','stale':False}
        f.weather_response=response
        f.enter('/play')
        if not ride_ready(f.page,require_3d):
            print('ride weather: explicit WebGL fallback (no 3D pass)',flush=True)
            return
        page=f.page
        canvas=page.locator('.ride-canvas')
        label=page.locator('.sector-tag small')
        def advance(ms):
            nonlocal offset
            offset+=ms
            page.evaluate('(v)=>window.weatherClock.offset=v',offset)
        def state(freshness,condition,grip):
            expect(canvas).to_have_attribute('data-weather-freshness',freshness,timeout=TIMEOUT)
            expect(canvas).to_have_attribute('data-weather-condition',condition,timeout=TIMEOUT)
            expect(canvas).to_have_attribute('data-weather-grip',str(grip),timeout=TIMEOUT)
            print(f'ride weather: {freshness} {condition}, grip {grip}',flush=True)
        state('fresh','rain',.71)
        expect(label).to_contain_text('rain')
        original_cell=cells[-1]
        mode['status']=503;advance(601_000)
        state('stale','rain',.71)
        expect(label).to_contain_text('stale estimate')
        assert cells[-1]==original_cell
        mode['status']=429
        count=len(cells);advance(36*60_000)
        state('unavailable','unavailable',1)
        deadline=time.monotonic()+TIMEOUT/1000
        while len(cells)==count and time.monotonic()<deadline:
            page.wait_for_timeout(100)
        assert len(cells)>count, 'expired sample did not refresh'
        page.wait_for_timeout(750) # the error body is intentionally aborted; do not await it
        expect(label).to_contain_text('weather unavailable')
        assert canvas.get_attribute('data-solar-phase') in ('day','night','twilight')
        mode.update(status=200,wet=False);advance(61_000)
        state('fresh','clear',1)
        expect(label).not_to_contain_text('stale')
        # Manual modes own the conditions independently of stale/live samples
        # and suppress requests until Live is chosen again.
        page.get_by_role('button',name='Setup').click()
        environment=page.get_by_label('Environment')
        environment.select_option('Wet');state('manual','rain',.71)
        count=len(cells);advance(11*60_000)
        page.wait_for_timeout(500)
        assert len(cells)==count
        environment.select_option('Night');state('manual','unavailable',1)
        environment.select_option('Day');state('manual','unavailable',1)
        environment.select_option('Live');state('fresh','clear',1)
        page.get_by_role('button',name='Close setup').click()
        page.get_by_label('Start',exact=True).select_option('egl-bmtc')
        expect(page.get_by_label('Start',exact=True)).to_have_value('egl-bmtc',timeout=TIMEOUT)
        page.wait_for_function("""()=>{const c=document.querySelector('.ride-canvas').dataset;
            return Math.abs(Number(c.riderX)-4880.45)<80&&Math.abs(Number(c.riderZ)-2269.99)<80}""",timeout=TIMEOUT)
        # Cell transition's 1.3s settle interval still uses the monotonic clock.
        target='1_1'
        deadline=time.monotonic()+TIMEOUT/1000
        while (not cells or cells[-1]!=target) and time.monotonic()<deadline:
            page.wait_for_timeout(100)
        assert cells[-1]==target and original_cell!=target
        state('fresh','clear',1)
        mode['status']=401;advance(601_000)
        renewal=page.get_by_role('alertdialog',name='Ride access expired')
        renewal.wait_for(timeout=TIMEOUT)
        link=renewal.get_by_role('link',name='Re-enter passcode')
        next_url=parse_qs(urlsplit(link.get_attribute('href')).query)['next'][0]
        assert parse_qs(urlsplit(next_url).query)['start']==['egl-bmtc']
        count=len(cells);advance(601_000);page.wait_for_timeout(500)
        assert len(cells)==count
        print('ride weather: rain, stale 503, expired 429, dry recovery, manual modes, new cell and 401 renewal',flush=True)
    finally:
        f.close()


def test_bmtc_recovery(browser,base,code,require_3d):
    f=Fixture(browser,base,code)
    try:
        f.fault=lambda u:503 if u.path=='/ride/bmtc.json' else None
        f.enter('/play?start=egl-bmtc')
        if not ride_ready(f.page,require_3d):
            print('BMTC: explicit WebGL fallback (no 3D pass)',flush=True)
            return
        canvas=f.page.locator('.ride-canvas')
        expect(canvas).to_have_attribute('data-city-bus-data','retrying',timeout=TIMEOUT)
        notice=f.page.get_by_text('Bus stops unavailable · retrying',exact=True)
        expect(notice).to_be_visible()
        expect(canvas).to_have_attribute('data-city-bus-stops','0')
        hud=f.page.get_by_test_id('ride-area-name')
        expect(hud).to_have_text('Embassy Golf Links',timeout=TIMEOUT)
        expect(hud).to_have_attribute('data-area-source','bus-stop')
        f.page.wait_for_function("()=>Number(document.querySelector('.ride-canvas').dataset.cityVehicles)>0")
        prior=f.counts.get('/ride/bmtc.json',0)
        assert prior>=1
        f.fault=None
        expect(canvas).to_have_attribute('data-city-bus-data','ready',timeout=TIMEOUT)
        expect(canvas).to_have_attribute('data-city-bus-stops','3',timeout=TIMEOUT)
        expect(canvas).to_have_attribute('data-city-bus-shelters','3',timeout=TIMEOUT)
        expect(notice).to_be_hidden()
        recovered=f.counts['/ride/bmtc.json']
        assert recovered>prior
        # Shelters are static mapped assets and remain present when simulated
        # moving street life is switched off; toggling it never refetches.
        f.page.get_by_role('button',name='Setup').click()
        f.page.get_by_label('Street life').select_option('Off')
        f.page.get_by_role('button',name='Close setup').click()
        expect(canvas).to_have_attribute('data-city-vehicles','0',timeout=TIMEOUT)
        expect(canvas).to_have_attribute('data-city-bus-shelters','3')
        expect(hud).to_have_text('Embassy Golf Links')
        f.page.get_by_role('button',name='Setup').click()
        f.page.get_by_label('Street life').select_option('On')
        f.page.get_by_role('button',name='Close setup').click()
        f.page.wait_for_function("()=>Number(document.querySelector('.ride-canvas').dataset.cityVehicles)>0")
        f.page.get_by_label('Start',exact=True).select_option('hudson-bmtc')
        expect(f.page.get_by_label('Start',exact=True)).to_have_value('hudson-bmtc',timeout=TIMEOUT)
        f.page.wait_for_function("""()=>{const d=document.querySelector('.ride-canvas').dataset;
            return Math.abs(Number(d.riderX)+334.3634)<50&&Math.abs(Number(d.riderZ)-390.8258)<50
              &&Number(d.cityBusBerths)>0}""",timeout=TIMEOUT)
        expect(hud).to_have_text('Hudson Circle',timeout=TIMEOUT)
        expect(hud).to_have_attribute('data-area-source','bus-stop')
        assert f.counts['/ride/bmtc.json']==recovered
        print('BMTC: 503 preserves traffic, real EGL shelters and Hudson berths recover without reload',flush=True)
    finally:
        f.close()
    # A protected asset 401 is not an ordinary outage; it must stop the
    # ride and take the existing explicit renewal path instead of retrying.
    f=Fixture(browser,base,code)
    try:
        f.fault=lambda u:401 if u.path=='/ride/bmtc.json' else None
        f.enter('/play?start=egl-bmtc')
        renewal=f.page.get_by_role('alertdialog',name='Ride access expired')
        renewal.wait_for(timeout=TIMEOUT)
        link=renewal.get_by_role('link',name='Re-enter passcode')
        target=parse_qs(urlsplit(link.get_attribute('href')).query)['next'][0]
        assert parse_qs(urlsplit(target).query)['start']==['egl-bmtc']
        before=f.counts['/ride/bmtc.json']
        f.page.wait_for_timeout(2400)
        assert f.counts['/ride/bmtc.json']==before==1
        print('BMTC: protected 401 stops retries and preserves renewal destination',flush=True)
    finally:
        f.close()


def test_ride_horn(browser,base,code,require_3d):
    # Chromium exercises real Web Audio with a disposable test-only graph probe.
    # The probe observes parameters, not recorded audio, and stays out of prod.
    if not require_3d:
        print('ride horn: Chromium real audio-graph case only',flush=True)
        return
    f=Fixture(browser,base,code)
    try:
        f.context.add_init_script("""
            const Native=window.AudioContext, links=new WeakMap(), targets=new WeakMap(), events=new WeakMap();
            const oscillators=[], contexts=[];
            const connect=AudioNode.prototype.connect;
            AudioNode.prototype.connect=function(node,...rest){links.set(this,node);return connect.call(this,node,...rest);};
            const schedule=AudioParam.prototype.setTargetAtTime;
            AudioParam.prototype.setTargetAtTime=function(v,...rest){
                targets.set(this,v);events.set(this,(events.get(this)||0)+1);return schedule.call(this,v,...rest);
            };
            window.AudioContext=class extends Native {
                constructor(...a){super(...a);contexts.push(this);}
                createOscillator(){const o=super.createOscillator();oscillators.push(o);return o;}
            };
            window.__rideHornProbe=()=>{
                const horn=oscillators.find(o=>Math.abs(o.frequency.value-420)<.01);
                const gain=horn&&links.get(links.get(horn))?.gain;
                return {contexts:contexts.length,oscillators:oscillators.length,running:contexts[0]?.state==='running',
                    horn:gain?(targets.get(gain)??gain.value):0,events:gain?(events.get(gain)??0):0};
            };
        """)
        f.enter('/play?world=central')
        page=f.page;assert ride_ready(page,True)
        canvas=page.locator('.ride-canvas');sound=page.get_by_role('button',name='Ride sound')
        canvas.focus();page.keyboard.press('h')
        assert page.evaluate('window.__rideHornProbe().contexts')==0
        sound.click();expect(sound).to_have_attribute('aria-pressed','true')
        page.wait_for_function('window.__rideHornProbe().running')
        canvas.focus()
        def horn(value):
            page.wait_for_function('(value)=>Math.abs(window.__rideHornProbe().horn-value)<.0001',arg=value,timeout=TIMEOUT)
        horn(0);page.keyboard.down('h');horn(.19)
        count=page.evaluate('window.__rideHornProbe().events');osc=page.evaluate('window.__rideHornProbe().oscillators')
        page.keyboard.down('h')  # real key repeat: no new voice or repeated ramp
        assert page.evaluate('window.__rideHornProbe().events')==count
        assert page.evaluate('window.__rideHornProbe().oscillators')==osc
        page.keyboard.up('h');horn(0)
        page.keyboard.down('h');horn(.19);page.keyboard.press('Escape');horn(0)
        expect(page.locator('.ride')).to_have_attribute('data-paused','true')
        page.keyboard.press('Escape');expect(page.locator('.ride')).to_have_attribute('data-paused','false');horn(0)
        page.keyboard.up('h')
        canvas.focus();page.keyboard.down('h');horn(.19)
        page.get_by_role('button',name='Setup').click();horn(0);page.keyboard.up('h')
        page.get_by_label('Controls',exact=True).focus();page.keyboard.press('h');horn(0)
        page.get_by_role('button',name='Close setup').click()
        canvas.focus();page.keyboard.down('h');horn(.19)
        page.evaluate("window.dispatchEvent(new Event('blur'))");horn(0);page.keyboard.up('h')
        canvas.focus();page.keyboard.down('h');horn(.19)
        sound.click();expect(sound).to_have_attribute('aria-pressed','false');horn(0);page.keyboard.up('h')
        canvas.focus();page.keyboard.press('h');horn(0)
        assert page.evaluate('window.__rideHornProbe().contexts')==1
        assert not f.errors,f.errors
        print('ride horn: actual Web Audio opt-in, H hold/release, repeat, pause, panel, blur and mute',flush=True)
    finally:
        f.close()


def test_cockpit_focus(browser,base,code,require_3d):
    f=Fixture(browser,base,code)
    try:
        f.enter('/play?benchmark=1')
        page=f.page
        if not ride_ready(page,require_3d):
            print('cockpit focus: explicit WebGL fallback (no 3D pass)',flush=True)
            return
        ride=page.locator('.ride')
        canvas=page.locator('.ride-canvas')
        setup=page.locator('#ride-setup-trigger')
        setup_close=page.locator('#ride-setup-close')
        details=page.locator('#ride-details-trigger')
        details_close=page.locator('#ride-details-close')
        menu=page.locator('#ride-menu-trigger')
        first=page.locator('#ride-tools-first')
        place=page.locator('#ride-place-trigger')
        def activate(button):
            button.focus()
            button.press('Enter')
        def throttle():
            return page.evaluate("()=>window.__namooruRideBenchmark.snapshot().gauges['ride.inputThrottle']?.last")
        def reset_meter():
            page.evaluate('()=>window.__namooruRideBenchmark.reset()')
        # Hold a drive key while opening a panel entirely with the keyboard.
        canvas.focus();page.keyboard.down('w')
        page.wait_for_function("()=>window.__namooruRideBenchmark.snapshot().gauges['ride.inputThrottle']?.last===1")
        activate(setup)
        expect(setup_close).to_be_focused()
        expect(ride).to_have_attribute('data-panel-open','true')
        expect(ride).to_have_attribute('data-paused','false')
        page.wait_for_function("()=>window.__namooruRideBenchmark.snapshot().gauges['ride.inputThrottle']?.last===0")
        before=page.evaluate("()=>window.__namooruRideBenchmark.snapshot().counters['ride.activeMs']??0")
        page.wait_for_timeout(350)
        assert page.evaluate("()=>window.__namooruRideBenchmark.snapshot().counters['ride.activeMs']??0")==before
        # Native select keys remain with the select. Escape leaves the native
        # control first, and only a panel Escape closes the cockpit.
        quality=page.get_by_label('Quality',exact=True)
        quality.focus();old=quality.input_value()
        quality.press('ArrowDown');quality.press('Enter')
        assert quality.input_value()!=old,'native select did not respond to keyboard'
        page.keyboard.press('Escape')
        expect(setup_close).to_be_visible()
        try:
            # Focus return is intentionally deferred until the native
            # default action finishes. WebKit can deliver Escape before
            # its next animation frame. Do not send the second Escape
            # while that first focus transfer is still pending.
            expect(setup_close).to_be_focused(timeout=1500)
        except AssertionError:
            # If the native popup consumed the first key, the next Escape
            # leaves the editor. Still require the panel and its focus.
            expect(setup_close).to_be_visible()
            page.keyboard.press('Escape')
        expect(setup_close).to_be_focused()
        reset_meter()
        setup_close.press('Escape')
        expect(ride).to_have_attribute('data-panel-open','false')
        expect(setup).to_be_focused()
        page.keyboard.down('w') # held repeat must not be reused after closing
        page.wait_for_function("()=>window.__namooruRideBenchmark.snapshot().counters['ride.activeMs']>200")
        assert page.evaluate("()=>window.__namooruRideBenchmark.snapshot().gauges['ride.inputThrottle'].max")==0
        page.keyboard.up('w')
        expect(ride).to_have_attribute('data-paused','false')
        # Fresh keyboard driving still works.
        canvas.focus();page.keyboard.down('w')
        page.wait_for_function("()=>window.__namooruRideBenchmark.snapshot().gauges['ride.inputThrottle']?.last===1")
        page.keyboard.up('w')
        # Street details closes via Escape from a link, or via its close button.
        activate(details);expect(details_close).to_be_focused()
        details_close.press('Tab')
        assert page.evaluate("()=>document.activeElement.closest('.street-details')!==null")
        page.keyboard.press('Escape')
        expect(details).to_be_focused()
        activate(details);expect(details_close).to_be_focused()
        details_close.press('Enter');expect(details).to_be_focused()
        # The native location dialog maintains its established search entry
        # and restores its actual trigger through the unified close path.
        activate(place)
        location=page.get_by_role('dialog',name='Find a place')
        expect(location.get_by_label('Search locations')).to_be_focused()
        page.keyboard.press('Escape')
        expect(location).to_be_hidden();expect(place).to_be_focused()
        # An overlay action remounts when a manually paused panel closes.
        canvas.focus();canvas.press('Escape')
        expect(ride).to_have_attribute('data-paused','true')
        paused_setup=page.locator('#ride-paused-setup-trigger')
        # The native location close may still have a scheduled focus
        # return. Focus the newly mounted visible Setup and ensure the
        # old return cannot steal it before keyboard activation.
        paused_setup.focus()
        expect(paused_setup).to_be_focused()
        paused_setup.press('Enter');expect(setup_close).to_be_focused()
        setup_close.press('Escape');expect(paused_setup).to_be_focused()
        expect(ride).to_have_attribute('data-paused','true')
        activate(page.locator('.game-resume'))
        expect(ride).to_have_attribute('data-paused','false')
        # Desktop -> compact while Setup is open: the original toolbar is
        # hidden. Close goes to the visible canvas rather than a hidden item.
        activate(setup);expect(setup_close).to_be_focused()
        page.set_viewport_size({'width':900,'height':500})
        expect(ride).to_have_attribute('data-compact','true')
        expect(setup_close).to_be_focused()
        setup_close.press('Escape');expect(canvas).to_be_focused()
        # Compact child-panel return uses the original visible menu trigger.
        activate(menu);expect(first).to_be_focused()
        for _ in range(3): page.keyboard.press('Tab')
        expect(setup).to_be_focused();setup.press('Enter')
        expect(setup_close).to_be_focused()
        setup_close.press('Escape');expect(menu).to_be_focused()
        activate(menu);expect(first).to_be_focused()
        first.press('Escape');expect(menu).to_be_focused()
        # Compact menu -> desktop removes the menu trigger and closes ownership.
        activate(menu);expect(first).to_be_focused()
        page.set_viewport_size({'width':1366,'height':850})
        expect(ride).to_have_attribute('data-compact','false')
        expect(ride).to_have_attribute('data-panel-open','false')
        expect(canvas).to_be_focused()
        expect(ride).to_have_attribute('data-paused','false')
        print('cockpit focus: keyboard desktop and compact entry, native select Escape, remounted paused trigger, resize and fresh driving passed',flush=True)
    finally:
        f.close()
    f=Fixture(browser,base,code,mobile=True)
    try:
        f.enter('/play?benchmark=1')
        page=f.page
        expect(page.get_by_role('button',name='Find a place')).to_be_enabled(timeout=TIMEOUT)
        ride=page.locator('.ride')
        menu=page.locator('#ride-menu-trigger')
        setup=page.locator('#ride-setup-trigger')
        setup_close=page.locator('#ride-setup-close')
        first=page.locator('#ride-tools-first')
        place=page.locator('#ride-place-trigger')
        expect(ride).to_have_attribute('data-mobile-ride','true')
        activate(menu);expect(first).to_be_focused()
        for _ in range(3): page.keyboard.press('Tab')
        expect(setup).to_be_focused();setup.press('Enter')
        expect(setup_close).to_be_focused()
        # Rotation temporarily hides cockpit UI without allowing physics;
        # rotating back must restore focus inside the still-open panel.
        page.set_viewport_size({'width':420,'height':900})
        expect(ride).to_have_attribute('data-rotation-required','true')
        expect(page.locator('.ride-rotation-gate')).to_be_focused()
        page.set_viewport_size({'width':900,'height':420})
        expect(ride).to_have_attribute('data-rotation-required','false')
        expect(ride).to_have_attribute('data-panel-open','true')
        expect(setup_close).to_be_focused()
        setup_close.press('Escape');expect(menu).to_be_focused()
        expect(ride).to_have_attribute('data-paused','false')
        # The native dialog remounts on rotation; its close entry must own
        # focus rather than a now-inert canvas.
        activate(place)
        location=page.get_by_role('dialog',name='Find a place')
        close=location.get_by_role('button',name='Close location search')
        expect(close).to_be_focused()
        page.set_viewport_size({'width':420,'height':900})
        expect(ride).to_have_attribute('data-rotation-required','true')
        expect(location).to_have_count(0)
        expect(page.locator('.ride-rotation-gate')).to_be_focused()
        page.set_viewport_size({'width':900,'height':420})
        expect(ride).to_have_attribute('data-rotation-required','false')
        expect(close).to_be_focused()
        close.press('Escape');expect(location).to_be_hidden()
        expect(place).to_be_focused()
        expect(ride).to_have_attribute('data-panel-open','false')
        print('cockpit focus: keyboard mobile compact setup and location dialog rotation, visible origin restoration passed',flush=True)
    finally:
        f.close()


def test_ride_modal(browser,base,code,mobile,require_3d):
    f=Fixture(browser,base,code,mobile=mobile)
    try:
        # No physical controller, OS install/permission prompt or push service
        # is required. The real ride loop polls this deterministic controller
        # and drives the real dialog controls against an isolated fixture.
        f.context.add_init_script("""
            const pad={connected:true,axes:[0],buttons:Array.from({length:8},()=>({value:0,pressed:false}))};
            window.modalPad=pad;
            Object.defineProperty(navigator,'getGamepads',{value:()=>[pad]});
            Object.defineProperty(navigator,'serviceWorker',{value:{
                register:async()=>({}),ready:Promise.resolve({pushManager:{getSubscription:async()=>null}})
            }});
            Object.defineProperty(window,'PushManager',{value:function(){}});
            Object.defineProperty(window,'Notification',{value:{
                permission:'default',requestPermission:()=>new Promise(resolve=>window.finishPermission=resolve)
            }});
            try{localStorage.setItem('namooru-install-dismissed-v1',String(Date.now()));}catch{}
        """)
        f.enter('/play?benchmark=1')
        page=f.page
        page.wait_for_function("""() => {
            const b=document.querySelector('button[aria-label="Find a place"]');
            return (b&&!b.disabled)||Array.from(document.querySelectorAll('.ride-overlay h2'))
                .some(e=>e.textContent.includes('WebGL 2 is unavailable'));
        }""")
        if not page.get_by_role('button',name='Find a place').is_enabled():
            assert not require_3d
            assert page.get_by_text('WebGL 2 is unavailable.',exact=False).is_visible()
            print('ride modal: explicit WebGL fallback (no 3D pass)',flush=True)
            return
        ride=page.locator('.ride')
        trigger=page.locator('.app-install-trigger')
        canvas=page.locator('.ride-canvas')
        dialog=page.locator('dialog.app-install-help')
        trigger.wait_for()
        expect(ride).to_have_attribute('data-modal-open','false')
        page.wait_for_function("()=>window.__namooruRideBenchmark?.snapshot().gauges['ride.speedKph']")
        def metrics():
            snapshot=page.evaluate('()=>window.__namooruRideBenchmark.snapshot()')
            return (snapshot['counters'].get('ride.activeMs',0),snapshot['counters'].get('ride.distanceM',0),
                    snapshot['gauges']['ride.speedKph']['last'])
        def frozen():
            expect(ride).to_have_attribute('data-modal-open','true')
            def drawn_frames():
                return page.evaluate("()=>window.__namooruRideBenchmark.snapshot().timings['frame.cpuWork']?.count??0")
            # Observe at least one complete paused render before sampling
            # (the prior driving frame used interpolated physics state).
            page.wait_for_function("(n)=>(window.__namooruRideBenchmark.snapshot().timings['frame.cpuWork']?.count??0)>n",arg=drawn_frames())
            before=metrics()
            page.wait_for_timeout(500)
            page.wait_for_function("(n)=>(window.__namooruRideBenchmark.snapshot().timings['frame.cpuWork']?.count??0)>n",arg=drawn_frames())
            assert metrics()==before, (before,metrics())
        def pad(value):
            page.evaluate("(v)=>{window.modalPad.buttons[7]={value:v,pressed:v>.5}}",value)
        def moving():
            page.wait_for_function("""()=>{const g=window.__namooruRideBenchmark.snapshot().gauges;
                return g['ride.speedKph'].last>3&&g['ride.inputThrottle']?.last===1}""")
        def reset_meter():
            page.evaluate('()=>window.__namooruRideBenchmark.reset()')
        def neutral_after_resume():
            page.wait_for_function("()=>window.__namooruRideBenchmark.snapshot().counters['ride.activeMs']>400")
            assert page.evaluate("()=>window.__namooruRideBenchmark.snapshot().gauges['ride.inputThrottle'].max")==0

        def close():
            dialog.get_by_role('button',name='Done').click()
            expect(ride).to_have_attribute('data-modal-open','false')
            expect(trigger).to_be_focused()
        if mobile:
            expect(ride).to_have_attribute('data-rotation-required','false')
            gas=page.get_by_role('button',name='Accelerate',exact=True)
            gas.wait_for()
            box=gas.bounding_box()
            page.mouse.move(box['x']+box['width']/2,box['y']+box['height']/2)
            page.mouse.down()
            expect(gas).to_have_attribute('data-held','true')
            moving()
            # A second action opens the dialog while the first pointer is held.
            trigger.evaluate('e=>e.click()')
            frozen()
            expect(gas).to_have_attribute('data-held','false')
            assert gas.is_disabled()
            page.mouse.up()
            page.set_viewport_size({'width':420,'height':900})
            expect(ride).to_have_attribute('data-rotation-required','true')
            expect(dialog).to_be_hidden()
            expect(ride).to_have_attribute('data-modal-open','false')
            expect(page.locator('.ride-rotation-gate')).to_be_focused()
            page.set_viewport_size({'width':900,'height':420})
            expect(ride).to_have_attribute('data-rotation-required','false')
            expect(canvas).to_be_focused()
            expect(gas).to_have_attribute('data-held','false')
            trigger.click();frozen();close()
            print('ride modal mobile: held driving pointer clears; rotation closes dialog and restores focus',flush=True)
            return
        # Start moving with the controller, then open manual install help.
        pad(1);moving();trigger.click();frozen()
        page.keyboard.down('w');page.wait_for_timeout(100);page.keyboard.up('w')
        reset_meter();close()
        neutral_after_resume()
        pad(0);page.wait_for_timeout(200)
        page.keyboard.press('r')
        page.wait_for_function("()=>window.__namooruRideBenchmark.snapshot().gauges['ride.speedKph'].last<.2")
        # Re-pressing the released controller can drive normally.
        pad(1);moving();pad(0)
        # Simulate native install userChoice. While it is outstanding, both
        # real physics and keyboard/controller driving must stay suspended.
        page.evaluate("""()=>{const e=new Event('beforeinstallprompt',{cancelable:true});
            e.prompt=async()=>{};e.userChoice=new Promise(r=>window.finishInstall=r);window.dispatchEvent(e);}""")
        page.keyboard.down('w');moving()
        trigger.click();assert not dialog.is_visible();frozen()
        page.keyboard.down('w') # repeat from the held pre-modal key
        reset_meter()
        page.evaluate("()=>window.finishInstall({outcome:'dismissed'})")
        expect(ride).to_have_attribute('data-modal-open','false')
        expect(trigger).to_be_focused()
        page.keyboard.down('w')
        neutral_after_resume()
        page.keyboard.up('w')
        # A failed native prompt falls straight back to manual help without
        # releasing ownership, and an existing user pause survives Escape.
        page.get_by_role('button',name='Pause ride').click()
        expect(ride).to_have_attribute('data-paused','true')
        page.evaluate("""()=>{const e=new Event('beforeinstallprompt',{cancelable:true});
            e.prompt=async()=>{throw Error('fixture install refused')};e.userChoice=Promise.resolve({outcome:'dismissed'});window.dispatchEvent(e);}""")
        trigger.evaluate('e=>e.click()');expect(dialog).to_be_visible();frozen()
        page.keyboard.press('Escape')
        expect(ride).to_have_attribute('data-modal-open','false')
        expect(ride).to_have_attribute('data-paused','true')
        page.locator('.game-resume').click()
        expect(ride).to_have_attribute('data-paused','false')
        # Accepted native prompt switches to notification UI without a real
        # OS install, releasing the modal owner and focusing the new trigger.
        page.evaluate("""()=>{const e=new Event('beforeinstallprompt',{cancelable:true});
            e.prompt=async()=>{};e.userChoice=new Promise(r=>window.finishInstall=r);window.dispatchEvent(e);}""")
        trigger.click();frozen()
        pad(0);reset_meter()
        page.evaluate("()=>window.finishInstall({outcome:'accepted'})")
        expect(ride).to_have_attribute('data-modal-open','false')
        expect(trigger).to_have_attribute('aria-label','Notifications')
        page.wait_for_function("()=>[document.querySelector('.app-install-trigger'),document.querySelector('.ride-canvas')].includes(document.activeElement)")
        # Focus may now return before the first resumed physics frame.
        # Verify a real neutral interval so the deliberately latched
        # controller cannot interpret a pre-resume press as fresh input.
        neutral_after_resume()
        pad(1);moving();trigger.click();frozen()
        dialog.get_by_role('button',name='Enable notifications').click()
        page.wait_for_function("()=>typeof window.finishPermission==='function'")
        dialog.get_by_role('button',name='Done').click()
        # Even with the HTML dialog closed, the pending permission prompt
        # retains ownership until the (mocked) OS decision settles.
        frozen()
        page.evaluate("()=>window.finishPermission('denied')")
        expect(ride).to_have_attribute('data-modal-open','false')
        pad(0)
        trigger.click();frozen();close()
        print('ride modal desktop: controller/keyboard, native install/permission, pause and repeated dialogs',flush=True)
    finally:
        f.close()


def test_reminder_capacity(browser,base,code,require_3d):
    f=Fixture(browser,base,code)
    try:
        # Real UI and API handling; never contact a push provider or show an
        # actual notification. All browser subscription state is disposable.
        f.context.add_init_script("""
            const state=window.reminderFixture={local:null,subs:0,unsubs:0,shown:0};
            const reg={pushManager:{
              getSubscription:async()=>state.local,
              subscribe:async()=>{
                state.subs++;
                const sub={
                  toJSON:()=>({endpoint:'https://fcm.googleapis.com/fcm/send/synthetic-capacity-fixture',keys:{p256dh:'fixture',auth:'fixture'}}),
                  unsubscribe:async()=>{state.unsubs++;state.local=null;return true;}
                };
                state.local=sub;return sub;
              }
            },showNotification:async()=>{state.shown++;}};
            Object.defineProperty(navigator,'serviceWorker',{value:{register:async()=>reg,ready:Promise.resolve(reg)}});
            Object.defineProperty(window,'PushManager',{value:function(){}});
            Object.defineProperty(window,'Notification',{value:{permission:'granted',requestPermission:async()=>'granted'}});
            Object.defineProperty(navigator,'standalone',{value:true});
            try{localStorage.setItem('namooru-game-installed-v1','1');}catch{}
        """)
        mode='capacity'
        actions=[]
        active=False
        def route(route):
            nonlocal active
            if route.request.method=='GET':
                status,body=200,{'publicKey':'AQ'}
            else:
                payload=route.request.post_data_json
                action=payload['action'];actions.append(action)
                if action=='enable' and mode=='capacity':
                    status,body=409,{'active':False,'code':'reminder-capacity'}
                elif action=='enable' and mode=='temporary':
                    status,body=503,{'error':'Reminders unavailable'}
                else:
                    if action=='enable':active=True
                    elif action=='disable':active=False
                    status,body=200,{'active':active}
            route.fulfill(status=status,json=body)
        f.context.route('**/api/game-notifications',route)
        f.enter('/play')
        page=f.page
        rendered=ride_ready(page,require_3d)
        trigger=page.get_by_role('button',name='Notifications',exact=True)
        trigger.click()
        dialog=page.get_by_role('dialog',name='Ride reminders')
        expect(dialog).to_be_visible()
        enable=dialog.get_by_role('button',name='Enable notifications')
        enable.click()
        expect(dialog.get_by_role('status')).to_contain_text('Ride reminders are currently full')
        expect(dialog.get_by_role('status')).to_contain_text('keep playing normally')
        expect(enable).to_be_enabled()
        assert page.evaluate('()=>({local:!!reminderFixture.local,subs:reminderFixture.subs,unsubs:reminderFixture.unsubs,shown:reminderFixture.shown})')==dict(local=False,subs=1,unsubs=1,shown=0)
        assert actions==['enable'],actions
        mode='temporary'
        enable.click()
        expect(dialog.get_by_role('status')).to_have_text('Reminders could not be enabled. Try again later.')
        expect(enable).to_be_enabled()
        assert page.evaluate('()=>[!!reminderFixture.local,reminderFixture.unsubs,reminderFixture.shown]')==[False,2,0]
        mode='ok'
        enable.click()
        turn_off=dialog.get_by_role('button',name='Turn off reminders')
        expect(turn_off).to_be_enabled()
        expect(dialog.get_by_role('status')).to_contain_text('Ride reminders enabled')
        assert page.evaluate('()=>[!!reminderFixture.local,reminderFixture.shown]')==[True,1]
        turn_off.click()
        expect(dialog.get_by_role('status')).to_have_text('Ride reminders are off.')
        expect(enable).to_be_enabled()
        assert page.evaluate('()=>[!!reminderFixture.local,reminderFixture.unsubs,reminderFixture.shown]')==[False,3,1]
        assert actions==['enable','enable','enable','disable'],actions
        dialog.get_by_role('button',name='Done').click()
        expect(page.locator('.ride')).to_have_attribute('data-modal-open','false')
        expect(trigger).to_be_focused()
        if rendered:expect(page.get_by_role('button',name='Find a place')).to_be_enabled()
        print('reminder capacity: explicit full warning, generic 503, successful retry and verified opt-out in isolated UI; '+('ride remains playable' if rendered else 'explicit WebGL fallback (no 3D pass)'),flush=True)
    finally:
        f.close()


def test_atlas(browser, base, code, film, require_3d):
    f = Fixture(browser, base, code)
    try:
        f.enter('/cinematic' if film else '/explore')
        frame = f.page.frame_locator('iframe.atlas-frame')
        watch = frame.locator('#signal-watch')
        fallback = frame.locator('#fallback')
        # The first rendered frame enables the Watch action even in Explore.
        try:
            # Wait in the child frame itself, without relying on parent-frame
            # animation polling. The same readiness events remain mandatory.
            frame.locator('#signal-watch:enabled, #fallback:not([hidden])').first.wait_for(
                state='attached', timeout=TIMEOUT)
        except BrowserTimeout:
            # Fail the gate, but distinguish renderer, frame entry, tile load
            # and control failures. Only public map paths are logged.
            print('atlas diagnostic:', {
                'frames': [urlsplit(x.url).path for x in f.page.frames],
                'requests': f.counts,
                'failed': f.failed_requests[-12:],
                'console': f.console_errors[-12:],
                'page_errors': f.errors[-12:],
            }, flush=True)
            for selector in ['#status', '#signal-ready-note', '#fallback-reason']:
                node=frame.locator(selector)
                if node.count():
                    print(selector, node.inner_text(timeout=5000)[:500], flush=True)
            raise
        if fallback.is_visible():
            assert not require_3d, 'Required WebGL atlas did not initialize'
            assert 'WebGL 2 is unavailable' in frame.locator('#fallback-reason').inner_text()
            print(('film' if film else 'atlas') + ': explicit WebGL fallback (no 3D pass)', flush=True)
        else:
            assert watch.is_enabled()
            if film:
                watch.click()
                assert frame.locator('#signal-time').is_visible()
                assert frame.locator('#signal-clock').is_visible()
            else:
                assert frame.locator('#viewport canvas').is_visible()
                assert frame.locator('#postcard').is_enabled()
            print(('film' if film else 'atlas') + ': first rendered frame and controls', flush=True)
            # Fault only a distant tile which has not been requested by the
            # first view. Ordinary outage still retries; expiry instead stops
            # protected map requests and returns through the top-level gate.
            if film:
                f.fault=lambda u:401 if u.path=='/atlas/tile-ulsoor.json.gz' else None
                frame.get_by_role('button',name='Lakes and Green Spaces').click()
            else:
                f.fault=lambda u:503 if u.path=='/atlas/tile-whitefield.json.gz' else None
                frame.locator('#place').select_option('node-377219489')
                retry=frame.locator('#retry')
                retry.wait_for(state='visible')
                assert not frame.locator('#atlas-access-renewal').is_visible()
                f.fault=None
                retry.click()
                expect(frame.locator('#status')).to_contain_text(re.compile(r'Whitefield.*map ready'),timeout=TIMEOUT)
                f.fault=lambda u:401 if u.path=='/atlas/tile-airport.json.gz' else None
                frame.locator('#place').select_option('way-252746837')
            renewal=frame.locator('#atlas-access-renewal')
            renewal.wait_for(state='visible')
            link=frame.locator('#atlas-access-link')
            target=parse_qs(urlsplit(link.get_attribute('href')).query)['next'][0]
            params=parse_qs(urlsplit(target).query)
            if film:
                assert urlsplit(target).path=='/cinematic'
                assert abs(float(params['at'][0])-77)<.01, target
            else:
                assert urlsplit(target).path=='/explore'
                assert abs(float(params['lat'][0])-13.200752)<.00001 and abs(float(params['lon'][0])-77.704642)<.00001, target
            count=lambda:sum(n for path,n in f.counts.items() if path.startswith('/atlas/tile-'))
            f.page.wait_for_timeout(200)
            previous=count()
            f.page.wait_for_timeout(800)
            assert count()==previous, 'protected tile requests continued after access expired'
            f.fault=None
            link.click()
            f.submit()
            frame=f.page.frame_locator('iframe.atlas-frame')
            frame.locator('#signal-watch:enabled').wait_for(state='attached',timeout=TIMEOUT)
            assert not frame.locator('#atlas-access-renewal').is_visible()
            if film:
                expect(frame.locator('#signal-time')).to_have_value(re.compile(r'77(?:\.0+)?'),timeout=TIMEOUT)
                assert frame.locator('#signal-play').get_attribute('aria-pressed')=='false'
            else:
                assert abs(float(parse_qs(urlsplit(f.page.url).query)['lat'][0])-13.200752)<.00001
            print(('film' if film else 'atlas')+': expired tile stops requests; safe view renewed',flush=True)
    finally:
        f.close()


def test_film_readiness(browser,base,code,require_3d):
    f=Fixture(browser,base,code,motion='no-preference')
    try:
        f.context.add_init_script("""
            window.signalDraws=0;
            if(window.WebGL2RenderingContext)for(const method of ['drawArrays','drawElements','drawArraysInstanced','drawElementsInstanced']){
                const proto=WebGL2RenderingContext.prototype,original=proto[method];
                if(typeof original==='function')proto[method]=function(...args){
                    const result=original.apply(this,args);
                    if(!this.isContextLost())window.signalDraws++;
                    return result;
                };
            }
        """)
        held=[]
        def first_whitefield(route):
            if not held:held.append(route)
            else:route.fallback()
        f.context.route(lambda raw:urlsplit(raw).path=='/atlas/tile-whitefield.json.gz',first_whitefield)
        f.enter('/cinematic')
        frame=f.page.frame_locator('iframe.atlas-frame')
        watch=frame.locator('#signal-watch')
        frame.locator('#signal-watch:enabled, #fallback:not([hidden])').first.wait_for(state='attached',timeout=TIMEOUT)
        if frame.locator('#fallback').is_visible():
            assert not require_3d and 'WebGL 2 is unavailable' in frame.locator('#fallback-reason').inner_text()
            print('film readiness: explicit WebGL fallback (no 3D pass)',flush=True)
            return
        watch.click()
        play=frame.locator('#signal-play')
        expect(play).to_have_attribute('aria-pressed','true')
        play.click()
        timeline=frame.locator('#signal-time')
        timeline.evaluate("el=>{el.value='19.9';el.dispatchEvent(new Event('input',{bubbles:true}));}")
        sector=frame.locator('#signal-sector')
        expect(sector).to_have_text('Reconstruction',timeout=TIMEOUT)
        export=frame.locator('#signal-frame')
        expect(export).to_be_enabled(timeout=TIMEOUT)
        deadline=time.monotonic()+TIMEOUT/1000
        while not held and time.monotonic()<deadline:f.page.wait_for_timeout(50)
        assert held,'Whitefield destination was not prefetched'
        play.click()
        state=frame.locator('#signal-state')
        expect(state).to_contain_text('Loading mapped sector · Innovation District',timeout=TIMEOUT)
        expect(export).to_be_disabled()
        last_time=float(timeline.input_value())
        assert 19.89<=last_time<20,last_time
        facts=frame.locator('#signal-facts').inner_text()
        body=frame.locator('body')
        draws=lambda:body.evaluate('()=>window.signalDraws')
        before=draws()
        f.page.wait_for_timeout(500)
        assert float(timeline.input_value())==last_time and draws()==before
        assert sector.inner_text()=='Reconstruction' and frame.locator('#signal-facts').inner_text()==facts
        held[0].fulfill(status=503,body='Local fixture: destination unavailable')
        retry=frame.locator('#signal-retry')
        retry.wait_for(state='visible')
        expect(state).to_contain_text('Innovation District')
        expect(export).to_be_disabled()
        assert float(timeline.input_value())==last_time and draws()==before
        retry.click()
        expect(sector).to_have_text('Innovation District',timeout=TIMEOUT)
        expect(export).to_be_enabled(timeout=TIMEOUT)
        assert draws()>before
        expect(play).to_have_attribute('aria-pressed','true')
        play.click()
        # Direct chapter selection must cut to Whitefield rather than start
        # the incoming 14-km travel camera at the previous district.
        frame.get_by_role('button',name='Innovation District',exact=True).click()
        expect(export).to_be_enabled(timeout=TIMEOUT)
        direct=frame.locator('#signal-facts').inner_text()
        assert float(re.search(r'(\d+\.\d+)° E',direct).group(1))>77.70,direct
        frame.get_by_role('button',name='Acquisition',exact=True).click()
        expect(sector).to_have_text('Acquisition',timeout=TIMEOUT)
        expect(export).to_be_enabled(timeout=TIMEOUT)
        back=frame.locator('#signal-facts').inner_text()
        assert float(re.search(r'(\d+\.\d+)° E',back).group(1))<77.62,back
        print('film readiness: held/failed boundary freezes GPU and export, successful retry, direct and backward chapter seeks',flush=True)
    finally:
        f.close()


def test_worker_recovery(browser, base, code, film, require_3d):
    f=Fixture(browser,base,code)
    try:
        # Real worker/real tiles, with a deterministic fatal event on the
        # requested job. Other app workers and all normal messages are untouched.
        f.context.add_init_script("""
            const NativeWorker=window.Worker;
            const state=window.geometryWorkerFixture={attempts:0,terminated:0,
                failTile:null,blockNext:false};
            window.Worker=class extends NativeWorker {
                constructor(url, options) {
                    const geometry=String(url).includes('/atlas-stream-worker.js');
                    if(geometry) {
                        state.attempts++;
                        if(state.blockNext) {state.blockNext=false;throw new Error('fixture blocked worker');}
                    }
                    super(url,options);
                    this.geometryFixture=geometry;
                }
                postMessage(message,...args) {
                    if(this.geometryFixture && message.tile?.id===state.failTile) {
                        state.failTile=null;
                        setTimeout(()=>this.dispatchEvent(new ErrorEvent('error',{message:'fixture fatal geometry worker'})),0);
                        return;
                    }
                    return super.postMessage(message,...args);
                }
                terminate() {
                    if(this.geometryFixture)state.terminated++;
                    return super.terminate();
                }
            };
        """)
        f.enter('/cinematic' if film else '/explore')
        frame=f.page.frame_locator('iframe.atlas-frame')
        frame.locator('#signal-watch:enabled, #fallback:not([hidden])').first.wait_for(state='attached')
        if frame.locator('#fallback').is_visible():
            assert not require_3d
            assert 'WebGL 2 is unavailable' in frame.locator('#fallback-reason').inner_text()
            print(('film' if film else 'atlas')+' worker: explicit WebGL fallback (no 3D pass)',flush=True)
            return
        body=frame.locator('body')
        get_state=lambda:body.evaluate('()=>window.geometryWorkerFixture')
        assert get_state()['attempts']==1
        if film:
            frame.locator('#signal-watch').click()
            body.evaluate("()=>window.geometryWorkerFixture.failTile='ulsoor'")
            frame.get_by_role('button',name='Lakes and Green Spaces').click()
            retry=frame.locator('#signal-retry')
            status=frame.locator('#signal-state')
        else:
            body.evaluate("()=>window.geometryWorkerFixture.failTile='whitefield'")
            frame.locator('#place').select_option('node-377219489')
            retry=frame.locator('#retry')
            status=frame.locator('#status')
        retry.wait_for(state='visible')
        expect(status).to_contain_text(re.compile('geometry worker unavailable',re.I))
        assert get_state()['terminated']==1 and get_state()['attempts']==1
        assert frame.locator('#viewport canvas').is_visible() and frame.locator('#signal-watch').is_enabled()
        # Failed replacement still keeps the recovery control visible and tells
        # the user to reload. A later explicit retry can recover without reload.
        body.evaluate("()=>window.geometryWorkerFixture.blockNext=true")
        retry.click()
        expect(status).to_contain_text(re.compile('reload the atlas',re.I))
        assert retry.is_visible() and get_state()['attempts']==2
        retry.click()
        if film:
            expect(frame.locator('#signal-time')).to_have_value(re.compile(r'77(?:\.0+)?'),timeout=TIMEOUT)
            expect(frame.locator('#signal-sector')).to_have_text('Lakes and Green Spaces',timeout=TIMEOUT)
            assert frame.locator('#signal-play').get_attribute('aria-pressed')=='false'
        else:
            expect(status).to_contain_text(re.compile(r'Whitefield.*map ready'),timeout=TIMEOUT)
            assert frame.locator('#postcard').is_enabled()
        expect(retry).to_be_hidden(timeout=TIMEOUT)
        assert get_state()['attempts']==3 and get_state()['terminated']==1
        assert frame.locator('#viewport canvas').is_visible()
        assert not frame.locator('#atlas-access-renewal').is_visible()
        print(('film' if film else 'atlas')+' worker: fatal job, blocked replacement, explicit successful retry',flush=True)
    finally:
        f.close()


def test_atlas_discover(browser,base,code,require_3d):
    f=Fixture(browser,base,code)
    mode={'value':'503'}
    held=[]
    calls=[]
    try:
        def index_route(route):
            calls.append(mode['value'])
            if mode['value']=='503':
                route.fulfill(status=503,body='Disposable fixture: index unavailable')
            elif mode['value']=='hold':
                held.append(route)
            else:
                route.continue_()
        f.context.route('**/atlas/atlas-data.json',index_route)
        f.enter('/explore?lat=12.9716&lon=77.5946&distance=1200')
        frame=f.page.frame_locator('iframe.atlas-frame')
        frame.locator('#signal-watch:enabled, #fallback:not([hidden])').first.wait_for(state='attached',timeout=TIMEOUT)
        if frame.locator('#fallback').is_visible():
            assert not require_3d and 'WebGL 2 is unavailable' in frame.locator('#fallback-reason').inner_text()
        expect(frame.locator('body')).to_have_attribute('data-place-index','unavailable',timeout=TIMEOUT)
        frame.get_by_text('Measure & discover',exact=True).click()
        status=frame.locator('#discover-status')
        listing=frame.locator('#discover-list')
        retry=frame.locator('#discover-retry')
        run=frame.locator('#discover-run')
        category=frame.locator('#discover-category')
        radius=frame.locator('#discover-radius')
        category.select_option('park')
        radius.select_option('500')
        run.click()
        expect(status).to_contain_text('full place index unavailable',timeout=TIMEOUT)
        expect(listing.get_by_role('button')).to_have_count(1)
        expect(listing.get_by_role('button').first).to_contain_text('Cubbon Park')
        expect(retry).to_be_visible()
        # Curated basic search remains available while the full index is down.
        search=frame.locator('#search')
        search.fill('Cubbon Park')
        expect(frame.locator('#results').get_by_role('button').first).to_contain_text('Cubbon Park')
        search.press('Escape')
        expect(frame.locator('body')).to_have_attribute('data-place-index','unavailable',timeout=TIMEOUT)

        # Hold the full-index HTTP request past its real 8s browser timeout.
        # Changing category during that request must use the newest query and
        # share one pending fetch, not replace it with stale or extra results.
        mode['value']='hold'
        category.select_option('health')
        run.click()
        expect(status).to_contain_text('while the full place index loads')
        expect(listing).to_contain_text('More places may exist')
        category.select_option('education')
        radius.select_option('1000')
        run.click()
        expect(status).to_contain_text('while the full place index loads')
        expect(listing).to_contain_text('More places may exist')
        expect(status).to_contain_text('full place index unavailable',timeout=TIMEOUT)
        expect(retry).to_be_visible()
        assert calls.count('hold')==1,'discovery started duplicate full-index requests'
        for route in held:
            try: route.abort()
            except Exception: pass
        mode['value']='ok'
        retry.click()
        expect(status).to_contain_text('Full place index available',timeout=TIMEOUT)
        expect(retry).to_be_hidden()
        expect(listing.get_by_role('button')).to_have_count(8)
        expect(listing.get_by_role('button').first).to_contain_text('St. Joseph')
        assert calls.count('ok')==1

        category.select_option('metro')
        radius.select_option('500')
        run.click()
        expect(listing).to_have_text('No indexed places within this radius.')
        expect(status).to_contain_text('Full place index available')
        radius.select_option('2500')
        run.click()
        expect(listing.get_by_role('button')).to_have_count(7)
        category.select_option('health')
        radius.select_option('500')
        run.click()
        expect(listing.get_by_role('button')).to_have_count(1)
        expect(listing.get_by_role('button').first).to_contain_text('Vydehi')
        assert calls.count('ok')==1,'already-complete index should not be downloaded again'
        print('atlas discover: actual startup/full index; 503 and timeout partial matches, latest category/radius retry, curated search and genuine zero preserved',flush=True)
    finally:
        f.close()

    # A 401 on an explicit full-index retry is still protected access
    # expiry, not an ordinary partial-results failure or an endless retry.
    f=Fixture(browser,base,code)
    try:
        f.fault=lambda u:503 if u.path=='/atlas/atlas-data.json' else None
        f.enter('/explore?lat=12.9716&lon=77.5946&distance=1200')
        frame=f.page.frame_locator('iframe.atlas-frame')
        frame.locator('#signal-watch:enabled, #fallback:not([hidden])').first.wait_for(state='attached',timeout=TIMEOUT)
        expect(frame.locator('body')).to_have_attribute('data-place-index','unavailable',timeout=TIMEOUT)
        frame.get_by_text('Measure & discover',exact=True).click()
        frame.locator('#discover-run').click()
        expect(frame.locator('#discover-retry')).to_be_visible(timeout=TIMEOUT)
        before=f.counts['/atlas/atlas-data.json']
        f.fault=lambda u:401 if u.path=='/atlas/atlas-data.json' else None
        frame.locator('#discover-retry').click()
        expect(frame.locator('#atlas-access-renewal')).to_be_visible(timeout=TIMEOUT)
        expect(frame.locator('#discover-retry')).to_be_hidden()
        target=parse_qs(urlsplit(frame.locator('#atlas-access-link').get_attribute('href')).query)['next'][0]
        assert urlsplit(target).path=='/explore'
        f.page.wait_for_timeout(200)
        assert f.counts['/atlas/atlas-data.json']==before+1
        print('atlas discover: protected full-index retry 401 stops requests and offers safe access renewal',flush=True)
    finally:
        f.close()


def test_atlas_cache(browser,base,code,require_3d):
    f=Fixture(browser,base,code)
    try:
        manifest=json.loads((ROOT/'atlas'/'atlas-layout.json').read_text())
        tile=next(t for t in manifest['tiles'] if t['id']=='central')
        key=manifest['version']+':'+tile['url']
        page=f.page
        page.goto(base+'/access?next='+quote('/explore',safe=''))
        # Corrupt one real IndexedDB entry in the disposable origin before
        # the protected atlas starts. No user cache or other origin touched.
        page.evaluate("""async key=>{
            const db=await new Promise((resolve,reject)=>{
              const q=indexedDB.open('b2077-atlas-compressed-v1',1);
              q.onupgradeneeded=()=>q.result.createObjectStore('tiles');
              q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error);
            });
            await new Promise((resolve,reject)=>{
              const tx=db.transaction('tiles','readwrite');
              tx.objectStore('tiles').put(new Uint8Array([31,139,1,2]).buffer,key);
              tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);
            });db.close();
        }""",key)
        f.submit()
        frame=page.frame_locator('iframe.atlas-frame')
        frame.locator('#signal-watch:enabled, #fallback:not([hidden])').first.wait_for(state='attached',timeout=TIMEOUT)
        if frame.locator('#fallback').is_visible():
            assert not require_3d and 'WebGL 2 is unavailable' in frame.locator('#fallback-reason').inner_text()
            print('atlas cache: explicit WebGL fallback (no 3D pass)',flush=True)
            return
        assert f.counts.get('/atlas/tile-central.json.gz')==1,'corrupt central tile did not recover exactly once'
        assert not frame.locator('#retry').is_visible()
        body=frame.locator('body')
        # Cache writes are intentionally asynchronous; wait for commit before
        # testing a healthy cache hit instead of triggering another download.
        page.wait_for_function("""async key=>{
            const db=await new Promise((resolve,reject)=>{const q=indexedDB.open('b2077-atlas-compressed-v1',1);q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error);});
            const value=await new Promise((resolve,reject)=>{const q=db.transaction('tiles').objectStore('tiles').get(key);q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error);});
            db.close();return value instanceof ArrayBuffer && value.byteLength>4;
        }""",arg=key,timeout=TIMEOUT)
        # Real module + real IDB, after the recovered worker has committed.
        result=body.evaluate("""async (_,args)=>{
            const module=await import('/atlas/tile-data.js');
            const r=await module.loadTileData(args.tile,args.version,document.baseURI,new AbortController().signal);
            return {cached:r.cached,count:(r.payload.elements??r.payload.features).length};
        }""",{'tile':tile,'version':manifest['version']})
        assert result=={'cached':True,'count':tile['features']},result
        assert f.counts.get('/atlas/tile-central.json.gz')==1
        page.reload(wait_until='domcontentloaded')
        # A top-level reload intentionally requires a fresh passcode handoff
        # (the session alone authorizes assets, not new document visits).
        expect(page.get_by_label('Passcode')).to_be_visible(timeout=TIMEOUT)
        f.submit()
        frame=page.frame_locator('iframe.atlas-frame')
        frame.locator('#signal-watch:enabled').wait_for(state='attached',timeout=TIMEOUT)
        assert f.counts.get('/atlas/tile-central.json.gz')==1,'healthy IndexedDB cache should survive reload'
        assert not frame.locator('#retry').is_visible()
        print('atlas cache: corrupt real IndexedDB tile recovered once; healthy cached tile renders on reload',flush=True)
    finally:
        f.close()


def test_atlas_keyboard(browser,base,code,require_3d):
    def fixture():
        f=Fixture(browser,base,code)
        # Capture the app's real share view without reading/writing the
        # user's clipboard. The production camera owns actual movement.
        f.context.add_init_script("""
            Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.keyboardShare=text;}}});
        """)
        return f
    f=fixture()
    try:
        page=f.page
        scale=6371008.8*math.pi/180
        def open_view(params):
            f.enter('/explore?'+urlencode(params))
            frame=page.frame_locator('iframe.atlas-frame')
            try:
                frame.locator('#signal-watch:enabled, #fallback:not([hidden])').first.wait_for(state='attached',timeout=TIMEOUT)
            except BrowserTimeout:
                print('atlas keyboard diagnostic:', {'frames':[urlsplit(x.url).path for x in page.frames],
                    'requests':f.counts,'failed':f.failed_requests[-8:],'console':f.console_errors[-8:]},flush=True)
                for selector in ['#status','#signal-ready-note','#fallback-reason']:
                    node=frame.locator(selector)
                    if node.count():print(selector,node.inner_text(timeout=5000),flush=True)
                raise
            if frame.locator('#fallback').is_visible():
                assert not require_3d and 'WebGL 2 is unavailable' in frame.locator('#fallback-reason').inner_text()
                return None
            expect(frame.locator('body')).to_have_attribute('data-camera',params['camera'])
            return frame
        def share(frame):
            body=frame.locator('body')
            body.evaluate('()=>{window.keyboardShare=null}')
            frame.locator('#share').click()
            url=body.evaluate('()=>window.keyboardShare')
            assert url,'the map did not publish its current view'
            return {k:v[0] for k,v in parse_qs(urlsplit(url).query).items()}
        def coords(view):
            return ((float(view['lon'])-77.5946)*scale*math.cos(math.radians(12.9716)),
                    (12.9716-float(view['lat']))*scale)
        def hold(frame,key,duration):
            frame.locator('#viewport').focus()
            page.keyboard.down(key)
            try:
                page.wait_for_timeout(duration)
            finally:
                page.keyboard.up(key)
        def drive_until(frame,key,start,sign,arrived,within_bounds,chunk=700):
            # Motion advances on rendered frames (dt is capped), not elapsed
            # wall-clock time. Re-focus and sample the real shared camera view
            # after each input pulse; never count a timeout as success.
            previous=start
            deadline=time.monotonic()+30
            for _ in range(16):
                if time.monotonic()>=deadline:
                    break
                hold(frame,key,chunk)
                current=coords(share(frame))
                assert sign*(current[1]-previous[1])>=-.12,(key,previous,current)
                assert abs(current[0]-start[0])<.25,(key,start,current)
                assert within_bounds(current),(key,start,current)
                if arrived(current):
                    return current
                previous=current
            raise AssertionError(('camera failed to reach expected position',key,start,previous))
        def confirm_stop(frame,key,position,within_stop,tolerance):
            # Continue driving against the obstruction, not merely observe
            # the first sample near it. Both pulses must remain within bounds.
            for _ in range(2):
                hold(frame,key,1000)
                current=coords(share(frame))
                assert within_stop(current),(key,position,current)
                assert abs(current[0]-position[0])<.25,(key,position,current)
                assert abs(current[1]-position[1])<tolerance,(key,position,current)
            return current
        # Mapped building way/38757928 in central tile: south bbox edge
        # z=352.3772m. Street camera begins 0.7m outside it, facing north;
        # the target is 5m ahead of the camera, as in real street mode.
        street={'lat':12.96846967077564,'lon':77.5912705,'camera':'street','distance':5,'az':0,
                'polar':math.pi/2,'ty':1.8,'speed':1}
        frame=open_view(street)
        if frame is None:
            print('atlas keyboard: explicit WebGL fallback (no 3D pass)',flush=True)
            return
        assert 'WASD or arrow keys' in frame.locator('#camera-help').text_content()
        start=coords(share(frame))
        # The actual street guard admits the outer .25m of the bbox.
        # Convert the south edge to the shared target (5m ahead), allowing
        # a capped 45ms/5m/s movement step and six-decimal URL rounding.
        wall=352.3772-.25-5
        safe=lambda p:p[1]>=wall-.06
        at_wall=lambda p:safe(p) and p[1]<=wall+.30
        blocked=drive_until(frame,'w',start,-1,at_wall,safe)
        blocked=confirm_stop(frame,'w',blocked,at_wall,.30)
        delta=start[1]-blocked[1]
        assert .1<delta<1.35,(start,blocked,delta)
        assert abs(start[0]-blocked[0])<.25
        # Back beyond the alias comparison tolerance, then approach the same
        # mapped obstruction. A stationary or partially approaching key
        # cannot satisfy the comparison by simply starting near the wall.
        back=drive_until(frame,'s',blocked,1,lambda p:p[1]>blocked[1]+.6,safe,chunk=200)
        arrow_blocked=drive_until(frame,'ArrowUp',back,-1,at_wall,safe)
        arrow_blocked=confirm_stop(frame,'ArrowUp',arrow_blocked,at_wall,.30)
        assert abs(arrow_blocked[0]-blocked[0])<.25
        assert abs(arrow_blocked[1]-blocked[1])<.45,(blocked,back,arrow_blocked)
        print('atlas keyboard: W and ArrowUp stop at real mapped way/38757928',flush=True)
        # Use a fresh disposable browser context for the distant world edge.
        f.close();f=fixture();page=f.page
        drone={'lat':12.9716-(26798/scale),'lon':77.5946,'camera':'drone','distance':100,'az':math.pi,
               'polar':math.pi/2,'ty':100,'speed':1}
        frame=open_view(drone);assert frame is not None
        assert 'WASD or arrow keys' in frame.locator('#camera-help').text_content()
        old=coords(share(frame))
        safe=lambda p:p[1]<=26800.2
        at_boundary=lambda p:26799.5<=p[1]<=26800.2
        reached_limit=lambda p:26799.94<=p[1]<=26800.06
        boundary=drive_until(frame,'w',old,1,reached_limit,safe)
        boundary=confirm_stop(frame,'w',boundary,at_boundary,.15)
        assert boundary[1]>old[1]+.7 and at_boundary(boundary),(old,boundary)
        back=drive_until(frame,'s',boundary,-1,lambda p:p[1]<boundary[1]-.5,safe,chunk=200)
        other=drive_until(frame,'ArrowUp',back,1,reached_limit,safe)
        other=confirm_stop(frame,'ArrowUp',other,at_boundary,.15)
        assert at_boundary(other) and abs(boundary[1]-other[1])<.15,(boundary,back,other)
        print('atlas keyboard: W and ArrowUp respect the same drone world limit',flush=True)
        # Stop instantly on leaving the viewport even with an arrow held.
        viewport=frame.locator('#viewport')
        before_move=coords(share(frame))
        viewport.focus();page.keyboard.down('ArrowLeft');page.wait_for_timeout(800)
        frame.locator('#search').focus()
        stopped=share(frame)
        assert math.dist(before_move,coords(stopped))>.1,'drone did not move before focus loss'
        page.wait_for_timeout(500)
        after=share(frame);page.keyboard.up('ArrowLeft')
        assert stopped['lat']==after['lat'] and stopped['lon']==after['lon']
        # Orthographic map still pans north-up, and orbit retains keyboard zoom.
        frame.get_by_text('Camera & lighting',exact=True).click()
        frame.locator('#camera-mode').select_option('map')
        old=coords(share(frame));viewport.press('ArrowRight');new=coords(share(frame))
        assert new[0]>old[0] and abs(new[1]-old[1])<.25
        expect(frame.locator('#compass-heading')).to_have_text('0°',timeout=TIMEOUT)
        frame.locator('#camera-mode').select_option('orbit')
        old=share(frame);viewport.press('=');new=share(frame)
        assert float(new['distance'])<float(old['distance'])
        print('atlas keyboard: focus loss stops motion, north-up map pans and orbit zoom works',flush=True)
    finally:
        f.close()


def test_atlas_manifest(browser,base,code,require_3d):
    f=Fixture(browser,base,code)
    try:
        f.fault=lambda u:401 if u.path=='/atlas/atlas-layout.json' else None
        f.enter('/explore?lat=13.02&lon=77.56&distance=1600')
        frame=f.page.frame_locator('iframe.atlas-frame')
        link=frame.locator('#atlas-access-link')
        link.wait_for(state='visible')
        assert f.counts.get('/atlas/atlas-data.json',0)==0,'expiry retried through full manifest'
        target=parse_qs(urlsplit(link.get_attribute('href')).query)['next'][0]
        q=parse_qs(urlsplit(target).query)
        assert q['lat']==['13.02'] and q['lon']==['77.56'] and q['distance']==['1600']
        print('atlas manifest: 401 stops fallback and retains safe original view',flush=True)
    finally:
        f.close()
    # The same static atlas used without the embedded app shell must preserve
    # its ordinary public fallback rather than imposing a private passcode UI.
    f=Fixture(browser,base,code)
    try:
        f.fault=lambda u:401 if u.path=='/atlas/atlas-layout.json' else None
        f.enter('/atlas/index.html?view=explore')
        f.page.locator('#signal-watch:enabled, #fallback:not([hidden])').first.wait_for(state='attached',timeout=TIMEOUT)
        assert not f.page.locator('#atlas-access-renewal').is_visible()
        assert f.counts.get('/atlas/atlas-data.json',0)>0
        if require_3d:
            assert f.page.locator('#signal-watch').is_enabled()
        print('standalone atlas: ordinary manifest fallback remains public',flush=True)
    finally:
        f.close()


def test_buildings(browser, base, code, no_webgl, require_3d):
    f = Fixture(browser, base, code, no_webgl=no_webgl)
    try:
        # Hold one initial tile while A→B→A runs in the same browser task.
        # An obsolete abort must schedule a replacement without a Retry click.
        held=[]
        initial_requests=[]
        def first_tile(route):
            initial_requests.append(route.request.url)
            if not held:
                held.append(route)
                return
            route.fallback()
        f.context.route(lambda raw: urlsplit(raw).path=='/api/buildings' and parse_qs(urlsplit(raw).query).get('tile')==['0_0'],first_tile)
        f.enter('/buildings')
        jump = f.page.get_by_label('Jump to an area')
        f.page.wait_for_function("""() => {
          const jump=document.querySelector('#cb-jump');
          return jump && !jump.disabled;
        }""", timeout=TIMEOUT)
        flat = f.page.locator('canvas[aria-label="Interactive 2D city building map"]').is_visible()
        assert not no_webgl or flat
        assert not require_3d or no_webgl or not flat
        deadline=time.monotonic()+TIMEOUT/1000
        while not held and time.monotonic()<deadline:
            f.page.wait_for_timeout(50)
        assert held, 'Initial building tile was not requested'
        f.page.evaluate("""() => {
          const jump=document.querySelector('#cb-jump');
          for(const area of ['Whitefield','City centre']){
            jump.value=area;
            jump.dispatchEvent(new Event('change',{bubbles:true}));
          }
        }""")
        while len(initial_requests)<2 and time.monotonic()<deadline:
            f.page.wait_for_timeout(50)
        assert len(initial_requests)>=2, 'Returned tile was not requested again after cancellation'
        try:
            held[0].abort()
        except BrowserError:
            # The browser may already have discarded the cancelled route.
            pass
        def drawn():
            try:
                f.page.wait_for_function("""() => {
                  const node=document.querySelector('.cb-current');
                  const status=node?.textContent || '';
                  return status.includes('drawn nearby') && !status.startsWith('0 ') &&
                    Number(node.dataset.selectedTiles)>0 && node.dataset.selectedTiles===node.dataset.readyTiles;

                }""", timeout=TIMEOUT)
            except BrowserTimeout:
                print('Buildings tile readiness diagnostics:',f.page.locator('.cb-current').evaluate('e=>({text:e.textContent,...e.dataset})'),flush=True)
                raise
        drawn()
        assert f.page.get_by_role('button',name='Try again').count()==0, 'Obsolete cancellation was reported as failure'
        print(f'buildings {"2D" if flat else "3D"}: A→B→A replaced held tile without manual retry',flush=True)
        f.fault = lambda u: 503 if u.path == '/api/buildings' and 'tile=' in u.query else None
        jump.select_option(label='Whitefield')
        retry = f.page.get_by_role('button', name='Try again')
        retry.wait_for()
        f.fault = None
        retry.click()
        drawn()
        f.fault = lambda u: 401 if u.path == '/api/buildings' and 'tile=' in u.query else None
        jump.select_option(label='Yelahanka')
        renew = f.page.get_by_role('link', name='Re-enter passcode')
        renew.wait_for()
        assert jump.is_disabled()
        assert retry.count() == 0
        target = parse_qs(urlsplit(renew.get_attribute('href')).query)['next'][0]
        query = parse_qs(urlsplit(target).query)
        assert abs(float(query['lat'][0]) - 13.1) < .00001
        assert abs(float(query['lon'][0]) - 77.595) < .00001
        assert query['span'] == ['2450']
        f.fault = None
        renew.click()
        f.submit()
        drawn()
        assert '13.1000, 77.5950' in f.page.locator('.cb-hud').inner_text()
        print(f'buildings {"2D" if flat else "3D"}: render, 503 retry, 401 renewal restores view', flush=True)
        # Exercise real viewport resizing, partial detail and both overview
        # thresholds, without increasing the twelve-tile budget.
        status=f.page.locator('.cb-current')
        f.page.set_viewport_size({'width':1800,'height':600})
        jump.select_option(label='City centre')
        expect(status).to_have_attribute('data-coverage','partial',timeout=TIMEOUT)
        drawn()
        assert int(status.get_attribute('data-visible-tiles'))>12
        assert status.get_attribute('data-selected-tiles')=='12'
        assert 'Partial coverage' in status.inner_text()
        for _ in range(2):
            f.page.get_by_role('button',name='Zoom out',exact=True).click()
        expect(status).to_have_attribute('data-overview-reason','budget',timeout=TIMEOUT)
        expect(status).to_have_attribute('data-selected-tiles','0')
        assert 'Wide-view overview' in status.inner_text()
        f.page.set_viewport_size({'width':390,'height':850})
        expect(status).to_have_attribute('data-overview-reason','',timeout=TIMEOUT)
        drawn()
        for _ in range(2):
            f.page.get_by_role('button',name='Zoom out',exact=True).click()
        expect(status).to_have_attribute('data-overview-reason','span',timeout=TIMEOUT)
        expect(status).to_have_attribute('data-ready-tiles','0')
        for _ in range(5):
            f.page.get_by_role('button',name='Zoom in',exact=True).click()
        expect(status).to_have_attribute('data-overview-reason','',timeout=TIMEOUT)
        drawn()
        assert status.get_attribute('data-visible-tiles')==status.get_attribute('data-selected-tiles')
        assert status.get_attribute('data-ready-tiles')==status.get_attribute('data-selected-tiles')
        assert 'Partial coverage' not in status.inner_text()
        canvas=f.page.locator('canvas[aria-label="Interactive 2D city building map"]' if flat else 'canvas[aria-label="Interactive city building map"]')
        before=f.page.locator('.cb-hud').inner_text()
        canvas.press('ArrowRight')
        expect(f.page.locator('.cb-hud')).not_to_have_text(before,timeout=TIMEOUT)
        drawn()
        assert int(status.get_attribute('data-selected-tiles'))<=12
        print(f'buildings {"2D" if flat else "3D"}: wide/portrait resize, partial count, overview thresholds and pan',flush=True)
    finally:
        f.close()


def test_buildings_deadline(browser,base,code):
    """Real 2D view using actual packed data, with one artificial slow body
    and a late pre-Retry 503. No external traffic or relaxed readiness."""
    f=Fixture(browser,base,code,no_webgl=True)
    try:
        f.context.add_init_script("""
            window.buildingDeadline={armed:false,id:'0_-12',attempts:0,stalled:0,timeouts:0};
            const original=window.fetch.bind(window);
            window.fetch=async(input,options)=>{
              const url=new URL(typeof input==='string'?input:input.url,location.href);
              const d=window.buildingDeadline;
              if(!d.armed||url.pathname!=='/api/buildings'||url.searchParams.get('tile')!==d.id)return original(input,options);
              const attempt=++d.attempts;
              if(attempt===1)options?.signal?.addEventListener('abort',()=>{
                if(options.signal.reason?.name==='RideRequestTimeout')d.timeouts++;
              },{once:true});
              const response=await original(input,options);
              if(attempt===1&&response.ok){
                d.stalled++;
                response.json=()=>new Promise(()=>{});
              }
              return response;
            };
        """)
        mode='normal'
        before=[]
        held=[]
        attempts={}
        def tile_route(route):
            query=parse_qs(urlsplit(route.request.url).query)
            tid=query.get('tile',[None])[0]
            if tid is None:
                route.fallback();return
            if mode in ('late','healthy'):
                attempts[tid]=attempts.get(tid,0)+1
            if mode=='late' and len(before)<2:
                before.append(tid)
                if len(before)==1:
                    route.fulfill(status=503,body='Synthetic failure before Retry')
                else:
                    held.append(route)
                return
            route.fallback()
        f.context.route(lambda raw:urlsplit(raw).path=='/api/buildings' and 'tile' in parse_qs(urlsplit(raw).query),tile_route)
        f.enter('/buildings')
        page=f.page
        jump=page.get_by_label('Jump to an area')
        status=page.locator('.cb-current')
        def ready():
            try:
                page.wait_for_function("""()=>{const el=document.querySelector('.cb-current');
                  return el?.dataset.graphics==='ready' && el.textContent.includes('drawn nearby')
                    && Number(el.dataset.selectedTiles)>0 && el.dataset.readyTiles===el.dataset.selectedTiles;
                }""",timeout=TIMEOUT)
            except BrowserTimeout:
                print('Buildings tile readiness diagnostics:',status.evaluate('e=>({text:e.textContent,...e.dataset})'),flush=True)
                raise
        ready()
        assert page.locator('canvas[aria-label="Interactive 2D city building map"]').is_visible()
        page.evaluate('()=>buildingDeadline.armed=true')
        jump.select_option(label='Yelahanka')
        page.wait_for_function('()=>buildingDeadline.stalled===1')
        ready()
        assert page.evaluate('()=>[buildingDeadline.attempts,buildingDeadline.stalled,buildingDeadline.timeouts]')==[2,1,1]
        assert page.get_by_role('button',name='Try again').count()==0
        assert '13.1000, 77.5950' in page.locator('.cb-hud').inner_text()
        # Retry should apply to an old in-flight failure too, not just the
        # first tile whose 503 exposed the button. Healthy old work is kept.
        mode='late'
        jump.select_option(label='Whitefield')
        retry=page.get_by_role('button',name='Try again')
        retry.wait_for()
        deadline=time.monotonic()+TIMEOUT/1000
        while not held and time.monotonic()<deadline:
            page.wait_for_timeout(20)
        assert len(held)==1 and len(before)==2
        mode='healthy'
        retry.click()
        while attempts.get(before[0],0)<2 and time.monotonic()<deadline:
            page.wait_for_timeout(20)
        assert attempts.get(before[0],0)==2
        held[0].fulfill(status=503,body='Synthetic late failure from before Retry')
        ready()
        assert attempts.get(before[1],0)==2
        assert retry.count()==0
        print('buildings 2D readiness: stalled HTTP 200 body recovered by a single deadline retry; late pre-click 503 recovered by explicit Retry',flush=True)
    finally:
        f.close()


def test_building_context(browser,base,code,require_3d):
    f=Fixture(browser,base,code)
    try:
        # Require actual draw commands after restoration, not just a HUD flag.
        f.context.add_init_script("""
            window.buildingDraws=0;
            if(window.WebGL2RenderingContext)for(const method of ['drawArrays','drawElements','drawArraysInstanced','drawElementsInstanced']){
                const proto=WebGL2RenderingContext.prototype,original=proto[method];
                if(typeof original==='function')proto[method]=function(...args){
                    const result=original.apply(this,args);
                    if(!this.isContextLost())window.buildingDraws++;
                    return result;
                };
            }
        """)
        f.enter('/buildings?lat=12.9716&lon=77.5946&span=1800')
        page=f.page
        status=page.locator('.cb-current')
        canvas=page.locator('canvas[aria-label="Interactive city building map"]')
        flat=page.locator('canvas[aria-label="Interactive 2D city building map"]')
        def drawn():
            page.wait_for_function("""()=>{const d=document.querySelector('.cb-current').dataset;
                return d.graphics==='ready'&&Number(d.drawnCount)>0&&Number(d.selectedTiles)>0&&d.readyTiles===d.selectedTiles}""",timeout=TIMEOUT)
        drawn()
        if flat.is_visible():
            assert not require_3d
            print('buildings context: initial 2D fallback rendered (no 3D pass)',flush=True)
            return
        extension=canvas.evaluate("""el=>{const gl=el.getContext('webgl2');
            window.contextFixture=gl.getExtension('WEBGL_lose_context');return !!window.contextFixture}""")
        assert extension,'WebGL context-loss extension unavailable for real renderer test'
        # Select an actual outline; the current city-centre viewport has
        # many mapped records. Use the first selectable center-near point.
        inspector=page.get_by_role('complementary',name='Selected building')
        box=canvas.bounding_box()
        for dx,dy in [(0,0),(-.1,0),(.1,0),(0,-.1),(0,.1),(-.15,-.15),(.15,.15)]:
            canvas.click(position={'x':box['width']*(.5+dx),'y':box['height']*(.5+dy)})
            if inspector.is_visible():break
        expect(inspector).to_be_visible()
        selected=inspector.get_by_role('link',name='Open source geometry',exact=False).get_attribute('href')
        center=page.locator('.cb-hud').inner_text().splitlines()[-1]
        span=status.get_attribute('data-view-span')
        count=status.get_attribute('data-drawn-count')
        draws=lambda:page.evaluate('()=>window.buildingDraws')
        assert draws()>0
        requests=f.counts.get('/api/buildings',0)
        def lose():
            canvas.evaluate("el=>{window.contextFixture=el.getContext('webgl2').getExtension('WEBGL_lose_context');window.contextFixture.loseContext()}")
            expect(status).to_have_attribute('data-graphics','lost',timeout=TIMEOUT)
            assert canvas.evaluate("el=>el.getContext('webgl2').isContextLost()")
            expect(status).to_have_attribute('data-ready-tiles','0')
            expect(status).to_have_attribute('data-drawn-count','0')
            expect(status).to_contain_text('3D graphics unavailable')
            expect(page.get_by_role('button',name='Use 2D map')).to_be_visible()
            assert inspector.get_by_role('link',name='Open source geometry',exact=False).get_attribute('href')==selected
        for _ in range(2):
            lose()
            stopped=draws();page.wait_for_timeout(200);assert draws()==stopped
            canvas.evaluate('()=>window.contextFixture.restoreContext()')
            drawn()
            assert draws()>stopped,'ready reported without new GPU draw commands'
            assert f.counts.get('/api/buildings',0)==requests,'restoration unnecessarily refetched loaded tiles'
            assert not canvas.evaluate("el=>el.getContext('webgl2').isContextLost()")
            assert status.get_attribute('data-drawn-count')==count
            assert page.locator('.cb-hud').inner_text().splitlines()[-1]==center
            assert status.get_attribute('data-view-span')==span
            assert inspector.get_by_role('link',name='Open source geometry',exact=False).get_attribute('href')==selected
            expect(page.get_by_role('button',name='Use 2D map')).to_be_hidden()
        # The third graphics reset is intentionally left lost. A 2D fallback
        # must keep current center, span, and selected building on the same page.
        lose()
        page.get_by_role('button',name='Use 2D map').click()
        expect(flat).to_be_visible();expect(canvas).to_be_hidden()
        drawn()
        assert page.locator('.cb-hud').inner_text().splitlines()[-1]==center
        assert status.get_attribute('data-view-span')==span
        assert inspector.get_by_role('link',name='Open source geometry',exact=False).get_attribute('href')==selected
        expect(flat).to_be_focused()
        # A late restoration from the destroyed WebGL engine cannot change
        # state or take ownership back from the functioning 2D view.
        page.wait_for_timeout(200)
        page.evaluate('()=>window.contextFixture.restoreContext()')
        page.wait_for_timeout(400)
        expect(flat).to_be_visible();expect(status).to_have_attribute('data-graphics','ready')
        flat.press('ArrowRight')
        expect(page.locator('.cb-hud')).not_to_contain_text(center)
        drawn()
        print('buildings context: two real WebGL resets restore fresh frames; permanent loss switches to preserved 2D view',flush=True)
    finally:
        f.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--browser', choices=['chromium', 'firefox', 'webkit'], default='chromium')
    parser.add_argument('--executable', help='Optional local browser executable for isolated testing')
    parser.add_argument('--case', choices=['access-keyboard','home','city','central','west','sadashivanagar-skywalk','ashok-nagar-gate','mayo-hall','eva-mall','st-patrick-church','garuda-mall','marksquare','marksquare-north','umiya-landmark','st-marks-cathedral','prestige-minsk','fatima-block','gopalan-arcade','gopalan-arcade-east','royal-meenakshi','royal-meenakshi-west','narayana-nethralaya','parsec-jayanagar','shantinagar-ttmc','shantinagar-bmtc-hq','childrens-library','cubbon-woodland','national-flag-park','ride-deep-links','ride-return','weather','bmtc','ride-horn','cockpit-focus','ride-modal','ride-modal-mobile','reminder-capacity','atlas','film','film-readiness','atlas-manifest','atlas-discover','atlas-cache','atlas-keyboard','atlas-worker','film-worker','buildings3d','buildings2d','buildings-deadline','buildings-context'],
                        help='Run just one case when investigating a failed check')
    args = parser.parse_args()
    with sync_playwright() as p:
        options = {'headless': True}
        if args.executable:
            options['executable_path'] = args.executable
        if args.browser == 'chromium':
            options['args'] = ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle',
                               '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio']
        browser = getattr(p, args.browser).launch(**options)
        require_3d = args.browser == 'chromium'
        cases = {
            'access-keyboard': lambda b,u,c:test_access_keyboard(b),
            'home': lambda b,u,c:test_home(b,u,c),
            'city': lambda b,u,c:test_ride(b,u,c,'city',require_3d),
            'central': lambda b,u,c:test_ride(b,u,c,'central',require_3d),
            'west': lambda b,u,c:test_ride(b,u,c,'west',require_3d),
            'sadashivanagar-skywalk': lambda b,u,c:test_sadashivanagar_skywalk(b,u,c,require_3d),
            'ashok-nagar-gate': lambda b,u,c:test_ashok_nagar_gate(b,u,c,require_3d),
            'mayo-hall': lambda b,u,c:test_mayo_hall(b,u,c,require_3d),
            'eva-mall': lambda b,u,c:test_eva_mall(b,u,c,require_3d),
            'marksquare': lambda b,u,c:test_marksquare(b,u,c,require_3d),
            'marksquare-north': lambda b,u,c:test_marksquare_north(b,u,c,require_3d),
            'umiya-landmark': lambda b,u,c:test_umiya_landmark(b,u,c,require_3d),
            'st-marks-cathedral': lambda b,u,c:test_st_marks_cathedral(b,u,c,require_3d),
            'prestige-minsk': lambda b,u,c:test_prestige_minsk(b,u,c,require_3d),
            'fatima-block': lambda b,u,c:test_fatima_block(b,u,c,require_3d),
            'gopalan-arcade': lambda b,u,c:test_gopalan_arcade(b,u,c,require_3d),
            'gopalan-arcade-east': lambda b,u,c:test_gopalan_arcade_east(b,u,c,require_3d),
            'royal-meenakshi': lambda b,u,c:test_royal_meenakshi(b,u,c,require_3d),
            'royal-meenakshi-west': lambda b,u,c:test_royal_meenakshi_west(b,u,c,require_3d),
            'narayana-nethralaya': lambda b,u,c:test_narayana_nethralaya(b,u,c,require_3d),
            'parsec-jayanagar': lambda b,u,c:test_parsec_jayanagar(b,u,c,require_3d),
            'shantinagar-ttmc': lambda b,u,c:test_shantinagar_ttmc(b,u,c,require_3d),
            'shantinagar-bmtc-hq': lambda b,u,c:test_shantinagar_bmtc_hq(b,u,c,require_3d),
            'childrens-library': lambda b,u,c:test_childrens_library(b,u,c,require_3d),
            'cubbon-woodland': lambda b,u,c:test_cubbon_woodland(b,u,c,require_3d),
            'national-flag-park': lambda b,u,c:test_national_flag_park(b,u,c,require_3d),
            'garuda-mall': lambda b,u,c:test_garuda_mall(b,u,c,require_3d),
            'st-patrick-church': lambda b,u,c:test_st_patrick_church(b,u,c,require_3d),
            'ride-deep-links': lambda b,u,c:test_ride_deep_links(b,u,c,require_3d),
            'ride-return': lambda b,u,c:test_ride_return(b,u,c,require_3d),
            'weather': lambda b,u,c:test_weather_freshness(b,u,c,require_3d),
            'bmtc': lambda b,u,c:test_bmtc_recovery(b,u,c,require_3d),
            'ride-horn': lambda b,u,c:test_ride_horn(b,u,c,require_3d),
            'cockpit-focus': lambda b,u,c:test_cockpit_focus(b,u,c,require_3d),
            'ride-modal': lambda b,u,c:test_ride_modal(b,u,c,False,require_3d),
            'ride-modal-mobile': lambda b,u,c:test_ride_modal(b,u,c,True,require_3d),
            'reminder-capacity': lambda b,u,c:test_reminder_capacity(b,u,c,require_3d),
            'atlas': lambda b,u,c:test_atlas(b,u,c,False,require_3d),
            'film': lambda b,u,c:test_atlas(b,u,c,True,require_3d),
            'film-readiness': lambda b,u,c:test_film_readiness(b,u,c,require_3d),
            'atlas-manifest': lambda b,u,c:test_atlas_manifest(b,u,c,require_3d),
            'atlas-discover': lambda b,u,c:test_atlas_discover(b,u,c,require_3d),
            'atlas-cache': lambda b,u,c:test_atlas_cache(b,u,c,require_3d),
            'atlas-keyboard': lambda b,u,c:test_atlas_keyboard(b,u,c,require_3d),
            'atlas-worker': lambda b,u,c:test_worker_recovery(b,u,c,False,require_3d),
            'film-worker': lambda b,u,c:test_worker_recovery(b,u,c,True,require_3d),
            'buildings3d': lambda b,u,c:test_buildings(b,u,c,False,require_3d),
            'buildings2d': lambda b,u,c:test_buildings(b,u,c,True,require_3d),
            'buildings-deadline': lambda b,u,c:test_buildings_deadline(b,u,c),
            'buildings-context': lambda b,u,c:test_building_context(b,u,c,require_3d),
        }
        try:
            for name, case in cases.items():
                if args.case and args.case != name:
                    continue
                # The keyboard case provisions separate numeric/mixed
                # credentials per mobile profile and owns its own servers.
                if name=='access-keyboard':
                    case(browser,None,None)
                    continue
                # Each case gets fresh server state, including its own access
                # limiter and keys, without bypassing the protected entry path.
                server, log, base, code = start_server()
                try:
                    case(browser, base, code)
                finally:
                    stop_server(server, log)
        finally:
            browser.close()


if __name__ == '__main__':
    main()
