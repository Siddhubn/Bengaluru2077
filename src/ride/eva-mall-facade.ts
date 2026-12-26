import * as T from 'three';
import type { WorldPoint as P } from './world';

type V=[number,number,number];
export const evaMallId=331382805;
const reference:P[]=[[1354.4,79.3],[1390.3,97.7],[1407.4,106.4],[1420.1,81.6],[1378.5,60.4],[1373,71.2],[1361.5,65.3]];
// Only the exact pinned retail outline with its known inadequate estimated
// height is eligible. A new measured source must take precedence.
export function evaMallRenderHeight(id:number,type:string,ring:readonly P[],height:number,basis?:string){
 return id===evaMallId&&type==='way'&&height===7&&basis==='Estimated'&&ring.length===reference.length&&
  ring.every((p,i)=>Math.hypot(p[0]-reference[i][0],p[1]-reference[i][1])<.05)?20:undefined;
}
export const evaMallFrontWall=0x5d5150;

// The original public facade is based on the two dated September 2026
// photos, not a photo texture. Modeled height (~20 m) is a visual estimate
// corroborated by the venue's fifth-floor listing, not a surveyed value.
export function evaMallFacade(ring:readonly P[],base:number,height:number){
 const positions:number[]=[],colors:number[]=[];
 if(height!==20||!Number.isFinite(base)||evaMallRenderHeight(evaMallId,'way',ring,7,'Estimated')!==height)return {positions,colors,edge:-1};
 // Street frontage nearest the geolocated camera. The recessed return
 // and unobserved sides retain the generic material.
 const edge=6,a=ring[edge],b=ring[0],len=Math.hypot(b[0]-a[0],b[1]-a[1]),dx=(b[0]-a[0])/len,dz=(b[1]-a[1])/len;
 const nx=-dz,nz=dx,p=(u:number,y:number,d:number):V=>[a[0]+dx*u*len+nx*d,base+y*height,a[1]+dz*u*len+nz*d];
 const tones=new Map<number,T.Color>();
 function tri(a:V,b:V,c:V,hex:number){
  let col=tones.get(hex);if(!col){col=new T.Color(hex);tones.set(hex,col);}
  positions.push(...a,...b,...c);for(let k=0;k<3;k++)colors.push(col.r,col.g,col.b);
 }
 function quad(a:V,b:V,c:V,d:V,hex:number){tri(a,b,c,hex);tri(a,c,d,hex);}
 const panel=(l:number,r:number,y:number,h:number,d:number,c:number)=>quad(p(l,y,d),p(r,y,d),p(r,h,d),p(l,h,d),c);
 const silver=0xc2c7c6,seam=0x949d9e,wood=0x9b664c,woodDark=0x805239,glass=0x465452,dark=0x343b40,blue=0x344f9c;
 // Central dark lower recessed entry tone, tall warm ribbed cladding
 // above, dark upper plaque and narrow blue trim. Sign graphics omitted.
 panel(.12,.88,.02,.28,.04,dark);
 panel(.18,.82,.075,.19,.065,glass);
 for(let i=0;i<=6;i++)panel(.18+i*.64/6-.002,.18+i*.64/6+.002,.075,.19,.08,silver);
 panel(.18,.82,.155,.16,.08,silver);
 panel(.14,.86,.28,.68,.04,wood);
 for(let i=0;i<34;i++){
  const u=.145+.71*i/34;panel(u,u+.006,.28,.68,.055,i%3===0?woodDark:0xb37b5b);
 }
 panel(.16,.84,.68,.71,.065,blue);
 panel(.16,.84,.71,.88,.04,dark);
 panel(.16,.84,.88,.96,.04,0x4f4948);
 // Silver-clad piers flare outward at the top, with horizontal seams
 // and narrow inner edge shadows. All are attached visual relief only.
 for(const left of [true,false]){
  const inner=(y:number)=>left ? .12+.08*y:.88-.08*y;
  const outer=(y:number)=>left ? .035-.025*y:.965+.025*y;
  quad(p(outer(.015),.015,.10),p(inner(.015),.015,.10),p(inner(.98),.98,.10),p(outer(.98),.98,.10),silver);
  for(let i=1;i<12;i++){
   const y=i*.98/12;
   quad(p(outer(y),y,.12),p(inner(y),y,.12),p(inner(y+.004),y+.004,.12),p(outer(y+.004),y+.004,.12),seam);
  }
  quad(p(inner(.015),.015,.13),p(inner(.015)+(left ? .009:-.009),.015,.13),p(inner(.98)+(left ? .009:-.009),.98,.13),p(inner(.98),.98,.13),seam);
 }
 panel(.025,.975,.965,.982,.055,silver);
 return {positions,colors,edge};
}
