import * as T from 'three';
import type {WorldPoint as P} from './world';

type V=[number,number,number];
export const marksquareNorthId=1119414333;
const packed:P[]=[[757.1,-205],[799.1,-202.8],[803.2,-263.9],[768.2,-266],[761.5,-229.1]];
const bundled:P[]=[[757.09,-205.04],[799.14,-202.71],[803.15,-263.87],[768.25,-265.98],[761.54,-229.17]];
const near=(a:P,b:P)=>Math.hypot(a[0]-b[0],a[1]-b[1])<.042;
const match=(ring:readonly P[],ref:readonly P[])=>ring.length===ref.length&&ring.some((p,i)=>near(p,ref[0])&&[1,-1].some(dir=>
 ref.every((q,j)=>near(ring[(i+dir*j+ring.length)%ring.length],q))));

// Original lower north entrance relief from geolocated 7 Oct 2026 photos
// 05–07. Only the north edge is observed: pale rectangular cladding,
// darker upright inserts, recessed glazing and a flat layered canopy.
// The source 40 m shell, roof, upper stories and collision stay intact.
export function marksquareNorthFacade(id:number,type:string,ring:readonly P[],base:number,height:number,basis?:string){
 const positions:number[]=[],colors:number[]=[],edges=new Set<number>(),result={positions,colors,edges};
 if(id!==marksquareNorthId||type!=='way'||height!==40||basis!=='Sourced'||!Number.isFinite(base))return result;
 const ref=match(ring,packed)?packed:match(ring,bundled)?bundled:undefined;
 if(!ref)return result;
 const a=ring.find(p=>near(p,ref[3]))!,b=ring.find(p=>near(p,ref[2]))!;
 const edge=ring.findIndex((p,j)=>(p===a&&ring[(j+1)%ring.length]===b)||(p===b&&ring[(j+1)%ring.length]===a));
 if(edge<0)return result;
 edges.add(edge);
 const len=Math.hypot(b[0]-a[0],b[1]-a[1]),dx=(b[0]-a[0])/len,dz=(b[1]-a[1])/len;
 const p=(u:number,y:number,d:number):V=>[a[0]+dx*u+dz*d,base+y,a[1]+dz*u-dx*d];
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
 function box(l:number,r:number,y:number,h:number,d:number,e:number,col:number,underside=col){
  l=Math.max(0,l);r=Math.min(len,r);if(r<=l||h<=y)return;
  panel(l,r,y,h,e,col);
  if(d>1)quad(p(r,y,d),p(l,y,d),p(l,h,d),p(r,h,d),col);
  quad(p(l,y,d),p(l,y,e),p(l,h,e),p(l,h,d),col);
  quad(p(r,y,e),p(r,y,d),p(r,h,d),p(r,h,e),col);
  quad(p(l,h,d),p(l,h,e),p(r,h,e),p(r,h,d),col);
  quad(p(l,y,e),p(l,y,d),p(r,y,d),p(r,y,e),underside);
 }
 const seam=0x757e85,metal=0xb2bcc4,pale=0xc1c9cf,muted=0xa0abb4,strip=0x586671,trim=0x343f46,glass=0x40555f,deep=0x32434b;
 panel(0,len,.22,13.5,.055,seam);
 const count=Math.ceil(len/1.9),w=len/count;
 for(let i=0;i<count;i++)for(let j=0;j<9;j++){
  const l=i*w,r=(i+1)*w,y=.3+j*1.46,h=y+1.46;
  panel(l+.025,r-.025,y+.025,h-.025,.075,(i+2*j)%9===0?pale:(i+j)%7===0?muted:metal);
 }
 for(const u of [4.6,10.1,16.2,22.6]){
  panel(u,u+.36,4.1,12.65,.095,strip);
  panel(u+.025,u+.085,4.13,12.62,.105,muted);
 }
 // Dark inset-style glass toward the eastern end, without cutting a
 // portal or constructing unseen interiors.
 const left=24.2,right=len-.85;
 box(left-.16,right+.16,.45,10.65,.08,.22,trim);
 for(let i=0;i<6;i++){
  const l=left+(right-left)*i/6,r=left+(right-left)*(i+1)/6;
  for(let j=0;j<5;j++)panel(l+.035,r-.035,.7+j*1.68,2.31+j*1.68,.235,(i+j)%4===0?0x536a76:glass);
 }
 panel(left,right,9.2,10.3,.235,deep);
 box(0,len,.18,.38,.045,.16,trim);
 // Bounded entrance canopy with a dark ribbed soffit and clad uprights.
 // Its 2.5 m maximum projection stays behind the mapped driveway.
 const l=3.6,r=23.3;
 box(l,r,4.65,5.00,.16,2.5,muted,trim);
 box(l+.3,r-.3,5,5.22,.18,2.18,pale);
 for(let u=l+.30;u<r-.15;u+=.46)box(u,u+.055,4.60,4.65,.20,2.44,strip);
 for(const u of [4.65,12.7,21.5]){
  box(u-.35,u+.35,.28,4.64,1.32,1.98,metal);
  for(let y=1.06;y<4.52;y+=.83)panel(u-.35,u+.35,y-.022,y+.022,1.995,seam);
 }
 return result;
}
