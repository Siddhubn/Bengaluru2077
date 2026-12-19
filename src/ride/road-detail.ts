import type { WorldPoint } from './world';
import {inFootprint} from './streetscape';
export type RoadDetail={id:number;type:'node'|'way'|'relation';kind:'zebra'|'footpath'|'kerb'|'guard_rail'|'jersey_barrier'|'bollard'|'median';point?:WorldPoint;points?:WorldPoint[];rings?:WorldPoint[][];pairedWay?:number;tags:Record<string,string>};
export type DetailTile={id:string;version:1;features:RoadDetail[]};
function metricFeature(v?:string,def=1.45){const m=/^\s*(\d+(?:\.\d+)?)\s*(m)?\s*$/.exec(v??'');return m?Math.max(.5,Math.min(6,+m[1])):def;}
export const featureWidth=(f:RoadDetail,d=1.45)=>metricFeature(f.tags.width,d);
export const nonSurface=(f:RoadDetail)=>((f.tags.bridge&&f.tags.bridge!=='no')||(f.tags.tunnel&&f.tags.tunnel!=='no')||Number(f.tags.layer||0)!==0);
export function detailObstacle(f:RoadDetail,x:number,z:number){
 if(nonSurface(f))return false;
 if(f.kind==='median'&&f.rings?.length)return inFootprint([x,z],f.rings);
 if(!['guard_rail','jersey_barrier','bollard'].includes(f.kind))return false;
 const radius=f.kind==='bollard'?.29:f.kind==='jersey_barrier'?.40:.25;
 if(f.point)return Math.hypot(x-f.point[0],z-f.point[1])<radius;
 for(let i=1;i<(f.points?.length??0);i++){
  const [a,b]=f.points![i-1],[u,v]=f.points![i],dx=u-a,dz=v-b,d2=dx*dx+dz*dz;
  const t=d2?Math.max(0,Math.min(1,((x-a)*dx+(z-b)*dz)/d2)):0;
  if(Math.hypot(x-a-t*dx,z-b-t*dz)<radius)return true;
 }
 return false;
}
