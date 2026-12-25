#!/usr/bin/env python3
"""Exercise the public Atlas under the actual GitHub Pages repository prefix.
Only local files and a disposable loopback HTTP server are used.
"""
import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('--executable',help='Optional Chromium executable override')
args=parser.parse_args()

class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

with TemporaryDirectory(prefix='namooru-pages-') as directory:
    Path(directory,'namooru-RCB').symlink_to(ROOT, target_is_directory=True)
    with ThreadingHTTPServer(('127.0.0.1',0),partial(QuietHandler,directory=directory)) as server:
        thread=Thread(target=server.serve_forever,daemon=True)
        thread.start()
        base=f'http://127.0.0.1:{server.server_port}/namooru-RCB/'
        try:
            with sync_playwright() as pw:
                browser=pw.chromium.launch(executable_path=args.executable,args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
                context=browser.new_context(viewport={'width':1200,'height':820},reduced_motion='reduce',permissions=['clipboard-read','clipboard-write'])
                origin=urlsplit(base).netloc
                context.route('**/*',lambda r: r.continue_() if urlsplit(r.request.url).netloc==origin else r.abort())
                page=context.new_page()
                page.set_default_timeout(75000)
                failures=[]
                page.on('pageerror',lambda e:failures.append(str(e)))
                page.on('response',lambda r:failures.append(f'{r.status} {r.url}') if r.status>=400 and urlsplit(r.url).netloc==origin and '/atlas/' in r.url else None)
                # The profile showcase is the default Pages entry, using the
                # same three links and five section IDs as its shared template.
                page.goto(base+'?utm_source=portfolio#what',wait_until='domcontentloaded')
                assert page.url==base+'?utm_source=portfolio#what'
                assert page.get_by_role('heading',level=1,name='namooru-RCB').is_visible()
                page.goto(base,wait_until='domcontentloaded')
                assert page.url==base
                assert page.get_by_role('heading',level=1,name='namooru-RCB').is_visible()
                assert page.locator('.hero-actions a').all_text_contents()==['View on Github','Live Preview','Play Game']
                assert page.locator('.hero-actions a').evaluate_all('(links)=>links.map(a=>a.getAttribute("href"))')==[
                    'https://github.com/Siddhubn/namooru-RCB','atlas/','https://namooru-rcb.vercel.app/play']
                assert page.locator('.site-nav a').evaluate_all('(links)=>links.map(a=>a.getAttribute("href"))')==['#what','#used','#run','#stack','#future']
                assert page.locator('.section-index').all_text_contents()==['01','02','03','04','05']
                assert page.locator('body').evaluate('(e)=>getComputedStyle(e).backgroundColor')=='rgb(11, 11, 11)'
                page.get_by_role('link',name='Run locally').click()
                assert page.url==base+'#run'
                page.get_by_role('button',name='Copy install commands').click()
                page.wait_for_function("document.querySelector('button[commandfor=cmd-install]').hasAttribute('data-copied')")
                copied=page.evaluate('navigator.clipboard.readText()')
                assert 'git clone https://github.com/Siddhubn/namooru-RCB.git' in copied and 'npm ci' in copied
                mobile=context.new_page()
                mobile.set_viewport_size({'width':390,'height':844})
                mobile.goto(base,wait_until='domcontentloaded')
                assert mobile.get_by_role('heading',level=1,name='namooru-RCB').is_visible()
                assert mobile.locator('.hero-actions a').count()==3
                assert mobile.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
                mobile.close()
                # Independently verify the public preview button reaches the
                # actual relocated experience; no private Vercel authentication.
                page.get_by_role('link',name='Live Preview').click()
                page.wait_for_url(base+'atlas/')
                assert page.locator('#signal-watch').count()==1
                print('PASS showcase navigation, copy control, mobile layout and preview link',flush=True)
                query='?view=explore&mode=real&lat=12.972&lon=77.595&layers=buildings%2Croads#viewport'
                page.goto(base+query,wait_until='commit')
                page.wait_for_url(base+'atlas/'+query)
                page.wait_for_function('Number(document.body.dataset.renderTriangles)>10000',timeout=75000)
                assert page.locator('#search').is_visible()
                assert page.get_by_role('link',name='© OpenStreetMap contributors').is_visible()
                assert page.locator('body').get_attribute('data-mode')=='real'
                page.wait_for_function("!document.querySelector('#signal-open').disabled")
                page.locator('#signal-open').click()
                page.wait_for_function("document.body.dataset.signal==='active'",timeout=75000)
                assert page.locator('#signal-sector').is_visible()
                assert not failures,failures
                print('PASS public prefixed Pages share link, real Atlas rendering and City Signal',flush=True)
                browser.close()
        finally:
            server.shutdown()
            thread.join(timeout=5)
