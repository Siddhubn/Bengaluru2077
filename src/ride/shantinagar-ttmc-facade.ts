import * as T from 'three';
import type {RideBuilding,WorldPoint as P} from './world';
import {shantinagarTtmcMatches,shantinagarTtmcNear as near,shantinagarTtmcRing as ref} from './shantinagar-ttmc-source';
type V=[number,number,number];
export const shantinagarTtmcWall=0xc4bdab;
const lengths=ref.slice(14,19).map((a,i)=>Math.hypot(ref[i+15][0]-a[0],ref[i+15][1]-a[1]));
const width=lengths.reduce((a,b)=>a+b,0);
const start=lengths.map((_,i)=>lengths.slice(0,i).reduce((a,b)=>a+b,0));

// Two geolocated 13 Dec 2026 photographs show the north elevation. Paint
// the source-plane lower bay pattern and add only high architectural
// relief so no roadway, terminal path, door or collision is redefined.
// All existing stop names, signs, bus models, routing, access and other
// blocks are unaffected; no new label, logo or photo texture is created.
export function shantinagarTtmcFacade(b:RideBuilding,base:number){
 const positions:number[]=[],colors:number[]=[],edges=new Set<number>(),result={positions,colors,edges};
 if(!shantinagarTtmcMatches(b)||!Number.isFinite(base))return result;
 const ring=b.rings[0],palette=new Map<number,T.Color>();
 const blue=[0x4d8db0,0x5597b8,0x4788a8,0x609dbb,0x548eac],white=0xd2d4d1,red=0xa34e58,pink=0xc7a6a1,beam=0xc4b9a1,dark=0x303a3b,frame=0x637780;
 function tri(a:V,b:V,c:V,hex:number){
  let tone=palette.get(hex);if(!tone){tone=new T.Color(hex);palette.set(hex,tone);}
  positions.push(...a,...b,...c);for(let i=0;i<3;i++)colors.push(tone.r,tone.g,tone.b);
 }
 const quad=(a:V,b:V,c:V,d:V,hex:number)=>{tri(a,b,c,hex);tri(a,c,d,hex);};
 for(let k=14;k<19;k++){
  const a=ring.find(p=>near(p,ref[k])),d=ring.find(p=>near(p,ref[k+1]));
  if(!a||!d)continue;
  const i=ring.findIndex((p,j)=>(p===a&&ring[(j+1)%ring.length]===d)||(p===d&&ring[(j+1)%ring.length]===a));
  if(i<0)continue;edges.add(i);
  const len=Math.hypot(d[0]-a[0],d[1]-a[1]),dx=(d[0]-a[0])/len,dz=(d[1]-a[1])/len;
  const g0=start[k-14],g1=g0+lengths[k-14],local=(g:number)=>(g-g0)*len/lengths[k-14];
  const p=(u:number,y:number,out:number):V=>[a[0]+dx*u-dz*out,base+y,a[1]+dz*u+dx*out];
  function panel(left:number,right:number,y:number,h:number,depth:number,hex:number){
   const u=Math.max(0,local(left)),v=Math.min(len,local(right));if(v<=u||h<=y)return;
   quad(p(u,y,depth),p(v,y,depth),p(v,h,depth),p(u,h,depth),hex);
  }
  // Ground-level dark bays are surface colour only. This is an exterior
  // simulation, not an accessible opening or reconstructed interior.
  panel(0,width,.02,4.12,.013,dark);
  const bays=6;
  for(let j=0;j<=bays;j++){
   const x=width*j/bays;
   panel(x-.39,x+.39,.02,4.12,.017,0xafa99b);
   panel(x-.37,x+.37,.25,.85,.020,0x7a807b);
  }
  // Two beige horizontal terminal deck bands with their red trim. The
  // lower band projects only above normal vehicle clearance.
  for(const y of [4.15,7.05]){
   panel(0,width,y,y+.75,.09,beam);
   panel(0,width,y+.48,y+.60,.11,red);
   panel(0,width,y+.60,y+.75,.105,0xd0c5b2);
  }
  panel(0,width,4.90,7.04,.035,0x383b39);
  for(let j=0;j<=bays;j++){
   const x=width*j/bays;panel(x-.22,x+.22,4.9,7.05,.065,0x8b7060);
  }
  panel(0,width,7.82,10.15,.04,pink);
  for(let n=0;n<6;n++){
   const x=width*(n+.55)/6;panel(x-.50,x+.80,8.45,9.18,.065,0x566264);
  }
  // A dark open-bay appearance on the left, broad blue/white curtain
  // wall on the right, continuous across the actual north-facing edges.
  // The colours and bay divisions are photo-referenced visual estimates.
  const glazed=width*.24;
  panel(0,glazed,10.15,18.6,.05,0x575856);
  for(const y of [10.25,13.05,15.85]){
   panel(0,glazed,y,y+.60,.09,white);panel(0,glazed,y+.60,y+2.56,.065,0x313c3e);
  }
  for(const x of [0,glazed*.49,glazed])panel(x-.2,x+.2,10.25,18.6,.11,0xbab8ad);
  panel(0,glazed,17.85,18.6,.105,red);
  panel(glazed,width,10.15,18.6,.045,white);
  for(const [lo,hi] of [[10.8,13.25],[14.2,17.25]]){
   panel(glazed,width,lo,hi,.065,frame);
   const cols=26,rows=hi-lo>2.7?3:2,pitch=(width-glazed)/cols;
   for(let col=0;col<cols;col++)for(let row=0;row<rows;row++){
    const y=lo+(hi-lo)*row/rows,h=lo+(hi-lo)*(row+1)/rows;
    panel(glazed+col*pitch+.037,glazed+(col+1)*pitch-.037,y+.036,h-.036,.094,blue[(col+row*7)%blue.length]);
   }
  }
  panel(glazed,width,13.25,14.2,.09,white);
  panel(glazed,width,17.25,17.85,.09,white);
  panel(0,width,17.85,18.6,.115,red);
  // Vertical cladding joints keep the upper white bands readable.
  for(let col=0;col<=26;col++){
   const x=glazed+(width-glazed)*col/26;
   for(const [lo,hi] of [[10.15,10.8],[13.25,14.2],[17.25,17.85]])panel(x-.017,x+.017,lo,hi,.125,0x8e9698);
  }
 }
 return result;
}
