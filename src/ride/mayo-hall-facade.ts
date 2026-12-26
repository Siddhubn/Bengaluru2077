import * as T from 'three';
import type { WorldPoint as P } from './world';

type V=[number,number,number];
export const mayoHallId=208693355;
export const mayoHallWall=0xa95055;

// Street-facing elevations only. The source photograph establishes the
// two-storey red/pink facade, tall divided windows, pilasters, pediments
// and bands; dimensions and window subdivisions are visual estimates.
// No model changes to the packed footprint, collision, height or roof.
export function mayoHallFacade(id:number,sourceType:string,ring:readonly P[],base:number,eaves:number){
 const positions:number[]=[],colors:number[]=[],edges=new Set<number>();
 const empty={positions,colors,edges};
 if(id!==mayoHallId||sourceType!=='way'||ring.length<12||ring.length>100||
   !Number.isFinite(base)||!Number.isFinite(eaves)||eaves-base<8||eaves-base>24||
   !ring.every(([x,z])=>Number.isFinite(x)&&Number.isFinite(z)&&x>=1705&&x<=1785&&z>=-302&&z<=-250))return empty;
 const winding=ring.reduce((v,a,i)=>{const b=ring[(i+1)%ring.length];return v+a[0]*b[1]-a[1]*b[0];},0);
 if(Math.abs(winding)<100)return empty;
 const side=winding>0?-1:1,h=eaves-base,palette=new Map<number,T.Color>();
 const trim=0xb96365,shadow=0x823c46,glass=0x40504f,mullion=0x8c7b75,deep=0x67454a;
 function tri(a:V,b:V,c:V,hex:number){
  let color=palette.get(hex);if(!color){color=new T.Color(hex);palette.set(hex,color);}
  positions.push(...a,...b,...c);for(let i=0;i<3;i++)colors.push(color.r,color.g,color.b);
 }
 const quad=(a:V,b:V,c:V,d:V,hex:number)=>{tri(a,b,c,hex);tri(a,c,d,hex);};
 for(let i=0;i<ring.length;i++){
  const a=ring[i],b=ring[(i+1)%ring.length],len=Math.hypot(b[0]-a[0],b[1]-a[1]);
  if(len<.2)continue;
  const dx=(b[0]-a[0])/len,dz=(b[1]-a[1])/len,nx=-dz*side,nz=dx*side;
  // Source camera is southeast of the mapped outline. Other faces,
  // including the rear, retain their previous material and shader.
  if(nx<.65&&nz<.65)continue;
  edges.add(i);
  const p=(u:number,y:number,d:number):V=>[a[0]+dx*u+nx*d,base+y*h,a[1]+dz*u+nz*d];
  const panel=(lo:number,hi:number,y:number,top:number,d:number,c:number)=>
   quad(p(lo,y,d),p(hi,y,d),p(hi,top,d),p(lo,top,d),c);
  // Thin relief strips, attached to the existing wall rather
  // than free-standing solids. All ornament stays below the eaves.
  function ledge(lo:number,hi:number,y:number,top:number,d:number,c:number){
   if(hi-lo<=.02||top<=y)return;
   panel(lo,hi,y,top,d,c);
   quad(p(lo,top,.015),p(lo,top,d),p(hi,top,d),p(hi,top,.015),c);
   // Sub-centimeter hidden returns do not warrant extra triangles.
   if(d>=.15)quad(p(lo,y,.015),p(hi,y,.015),p(hi,y,d),p(lo,y,d),shadow);
  }
  for(const [lo,hi,d,col] of [[.08,.105,.12,shadow],[.45,.475,.12,shadow],[.475,.49,.17,trim],[.51,.527,.10,trim],[.87,.885,.16,trim],[.925,.945,.17,trim]] as const)
   ledge(0,len,lo,hi,d,col);
  // Wide window bays are based on the photographed central and wing
  // elevations; short stepped returns only receive the common bands.
  if(len<2.5)continue;
  const count=Math.min(6,Math.max(1,Math.round(len/4.35))),step=len/count;
  for(let j=0;j<count;j++){
   const u=(j+.5)*step,w=step*.54,lo=u-w/2,hi=u+w/2;
   const pierW=Math.min(.20,step*.085);
   for(const center of [u-step*.43,u+step*.43]){
    const left=center-pierW,right=center+pierW;
    ledge(left,right,.54,.83,.11,trim);
    ledge(left-.06,right+.06,.82,.85,.17,trim);
    ledge(left-.05,right+.05,.535,.555,.14,shadow);
    ledge(left,right,.13,.40,.09,trim);
   }
   // Two large upper glazing panels, with the distinctive mullions.
   panel(lo-.09,hi+.09,.55,.805,.035,shadow);
   panel(lo,hi,.575,.79,.055,glass);
   const bar=Math.min(.045,w*.027);
   panel(u-bar,u+bar,.575,.79,.075,mullion);
   for(const q of [lo+w*.25,lo+w*.75])panel(q-bar*.55,q+bar*.55,.575,.79,.073,mullion);
   panel(lo,hi,.725,.735,.075,mullion);
   ledge(lo-.12,hi+.12,.552,.568,.12,trim);
   // Triangular crowns on the broad south-facing bays are visible in
   // the photo. Other returns receive a simple lintel, not invented motifs.
   const cap=Math.min(step*.38,w*.5+.11),left=u-cap,right=u+cap;
   ledge(left,right,.81,.823,.13,trim);
   if(nz>.65&&len>=6){
    tri(p(left,.823,.10),p(u,.865,.10),p(right,.823,.10),shadow);
    quad(p(left,.823,.15),p(u,.875,.15),p(u,.86,.15),p(left+.075,.823,.15),trim);
    quad(p(u,.875,.15),p(right,.823,.15),p(right-.075,.823,.15),p(u,.86,.15),trim);
   }else ledge(left,right,.823,.843,.13,trim);
   // Narrow lower windows and shallow framing, kept inside the
   // existing two-storey shell with no changes to walkable space.
   panel(lo-.06,hi+.06,.17,.375,.037,shadow);
   panel(lo,hi,.19,.35,.055,glass);
   panel(u-bar,u+bar,.19,.35,.073,mullion);
   ledge(lo-.10,hi+.10,.16,.175,.12,trim);
   ledge(lo-.11,hi+.11,.375,.393,.12,trim);
   // Balcony-like dark band and repeated small painted balusters.
   panel(lo,hi,.528,.548,.05,deep);
   for(let k=1;k<=5;k++){
    const x=lo+w*k/6;panel(x-.035,x+.035,.528,.548,.082,trim);
   }
  }
 }
 return empty;
}
