import type {RideStructure} from './world';
export interface BridgeSection {web:number; bottom:number; parapet:number; cap:number}
export function roadBridge(f:RideStructure){
 return f.kind==='road'&&f.motor===true&&f.height>0&&f.profile?.length===f.points.length&&
  (f.grade==='bridge'||f.grade==='flyover'||f.grade==='elevated');
}
export function bridgeSection(width:number,height:number,hebbal=false):BridgeSection{
 const rise=Math.max(0,height);
 // At the street portal both the structural parapet and fascia run down to
 // grade. No way/stream boundary changes this profile while still elevated.
 const y=(from:number,to:number)=>Math.max(0,Math.min(1,(rise-from)/(to-from)));
 return {web:width*(hebbal?.53:.67),bottom:-Math.min(hebbal?1.18:.94,rise*.90),
  parapet:y(.08,1.75)*(hebbal?.91:.78),cap:hebbal?.15:.12};
}
export function sameLevelSeam(road:RideStructure,adjacent:readonly RideStructure[],x:number,z:number,y:number){
 for(const other of adjacent){
  if(other.id===road.id||!roadBridge(other))continue;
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
export function safeRoadPier(check:(x:number,z:number,pad:number)=>boolean,x:number,z:number,dx:number,dz:number,halfWidth:number){
 const m=Math.hypot(dx,dz);if(m<.01)return false;
 const ux=dx/m,uz=dz/m,r=Math.max(.64,Math.min(.94,halfWidth*.14));
 // Reject the entire base, not just the nominal centre point. check should
 // expand live lanes and reject water within the supplied probe margin.
 for(const v of [-.63,0,.63])for(const u of [-r,0,r])
  if(!check(x+ux*v+uz*u,z+uz*v-ux*u,.34))return false;
 return true;
}
