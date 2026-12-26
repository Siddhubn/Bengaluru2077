import * as T from 'three';
import type {RideBuilding,WorldPoint as P} from './world';

type V=[number,number,number];
type Shell={height:number;min:number;packed:P[];bundled?:P[]};
export const prestigeMinskPodium=1113115280;
export const prestigeMinskShells:Record<number,Shell>={
 1113115280:{height:27,min:0,packed:[[168.8,-1131.3],[174.6,-1129.3],[191.2,-1139.4],[209.5,-1150.5],[201.9,-1166.5],[195.8,-1168.4],[194.5,-1164.5],[180.1,-1141.5]],
 bundled:[[174.67,-1129.3],[168.82,-1131.3],[180.09,-1141.53],[194.5,-1164.43],[195.8,-1168.44],[201.98,-1166.44],[209.46,-1150.54],[191.25,-1139.42]]},
 1113115281:{height:59,min:0,packed:[[142.3,-1139.8],[168.8,-1131.3],[180.1,-1141.5],[194.5,-1164.5],[195.8,-1168.4],[172.6,-1175.7],[155.6,-1181.1],[150.6,-1165.8]]},
 1240555815:{height:59,min:27,packed:[[155.6,-1181.1],[172.6,-1175.7],[195.8,-1168.4],[196.5,-1170.9],[197.5,-1174.2],[174.3,-1181.5],[157.4,-1186.8],[156.2,-1183]]},
 1240555816:{height:59,min:0,packed:[[157.4,-1186.8],[174.3,-1181.5],[197.5,-1174.2],[205.1,-1198.6],[185.5,-1204.9],[165.4,-1211.4]]}
};
const near=(a:P,b:P)=>Math.hypot(a[0]-b[0],a[1]-b[1])<.043;
const match=(ring:P[],ref:P[])=>ring.length===ref.length&&ring.some((p,i)=>near(p,ref[0])&&[1,-1].some(dir=>ref.every((q,j)=>near(ring[(i+dir*j+ring.length)%ring.length],q))));
export function prestigeMinskMatches(b:RideBuilding){
 const ref=prestigeMinskShells[b.id];
 return !!ref&&(b.sourceType??'way')==='way'&&!b.part&&b.height===ref.height&&(b.minHeight??0)===ref.min&&b.heightBasis==='Sourced'&&b.wallMaterial==='glass'&&b.rings.length===1&&
 (match(b.rings[0],ref.packed)||!!ref.bundled&&match(b.rings[0],ref.bundled));
}
type Edge={id:number;a:P;b:P;start:number;length:number};
// Continuous south-to-east street-facing glazed elevation, composed of
// actual independently mapped volumes. The site landuse is not a building.
const chain:Omit<Edge,'start'|'length'>[]=[
 {id:1113115281,a:[142.3,-1139.8],b:[168.8,-1131.3]},
 {id:1113115281,a:[168.8,-1131.3],b:[180.1,-1141.5]},
 {id:1113115281,a:[180.1,-1141.5],b:[194.5,-1164.5]},
 {id:1113115281,a:[194.5,-1164.5],b:[195.8,-1168.4]},
 {id:1240555815,a:[195.8,-1168.4],b:[196.5,-1170.9]},
 {id:1240555815,a:[196.5,-1170.9],b:[197.5,-1174.2]},
 {id:1240555816,a:[197.5,-1174.2],b:[205.1,-1198.6]}
];
let length=0;
const towerEdges:Edge[]=chain.map(edge=>{const l=Math.hypot(edge.b[0]-edge.a[0],edge.b[1]-edge.a[1]),start=length;length+=l;return {...edge,start,length:l};});
const podiumChain:P[]=[[168.8,-1131.3],[174.6,-1129.3],[191.2,-1139.4],[209.5,-1150.5],[201.9,-1166.5]];
let podiumLength=0;
const podiumEdges:Edge[]=podiumChain.slice(1).map((b,i)=>{const a=podiumChain[i],l=Math.hypot(b[0]-a[0],b[1]-a[1]),start=podiumLength;podiumLength+=l;return {id:prestigeMinskPodium,a,b,start,length:l};});
const glass=[0x3b75a1,0x38749f,0x447da5,0x31658c,0x4c81a2,0x326a93];
const trim=0x899aa5,deep=0x202c35,frame=0x263943,shadow=0x273641;

// Dated 4 Dec 2026 street photographs show a blue glazed sweep, strong
// diagonal dark seam and dark right-side bays. Reconstruct these as original
// bounded relief on the real four volumes, not invented openings or new
// collision/height metadata. Unphotographed faces retain the existing model.
export function prestigeMinskFacade(b:RideBuilding,base:number){
 const positions:number[]=[],colors:number[]=[],edges=new Set<number>(),result={positions,colors,edges};
 if(!prestigeMinskMatches(b)||!Number.isFinite(base))return result;
 const ring=b.rings[0],podium=b.id===prestigeMinskPodium;
 const selected=(podium?podiumEdges:towerEdges).filter(e=>e.id===b.id);
 const palette=new Map<number,T.Color>();
 function tri(a:V,b:V,c:V,hex:number){
  let tone=palette.get(hex);if(!tone){tone=new T.Color(hex);palette.set(hex,tone);}
  positions.push(...a,...b,...c);for(let i=0;i<3;i++)colors.push(tone.r,tone.g,tone.b);
 }
 const quad=(a:V,b:V,c:V,d:V,hex:number)=>{tri(a,b,c,hex);tri(a,c,d,hex);};
 for(const e of selected){
  // The packed and bundled versions differ only in rounding: resolve the
  // actual edge by the matched source vertices, rather than moving them.
  const close=(ref:P)=>ring.find(p=>Math.hypot(p[0]-ref[0],p[1]-ref[1])<.13);
  const a=close(e.a),d=close(e.b);
  if(!a||!d)continue;
  const n=ring.findIndex((p,i)=>(p===a&&ring[(i+1)%ring.length]===d)||(p===d&&ring[(i+1)%ring.length]===a));
  if(n<0)continue;edges.add(n);
  const l=Math.hypot(d[0]-a[0],d[1]-a[1]),dx=(d[0]-a[0])/l,dz=(d[1]-a[1])/l;
  const p=(u:number,y:number,out:number):V=>[a[0]+dx*u-dz*out,base+y,a[1]+dz*u+dx*out];
  const global=(u:number)=>e.start+u*e.length/l,local=(g:number)=>(g-e.start)*l/e.length;
  function panel(u:number,v:number,y:number,h:number,depth:number,hex:number){
   u=Math.max(0,u);v=Math.min(l,v);
   if(v<=u||h<=y)return;
   // South/east-facing winding; positive depth is out of the source shell.
   quad(p(u,y,depth),p(v,y,depth),p(v,h,depth),p(u,h,depth),hex);
  }
  const low=podium ? 3.25 : 27.16,high=b.height-.78;
  panel(0,l,low,high,.04,deep);
  const pitch=1.65,rows=Math.ceil((high-low)/1.60),cols=Math.ceil(e.length/pitch);
  for(let i=0;i<cols;i++)for(let j=0;j<rows;j++){
   const u=i*l/cols,v=(i+1)*l/cols,y=low+(high-low)*j/rows,h=low+(high-low)*(j+1)/rows;
   const seed=((Math.floor(global(u)/pitch)*37+j*19+b.id)%13+13)%13;
   panel(u+.035,v-.035,y+.025,h-.025,.065,glass[seed%glass.length]);
  }
  // The strong facade mullion grid is made of blue-black original
  // strips, not a photograph or unmeasured window/tenant layout.
  for(let i=0;i<=cols;i++){const u=i*l/cols;panel(u-.028,u+.028,low,high,.08,frame);}
  for(let j=0;j<=rows;j++){const y=low+(high-low)*j/rows;panel(0,l,y-.025,y+.025,.08,frame);}
  function roofWord(word:string,from:number,to:number,low:number,high:number){
   // Original small lettering on the photo-observed dark panels;
   // no photo trace, crest, or proprietary logo asset is included.
   const glyphs:Record<string,string[]>={P:['11110','10001','10001','11110','10000','10000','10000'],R:['11110','10001','10001','11110','10100','10010','10001'],E:['11111','10000','10000','11110','10000','10000','11111'],S:['01111','10000','10000','01110','00001','00001','11110'],T:['11111','00100','00100','00100','00100','00100','00100'],I:['111','010','010','010','010','010','111'],G:['01110','10001','10000','10111','10001','10001','01110'],O:['01110','10001','10001','10001','10001','10001','01110'],U:['10001','10001','10001','10001','10001','10001','01110']};
   const cells=Array.from(word).reduce((n,c)=>n+glyphs[c][0].length+1,0)-1,w=(to-from)/cells;
   let cursor=0;
   for(const c of word){
    const grid=glyphs[c];for(let row=0;row<7;row++)for(let col=0;col<grid[row].length;col++)if(grid[row][col]==='1'){
     const a=local(from+(cursor+col)*w),b=local(from+(cursor+col+1)*w);
     const h=(high-low)/7;
     panel(a,b,high-(row+1)*h,high-row*h,.159,0xd0c5a0);
    }
    cursor+=grid[0].length+1;
   }
  }
  if(podium){
   for(const y of [5.4,10.0,14.8,19.3,24.8])panel(0,l,y,y+.15,.105,trim);
   panel(0,l,25.5,27,.11,shadow);
   // A mapped service road touches the podium footprint. The normal shell
   // supplies base colour; never project relief at vehicle/ground height.
  }else{
   panel(0,l,58.2,59,.12,deep);
   for(const [a,b] of [[.008*length,.082*length],[.91*length,.985*length]]){
    panel(local(a),local(b),56.1,59,.153,0x222d35);
    roofWord('PRESTIGE',a+(b-a)*.065,b-(b-a)*.065,57.25,58.5);
    roofWord('GROUP',a+(b-a)*.25,b-(b-a)*.25,56.4,56.95);
   }

   panel(0,l,27.15,27.48,.10,shadow);
   // The slanted seam continues on the measured faceted perimeter. Break
   // points are estimated from the image, not construction dimensions.
   const keys=[[0,57],[.39*length,56.2],[.76*length,31.5],[length,30.0]];
   for(let j=1;j<keys.length;j++){
    const [g0,y0]=keys[j-1],[g1,y1]=keys[j],from=Math.max(g0,e.start),to=Math.min(g1,e.start+e.length);
    if(to<=from)continue;
    const f=(g:number)=>y0+(y1-y0)*(g-g0)/(g1-g0);
    quad(p(local(from),f(from)-.43,.14),p(local(to),f(to)-.43,.14),p(local(to),f(to)+.43,.14),p(local(from),f(from)+.43,.14),deep);
   }
   // Right-side dark horizontal bands from the observed street view.
   // Retain the actual mapped closed shell; these never create balconies.
   const l0=Math.max(0,local(.855*length)),r0=Math.min(l,local(.988*length));
   if(r0>l0){
    panel(l0,r0,33,55,.115,0x182630);
    for(let j=0;j<6;j++){
     const y=33.7+j*3.43;
     panel(l0+.08,r0-.08,y,y+1.33,.14,0x57778b);
     panel(l0+.08,r0-.08,y+1.33,y+1.48,.15,shadow);
    }
   }
  }
 }
 return result;
}
