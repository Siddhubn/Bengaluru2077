import * as T from 'three';
import type {RideBuilding} from './world';
import {shantinagarBmtcHqMatches,shantinagarBmtcHqNear as near,shantinagarBmtcHqRing as ref} from './shantinagar-bmtc-hq-source';
type V=[number,number,number];

// Terminal-facing north section of the long east wall, corroborated by
// the wide 13 Dec 2026 TTMC station photographs (views 02 and 03).
// The distant end is not a survey: retain the southern remainder's
// existing default appearance. Do not open terminal/store entrances,
// create new signage, reconstruct interiors or alter access/collision.
export const shantinagarBmtcEastSpan=72;
export function shantinagarBmtcEastFacade(b:RideBuilding,base:number){
 const positions:number[]=[],colors:number[]=[],edges=new Set<number>(),result={positions,colors,edges};
 if(!shantinagarBmtcHqMatches(b)||!Number.isFinite(base))return result;
 const ring=b.rings[0],a=ring.find(p=>near(p,ref[1])),d=ring.find(p=>near(p,ref[2]));
 if(!a||!d)return result;
 const i=ring.findIndex((p,j)=>(p===a&&ring[(j+1)%ring.length]===d)||(p===d&&ring[(j+1)%ring.length]===a));
 if(i<0)return result;edges.add(i);
 const l=Math.hypot(d[0]-a[0],d[1]-a[1]),dx=(d[0]-a[0])/l,dz=(d[1]-a[1])/l;
 const begin=l-shantinagarBmtcEastSpan,finish=l,p=(u:number,y:number,out:number):V=>[a[0]+dx*u-dz*out,base+y,a[1]+dz*u+dx*out];
 const palette=new Map<number,T.Color>(),cream=0xc9c1a9,pink=0xc5aaa2,pinkShade=0xb29790,dark=0x3e3b36,red=0xa55056,windowTone=[0x424a4b,0x525959,0x60635f],metal=0x817c70;
 function tri(a:V,b:V,c:V,hex:number){
  let tone=palette.get(hex);if(!tone){tone=new T.Color(hex);palette.set(hex,tone);}
  positions.push(...a,...b,...c);for(let i=0;i<3;i++)colors.push(tone.r,tone.g,tone.b);
 }
 const quad=(a:V,b:V,c:V,d:V,hex:number)=>{tri(a,b,c,hex);tri(a,c,d,hex);};
 function panel(u:number,v:number,y:number,h:number,depth:number,hex:number){
  u=Math.max(begin,u);v=Math.min(finish,v);if(v<=u||h<=y)return;
  quad(p(u,y,depth),p(v,y,depth),p(v,h,depth),p(u,h,depth),hex);
 }
 // Local overlay only: do not alter the original wall color or style of
 // the unsurveyed southern section. Reproduce the observed deck bands on
 // the upper portion using shallow relief, with only surface color below.
 panel(begin,finish,.04,3.24,.017,dark);
 panel(begin,finish,3.25,21.7,.042,pink);
 // Broad dark-looking lower public terminal level, on the existing solid.
 panel(begin,finish,3.25,4.12,.05,dark);
 panel(begin,finish,4.9,7.04,.055,dark);
 const cols=12,pitch=shantinagarBmtcEastSpan/cols;
 for(let c=0;c<=cols;c++){
  const u=begin+c*pitch;
  panel(u-.32,u+.32,.04,3.24,.022,cream);
  panel(u-.23,u+.23,4.9,7.04,.076,metal);
 }
 // The lowest two deck front bands line up with the photographed B Block
 // continuation, but use only the actual independent C Block edge.
 for(const y of [4.15,7.05]){
  panel(begin,finish,y,y+.75,.10,cream);panel(begin,finish,y+.46,y+.59,.12,red);
 }
 // Upper levels: broad cream deck parapets and repeated small dark
 // windows set against the recessed-looking pink wall. Window count and
 // fine construction spacing are visual estimates, not measured plans.
 for(let row=0;row<4;row++){
  const y=8.0+row*3.1,h=y+3.0;
  panel(begin,finish,y,y+.93,.13,cream);
  panel(begin,finish,y+.93,h,.063,row%2===0?pink:pinkShade);
  panel(begin,finish,h-.18,h,.086,0x9a9384);
  for(let c=0;c<cols;c++){
   const u=begin+c*pitch;
   panel(u+.65,u+2.08,y+1.26,y+2.06,.09,windowTone[(row+c)%windowTone.length]);
   panel(u+3.11,u+4.55,y+1.26,y+2.06,.09,windowTone[(row+c+1)%windowTone.length]);
   for(const x of [u+1.34,u+3.83])panel(x-.035,x+.035,y+1.26,y+2.06,.116,metal);
   panel(u+.14,u+.29,y+.93,h-.18,.095,cream);
  }
 }
 panel(begin,finish,20.55,21.7,.10,cream);
 // Red corner fascia observed at the photographed end. It lies only on
 // this wall and does not overlap the separate blue-glass north model.
 panel(finish-.34,finish-.015,3.25,21.7,.14,red);
 // At the evidence limit, blend via narrow plain strips rather than
 // inventing a sharp structural joint or modifying the physical shell.
 panel(begin,begin+.12,3.25,21.7,.065,0xb9a99e);
 return result;
}
