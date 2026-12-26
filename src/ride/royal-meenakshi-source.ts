import type {RideBuilding,WorldPoint as P} from './world';

// Exact named retail building in the 1 Dec 2026 packed OSM tile 0_8.
export const royalMeenakshiId=668612930;
export const royalMeenakshiRing:P[]=[[76.4,10681.1],[98,10684.8],[174.5,10636.6],[175.5,10611.2],[115.4,10603.4],[105.1,10606.4],[96.6,10612.1],[93.6,10616.7],[91.3,10619.7],[88,10623.7],[84.7,10629],[83.5,10635.4]];
export const royalMeenakshiInspection:RideBuilding={id:royalMeenakshiId,name:'Royal Meenakshi Mall · Bannerghatta Road',sourceType:'way',height:7,heightBasis:'Estimated',rings:[royalMeenakshiRing]};
export const royalMeenakshiNear=(a:P,b:P)=>Math.hypot(a[0]-b[0],a[1]-b[1])<.043;
export function royalMeenakshiMatches(b:RideBuilding){
 if(b.id!==royalMeenakshiId||(b.sourceType??'way')!=='way'||b.part||b.height!==7||(b.minHeight??0)!==0||b.heightBasis!=='Estimated'||b.wallMaterial!==undefined||b.roofShape!==undefined||b.rings.length!==1)return false;
 const r=b.rings[0],ref=royalMeenakshiRing;
 return r.length===ref.length&&r.some((p,i)=>royalMeenakshiNear(p,ref[0])&&[1,-1].some(d=>ref.every((q,j)=>royalMeenakshiNear(r[(i+d*j+r.length)%r.length],q))));
}
// Six visible bands in the November photos, approximated with the existing
// 3.1m level convention. No survey or change to the 7m physical source.
export function royalMeenakshiRenderHeight(b:RideBuilding){return royalMeenakshiMatches(b)?18.6:undefined;}
