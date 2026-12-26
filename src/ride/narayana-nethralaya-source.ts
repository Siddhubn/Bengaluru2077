import type {RideBuilding,WorldPoint as P} from './world';

// Named hospital building, not an inferred footprint from its separate POI.
export const narayanaNethralayaId=668612935;
export const narayanaNethralayaRing:P[]=[[40.6,10805.2],[74.7,10813.3],[85.1,10769.6],[70.1,10766.1],[72.4,10756.3],[53.3,10751.7]];
export const narayanaNethralayaInspection:RideBuilding={id:narayanaNethralayaId,name:'Narayana Nethralaya · Billava Bhavana',sourceType:'way',height:10,heightBasis:'Estimated',rings:[narayanaNethralayaRing]};
export const narayanaNethralayaNear=(a:P,b:P)=>Math.hypot(a[0]-b[0],a[1]-b[1])<.043;
export function narayanaNethralayaMatches(b:RideBuilding){
 if(b.id!==narayanaNethralayaId||(b.sourceType??'way')!=='way'||b.part||b.height!==10||(b.minHeight??0)!==0||b.heightBasis!=='Estimated'||b.wallMaterial!==undefined||b.roofShape!==undefined||b.rings.length!==1)return false;
 const r=b.rings[0],ref=narayanaNethralayaRing;
 return r.length===ref.length&&r.some((p,i)=>narayanaNethralayaNear(p,ref[0])&&[1,-1].some(d=>ref.every((q,j)=>narayanaNethralayaNear(r[(i+d*j+r.length)%r.length],q))));
}
// Visible vertical proportions and five central glazing bands are
// approximated from the frontage proportions. The upper central frame
// rises above the 14.45m visual wing shell; the 10m source collision remains.
export function narayanaNethralayaRenderHeight(b:RideBuilding){return narayanaNethralayaMatches(b)?14.45:undefined;}
