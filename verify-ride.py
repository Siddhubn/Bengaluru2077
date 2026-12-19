#!/usr/bin/env python3
"""Browser smoke/measurements. Run npm run build && npm start before invoking."""
import json, os, pathlib, statistics, time
from playwright.sync_api import sync_playwright
BASE=os.environ.get('RIDE_URL','http://127.0.0.1:8194')
OUT=pathlib.Path(os.environ.get('RIDE_EVIDENCE','/tmp/bengaluru-ride-evidence'))
OUT.mkdir(parents=True,exist_ok=True)
args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=os.environ.get('CHROME'),args=args)
 print('Chromium',browser.version,flush=True)
 record={'record_video_dir':str(OUT),'record_video_size':{'width':1280,'height':800}} if os.environ.get('RIDE_RECORD')=='1' else {}
 context=browser.new_context(viewport={'width':1280,'height':800},**record)
 page=context.new_page()
 errors=[]; bad=[]; warnings=[]
 page.on('pageerror', lambda error:errors.append(str(error)))
 page.on('response', lambda response:bad.append({'status':response.status,'url':response.url}) if response.status>=400 else None)
 page.on('console', lambda msg:warnings.append(msg.text) if msg.type=='error' else None)
 start=time.perf_counter()
 assert page.goto(BASE+'/play').ok
 page.wait_for_selector('.speed strong',timeout=30000)
 ready_ms=round((time.perf_counter()-start)*1000)
 page.get_by_role('button',name='Street details',exact=True).click()
 details=page.get_by_role('region',name='Street infrastructure')
 assert '44 mapped signal nodes' in details.inner_text()
 assert 'Museum of Art and Photography' in details.inner_text()
 underpass=details.get_by_role('link',name='K.R. Circle Underpass ↗',exact=True).get_attribute('href')
 assert underpass and underpass.endswith('&cutaway=1')
 page.screenshot(path=str(OUT/'street-details.png'))
 details.get_by_role('button',name='View Vidhana Soudha in the ride',exact=True).click()
 bview=page.get_by_role('region',name='Building view')
 bview.get_by_role('heading',name='Vidhana Soudha',exact=True).wait_for()
 page.wait_for_timeout(450)
 page.screenshot(path=str(OUT/'vidhana-building-view.png'))
 bview.get_by_role('button',name='Back to the ride',exact=True).click()
 assert not bview.is_visible()
 assert page.get_by_label('Start',exact=True).input_value()=='vidhana'

 page.get_by_label('Route',exact=True).select_option(label='MG Road')
 page.get_by_text('km mapped route',exact=False).wait_for(timeout=12000);route_text=page.locator('.route-output').inner_text();print('NAV',route_text,flush=True);assert 'km mapped route' in route_text,route_text
 page.locator('.ride-canvas').focus()
 page.evaluate("window.frames=[];let last=0,start=performance.now();function measure(t){if(last)window.frames.push(t-last);last=t;if(t-start<5000||window.frames.length<8&&t-start<14000)requestAnimationFrame(measure)}requestAnimationFrame(measure)")
 page.keyboard.down('w')
 page.wait_for_function("Number(document.querySelector('.speed strong')?.textContent)>=20",timeout=24000)
 page.keyboard.up('w')
 speed=int(page.locator('.speed strong').inner_text());assert speed>=20, speed
 page.screenshot(path=str(OUT/'central-chase.png'))
 page.keyboard.down('s');page.wait_for_function("Number(document.querySelector('.speed strong')?.textContent)<=2",timeout=18000);page.keyboard.up('s')
 stopped=int(page.locator('.speed strong').inner_text());assert stopped<=2,stopped
 page.keyboard.press('c');assert page.get_by_role('button',name='Camera: Rider').is_visible()
 page.screenshot(path=str(OUT/'central-rider.png'))
 page.keyboard.press('Escape');assert page.get_by_text('Ride paused').is_visible()
 page.get_by_role('button',name='Resume').click();assert not page.get_by_text('Ride paused').is_visible()
 page.get_by_role('button',name='Setup').click()
 page.get_by_label('Environment').select_option('Wet')
 page.get_by_text('Simulated wet road').wait_for()
 page.get_by_label('Quality').select_option('Low')
 page.get_by_role('button',name='Setup').click()
 page.get_by_label('Start',exact=True).select_option(label='MG Road')
 page.keyboard.press('r')
 page.locator('.ride-canvas').focus()
 page.keyboard.press('c');assert page.get_by_role('button',name='Camera: Map view').is_visible()
 page.screenshot(path=str(OUT/'central-map.png'))
 times=page.evaluate('window.frames')
 assert len(times)>0, 'No rendered frames sampled'
 perf={'ready_ms':ready_ms,'speed_after_throttle_kmh':speed,'speed_after_brake_kmh':stopped,'median_raf_ms':round(statistics.median(times),1),'samples':len(times),'p95_raf_ms':round(sorted(times)[int((len(times)-1)*.95)],1)}
 print(json.dumps(perf),flush=True)
 assert not errors,errors
 assert not bad,bad
 assert not warnings,warnings
 clip=page.video
 context.close()
 if clip: clip.save_as(str(OUT/'first-ride.webm'))
 mob=browser.new_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True,device_scale_factor=1)
 mob.goto(BASE+'/play');mob.wait_for_selector('.speed strong',timeout=30000)
 throttle=mob.get_by_role('button',name='Throttle')
 box=throttle.bounding_box();mob.mouse.move(box['x']+box['width']/2,box['y']+box['height']/2);mob.mouse.down();mob.wait_for_function("Number(document.querySelector('.speed strong')?.textContent)>=10",timeout=18000);mob.mouse.up()
 assert int(mob.locator('.speed strong').inner_text())>=10
 assert mob.evaluate('document.documentElement.scrollWidth === innerWidth')
 mob.screenshot(path=str(OUT/'central-mobile.png'))
 verify=browser.new_page(viewport={'width':1080,'height':700})
 for p in ['explore','cinematic']:
  assert verify.goto(BASE+'/'+p).ok
  frame=verify.frame_locator('iframe');frame.locator('#viewport canvas').wait_for(timeout=30000)
 assert verify.goto(BASE+underpass).ok
 verify.locator('#viewport canvas').wait_for(timeout=30000)
 cut=verify.locator('#infra-cutaway')
 assert cut.is_checked()
 verify.locator('#inspector').get_by_text('way 52032737',exact=True).wait_for(timeout=40000)
 assert verify.get_by_text('Layers & X-ray',exact=True).count()>=1
 cut.evaluate("el=>{el.closest('details').open=true;}")
 cut.uncheck()
 assert not cut.is_checked()
 cut.check()
 assert cut.is_checked()
 verify.screenshot(path=str(OUT/'kr-circle-cutaway.png'))
 assert verify.request.get(BASE+'/api/world').json()['externalProvider'] is False
 blocked=browser.new_page();blocked.add_init_script("const get=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(type,...args){return type==='webgl2'?null:get.call(this,type,...args)}")
 blocked.goto(BASE+'/play');blocked.get_by_role('heading',name='WebGL 2 is unavailable.',exact=False).wait_for()
 browser.close()
 print('PASS: desktop, touch, atlas, film, API, and graphics fallback',flush=True)
