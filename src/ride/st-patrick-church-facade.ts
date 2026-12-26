import * as T from 'three';
import type {WorldPoint as P} from './world';

type V=[number,number,number];
export const stPatrickChurchId=131684671;
export const stPatrickChurchWall=0xe2cbaa;
const packed:P[]=[[1202.5,195.6],[1203.3,205.2],[1221.2,203.8],[1221.8,211.8],[1241.8,210.2],[1241.1,202.2],[1250.4,201.5],[1249.8,193.6],[1242.2,194.2],[1241.5,184.7],[1235.7,185.2],[1234,163.5],[1225.7,164.2],[1218.8,164.7],[1220.5,186.6],[1213.1,187.1],[1213.6,194.7]];
const bundled:P[]=[[1202.55,195.59],[1203.31,205.15],[1221.19,203.71],[1221.84,211.72],[1241.78,210.16],[1241.13,202.15],[1250.34,201.49],[1249.8,193.59],[1242.21,194.15],[1241.45,184.7],[1235.71,185.14],[1233.98,163.57],[1225.74,164.24],[1218.81,164.79],[1220.43,186.59],[1213.06,187.14],[1213.6,194.7]];
const near=(a:P,b:P)=>Math.hypot(a[0]-b[0],a[1]-b[1])<.045;
function match(ring:readonly P[],reference:readonly P[]){
 return ring.length===reference.length&&ring.some((p,i)=>near(p,reference[0])&&[1,-1].some(dir=>
  reference.every((q,j)=>near(ring[(i+dir*j+ring.length)%ring.length],q))));
}

// Original architectural relief, not a texture or reconstructed sculpture.
// The current government tourism image and historical north-facing entrance
// establish the enduring silhouette. Exact dimensions and capture date of
// the tourism photograph are unknown. No change to the source shell's
// 10m height, building collision, roof footprint, roads or access rights.
export function stPatrickChurchFacade(id:number,type:string,ring:readonly P[],base:number,height:number,basis?:string){
 const positions:number[]=[],colors:number[]=[],edges=new Set<number>();
 const result={positions,colors,edges,towers:0};
 if(id!==stPatrickChurchId||type!=='way'||height!==10||basis!=='Estimated'||!Number.isFinite(base))return result;
 const ref=match(ring,packed)?packed:match(ring,bundled)?bundled:undefined;
 if(!ref)return result;
 const west=ring.find(p=>near(p,ref[13]))!,east=ring.find(p=>near(p,ref[11]))!,entry=ring.find(p=>near(p,ref[12]))!;
 for(let i=0;i<ring.length;i++){
  const a=ring[i],b=ring[(i+1)%ring.length];
  if((a===entry&&(b===west||b===east))||(b===entry&&(a===west||a===east)))edges.add(i);
 }
 if(edges.size!==2)return result;
 const len=Math.hypot(east[0]-west[0],east[1]-west[1]),dx=(east[0]-west[0])/len,dz=(east[1]-west[1])/len;
 const nx=dz,nz=-dx;
 const p=(u:number,y:number,d:number):V=>[west[0]+dx*u+nx*d,base+y,west[1]+dz*u+nz*d];
 const palette=new Map<number,T.Color>();
 function tri(a:V,b:V,c:V,col:number){
  let shade=palette.get(col);if(!shade){shade=new T.Color(col);palette.set(col,shade);}
  positions.push(...a,...b,...c);for(let j=0;j<3;j++)colors.push(shade.r,shade.g,shade.b);
 }
 const quad=(a:V,b:V,c:V,d:V,col:number)=>{tri(a,b,c,col);tri(a,c,d,col);};
 const cream=stPatrickChurchWall,tan=0xb49171,light=0xcaaa83,shade=0x94765f,dark=0x434845,wood=0x534238;
 function panel(l:number,r:number,y:number,h:number,d:number,col:number){quad(p(l,y,d),p(r,y,d),p(r,h,d),p(l,h,d),col);}
 function box(l:number,r:number,y:number,h:number,d:number,e:number,col:number){
  if(r<=l||h<=y||e<=d)return;
  panel(l,r,y,h,e,col);panel(r,l,y,h,d,col);
  quad(p(l,y,d),p(l,y,e),p(l,h,e),p(l,h,d),col);
  quad(p(r,y,e),p(r,y,d),p(r,h,d),p(r,h,e),col);
  quad(p(l,h,d),p(l,h,e),p(r,h,e),p(r,h,d),col);
 }
 function pediment(l:number,r:number,y:number,h:number,d:number,e:number,col:number){
  const u=(l+r)/2;
  tri(p(l,y,e),p(r,y,e),p(u,h,e),col);
  tri(p(r,y,d),p(l,y,d),p(u,h,d),col);
  quad(p(l,y,d),p(l,y,e),p(u,h,e),p(u,h,d),light);
  quad(p(u,h,d),p(u,h,e),p(r,y,e),p(r,y,d),light);
 }
 function round(u:number,y:number,r:number,d:number){
  for(let i=0;i<28;i++){
   const a=i*Math.PI*2/28,b=(i+1)*Math.PI*2/28;
   const q=(t:number,radius:number,v:number):V=>p(u+Math.cos(t)*radius,y+Math.sin(t)*radius,v);
   tri(p(u,y,d),q(a,r,d),q(b,r,d),dark);
   quad(q(a,r,d+.04),q(b,r,d+.04),q(b,r+.22,d+.04),q(a,r+.22,d+.04),tan);
  }
  // Simple radial window tracery, not a copy of the artwork.
  for(let i=0;i<8;i++){
   const a=i*Math.PI/4,v=[Math.cos(a),Math.sin(a)],w=[-v[1]*.04,v[0]*.04];
   quad(p(u+w[0],y+w[1],d+.06),p(u+v[0]*r+w[0],y+v[1]*r+w[1],d+.06),
    p(u+v[0]*r-w[0],y+v[1]*r-w[1],d+.06),p(u-w[0],y-w[1],d+.06),light);
  }
 }
 function arch(u:number,y:number,spring:number,r:number,d:number,col:number,louvers=false){
  panel(u-r,u+r,y,spring,d,col);
  for(let i=0;i<18;i++){
   const a=Math.PI*i/18,b=Math.PI*(i+1)/18,q=(t:number,rr:number,v:number)=>p(u+rr*Math.cos(t),spring+rr*Math.sin(t),v);
   tri(p(u,spring,d),q(a,r,d),q(b,r,d),col);
   quad(q(a,r,d+.05),q(b,r,d+.05),q(b,r+.18,d+.05),q(a,r+.18,d+.05),tan);
  }
  box(u-r-.16,u-r,y,spring,d,d+.08,tan);box(u+r,u+r+.16,y,spring,d,d+.08,tan);
  if(louvers)for(let h=y+.18;h<spring;h+=.25)panel(u-r+.03,u+r-.03,h,h+.055,d+.08,light);
 }
 function pilaster(u:number,y:number,h:number,w:number,d:number){
  box(u-w/2,u+w/2,y,h,d,d+.18,tan);
  box(u-w*.64,u+w*.64,y,y+.14,d,d+.24,light);
  box(u-w*.66,u+w*.66,h-.18,h,d,d+.24,light);
  for(let k=1;k<6;k++){
   const x=u-w/2+w*k/6;panel(x-.014,x+.014,y+.21,h-.25,d+.19,shade);
  }
 }
 const mid=len/2,wing=len*.27;
 // Trim on the two actual source frontage segments, over the existing
 // wall. The central Roman arch remains a visual relief, not a portal.
 for(const [lo,hi] of [[.25,.53],[4.52,4.83],[9.38,9.7]])box(0,len,lo,hi,-.025,.18,lo===4.52?shade:tan);
 for(const u of [0.35,wing-.24,wing+.44,len-wing-.44,len-wing+.24,len-.35])pilaster(u,.55,4.5,.44,.02);
 arch(mid,.55,2.78,1.28,.095,wood);
 for(const u of [wing*.53,len-wing*.53]){
  round(u,3.07,.64,.10);
  arch(u,5.35,6.63,.62,.09,dark,true);
  round(u,7.65,.43,.10);
 }
 round(mid,7.1,1.23,.12);
 for(const u of [wing+.30,wing+.94,len-wing-.94,len-wing-.30])pilaster(u,4.85,9.45,.36,.02);
 // Twin belfry mass is inset into the mapped nave; upper geometry is
 // render-only. The main shell itself retains its original 10m height.
 const depth=-3.35;
 for(const [l,r] of [[.08,wing],[len-wing,len-.08]]){
  const u=(l+r)/2,w=r-l;
  box(l,r,9.65,14.58,depth,.03,cream);
  for(const [lo,hi,d] of [[9.68,9.94,.20],[10.38,10.57,.13],[13.86,14.06,.16],[14.55,14.82,.21]] as const)
   box(l-.04,r+.04,lo,hi,depth-.08,d,tan);
  arch(u,10.65,12.67,.63,.09,dark,true);
  pediment(u-1.11,u+1.11,13.01,13.52,.02,.16,tan);
  for(const x of [l+.36,r-.36])pilaster(x,10.57,13.85,.33,.02);
  pediment(l-.04,r+.04,14.82,15.54,depth,.15,light);
  // Stepped tapered crowns and simple crosses; no particular statue
  // or sculpted relief is reconstructed. Heights are proportions only.
  const zc=depth*.50;
  const tiers=[[15.05,15.75,.73],[15.75,16.65,.59],[16.65,17.48,.45],[17.48,18.28,.33],[18.28,18.94,.20]] as const;
  for(const [lo,hi,f] of tiers){
   const hw=w*f/2,hd=1.65*f;box(u-hw,u+hw,lo,hi,zc-hd,zc+hd,cream);
   box(u-hw-.075,u+hw+.075,hi-.12,hi,zc-hd-.075,zc+hd+.075,tan);
  }
  const top=19.30,hd=.16,hw=.25;
  for(const [a,b] of [[p(u-hw,18.94,zc-hd),p(u+hw,18.94,zc-hd)],
   [p(u+hw,18.94,zc-hd),p(u+hw,18.94,zc+hd)],[p(u+hw,18.94,zc+hd),p(u-hw,18.94,zc+hd)],
   [p(u-hw,18.94,zc+hd),p(u-hw,18.94,zc-hd)]])tri(a,b,p(u,top,zc),tan);
  box(u-.055,u+.055,top,20.02,zc-.055,zc+.055,light);
  box(u-.30,u+.30,19.66,19.77,zc-.06,zc+.06,light);
  result.towers++;
 }
 // Central triangular pediment under the two towers. The original
 // unobserved roof elsewhere and all other facades remain unchanged.
 box(wing-.04,len-wing+.04,9.75,10.12,-.66,.18,tan);
 pediment(wing-.04,len-wing+.04,10.1,11.73,-.66,.08,cream);
 return result;
}
