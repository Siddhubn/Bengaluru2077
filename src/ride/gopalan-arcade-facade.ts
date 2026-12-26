import * as T from 'three';
import type {RideBuilding} from './world';
import {gopalanArcadeMatches,gopalanArcadeNear as near,gopalanArcadeRing as ref} from './gopalan-arcade-source';
export {gopalanArcadeId,gopalanArcadeRenderHeight} from './gopalan-arcade-source';
type V=[number,number,number];
export const gopalanArcadeWall=0xe1d4b6;

// Mysore Road front, documented 13 Dec 2026. Original geometry only:
// no photo textures, temporary decorations, tenant advertising, or
// navigable entrance; other sides are not reconstructed from these views.
export function gopalanArcadeFacade(b:RideBuilding,base:number){
 const positions:number[]=[],colors:number[]=[],edges=new Set<number>(),result={positions,colors,edges};
 if(!gopalanArcadeMatches(b)||!Number.isFinite(base))return result;
 const ring=b.rings[0],a=ring.find(p=>near(p,ref[6])),d=ring.find(p=>near(p,ref[7]));
 if(!a||!d)return result;
 const i=ring.findIndex((p,j)=>(p===a&&ring[(j+1)%ring.length]===d)||(p===d&&ring[(j+1)%ring.length]===a));
 if(i<0)return result;edges.add(i);
 const l=Math.hypot(d[0]-a[0],d[1]-a[1]),dx=(d[0]-a[0])/l,dz=(d[1]-a[1])/l;
 const p=(u:number,y:number,out:number):V=>[a[0]+dx*u-dz*out,base+y,a[1]+dz*u+dx*out];
 const palette=new Map<number,T.Color>(),cream=gopalanArcadeWall,trim=0xf1e3c5,shadow=0xb4a484,blue=0x214e6a,blueLight=0x345f78,dark=0x292e2d,gold=0xc8ab6b;
 function tri(a:V,b:V,c:V,hex:number){let tone=palette.get(hex);if(!tone){tone=new T.Color(hex);palette.set(hex,tone);}positions.push(...a,...b,...c);for(let i=0;i<3;i++)colors.push(tone.r,tone.g,tone.b);}
 const quad=(a:V,b:V,c:V,d:V,h:number)=>{tri(a,b,c,h);tri(a,c,d,h);};
 function panel(u:number,v:number,y:number,h:number,o:number,t:number){u=Math.max(0,u);v=Math.min(l,v);if(v<=u||h<=y)return;quad(p(u,y,o),p(v,y,o),p(v,h,o),p(u,h,o),t);}
 function arch(mid:number,r:number,bottom:number,spring:number,rise:number,o:number,t:number){
  panel(mid-r,mid+r,bottom,spring,o,t);
  for(let j=0;j<16;j++){const t0=Math.PI*j/16,t1=Math.PI*(j+1)/16;tri(p(mid,spring,o),p(mid+r*Math.cos(t0),spring+rise*Math.sin(t0),o),p(mid+r*Math.cos(t1),spring+rise*Math.sin(t1),o),t);}
  for(let j=0;j<16;j++){const t0=Math.PI*j/16,t1=Math.PI*(j+1)/16,q=(t:number,k:number)=>p(mid+(r+k)*Math.cos(t),spring+(rise+k)*Math.sin(t),o+(spring<3.2?.006:.018));quad(q(t0,0),q(t0,.22),q(t1,.22),q(t1,0),trim);}
 }
 const mid=l/2,centre=8.2,pier=2.8,wing=mid-centre-pier;
 // Flat street-grade paint only, shallow original relief above clearance.
 panel(0,l,.04,3.2,.012,cream);
 for(const y of [3.22,8.35,12.85,14.8]){panel(0,l,y,y+.24,.09,shadow);panel(0,l,y+.24,y+.49,.19,trim);}
 for(const sign of [-1,1]){
  const start=sign<0?6.1:mid+centre+pier,finish=sign<0?wing:l-6.1;
  const span=finish-start,step=span/4;
  for(let j=0;j<4;j++){
   const c=start+(j+.5)*step;
   arch(c,step*.34,.15,2.08,.84,.016,dark);
   panel(c-step*.34,c+step*.34,4.15,7.74,.044,0xbdb5a4);
   for(const off of [-step*.19,step*.19]){
    arch(c+off,step*.145,9.10,11.44,.75,.073,blue);
    panel(c+off-step*.145,c+off+step*.145,10.35,10.40,.095,blueLight);
   }
   const x=start+j*step;
   panel(x-.17,x+.17,3.75,12.65,.13,trim);
   panel(x-.25,x+.25,8.42,8.69,.20,shadow);
  }
 }
 // Monumental central glazed upper portico and two broad stepped piers.
 // Lower arched entry is a dark surface, not a hole or access claim.
 arch(mid,6.5,.05,2.10,1.00,.018,dark);
 panel(mid-centre,mid+centre,3.6,4.5,.13,trim);
 panel(mid-centre+.25,mid+centre-.25,4.52,11.65,.05,blue);
 for(const off of [-5.4,-1.8,1.8,5.4]){
  const x=mid+off;
  panel(x-.045,x+.045,4.52,11.65,.07,0x26353e);
  panel(x-.31,x+.31,4.52,11.65,.22,trim);
  panel(x-.52,x+.52,4.52,4.76,.26,shadow);
  panel(x-.55,x+.55,11.38,11.70,.27,trim);
 }
 panel(mid-centre,mid+centre,11.7,12.70,.17,cream);
 panel(mid-centre,mid+centre,12.7,13.15,.24,trim);
 for(const c of [mid-centre-pier/2,mid+centre+pier/2]){
  panel(c-pier/2,c+pier/2,.03,3.2,.020,cream);
  panel(c-pier/2,c+pier/2,3.2,16.55,.20,cream);
  panel(c-pier/2-.16,c+pier/2+.16,15.35,15.65,.27,shadow);
  panel(c-pier/2-.22,c+pier/2+.22,16.3,16.65,.31,trim);
  // Repeated original carved-looking relief, not copied sculptural artwork.
  for(let j=0;j<7;j++){const y=4.4+j*1.42;panel(c-.65,c+.65,y,y+.84,.24,shadow);panel(c-.54,c+.54,y+.08,y+.76,.263,cream);panel(c-.18,c+.18,y+.2,y+.64,.285,trim);}
 }
 // Curved corner towers visible in December views, purely architectural
 // upper silhouette; lower front remains flat and collision-safe. Depth
 // is limited to the wall and tall visual relief, ornamental dimensions
 // are inferred from the photographs, not surveyed.
 for(const c of [3.0,l-3.0]){
  const rad=2.8,bulge=.78;
  panel(c-rad,c+rad,.04,3.2,.019,cream);
  for(let j=0;j<16;j++){
   const t0=Math.PI*j/16,t1=Math.PI*(j+1)/16, q=(t:number,y:number,o=0)=>p(c-rad*Math.cos(t),y,.08+(bulge+o)*Math.sin(t));
   quad(q(t0,3.2),q(t1,3.2),q(t1,15.25),q(t0,15.25),cream);
   for(const [y,h] of [[4.15,7.79],[9.05,13.71]])if(j>=2&&j<=13&&j%5!==1)quad(q(t0,y,.025),q(t1,y,.025),q(t1,h,.025),q(t0,h,.025),j%3===0?blueLight:blue);
   for(const y of [3.26,8.22,14.45,15.1])quad(q(t0,y,.1),q(t1,y,.1),q(t1,y+.25,.1),q(t0,y+.25,.1),trim);
   // Closed shallow half-dome relief above the observed corner drum.
   for(let k=0;k<8;k++){
    const f=k*Math.PI/16,g=(k+1)*Math.PI/16;
    const dome=(t:number,s:number)=>p(c-rad*Math.cos(t)*Math.cos(s),15.35+2.75*Math.sin(s),.09+bulge*Math.sin(t)*Math.cos(s));
    const A=dome(t0,f),B=dome(t1,f),C=dome(t1,g),D=dome(t0,g);
    if(k===7)tri(A,B,C,gold);else quad(A,B,C,D,gold);
   }
  }
 }
 return result;
}
