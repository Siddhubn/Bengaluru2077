#!/usr/bin/env python3
"""Opt-in browser benchmark of the real city ride. No credentials in output.
Requires Python Playwright and a running production build. See benchmark docs."""
import argparse
import json
import math
import os
import pathlib
import platform
import shutil
import sys
import time
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright, Error as BrowserError

STARTS = ('majestic', 'grade-40696221', 'indiranagar-metro')
PROFILES = {
    'desktop': {'viewport': {'width': 1280, 'height': 720}, 'device_scale_factor': 1},
    'mobile': {'viewport': {'width': 844, 'height': 390}, 'device_scale_factor': 2,
               'is_mobile': True, 'has_touch': True,
               'user_agent': 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36'},
}
CANVAS = '.ride-canvas'
POS = """() => {const c=document.querySelector('.ride-canvas');return c?.dataset.riderX===undefined?null:[Number(c.dataset.riderX),Number(c.dataset.riderZ)]}"""

def snapshot(page):
    return page.evaluate("""() => {
      const bench=window.__namooruRideBenchmark;
      if(!bench) throw Error('Missing benchmark diagnostics');
      const c=document.querySelector('.ride-canvas'),d=c.dataset;
      const m=performance.memory;
      return {...bench.snapshot(),view:{width:c.width,height:c.height,roadTiles:Number(d.cityRoadTiles||0),
        buildings:Number(d.cityBuildings||0),riderX:Number(d.riderX),riderZ:Number(d.riderZ),
        vehicles:Number(d.cityVehicles||0),surface:d.rideSurface},jsHeapBytes:m?.usedJSHeapSize??null};
    }""")

def wait_scene(page, timeout):
    page.wait_for_function("""() => {
       const b=window.__namooruRideBenchmark,c=document.querySelector('.ride-canvas');
       return !!b?.snapshot().timings['launch.firstRender']&&Boolean(c?.dataset.riderX);
    }""", polling=250, timeout=timeout)

def settle(page, seconds):
    page.wait_for_timeout(seconds * 1000)

def context_auth(context, base, code, destination):
    if not code:
        return
    # Browser session cookies are attached by Playwright's context request.
    # Do not load a game page before measuring cold navigation.
    response = context.request.post(base + '/access', form={'code': code, 'next': destination},
        headers={'Origin': base, 'Sec-Fetch-Site': 'same-origin'}, max_redirects=0, timeout=30000)
    if response.status != 303:
        raise RuntimeError(f'Access fixture sign-in did not return redirect ({response.status})')

def device_data(page):
    return page.evaluate("""() => {
      const c=document.querySelector('.ride-canvas'),gl=c.getContext('webgl2'), ext=gl?.getExtension('WEBGL_debug_renderer_info');
      return {userAgent:navigator.userAgent,platform:navigator.platform,cores:navigator.hardwareConcurrency,
        deviceMemoryGB:navigator.deviceMemory??null,dpr:devicePixelRatio,viewport:[innerWidth,innerHeight],
        renderer:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):gl?.getParameter(gl.RENDERER)??null,
        input:document.querySelector('.ride')?.dataset.input,rotationRequired:document.querySelector('.ride')?.dataset.rotationRequired};
    }""")

def drive(page, context, profile, seconds, timeout):
    page.evaluate("window.__namooruRideBenchmark.reset()")
    start = page.evaluate(POS)
    began = time.perf_counter()
    if profile == 'mobile':
        button = page.get_by_role('button', name='Accelerate', exact=True)
        button.wait_for(state='visible', timeout=timeout)
        box = button.bounding_box()
        if not box:
            raise RuntimeError('Mobile throttle is unavailable')
        cdp = context.new_cdp_session(page)
        cdp.send('Input.dispatchTouchEvent', {'type':'touchStart','touchPoints':[{'x':box['x']+box['width']/2,'y':box['y']+box['height']/2}]})
        try: settle(page, seconds)
        finally:
            cdp.send('Input.dispatchTouchEvent', {'type':'touchEnd','touchPoints':[]})
            cdp.detach()
    else:
        page.locator(CANVAS).focus()
        page.keyboard.down('w')
        try: settle(page, seconds)
        finally: page.keyboard.up('w')
    end = page.evaluate(POS)
    result = snapshot(page)
    result['wallSeconds'] = round(time.perf_counter()-began,2)
    result['displacementMetres'] = round(math.dist(start,end),2) if start and end else None
    result['movementVerified'] = (result['displacementMetres'] or 0) >= 2
    return result

def jump(page, target, timeout):
    before = page.evaluate(POS)
    page.evaluate("window.__namooruRideBenchmark.reset()")
    started = time.perf_counter()
    button = page.get_by_role('button', name='Find a place', exact=True)
    button.click(timeout=timeout)
    field = page.get_by_role('combobox', name='Search locations')
    field.fill(target)
    option=page.get_by_role('listbox',name='Matching ride locations').get_by_role('option').first
    option.wait_for(state='visible',timeout=timeout)
    selected=option.inner_text().splitlines()[0]
    # ID is an exact searchable alias; use keyboard submit as a player would.
    field.press('Enter')
    page.wait_for_function("""before => {
       const c=document.querySelector('.ride-canvas'),x=Number(c?.dataset.riderX),z=Number(c?.dataset.riderZ);
       const trigger=document.querySelector('button[aria-label="Find a place"]');
       return Number.isFinite(x)&&Number.isFinite(z)&&Math.hypot(x-before[0],z-before[1])>100&&trigger&&!trigger.disabled;
    }""",arg=before,polling=250,timeout=timeout)
    return {'target':target,'selected':selected,'spawnWallMs':round((time.perf_counter()-started)*1000)}

def run_case(browser, args, profile, quality, first, progress):
    case={'profile':profile,'quality':quality,'coldStart':first,'status':'running','drives':[],'jumps':[]}
    progress(case)
    context=browser.new_context(**PROFILES[profile])
    page=context.new_page()
    page.set_default_timeout(args.timeout * 1000)
    errors=[]; status_errors=[]
    fixture=os.environ.get('RIDE_BENCHMARK_PASSCODE')
    phase='local session preparation'
    def page_error(error):
        message=str(error)
        if fixture:message=message.replace(fixture,'[redacted]')
        errors.append(message[:300])
    page.on('pageerror',page_error)
    page.on('response',lambda response:status_errors.append({'path':urlsplit(response.url).path,'status':response.status})
            if response.status>=400 and urlsplit(response.url).netloc==urlsplit(args.base).netloc else None)
    try:
        destination='/play?benchmark=1&start='+first
        context_auth(context,args.base,fixture,destination)
        phase='cold navigation'
        prefs=json.dumps({'quality':quality,'weather':'Day','street':'On','controls':'Auto'})
        context.add_init_script(f"localStorage.setItem('blr-ride-prefs-2', {json.dumps(prefs)})")
        started=time.perf_counter()
        response=page.goto(args.base+destination,wait_until='domcontentloaded',timeout=args.timeout*1000)
        if not response or not response.ok or '/access' in page.url:
            raise RuntimeError('Game navigation failed or requires RIDE_BENCHMARK_PASSCODE')
        phase='first frame'
        wait_scene(page,args.timeout*1000)
        case['coldFirstFrameObservedMs']=round((time.perf_counter()-started)*1000)
        case['device']=device_data(page)
        if case['device']['rotationRequired']=='true':
            raise RuntimeError('Landscape profile did not enter the ride')
        settle(page,args.settle_seconds)
        case['cold']=snapshot(page)
        progress(case); print(f"  Cold frame observed: {case['coldFirstFrameObservedMs']} ms",flush=True)
        phase='drive '+first
        case['drives'].append({'start':first,**drive(page,context,profile,args.ride_seconds,args.timeout*1000)})
        progress(case); print(f"  Drive {first}: {case['drives'][-1]['displacementMetres']} m",flush=True)
        remaining=[place for place in STARTS if place!=first]
        # Real UI spawn requests inside the same session exercise eviction and
        # decoded-tile reuse. A revisit after far-away trips can exceed budgets.
        for target in [remaining[0],first,remaining[1],first]:
            phase='jump '+target
            info=jump(page,target,args.timeout*1000)
            settle(page,args.settle_seconds)
            case['jumps'].append({**info,**snapshot(page)})
            progress(case); print(f"  Jump {target}: {info['spawnWallMs']} ms",flush=True)
            if target!=first:
                phase='drive '+target
                case['drives'].append({'start':target,**drive(page,context,profile,args.ride_seconds,args.timeout*1000)})
                progress(case); print(f"  Drive {target}: {case['drives'][-1]['displacementMetres']} m",flush=True)
        case['status']='completed'
    except (BrowserError, RuntimeError) as exc:
        case['status']='incomplete'
        # Playwright request diagnostics can contain private HTTP headers. Do
        # not copy them into the shareable benchmark artifact.
        case['error']=f'{phase}: {type(exc).__name__}' if isinstance(exc,BrowserError) else str(exc)[:500]
    finally:
        case['pageErrors']=errors
        case['httpErrors']=status_errors
        context.close()
        progress(case)
    return case

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--base',default=os.environ.get('RIDE_URL','http://127.0.0.1:8195'))
    parser.add_argument('--browser',default=os.environ.get('CHROME') or shutil.which('chromium') or shutil.which('google-chrome'))
    parser.add_argument('--profiles',nargs='+',choices=PROFILES,default=list(PROFILES))
    parser.add_argument('--qualities',nargs='+',choices=['Low','High'],default=['Low','High'])
    parser.add_argument('--cold-starts',nargs='+',choices=STARTS,default=['majestic'],
                        help='Start each fresh browser case here; use all three for separate cold-launch readings.')
    parser.add_argument('--ride-seconds',type=float,default=45)
    parser.add_argument('--settle-seconds',type=float,default=8)
    parser.add_argument('--timeout',type=int,default=120)
    parser.add_argument('--software',action='store_true',help='Explicitly force software WebGL (not GPU/device results)')
    parser.add_argument('--headed',action='store_true')
    parser.add_argument('--output',type=pathlib.Path,default=pathlib.Path('/tmp/namooru-city-benchmark.json'))
    args=parser.parse_args()
    args.base=args.base.rstrip('/')
    origin=urlsplit(args.base)
    if origin.scheme not in ('http','https') or not origin.netloc or origin.username or origin.password or origin.path or origin.query or origin.fragment:parser.error('--base must be an HTTP(S) origin without credentials/path/query')
    if min(args.ride_seconds,args.settle_seconds,args.timeout)<=0:parser.error('Durations must be positive')
    launch_args=['--no-sandbox']
    if args.software:launch_args+=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']
    report={'schema':1,'hostPlatform':platform.platform(),'softwareRequested':args.software,'headless':not args.headed,
            'runTimestampUTC':time.strftime('%Y-%m-%dT%H:%M:%SZ',time.gmtime()),'rideSeconds':args.ride_seconds,
            'settleSeconds':args.settle_seconds,'cases':[]}
    args.output.parent.mkdir(parents=True,exist_ok=True)
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=args.browser,args=launch_args,headless=not args.headed)
        report['browserVersion']=browser.version
        try:
            for profile in args.profiles:
                for quality in args.qualities:
                    for first in args.cold_starts:
                        print(f'Benchmark {profile}/{quality}/{first}',flush=True)
                        # Keep completed phase evidence even if a later
                        # long-running hardware case is interrupted.
                        position=len(report['cases'])
                        def save_partial(case):
                            if len(report['cases'])==position:report['cases'].append(case)
                            else:report['cases'][position]=case
                            temp=args.output.with_suffix(args.output.suffix+'.tmp')
                            temp.write_text(json.dumps(report,indent=2)+'\n')
                            temp.replace(args.output)
                        case=run_case(browser,args,profile,quality,first,save_partial)
                        print(f"{case['status']} drives={len(case['drives'])} jumps={len(case['jumps'])}",flush=True)
        finally: browser.close()
    print(f'Report: {args.output}',flush=True)
    if any(c['status']!='completed' or c['pageErrors'] or c['httpErrors'] for c in report['cases']):
        sys.exit(1)
if __name__=='__main__':
    main()
