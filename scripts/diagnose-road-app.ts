// Test-only controlled camera/pose sweep using the actual city scene and
// existing gated local data. No production route or debug control is added.
import {createScene} from '../src/ride/scene';
import {createCityStream,cityLandmarks,readySpawn} from '../src/ride/city-stream';
import {heightAt,type Sector} from '../src/ride/world';
import type {BikePose} from '../src/ride/physics';
async function run(){
 const canvas=document.createElement('canvas');canvas.style.cssText='display:block;width:1600px;height:850px';document.body.replaceChildren(canvas);
 const abort=new AbortController(),city=await createCityStream(abort.signal),data=await fetch('/ride/world.json').then(r=>r.json()) as Sector;
 const seed=cityLandmarks.find(x=>x.id==='jayanagar-7th-block-parsec')!;await readySpawn(city,seed,abort.signal);
 const scene=createScene(canvas,{...data,bounds:city.bounds},heightAt,city);scene.setQuality('Auto');scene.setWeather('Day');
 const poses=[] as {x:number,z:number,speed:number}[];
 for(const speed of [12.2,14])for(let x=-1640;x>=-1725;x-=.7)poses.push({x,z:4928+(x+1640)*Math.tan(.018226),speed});
 poses.push({x:-1720.42,z:4926.6,speed:12.22},{x:-1719.69,z:4926.59,speed:11.94});
 const make=(x:number,z:number,speed:number):BikePose=>({x,z,y:.824,heading:-1.55257,speed,lean:0,steer:0,wheelAngle:0,frontWheelAngle:0,frontCompression:0,rearCompression:0,grounded:true,rpm:4000,gear:3,atBoundary:false,reversing:false,blockedBy:null,crashed:false,impactSpeed:0,rideSurface:'road',pitch:0,frontLoad:.5,brakePressure:0,tireSlip:0});
 const probe=globalThis as unknown as {__probeRoad:boolean;__probeResult:any};
 try{
  // Let the same road district and building meshes stream as in the app.
  for(let k=0;k<90;k++){scene.draw(make(seed.x,seed.z,0),.016,0,true,false,false,false);if(k%4===0)await new Promise<void>(r=>requestAnimationFrame(()=>r()));}
  const gaps=[],samples=[];let minContrast=Infinity;
  probe.__probeRoad=true;
  for(const p of poses){scene.draw(make(p.x,p.z,p.speed),.016,0,true,false,false,false);const v=probe.__probeResult;if(!v)throw Error('No scene diagnostic sample');minContrast=Math.min(minContrast,v.contrast);samples.push({x:p.x,z:p.z,speed:p.speed,contrast:v.contrast});if(v.contrast<25&&gaps.length<12)gaps.push({pose:p,...v});}
  // Repeat with the real chase-camera interpolation and advancing city
  // update, rather than snapping each controlled pose.
  const dynamic=[];
  for(let repeat=0;repeat<2;repeat++){
   scene.draw(make(seed.x,seed.z,0),.016,0,true,false,false,false);
   for(let x=seed.x;x>=-1725;x-=.62){const z=4928+(x+1640)*Math.tan(.018226);scene.draw(make(x,z,12.4),.05,0,false,false,true,false);const v=probe.__probeResult;minContrast=Math.min(minContrast,v.contrast);dynamic.push({x,z,contrast:v.contrast});if(v.contrast<25&&gaps.length<12)gaps.push({pose:{x,z,speed:12.4},...v});}
  }
  return {total:samples.length,gaps:samples.filter(s=>s.contrast<25).length,minContrast,first:gaps,nearSettled:samples.slice(-2),dynamicTotal:dynamic.length,dynamicGaps:dynamic.filter(s=>s.contrast<25).length};
 }finally{probe.__probeRoad=false;scene.dispose();abort.abort();}
}
Object.assign(window,{runRoadAppDiagnostic:run});
