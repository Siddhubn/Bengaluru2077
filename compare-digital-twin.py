"""Matched real-browser captures for the previous and current static site."""
import argparse
import json
from pathlib import Path
from urllib.parse import urlencode
from playwright.sync_api import sync_playwright

p=argparse.ArgumentParser(description=__doc__)
p.add_argument('--before',required=True)
p.add_argument('--after',required=True)
p.add_argument('--chromium')
p.add_argument('--output',type=Path,required=True)
a=p.parse_args()
a.output.mkdir(exist_ok=True,parents=True)

cues=[
 ('01-metro-overview',12.970,77.638,13200,.58,'metro',14),
 ('02-hsr-edge',12.9343,77.6227,1600,1.02,'real',14),
 ('03-whitefield',12.9810,77.7475,1850,1.03,'real',14),
 ('04-mg-road-low',12.9752,77.6091,210,1.49,'roads',18),
 ('05-majestic-rail',12.9774,77.5713,1550,.98,'metro',14),
 ('06-ulsoor',12.9843,77.6191,1100,.99,'green',14),
 ('07-vidhana',12.97962,77.59067,270,1.08,'signal',18),
 ('08-night',12.9719,77.5964,1600,1.12,'neon',21),
 ('09-lalbagh-scan',12.95001,77.58484,240,1.04,'signal',16),
 ('10-central-reality',12.9716,77.5946,2200,1.02,'real',14),
 ('11-surface-model',12.9744,77.6135,5750,.75,'natural',14),
]
rows={}
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=a.chromium,args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
 for tag,url in [('before',a.before),('after',a.after)]:
  ctx=b.new_context(viewport={'width':1140,'height':740}, reduced_motion='reduce', device_scale_factor=1)
  page=ctx.new_page()
  for name,lat,lon,d,polar,mode,hour in cues:
   query=urlencode(dict(view='explore',lat=lat,lon=lon,distance=d,polar=polar,az=.76,mode=mode,hour=hour))
   page.goto(url+'?'+query,timeout=60000)
   page.wait_for_function("Number(document.body.dataset.renderTriangles)>10000",timeout=60000)
   if name in ['03-whitefield','05-majestic-rail','06-ulsoor','09-lalbagh-scan']:
    page.wait_for_function("Number(document.body.dataset.tileCount)>=2",timeout=30000)
   if mode=='natural': page.locator('#surface-credit').wait_for(state='visible',timeout=25000)
   page.screenshot(path=a.output/(tag+'-'+name+'.jpg'),type='jpeg',quality=82,timeout=60000)
   rows[tag+'-'+name]=page.locator('body').evaluate('e=>({...e.dataset})')
  ctx.close()
 b.close()
(a.output/'metrics.json').write_text(json.dumps(rows,indent=2))
print(json.dumps(rows,indent=2))
