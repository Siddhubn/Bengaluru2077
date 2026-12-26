import * as T from 'three';
import type {WorldPoint as P} from './world';

type V=[number,number,number];
export const garudaMallId=111997549;
const source:P[]=[[1580.3,189.2],[1636.2,203.1],[1633.3,214.8],[1668.6,223.6],[1673.9,205.4],[1684.5,160.6],[1687.8,146.6],[1591.5,122.5],[1583.6,154.1],[1588.8,155.4]];
const near=(a:P,b:P)=>Math.hypot(a[0]-b[0],a[1]-b[1])<.045;
function match(ring:readonly P[]){
 return ring.length===source.length&&ring.some((p,i)=>near(p,source[0])&&[1,-1].some(dir=>
  source.every((q,j)=>near(ring[(i+dir*j+ring.length)%ring.length],q))));
}

// Original corner elevation model: current official mall gallery and a
// corroborating Commons exterior establish the permanent dark frame,
// blue-grey glazed diamonds, silver corner and low entrance canopies.
// Capture dates and measurements are not verified. No logos, photo
// textures, roof/footprint/height overrides or changes to collision.
export function garudaMallFacade(id:number,type:string,ring:readonly P[],base:number,height:number,basis?:string){
 const positions:number[]=[],colors:number[]=[],edges=new Set<number>();
 const result={positions,colors,edges};
 if(id!==garudaMallId||type!=='way'||height!==21||basis!=='Derived'||!Number.isFinite(base)||!match(ring))return result;
 const palette=new Map<number,T.Color>();
 function tri(a:V,b:V,c:V,col:number){
  let shade=palette.get(col);if(!shade){shade=new T.Color(col);palette.set(col,shade);}
  positions.push(...a,...b,...c);for(let j=0;j<3;j++)colors.push(shade.r,shade.g,shade.b);
 }
 const quad=(a:V,b:V,c:V,d:V,col:number)=>{tri(a,b,c,col);tri(a,c,d,col);};
 const dark=0x343b42,frame=0x424b52,silver=0xbac3c6,seam=0x738187,glass=0x627c89,glassDark=0x526c79,glassLight=0x78909c;
 // Canonical traversal from the actual north-east corner, along each
 // street frontage. Limit modeling to the visible arms, not the entire
 // very long building or any unphotographed sides.
 for(const path of [[6,7],[6,5,4]]){
  let distance=0;
  for(let i=1;i<path.length;i++){
   const a=ring.find(p=>near(p,source[path[i-1]]))!,b=ring.find(p=>near(p,source[path[i]]))!;
   const edge=ring.findIndex((p,j)=>(p===a&&ring[(j+1)%ring.length]===b)||(p===b&&ring[(j+1)%ring.length]===a));
   if(edge<0)continue;
   const len=Math.hypot(b[0]-a[0],b[1]-a[1]),dx=(b[0]-a[0])/len,dz=(b[1]-a[1])/len;
   const nx=path[1]===7?-dz:dz,nz=path[1]===7?dx:-dx;
   const limit=Math.min(len,46-distance);
   if(limit<=0)break;
   edges.add(edge);
   const p=(u:number,y:number,d:number):V=>[a[0]+dx*(u-distance)+nx*d,base+y,a[1]+dz*(u-distance)+nz*d];
   const lo=distance,hi=distance+limit;
   function panel(l:number,r:number,y:number,h:number,d:number,col:number){
    l=Math.max(l,lo);r=Math.min(r,hi);if(r<=l||h<=y)return;
    quad(p(l,y,d),p(r,y,d),p(r,h,d),p(l,h,d),col);
   }
   function box(l:number,r:number,y:number,h:number,d:number,e:number,col:number){
    l=Math.max(l,lo);r=Math.min(r,hi);if(r<=l||h<=y)return;
    panel(l,r,y,h,e,col);
    quad(p(l,y,d),p(l,y,e),p(l,h,e),p(l,h,d),col);
    quad(p(r,y,e),p(r,y,d),p(r,h,d),p(r,h,e),col);
    quad(p(l,h,d),p(l,h,e),p(r,h,e),p(r,h,d),col);
    quad(p(l,y,e),p(l,y,d),p(r,y,d),p(r,y,e),col);
   }
   // Dark frame and glass fields: opaque render-only facade overlays,
   // no simulated interiors. Use restrained mullions/diamond glazing.
   panel(0,46,.35,20.8,.06,dark);
   panel(5.8,45.0,4.5,18.9,.095,glass);
   for(let u=6.2;u<45;u+=3.8){
    const l=Math.max(u,lo),r=Math.min(u+3.75,hi,45);
    if(r<=l)continue;
    for(let y=4.65;y<18.8;y+=3.5){
     const h=Math.min(y+3.4,18.8);
     panel(l,r,y,h,.12,(Math.round(u/3.8)+Math.round(y/3.5))%2?glassLight:glassDark);
     // Clipped diagonals produce the characteristic X/diamond lattice.
     const strip=(slope:number)=>{
      const x0=(l-u)/3.75,x1=(r-u)/3.75;
      const yy=(x:number)=>slope>0?y+(h-y)*x:h-(h-y)*x;
      const y0=yy(x0),y1=yy(x1);
      quad(p(l,y0,.16),p(r,y1,.16),p(r,Math.min(h+.07,y1+.085),.16),p(l,Math.min(h+.07,y0+.085),.16),silver);
     };
     strip(1);strip(-1);
    }
    panel(u-.055,u+.055,4.45,18.9,.18,seam);
   }
   for(let y=4.5;y<=18.9;y+=3.5)panel(5.8,45,y,y+.11,.18,seam);
   // Mirrored silver corner cladding and contrasting vertical seams.
   panel(0,5.8,.4,20.4,.15,silver);
   for(let u=1.05;u<5.8;u+=1.15)panel(u,u+.065,.4,20.4,.20,seam);
   for(let y=2.6;y<20.4;y+=2.6)panel(0,5.8,y,y+.065,.20,seam);
   // The deep dark upper frame and thin covered entrances are bounded
   // original relief. No access path, step collision or roof is changed.
   box(0,32,19.6,21,.06,.9,dark);
   box(5.65,6.35,4.1,20.3,.08,.55,frame);
   box(31.2,32,4.1,20.3,.08,.55,frame);
   box(32,46,19.6,20.75,.06,.36,frame);
   panel(7,27,.45,4.05,.13,glassDark);
   for(let u=7.5;u<27;u+=2.4)panel(u,u+.085,.5,4.04,.17,silver);
   panel(7,27,2.78,2.89,.17,silver);
   box(6.5,27.5,4.02,4.36,.07,.82,frame);
   box(6.5,27.5,4.36,4.48,.07,.82,silver);
   panel(7,27,.35,.55,.19,seam);
   distance+=len;
  }
 }
 // Join the two outward-facing strips at their common source corner.
 // The bevel is bounded by the same sub-metre canopy projection.
 const corner=ring.find(p=>near(p,source[6]))!,north=ring.find(p=>near(p,source[7]))!,east=ring.find(p=>near(p,source[5]))!;
 const outward=(q:P,side:number)=>{const dx=q[0]-corner[0],dz=q[1]-corner[1],len=Math.hypot(dx,dz);return [dz*side/len,-dx*side/len];};
 const n=outward(north,-1),e=outward(east,1);
 const point=(v:number[],d:number,y:number):V=>[corner[0]+v[0]*d,base+y,corner[1]+v[1]*d];
 const c=(y:number):V=>[corner[0],base+y,corner[1]];
 quad(point(n,.15,.4),point(e,.15,.4),point(e,.15,19.6),point(n,.15,19.6),silver);
 quad(point(n,.9,19.6),point(e,.9,19.6),point(e,.9,21),point(n,.9,21),dark);
 tri(c(21),point(n,.9,21),point(e,.9,21),dark);
 tri(c(19.6),point(e,.9,19.6),point(n,.9,19.6),dark);
 return result;
}
