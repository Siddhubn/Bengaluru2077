import evidence from './bmtc-shelter-evidence.json';
import {bmtcShelterFootprint,classifyBmtcShelter,type BmtcShelterKind} from './bmtc-shelters';

type Point={x:number;z:number};
type AdjacentRoad=Point&{a:readonly number[];b:readonly number[]};
const flags=evidence.flags as Readonly<Record<string,'yes'|'no'>>;

// All three EGL OSM platform records have positive shelter tags. The B.PAC
// directional field photographs (p.108) show this same southbound cluster.
// Only this verified group gets the distinctive cantilever shape.
// The same B.PAC survey photographs this western BDA Complex pair (p.110).
const bdaSouthbound=new Set(['n2405375289','n9930197117']);
const eglSouthbound=new Set(['n9930197128','n9930197129','n9930197130']);
export function mappedShelterKind(id:string):BmtcShelterKind{
 const design=flags[id]!=='yes'?null:eglSouthbound.has(id)?'irr-cantilever':bdaSouthbound.has(id)?'glazed':null;
 return classifyBmtcShelter({shelter:flags[id],design});
}
export function fitStopShelter(stop:Point,r:AdjacentRoad,kind:BmtcShelterKind,clear:(x:number,z:number)=>boolean,grade:(x:number,z:number)=>number){
 const dx=r.b[0]-r.a[0],dz=r.b[1]-r.a[1],len=Math.hypot(dx,dz);
 if(len<.02)return null;
 const side=Math.sign((r.x-stop.x)*(-dz)+(r.z-stop.z)*dx)||1;
 const nx=-dz/len*side,nz=dx/len*side;
 const yaw=Math.atan2(nx,nz);
 const fit=(variant:BmtcShelterKind)=>{
  const {width,depth}=bmtcShelterFootprint(variant);
  for(const back of variant==='pole'?[0,.34,.69,1.05]:[0,.35,.70,1.05,1.40,1.75,2.1,2.45]){
   const x=stop.x-nx*back,z=stop.z-nz*back,y=grade(x,z);
   // Respect curved road edges and the footprint. Three along-length samples
   // across both sides + the centre catch lane crossings and facade overlap.
   if([-width*.5,0,width*.5].every(u=>[-depth*.50,0,depth*.50].every(v=>{
    const px=x+dx/len*u+nx*v,pz=z+dz/len*u+nz*v;
    return clear(px,pz)&&Math.abs(grade(px,pz)-y)<.65;
   })))return {x,z,y,yaw,kind:variant};
  }
  return null;
 };
 return fit(kind)??(kind!=='pole'?fit('pole'):null);
}
