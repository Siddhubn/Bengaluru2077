import * as T from 'three';
import type {WorldPoint as P} from './world';

type V=[number,number,number];
// Public entrance anchor and compound tangent from the current OSM geometry.
// Dimensions below are modeled from proportions, not a surveyed measurement.
export const stPatrickGate={
 node:6584009981,compound:403474594,driveway:701072936,tile:'2_0',
 center:[1291.38,177.87] as P,alongFrom:[1281.198,216.597] as P,alongTo:[1293.226,170.384] as P,
};
const delta=[stPatrickGate.alongTo[0]-stPatrickGate.alongFrom[0],stPatrickGate.alongTo[1]-stPatrickGate.alongFrom[1]];
const length=Math.hypot(...delta),dx=delta[0]/length,dz=delta[1]/length;
const point=(u:number,d:number):P=>[stPatrickGate.center[0]+dx*u-dz*d,stPatrickGate.center[1]+dz*u+dx*d];
const postCenters=[-3.35,3.35],postHalf=.48;

// One bounded, render-only mesh owned by the mapped road tile. The driveway
// remains open; only the low pillars occupy ground and they require clearance.
export function ashokNagarGateTile(id:string,height:(x:number,z:number)=>number,clear:(x:number,z:number)=>boolean){
 const positions:number[]=[],colors:number[]=[];
 const result={positions,colors,gates:0};
 if(id!==stPatrickGate.tile)return result;
 for(const u of postCenters)for(const du of [-postHalf,0,postHalf])for(const d of [-postHalf,0,postHalf])
  if(!clear(...point(u+du,d)))return result;
 const ground=height(...stPatrickGate.center);
 if(!Number.isFinite(ground))return result;
 const p=(u:number,y:number,d:number):V=>{const [x,z]=point(u,d);return [x,ground+y,z];};
 const tones=new Map<number,T.Color>();
 function tri(a:V,b:V,c:V,color:number){
  let shade=tones.get(color);if(!shade){shade=new T.Color(color);tones.set(color,shade);}
  positions.push(...a,...b,...c);for(let i=0;i<3;i++)colors.push(shade.r,shade.g,shade.b);
 }
 function quad(a:V,b:V,c:V,d:V,color:number){tri(a,b,c,color);tri(a,c,d,color);}
 function box(a:number,b:number,y:number,h:number,d:number,e:number,c:number){
  quad(p(a,y,d),p(b,y,d),p(b,h,d),p(a,h,d),c);
  quad(p(b,y,e),p(a,y,e),p(a,h,e),p(b,h,e),c);
  quad(p(a,y,e),p(a,y,d),p(a,h,d),p(a,h,e),c);
  quad(p(b,y,d),p(b,y,e),p(b,h,e),p(b,h,d),c);
  quad(p(a,h,d),p(b,h,d),p(b,h,e),p(a,h,e),c);
  quad(p(a,y,e),p(b,y,e),p(b,y,d),p(a,y,d),c);
 }
 const stone=0xd5a896,rose=0xc98583,light=0xe1b6a2,band=0x885456,blue=0x92bfda,base=0x9c8478;
 for(const u of postCenters){
  box(u-postHalf,u+postHalf,.01,.36,-postHalf,postHalf,base);
  box(u-.4,u+.4,.36,4.1,-.39,.39,stone);
  for(const [lo,hi] of [[.36,.56],[1.13,1.22],[3.15,3.28],[3.65,3.85],[4,4.18]])
   box(u-.46,u+.46,lo,hi,-.46,.46,rose);
  box(u-.47,u+.47,4.18,4.33,-.47,.47,light);
  for(const face of [-1,1]){
   const d=face*.405,e=face*.435;
   box(u-.29,u-.21,.68,3.09,Math.min(d,e),Math.max(d,e),light);
   box(u+.21,u+.29,.68,3.09,Math.min(d,e),Math.max(d,e),light);
  }
 }
 // Shallow segmental opening, with the pink surround and pale-blue raised
 // curved pediment visible in the dated street-side photographs.
 const half=3.0,arch=(u:number)=>3.55+1.18*(1-(u/half)**2);
 for(let i=0;i<32;i++){
  const a=-half+2*half*i/32,b=-half+2*half*(i+1)/32,ya=arch(a),yb=arch(b);
  for(const d of [-.34,.34]){
   quad(p(a,ya,d),p(b,yb,d),p(b,5.04,d),p(a,5.04,d),stone);
   const f=Math.sign(d)*.395;
   quad(p(a,ya,f),p(b,yb,f),p(b,yb+.17,f),p(a,ya+.17,f),rose);
   quad(p(a,ya+.17,f),p(b,yb+.17,f),p(b,yb+.24,f),p(a,ya+.24,f),light);
  }
  quad(p(a,ya,-.34),p(a,ya,.34),p(b,yb,.34),p(b,yb,-.34),rose);
 }
 // Long blue frieze below the overhanging rose cornice, visible on
 // both street and compound faces. Simplified original geometric trim.
 for(const face of [-1,1]){
  const d=face*.35,e=face*.38;
  box(-2.96,2.96,4.86,5.04,Math.min(d,e),Math.max(d,e),blue);
 }
 box(-3.73,3.73,5.04,5.19,-.5,.5,band);
 box(-3.82,3.82,5.19,5.32,-.59,.59,light);
 box(-3.55,3.55,5.32,5.52,-.47,.47,rose);
 for(let u=-3.2;u<=3.21;u+=.38)for(const face of [-1,1]){
  const d=face*.476,e=face*.497;
  box(u-.08,u+.08,5.35,5.49,Math.min(d,e),Math.max(d,e),blue);
 }
 // The outline is flat at the central raised top and rolls down in
 // reverse curves to shallow wings, rather than a semicircular dome.
 const crest=(u:number)=>{
  const t=Math.min(1,Math.max(0,(Math.abs(u)-.55)/2.2));
  return 5.52+.79*(1-t*t*(3-2*t));
 };
 for(let i=0;i<28;i++){
  const a=-2.75+5.5*i/28,b=-2.75+5.5*(i+1)/28,ya=crest(a),yb=crest(b);
  for(const d of [-.33,.33]){
   quad(p(a,5.52,d),p(b,5.52,d),p(b,yb,d),p(a,ya,d),blue);
   const f=Math.sign(d)*.39;
   quad(p(a,ya,f),p(b,yb,f),p(b,yb+.11,f),p(a,ya+.11,f),rose);
  }
  quad(p(a,ya,-.33),p(b,yb,-.33),p(b,yb,.33),p(a,ya,.33),rose);
 }
 // Architectural plinths only; individual religious sculptures and metal
 // art are not reconstructed from the photographs.
 for(const u of postCenters)box(u-.36,u+.36,5.32,5.65,-.35,.35,light);
 box(-.34,.34,6.31,6.55,-.34,.34,light);
 result.gates=1;
 return result;
}
