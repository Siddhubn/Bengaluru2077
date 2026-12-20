import type {RideStructure,WorldPoint as Point} from './world';

export const METRO_RAIL_TOP=.16;
export const METRO_TRACK_GAUGE=1.435;
export const METRO_SOFFIT=.91;
export const metroTrack=(f:Pick<RideStructure,'kind'|'className'>)=>f.kind==='rail'&&/^(subway|light_rail)$/.test(f.className);
type Profile=(way:number,x:number,z:number,fallback:number)=>number;
type P3=[number,number,number];
type Quad=(a:P3,b:P3,c:P3,d:P3,color:number)=>void;
type Frame={point:Point;nx:number;nz:number;scale:number;y:number};
const unit=(a:Point,b:Point)=>{
 const dx=b[0]-a[0],dz=b[1]-a[1],n=Math.hypot(dx,dz);
 return n>.009?[dx/n,dz/n] as const:null;
};

/** Planar frames for a continuous offset deck at each surveyed/polygon vertex.
 * Incoming/outgoing bearings share the same frame. Cap the miter at tight
 * elbows (a mapped turnout is not a license to make a huge corner spike). */
export function metroDeckFrames(points:Point[],height:(p:Point)=>number,prev?:Point,next?:Point):Frame[]{
 return points.map((point,i)=>{
  const before=points[i-1]??prev,after=points[i+1]??next;
  const a=(before&&unit(before,point))||(after&&unit(point,after))||[0,1];
  const b=(after&&unit(point,after))||a;
  const dx=a[0]+b[0],dz=a[1]+b[1],l=Math.hypot(dx,dz);
  const nx=l>.15?dz/l:a[1],nz=l>.15?-dx/l:-a[0];
  return {point,nx,nz,scale:Math.min(1.33,1/Math.max(.52,nx*a[1]-nz*a[0])),y:height(point)};
 });
}
const at=(f:Frame,w:number,lift:number):P3=>[f.point[0]+f.nx*w*f.scale,f.y+lift,f.point[1]+f.nz*w*f.scale];
const blend=(a:Frame,b:Frame,u:number):Frame=>({
 point:[a.point[0]+(b.point[0]-a.point[0])*u,a.point[1]+(b.point[1]-a.point[1])*u],
 nx:a.nx+(b.nx-a.nx)*u,nz:a.nz+(b.nz-a.nz)*u,scale:a.scale+(b.scale-a.scale)*u,y:a.y+(b.y-a.y)*u
});
const prism=(emit:Quad,a:Frame,b:Frame,l:number,r:number,y:number,h:number,c:number,side=c)=>{
 emit(at(a,l,h),at(b,l,h),at(b,r,h),at(a,r,h),c);
 emit(at(a,l,y),at(b,l,y),at(b,l,h),at(a,l,h),side);
 emit(at(b,r,y),at(a,r,y),at(a,r,h),at(b,r,h),side);
};
const concrete=0xa29d90, protective=0xbbbaae, shaded=0x727672, cross=0x89908a, steel=0x868a84, steelDark=0x454d50, recess=0x585e5e;
const deckWidth=(w:number)=>Math.max(1.93,Math.min(2.45,w/2));
const soffitAt=(y:number)=>-Math.min(METRO_SOFFIT,Math.max(.13,y*.38));
export const metroDeckUnderside=(height:number)=>height+soffitAt(height);
export function drawMetroViaduct(f:RideStructure,profile:Profile,emit:Quad,neighbors?:{prev?:Point;next?:Point}){
 if(!metroTrack(f)||f.points.length<2)return 0;
 const frames=metroDeckFrames(f.points,p=>profile(f.id,...p,f.height),neighbors?.prev,neighbors?.next);
 const w=deckWidth(f.width);
 let drawn=0;
 for(let i=1;i<frames.length;i++){
  const a=frames[i-1],b=frames[i],dir=unit(a.point,b.point);
  if(!dir||!Number.isFinite(a.y+b.y)||Math.max(a.y,b.y)<-.48)continue;
  const n=Math.hypot(b.point[0]-a.point[0],b.point[1]-a.point[1]),off=Math.abs(dir[0])>=Math.abs(dir[1])?0:1;
  const axisA=a.point[off],axisB=b.point[off],lo=Math.min(axisA,axisB),hi=Math.max(axisA,axisB);
  const bottomA=soffitAt(a.y),bottomB=soffitAt(b.y);
  const web=w*.68;
  // Box girder and maintenance shoulders are continuous through way/tile
  // seams. Below-grade running rails are intentionally not drawn at street level.
  emit(at(a,-w,.035),at(b,-w,.035),at(b,w,.035),at(a,w,.035),concrete);
  emit(at(a,-web,bottomA),at(b,-web,bottomB),at(b,web,bottomB),at(a,web,bottomA),shaded);
  for(const s of [-1,1]){
   const k=s*w;
   emit(at(a,k,.035),at(b,k,.035),at(b,s*web,bottomB),at(a,s*web,bottomA),concrete);
   // Service toe ledge and smooth concrete parapet. Fade tall wall at a true
   // ground transition rather than building a barrier across the track.
   const u=Math.min(.54,Math.max(.06,a.y*.23)),v=Math.min(.54,Math.max(.06,b.y*.23));
   emit(at(a,k-s*.15,.035),at(b,k-s*.15,.035),at(b,k-s*.15,v),at(a,k-s*.15,u),shaded);
   emit(at(a,k,.035),at(b,k,.035),at(b,k,v),at(a,k,u),concrete);
   emit(at(a,k,u),at(b,k,v),at(b,k-s*.15,v),at(a,k-s*.15,u),protective);
   const rail=s*METRO_TRACK_GAUGE/2;
   prism(emit,a,b,rail-.061,rail+.061,.035,METRO_RAIL_TOP,steel,steelDark);
  }
  // Typical guarded 750 V conductor geometry (not electrical simulation).
  // Render centered around the safe walkway margin, below the riding rail.
  prism(emit,a,b,1.17,1.29,.041,.109,recess,steelDark);
  for(let j=Math.ceil(lo/.9)*.9;j<hi-.0001;j+=.9){
   if(!Number.isFinite(j)||(j-lo)>Math.max(60,n+1))break;
   const t=(j-axisA)/(axisB-axisA),du=Math.min(.096/n,.33);
   const A=blend(a,b,Math.max(0,t-du)),B=blend(a,b,Math.min(1,t+du));
   // Individual sleeper tops with rail-pad blocks on either side.
   emit(at(A,-1.12,.063),at(B,-1.12,.063),at(B,1.12,.063),at(A,1.12,.063),cross);
   for(const s of [-1,1]){
    const k=s*METRO_TRACK_GAUGE/2;
    emit(at(A,k-.12,.081),at(B,k-.12,.081),at(B,k+.12,.081),at(A,k+.12,.081),recess);
   }
  }
  // Narrow segment joints, set in 3D on the modeled slope instead of a long
  // dark line down the middle. Repeat anchored in coordinate space so a
  // streamed tile start does not shift the rhythm of the concrete segments.
  for(let j=Math.ceil(lo/10.8)*10.8;j<hi-.0001;j+=10.8){
   const t=(j-axisA)/(axisB-axisA),du=.031/n;
   const A=blend(a,b,Math.max(0,t-du)),B=blend(a,b,Math.min(1,t+du));
   for(const s of [-1,1]){
    const u=s*1.30,v=s*(w-.15);
    emit(at(A,u,.038),at(B,u,.038),at(B,v,.038),at(A,v,.038),recess);
   }
  }
  drawn++;
 }
 return drawn;
}

/** Match only a shared source node or an identical split point on the same
 * way. Nearby track geometry alone never establishes a connection. */
export function metroDeckNeighbors(f:RideStructure,tracks:readonly RideStructure[]){
 const find=(initial:boolean)=>{
  const i=initial?0:f.points.length-1,p=f.points[i],inner=f.points[initial?1:i-1],node=f.nodeIds?.[i];
  const candidates:Point[]=[];
  for(const other of tracks){
   if(other===f||!metroTrack(other)||other.points.length<2)continue;
   for(const j of [0,other.points.length-1]){
    const q=other.points[j];
    if(Math.hypot(p[0]-q[0],p[1]-q[1])>.04)continue;
    if(!(node&&node===other.nodeIds?.[j])&&!(other.id===f.id&&!node&&!other.nodeIds?.[j]))continue;
    const t=other.points[j===0?1:j-1];
    // Do not snap a siding or crossover in place of a through-track tangent.
    const u=unit(p,inner),v=unit(p,t);
    if(u&&v&&u[0]*v[0]+u[1]*v[1]<-.58&&!candidates.some(k=>k[0]===t[0]&&k[1]===t[1]))candidates.push(t);
   }
  }
  return candidates.length===1?candidates[0]:undefined;
 };
 return {prev:find(true),next:find(false)};
}
