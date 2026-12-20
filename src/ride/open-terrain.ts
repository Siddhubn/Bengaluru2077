import type {WorldPoint,WorldBounds} from './world';
import {inFootprint} from './streetscape';
export const OPEN_GROUND_Y=-.12;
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
