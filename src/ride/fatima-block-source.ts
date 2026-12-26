import type {RideBuilding,WorldPoint as P} from './world';

export const fatimaBlockId=1064890968;
export const fatimaBlockRing:P[]=[[-700.8,-2476.7],[-687.7,-2473.3],[-689.7,-2465.7],[-683,-2463.9],[-681,-2471.5],[-669.3,-2468.3],[-671.3,-2460.8],[-665.7,-2459.3],[-663.7,-2466.9],[-641.7,-2461],[-640.2,-2466.5],[-637.8,-2475.6],[-696.9,-2491.4]];
// Inspection metadata from the exact packed source, never inserted into
// the bundled world, collision index or road topology.
export const fatimaBlockInspection:RideBuilding={id:fatimaBlockId,name:'Mount Carmel PU College · Fatima Block',sourceType:'way',height:10,heightBasis:'Estimated',rings:[fatimaBlockRing]};
export const fatimaBlockNear=(a:P,b:P)=>Math.hypot(a[0]-b[0],a[1]-b[1])<.043;
export function fatimaBlockMatches(b:RideBuilding){
 if(b.id!==fatimaBlockId||(b.sourceType??'way')!=='way'||b.part||b.height!==10||(b.minHeight??0)!==0||b.heightBasis!=='Estimated'||b.wallMaterial!==undefined||b.rings.length!==1)return false;
 const r=b.rings[0],ref=fatimaBlockRing;
 return r.length===ref.length&&r.some((p,i)=>fatimaBlockNear(p,ref[0])&&[1,-1].some(d=>ref.every((q,j)=>fatimaBlockNear(r[(i+d*j+r.length)%r.length],q))));
}
// Official college information confirms G+4. Apply the existing 3.1m per
// storey visual convention, not a measured building height; retain the
// packed 10m estimated physical source and all route access.
export function fatimaBlockRenderHeight(b:RideBuilding){return fatimaBlockMatches(b)?15.5:undefined;}
