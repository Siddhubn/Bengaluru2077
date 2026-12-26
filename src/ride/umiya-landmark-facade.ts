import * as T from 'three';
import type {WorldPoint as P} from './world';

type V=[number,number,number];
export const umiyaLandmarkId=325773319;
const packed:P[]=[[489.8,-481.6],[495,-473.5],[528.7,-494.8],[516.4,-514.3],[497.1,-502.1],[498.9,-499.2],[496.5,-497.7],[501.9,-489.3]];
const bundled:P[]=[[489.78,-481.59],[494.98,-473.47],[528.78,-494.82],[516.32,-514.39],[497.04,-502.16],[498.88,-499.27],[496.49,-497.71],[501.91,-489.26]];
const near=(a:P,b:P)=>Math.hypot(a[0]-b[0],a[1]-b[1])<.042;
const match=(ring:readonly P[],ref:readonly P[])=>ring.length===ref.length&&ring.some((p,i)=>near(p,ref[0])&&[1,-1].some(dir=>
 ref.every((q,j)=>near(ring[(i+dir*j+ring.length)%ring.length],q))));

// Photo evidence: 3 Sep 2026 ground-floor close views 01/02 and wider
// street view 05 at Umiya Landmark. Only the observed Lavelle Road lower
// street facade is recreated. No logos, interior, unmeasured upper/roof
// geometry, access changes or modifications to the source collision.
export function umiyaLandmarkFacade(id:number,type:string,ring:readonly P[],base:number,height:number,basis?:string){
 const positions:number[]=[],colors:number[]=[],edges=new Set<number>(),result={positions,colors,edges};
 if(id!==umiyaLandmarkId||type!=='way'||height!==28||basis!=='Derived'||!Number.isFinite(base))return result;
 const ref=match(ring,packed)?packed:match(ring,bundled)?bundled:undefined;
 if(!ref)return result;
 // North to south along the actual east-facing road edge.
 const a=ring.find(p=>near(p,ref[3]))!,b=ring.find(p=>near(p,ref[2]))!;
 const edge=ring.findIndex((p,j)=>(p===a&&ring[(j+1)%ring.length]===b)||(p===b&&ring[(j+1)%ring.length]===a));
 if(edge<0)return result;
 edges.add(edge);
 const len=Math.hypot(b[0]-a[0],b[1]-a[1]),dx=(b[0]-a[0])/len,dz=(b[1]-a[1])/len;
 const p=(u:number,y:number,d:number):V=>[a[0]+u*dx+d*dz,base+y,a[1]+u*dz-d*dx];
 const palette=new Map<number,T.Color>();
 function tri(a:V,b:V,c:V,col:number){
  let shade=palette.get(col);if(!shade){shade=new T.Color(col);palette.set(col,shade);}
  positions.push(...a,...b,...c);for(let j=0;j<3;j++)colors.push(shade.r,shade.g,shade.b);
 }
 const quad=(a:V,b:V,c:V,d:V,col:number)=>{tri(a,b,c,col);tri(a,c,d,col);};
 function panel(l:number,r:number,y:number,h:number,d:number,col:number){
  l=Math.max(0,l);r=Math.min(len,r);if(r<=l||h<=y)return;
  quad(p(l,y,d),p(r,y,d),p(r,h,d),p(l,h,d),col);
 }
 function box(l:number,r:number,y:number,h:number,d:number,e:number,col:number,under=col){
  l=Math.max(0,l);r=Math.min(len,r);if(r<=l||h<=y)return;
  panel(l,r,y,h,e,col);
  quad(p(l,y,d),p(l,y,e),p(l,h,e),p(l,h,d),col);
  quad(p(r,y,e),p(r,y,d),p(r,h,d),p(r,h,e),col);
  quad(p(l,h,d),p(l,h,e),p(r,h,e),p(r,h,d),col);
  quad(p(l,y,e),p(l,y,d),p(r,y,d),p(r,y,e),under);
 }
 const stone=0xa5a9a7,stoneLight=0xb8bab8,stoneDark=0x838887,silver=0xbfc6c9,silverDark=0xa7b0b4;
 const deep=0x303b43,glass=0x45555d,reflection=0x53666e,black=0x252b30,trim=0x52595c;
 // Granite bases, clear dark-framed ground-floor glazing, and pale
 // rectangular piers. Reflections are original color blocks, not photos.
 panel(0,len,.20,12,.05,stoneDark);
 box(0,len,.18,.54,.06,.16,stone);
 panel(0,len,.52,6.72,.07,glass);
 const count=Math.ceil(len/1.65),w=len/count;
 for(let i=0;i<count;i++){
  const l=i*w,r=(i+1)*w;
  panel(l+.042,r-.042,.58,3.62,.09,i%5===0?reflection:glass);
  panel(l+.042,r-.042,4.88,6.71,.09,i%4===0?deep:reflection);
  panel(l-.027,l+.027,.54,6.72,.115,trim);
 }
 // Large pale stone piers in the observed lower level; no exact opening
 // width, shop partition or interior transparency is inferred.
 for(const u of [.27,len*.30,len*.59,len-.27]){
  box(u-.28,u+.28,.36,6.75,.085,.18,stone);
  panel(u-.265,u-.21,.38,6.69,.183,stoneLight);
  for(const y of [1.7,3.1,4.9])panel(u-.28,u+.28,y-.018,y+.018,.185,stoneDark);
 }
 // Dark storefront fascia toward the photographed southern corner,
 // intentionally unbranded. Adjacent businesses remain generic.
 panel(len*.40,len,3.62,4.88,.13,black);
 box(len*.40,len,3.62,3.75,.11,.205,black,deep);
 box(len*.40,len,4.76,4.89,.11,.205,black);
 // Broad silver rectangular panel bands, alternating with reflective
 // curtain glass from the lower portion of the actual exterior.
 for(const [y,h] of [[6.74,8.38],[10.34,11.96]]){
  box(0,len,y,h,.08,.18,silver,stoneDark);
  for(let i=0;i<count;i++)panel(i*w+.025,(i+1)*w-.025,y+.025,h-.025,.20,i%5===0?silverDark:silver);
  for(let i=1;i<count;i++)panel(i*w-.018,i*w+.018,y,h,.205,stoneDark);
 }
 panel(0,len,8.38,10.34,.09,deep);
 for(let i=0;i<count;i++){
  const l=i*w,r=(i+1)*w;
  panel(l+.025,r-.025,8.42,10.30,.11,i%4===0?reflection:i%3===0?glass:deep);
  panel(l-.018,l+.018,8.40,10.32,.135,trim);
 }
 return result;
}
