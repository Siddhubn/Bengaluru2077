#!/usr/bin/env python3
"""Run: python scripts/atlas/benchmark-navigation.py CHECKOUT --chrome PATH [--trials 3] [--latency 60 --mbps 8].
Uses Chromium SwiftShader and an HTTP mirror. Injects observers in served JS only.
Render means first submitted/drawn matching building mesh, not presentation/GPU fencing.
"""
import argparse, json, statistics, threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright
p=argparse.ArgumentParser(description=__doc__)
p.add_argument('checkout',type=Path)
p.add_argument('--trials',type=int,default=3)
p.add_argument('--latency',type=int,default=0)
p.add_argument('--mbps',type=float,default=8)
p.add_argument('--chrome',help='Chromium executable (optional if installed with Playwright)')
a=p.parse_args()
root=a.checkout.resolve()
# Accept both the current repository layout and historical standalone checkouts.
if (root/'atlas'/'atlas-data.json').is_file():
    root=root/'atlas'
atlas=json.loads((root/'atlas-data.json').read_text())
targets=[next(p for p in atlas['places'] if p['featured'] and p.get('tile')==tile and p['category']!='metro') for tile in ('whitefield','electronic-city','airport','manyata')]
def trace(source):
    # Hooks keep renderer, scheduler and network behavior unchanged.
    pairs=[

      ("const abort=new AbortController();busy.set(tile.id,abort);","const abort=new AbortController();busy.set(tile.id,abort);window.__tileMark(tile.id,'load');"),
      ("const {payload,cached}=await getTile(tile,atlas.version??atlas.snapshot,abort.signal);","const {payload,cached}=await getTile(tile,atlas.version??atlas.snapshot,abort.signal);window.__tileMark(tile.id,'data',{cached});"),
      ("const {geom,features,stations,counts}=await build(payload,abort.signal);","const {geom,features,stations,counts}=await build(payload,abort.signal);window.__tileMark(tile.id,'build');"),
      ("mesh.onBeforeRender=()=>{","mesh.onBeforeRender=()=>{if(layer==='buildings')window.__tileMark(id,'draw',{epoch:window.__tileEpoch});"),
      ("cache.set(tile.id,", "window.__tileMark(tile.id,'add');cache.set(tile.id,"),
      ("if(!firstFrame){\n      firstFrame=renderedAt;", "if(!firstFrame){\n      window.__tileMark('*','first-frame');firstFrame=renderedAt;"),
      ("atlas=await response.json();","atlas=await response.json();window.__tileMark('*','manifest');"),
      ("if(q>=1)positionTween=null;", "if(q>=1){window.__tileMark('*','camera',{epoch:window.__tileEpoch});positionTween=null;}"),
      ("if(abort.signal.aborted)return;\n    tileErrors", "if(abort.signal.aborted){window.__tileMark(tile.id,'abort');return;}\n    window.__tileMark(tile.id,'error');tileErrors"),
    ]
    if "decodeMs,buildMs}=await build(tile" in source:
      pairs[0:3]=[
        ("busy.set(tile.id,{abort,priority,started:clock()});","busy.set(tile.id,{abort,priority,started:clock()});window.__tileMark(tile.id,'load');"),
        ("decodeMs,buildMs}=await build(tile,atlas.version??atlas.snapshot,abort.signal,priority);","decodeMs,buildMs,bytes}=await build(tile,atlas.version??atlas.snapshot,abort.signal,priority);window.__tileMark(tile.id,'build',{cached,decodeMs,buildMs,bytes});"),
      ]
      pairs=[(f,t) for f,t in pairs if f!="atlas=await response.json();"]
      pairs.append(("const a=await response.json();","const a=await response.json();window.__tileMark('*',file.includes('layout')?'layout':'manifest');"))
    if "if(reduced||acrossCity)" in source:
      pairs.append(("positionTween=null;orbit.target.copy(target);camera.position.copy(end);orbit.update();lastMove=clock();return;",
        "positionTween=null;orbit.target.copy(target);camera.position.copy(end);orbit.update();lastMove=clock();window.__tileMark('*','camera',{epoch:window.__tileEpoch});return;"))
    pairs.append(("renderer.render(scene,cin?camera:navigation.renderCamera());frames++;renderedAt=clock();",
      "renderer.render(scene,cin?camera:navigation.renderCamera());frames++;renderedAt=clock();window.__tilePresent();"))
    skipped=[]
    for f,t in pairs:
      if f not in source: skipped.append(f.strip())
      source=source.replace(f,t,1)
    if skipped: print(json.dumps({'missing_hooks':skipped}),flush=True)
    return source.encode()
main=trace((root/'main.js').read_text())
class Mirror(SimpleHTTPRequestHandler):
  def __init__(self,*args,**kw): super().__init__(*args,directory=root,**kw)
  def log_message(self,*args): pass
  def do_GET(self):
    path=self.path.split('?',1)[0]
    if path=='/main.js':
      self.send_response(200);self.send_header('Content-Type','text/javascript');self.end_headers();self.wfile.write(main);return
    return super().do_GET()

init="""window.__tileMarks=[];window.__tileEpoch=0;
window.__tileDraw={};window.__tilePresented={};window.__tileCameras={};
window.__tilePresent=()=>{
 const e=window.__tileEpoch;
 if(!window.__tilePresented[e]&&window.__tileCameras[e]){
  window.__tilePresented[e]=true;
  window.__tileMark('*','present',{epoch:e});
 }
};
window.__tileMark=(tile,event,extra={})=>{
 if(event==='camera')window.__tileCameras[extra.epoch]=true;
 if(event==='draw'){if(window.__tileDraw[tile]===extra.epoch)return;window.__tileDraw[tile]=extra.epoch;}
 window.__tileMarks.push({tile,event,t:performance.now(),...extra});
};"""
sample_js="""({tile,epoch})=>{
 const found=window.__tileMarks.find(m=>m.tile===tile&&m.event==='draw'&&m.epoch===epoch);
 if(!found)return null;
 const camera=window.__tileMarks.find(m=>m.event==='camera'&&m.epoch===epoch);
 return camera?Math.max(found.t,camera.t):null;
}"""
def run(page,url):
 errors=[]
 page.on('pageerror',lambda e: errors.append(str(e)))
 page.on('console',lambda m: print(json.dumps({'console':m.type,'message':m.text[:240]}),flush=True) if m.type=='error' else None)
 page.goto(url+'/?view=explore&mode=real',wait_until='domcontentloaded',timeout=45000)
 page.wait_for_function("window.__tileMarks.some(m=>m.tile==='central'&&m.event==='draw')",timeout=45000)
 page.wait_for_timeout(800)
 result=[]
 for target in targets+[targets[0]]:
   # Use the same publicly available select action each time, not an internal camera method.
   tile=target['tile']; place_id=target['id']
   place=page.locator('#place')
   place.locator(f'option[value="{place_id}"]').wait_for(state='attached',timeout=10000)
   mark=page.evaluate("""({id,tile})=>{
    const epoch=++window.__tileEpoch;
    const sel=document.getElementById('place');
    window.__tileMark(tile,'select',{epoch});sel.value=id;sel.dispatchEvent(new Event('change',{bubbles:true}));
    return window.__tileMarks.find(m=>m.event==='select'&&m.epoch===epoch);
   }""",{'id':place_id,'tile':tile})
   try: page.wait_for_function(sample_js,arg={'tile':tile,'epoch':mark['epoch']},timeout=8500)
   except Exception: pass
   d=page.evaluate("""({mark})=>{
    const all=window.__tileMarks.filter(m=>m.tile===mark.tile&&m.t>=mark.t);
    const stage=ev=>all.find(m=>m.event===ev);
    const latency=m=>m?+(m.t-mark.t).toFixed(1):null;
    const url='tile-'+mark.tile+'.json.gz';
    const requests=performance.getEntriesByType('resource').filter(m=>m.name.split('?')[0].endsWith(url)&&m.startTime>=mark.t);
    return {tile:mark.tile,epoch:mark.epoch,load:latency(stage('load')),data:latency(stage('data')),workerDone:latency(stage('build')),add:latency(stage('add')),draw:latency(stage('draw')),camera:latency(window.__tileMarks.find(m=>m.event==='camera'&&m.epoch===mark.epoch)),
     cameraFrame:latency(window.__tileMarks.find(m=>m.event==='present'&&m.epoch===mark.epoch)),
     networkMs:requests.map(m=>+m.duration.toFixed(1)),bytes:requests.map(m=>m.encodedBodySize),errors:all.filter(m=>m.event==='abort'||m.event==='error').length,cached:stage('data')?.cached??stage('build')?.cached,insideWorker:stage('build')?.decodeMs!==undefined?{obtainAndDecodeMs:stage('build').decodeMs,processAndBuildMs:stage('build').buildMs,bytes:stage('build').bytes}:null};
   }""",{'mark':mark})
   result.append(d)
   print(json.dumps({'trial_step':d}),flush=True)
   page.wait_for_timeout(400)
 boot=page.evaluate("""()=>Object.fromEntries(window.__tileMarks.filter(m=>(m.tile==='central'||m.tile==='*')&&!m.epoch).map(m=>[m.tile+':'+m.event,+m.t.toFixed(1)]))""")
 return {'boot':boot,'navigation':result,'pageErrors':errors}
with ThreadingHTTPServer(('127.0.0.1',0),Mirror) as server:
 threading.Thread(target=server.serve_forever,daemon=True).start()
 url=f'http://127.0.0.1:{server.server_port}'
 with sync_playwright() as play:
  browser=play.chromium.launch(executable_path=a.chrome,args=['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
  print(json.dumps({'checkout':str(root),'chrome':browser.version,'width':1080,'height':720,'dpr':1,'reducedMotion':False,'mode':'real','latency':a.latency,'mbps':a.mbps,'placeIds':[s['id'] for s in targets]}),flush=True)
  samples=[]
  for j in range(a.trials):
   with browser.new_context(viewport={'width':1080,'height':720},device_scale_factor=1) as ctx:
    page=ctx.new_page()
    page.add_init_script(init)
    if a.latency:
      cdp=ctx.new_cdp_session(page)
      cdp.send('Network.enable')
      cdp.send('Network.emulateNetworkConditions',{'offline':False,'latency':a.latency,'downloadThroughput':a.mbps*125000,'uploadThroughput':a.mbps*125000})
    sample=run(page,url)
    print(json.dumps(sample),flush=True)
    samples.append(sample)
  summary={}
  for idx,target in enumerate(targets+[targets[0]]):
   key=target['tile']+('-revisit' if idx>=len(targets) else '')
   ms=[sample['navigation'][idx]['draw'] for sample in samples if sample['navigation'][idx]['draw'] is not None]
   summary[key]={'draw_median_ms':statistics.median(ms) if ms else None,'n':len(ms)}
  print(json.dumps({'medians':summary}),flush=True)
