import type {RideStructure,WorldPoint as P} from './world';
import {metroDeckHeight} from './metro-deck-profile';
import {metroTrack} from './metro-viaduct';

export type MetroSupport={
  center:P; heading:number; height:number; columns:P[]; cap:[P,P];
  source:'modeled-column'|'modeled-portal'|'mapped-pier'; track:number;
};
type Free=(x:number,z:number,radius:number)=>boolean;
const repeat=27;
const mix=(a:P,b:P,u:number):P=>[a[0]+(b[0]-a[0])*u,a[1]+(b[1]-a[1])*u];

export function elevatedMetro(f:RideStructure){
  return f.kind==='rail'&&f.height>3.6&&/^(subway|light_rail)$/.test(f.className);
}

export type PierRecord={id:number;point:P;heading?:number;level?:number;trackId?:number;state?:string};
function snap(p:P,f:RideStructure){
 let best:{q:P;d:number;heading:number;f:RideStructure}|undefined;
 for(let i=1;i<f.points.length;i++){
  const a=f.points[i-1],b=f.points[i],dx=b[0]-a[0],dz=b[1]-a[1],l2=dx*dx+dz*dz;if(l2<.02)continue;
  const t=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dz)/l2));
  const q=mix(a,b,t),d=Math.hypot(q[0]-p[0],q[1]-p[1]);
  if(!best||d<best.d)best={q,d,f,heading:Math.atan2(dx,-dz)};
 }
 return best;
}

export function planMetroSupports(
 structures:RideStructure[],clear:Free,
 surveyed:readonly PierRecord[]=[], neighborhood:readonly PierRecord[]=surveyed
):MetroSupport[]{
 const out:MetroSupport[]=[];
 const track=structures.filter(f=>metroTrack(f)&&f.points.some(p=>metroDeckHeight(f.id,...p,f.height)>2.4));
 // Do not collapse parallel rows of verified supports or discard them because
 // width estimates put concrete over the edge of a modeled road.
 for(const s of surveyed){
  const nearest=track.flatMap(f=>snap(s.point,f)??[]).sort((a,b)=>(a.f.id===s.trackId?-8:0)+(a.d-b.d)+(b.f.id===s.trackId?8:0))[0];
  if((!nearest||nearest.d>21)&&!s.level)continue;
  const fallback=s.level?s.level*5.6:nearest?.f.height??5.6;
  const height=nearest?metroDeckHeight(nearest.f.id,...nearest.q,nearest.f.height):fallback;
  if(height<2.5)continue; // earth-supported approaches don't use a free-standing pier
  const heading=s.heading??nearest?.heading??0;
  const p=s.point,ax=Math.cos(heading),az=Math.sin(heading);
  const offset=nearest?(nearest.q[0]-p[0])*ax+(nearest.q[1]-p[1])*az:0;
  const cap0=Math.max(-14,Math.min(-1.55,offset-1.45)),cap1=Math.min(14,Math.max(1.55,offset+1.45));
  out.push({center:nearest?.q??p,heading,height,columns:[p],cap:[[p[0]+ax*cap0,p[1]+az*cap0],[p[0]+ax*cap1,p[1]+az*cap1]],source:'mapped-pier',track:s.trackId??nearest?.f.id??s.id});
 }
 const points:{p:P;h:number;u:P;f:RideStructure;heading:number}[]=[];
 for(const f of track)for(let i=1;i<f.points.length;i++){
   const a=f.points[i-1],b=f.points[i],dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz);
   if(len<.2)continue;
   const axis=Math.abs(dx)>=Math.abs(dz)?0:1;
   const lo=Math.min(a[axis],b[axis]),hi=Math.max(a[axis],b[axis]);
   for(let n=Math.ceil(lo/repeat)*repeat;n<hi-.000001;n+=repeat){
    const p=mix(a,b,(n-a[axis])/(b[axis]-a[axis]));
    const h=metroDeckHeight(f.id,...p,f.height);
    if(h>=2.5)points.push({p,h,u:[dx/len,dz/len],f,heading:Math.atan2(dx,-dz)});
   }
 }
 for(const {p,h,u,f,heading} of points.sort((a,b)=>a.f.id-b.f.id)){
  if(neighborhood.some(s=>Math.hypot(s.point[0]-p[0],s.point[1]-p[1])<17&&(s.trackId===f.id||s.level===undefined||Math.abs(h-s.level*5.6)<1)))continue;
  if(out.some(s=>Math.hypot(s.center[0]-p[0],s.center[1]-p[1])<13.5&&Math.abs(s.height-h)<1))continue;
  const perp=(c:P,d:number):P=>[c[0]+u[1]*d,c[1]-u[0]*d];
  const capWidth=Math.max(2.6,Math.min(4.1,f.width*.5+.75));
  // Keep columns clear of the road envelope and keep the cap tied to the track.
  // Short along-track shifts leave sensible spans at junctions.
  for(const shift of [0,-3,3,-6,6]){
   const c:P=[p[0]+u[0]*shift,p[1]+u[1]*shift];
   // Do not drift a support onto another curve or away from this deck segment.
   if(shift&& !f.points.slice(1).some((b,i)=>{
    const a=f.points[i],dx=b[0]-a[0],dz=b[1]-a[1],n=dx*dx+dz*dz;
    if(!n)return false;
    const t=Math.max(0,Math.min(1,((c[0]-a[0])*dx+(c[1]-a[1])*dz)/n));
    return Math.hypot(c[0]-a[0]-t*dx,c[1]-a[1]-t*dz)<.5;
   })) continue;
   const y=metroDeckHeight(f.id,...c,f.height);
   if(y<2.5)continue;
   if(clear(...c,1.11)){
    out.push({center:c,heading,height:y,columns:[c],cap:[perp(c,-capWidth),perp(c,capWidth)],source:'modeled-column',track:f.id});
    break;
   }
   const side=(sign:number)=>[4.1,5.5,6.9,8.4,10,12.3].map(v=>v*sign).find(d=>clear(...perp(c,d),1.04));
   const l=side(-1),r=side(1);
   if(l!==undefined&&r!==undefined&&r-l<=23.5){
    out.push({center:c,heading,height:y,columns:[perp(c,l),perp(c,r)],cap:[perp(c,l-1),perp(c,r+1)],source:'modeled-portal',track:f.id});
    break;
   }
  }
 }
 return out;
}

export function metroFootprint(s:MetroSupport,x:number,z:number){
 return s.columns.some(p=>Math.hypot(p[0]-x,p[1]-z)<.92);
}
