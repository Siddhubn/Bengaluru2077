#!/usr/bin/env python3
"""Isolated screenshot-free SW GPU road strip A/B probe (#1554)."""
import json
from pathlib import Path
import subprocess
import tempfile
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]
with tempfile.TemporaryDirectory() as tmp:
    output=Path(tmp)/'road-render.js'
    subprocess.run([str(ROOT/'node_modules/.bin/esbuild'),str(ROOT/'scripts/diagnose-road-render.ts'),'--bundle','--platform=browser','--format=iife',f'--outfile={output}'],cwd=ROOT,check=True)
    with sync_playwright() as p:
        browser=p.chromium.launch(headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--mute-audio'])
        page=browser.new_page(viewport={'width':1600,'height':850})
        page.set_content('<html><body></body></html>')
        page.add_script_tag(path=str(output))
        result=page.evaluate('()=>window.runRoadRenderDiagnostic()')
        print(json.dumps(result,indent=2),flush=True)
        browser.close()
