// Builds an isolated diagnostic bundle; instrument only a test copy of
// scene.ts in esbuild's loader. The application source remains unchanged.
import {build} from 'esbuild';
import {readFile} from 'node:fs/promises';
import {dirname} from 'node:path';
const out=process.argv[2];if(!out)throw Error('Output path required');
await build({entryPoints:['scripts/diagnose-road-app.ts'],bundle:true,platform:'browser',format:'iife',outfile:out,plugins:[{name:'test-only-road-probe',setup(build){
 build.onLoad({filter:/[\\/]src[\\/]ride[\\/]scene\.ts$/},async({path})=>{
  let s=await readFile(path,'utf8');
  const replace=(a,b)=>{if(s.split(a).length!==2)throw Error('Unmatched scene fixture hook');s=s.replace(a,b);};
  replace('asphalt.frustumCulled=false;group.add(asphalt);','asphalt.frustumCulled=false;asphalt.userData.probeRoadTile=t.id;group.add(asphalt);');
  replace('  else renderer.render(scene,camera);',`  else renderer.render(scene,camera);
  // Isolated bundled diagnostic only; not part of the product build.
  const probe=globalThis as any;
  if(probe.__probeRoad){
   const gl=renderer.getContext(),pixel=new Uint8Array(4),w=gl.drawingBufferWidth,h=gl.drawingBufferHeight;
   const green=(x:number,y:number)=>{gl.readPixels(Math.floor(w*x),Math.floor(h*(1-y)),1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);return pixel[1];};
   const contrast=()=>green(.18,.72)-green(.50,.83);
   const value=contrast(),result:any={contrast:value,road:green(.50,.83),grass:green(.18,.72),camera:camera.position.toArray(),tile:district.get('-3_8')?.group.visible??false};
   if(value<25){
    const group=district.get('-3_8')?.group,asphalt=group?.children.find(c=>c.userData.probeRoadTile==='-3_8') as T.Mesh|undefined;
    const ground=scene.children.find(c=>c instanceof T.Mesh&&c.material===groundMaterial);
    const ray=new T.Raycaster();ray.setFromCamera(new T.Vector2(0,-.66),camera);
    const hit=(o:T.Object3D|undefined)=>{const i=o&&ray.intersectObject(o,false)[0];return i?{point:i.point.toArray(),distance:i.distance,face:i.faceIndex}:null;};
    result.roadHit=hit(asphalt);result.groundHit=hit(ground);result.roadVisible=asphalt?.visible??false;
    renderer.render(scene,camera);result.rerender=contrast();
    const offset=surfaces.polygonOffset;surfaces.polygonOffset=false;renderer.render(scene,camera);result.noOffset=contrast();surfaces.polygonOffset=offset;
    if(ground){const vis=ground.visible;ground.visible=false;renderer.render(scene,camera);result.noGround={road:green(.50,.83),side:green(.18,.72)};ground.visible=vis;}
    if(asphalt&&group){const others=[...scene.children.filter(o=>o!==ground&&o!==group&&!(o instanceof T.Light)),...group.children.filter(o=>o!==asphalt)];const saved=others.map(o=>o.visible);others.forEach(o=>o.visible=false);renderer.render(scene,camera);result.isolatedTile=contrast();others.forEach((o,i)=>o.visible=saved[i]);}
    renderer.render(scene,camera);
   }
   probe.__probeResult=result;
  }`);
  return {contents:s,loader:'ts',resolveDir:dirname(path)};
 });
}}]});
