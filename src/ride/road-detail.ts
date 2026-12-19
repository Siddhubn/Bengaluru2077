import type { WorldPoint } from './world';
import {inFootprint} from './streetscape';
export type RoadDetail={id:number;type:'node'|'way'|'relation';kind:'zebra'|'footpath'|'kerb'|'guard_rail'|'jersey_barrier'|'bollard'|'median';point?:WorldPoint;points?:WorldPoint[];rings?:WorldPoint[][];pairedWay?:number;tags:Record<string,string>};
export type DetailTile={id:string;version:1;features:RoadDetail[]};
function metricFeature(v?:string,def=1.45){const m=/^\s*(\d+(?:\.\d+)?)\s*(m)?\s*$/.exec(v??'');return m?Math.max(.5,Math.min(6,+m[1])):def;}
export const featureWidth=(f:RoadDetail,d=1.45)=>metricFeature(f.tags.width,d);
export const nonSurface=(f:RoadDetail)=>((f.tags.bridge&&f.tags.bridge!=='no')||(f.tags.tunnel&&f.tags.tunnel!=='no')||Number(f.tags.layer||0)!==0);
export function distanceToEdge(points:WorldPoint[],x:number,z:number,closed=false){
 let best=Infinity;
 for(let i=closed?0:1;i<points.length;i++){
  const [a,b]=points[(i+points.length-1)%points.length],[u,v]=points[i],dx=u-a,dz=v-b,d2=dx*dx+dz*dz;
  const t=d2?Math.max(0,Math.min(1,((x-a)*dx+(z-b)*dz)/d2)):0;
  best=Math.min(best,(x-a-t*dx)**2+(z-b-t*dz)**2);
 }
 return Math.sqrt(best);
}
export function detailObstacle(f:RoadDetail,x:number,z:number,pad=0){
 if(nonSurface(f))return false;
 if(f.kind==='median'&&f.rings?.length)return inFootprint([x,z],f.rings)||(pad>0&&f.rings.some(r=>distanceToEdge(r,x,z,true)<pad));
 if(!['guard_rail','jersey_barrier','bollard'].includes(f.kind))return false;
 const radius=(f.kind==='bollard'?.29:f.kind==='jersey_barrier'?.40:.25)+pad;
 if(f.point)return Math.hypot(x-f.point[0],z-f.point[1])<radius;
 return f.points?distanceToEdge(f.points,x,z)<radius:false;
}
