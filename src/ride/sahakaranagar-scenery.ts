import * as T from 'three';
import source from './sahakaranagar-data.json';
import type {WorldPoint} from './world';
import type {RideTree} from './ride-canopy';
import {inFootprint} from './streetscape';

type P=WorldPoint;
type V=[number,number,number];
type Row={id:number;surface:'lawn'|'play'|'path';rings:P[][]};
type Tile={trees:RideTree[];areas:Row[]};
export const sahakaranagarTiles=source.tiles as unknown as Record<string,Tile>;
const temple=source.temple.ring as P[];
export const sahakaranagarTemple=source.temple.id;
export const sahaShell=(id:number)=>id===sahakaranagarTemple?{wall:0xb39a82,roof:0x8e5747}:null;

/** A batched, visual-only layer; use existing terrain and never register colliders. */
export function sahakaranagarTile(id:string,height:(x:number,z:number)=>number,clear:(x:number,z:number)=>boolean){
 const t=sahakaranagarTiles[id];
 const positions:number[]=[],colors:number[]=[];
 const signs:{center:V;along:P;face:1|-1;width:number;name:string;kn:string;color:number}[]=[];
 const result={positions,colors,trees:t?.trees??[],signs,temple:0,parks:0,playgrounds:0};
 if(!t)return result;
 const tones=new Map<number,T.Color>();
 function tri(a:V,b:V,c:V,hex:number){
  let shade=tones.get(hex);if(!shade){shade=new T.Color(hex);tones.set(hex,shade);}
  positions.push(...a,...b,...c);
  for(let i=0;i<3;i++)colors.push(shade.r,shade.g,shade.b);
 }
 function quad(a:V,b:V,c:V,d:V,color:number){tri(a,b,c,color);tri(a,c,d,color);}
 function ground([x,z]:P,y=0):V{return [x,height(x,z)+y,z];}
 function top(rings:P[][],band:number,y:number){
  const vs=rings.flat(), shape=rings.map(r=>r.map(p=>new T.Vector2(...p)));
  for(const [a,b,c] of T.ShapeUtils.triangulateShape(shape[0],shape.slice(1))){
   const A=ground(vs[a],y),B=ground(vs[b],y),C=ground(vs[c],y);
   if((B[0]-A[0])*(C[2]-A[2])-(B[2]-A[2])*(C[0]-A[0])>0)tri(A,C,B,band);
   else tri(A,B,C,band);
  }
 }
 function frame(a:P,b:P,face:1|-1,y0=0){
  const len=Math.hypot(b[0]-a[0],b[1]-a[1]),dx=(b[0]-a[0])/len,dz=(b[1]-a[1])/len;
  const p=(u:number,y:number,d=0):V=>[a[0]+dx*u-dz*d*face,y+y0,a[1]+dz*u+dx*d*face];
  function panel(u:number,v:number,y:number,h:number,d:number,c:number){quad(p(u,y,d),p(v,y,d),p(v,h,d),p(u,h,d),c);}
  function box(u:number,v:number,y:number,h:number,d:number,e:number,c:number){
   if(v<=u||h<=y||e<=d)return;
   panel(u,v,y,h,e,c);panel(v,u,y,h,d,c);
   quad(p(u,h,d),p(u,h,e),p(v,h,e),p(v,h,d),c);
   quad(p(u,y,d),p(u,y,e),p(u,h,e),p(u,h,d),c);
   quad(p(v,y,d),p(v,h,d),p(v,h,e),p(v,y,e),c);
  }
  return {p,len,panel,box,along:[dx,dz] as P};
 }
 for(const zone of t.areas){
  const {surface,rings}=zone;
  top(rings,surface==='lawn'?0x576f43:surface==='play'?0x9e8560:0x9d907e,surface==='lawn'?.008:surface==='play'?.012:.019);
  if(surface==='lawn')result.parks++;
  // Small play equipment in mapped playgrounds. Artwork only; layout is
  // illustrative. Placement requires an unobstructed interior in one tile.
  if(surface!=='play')continue;
  result.playgrounds++;
  const r=rings[0],X=r.map(p=>p[0]),Z=r.map(p=>p[1]);
  const left=Math.min(...X)+4,right=Math.max(...X)-4,near=Math.min(...Z)+4,far=Math.max(...Z)-4;
  outer:for(let z=near;z<far;z+=2.1)for(let x=left;x<right;x+=2.1){
   if(![-3.8,0,3.8].every(dx=>[-2.0,0,2.0].every(dz=>inFootprint([x+dx,z+dz],rings)&&clear(x+dx,z+dz))))continue;
   const g=frame([x-3.5,z],[x+3.5,z],1,height(x,z));
   const red=0x9d4743,green=0x648447,ochre=0xc29c3f;
   for(const dx of [.62,2.24])for(const dz of [-.66,.48])g.box(dx,dx+.095,0,2.1,dz,dz+.09,green);
   g.box(.55,2.42,1.30,1.44,-.68,.65,ochre);
   g.box(.43,2.48,2.62,2.74,-.84,.82,red);
   quad(g.p(2.2,1.43,-.37),g.p(3.7,.24,-.37),g.p(3.7,.24,.24),g.p(2.2,1.43,.24),0xb99635);
   for(const dx of [4.3,6.58])for(const dz of [-.65,.52])g.box(dx,dx+.08,0,2.35,dz,dz+.10,green);
   g.box(4.22,6.75,2.24,2.37,-.72,.65,green);
   for(const dx of [4.92,5.91]){
    g.box(dx,dx+.016,.71,2.24,-.08,-.062,0x665f51);
    g.box(dx+.30,dx+.319,.71,2.24,-.08,-.062,0x665f51);
    g.box(dx-.05,dx+.36,.64,.735,-.23,.12,red);
   }
   break outer;
  }
 }
 if(id==='-2_-18'){
  // The street elevation is the northwest edge of the pinned temple
  // shell. Use the photographed modern horizontal form, not a generic
  // monumental tower: brick-red roofs, turquoise fascia and gold columns.
  const anchor=temple[10],other=temple[11],y=height(...anchor);
  const {p,len,along,panel,box}=frame(anchor,other,1,y);
  const cream=0xcbb7a0, shadow=0x414443, turquoise=0x367a8b,deep=0x285864, copper=0x9d5441, mustard=0xc29b54;
  // Full-height shell from the existing map remains underneath the cladding.
  box(0,len,.02,.52,-.025,.17,0x777064);
  box(0,len,6.85,7.53,-.11,.59,turquoise);
  box(-.05,len+.05,6.74,6.89,-.11,.68,cream);
  box(0,len,7.48,7.64,-.10,.52,deep);
  box(0,len,9.80,10.02,-.1,.20,copper);
  panel(.16,len-.16,.55,6.73,.035,cream);
  for(const x of [1.1,5.32,9.43,13.77]){
   panel(x+.18,Math.min(len-.26,x+3.62),1.19,5.54,.062,shadow);
   box(x,x+.18,1.14,6.72,.11,.46,mustard);
   box(x-.095,x+.30,1.05,1.28,.13,.48,cream);
   box(x-.07,x+.31,6.41,6.72,.10,.51,mustard);
  }
  const centre=len*.52;
  box(centre-2.14,centre+2.14,5.45,6.48,.02,.23,copper);
  signs.push({center:p(centre,5.99,.251),along,face:1,width:4.05,kn:'ಬಲಮುರಿ ಸಿದ್ಧಿ ವಿನಾಯಕ',name:'BALAMURI SIDDHI VINAYAKA',color:0x74423a});
  // Low, stepped roof crest anchored over the mapped prayer hall.
  const start=10.03, crest=centre-1.1;
  for(let i=0;i<3;i++){
   const w=2.22-i*.49,below=start+i*.56;
   box(crest-w,crest+w,below,below+.41,-4.43+i*.39,-1.2-i*.29,i%2?cream:copper);
   box(crest-w-.14,crest+w+.14,below+.39,below+.56,-4.61+i*.39,-1.05-i*.29,turquoise);
  }
  for(let i=0;i<5;i++){
   const x=crest+(i-2)*.43;
   box(x-.069,x+.069,11.71,11.98,-2.8,-2.61,mustard);
  }
  for(const u of [2.1,5.45,13.93,16.6]){
   box(u-.31,u+.31,10.01,10.64,-2.35,-1.66,turquoise);
   box(u-.21,u+.21,10.63,10.96,-2.27,-1.75,cream);
   box(u-.075,u+.075,10.95,11.11,-2.06,-1.97,mustard);
  }
  // Match the red roof edges along exposed adjacent sides.
  for(const i of [9,11,12]){
   const w=frame(temple[i],temple[(i+1)%temple.length],1,y);
   w.box(0,w.len,9.81,10.03,-.07,.13,copper);
   w.box(0,w.len,6.8,7.03,-.06,.16,turquoise);
  }
  result.temple=1;
 }
 return result;
}
