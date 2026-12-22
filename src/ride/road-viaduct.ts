import type {RideStructure} from './world';
export interface BridgeSection {web:number; bottom:number; parapet:number; cap:number}
export function roadBridge(f:RideStructure){
 return f.kind==='road'&&f.motor===true&&f.height>0&&f.profile?.length===f.points.length&&
  (f.grade==='bridge'||f.grade==='flyover'||f.grade==='elevated');
}
// The Silk Board source labels change relative layer at Jayadeva and Ramp D
// even though their shared nodes belong to the same physically continuous
// road profiles. Only these audited pairs may cross the tag seam; callers
// still require matching exact source nodes, XY and model heights.
const silkBoardLayerJoins=new Set(['886153772:1458899350','886153773:1458899348',
 '1458899348:1458899349','1458899350:1458899351','1254771465:1351994264']);
export function sameRoadDeckLevel(a:RideStructure,b:RideStructure){
 return a.level===b.level||silkBoardLayerJoins.has([Math.min(a.id,b.id),Math.max(a.id,b.id)].join(':'));
}
export function bridgeSection(width:number,height:number,hebbal=false):BridgeSection{
 const rise=Math.max(0,height);
 // At the street portal both the structural parapet and fascia run down to
 // grade. No way/stream boundary changes this profile while still elevated.
 const y=(from:number,to:number)=>Math.max(0,Math.min(1,(rise-from)/(to-from)));
 return {web:width*(hebbal?.53:.67),bottom:-Math.min(hebbal?1.18:.94,rise*.90),
  parapet:y(.08,1.75)*(hebbal?.91:.78),cap:hebbal?.15:.12};
}
type SeamPeer={other:RideStructure;joins:RideStructure['points']};
export function bridgeSeamNeighbors(road:RideStructure,adjacent:readonly RideStructure[]):SeamPeer[]{
 const source=new Map((road.nodeIds??[]).flatMap((id,i)=>id?[[id,i] as const]:[]));
 return adjacent.flatMap(other=>{
  if(other.id===road.id||!sameRoadDeckLevel(road,other)||!roadBridge(other))return [];
  const joins=(other.nodeIds??[]).flatMap((id,i)=>{
   const j=id?source.get(id):undefined;
   if(j===undefined||Math.abs((road.profile?.[j]??Infinity)-other.profile![i])>.12)return [];
   const a=road.points[j],b=other.points[i];
   return Math.hypot(a[0]-b[0],a[1]-b[1])<=.04?[a]:[];
  });
  return joins.length?[{other,joins}]:[];
 });
}
type DeckPoint=readonly [number,number,number];
type Interval=[number,number];

// Clip in continuous segment space rather than deciding the entire edge from
// its midpoint. Long or oblique ramps can enter AND leave the drivable deck
// within one edge; their far guardrail must not disappear along with the seam.
export function bridgeParapetRuns(peers:readonly SeamPeer[],a:DeckPoint,b:DeckPoint):Interval[]{
 if(!peers.length)return [[0,1]];
 const openings:Interval[]=[];
 const vx=b[0]-a[0],vz=b[2]-a[2],vv=vx*vx+vz*vz;
 if(vv<1e-8)return [[0,1]];
 for(const {other,joins} of peers){
  const profile=other.profile!,half=other.width*.5-.20;
  if(half<=0)continue;
  const near=joins.flatMap(([x,z]):Interval[]=>{
   const X=a[0]-x,Z=a[2]-z,t=-(X*vx+Z*vz)/vv;
   const side=(X*vz-Z*vx)**2/vv;
   if(side>=36**2)return [];
   const r=Math.sqrt((36**2-side)/vv);
   return t+r>0&&t-r<1?[[Math.max(0,t-r),Math.min(1,t+r)]]:[];
  });
  if(!near.length)continue;
  for(let i=1;i<other.points.length;i++){
   const [x,z]=other.points[i-1],p=other.points[i];
   if(Math.max(a[0],b[0])<Math.min(x,p[0])-half||Math.min(a[0],b[0])>Math.max(x,p[0])+half||
      Math.max(a[2],b[2])<Math.min(z,p[1])-half||Math.min(a[2],b[2])>Math.max(z,p[1])+half)continue;
   const dx=p[0]-x,dz=p[1]-z,len=Math.hypot(dx,dz);
   if(len<.1)continue;
   const X=a[0]-x,Z=a[2]-z,ux=dx/len,uz=dz/len;
   const u=(X*ux+Z*uz)/len,du=(vx*ux+vz*uz)/len,dh=profile[i]-profile[i-1];
   let low=0,high=1;
   const clip=(offset:number,delta:number,min:number,max:number)=>{
    if(Math.abs(delta)<1e-10)return offset>min&&offset<max;
    const t=(min-offset)/delta,r=(max-offset)/delta;
    low=Math.max(low,Math.min(t,r));high=Math.min(high,Math.max(t,r));
    return high>low;
   };
   if(!clip(u,du,0,1)||!clip(X*uz-Z*ux,vx*uz-vz*ux,-half,half)||
      !clip(a[1]-profile[i-1]-dh*u,b[1]-a[1]-dh*du,-.48,.48))continue;
   for(const [s,e] of near)if(Math.min(high,e)>Math.max(low,s))openings.push([Math.max(low,s),Math.min(high,e)]);
  }
 }
 openings.sort((a,b)=>a[0]-b[0]);
 const keep:Interval[]=[];
 let end=0;
 for(const [s,e] of openings){if(s>end+1e-6)keep.push([end,s]);end=Math.max(end,e);}
 if(end<1-1e-6)keep.push([end,1]);
 return keep;
}
export function onBridgeSeam(peers:readonly SeamPeer[],x:number,z:number,y:number){
 for(const {other,joins} of peers){
  if(!joins.some(p=>Math.hypot(p[0]-x,p[1]-z)<36))continue;
  const profile=other.profile!;
  for(let i=1;i<other.points.length;i++){
   const a=other.points[i-1],b=other.points[i],dx=b[0]-a[0],dz=b[1]-a[1],d=dx*dx+dz*dz;
   if(d<.01||x<Math.min(a[0],b[0])-other.width||x>Math.max(a[0],b[0])+other.width||z<Math.min(a[1],b[1])-other.width||z>Math.max(a[1],b[1])+other.width)continue;
   const u=((x-a[0])*dx+(z-a[1])*dz)/d;
   if(u<=0||u>=1||Math.abs(y-(profile[i-1]+(profile[i]-profile[i-1])*u))>.48)continue;
   if(Math.hypot(x-a[0]-dx*u,z-a[1]-dz*u)<other.width*.5-.20)return true;
  }
 }
 return false;
}
export function sameLevelSeam(road:RideStructure,adjacent:readonly RideStructure[],x:number,z:number,y:number){
 return onBridgeSeam(bridgeSeamNeighbors(road,adjacent),x,z,y);
}
export function safeRoadPier(check:(x:number,z:number,pad:number)=>boolean,x:number,z:number,dx:number,dz:number,halfWidth:number){
 const m=Math.hypot(dx,dz);if(m<.01)return false;
 const ux=dx/m,uz=dz/m,r=Math.max(.64,Math.min(.94,halfWidth*.14));
 // Reject the entire base, not just the nominal centre point. check should
 // expand live lanes and reject water within the supplied probe margin.
 for(const v of [-.63,0,.63])for(const u of [-r,0,r])
  if(!check(x+ux*v+uz*u,z+uz*v-ux*u,.34))return false;
 return true;
}
