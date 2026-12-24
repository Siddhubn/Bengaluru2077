import type {RideWorld} from './world';
export type RideWorldMode='city'|'central'|'west';
export type CityStreetSnapshot={date?:string;signals?:number;structureRuns?:number};
const count=(value:unknown):number|undefined=>typeof value==='number'&&Number.isSafeInteger(value)&&value>=0?value:undefined;
/** The city manifest describes the packed base snapshot, not the current
 * loaded neighborhood or later grade corridor overlays. Missing metadata is
 * unavailable, never replaced by the Central pilot's numbers. */
export function cityStreetSnapshot(stats:unknown,sourceDate:unknown):CityStreetSnapshot{
 const row=stats&&typeof stats==='object'?stats as Record<string,unknown>:{};
 return {date:typeof sourceDate==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(sourceDate)?sourceDate:undefined,
  signals:count(row.signals),structureRuns:count(row.structuresRuns)};
}
const format=(n:number)=>n.toLocaleString('en-IN');
export function streetDetailsScope(world:Pick<RideWorld,'structures'|'signals'>,mode:RideWorldMode,snapshot?:CityStreetSnapshot|null){
 if(mode==='city'){
  const values=[];
  if(snapshot?.signals!==undefined)values.push(format(snapshot.signals)+' mapped signal nodes');
  if(snapshot?.structureRuns!==undefined)values.push(format(snapshot.structureRuns)+' mapped road/rail structure runs');
  return {
   statistics:values.length?'Base city street snapshot'+(snapshot?.date?' ('+snapshot.date+')':'')+' · '+values.join(' · ')+'. Later corridor overlays and currently loaded neighborhoods can differ.':'Base city street snapshot statistics unavailable. Nearby streets and structures still stream as you ride.',
   routes:'City Free Ride supports surface roads and selected connected motor-road flyovers and underpasses. Not every mapped grade is rideable. Traffic and Metro service are simulated, not live schedules.',
   inspection:'Inspect mapped structures in the city atlas'
  };
 }
 const label=mode==='west'?'West expansion snapshot':'Central pilot snapshot';
 const rails=(world.structures??[]).filter(f=>f.scope!=='nearby'&&f.kind==='rail').length;
 return {
  statistics:label+' · '+format(rails)+' mapped metro segments · '+format((world.signals??[]).length)+' mapped signal nodes.',
  routes:'Routes in this pilot stay on the playable surface network. Grade-separated structures are mapped for inspection, not driving.',
  inspection:'Inspect mapped structures, including beyond this pilot'
 };
}
