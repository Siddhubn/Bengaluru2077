import type {RideBuilding,WorldPoint as P} from './world';

// The BMTC office node lies within TTMC C Block (not B Block or the car
// park). Verified actual packed five-vertex C Block footprint.
export const shantinagarBmtcHqId=1455412267;
export const shantinagarBmtcHqRing:P[]=[[-284.9,1933.7],[-255.5,1944.5],[-217.4,1841.3],[-221,1840],[-246.8,1830.5]];
export const shantinagarBmtcHqInspection:RideBuilding={id:shantinagarBmtcHqId,name:'BMTC head office · TTMC C Block',sourceType:'way',height:21.7,heightBasis:'Derived',roofShape:'flat',rings:[shantinagarBmtcHqRing]};
export const shantinagarBmtcHqNear=(a:P,b:P)=>Math.hypot(a[0]-b[0],a[1]-b[1])<.043;
export function shantinagarBmtcHqMatches(b:RideBuilding){
 if(b.id!==shantinagarBmtcHqId||(b.sourceType??'way')!=='way'||b.part||b.height!==21.7||b.heightBasis!=='Derived'||(b.minHeight??0)!==0||b.roofShape!=='flat'||b.wallMaterial!==undefined||b.rings.length!==1)return false;
 const r=b.rings[0],ref=shantinagarBmtcHqRing;
 return r.length===ref.length&&r.some((p,i)=>shantinagarBmtcHqNear(p,ref[0])&&[1,-1].some(d=>ref.every((q,j)=>shantinagarBmtcHqNear(r[(i+d*j+r.length)%r.length],q))));
}
