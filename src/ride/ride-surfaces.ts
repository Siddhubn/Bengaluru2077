import type {RideRoad,WorldPoint as P} from './world';
import type {RoadDetail} from './road-detail';
import {distanceToEdge,featureWidth,nonSurface} from './road-detail';
import {inFootprint} from './streetscape';

export type GroundRideSurface={kind:'road'|'footpath'|'divider'|'ground';height:number;curbHeight:number;grip:number;normal?:P;approach?:boolean;edgeDistance?:number};
type Strip={a:P;b:P;w:number;n:P;height:number;grip:number};
export const MAX_ROADSIDE_GAP=4.6;
const BIN=22;
const cell=(n:number)=>Math.floor(n/BIN);
export function walkingSurfaceIndex(roads:RideRoad[],walk:RideRoad[],detail:RoadDetail[]=[]){
 const bins=new Map<string,Strip[]>();
 function add(points:P[],width:number,height:number,grip:number,offset=0){
  for(let i=1;i<points.length;i++){
   const [x,z]=points[i-1],[u,v]=points[i],len=Math.hypot(u-x,v-z);
   if(len<.1)continue;
   const n:P=[(v-z)/len,(x-u)/len], a:P=[x+n[0]*offset,z+n[1]*offset],b:P=[u+n[0]*offset,v+n[1]*offset], w=width*.5;
   const item:Strip={a,b,n,w,height,grip};
   for(let j=cell(Math.min(a[0],b[0])-w-MAX_ROADSIDE_GAP);j<=cell(Math.max(a[0],b[0])+w+MAX_ROADSIDE_GAP);j++)
    for(let k=cell(Math.min(a[1],b[1])-w-MAX_ROADSIDE_GAP);k<=cell(Math.max(a[1],b[1])+w+MAX_ROADSIDE_GAP);k++){
     const k0=j+':'+k,bucket=bins.get(k0);if(bucket)bucket.push(item);else bins.set(k0,[item]);
    }
  }
 }
 const grip=(surface?:string)=>/ground|gravel|dirt|sand|grass/.test(surface??'')?.54:.78;
 for(const r of roads){
  if(!r.sidewalk)continue;
  for(const side of [-1,1]){
   if(!(['yes','both'].includes(r.sidewalk)||(side>0?r.sidewalk==='left':r.sidewalk==='right')))continue;
   add(r.points,1.56,.065,.78,side*(r.width*.5+.78));
  }
 }
 for(const r of walk)if(r.kind!=='steps')add(r.points,Math.max(1.35,Math.min(5,r.width)),.025,grip(r.surface));
 for(const r of detail)if(r.kind==='footpath'&&!nonSurface(r)&&r.tags.highway!=='steps'&&r.points?.length){
  const raised=r.tags.footway==='sidewalk';
  add(r.points,featureWidth(r,raised?1.65:1.45),raised?.135:.025,grip(r.tags.surface));
 }
 return (x:number,z:number,pad=0):GroundRideSurface|undefined=>{
  let hit:GroundRideSurface|undefined, best=Infinity;
  for(const l of bins.get(cell(x)+':'+cell(z))??[]){
   const dx=l.b[0]-l.a[0],dz=l.b[1]-l.a[1],n=dx*dx+dz*dz;
   const t=Math.max(0,Math.min(1,((x-l.a[0])*dx+(z-l.a[1])*dz)/n));
   const d=Math.hypot(x-l.a[0]-dx*t,z-l.a[1]-dz*t);
   const edge=d-l.w, rank=pad>.55?edge:edge-l.height*2;
   if(edge>pad||rank>=best)continue;best=rank;
   hit={kind:'footpath',height:l.height,curbHeight:l.height,normal:l.n,grip:l.grip,edgeDistance:Math.max(0,edge)};
  }
  return hit;
 };
}
export function islandSurface(rings:P[][],x:number,z:number,height:number,pad=.16):GroundRideSurface|undefined{
 if(!rings[0]?.length)return;
 const edge=inFootprint([x,z],rings)?0:distanceToEdge(rings[0],x,z,true);
 if(edge>pad)return;
 return {kind:'divider',height,curbHeight:height,grip:.60,edgeDistance:edge};
}

// Only short gaps bounded by a rideable carriageway and a real path or low
// median are reconstructed as verges. The verge is not a new mapped road.
export function roadsideApproach(roadDistance:number,softDistance:number):GroundRideSurface|undefined{
 if(!Number.isFinite(roadDistance)||!Number.isFinite(softDistance)||Math.max(0,roadDistance)+Math.max(0,softDistance)>MAX_ROADSIDE_GAP)return;
 return {kind:'road',height:0,curbHeight:0,grip:.72,approach:true};
}
