import type {Feature} from '../app/buildings/city-scene';
import {metroDeckHeight} from './metro-deck-profile';
import mapped from './metro-stations.json';
import {stationArt} from './metro-station-art';

export type StationTrack=readonly [node:number,way:number,level:number,point:readonly [number,number]];
type StationMode='elevated'|'at-grade'|'underground';
type GeometryBody={mode:StationMode;tracks:StationTrack[];footprint:{id:number}|null};

export function metroStationVerticalEnvelope(mode:StationMode,tracks:readonly StationTrack[],stationId?:number,reference?:string|null){
 const heights=tracks.map(([,way,level,[x,z]])=>metroDeckHeight(way,x,z,level*5.6));
 const platform=Math.max(.10,...heights);
 const bottom=mode==='elevated'?Math.max(4.16,Math.min(...heights)-.48):.14;
 const deck=mode==='at-grade'?.56:platform+.48;
 const style=stationId===undefined?undefined:stationArt(stationId);
 const roofShape=style?.shape??(reference==='rv-road'?'barrel':undefined);
 const roofRise=roofShape==='barrel'?style?.rise??1.15:roofShape==='slope'?style?.rise??.7:0;
 const eave=deck+3.35;
 return {bottom,deck,eave,platform,roofShape,roofRise,top:eave+.25+roofRise};
}

const halls=new Map<number,{base:number;top:number}>();
const jayadevaHalls=new Map<number,{base:number;top:number}>();
for(const row of (mapped as unknown as {stations:{id:number;reference?:string|null;bodies:GeometryBody[]}[]}).stations){
 for(const body of row.bodies){
  // Only exact relation-linked footprints of modeled elevated station halls.
  // Never classify other near-Metro buildings or station entrance blocks as overhead.
  if(body.mode!=='elevated'||!body.tracks.length)continue;
  const {bottom,eave,top}=metroStationVerticalEnvelope(body.mode,body.tracks,row.id,row.reference);
  if(!Number.isFinite(bottom)||!Number.isFinite(eave)||bottom<3.9||bottom>=eave)continue;
  if(body.footprint)halls.set(body.footprint.id,{base:bottom,top});
  // Jayadeva has an explicitly layer-tagged source station shell and
  // indoor pedestrian parts, but no relation-linked footprint in the
  // older station pack. Fit ONLY those five verified source features to
  // the already-modeled Yellow/Pink hall envelopes. Ground entrances and
  // unrelated nearby buildings remain solid.
  if(row.id===19421941||row.id===21817253){
   const envelope={base:bottom,top};
   jayadevaHalls.set(row.id,envelope);
   const ids=row.id===19421941?[1458899354,1458899355]:[1458899352,1458899353];
   for(const id of ids)halls.set(id,envelope);
  }
 }
}
const jayadeva=[...jayadevaHalls.values()];
if(jayadeva.length===2)halls.set(1458913670,{base:Math.min(...jayadeva.map(v=>v.base)),top:Math.max(...jayadeva.map(v=>v.top))});
export const elevatedMetroStationWays:ReadonlySet<number>=new Set(halls.keys());

/** The atlas retains source geometry; only the ride's collision interval changes. */
export function rideMetroBuildingCollider(feature:Feature):Feature {
 const hall=feature.type==='way'?halls.get(feature.id):undefined;
 return hall?{...feature,base:hall.base,h:hall.top}:feature;
}
