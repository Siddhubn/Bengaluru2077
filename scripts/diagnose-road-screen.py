#!/usr/bin/env python3
"""Instrument only a throwaway local build and compare real screenshot vs GPU frame (#1554)."""
import base64
import importlib.util
import json
import os
from pathlib import Path
import subprocess
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]
ART=Path(os.environ['RUNNER_TEMP'])/'road-screen-probe';ART.mkdir(exist_ok=True)
spec=importlib.util.spec_from_file_location('smoke_browser', ROOT/'scripts/smoke-browser.py')
smoke=importlib.util.module_from_spec(spec);spec.loader.exec_module(smoke)
scene=ROOT/'src/ride/scene.ts'
original=scene.read_text()
a='asphalt.frustumCulled=false;group.add(asphalt);'
b='  else renderer.render(scene,camera);'
assert original.count(a)==original.count(b)==1
instrumented=original.replace(a,"asphalt.frustumCulled=false;asphalt.userData.probeRoadTile=t.id;group.add(asphalt);").replace(b,b+'''
  // Test runner's disposable instrumented build only.
  const probe=globalThis as any;
  if(probe.__roadScreenProbe&&city&&Math.abs(x+1666)<170&&Math.abs(z-4927)<50&&!lookAtBuilding){
   const group=district.get('-3_8')?.group,asphalt=group?.children.find(c=>c.userData.probeRoadTile==='-3_8') as T.Mesh|undefined;
   const frame:any={time:performance.now(),pose:{x,y,z,heading,speed:p.speed,rideSurface:p.rideSurface},camera:camera.position.toArray(),target:look.toArray(),tile:group?.visible??false,asphalt:asphalt?.visible??false,triangles:renderer.info.render.triangles};
   if(probe.__roadScreenPixels){
    const gl=renderer.getContext(),w=gl.drawingBufferWidth,h=gl.drawingBufferHeight,pixel=new Uint8Array(4);
    const green=(x:number,y:number)=>{gl.readPixels(Math.floor(w*x),Math.floor(h*(1-y)),1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);return pixel[1];};
    const contrast=()=>green(.18,.72)-green(.50,.83);
    frame.contrast=contrast();
    if(frame.contrast<25&&(probe.__roadScreenGapDetails??0)<8){
     probe.__roadScreenGapDetails=(probe.__roadScreenGapDetails??0)+1;
     const ground=scene.children.find(c=>c instanceof T.Mesh&&c.material===groundMaterial),ray=new T.Raycaster();ray.setFromCamera(new T.Vector2(0,-.66),camera);
     const hit=(o:T.Object3D|undefined)=>{const h=o&&ray.intersectObject(o,false)[0];return h?{point:h.point.toArray(),distance:h.distance,face:h.faceIndex}:null;};
     frame.roadHit=hit(asphalt);frame.groundHit=hit(ground);
     renderer.render(scene,camera);frame.rerender=contrast();
     const offset=surfaces.polygonOffset;surfaces.polygonOffset=false;renderer.render(scene,camera);frame.noOffset=contrast();surfaces.polygonOffset=offset;
     if(ground instanceof T.Mesh){
      const vis=ground.visible;ground.visible=false;renderer.render(scene,camera);frame.noGroundRoad=green(.50,.83);ground.visible=vis;
      // Keep the exact ground shader, surface datum, world bounds and
      // camera. Only retessellate the enormous original city ground
      // triangles in this isolated failing-frame A/B.
      const originalGeometry=ground.geometry;
      for(const step of [2400,1200,600]){
       const [minX,minZ,maxX,maxZ]=world.bounds,g=new T.PlaneGeometry(maxX-minX+360,maxZ-minZ+360,Math.ceil((maxX-minX+360)/step),Math.ceil((maxZ-minZ+360)/step));
       g.rotateX(-Math.PI/2);g.translate((minX+maxX)/2,0,(minZ+maxZ)/2);
       const points=g.getAttribute('position');for(let i=0;i<points.count;i++)points.setY(i,heightAt(points.getX(i),points.getZ(i))+OPEN_GROUND_Y);
       g.computeVertexNormals();ground.geometry=g;renderer.render(scene,camera);frame['groundStep'+step]=contrast();ground.geometry=originalGeometry;g.dispose();
      }
     }
     if(asphalt&&group){const others=[...scene.children.filter(o=>o!==ground&&o!==group&&!(o instanceof T.Light)),...group.children.filter(o=>o!==asphalt)];const saved=others.map(o=>o.visible);others.forEach(o=>o.visible=false);renderer.render(scene,camera);frame.isolatedTile=contrast();others.forEach((o,i)=>o.visible=saved[i]);}
     renderer.render(scene,camera);
    }
   }
   (probe.__roadScreenFrames??=[]).push(frame);if(probe.__roadScreenFrames.length>2400)probe.__roadScreenFrames.shift();
  }
''')
try:
    scene.write_text(instrumented)
    subprocess.run(['npm','run','build'],cwd=ROOT,check=True)
finally:
    scene.write_text(original)
server,log,base,code=smoke.start_server()
try:
    with sync_playwright() as p:
        browser=p.chromium.launch(headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--mute-audio'])
        OriginalFixture=smoke.Fixture
        for read_pixels in [False,True]:
            name='direct-pixels' if read_pixels else 'telemetry-only';folder=ART/name;folder.mkdir(exist_ok=True)
            os.environ.update(AREA_CAPTURE_COMPARE='1',AREA_CAPTURE_SCOPE='jayanagar-7th-block-parsec',RUNNER_TEMP=str(folder))
            class ProbeFixture(OriginalFixture):
                def __init__(self,*args,**kwargs):
                    super().__init__(*args,**kwargs)
                    self.context.add_init_script(f'window.__roadScreenProbe=true;window.__roadScreenPixels={str(read_pixels).lower()};')
                def close(self):
                    frames=self.page.evaluate('()=>window.__roadScreenFrames??[]')
                    (folder/'frames.json').write_text(json.dumps(frames,indent=2))
                    # Only sampled for the direct-pixel run; keep the actual
                    # screenshot result independently of any GL state probing.
                    gaps=[r for r in frames if r.get('contrast',100)<25]
                    print(name, 'frames',len(frames),'direct gaps',len(gaps),'first',json.dumps(gaps[:4]),flush=True)
                    super().close()
            smoke.Fixture=ProbeFixture
            smoke.test_parsec_jayanagar(browser,base,code,True)
            page=browser.new_page()
            try:
                for png in sorted((folder/'area-evidence').glob('*.png')):
                    if 'inspection' in png.name:continue
                    green=page.evaluate('''async encoded=>{const im=new Image();im.src='data:image/png;base64,'+encoded;await im.decode();const c=document.createElement('canvas');c.width=im.width;c.height=im.height;const ctx=c.getContext('2d');ctx.drawImage(im,0,0);const med=(xs,ys)=>{const v=xs.flatMap(x=>ys.map(y=>ctx.getImageData(Math.floor(x*c.width),Math.floor(y*c.height),1,1).data[1])).sort((a,b)=>a-b);return v[Math.floor(v.length/2)];};return med([.16,.18,.20],[.68,.72,.76])-med([.44,.46,.48,.52,.54,.56],[.80,.83,.86]);}''',base64.b64encode(png.read_bytes()).decode('ascii'))
                    print(name,png.name,'screenshot contrast',green,flush=True)
            finally:page.close()
        browser.close()
finally:smoke.stop_server(server,log)
