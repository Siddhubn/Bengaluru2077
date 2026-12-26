import * as T from 'three';
import type {WorldPoint as P} from './world';

type V=[number,number,number];
export const marksquareSouthId=1281995548;
const packed:P[]=[[755.7,-180],[797.8,-177.7],[799.1,-202.8],[757.1,-205]];
const bundled:P[]=[[755.69,-179.91],[797.73,-177.69],[799.14,-202.71],[757.09,-205.04]];
const near=(a:P,b:P)=>Math.hypot(a[0]-b[0],a[1]-b[1])<.042;
function match(ring:readonly P[],ref:readonly P[]){
 return ring.length===ref.length&&ring.some((p,i)=>near(p,ref[0])&&[1,-1].some(dir=>
  ref.every((q,j)=>near(ring[(i+dir*j+ring.length)%ring.length],q))));
}

// Original render-only lower south and west elevations of the southern
// Marksquare source shell. The 7 Oct 2026 photos 08 and 09 show the dark
// curtain glazing, grid mullions, light piers and low warm-toned details.
// Upper floors, roof, fountain, signage and unobserved sides are not
// reconstructed from obscured imagery; source height/collision unchanged.
export function marksquareSouthFacade(id:number,type:string,ring:readonly P[],base:number,height:number,basis?:string){
 const positions:number[]=[],colors:number[]=[],edges=new Set<number>(),result={positions,colors,edges};
 if(id!==marksquareSouthId||type!=='way'||height!==40||basis!=='Sourced'||!Number.isFinite(base))return result;
 const ref=match(ring,packed)?packed:match(ring,bundled)?bundled:undefined;
 if(!ref)return result;
 const palette=new Map<number,T.Color>();
 function tri(a:V,b:V,c:V,col:number){
  let shade=palette.get(col);if(!shade){shade=new T.Color(col);palette.set(col,shade);}
  positions.push(...a,...b,...c);for(let j=0;j<3;j++)colors.push(shade.r,shade.g,shade.b);
 }
 const quad=(a:V,b:V,c:V,d:V,col:number)=>{tri(a,b,c,col);tri(a,c,d,col);};
 const glass=0x38535a,deep=0x30484e,mid=0x446167,light=0x566f75,mullion=0x657579,pier=0xa9b0b1,shadow=0x444d51,stone=0x333b3c;
 const corner=ring.find(p=>near(p,ref[0]))!;
 // Stable direction from actual south-west corner along adjacent exposed
 // edges, independent of cyclic/reverse serialization of the source ring.
 for(const index of [1,3]){
  const a=corner,b=ring.find(p=>near(p,ref[index]))!;
  const edge=ring.findIndex((p,j)=>(p===a&&ring[(j+1)%ring.length]===b)||(p===b&&ring[(j+1)%ring.length]===a));
  if(edge<0)continue;
  edges.add(edge);
  const len=Math.hypot(b[0]-a[0],b[1]-a[1]),dx=(b[0]-a[0])/len,dz=(b[1]-a[1])/len;
  const nx=index===1?-dz:dz,nz=index===1?dx:-dx;
  const p=(u:number,y:number,d:number):V=>[a[0]+dx*u+nx*d,base+y,a[1]+dz*u+nz*d];
  function panel(l:number,r:number,y:number,h:number,d:number,col:number){
   l=Math.max(0,l);r=Math.min(len,r);if(r<=l||h<=y)return;
   quad(p(l,y,d),p(r,y,d),p(r,h,d),p(l,h,d),col);
  }
  function box(l:number,r:number,y:number,h:number,d:number,e:number,col:number){
   l=Math.max(l,0);r=Math.min(r,len);if(r<=l||h<=y)return;
   panel(l,r,y,h,e,col);
   quad(p(l,y,d),p(l,y,e),p(l,h,e),p(l,h,d),col);
   quad(p(r,y,e),p(r,y,d),p(r,h,d),p(r,h,e),col);
   quad(p(l,h,d),p(l,h,e),p(r,h,e),p(r,h,d),col);
  }
  // Only the observed lower facade, without replacing the upper shell.
  panel(0,len,.24,11.4,.055,glass);
  const count=Math.ceil(len/1.55),w=len/count;
  const levels=[.48,2.1,3.95,5.8,7.65,9.5,11.15];
  for(let i=0;i<count;i++){
   const l=i*w,r=(i+1)*w;
   for(let j=0;j<levels.length-1;j++){
    const tone=j===0?deep:(i+j)%5===0?light:(i+j)%3===0?mid:glass;
    panel(l+.03,r-.03,levels[j]+.035,levels[j+1]-.035,.07,tone);
   }
   panel(l-.023,l+.023,.45,11.17,.095,mullion);
  }
  for(const y of levels)panel(0,len,y-.04,y+.04,.10,mullion);
  box(0,len,.16,.44,.04,.12,stone);
  box(0,len,11.15,11.45,.04,.17,shadow);
  // Recess-style visual strips and pale structural piers on the lower
  // elevation. No physical portals or transparency/interiors.
  for(let u=5.1;u<len-1;u+=8.2){
   panel(u-.63,u+.78,.45,11.12,.105,shadow);
   box(u-.44,u+.52,.46,11.12,.11,.22,pier);
   panel(u+.54,u+.62,.55,3.2,.18,0x9b7748);
   panel(u+.56,u+.60,.58,1.76,.20,0xc9a46c);
  }
  box(len-.5,len,.45,11.13,.07,.20,pier);
 }
 // Join the thin curtain-wall corner bevel; no geometry projects far
 // enough into a public walkway to suggest physical obstruction.
 const n=(b:P,sign:number)=>{const dx=b[0]-corner[0],dz=b[1]-corner[1],l=Math.hypot(dx,dz);return [-dz*sign/l,dx*sign/l];};
 const s=n(ring.find(p=>near(p,ref[1]))!,1),w=n(ring.find(p=>near(p,ref[3]))!,-1);
 const p=(v:number[],y:number):V=>[corner[0]+v[0]*.11,base+y,corner[1]+v[1]*.11];
 quad(p(s,.24),p(w,.24),p(w,11.4),p(s,11.4),deep);
 return result;
}
