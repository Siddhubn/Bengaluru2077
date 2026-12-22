import type {RideLandmark} from './world';

/** The server lists grade entrances only for verified playable motor roads.
 * Labels are OSM names, not a test of whether a road can be ridden. */
export type GradeRideStart={x:number;z:number;heading:number;wayId:number;nodeId:number;span:number;level:number;label:string};
const featuredNames=['Richmond Circle Flyover','Vanivilas Flyover','Silk Board Flyover','Magadi Underpass road','Madiwala Underpass'];
const formerNameFilter=/Flyover|Underpass|Fly-over|Viaduct|Skywalk|Elevated|Ramp|Interchange/i;
const usable=(s:GradeRideStart)=>Number.isSafeInteger(s.wayId)&&s.wayId>0&&Number.isSafeInteger(s.nodeId)&&s.nodeId>=0&&
 Number.isInteger(s.level)&&s.level!==0&&[s.x,s.z,s.heading,s.span].every(Number.isFinite)&&s.span>0&&
 typeof s.label==='string'&&!/skywalk/i.test(s.label);
// Synthetic underpass approach portals can have nodeId=0; do not drop them.
// Coordinates and heading distinguish distinct entrances even on one way.
const portalKey=(s:GradeRideStart)=>JSON.stringify([s.wayId,s.nodeId,s.x,s.z,s.heading,s.level]);
const byWay=(rows:readonly GradeRideStart[])=>new Map(rows.map(s=>[s.wayId,s]));
const fallback=(s:GradeRideStart)=>'Mapped '+(s.level>0?'flyover':'underpass')+' '+s.wayId;

export function gradeRideLocations(index:readonly GradeRideStart[],curated:readonly GradeRideStart[]):RideLandmark[]{
 const starts=[...new Map(index.filter(usable).map(s=>[portalKey(s),s])).values()];
 // Keep the existing featured ordering, names and legacy grade-WAY links.
 // Curated entries are display labels only; their entrance must exist in
 // the verified server index and all spawn data comes from that index.
 const curatedPresent=curated.filter(h=>starts.some(s=>s.wayId===h.wayId&&s.nodeId===h.nodeId));
 const labels=new Map(curatedPresent.map(s=>[s.wayId,s.label]));
 const curatedRows=curatedPresent.flatMap(h=>starts.find(s=>s.wayId===h.wayId&&s.nodeId===h.nodeId)??[]);
 const featured=featuredNames.flatMap(label=>starts.find(s=>s.label===label)??[]);
 const examples=[...curatedRows,...featured];
 const previousNamed=starts.filter(s=>s.level<0||formerNameFilter.test(s.label)).sort((a,b)=>a.label.localeCompare(b.label));
 const previous=byWay([...examples,...previousNamed]);
 const previousDisplay=byWay([...curatedPresent,...featured,...previousNamed]);
 const canonical=byWay(starts);
 for(const [way,s] of previous)canonical.set(way,s);
 const added=[...canonical.values()].filter(s=>!previous.has(s.wayId)).sort((a,b)=>
  Number(!a.label.trim())-Number(!b.label.trim())||a.label.localeCompare(b.label)||a.wayId-b.wayId);
 const main=[...previous.values(),...added];
 const groups=new Map<string,GradeRideStart[]>();
 for(const s of main){const group=groups.get(s.label)??[];group.push(s);groups.set(s.label,group);}
 function oldDisplay(s:GradeRideStart){
  const label=previousDisplay.get(s.wayId)?.label??s.label;
  const same=[...previousDisplay.values()].filter(p=>p.label===label);
  return (label||fallback(s))+(same.length>1?' · approach '+(same.findIndex(p=>p.wayId===s.wayId)+1):'');
 }
 function landmark(s:GradeRideStart,id:string,name:string):RideLandmark{
  return {id,name,nameKn:'',x:s.x,z:s.z,heading:s.heading,nodeId:s.nodeId,wayId:s.wayId,
   road:labels.get(s.wayId)||s.label.trim()||fallback(s),clearRun:s.span,gradeLevel:s.level,
   gradeUnnamed:!labels.get(s.wayId)&&!s.label.trim()};
 }
 const result=main.map(s=>{
  const group=groups.get(s.label)!;
  const named=s.label.trim()&&group.length>1?s.label+' · approach '+(group.indexOf(s)+1):(s.label.trim()||fallback(s));
  return landmark(s,'grade-'+s.wayId,labels.get(s.wayId)??(previous.has(s.wayId)?oldDisplay(s):named));
 });
 // The old way-only ID selected the last authoritative entry for these
 // duplicate ways. Keep that destination, but expose alternate real
 // portals separately instead of silently discarding their coordinates.
 const alternateCount=new Map<number,number>();
 for(const s of starts){
  if(portalKey(s)===portalKey(canonical.get(s.wayId)!))continue;
  const n=(alternateCount.get(s.wayId)??0)+1;alternateCount.set(s.wayId,n);
  result.push(landmark(s,'grade-'+s.wayId+'-alternate-'+n,
   (labels.get(s.wayId)||s.label.trim()||fallback(s))+' · alternate entrance '+n));
 }
 return result;
}
