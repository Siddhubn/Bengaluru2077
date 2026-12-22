/** Explicit, local-only diagnostics. Ordinary rides allocate no recorder.
 * Percentiles are computed from the bounded latest samples while counts,
 * totals and maxima cover the entire sampling phase. No network telemetry. */
const SAMPLE_LIMIT=4096;
type Series={samples:number[];count:number;total:number;max:number};
type Gauge={last:number;max:number};
const round=(value:number)=>Math.round(value*100)/100;
const percentile=(sorted:number[],fraction:number)=>sorted[Math.max(0,Math.ceil(sorted.length*fraction)-1)]??0;
export function createRideBenchmark(now:()=>number=()=>performance.now()){
 const timings=new Map<string,Series>(),counters=new Map<string,number>(),gauges=new Map<string,Gauge>();
 let started=now();
 let lastRide:{x:number;z:number;at:number;epoch:number}|undefined;
 function sample(name:string,ms:number){
  if(!Number.isFinite(ms)||ms<0)return;
  let s=timings.get(name);if(!s){s={samples:[],count:0,total:0,max:0};timings.set(name,s);}
  s.samples[s.count%SAMPLE_LIMIT]=ms;s.count++;s.total+=ms;s.max=Math.max(s.max,ms);
 }
 function count(name:string,increment=1){counters.set(name,(counters.get(name)??0)+increment);}
 function gauge(name:string,value:number){if(Number.isFinite(value)&&value>=0)gauges.set(name,{last:value,max:Math.max(value,gauges.get(name)?.max??0)});}
 function measure<T>(name:string,fn:()=>T):T{
  const start=now();try{return fn();}finally{sample(name,now()-start);}
 }
 // Only consecutive driving frames contribute; jumps, pause, recovery and rotation break the interval.
 function rideFrame(position:{x:number;z:number}|undefined,at:number,epoch:number){
  if(!position||![position.x,position.z,at].every(Number.isFinite)){lastRide=undefined;return;}
  if(lastRide&&lastRide.epoch===epoch&&at>=lastRide.at){
   const duration=at-lastRide.at;
   sample('ride.frameInterval',duration);count('ride.activeMs',duration);
   count('ride.distanceM',Math.hypot(position.x-lastRide.x,position.z-lastRide.z));
  }
  lastRide={x:position.x,z:position.z,at,epoch};
 }
 function reset(){timings.clear();counters.clear();gauges.clear();started=now();lastRide=undefined;}
 function snapshot(){
  return {elapsedMs:round(now()-started),sampleLimit:SAMPLE_LIMIT,
   timings:Object.fromEntries([...timings].sort(([a],[b])=>a.localeCompare(b)).map(([name,s])=>{
    const sorted=[...s.samples].sort((a,b)=>a-b);
    return [name,{count:s.count,sampled:sorted.length,totalMs:round(s.total),p50Ms:round(percentile(sorted,.5)),p95Ms:round(percentile(sorted,.95)),maxMs:round(s.max)}];
   })),
   counters:Object.fromEntries(counters),gauges:Object.fromEntries(gauges)};
 }
 return {sample,count,gauge,measure,rideFrame,reset,snapshot};
}
export type RideBenchmark=ReturnType<typeof createRideBenchmark>;
declare global {
 interface Window{
  __namooruRideBenchmark?:Pick<RideBenchmark,'snapshot'|'reset'>;
 }
}

export type RideBenchmarkMetadata={
 start:string;quality:string;street:string;environment:string;handling:string;controls:string;
 device:string;viewport:{width:number;height:number;dpr:number};canvas:{width:number;height:number};
};
/** Deliberate file export only. Explicit fields exclude auth, URLs, GPS and browser history. */
export function buildRideBenchmarkReport(record:RideBenchmark,meta:RideBenchmarkMetadata){
 return {schema:1,source:'in-app-manual',metadata:{
  start:meta.start,quality:meta.quality,street:meta.street,environment:meta.environment,
  handling:meta.handling,controls:meta.controls,device:meta.device,
  viewport:{width:meta.viewport.width,height:meta.viewport.height,dpr:meta.viewport.dpr},
  canvas:{width:meta.canvas.width,height:meta.canvas.height}
 },metrics:record.snapshot()};
}
