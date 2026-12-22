import type {RideStructure} from './world';
import {coveredUnderpass} from './grade-contact';
import type {UnderpassVisualRun} from './underpass-visuals';

export function underpassHasRoof(f:RideStructure,i:number){
 const profile=f.profile;
 return f.kind==='road'&&f.height<0&&!!profile&&coveredUnderpass(f.sourceTag)&&
  i>0&&i<f.points.length&&Math.max(profile[i-1],profile[i]) < -3.85;
}
const isBelowRoad=(f:RideStructure)=>f.kind==='road'&&f.height<0&&f.profile?.length===f.points.length;
/** Build visual runs from the existing ride grades, never invent roofs or
 * label a streamed tile boundary as a tunnel portal. */
export function underpassRuns(f:RideStructure,neighbors:readonly RideStructure[]):UnderpassVisualRun[]{
 if(!isBelowRoad(f)||!f.profile!.every(Number.isFinite))return [];
 const at=(i:number)=>({x:f.points[i][0],y:f.profile![i]+.033,z:f.points[i][1]});
 const endTouchesOpen=(start:boolean)=>{
  const i=start?0:f.points.length-1,p=f.points[i],n=f.nodeIds?.[i];
  let open=false;
  for(const neighbor of neighbors){
   if(neighbor===f||!isBelowRoad(neighbor)||neighbor.points.length<2)continue;
   const k=neighbor.points.length-1;
   for(const j of [0,k]){
    if(Math.hypot(p[0]-neighbor.points[j][0],p[1]-neighbor.points[j][1])>.04||
     Math.abs(f.profile![i]-neighbor.profile![j])>.35)continue;
    const join=neighbor.nodeIds?.[j];
    if(!(n&&join===n)&&!(f.id===neighbor.id&&!n&&!join))continue;
    if(underpassHasRoof(neighbor,j===0?1:k))return false;
    open=true;
   }
  }
  return open;
 };
 const runs:UnderpassVisualRun[]=[];
 let i=1;
 while(i<f.points.length){
  const start=i, covered=underpassHasRoof(f,i);
  while(i+1<f.points.length&&underpassHasRoof(f,i+1)===covered)i++;
  const points=Array.from({length:i-start+2},(_,k)=>at(start-1+k));
  if(covered||points.some(p=>p.y<-.08))runs.push({id:f.id,name:f.name,points,width:f.width,covered,
   // BBMP survey cited in the Karnataka HC judgment measured 3.56m minimum
   // clearance at this exact public road-underpass junction; reserve the
   // existing 0.17m lighting-fixture projection below the ceiling.
   roofY:covered?(f.id===46704053||f.id===208827395?-.187:-.17):undefined,
   startPortal:covered&&(start>1||endTouchesOpen(true)),
   endPortal:covered&&(i<f.points.length-1||endTouchesOpen(false))});
  i++;
 }
 return runs;
}
