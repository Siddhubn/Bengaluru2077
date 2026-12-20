export type StopPoint={id:string;name:string;x:number;z:number};
export type PathLane={a:readonly number[];n:number;dx:number;dz:number;offset:number;kind:string;width:number;layered:boolean};
export type BusBerth<L extends PathLane=PathLane>={stop:StopPoint;lane:L;s:number;offset:number;door:[number,number]};
export function matchBusStops<L extends PathLane>(stops:StopPoint[],lanes:L[],safe:(x:number,z:number)=>boolean){
 const result:BusBerth<L>[]=[];
 for(const stop of stops){
  if(!safe(stop.x,stop.z))continue;
  let best:BusBerth<L>|undefined, score=Infinity;
  for(const lane of lanes){
   if(lane.layered||lane.width<6.8||! /^(primary|secondary|tertiary|trunk|residential|unclassified)$/.test(lane.kind))continue;
   const x=stop.x-lane.a[0],z=stop.z-lane.a[1],s=x*lane.dx+z*lane.dz-4.41;
   const side=x*lane.dz-z*lane.dx;
   // Left-hand boarding only, keeping a full 12m bus clear of segment ends.
   if(s<7||s>lane.n-7||side<lane.width/2+.12||side>lane.width/2+5)continue;
   const offset=lane.width/2-1.50,doorOffset=offset+1.31, metric=side-lane.width/2;
   if(metric>=score)continue;
   score=metric;best={stop,lane,s,offset,door:[lane.a[0]+lane.dx*(s+4.41)+lane.dz*doorOffset,lane.a[1]+lane.dz*(s+4.41)-lane.dx*doorOffset]};
  }
  if(best&&!result.some(b=>b.lane===best!.lane&&Math.abs(b.s-best!.s)<15))result.push(best);
 }
 return result;
}
export const BUS_DWELL_SECONDS=8;
export function busApproachSpeed(distance:number,limit:number){
 return Math.min(limit,Math.sqrt(2*1.7*Math.max(distance,0)));
}
export function passengerAt(dwell:number,index:number){
 const elapsed=BUS_DWELL_SECONDS-dwell;
 const boarding=index>0,start=boarding?1.6+(index-1)*1.7:.24;
 const progress=Math.max(0,Math.min(1,(elapsed-start)/1.35));
 // One disembarks first; two visible passengers then board consecutively.
 if((!boarding&&elapsed<start)||(boarding&&progress>=1))return null;
 return boarding?progress:1-progress;
}
