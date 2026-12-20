import type {RideStructure,WorldPoint as P} from './world';
import {metroDeckHeight} from './metro-deck-profile';
import routeData from './metro-routes.json';
import {metroTrack} from './metro-viaduct';

export type MetroSupport={
  center:P; heading:number; height:number; columns:P[]; cap:[P,P]; bearings?:P[]; pierId?:number;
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

type TrackHit=NonNullable<ReturnType<typeof snap>>;
type RawTrack={points:[number,number,number][];ways:[number,number,number,number][]};
const byId=new Map<number,RideStructure>();
const meshTiles=new Map<string,Set<RideStructure>>();
for(const r of routeData.routes as unknown as RawTrack[])for(const [id,first,last,level] of r.ways){
 if(byId.has(id))continue;
 const points=r.points.slice(first,last+1).map(([,x,z])=>[x,z] as P);
 const track={id,points,kind:'rail',className:'subway',height:level*5.6,level} as RideStructure;
 byId.set(id,track);
 for(let i=1;i<points.length;i++){
  const a=points[i-1],b=points[i];
  for(let x=Math.floor(Math.min(a[0],b[0])/64);x<=Math.floor(Math.max(a[0],b[0])/64);x++)
   for(let z=Math.floor(Math.min(a[1],b[1])/64);z<=Math.floor(Math.max(a[1],b[1])/64);z++){
    const key=x+':'+z;let set=meshTiles.get(key);if(!set)meshTiles.set(key,set=new Set());set.add(track);
   }
 }
}
function localReference(point:P,requested?:number){
 const tracks=new Set<RideStructure>(),radius=23;
 for(let x=Math.floor((point[0]-radius)/64);x<=Math.floor((point[0]+radius)/64);x++)
  for(let z=Math.floor((point[1]-radius)/64);z<=Math.floor((point[1]+radius)/64);z++)
   for(const track of meshTiles.get(x+':'+z)??[])tracks.add(track);
 const exact=requested===undefined?undefined:byId.get(requested);if(exact)tracks.add(exact);
 return tracks;
}
const height=(h:TrackHit)=>metroDeckHeight(h.f.id,...h.q,h.f.height);
const angleDistance=(a:number,b:number)=>Math.abs(Math.sin(a-b));
function projectedBearings(p:P,heading:number,h:number,primary:TrackHit,peers:TrackHit[]){
 const ax=Math.cos(heading),az=Math.sin(heading);
 const lateral=(q:P)=>(q[0]-p[0])*ax+(q[1]-p[1])*az;
 const along=(q:P)=>Math.abs((q[0]-p[0])*az-(q[1]-p[1])*ax);
 const neighbor=peers.filter(q=>q.f.id!==primary.f.id&&q.d<=12&&
  angleDistance(q.heading,primary.heading)<.17&&Math.abs(height(q)-h)<.32&&
  Math.abs(lateral(q.q)-lateral(primary.q))>=2.8&&Math.abs(lateral(q.q)-lateral(primary.q))<=9.8&&along(q.q)<1.25)
  .sort((a,b)=>a.d-b.d)[0];
 return [primary.q,...(neighbor?[neighbor.q]:[])];
}
function reach(p:P,heading:number,bearings:P[],halfWidth:number):[P,P]{
 const ax=Math.cos(heading),az=Math.sin(heading);
 const d=bearings.map(q=>(q[0]-p[0])*ax+(q[1]-p[1])*az);
 const left=Math.max(-14,Math.min(-halfWidth,...d.map(x=>x-1.1))),right=Math.min(14,Math.max(halfWidth,...d.map(x=>x+1.1)));
 return [[p[0]+ax*left,p[1]+az*left],[p[0]+ax*right,p[1]+az*right]];
}
function supportCovers(s:MetroSupport,p:P,heading:number,y:number,distance:number){
 if(Math.abs(s.height-y)>=1||angleDistance(s.heading,heading)>.25)return false;
 const ax=Math.cos(heading),az=Math.sin(heading);
 return (s.bearings??[s.center]).some(q=>Math.abs((q[0]-p[0])*ax+(q[1]-p[1])*az)<1.5&&
  Math.abs((q[0]-p[0])*az-(q[1]-p[1])*ax)<distance);
}

export function planMetroSupports(
 structures:RideStructure[],clear:Free,
 surveyed:readonly PierRecord[]=[], neighborhood:readonly PierRecord[]=surveyed
):MetroSupport[]{
 const out:MetroSupport[]=[];
 const track=structures.filter(f=>metroTrack(f)&&f.points.some(p=>metroDeckHeight(f.id,...p,f.height)>2.4));
 // Keep all verified shafts exactly at their two-dimensional source points;
 // resolve deck and cap from track geometry. Neighboring source points only
 // suppress a modeled support if they actually have a bearing for that rail.
 const owner=new Set(surveyed.map(s=>s.id)), mapped:MetroSupport[]=[];
 for(const s of new Map([...surveyed,...neighborhood].map(s=>[s.id,s])).values()){
  if(s.state==='construction')continue;
  const hits=[...new Set([...track,...localReference(s.point,s.trackId)])].flatMap(f=>snap(s.point,f)??[])
    .filter(q=>q.d<=13&&height(q)>=2.5&&
     Math.abs((q.q[0]-s.point[0])*Math.sin(q.heading)-(q.q[1]-s.point[1])*Math.cos(q.heading))<1.25&&
     (s.heading===undefined||angleDistance(q.heading,s.heading)<.43));
  hits.sort((a,b)=>{
   const score=(q:TrackHit)=>q.d+(s.level!==undefined&&q.f.level!==s.level?9:0)+(q.f.id===s.trackId?-9:0);
   return score(a)-score(b);
  });
  const nearest=hits[0];if(!nearest)continue;
  const h=height(nearest),p=s.point,heading=nearest.heading;
  const bearings=projectedBearings(p,heading,h,nearest,hits);
  const support:MetroSupport={center:nearest.q,heading,height:h,columns:[p],cap:reach(p,heading,bearings,1.55),bearings,source:'mapped-pier',track:nearest.f.id,pierId:s.id};
  mapped.push(support);if(owner.has(s.id))out.push(support);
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
  if(mapped.some(s=>supportCovers(s,p,heading,h,17)))continue;
  if(out.some(s=>s.source!=='mapped-pier'&&supportCovers(s,p,heading,h,13.5)))continue;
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
   const primary:TrackHit={q:c,d:0,heading,f};
   const peers=[...new Set([...track,...localReference(c)])].flatMap(q=>snap(c,q)??[]);
   const bearings=projectedBearings(c,heading,y,primary,peers);
   if(y<2.5)continue;
   // A ground anchor may not run through a separately mapped lower deck.
   // Source-pinned columns are never moved; this only rejects synthetic feet.
   const grounded=(q:P,r:number)=>clear(...q,r)&&!structures.some(deck=>{
    if(deck.id===f.id||deck.height<=.45)return false;
    const hit=snap(q,deck);
    if(!hit||hit.d>deck.width/2+r)return false;
    let roof=deck.height;
    if(metroTrack(deck))roof=height(hit);
    else if(deck.profile){
     roof=Infinity;
     for(let i=1;i<deck.points.length;i++){
      const a=deck.points[i-1],b=deck.points[i],dx=b[0]-a[0],dz=b[1]-a[1],l2=dx*dx+dz*dz;if(l2<.02)continue;
      const t=Math.max(0,Math.min(1,((q[0]-a[0])*dx+(q[1]-a[1])*dz)/l2));
      if(Math.hypot(q[0]-a[0]-t*dx,q[1]-a[1]-t*dz)>deck.width/2+r)continue;
      const h=deck.profile[i-1]+t*(deck.profile[i]-deck.profile[i-1]);
      if(h>.45)roof=Math.min(roof,h);
     }
    }
    return roof>.45&&roof<y-.75;
   });
   const median=bearings.length===2?mix(bearings[0],bearings[1],.5):c;
   const shaft=grounded(c,1.11)?c:grounded(median,1.11)&&Math.hypot(median[0]-c[0],median[1]-c[1])<4.5?median:undefined;
   if(shaft){
    out.push({center:c,heading,height:y,columns:[shaft],cap:reach(shaft,heading,bearings,capWidth),bearings,source:'modeled-column',track:f.id});
    break;
   }
   const layout=(pads:P[])=>{
    const supported=pads.map(q=>(q[0]-c[0])*u[1]-(q[1]-c[1])*u[0]);
    const side=(sign:number)=>[4.1,5.5,6.9,8.4,10,12.3,13.8,15].map(v=>v*sign).find(d=>
     (sign<0?d<Math.min(...supported)-.55:d>Math.max(...supported)+.55)&&grounded(perp(c,d),1.04));
    const l=side(-1),r=side(1);
    if(l!==undefined&&r!==undefined&&r-l<=27)return {center:c,heading,height:y,columns:[perp(c,l),perp(c,r)],cap:[perp(c,l-1),perp(c,r+1)] as [P,P],bearings:pads,source:'modeled-portal' as const,track:f.id};
   };
   // A safe single-track portal is preferable to forcing a shared cap over
   // two tracks when neither a median shaft nor a two-track crosshead fits.
   const portal=layout(bearings)??(bearings.length>1?layout([c]):undefined);
   if(portal){out.push(portal);break;}
   // On stacked corridors a documented lower road deck can prevent one
   // portal leg from reaching ground. A bounded shoulder cantilever may
   // serve the upper metro without inventing a column inside the lower deck.
   const shoulder=[-3.8,3.8,-5.4,5.4,-6.7,6.7,-7.8,7.8,-8.6,8.6]
    .map(d=>perp(c,d)).find(q=>grounded(q,1.11));
   if(shoulder){
    const pads=bearings.every(q=>Math.hypot(q[0]-shoulder[0],q[1]-shoulder[1])<8.75)?bearings:[c];
    out.push({center:c,heading,height:y,columns:[shoulder],cap:reach(shoulder,heading,pads,1.62),bearings:pads,source:'modeled-column',track:f.id});
    break;
   }
  }
 }
 return out;
}

export function metroFootprint(s:MetroSupport,x:number,z:number){
 return s.columns.some(p=>Math.hypot(p[0]-x,p[1]-z)<.92);
}
