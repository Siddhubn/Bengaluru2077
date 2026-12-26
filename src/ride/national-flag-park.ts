import * as T from 'three';
import type {WorldPoint as P} from './world';

type V=[number,number,number];
type Mesh={positions:number[];colors:number[]};
// The current OSM civic objects are distinct from the Marksquare
// commercial landuse and its private foyer. Each point is projected into
// the game's pinned origin (rounded to centimetres).
export const flagPark={
 tile:'1_-1',plaza:574103557,
 fountain:{id:4017403931,center:[723.74,-159.5] as P,radius:2.2},
 mast:{id:10753340332,center:[726.62,-154.58] as P,radius:1.05,height:15},
};
export const flagCloth={width:2.4,height:1.6,spokes:24,colors:[0xff9933,0xffffff,0x138808,0x000080] as const};
const TAU=2*Math.PI;

function builder(){
 const mesh:Mesh={positions:[],colors:[]},tones=new Map<number,T.Color>();
 function tri(a:V,b:V,c:V,color:number){
  let shade=tones.get(color);if(!shade){shade=new T.Color(color);tones.set(color,shade);}
  mesh.positions.push(...a,...b,...c);for(let i=0;i<3;i++)mesh.colors.push(shade.r,shade.g,shade.b);
 }
 const quad=(a:V,b:V,c:V,d:V,color:number)=>{tri(a,b,c,color);tri(a,c,d,color);};
 return {mesh,tri,quad};
}

// Guard the full approximate footprints, not merely the source points.
function diskClear(center:P,r:number,clear:(x:number,z:number)=>boolean){
 for(let x=-r;x<=r;x+=.18)for(let z=-r;z<=r;z+=.18)
  if(Math.hypot(x,z)<=r&&!clear(center[0]+x,center[1]+z))return false;
 for(let i=0;i<64;i++){const a=TAU*i/64;if(!clear(center[0]+r*Math.cos(a),center[1]+r*Math.sin(a)))return false;}
 return clear(...center);
}

// Original, bounded architecture from the 3 Sep 2026 photo set. The
// source fixes both centres, not heights/radii nor exact plaza furniture.
// Rendering only: do not mutate the road, surface or collision data.
export function nationalFlagParkTile(id:string,height:(x:number,z:number)=>number,clear:(x:number,z:number)=>boolean){
 const stone=builder(),cloth=builder(),result={stone:stone.mesh,cloth:cloth.mesh,fountains:0,masts:0};
 if(id!==flagPark.tile)return result;
 function profile(center:P,base:number,rings:readonly [number,number][],count:number,color:number,phase=0){
  const p=(r:number,h:number,i:number):V=>[center[0]+r*Math.cos(phase+TAU*i/count),base+h,center[1]+r*Math.sin(phase+TAU*i/count)];
  for(let j=0;j<rings.length-1;j++)for(let i=0;i<count;i++){
   const [r,y]=rings[j],[s,h]=rings[j+1];
   if(s===0)stone.tri(p(r,y,i+1),p(r,y,i),p(0,h,0),color);
   else if(r===0)stone.tri(p(0,y,0),p(s,h,i),p(s,h,i+1),color);
   else stone.quad(p(r,y,i+1),p(r,y,i),p(s,h,i),p(s,h,i+1),color);
  }
 }
 const f=flagPark.fountain,fy=height(...f.center);
 if(Number.isFinite(fy)&&diskClear(f.center,f.radius,clear)){
  const dark=0x3d4446,stoneGray=0x838789,lip=0xb0b4b1,light=0xa4aaa8,water=0x667c7f;
  // Broad circular dark skirt and paving platform, octagonal plinth and
  // lower basin with a pale rim. No copied plaque or invented spray.
  profile(f.center,fy,[[2.12,-.36],[2.12,.22],[0,.22]],64,dark);
  profile(f.center,fy,[[2.13,.22],[2.15,.25],[0,.25]],64,stoneGray);
  profile(f.center,fy,[[1.57,.25],[1.57,.39],[1.5,.43],[0,.43]],8,dark,Math.PI/8);
  profile(f.center,fy,[[1.31,.43],[1.31,.64],[1.36,.69],[1.36,.80],[1.28,.87]],8,dark,Math.PI/8);
  profile(f.center,fy,[[1.28,.87],[1.12,.87],[1.08,.68],[0,.68]],8,lip,Math.PI/8);
  profile(f.center,fy,[[1.08,.70],[0,.70]],8,water,Math.PI/8);
  // Pale turned pedestal and shallow upper bowl with central finial.
  profile(f.center,fy,[[.25,.70],[.25,.82],[.15,.95],[.14,1.05],[.23,1.16],[.52,1.27],[.59,1.33]],32,light);
  profile(f.center,fy,[[.59,1.33],[.56,1.36],[.50,1.36],[.43,1.28],[0,1.28]],32,lip);
  profile(f.center,fy,[[.058,1.28],[.085,1.41],[.04,1.49],[0,1.52]],16,0xc1c6c3);
  // A small visible concentric sett border only; do not replace the
  // full plaza surface or speculate about the surrounding bollard layout.
  for(let i=0;i<64;i++){
   const p=(r:number,a:number):V=>{const x=f.center[0]+r*Math.cos(a),z=f.center[1]+r*Math.sin(a),y=height(x,z);return [x,(Number.isFinite(y)?y:fy)+.012,z];};
   const a=TAU*i/64+.004,b=TAU*(i+1)/64-.004;
   stone.quad(p(2.16,b),p(2.16,a),p(2.2,a),p(2.2,b),i%3===0?0x918c84:0xa29d94);
  }
  result.fountains=1;
 }
 const mast=flagPark.mast,my=height(...mast.center);
 if(Number.isFinite(my)&&diskClear(mast.center,mast.radius,clear)){
  const H=mast.height;
  const white=0xe0e3dd,base=0x989b96,cap=0x303a40;
  profile(mast.center,my,[[.9,-.18],[.9,.40],[0,.40]],4,base,Math.PI/4);
  profile(mast.center,my,[[.76,.40],[.76,.49],[0,.49]],4,0xc4c5c0,Math.PI/4);
  profile(mast.center,my,[[.29,.49],[.25,.65],[.16,1.05],[.13,1.35],[.066,H-.16]],24,white);
  profile(mast.center,my,[[.066,H-.16],[.13,H-.12],[.13,H-.025],[.06,H],[0,H]],24,cap);
  const W=flagCloth.width,F=flagCloth.height, [saffron,whiteBand,green,navy]=flagCloth.colors;
  // Fixed undulating cloth, 3:2 flat dimensions. No live wind claim.
  // The wheel is placed on both faces, with a circular rim and 24 spokes.
  const p=(u:number,v:number,d=0):V=>[mast.center[0]+.10*Math.sin(u*3.7)*(u/W)+d,my+H-.35-F+v,mast.center[1]+.075+u];
  for(let i=0;i<24;i++)for(let j=0;j<3;j++){
   const l=i*W/24,r=(i+1)*W/24,lo=j*F/3,hi=(j+1)*F/3;
   cloth.quad(p(l,lo),p(r,lo),p(r,hi),p(l,hi),[green,whiteBand,saffron][j]);
  }
  const wheelRadius=.225;
  for(const d of [-.012,.012]){
   const cp=(r:number,a:number):V=>p(W/2+r*Math.cos(a),F/2+r*Math.sin(a),d);
   for(let i=0;i<flagCloth.spokes;i++){
    const a=TAU*i/flagCloth.spokes,b=TAU*(i+1)/flagCloth.spokes;
    cloth.quad(cp(wheelRadius,a),cp(wheelRadius,b),cp(wheelRadius-.019,b),cp(wheelRadius-.019,a),navy);
    cloth.tri(cp(0,a),cp(.025,a),cp(.025,b),navy);
    const spoke=a+.011;
    cloth.quad(cp(.023,spoke-.16),cp(wheelRadius-.012,spoke-.018),cp(wheelRadius-.012,spoke+.018),cp(.023,spoke+.16),navy);
   }
  }
  result.masts=1;
 }
 return result;
}
