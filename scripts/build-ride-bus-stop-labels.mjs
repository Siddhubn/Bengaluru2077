// Derive HUD labels only from the existing pinned BMTC asset. Never rewrite
// public/ride/bmtc.json or visuals, add a new stop, or infer an operator.
import {readFileSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';

export function usefulStopName(name){
 return typeof name==='string'&&name.trim().length>0&&name.trim()!=='Mapped bus stop'&&!/^platform\s+\d+[a-z]?$/i.test(name.trim());
}
export function buildRideBusStopLabels(document){
 if(!Array.isArray(document?.stops)||!Array.isArray(document.origin)||!document.source)throw Error('Missing pinned BMTC source');
 const seen=new Set(),places=[];
 for(const stop of document.stops){
  if(!['bus_stop','platform'].includes(stop.kind)||!usefulStopName(stop.name)||typeof stop.id!=='string'||!Number.isFinite(stop.x)||!Number.isFinite(stop.z)||seen.has(stop.id))continue;
  places.push([stop.id,stop.x,stop.z,stop.name]);seen.add(stop.id);
 }
 return {version:1,source:document.source,origin:document.origin,places};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const source=new URL('../public/ride/bmtc.json',import.meta.url),output=new URL('../src/ride/ride-bus-stop-labels.json',import.meta.url);
 const labels=buildRideBusStopLabels(JSON.parse(readFileSync(source,'utf8')));
 writeFileSync(output,JSON.stringify(labels)+'\n');
 console.log(`${labels.places.length} existing named mapped boarding records indexed for HUD only.`);
}
