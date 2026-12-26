import * as T from 'three';
import type {RideBuilding,WorldPoint as P} from './world';
import signs from './childrens-library-signs.json';

type V=[number,number,number];
export const childrensLibraryId=52059624;
const packed:P[]=[[-562,-446.2],[-562,-433.1],[-521.4,-432.4],[-521.5,-445.6]];
const bundled:P[]=[[-521.42,-445.56],[-521.42,-432.44],[-562.05,-433.1],[-562.05,-446.23]];
const near=(a:P,b:P)=>Math.hypot(a[0]-b[0],a[1]-b[1])<.045;
function match(r:readonly P[],ref:readonly P[]){
 return r.length===ref.length&&r.some((p,i)=>near(p,ref[0])&&[1,-1].some(dir=>ref.every((q,j)=>near(r[(i+dir*j+r.length)%r.length],q))));
}
export function childrensLibraryMatches(b:RideBuilding){
 return b.id===childrensLibraryId&&(b.sourceType??'way')==='way'&&!b.part&&b.rings.length===1&&
 b.height===7&&b.heightBasis==='Estimated'&&(match(b.rings[0],packed)||match(b.rings[0],bundled));
}

// The 13 Dec 2026 frontal photos, actual east-end footpath and camera location
// corroborate the 13.1m east elevation, not the 40.6m unphotographed side.
// Relative heights are inferred from the photo, not a survey. This changes
// visual geometry only; the original 7m Estimated solid remains physical.
export function childrensLibraryGeometry(b:RideBuilding,base:number){
 const positions:number[]=[],colors:number[]=[],result={positions,colors};
 if(!childrensLibraryMatches(b)||!Number.isFinite(base))return result;
 const r=b.rings[0],ref=match(r,packed)?packed:bundled;
 const a=r.find(p=>near(p,ref===packed?packed[2]:bundled[1]))!,q=r.find(p=>near(p,ref===packed?packed[3]:bundled[0]))!;
 const span=Math.hypot(q[0]-a[0],q[1]-a[1]),dx=(q[0]-a[0])/span,dz=(q[1]-a[1])/span;
 // South to north along the short side; positive depth is east.
 const p=(u:number,y:number,d:number):V=>[a[0]+u*dx-dz*d,base+y,a[1]+u*dz+dx*d];
 const palette=new Map<number,T.Color>();
 function tri(a:V,b:V,c:V,col:number){
  let shade=palette.get(col);if(!shade){shade=new T.Color(col);palette.set(col,shade);}
  positions.push(...a,...b,...c);for(let j=0;j<3;j++)colors.push(shade.r,shade.g,shade.b);
 }
 const quad=(a:V,b:V,c:V,d:V,col:number)=>{tri(a,b,c,col);tri(a,c,d,col);};
 const at=([x,z]:P,y:number):V=>[x,base+y,z];
 const cream=0xc5b79b,light=0xd9c9a9,shade=0x9c8c72,roof=0xb4a58b,mustard=0xc78332,cap=0xd29848,
 charcoal=0x2d2e29,metal=0xbebbb0,green=0x28534b,red=0xa74635,white=0xd3c9b3,blue=0x253b5c;
 // Neutral, low flat shell only for the unphotographed rear/long sides.
 // Front brise-soleil, eaves and parapet are separate original relief.
 const eave=3.13;
 const area=r.reduce((sum,f,i)=>{const g=r[(i+1)%r.length];return sum+f[0]*g[1]-g[0]*f[1];},0);
 for(let j=0;j<r.length;j++){
  const f=r[j],g=r[(j+1)%r.length],[l,h]=area>0?[g,f]:[f,g];
  quad(at(l,.015),at(h,.015),at(h,eave),at(l,eave),cream);
 }
 for(const [i,j,k] of T.ShapeUtils.triangulateShape(r.map(x=>new T.Vector2(...x)),[])){
  const A=at(r[i],eave),B=at(r[j],eave),C=at(r[k],eave);
  if((B[0]-A[0])*(C[2]-A[2])-(B[2]-A[2])*(C[0]-A[0])>0)tri(A,C,B,roof);else tri(A,B,C,roof);
 }
 function panel(l:number,t:number,y:number,h:number,d:number,col:number){
  l=Math.max(0,l);t=Math.min(span,t);if(t<=l||h<=y)return;
  quad(p(l,y,d),p(t,y,d),p(t,h,d),p(l,h,d),col);
 }
 function box(l:number,t:number,y:number,h:number,d:number,e:number,col:number){
  l=Math.max(0,l);t=Math.min(span,t);if(t<=l||h<=y)return;
  panel(l,t,y,h,e,col);
  quad(p(l,y,d),p(l,y,e),p(l,h,e),p(l,h,d),col);
  quad(p(t,y,e),p(t,y,d),p(t,h,d),p(t,h,e),col);
  quad(p(l,h,d),p(l,h,e),p(t,h,e),p(t,h,d),col);
 }
 // Small turned balusters follow the visible lower and roof rail profiles.
 function baluster(u:number,low:number,high:number,depth:number){
  const profile=[[0,.038],[.23,.025],[.47,.043],[.72,.026],[1,.038]];
  for(let k=1;k<profile.length;k++){
   const [a,r]=profile[k-1],[b,t]=profile[k];
   for(let j=0;j<6;j++){
    const around=(angle:number,along:number,rad:number)=>p(u+Math.sin(angle)*rad,low+(high-low)*along,depth+Math.cos(angle)*rad);
    const angle=j*Math.PI/3,next=(j+1)*Math.PI/3;
    quad(around(angle,a,r),around(next,a,r),around(next,b,t),around(angle,b,t),cream);
   }
  }
 }
 function boards(l:number,h:number){
  const count=Math.max(4,Math.round((h-l)/.20));
  for(let j=0;j<count;j++){
   const x=l+(h-l)*j/count,w=(h-l)/count;
   box(x+.018,x+w-.014,2.10,2.60,.055,.115,[red,white,green][j%3]);
   panel(x+w*.46,x+w*.54,2.16,2.54,.119,shade);
  }
 }
 // Seven bays: six grilled openings and one central recessed entrance,
 // with the paired round yellow columns seen in the wide photo.
 const columns=[.025,.055,.158,.179,.278,.302,.423,.563,.697,.721,.822,.843,.956,.98].map(t=>t*span);
 const openings=[[.064,.150],[.182,.270],[.309,.414],[.573,.688],[.726,.814],[.850,.947]];
 panel(0,span,.04,2.64,.035,charcoal);
 box(0,span,.015,.13,0,.135,shade);
 for(const [i,[lo,hi]] of openings.entries()){
  const l=lo*span,h=hi*span;
  panel(l,h,.57,2.10,.06,charcoal);
  // Decorative three-colour vertical boards above the grille.
  boards(l,h);
  // Diamonds, clipped to the rectangular aperture; no transparent interior.
  const low=.59,high=2.10,width=h-l,dy=high-low,step=.14;
  for(const slope of [-1,1])for(let x=-dy;x<width+dy+step;x+=step){
   const y0=Math.max(0,slope===1?-x:x-width),y1=Math.min(dy,slope===1?width-x:x);
   if(y1<=y0)continue;
   const u0=l+x+slope*y0,u1=l+x+slope*y1,th=.009;
   quad(p(Math.max(l,u0-th),low+y0,.125),p(Math.min(h,u0+th),low+y0,.125),p(Math.min(h,u1+th),low+y1,.125),p(Math.max(l,u1-th),low+y1,.125),metal);
  }
  box(l,h,.48,.58,.04,.17,light);
  if(i===2||i===3)box(l,h,.09,.48,.04,.13,shade);
  else{
   panel(l,h,.12,.48,.038,charcoal);
   box(l,h,.10,.17,.04,.13,shade);
   for(let u=l+.10;u<h-.05;u+=.17)baluster(u,.17,.48,.105);
  }
 }
 // One sealed dark doorway; slatted retractable gate sides shown closed
 // around the open-looking recess, not a traversable interior.
 const entryL=span*.435,entryR=span*.557;
 boards(entryL,entryR);
 panel(entryL,entryR,.13,1.92,.068,0x22211d);
 box(entryL,entryR,.12,.18,.04,.15,shade);
 for(const side of [entryL,entryR-.18])for(let u=side;u<side+.18;u+=.035)box(u,u+.016,.18,1.92,.06,.128,metal);
 // Original tapered round shafts in a single vertex-color mesh.
 for(const u of columns){
  box(u-.13,u+.13,.04,.56,.012,.19,cream);
  for(const [y,h,radius,tip,c] of [[.56,.66,.105,.113,cap],[.66,2.54,.086,.073,mustard],[2.54,2.64,.112,.125,cap]]){
   for(let s=0;s<12;s++){
    const t=s*Math.PI/6,v=(s+1)*Math.PI/6;
    const around=(angle:number,r:number,h:number)=>p(u+Math.sin(angle)*r,h,.12+Math.cos(angle)*r);
    quad(around(t,radius,y),around(v,radius,y),around(v,tip,h),around(t,tip,h),c);
   }
  }
 }
 box(0,span,2.64,2.90,0,.16,cream);
 box(0,span,2.90,2.97,0,.205,shade);
 box(0,span,2.97,3.13,0,.19,light);
 box(0,span,3.13,3.28,0,.18,cream);
 // Flat parapet, low open balustrade with rectangular piers.
 box(0,span,3.28,3.36,0,.16,shade);
 for(let i=0;i<7;i++){
  const l=span*i/7,h=span*(i+1)/7;
  box(l,l+.26,3.36,3.65,0,.17,cream);
  for(let u=l+.39;u<h-.15;u+=.17)baluster(u,3.36,3.58,.095);
 }
 box(span-.25,span,3.36,3.65,0,.17,cream);
 box(0,span,3.58,3.65,0,.19,light);
 // The visible Kannada plaques are independently typeset from the
 // transcribed text, not image textures. Text is batched as tiny panels.
 function sign(i:number,l:number,h:number,low:number,high:number,bg:number,ink:number,d:number){
  box(l,h,low,high,.13,d,bg);
  const s=signs[i],pad=(h-l)*.035,wp=h-l-pad*2,hp=(high-low)*.76;
  for(const [x1,x2,y1,y2] of s.rects)panel(l+pad+wp*x1/s.width,l+pad+wp*x2/s.width,low+(high-low)*.12+hp*(1-y2/s.height),low+(high-low)*.12+hp*(1-y1/s.height),d+.005,ink);
 }
 sign(0,span*.388,span*.613,2.72,3.01,white,0x603634,.211);
 sign(1,entryL,entryR,1.92,2.11,blue,white,.155);
 return result;
}
