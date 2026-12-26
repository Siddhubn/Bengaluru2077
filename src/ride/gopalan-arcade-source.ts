import type {RideBuilding,WorldPoint as P} from './world';

// Exact 1 Dec 2026 packed OSM outline inside the named commercial parcel.
export const gopalanArcadeId=632071918;
export const gopalanArcadeRing:P[]=[[-8358.8,4062.4],[-8324.8,4062.6],[-8324.7,4045.8],[-8315.7,4045.8],[-8315.5,3998.3],[-8294,3998.3],[-8292.5,3949.3],[-8352.8,3949.1],[-8353.1,4023.8],[-8358.7,4023.7]];
export const gopalanArcadeInspection:RideBuilding={id:gopalanArcadeId,name:'Gopalan Arcade Mall · Mysore Road',sourceType:'way',height:10,heightBasis:'Estimated',rings:[gopalanArcadeRing]};
export const gopalanArcadeNear=(a:P,b:P)=>Math.hypot(a[0]-b[0],a[1]-b[1])<.043;
export function gopalanArcadeMatches(b:RideBuilding){
 if(b.id!==gopalanArcadeId||(b.sourceType??'way')!=='way'||b.part||b.height!==10||(b.minHeight??0)!==0||b.heightBasis!=='Estimated'||b.wallMaterial!==undefined||b.roofShape!==undefined||b.rings.length!==1)return false;
 const r=b.rings[0],ref=gopalanArcadeRing;
 return r.length===ref.length&&r.some((p,i)=>gopalanArcadeNear(p,ref[0])&&[1,-1].some(d=>ref.every((q,j)=>gopalanArcadeNear(r[(i+d*j+r.length)%r.length],q))));
}
// The operator lists ground and floors 1–4, not a measured height.
// Visual convention only; physical packed footprint and 10m height remain.
export function gopalanArcadeRenderHeight(b:RideBuilding){return gopalanArcadeMatches(b)?15.5:undefined;}
