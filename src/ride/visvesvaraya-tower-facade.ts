import * as T from 'three';
import type {RideBuilding,WorldPoint as P} from './world';

type V=[number,number,number];
export const visvesvarayaTowerId=1312473262;
export const visvesvarayaTowerRing:P[]=[[82.7,-1156.2],[85.5,-1153.8],[86.3,-1153.2],[92,-1148.6],[104.6,-1138.6],[106.5,-1140.9],[102.4,-1144.1],[109.6,-1153.3],[110.5,-1154.4],[114.7,-1159.6],[111.7,-1161.9],[110.5,-1162.9],[105.1,-1167.2],[103.9,-1168.2],[101.6,-1170],[99.2,-1166.9],[97.4,-1164.7],[96.6,-1165.3],[96,-1164.6],[94.2,-1162.3],[90.2,-1165.4],[87.2,-1161.7],[86.8,-1161.1]];
const near=(a:P,b:P)=>Math.hypot(a[0]-b[0],a[1]-b[1])<.043;
export function visvesvarayaTowerMatches(b:RideBuilding){
 if(b.id!==visvesvarayaTowerId||(b.sourceType??'way')!=='way'||!b.part||b.height!==77||(b.minHeight??0)!==0||b.heightBasis!=='Sourced'||b.wallMaterial!=='concrete'||b.wallColour?.toLowerCase()!=='#bdb4a4'||b.rings.length!==1)return false;
 const r=b.rings[0],ref=visvesvarayaTowerRing;
 return r.length===ref.length&&r.some((p,i)=>near(p,ref[0])&&[1,-1].some(d=>ref.every((q,j)=>near(r[(i+d*j+r.length)%r.length],q))));
}

// The southeast elevation of the taller tower is visible in two 4 Dec
// 2026 street photographs. The original 77m part and separate 77–81/81–85m
// cap volumes remain untouched. Shallow visual relief suggests the exposed
// stair truss and horizontal recessed louvres; no walkable stair or new
// collision is inferred. No imagery pixels, interiors, rear facade or
// shorter tower are modeled.
export function visvesvarayaTowerFacade(b:RideBuilding,base:number){
 const positions:number[]=[],colors:number[]=[],edges=new Set<number>(),result={positions,colors,edges};
 if(!visvesvarayaTowerMatches(b)||!Number.isFinite(base))return result;
 const ring=b.rings[0],ref=visvesvarayaTowerRing,palette=new Map<number,T.Color>();
 const concrete=0xbdb4a4,recess=0x252e33,frame=0x3d4140,balustrade=0x74736b,slab=0x9a9385,glass=[0x414d51,0x515b5e,0x384347,0x636663];
 function tri(a:V,b:V,c:V,hex:number){
  let tone=palette.get(hex);if(!tone){tone=new T.Color(hex);palette.set(hex,tone);}
  positions.push(...a,...b,...c);for(let i=0;i<3;i++)colors.push(tone.r,tone.g,tone.b);
 }
 const quad=(a:V,b:V,c:V,d:V,hex:number)=>{tri(a,b,c,hex);tri(a,c,d,hex);};
 // Source edge 6 is the recessed, broad central bay. The right concrete
 // pier occupies the following two edges, and the small left end face is
 // edge 4. Leave the unseen side and rear original.
 for(const k of [4,6,7,8]){
  const a=ring.find(p=>near(p,ref[k])),d=ring.find(p=>near(p,ref[k+1]));
  if(!a||!d)continue;
  const i=ring.findIndex((p,j)=>(p===a&&ring[(j+1)%ring.length]===d)||(p===d&&ring[(j+1)%ring.length]===a));
  if(i<0)continue;edges.add(i);
  const l=Math.hypot(d[0]-a[0],d[1]-a[1]),dx=(d[0]-a[0])/l,dz=(d[1]-a[1])/l;
  // Fixed verified reference order, outward southeast normal. Winding
  // independent of packed ring direction.
  const p=(u:number,y:number,depth:number):V=>[a[0]+dx*u-dz*depth,base+y,a[1]+dz*u+dx*depth];
  function panel(u:number,v:number,y:number,h:number,depth:number,hex:number){
   u=Math.max(0,u);v=Math.min(l,v);if(v<=u||h<=y)return;
   quad(p(u,y,depth),p(v,y,depth),p(v,h,depth),p(u,h,depth),hex);
  }
  function beam(u:number,y:number,v:number,h:number,width:number,depth:number,hex:number){
   const mag=Math.hypot(v-u,h-y),nx=-(h-y)/mag*width/2,ny=(v-u)/mag*width/2;
   quad(p(u-nx,y-ny,depth),p(v-nx,h-ny,depth),p(v+nx,h+ny,depth),p(u+nx,y+ny,depth),hex);
  }
  const low=9.5,top=76.85;
  // Plain board-marked concrete wing surfaces visible above the trees.
  // Tint on original shell below this height; all added relief is high.
  if(k!==6){
   panel(0,l,low,top,.038,concrete);
   for(let y=low+.85;y<top;y+=1.84)panel(0,l,y,y+.045,.052,0x9f988b);
   continue;
  }
  const left=.18,right=l-.24,stairEnd=l*.41,glassLeft=l*.46;
  panel(0,l,low,top,.036,concrete);
  panel(left,right,low,top,.055,recess);
  panel(stairEnd,glassLeft,low,top,.075,frame);
  // Each 4m high visual band follows the tagged 19-storey main shape.
  // Real intermediate step and tenant window dimensions remain unknown.
  const rows=17,pitch=(top-low)/rows;
  for(let i=0;i<rows;i++){
   const y=low+i*pitch,h=y+pitch;
   for(let j=0;j<3;j++){
    const u=glassLeft+.12+(right-glassLeft-.20)*j/3,v=glassLeft+.12+(right-glassLeft-.20)*(j+1)/3;
    panel(u,v-.11,y+.36,h-.38,.075,glass[(i+j)%glass.length]);
   }
   panel(glassLeft,right,y,y+.26,.095,slab);
   panel(glassLeft,right,h-.32,h-.18,.105,balustrade);
   panel(glassLeft,right,y+pitch*.54,y+pitch*.62,.095,frame);
   // The dark metal external stair stack is a low-relief graphic:
   // two flights and landing/railing bars per band, bounded to this bay.
   const sl=left+.22,sr=stairEnd-.24,mid=(sl+sr)/2;
   panel(left,stairEnd,y+.025,y+.25,.09,frame);
   panel(left,stairEnd,y+pitch*.49,y+pitch*.64,.09,frame);
   beam(sl,y+.30,sr,y+pitch*.51,.25,.125,0x323b3c);
   beam(sr,y+pitch*.52,sl,h-.12,.25,.125,0x323b3c);
   beam(sl,y+1.0,sr,y+pitch*.51+.58,.07,.14,balustrade);
   beam(sr,y+pitch*.52+.53,sl,Math.min(h-.02,h-.12+.42),.07,.14,balustrade);
   for(let j=0;j<4;j++){
    const u=sl+(sr-sl)*j/3,yy=y+.30+(pitch*.51-.30)*j/3;
    panel(u-.035,u+.035,yy,Math.min(h,yy+.72),.14,balustrade);
   }
   panel(mid-.055,mid+.055,y,h,.09,frame);
  }
  for(const u of [left,stairEnd,right])panel(u-.10,u+.10,low,top,.14,frame);
 }
 return result;
}
