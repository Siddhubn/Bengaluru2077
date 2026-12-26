#!/usr/bin/env python3
"""Sweep the real city renderer on a disposable gated localhost (#1554)."""
import importlib.util
import json
from pathlib import Path
import subprocess
import tempfile
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('smoke_browser', ROOT/'scripts/smoke-browser.py')
smoke=importlib.util.module_from_spec(spec);spec.loader.exec_module(smoke)
with tempfile.TemporaryDirectory() as tmp:
    output=Path(tmp)/'road-app.js'
    subprocess.run(['node','scripts/diagnose-road-app-build.mjs',str(output)],cwd=ROOT,check=True)
    server,log,base,code=smoke.start_server()
    try:
        with sync_playwright() as p:
            browser=p.chromium.launch(headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--mute-audio'])
            f=smoke.Fixture(browser,base,code)
            try:
                f.enter('/')
                f.page.wait_for_url(base+'/')
                f.page.route(base+'/road-render-probe',lambda route:route.fulfill(status=200,content_type='text/html',body='<html><body></body></html>'))
                f.page.goto(base+'/road-render-probe')
                f.page.set_viewport_size({'width':1600,'height':850})
                f.page.add_script_tag(path=str(output))
                result=f.page.evaluate('()=>window.runRoadAppDiagnostic()')
                print(json.dumps(result,indent=2),flush=True)
            finally:
                f.close();browser.close()
    finally:
        smoke.stop_server(server,log)
