import type {WorldPoint,WorldBounds} from './world';
import {inFootprint} from './streetscape';
export const OPEN_GROUND_Y=-.12;
// The streamed city used a handful of ~10km ground triangles. On the
// software WebGL renderer those could visually cover closer asphalt while
// the actual road collision remained valid (#1554). A controlled failing
// frame A/B confirmed 2400m subdivision restores the visible road without
// changing the flat ground datum, material, coverage or cutout shader.
export const CITY_GROUND_GRID_STEP=2400;
export function groundPlaneLayout(bounds:WorldBounds,city:boolean){
 const [minX,minZ,maxX,maxZ]=bounds,width=maxX-minX+360,depth=maxZ-minZ+360,step=city?CITY_GROUND_GRID_STEP:30;
 return {width,depth,centerX:(minX+maxX)/2,centerZ:(minZ+maxZ)/2,segmentsX:Math.ceil(width/step),segmentsZ:Math.ceil(depth/step)};
}
export type GroundObstacle={id:number;rings:WorldPoint[][];base?:number;h?:number};
type Entry={bounds:WorldBounds;item:GroundObstacle};
const BIN=28;
const cell=(x:number)=>Math.floor(x/BIN);
export function obstacleIndex(records:GroundObstacle[]){
 const bins=new Map<string,Entry[]>(),wide:Entry[]=[];
 for(const item of records){
  const shell=item.rings[0];if(!shell||shell.length<3)continue;
  let x0=Infinity,z0=Infinity,x1=-Infinity,z1=-Infinity;
  for(const [x,z] of shell){x0=Math.min(x0,x);z0=Math.min(z0,z);x1=Math.max(x1,x);z1=Math.max(z1,z);}
  if(![x0,z0,x1,z1].every(Number.isFinite))continue;
  const entry:Entry={bounds:[x0,z0,x1,z1],item};
  if((cell(x1)-cell(x0)+1)*(cell(z1)-cell(z0)+1)>256){wide.push(entry);continue;}
  for(let x=cell(x0);x<=cell(x1);x++)for(let z=cell(z0);z<=cell(z1);z++){
   const k=x+':'+z,old=bins.get(k);if(old)old.push(entry);else bins.set(k,[entry]);
  }
 }
 return (x:number,z:number,bottom=0,riderHeight=1.85)=>{
  const inEntry=({bounds:b,item}:Entry)=>x>=b[0]&&x<=b[2]&&z>=b[1]&&z<=b[3]&&
   (item.base??(item.h===undefined?-Infinity:0))<bottom+riderHeight&&(item.h??Infinity)>bottom+.08&&inFootprint([x,z],item.rings);
  return (bins.get(cell(x)+':'+cell(z))??[]).find(inEntry)?.item??wide.find(inEntry)?.item;
 };
}
