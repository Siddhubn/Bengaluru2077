import type {RideBuilding,WorldPoint as P} from './world';

// The museum POI (node 11680849403) is inside this exact source footprint.
// Neither the POI nor the adjacent innovation space is another building volume.
export const parsecJayanagarId=347487863;
export const parsecJayanagarRing:P[]=[[-1672.2,4915.7],[-1660.9,4915.8],[-1660.7,4902.7],[-1672,4902.5]];
export const parsecJayanagarInspection:RideBuilding={id:parsecJayanagarId,name:'PARSEC · Jayanagar',sourceType:'way',height:7,heightBasis:'Estimated',rings:[parsecJayanagarRing]};
export const parsecNear=(a:P,b:P)=>Math.hypot(a[0]-b[0],a[1]-b[1])<.043;
export function parsecJayanagarMatches(b:RideBuilding){
 if(b.id!==parsecJayanagarId||(b.sourceType??'way')!=='way'||b.part||b.height!==7||(b.minHeight??0)!==0||b.heightBasis!=='Estimated'||b.wallMaterial!==undefined||b.roofShape!==undefined||b.rings.length!==1)return false;
 const r=b.rings[0],ref=parsecJayanagarRing;
 return r.length===ref.length&&r.some((p,i)=>parsecNear(p,ref[0])&&[1,-1].some(d=>ref.every((q,j)=>parsecNear(r[(i+d*j+r.length)%r.length],q))));
}
