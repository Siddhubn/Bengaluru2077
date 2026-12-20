import type {RoadSolid} from './road-bents';

type Entry={x:number;z:number;low:number;high:number;w:number;d:number;sin:number;cos:number;chamfer:number};
const edge=18,bin=(v:number)=>Math.floor(v/edge);
const key=(x:number,z:number)=>x+':'+z;
export function flyoverSupportIndex(solids:readonly RoadSolid[]){
 const buckets=new Map<string,Entry[]>();
 for(const o of solids){
  if(!['shaft','plinth','return'].includes(o.type))continue;
  const [w,h,d]=o.dimensions,[x,y,z]=o.center;
  if(![w,h,d,x,y,z,o.yaw].every(Number.isFinite)||Math.min(w,h,d)<=0)continue;
  const radius=Math.hypot(w,d)*.5;
  const item={x,z,low:y-h/2,high:y+h/2,w:w/2,d:d/2,sin:Math.sin(o.yaw),cos:Math.cos(o.yaw),
   chamfer:Math.max(.006,Math.min(o.chamfer??.014,w*.24,d*.24))};
  for(let i=bin(x-radius);i<=bin(x+radius);i++)for(let j=bin(z-radius);j<=bin(z+radius);j++){
   const k=key(i,j),b=buckets.get(k);if(b)b.push(item);else buckets.set(k,[item]);
  }
 }
 return (x:number,z:number,y:number)=>{
  if(![x,z,y].every(Number.isFinite))return false;
  for(const o of buckets.get(key(bin(x),bin(z)))??[]){
   if(y+.055>=o.high||y+1.85<=o.low)continue;
   const X=x-o.x,Z=z-o.z,a=Math.abs(X*o.cos-Z*o.sin),b=Math.abs(X*o.sin+Z*o.cos);
   if(a<=o.w&&b<=o.d&&a+b<=o.w+o.d-o.chamfer)return true;
  }
  return false;
 };
}
